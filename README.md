# gobsidian

A reproducible Obsidian setup for mathematical research notes.

**Start with [the plain-English system guide](docs/obsidian.md).**
It explains what each layer does, normal editing, and how to fix one broken
layer without rebuilding everything. [Conversion](docs/latex-to-obsidian.md)
and [Syncthing migration](docs/obsidian-sync.md) have separate guides.

This repository is a curated, versioned **reconstruction kit**, not a vault backup.
It contains no research notes, bibliography entries, workspace/recent-file state,
account data, Syncthing database/configuration, or private project plans.

Clone the public repository with `gh repo clone jrhuebers/gobsidian`.
See [NOTICE.md](NOTICE.md) for extraction provenance and component licenses.
This is the canonical source; dotfiles now contains migration pointers only.

## What is here?

| Path | Purpose |
| --- | --- |
| `preset/` | Reviewed settings, all 16 enabled CSS snippets, five custom plugins with offline Fira assets/licenses, shared notation, empty bibliography. |
| `dependencies.json` | Observed app/MathJax/theme/plugin versions, desired activation order, upstream repositories, installed-file SHA-256s and deliberate starter differences. Third-party plugin/theme binaries are **not** vendored. |
| `snapshot.json` | SHA-256 for every preset file. A consistency check, not a signed upstream authenticity guarantee. |
| `bootstrap.py` | Standard-library Python tool: verifies the preset, then copies into an absent or **completely empty** destination. No merge, overwrite, download, activation or reload. |
| `tests/` | Disposable starter/no-clobber tests and synthetic plugin refresh/source-editor lifecycle tests, never real-vault tests. |
| `local-heading-numbers/` | Original numbering source and dependency-free builder for `{-}` / `{.unnumbered}` heading exclusions. |
| `latex-to-obsidian/` | Portable converter 0.1.6, including its bounded plan format, renderer and synthetic tests; no machine-local plans or research corpus. |
| `skills/latex-to-obsidian/SKILL.md` | Optional assistant workflow for faithful, human-planned conversion. |

## Migration: choose ONE route

### A. Existing real notes — preferred

Follow [obsidian-sync.md](docs/obsidian-sync.md). Let Syncthing finish copying
`~/vaults/notes` and its `.obsidian` folder, then open that **existing** vault.
This transfers the real bibliography and the exact running plugins/theme too.
The machine-local Pandoc executable path still needs checking on the new device.
Do not run bootstrap against that vault, replace its settings from this starter,
clone its Git metadata separately, or configure Obsidian Sync as a second writer.
Syncthing is not an independent backup.

### B. Empty reconstruction / safe experiment

Use an unshared scratch folder first. Python 3.9+ is required. On macOS the
normal dependency installation is `brew install --cask obsidian` and
`brew install pandoc`; retain existing installs and respect institutional policy.
No TeX distribution is needed merely to edit/render native Markdown math.

```sh
cd ~/gobsidian
python3 bootstrap.py --check
python3 bootstrap.py --vault "$HOME/obsidian-starter-preview" \
  --pandoc "$(command -v pandoc)"
```

If Pandoc is not installed yet, omit `--pandoc`: bootstrap records the command
`pandoc`, which you can replace later in Better Pandoc Reference List settings.
An absolute executable path is safest for macOS GUI apps, whose PATH may differ
from your terminal. A supplied empty `--pandoc` value is rejected.

Open the resulting directory as a vault. **Do not use a live/synced vault as the
destination.** A `.git` directory, `.stfolder`, existing settings, or even one user
file makes a destination nonempty and causes refusal. Failed copying leaves
partial files for review; use another fresh target instead of forcing a retry.

Before expecting the complete appearance:

1. Install **Minimal** (observed version 8.0.0) through Appearance → Themes.
2. Install the three third-party plugins in the desired activation order:
   Loupe, Extended MathJax and Better Pandoc Reference List. Heading Decorator is
   recorded as an optional legacy alternative, **not** a plugin to enable with
   Local heading numbers. Prefer
   the recorded versions/reviewed release assets; current catalog releases may
   differ. Loupe may require manual release installation rather than the catalog.
   Copy only `main.js`, `manifest.json`, and `styles.css` when supplied, not whole
   source trees or another vault's settings. Preserve upstream license notices.
3. Compare the release files with the observed SHA-256s where exact reconstruction
   matters. A mismatch requires version/content review, not relabeling as verified.
4. Trust and enable community plugins yourself in the desired order in the lock.
   All eight IDs are recorded, but the starter's activation list is deliberately
   `[]`. The five custom plugin directories are already installed locally.
   For an existing vault, disable legacy Heading Decorator before enabling
   Local heading numbers, then reopen a note; never run both numbering plugins.
   Enable **Local source editor before Loupe**: Loupe also claims `.tex` files.
   For an existing installation, disable Loupe, enable Local source editor, then
   re-enable Loupe; do this yourself, without replacing the current activation list.
