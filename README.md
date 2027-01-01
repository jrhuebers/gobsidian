# gobsidian

A reproducible Obsidian setup for mathematical research notes.

**Agents: start with [the setup runbook](docs/agent-setup.md) and [AGENTS.md](AGENTS.md).**
The runbook defines installation, asset destinations, compatibility checks, human
approval/GUI handoffs and a pass/fail/deferred acceptance checklist. The
[system guide](docs/obsidian.md) explains each component and troubleshooting.
[Conversion](docs/latex-to-obsidian.md) and [existing-vault transfer](docs/obsidian-sync.md)
are separate workflows. This is not an unattended installer or a released single plugin.

This repository is a curated, versioned **reconstruction kit**, not a vault backup.
It contains no research notes, bibliography entries, workspace/recent-file state,
account data, Syncthing database/configuration, or private project plans.

Clone with `git clone https://github.com/jrhuebers/gobsidian.git` (or, optionally,
`gh repo clone jrhuebers/gobsidian`).
See [NOTICE.md](NOTICE.md) for extraction provenance and component licenses.
This is the canonical source; dotfiles now contains migration pointers only.

## What is here?

| Path | Purpose |
| --- | --- |
| `preset/` | Reviewed settings, all 16 enabled CSS snippets, seven custom plugins with offline Fira assets/licenses, shared notation, empty bibliography. |
| `dependencies.json` | Observed app/MathJax/theme/plugin versions, desired activation order, upstream repositories, installed-file SHA-256s and deliberate starter differences. Third-party plugin/theme binaries are **not** vendored. |
| `snapshot.json` | SHA-256 for every preset file. A consistency check, not a signed upstream authenticity guarantee. |
| `bootstrap.py` | Standard-library Python tool: verifies the preset, then copies into an absent or **completely empty** destination. No merge, overwrite, download, activation or reload. |
| `tests/` | Disposable starter/no-clobber tests and synthetic plugin refresh/source-editor lifecycle tests, never real-vault tests. |
| `local-reading-selection/` | Original dependency-free source/builder for desktop Reading-selection handoff. |
| `local-heading-numbers/` | Original numbering source and dependency-free builder for `{-}` / `{.unnumbered}` heading exclusions. |
| `latex-to-obsidian/` | Portable converter 0.1.6, including its bounded plan format, renderer and synthetic tests; no machine-local plans or research corpus. |
| `skills/latex-to-obsidian/SKILL.md` | Optional assistant workflow for faithful, human-planned conversion. |

## Setup: choose ONE route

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

Before expecting the complete setup, execute the [agent runbook](docs/agent-setup.md):

1. The human opens the approved starter and decides whether to trust community
   code/disable Restricted Mode before using the plugin catalog.
2. Install/select **Minimal** and install **Extended MathJax** plus **Better Pandoc
   Reference List**. Compare actual versions/assets against `dependencies.json`;
   catalog updates are not automatically reviewed. Exact manual destinations and
   hash verification are in the runbook. Preserve supplied plugin `data.json`.
3. The human enables the plugins in `desired_enabled_order` (nine by default).
   The seven local plugin directories are already copied; starter activation is
   deliberately `[]`.
   Keep Heading Decorator disabled when Local heading numbers is enabled.
   **Loupe is optional, not required**; if chosen, load Local source editor before
   it because both register `.tex`. Do not rewrite activation lists.
   For **Reading selection handoff**, enable it yourself, then **close and reopen
   the note** (or open a new note) so its normal postprocessor runs.
4. Verify preamble, actual Pandoc executable, bibliography, style URL/cache and
   locale. The starter supplies configuration but not real references.
5. Request any necessary toggle/reopen/reload from the human and complete the
   runbook's [acceptance checklist](docs/agent-setup.md#5-acceptance-checklist-do-not-substitute-integrity-tests-for-gui-proof).
   Synthetic checks are not native GUI/export proof. Bootstrap never opens
   Obsidian or enables its CLI.

The starter also disables the Obsidian Sync **core capability** to discourage a
second sync mechanism. The observed live `sync: true` capability flag was not
proof of an active Sync account. No account settings were inspected or exported.

**Cmd+S is mapped to the local math-formatting command.** It does nothing until
that plugin is enabled; native autosave still works. It converts delimiters and
applies basic source formatting across the active note in one undoable edit.
Code examples/metadata are protected; uncertain math is left unchanged with a
warning. Plain single-row displays stay on one source line; multiline displays
put `$$` on its own lines. Supported environment headers/closers, such as
`\begin{aligned}` and `\end{aligned}`, each get their own line, separate from the
content. Plain adjacent subscripted letters gain a source-only
space (`z_jd_j` → `z_j d_j`). See the [rules](preset/.obsidian/plugins/local-math-delimiters/README.md).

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

On macOS, **Local .goblink references** also adds **Copy file** to a file's
context menu: copy the actual file to the clipboard, then paste into Finder or
an app that accepts files. This is separate from **Copy path** and copies a
`.goblink` itself, not its target. See the [file-copy guide](docs/obsidian.md#copying-a-file-to-finder-or-another-app).
The same plugin adds **Copy note source** for Markdown notes: copy the entire raw
source as text, including LaTeX and pending editor changes, without formatting
or saving. See the [source-copy guide](docs/obsidian.md#copying-the-full-note-source).

**Reading selection handoff** (`local-reading-selection` 0.1.0) is an independent,
desktop-only helper for native Cmd/Ctrl+E or the mode button in the same pane.
It maps supported prose exactly and expands math endpoints to whole `$…$` /
`$$…$$` expressions including delimiters, preserving direction with one reveal.
Ambiguity or unsupported generated output fails closed to native behaviour; no
note edits, focus calls or native patches. See its [scope and activation limits](preset/.obsidian/plugins/local-reading-selection/README.md).

Reading-view heading rhythm distinguishes H2 subsections from tighter H3
subsubsection boundaries; H1 retains its separate ruled section geometry.
Source and PDF retain their existing heading spacing.

## Verify without touching research

```sh
python3 bootstrap.py --check
python3 -m unittest discover -s tests -v
python3 -m unittest discover -s latex-to-obsidian/tests -v
node tests/test_math_spacing_refresh.cjs
node --test tests/test_math_list_edges.cjs tests/test_math_formatting.cjs tests/test_goblink_plugin.cjs
node tests/test_source_editor.cjs
node --test tests/test_heading_number_*.cjs tests/test_render_typography.cjs tests/test_pdf_*.cjs
node local-heading-numbers/build.cjs --check
node local-reading-selection/build.cjs --check
node --test tests/test_reading_selection_*.cjs
node tests/reading-selection-browser.cjs  # optional isolated Chrome fixture
```

The portable checks cover starter safety/integrity, citation style (including
Pandoc when available), appearance/print/Source-table CSS, heading/render/PDF and
exact-margin/section-toggle dialog contracts, source-editor lifecycle with 4,000
seeded Unicode/line-ending edits, and 80 converter tests.
The optional Reading-selection Chrome fixture models native public APIs and
MathJax-like DOM; it is not actual native GUI, CodeMirror, MathJax or parser proof.
Human actual-native timing/visibility acceptance remains **deferred**.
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
