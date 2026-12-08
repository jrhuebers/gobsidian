#!/usr/bin/env python3
"""Reconstruct an EMPTY Obsidian starter; never merge into a working vault.

Python 3.9+, standard library only. Public helpers accept a bundle directory
containing preset/ and snapshot.json so tests need not touch a real vault.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
from typing import Dict, Optional, Union


PANDOC_CONFIG = ".obsidian/plugins/better-pandoc-reference-list/data.json"


class BootstrapError(ValueError):
    """Unsafe destination, invalid bundle, or incomplete copy."""


def _json(data: bytes, name: str):
    def unique_pairs(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("duplicate JSON key: " + key)
            result[key] = value
        return result

    def bad_constant(value):
        raise ValueError("nonstandard JSON constant: " + value)

    try:
        return json.loads(data.decode("utf-8"), object_pairs_hook=unique_pairs,
                          parse_constant=bad_constant)
    except (UnicodeError, ValueError) as exc:
        raise BootstrapError("Invalid JSON in {}: {}".format(name, exc)) from exc


def _safe_relative(name: str) -> Path:
    if (not isinstance(name, str) or not name or "\\" in name
            or any(ord(char) < 32 or 127 <= ord(char) <= 159 for char in name)
            or name.startswith("/") or re.match(r"^[A-Za-z]:", name)
            or any(part in ("", ".", "..") for part in name.split("/"))):
        raise BootstrapError("Unsafe preset path: {!r}".format(name))
    return Path(*name.split("/"))


def check_bundle(bundle: Union[str, Path]) -> Dict[str, bytes]:
    """Validate exact file coverage, hashes and all source JSON; write nothing.

    Returns the validated bytes, not paths to re-read later. A later source edit
    therefore cannot silently change the bytes copied by bootstrap().
    """
    bundle = Path(bundle)
    preset = bundle / "preset"
    snapshot_path = bundle / "snapshot.json"
    if preset.is_symlink() or not preset.is_dir():
        raise BootstrapError("preset must be a real directory, not a symlink")
    if snapshot_path.is_symlink() or not snapshot_path.is_file():
        raise BootstrapError("snapshot.json must be a regular file")
    snapshot = _json(snapshot_path.read_bytes(), "snapshot.json")
    if (not isinstance(snapshot, dict) or type(snapshot.get("schema")) is not int
            or snapshot["schema"] != 1 or not isinstance(snapshot.get("files"), dict)):
        raise BootstrapError("Expected snapshot schema 1 with a files object")
    expected = snapshot["files"]
    for name, digest in expected.items():
        _safe_relative(name)
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", digest):
            raise BootstrapError("Invalid SHA-256 for {!r}".format(name))

    def walk_error(error):
        raise BootstrapError("Cannot inspect preset: " + str(error)) from error

    actual = {}
    for root, dirs, files in os.walk(preset, followlinks=False, onerror=walk_error):
        for entry in dirs + files:
            path = Path(root) / entry
            relative = path.relative_to(preset).as_posix()
            _safe_relative(relative)
            if path.is_symlink():
                raise BootstrapError("Symlink in preset: " + relative)
            if entry in files:
                if not path.is_file():
                    raise BootstrapError("Non-regular preset file: " + relative)
                actual[relative] = path
    if set(actual) != set(expected):
        raise BootstrapError("Preset coverage mismatch; missing={}, extra={}".format(
            sorted(set(expected) - set(actual)), sorted(set(actual) - set(expected))))
    validated = {}
    for name in sorted(actual):
        data = actual[name].read_bytes()
        if hashlib.sha256(data).hexdigest() != expected[name].lower():
            raise BootstrapError("SHA-256 mismatch: " + name)
        if name.endswith(".json"):
            config = _json(data, name)
            if name == ".obsidian/community-plugins.json" and config != []:
                raise BootstrapError("Starter community-plugins.json must be [] (manual trust/enable)")
            if name == ".obsidian/core-plugins.json":
                if not isinstance(config, dict) or config.get("sync") is not False:
                    raise BootstrapError("Starter core-plugins.json must set sync to false")
            if name == PANDOC_CONFIG and not isinstance(config, dict):
                raise BootstrapError("Pandoc plugin settings must be a JSON object")
        validated[name] = data
    return validated


def _within(path: Path, parent: Path) -> bool:
    try:
        path.relative_to(parent)
        return True
    except ValueError:
        return False


def _destination(bundle: Path, vault: Path) -> Path:
    if vault.is_symlink():
        raise BootstrapError("Refusing symlink destination: " + str(vault))
    target = vault.resolve()
    source = bundle.resolve()
    if _within(target, source) or _within(source, target):
        raise BootstrapError("Destination must not be within or an ancestor of the bundle source tree")
    if target.exists():
        if not target.is_dir() or any(target.iterdir()):
            raise BootstrapError("Destination must be a completely EMPTY directory: " + str(target))
    return target


def _write_exclusive(path: Path, data: bytes) -> None:
    # No replace(), truncating writes, or broad cleanup. In particular, a file
    # appearing between preflight and this open is preserved by O_EXCL / xb.
    with path.open("xb") as handle:
        handle.write(data)


def bootstrap(bundle: Union[str, Path], dest: Union[str, Path],
              pandoc: Optional[str] = None) -> dict:
    """Validate before touching dest, then create only previously absent files."""
    bundle, dest = Path(bundle), Path(dest).expanduser()
    contents = check_bundle(bundle)
    pandoc = pandoc if pandoc is not None else (shutil.which("pandoc") or "pandoc")
    if not isinstance(pandoc, str) or not pandoc or "\x00" in pandoc:
        raise BootstrapError("Pandoc path must be a nonempty string without NUL")
    changes = []
    if PANDOC_CONFIG in contents:
        settings = _json(contents[PANDOC_CONFIG], PANDOC_CONFIG)
        old = settings.get("pathToPandoc")
        settings["pathToPandoc"] = pandoc
        contents[PANDOC_CONFIG] = (json.dumps(settings, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        changes.append({"file": PANDOC_CONFIG, "setting": "pathToPandoc",
                        "before": old, "after": pandoc})
    target = _destination(bundle, dest)
    copied = 0
    try:
        # Recheck the original leaf; resolve() alone would hide a new symlink.
        if dest.is_symlink():
            raise BootstrapError("Destination became a symlink")
        if target.exists():
            if not target.is_dir() or any(target.iterdir()):
                raise BootstrapError("Destination is no longer empty")
        else:
            target.mkdir(parents=True, exist_ok=False)
        for name, data in contents.items():
            relative = _safe_relative(name)
            parent = target
            for part in relative.parts[:-1]:
                parent = parent / part
                if parent.is_symlink():
                    raise BootstrapError("Symlink appeared in destination: " + str(parent))
                parent.mkdir(exist_ok=True)
            _write_exclusive(target / relative, data)
            copied += 1
    except (OSError, BootstrapError) as exc:
        raise BootstrapError(
            "Copy stopped after {} files: {}. Partial files were preserved; "
            "review this destination and choose a fresh EMPTY target before retrying."
            .format(copied, exc)) from exc
    return {"vault": str(target), "copied_files": copied, "portable_settings": changes}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vault", type=Path, help="absent or completely EMPTY destination")
    parser.add_argument("--pandoc", help="Pandoc executable path (default: PATH lookup, then pandoc)")
    parser.add_argument("--check", action="store_true", help="validate preset integrity only; no writes")
    args = parser.parse_args(argv)
    if not args.check and args.vault is None:
        parser.error("--vault is required unless --check is used")
    bundle = Path(__file__).resolve().parent
    try:
        if args.check:
            files = check_bundle(bundle)
            print("Preset integrity OK: {} files; no writes.".format(len(files)))
        else:
            result = bootstrap(bundle, args.vault, args.pandoc)
            print("Copied {} files to {}".format(result["copied_files"], result["vault"]))
            for change in result["portable_settings"]:
                print("Portable setting: {}: {} = {!r}".format(
                    change["file"], change["setting"], change["after"]))
            print("No plugins enabled, downloads performed, or vault reload requested. "
                  "Install third-party dependencies and review/trust/enable plugins manually in Obsidian.")
    except (OSError, BootstrapError) as exc:
        print("bootstrap: " + str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