5. Check Extended MathJax → `_math/preamble.sty`, and Better Pandoc Reference List
   → the actual Pandoc path and `_bibliography/refs.bib`, compact alphabetic CSL,
   Zotero off.
6. Reload/reopen the scratch vault when you choose; verify the guide's checklist.
   This script never opens Obsidian or enables its CLI.

The starter also disables the Obsidian Sync **core capability** to discourage a
second sync mechanism. The observed live `sync: true` capability flag was not
proof of an active Sync account. No account settings were inspected or exported.

**Cmd+S is mapped to the local delimiter-conversion command.** It does nothing
until that plugin is enabled; native autosave still works. The conversion affects
the whole active note, including literal code examples, and is one undoable edit.

The bibliography is intentionally empty: native `[@key]` citations need your own
matching BibTeX entries. The bundled `_bibliography/compact-alphabetic.csl`
provides author/year labels with disambiguating suffixes and IEEE-format entries;
its original attribution and CC BY-SA 3.0 license are retained. The plugin's URL
points to that style in gobsidian and may still need network/cache for style and
locale resolution. Font loading is offline; fully offline citation rendering is
not claimed.

**Local source editor** makes vault `.csl`, `.sty`, `.tex` and `.bib` files
visible and editable as literal plain text in their own pane, using 14px monospace. It uses native
autosave, not Markdown rendering or delimiter conversion; opening a file does
not reformat it. It neither compiles LaTeX nor reloads MathJax after preamble
edits. See the [source-file guide](docs/obsidian.md#editing-latex-and-bibliography-source-files)
for activation, registration conflicts and editing details.

## Verify without touching research

```sh
python3 bootstrap.py --check
python3 -m unittest discover -s tests -v
python3 -m unittest discover -s latex-to-obsidian/tests -v
node tests/test_math_spacing_refresh.cjs
node tests/test_source_editor.cjs
node --test tests/test_heading_number_*.cjs tests/test_render_typography.cjs
node local-heading-numbers/build.cjs --check
```

The current portable snapshot passed 23 starter safety tests, four citation-style
checks (two use Pandoc when available), thirteen appearance guards, ten print-CSS
guards, nine source-editor contract checks (including 4,000 seeded Unicode/line-ending
edits), 23 heading-number model/API checks, two render-typography checks, and 80
converter tests.
Rendering/GUI verification is a separate layer; use the system guide and converter
renderer instructions. Fira needs Obsidian's MathJax **4.1 CHTML** engine and falls
back with a notice on incompatibility. Desktop Pandoc plugins and the renderer
adapter are not a verified mobile setup.

## Keeping this kit current

These are copies, **not live symlinks**. Editing your vault does not silently edit
this repository. After a deliberate change:

1. Review just the changed setting/snippet/custom-plugin code. Copy only those
   reviewed pieces to their preset paths; never copy the whole `.obsidian` folder.
2. Keep workspace, caches, accounts, personal bibliography and note content out.
   Keep starter `community-plugins.json` empty and core `sync` false.
3. Update the guide and dependency versions/hashes when relevant. Preserve font
   licenses. A third-party upgrade is a compatibility change, not just a version
   string update.
4. Review `git diff`, then regenerate the hash list for the reviewed preset:

   ```sh
   python3 - <<'PY'
   from pathlib import Path
   import hashlib, json
   root = Path('.')
   path = root / 'snapshot.json'
   data = json.loads(path.read_text())
   files = sorted(p for p in (root / 'preset').rglob('*') if p.is_file())
   assert not any(p.is_symlink() for p in (root / 'preset').rglob('*'))
   data['files'] = {str(p.relative_to(root / 'preset')):
                    hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
   path.write_text(json.dumps(data, indent=2) + '\n')
   PY
   python3 bootstrap.py --check
   ```

   Hash regeneration acknowledges reviewed bytes; it does **not** prove that an
   arbitrary newly copied file is appropriate to publish.
5. Run tests and the fresh-vault smoke check. Commit only the intended files.
   Re-test native MathJax/Fira after Obsidian upgrades. Do not overwrite existing
   research notes to make historical conversion checks pass.

## Removal / rollback

Deleting a scratch starter is a user decision: preserve anything subsequently
written into it. For a real vault, disable an individual plugin/snippet and reload
when appropriate instead of replacing its whole configuration. Keep backups of
current settings and research separately. Removing this kit or the optional CLI
must never delete real notes, shared bibliography, `.git`, `.stfolder`, or hub data.
