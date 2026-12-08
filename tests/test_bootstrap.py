"""Isolated bootstrap tests: synthetic bundles only, never a live vault."""

import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock


SCRIPT = Path(__file__).resolve().parents[1] / "bootstrap.py"
spec = importlib.util.spec_from_file_location("obsidian_bootstrap", SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class BootstrapTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.bundle = self.root / "bundle"
        self.preset = self.bundle / "preset"
        self.preset.mkdir(parents=True)
        self.files = {
            ".obsidian/app.json": b'{"livePreview": false}\n',
            ".obsidian/community-plugins.json": b"[]\n",
            ".obsidian/core-plugins.json": b'{"sync": false}\n',
            module.PANDOC_CONFIG: b'{"pathToPandoc": "/old/pandoc", "tooltipDelay": 400}\n',
            ".obsidian/snippets/example.css": b"body { --line-height: 1.5; }\n",
            "_math/preamble.sty": b"\\newcommand{\\R}{\\mathbb{R}}\n",
        }
        for name, data in self.files.items():
            path = self.preset / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        self.manifest = {
            "schema": 1,
            "files": {name: hashlib.sha256(data).hexdigest()
                      for name, data in self.files.items()},
        }
        self.save_manifest()
        self.dest = self.root / "starter"

    def save_manifest(self):
        (self.bundle / "snapshot.json").write_text(json.dumps(self.manifest), encoding="utf-8")

    def capture_source(self):
        return {p.relative_to(self.bundle).as_posix(): p.read_bytes()
                for p in self.bundle.rglob("*") if p.is_file()}

    def assert_refused(self, target=None):
        with self.assertRaises(module.BootstrapError):
            module.bootstrap(self.bundle, target or self.dest, "/new/pandoc")

    def test_valid_absent_destination_and_source_unchanged(self):
        before = self.capture_source()
        result = module.bootstrap(self.bundle, self.dest, "/new/pandoc")
        self.assertEqual(result["copied_files"], len(self.files))
        self.assertEqual(len(result["portable_settings"]), 1)
        self.assertEqual(self.capture_source(), before)
        for name, data in self.files.items():
            if name != module.PANDOC_CONFIG:
                self.assertEqual((self.dest / name).read_bytes(), data)
        self.assertEqual(json.loads((self.dest / ".obsidian/community-plugins.json").read_text()), [])
        self.assertIs(json.loads((self.dest / ".obsidian/core-plugins.json").read_text())["sync"], False)

    def test_valid_existing_empty_destination(self):
        self.dest.mkdir()
        result = module.bootstrap(self.bundle, self.dest, "pandoc")
        self.assertEqual(result["copied_files"], len(self.files))

    def test_pandoc_spaces_rewrite_only_output_setting(self):
        path = "/Applications/My Tools/Pandoc binary"
        module.bootstrap(self.bundle, self.dest, path)
        config = json.loads((self.dest / module.PANDOC_CONFIG).read_text())
        self.assertEqual(config, {"pathToPandoc": path, "tooltipDelay": 400})
        source = json.loads((self.preset / module.PANDOC_CONFIG).read_text())
        self.assertEqual(source["pathToPandoc"], "/old/pandoc")

    def test_default_pandoc_path_and_fallback(self):
        for found in ("/a path/pandoc", None):
            target = self.root / ("found" if found else "fallback")
            with mock.patch.object(module.shutil, "which", return_value=found):
                module.bootstrap(self.bundle, target)
            config = json.loads((target / module.PANDOC_CONFIG).read_text())
            self.assertEqual(config["pathToPandoc"], found or "pandoc")

    def test_existing_real_vault_refused_without_changes(self):
        for entry in (".stfolder", ".git", "user-note.md", ".hidden"):
            with self.subTest(entry=entry):
                target = self.root / ("target-" + entry)
                target.mkdir()
                marker = target / entry
                marker.write_bytes(b"user data")
                self.assert_refused(target)
                self.assertEqual(list(target.iterdir()), [marker])
                self.assertEqual(marker.read_bytes(), b"user data")

    def test_non_directory_destination_refused(self):
        self.dest.write_text("user data")
        self.assert_refused()
        self.assertEqual(self.dest.read_text(), "user data")

    def test_symlink_leaf_and_dangling_leaf_refused(self):
        empty = self.root / "empty"
        empty.mkdir()
        self.dest.symlink_to(empty, target_is_directory=True)
        self.assert_refused()
        self.assertEqual(list(empty.iterdir()), [])
        self.dest.unlink()
        self.dest.symlink_to(self.root / "absent", target_is_directory=True)
        self.assert_refused()
        self.assertFalse((self.root / "absent").exists())

    def test_source_overlap_refused(self):
        for target in (self.bundle, self.bundle / "new", self.preset / "new", self.root):
            with self.subTest(target=target):
                self.assert_refused(target)
        self.assertFalse((self.bundle / "new").exists())
        self.assertFalse((self.preset / "new").exists())

    def test_stale_hash_preflight_leaves_absent_target(self):
        (self.preset / "_math/preamble.sty").write_bytes(b"changed")
        self.assert_refused()
        self.assertFalse(self.dest.exists())

    def test_missing_file(self):
        (self.preset / "_math/preamble.sty").unlink()
        self.assert_refused()
        self.assertFalse(self.dest.exists())

    def test_extra_file(self):
        (self.preset / "extra").write_text("unlisted")
        self.assert_refused()
        self.assertFalse(self.dest.exists())

    def test_missing_manifest_entry(self):
        del self.manifest["files"]["_math/preamble.sty"]
        self.save_manifest()
        self.assert_refused()

    def test_malformed_snapshot_and_schema(self):
        for value in (b"{", b"[]", b'{"schema":true,"files":{}}',
                      b'{"schema":2,"files":{}}', b'{"schema":1,"files":[]}'):
            with self.subTest(value=value):
                (self.bundle / "snapshot.json").write_bytes(value)
                self.assert_refused()
                self.assertFalse(self.dest.exists())

    def test_unsafe_manifest_paths(self):
        names = ("../escape", "a/../escape", "./file", "a/./b", "/absolute",
                 "a//b", "a/", "", "C:/absolute", "a\\b", "a\x00b", "a\nb", "a\x7fb")
        original = dict(self.manifest["files"])
        for name in names:
            with self.subTest(name=name):
                self.manifest["files"] = dict(original)
                self.manifest["files"][name] = "0" * 64
                self.save_manifest()
                self.assert_refused()
                self.assertFalse(self.dest.exists())

    def test_invalid_digest(self):
        for digest in (None, "xyz", "z" * 64, "0" * 63):
            with self.subTest(digest=digest):
                self.manifest["files"]["_math/preamble.sty"] = digest
                self.save_manifest()
                self.assert_refused()

    def test_source_symlink_file_or_directory_even_unlisted(self):
        for directory in (False, True):
            link = self.preset / "unexpected-link"
            link.symlink_to(self.root / "missing", target_is_directory=directory)
            self.assert_refused()
            link.unlink()
        self.assertFalse(self.dest.exists())

    def test_snapshot_symlink(self):
        snapshot = self.bundle / "snapshot.json"
        saved = self.root / "saved-snapshot.json"
        snapshot.rename(saved)
        snapshot.symlink_to(saved)
        self.assert_refused()

    def test_invalid_config_json_even_with_matching_hash(self):
        for data in (b"{oops", b'{"a":1,"a":2}', b'{"a":NaN}', b"\xff"):
            with self.subTest(data=data):
                name = ".obsidian/app.json"
                (self.preset / name).write_bytes(data)
                self.manifest["files"][name] = hashlib.sha256(data).hexdigest()
                self.save_manifest()
                self.assert_refused()
                self.assertFalse(self.dest.exists())

    def test_automatic_plugin_enabling_rejected(self):
        for name, data in ((".obsidian/community-plugins.json", b'["loupe"]'),
                           (".obsidian/core-plugins.json", b'{"sync":true}')):
            with self.subTest(name=name):
                (self.preset / name).write_bytes(data)
                self.manifest["files"][name] = hashlib.sha256(data).hexdigest()
                self.save_manifest()
                self.assert_refused()
                # Restore so the next subtest checks its own setting.
                (self.preset / name).write_bytes(self.files[name])
                self.manifest["files"][name] = hashlib.sha256(self.files[name]).hexdigest()
                self.save_manifest()

    def test_check_reads_only_no_destination_or_source_modifications(self):
        before = self.capture_source()
        validated = module.check_bundle(self.bundle)
        self.assertEqual(validated, self.files)
        self.assertFalse(self.dest.exists())
        self.assertEqual(self.capture_source(), before)

    def test_check_cli_needs_no_vault_and_does_not_call_bootstrap(self):
        with mock.patch.object(module, "__file__", str(self.bundle / "bootstrap.py")), \
                mock.patch.object(module, "bootstrap") as copy, \
                mock.patch("builtins.print"):
            self.assertEqual(module.main(["--check"]), 0)
            copy.assert_not_called()
        self.assertFalse(self.dest.exists())

    def test_xb_race_preserves_user_file_and_partial_copy(self):
        original = module._write_exclusive
        raced = []

        def race(path, data):
            # Introduce a user file after preflight and immediately before xb.
            if path.name == "preamble.sty":
                path.write_bytes(b"concurrently created user data")
                raced.append(path)
            original(path, data)

        with mock.patch.object(module, "_write_exclusive", side_effect=race):
            with self.assertRaisesRegex(module.BootstrapError, "Partial files were preserved"):
                module.bootstrap(self.bundle, self.dest, "pandoc")
        self.assertEqual(len(raced), 1)
        self.assertEqual(raced[0].read_bytes(), b"concurrently created user data")
        self.assertTrue((self.dest / ".obsidian/app.json").exists())
        self.assert_refused()  # Do not merge/retry over the partial starter.

    def test_existing_target_unchanged_on_invalid_bundle(self):
        self.dest.mkdir()
        self.manifest["files"]["_math/preamble.sty"] = "0" * 64
        self.save_manifest()
        self.assert_refused()
        self.assertEqual(list(self.dest.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
