"""Disposable PNG/JPEG-helper tests: no vault or source-project writes."""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
from latex_to_obsidian.assets import (PNG_SIGNATURE, image_targets, safe_asset_path,
                                      specs, stage_assets, validate_assets)
from latex_to_obsidian.project import file_hash
from latex_to_obsidian.syntax import ConversionError


class AssetTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='lto-assets-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.project_root = self.root / 'project'
        self.stage = self.root / 'stage'
        self.project_root.mkdir()
        self.stage.mkdir()
        self.source = self.project_root / 'figures/roofline_model.png'
        self.source.parent.mkdir()
        # No decoder: the contract is exactly the PNG signature, not image validity.
        self.raw = PNG_SIGNATURE + b'\x00\xffopaque unchanged payload\r\n'
        self.source.write_bytes(self.raw)
        self.entry = {'source': 'figures/roofline_model.png',
                      'path': 'machine learning/_attachments/roofline_model.png'}
        self.plan = {'assets': [self.entry.copy()],
                     'source_hashes': {self.entry['source']: file_hash(self.source)}}
        self.project = SimpleNamespace(root=self.project_root,
                                       files=self.plan['source_hashes'].copy())

    def snapshot(self):
        dest = self.stage / 'source' / self.entry['source']
        dest.parent.mkdir(parents=True)
        shutil.copyfile(self.source, dest)
        return dest

    def report(self):
        return {'project': str(self.project_root),
                'source_hashes': self.project.files.copy(),
                'assets': stage_assets(self.plan, self.project, self.stage)}

    def test_pin_copy_and_validate_exact_bytes(self):
        self.assertEqual(specs(self.plan, self.project_root), [self.entry])
        snapshot = self.snapshot()
        report = self.report()
        target = self.stage / 'notes' / self.entry['path']
        self.assertEqual(target.read_bytes(), self.raw)
        self.assertEqual(self.source.read_bytes(), self.raw)
        self.assertEqual(report['assets'], [dict(self.entry, sha256=file_hash(self.source), format='png',
                                                    mime='image/png', source_extension_mismatch=False)])
        validate_assets(report, self.stage)
        for file in (snapshot, target, self.source):
            file.write_bytes(self.raw + b'changed')
            with self.assertRaises(ConversionError):
                validate_assets(report, self.stage)
            file.write_bytes(self.raw)
        report['source_hashes'] = {}
        with self.assertRaises(ConversionError):
            validate_assets(report, self.stage)

    def test_requires_pinned_and_approved_source(self):
        for mutate in (lambda: self.project.files.clear(),
                       lambda: self.plan['source_hashes'].clear(),
                       lambda: self.source.write_bytes(self.raw + b'new')):
            self.project.files = {self.entry['source']: file_hash(self.source)}
            self.plan['source_hashes'] = self.project.files.copy()
            mutate()
            with self.assertRaises(ConversionError):
                stage_assets(self.plan, self.project, self.stage)
            self.assertFalse((self.stage / 'notes').exists())

    def test_exclusive_copy_does_not_overwrite(self):
        target = self.stage / 'notes' / self.entry['path']
        target.parent.mkdir(parents=True)
        target.write_bytes(b'keep me')
        with self.assertRaises(ConversionError):
            stage_assets(self.plan, self.project, self.stage)
        self.assertEqual(target.read_bytes(), b'keep me')

    def test_safe_paths(self):
        for bad in (None, 7, '', 'x.gif', 'x.svg', 'x.PNG', '/x.png', '../x.png',
                    'a/../x.png', './x.png', 'a/./x.png', 'a//x.png',
                    '.hidden/x.png', 'a\\x.png', 'C:/x.png', 'https://x.png',
                    'x#y.png', 'x?y.png', '%2e%2e/x.png', 'x\x00.png',
                    'x\n.png', 'x\r.png', 'x\t.png', 'x\x7f.png', '_math/x.png'):
            with self.subTest(bad=bad), self.assertRaises(ConversionError):
                safe_asset_path(bad)
        self.assertEqual(safe_asset_path(self.entry['path']), self.entry['path'])

    def test_exact_schema_and_duplicates(self):
        for bad in (None, {}, 'x.png', [None], [{}],
                    [{'source': self.entry['source']}],
                    [dict(self.entry, sha256='not a plan field')],
                    [self.entry, self.entry],
                    [self.entry, {'source': 'other.png', 'path': self.entry['path'].upper().replace('.PNG', '.png')}],
                    [{'source': '../outside.png', 'path': 'x.png'}]):
            with self.subTest(bad=bad), self.assertRaises(ConversionError):
                specs({'assets': bad}, self.project_root)
        self.assertEqual(specs({}, self.project_root), [])
        self.assertEqual(stage_assets({}, self.project, self.stage), [])
        validate_assets({}, self.stage)
        validate_assets({'assets': []}, self.stage)

    def test_png_header_missing_file_and_directory(self):
        for payload in (b'', PNG_SIGNATURE[:7], b'not PNG!', b'\x89PNG\n\x1a\n'):
            self.source.write_bytes(payload)
            with self.assertRaises(ConversionError):
                specs(self.plan, self.project_root)
        self.source.unlink()
        with self.assertRaises(ConversionError):
            specs(self.plan, self.project_root)
        self.source.mkdir()
        with self.assertRaises(ConversionError):
            specs(self.plan, self.project_root)

    def test_source_symlinks_rejected_even_inside_project(self):
        real = self.project_root / 'real.png'
        real.write_bytes(self.raw)
        self.source.unlink()
        for target in (real, self.root / 'outside.png'):
            target.write_bytes(self.raw)
            self.source.symlink_to(target)
            with self.assertRaises(ConversionError):
                specs(self.plan, self.project_root)
            self.source.unlink()
        self.source.parent.rmdir()
        self.source.parent.symlink_to(self.root, target_is_directory=True)
        (self.root / self.source.name).write_bytes(self.raw)
        with self.assertRaises(ConversionError):
            specs(self.plan, self.project_root)

    def test_stage_symlink_escape_rejected_without_writes(self):
        outside = self.root / 'outside'
        outside.mkdir()
        (self.stage / 'notes').symlink_to(outside, target_is_directory=True)
        with self.assertRaises(ConversionError):
            stage_assets(self.plan, self.project, self.stage)
        self.assertEqual(list(outside.iterdir()), [])

    def test_validation_rejects_snapshot_and_output_symlinks(self):
        snapshot = self.snapshot()
        report = self.report()
        target = self.stage / 'notes' / self.entry['path']
        for file in (snapshot, target):
            file.unlink()
            file.symlink_to(self.source)
            with self.assertRaises(ConversionError):
                validate_assets(report, self.stage)
            file.unlink()
            file.write_bytes(self.raw)
        report['assets'][0]['path'] = '../escape.png'
        with self.assertRaises(ConversionError):
            validate_assets(report, self.stage)

    def test_mislabeled_jpeg_copied_to_explicit_jpeg_output(self):
        self.raw = b'\xff\xd8\xffopaque JPEG bytes\xff\xd9'
        self.source.write_bytes(self.raw)
        self.plan['source_hashes'][self.entry['source']] = file_hash(self.source)
        self.project.files = self.plan['source_hashes'].copy()
        self.entry['path'] = 'machine learning/_attachments/roofline_model.jpg'
        self.plan['assets'] = [self.entry.copy()]
        self.assertEqual(specs(self.plan, self.project_root), [self.entry])
        self.snapshot()
        report = self.report()
        record = report['assets'][0]
        self.assertEqual(record['format'], 'jpeg')
        self.assertEqual(record['mime'], 'image/jpeg')
        self.assertIs(record['source_extension_mismatch'], True)
        self.assertEqual((self.stage / 'notes' / self.entry['path']).read_bytes(), self.raw)
        validate_assets(report, self.stage)
        record['source_extension_mismatch'] = False
        with self.assertRaises(ConversionError):
            validate_assets(report, self.stage)

    def test_output_suffix_must_match_detected_format(self):
        for raw, output in ((self.raw, 'output.jpg'),
                            (self.raw, 'output.jpeg'),
                            (b'\xff\xd8\xffjpeg', 'output.png')):
            self.source.write_bytes(raw)
            plan = {'assets': [dict(self.entry, path=output)]}
            with self.subTest(output=output), self.assertRaises(ConversionError):
                specs(plan, self.project_root)
        for extension in ('.jpg', '.jpeg'):
            source = self.project_root / ('correct' + extension)
            source.write_bytes(b'\xff\xd8\xffjpeg')
            plan = {'assets': [{'source': source.name, 'path': 'output' + extension}]}
            self.assertEqual(specs(plan, self.project_root), plan['assets'])
        for payload in (b'\xff\xd8', b'GIF89a', b'<svg/>'):
            self.source.write_bytes(payload)
            with self.assertRaises(ConversionError):
                specs(self.plan, self.project_root)

    def test_relative_targets_are_plain_posix_uris(self):
        source = self.entry['source']
        self.assertEqual(image_targets(self.plan, 'machine learning/Performance.md'),
                         {source: '_attachments/roofline_model.png'})
        self.assertEqual(image_targets(self.plan, 'machine learning/details/CPU.md'),
                         {source: '../_attachments/roofline_model.png'})
        self.assertEqual(image_targets(self.plan, 'Index.md'),
                         {source: self.entry['path']})
        self.assertEqual(image_targets(self.plan, 'other/Index.md'),
                         {source: '../machine learning/_attachments/roofline_model.png'})
        self.assertEqual(image_targets({}, 'Index.md'), {})


if __name__ == '__main__':
    unittest.main()
