"""Explicit, byte-preserving local PNG/JPEG assets; no discovery or image processing.

``specs`` returns validated source/path dictionaries. Project construction must pin
those sources in ``project.files`` (and approval in ``plan['source_hashes']``).
Stage source snapshots are created by the caller's usual source-copy loop.
"""
from pathlib import Path
import posixpath
import re
import shutil
import unicodedata

from .project import file_hash
from .syntax import require, safe_note_path

PNG_SIGNATURE = b'\x89PNG\r\n\x1a\n'
JPEG_SIGNATURE = b'\xff\xd8\xff'
FORMAT_SUFFIXES = {'png': ('.png',), 'jpeg': ('.jpg', '.jpeg')}
AUDIT_FIELDS = {'format', 'mime', 'source_extension_mismatch'}


def safe_asset_path(value):
    """Return a literal safe relative POSIX PNG/JPEG filename (spaces are allowed)."""
    require(isinstance(value, str) and value.endswith(('.png', '.jpg', '.jpeg')),
            'Asset path must be a relative .png/.jpg/.jpeg filename')
    require(not any(c in value for c in '\\:#?%^[]|') and
            not any(unicodedata.category(c) == 'Cc' for c in value),
            'Unsupported asset filename characters: ' + repr(value))
    require(all(part and not part.startswith('.') for part in value.split('/')),
            'Unsafe asset path: ' + repr(value))
    require(value.split('/')[0] not in ('_math', '_bibliography'),
            'Assets cannot replace shared infrastructure')
    return value


def _confined(root, relative):
    """Reject symlinks at every component, including dangling leaf symlinks."""
    root = Path(root).resolve()
    path = root
    for part in relative.split('/'):
        path = path / part
        require(not path.is_symlink(), 'Symlink in asset path: ' + str(path))
    require(path.resolve().is_relative_to(root), 'Asset escapes root: ' + relative)
    return path


def _raster(root, relative):
    """Recognize only bounded magic bytes; do not decode or validate image data."""
    path = _confined(root, relative)
    require(path.is_file(), 'Missing asset file: ' + relative)
    with path.open('rb') as stream:
        header = stream.read(8)
    if header == PNG_SIGNATURE:
        kind = 'png'
    elif header.startswith(JPEG_SIGNATURE):
        kind = 'jpeg'
    else:
        require(False, 'Invalid PNG/JPEG signature: ' + relative)
    return path, kind


def _audit(source, output, kind):
    require(output.endswith(FORMAT_SUFFIXES[kind]),
            'Asset output suffix does not match detected ' + kind + ': ' + output)
    return {'format': kind, 'mime': 'image/' + kind,
            'source_extension_mismatch': not source.endswith(FORMAT_SUFFIXES[kind])}


def _entries(plan):
    entries = plan.get('assets', [])
    require(isinstance(entries, list), 'assets must be a list')
    result = []
    sources, paths = set(), set()
    for entry in entries:
        require(isinstance(entry, dict) and set(entry) == {'source', 'path'},
                'Asset entries require exactly source and path')
        source, path = safe_asset_path(entry['source']), safe_asset_path(entry['path'])
        key = unicodedata.normalize('NFC', path).casefold()
        require(source not in sources, 'Duplicate asset source: ' + source)
        require(key not in paths, 'Duplicate/case-equivalent asset output: ' + path)
        sources.add(source)
        paths.add(key)
        result.append({'source': source, 'path': path})
    return result


def specs(plan, root):
    """Validate exact plan schema and local PNG/JPEG files, without pinning or copying."""
    result = _entries(plan)
    for entry in result:
        _, kind = _raster(root, entry['source'])
        _audit(entry['source'], entry['path'], kind)
    return result


def stage_assets(plan, project, stage):
    """Copy approved pinned PNG/JPEG bytes exclusively into stage/notes; return hashes.

    The caller has already pinned assets through project_from_plan. Neither that
    pin nor the approved plan hash may change here. Existing outputs are errors.
    """
    records = []
    for entry in specs(plan, project.root):
        source, kind = _raster(project.root, entry['source'])
        audit = _audit(entry['source'], entry['path'], kind)
        digest = file_hash(source)
        require(project.files.get(entry['source']) == digest and
                plan.get('source_hashes', {}).get(entry['source']) == digest,
                'Asset source hash is stale or absent: ' + entry['source'])
        relative = 'notes/' + entry['path']
        target = _confined(stage, relative)
        target.parent.mkdir(parents=True, exist_ok=True)
        target = _confined(stage, relative)
        require(not target.exists(), 'Asset output already exists: ' + entry['path'])
        with source.open('rb') as incoming, target.open('xb') as outgoing:
            shutil.copyfileobj(incoming, outgoing)
        require(file_hash(target) == digest and file_hash(source) == digest,
                'Asset changed while staging: ' + entry['source'])
        records.append(dict(entry, sha256=digest, **audit))
    return records


def validate_assets(report, stage):
    """Check original rasters, source snapshots and staged raster byte hashes.

    Reports without assets are supported. No installed/live vault files are read.
    """
    records = report.get('assets', [])
    require(isinstance(records, list), 'Report assets must be a list')
    entries = []
    for record in records:
        require(isinstance(record, dict) and set(record) == {'source', 'path', 'sha256'} | AUDIT_FIELDS,
                'Invalid asset report record')
        require(isinstance(record['sha256'], str) and
                re.fullmatch(r'[0-9a-f]{64}', record['sha256']) is not None,
                'Invalid asset hash')
        entries.append({key: record[key] for key in ('source', 'path')})
    _entries({'assets': entries})
    for record in records:
        source, path, digest = record['source'], record['path'], record['sha256']
        require(report.get('source_hashes', {}).get(source) == digest,
                'Asset is not pinned in source hashes: ' + source)
        for root, relative in ((report['project'], source),
                               (stage, 'source/' + source),
                               (stage, 'notes/' + path)):
            raster, kind = _raster(root, relative)
            require(file_hash(raster) == digest, 'Asset bytes changed: ' + relative)
            expected = _audit(source, path, kind)
            require(type(record['source_extension_mismatch']) is bool and
                    all(record[key] == expected[key] for key in AUDIT_FIELDS),
                    'Asset format audit changed: ' + relative)


def image_targets(plan, note_path):
    """Map exact source URI strings to plain note-relative asset URI strings.

    Only explicit entries are mapped; the Markdown writer owns URI escaping.
    Source filesystem validation belongs to specs/project construction.
    """
    note_path = safe_note_path(note_path)
    return {entry['source']: posixpath.relpath(entry['path'],
                                              posixpath.dirname(note_path) or '.')
            for entry in _entries(plan)}
