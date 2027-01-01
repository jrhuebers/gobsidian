# Agent setup runbook

Read this before installing or configuring anything. This is the execution guide;
[obsidian.md](obsidian.md) explains the individual components. The repository is a
reconstruction kit, **not a marketplace plugin or unattended installer**. No
consolidated plugin has been released. Do not execute the proposed
[community-plugin plan](community-plugin-plan.md) as setup instructions.

## 0. Establish scope and get the human's decisions

Record the repository commit (`git rev-parse HEAD`), OS, destination and chosen
route. Use `git clone https://github.com/jrhuebers/gobsidian.git` for a new checkout;
GitHub CLI is not required. For an existing checkout, use `git pull --ff-only` and
stop on divergence. Do not discard local edits.

Ask the human which route applies:

- **Existing working vault:** follow [obsidian-sync.md](obsidian-sync.md). Transfer
  the actual vault through its established mechanism/approved backup. Never run
  bootstrap against it or overlay the preset. Do not replace existing plugin,
  hotkey, theme or sync configuration with this repository's starter values.
- **New reconstruction:** obtain an approved absolute path outside this repository
  and outside shared/synchronized storage for the initial disposable setup. The
  destination must be absent or completely empty, including hidden files.
- **Existing unrelated vault that should gain these features:** stop and propose
  a separately reviewed file/settings installation plan. Neither bootstrap nor
  the synchronization guide is an in-place merger.

Confirm permission before installing software, changing system configuration or
accessing external services. Respect local institutional/administrator rules; do
not assume sudo. Ask for the user's bibliography location, or explicitly defer
real citations. Never request credentials, private notes or device identities in
this public repository. Do not add a synchronization service as part of setup.

### Responsibility boundary

| Agent can do, with approved scope | Human action / explicit handoff |
| --- | --- |
| Inspect prerequisites, versions, repository files and hashes; prepare staged downloads and an approved empty starter. | Approve destination, setup route, software installation and any elevated permissions. |
| Explain and verify installation files/settings; install reviewed bytes within the approved plan. | Open the vault; decide whether to trust community code and disable Restricted Mode. |
| Supply exact plugin IDs/order, theme selection and configuration values. | Enable plugins, perform catalog installs if that route is chosen, select Minimal, and approve any plugin toggle/reopen/reload. Do not simulate these actions through a private runtime API or activate the runtime CLI. |
| Prepare explicitly approved synthetic smoke files in a disposable vault. | Provide private bibliography/sync information locally; approve pairing or real-vault changes. |
| Run command-line integrity tests and inspect an exported synthetic PDF. | Invoke native PDF export and confirm actual GUI rendering; provide output/results locally if the agent cannot observe it. |

Pause at a handoff and give exact next actions. Do not claim completion based only
on copied configuration. Do not repeatedly ask for approval already granted, but
never infer permission to replace a nonempty vault, force a reload or enable Sync.

## 1. Prerequisites and compatibility preflight

**Validated scope:** desktop macOS. Linux/Windows reconstruction has not been
validated end-to-end; inspect platform paths/shortcuts and report that limitation.
Mobile is not the full setup: Reading selection handoff is desktop-only;
Better Pandoc requires desktop and an external
Pandoc executable. No full fresh-machine GUI installation is claimed as proven.

| Tool/component | Required for |
| --- | --- |
| Git, Python 3.9+ | Checkout and standard-library bootstrap. No pip/npm install is needed for bootstrap. |
| Obsidian desktop | Editing/rendering and native PDF export. |
| Pandoc executable | Better Pandoc Reference List citation processing; observed version is in `dependencies.json`. |
| Minimal, Extended MathJax, Better Pandoc Reference List | Current appearance, shared notation and citation workflow respectively. |
| Node | Optional developer tests/build verification, **not** ordinary vault use. Use the recorded tested Node version (22.23.4), or record another tested version rather than assuming arbitrary Node support. |

On macOS, if Homebrew is already available and installation is approved,
`brew install --cask obsidian` and `brew install pandoc` are normal options. They
install current releases, **not necessarily the reviewed versions**. Do not
install Homebrew, change system Python or acquire administrator access implicitly.
Use official installers/approved platform tools if appropriate; stop and explain
when a prerequisite is unavailable. Check `python3 --version`, `git --version`
and `pandoc --version`. Resolve Pandoc to its executable, verify it runs, and
record the absolute path. For example, run `"/absolute/path/to/pandoc" --version`
and check success/version, not merely the presence of a path string. A GUI's
PATH may differ from the shell's PATH.

### Record the actual running app, not just its installer

Ask the human for Obsidian's **Show debug info** command output or About/version
information, retaining only relevant version facts locally. Record the running
application version and installer version separately when reported. Desktop
auto-updates can run a newer archive than the installed application bundle.
Reading a bundle's package.json alone is not proof of the running version.
Do not enable the Obsidian runtime CLI or open developer tools automatically.

Compare against `dependencies.json`:

- `obsidian` identifies the reviewed running app; `bundled_obsidian` is a separate
  installer observation. Older guide observations are not compatibility promises.
- `pdf_reviewed_app_versions` currently contains **1.14.5 and 1.15.1**. Private
  dialog/popup adapters reject other app versions; ordinary export may still work,
  but exact controls/bookmarks are not guaranteed. Do not remove/broaden guards.
- Fira requires **MathJax 4.1 CHTML**. A plugin's minimum app version is not proof
  of this runtime contract. Check visible diagnostics and actual math rendering.
- CSS page-number margin boxes require Chromium 131+. The installer controls the
  engine independently of an app auto-update. Record the engine only if actually
  identified through approved read-only inspection; otherwise mark it unknown
  and request the native PDF test. Do not infer it from the app version.
- BPR's PDF bibliography adapter is reviewed for **3.1.4** only.

A version/hash mismatch is a compatibility decision: record it, explain possible
losses, and ask whether to review the new version or proceed with documented
limitations. Never silently downgrade a working app or fetch old installers from
untrusted archives. An unknown environment is not an exact reproduction.

## 2. Prepare the empty starter (new reconstruction only)

Run from the repository checkout, using the approved path:

```sh
python3 bootstrap.py --check
python3 bootstrap.py --vault "/absolute/path/to/approved-empty-vault" \
  --pandoc "/absolute/path/to/pandoc"
```

The destination must not be inside **or an ancestor of** the repository source
tree, must not be a symlink, and must contain no files (even `.git`/`.stfolder`).
Bootstrap uses exclusive creates. If interrupted, **do not rerun over the partial
output, delete it or add a force option**; preserve it and obtain a new destination
or explicit cleanup decision.

`--check` verifies preset bytes against `snapshot.json` plus starter invariants;
it does not verify installed applications, upstream release assets or
`dependencies.json`. `--pandoc` records a string; bootstrap does not prove that
the path is executable or compatible. Validate that separately.

The copy already includes seven local plugins, their offline Fira assets, sixteen
snippets, shared preamble, compact CSL, plugin configuration and an **empty**
bibliography. Community activation remains `[]`, core Obsidian Sync is off, and
bootstrap neither opens the app nor downloads/enables anything. No notes or
private bibliography are supplied. Existing-vault transfers skip this entire step.

## 3. Install external runtime assets without replacing settings

Use `dependencies.json` as the version/hash inventory, not an installer. Required:

| ID / theme | Reviewed version | Upstream release index | Destination within the approved starter |
| --- | --- | --- | --- |
| `obsidian-latex` (Extended MathJax) | 0.5.0 | https://github.com/wei2912/obsidian-latex/releases | `.obsidian/plugins/obsidian-latex/` |
| `better-pandoc-reference-list` | 3.1.4 | https://github.com/JuanTejedor/better-pandoc-reference-list/releases | `.obsidian/plugins/better-pandoc-reference-list/` |
| Minimal | 8.0.0 | https://github.com/kepano/obsidian-minimal/releases | `.obsidian/themes/Minimal/` |

**Loupe is optional and omitted from the recommended activation order.** No local
function depends on it. If requested separately, its reviewed version/upstream
remain in the inventory; enable Local source editor before Loupe because both
claim `.tex`. Heading Decorator is a legacy alternative, not a dependency; do not
enable it together with Local heading numbers.

Two installation routes:

1. **GUI/catalog:** the human opens the approved vault and explicitly permits
   community plugins in Settings → Community plugins before using its catalog.
   Install the two required plugins; install Minimal through Settings → Appearance
   → Themes → Manage. Inspect actual versions/files afterward. Current catalog
   versions may differ; do not describe them as hash-matched automatically.
2. **Reviewed manual assets:** resolve the release whose manifest version matches
   the inventory. Do not assume the tag is `vVERSION`; inspect upstream release
   metadata/attached manifest. Stage downloads outside the vault, following only
   the recorded upstream's release links. Plugins need their `main.js`,
   `manifest.json`, and `styles.css` **when supplied**; Minimal needs its
   `manifest.json` and `theme.css`. Compare every recorded asset's SHA-256 and
   manifest ID/version before copying. If upstream cannot supply matching bytes,
   stop for a compatibility decision, not a hash refresh or guessed substitution.

Example verification of a staged plugin (Python standard library, POSIX-shell
invocation; adapt quoting/heredoc syntax for other shells):

```sh
python3 - "/absolute/path/to/staged/plugin" obsidian-latex <<'PY'
import hashlib, json, pathlib, sys
root = pathlib.Path(sys.argv[1])
id = sys.argv[2]
item = json.loads(pathlib.Path('dependencies.json').read_text())['community_plugins'][id]
manifest = json.loads((root / 'manifest.json').read_text())
assert manifest['id'] == id and manifest['version'] == item['version']
for name, expected in item['sha256'].items():
    actual = hashlib.sha256((root / name).read_bytes()).hexdigest()
    if actual != expected:
        raise SystemExit('Mismatch: ' + name)
print('Recorded plugin assets match:', id)
PY
```

For Minimal, compare `manifest.json`'s name/version and both hashes in the `theme`
entry using the same SHA-256 method. Matching hashes identify recorded bytes;
they are not a security audit, release signature or permission to publish them.
Retain upstream licence information. Do not copy whole source archives or plugin
folders. **Never overwrite bootstrap-provided `data.json`** with upstream defaults.
Only install reviewed runtime assets into their exact ID directories. If any asset
already exists, compare first; a differing file needs backup and explicit replacement
approval. Do not write assets while a running plugin might be using/reloading them;
coordinate closing the scratch vault or disabling that plugin with the human.
Use copies, not symlinks. Never vendor downloaded third-party binaries into Git.

For a transferred existing vault, plugin/theme assets and settings normally come
with it. Verify them; do not reinstall the starter's configurations over them.

## 4. Human activation and settings check

If not already open, ask the human to open the prepared directory as an **existing vault**, not create
another vault inside it. Explain community-code trust before disabling Restricted
Mode. Minimal must be installed and selected in Appearance; snippets should show
as enabled. With Loupe absent, enable the nine plugins in
`dependencies.json`'s `desired_enabled_order`; do not rewrite the activation JSON
to simulate this handoff. If native registration needs a reopen/reload, ask the
human to do it when ready. Never force focus, view mode, saving or synchronization.

Verify, rather than blindly reset, these values:

| Component | Setting / expected value |
| --- | --- |
| Extended MathJax | `preamblePath: _math/preamble.sty` (vault-relative); file exists and is nonempty. Set/check in its plugin settings, then user-controlled toggle/reopen if needed. |
| Better Pandoc Reference List | `pathToPandoc`: verified absolute executable; bibliography `_bibliography/refs.bib` unless an approved user path replaces it; Zotero pulling off unless explicitly requested. |
| Citation style | Bundled `_bibliography/compact-alphabetic.csl`; the BPR setting uses its public URL, not automatically the local path. Retain configured locale/style behaviour. |
| Editor | Source default (`livePreview:false`), readable line length on, font16px/line-height1.5; do not change the currently focused pane just to demonstrate it. |
| Hotkeys | Explain that Cmd/Ctrl+S invokes **active-note math formatting/delimiter conversion**, not Markdown Save: code/metadata protected, uncertain math skipped with a warning, one undo step. Plain single-row displays stay on one line; multiline displays put `$$` on its own lines, and supported environment opening/closing commands (such as `\begin{aligned}` / `\end{aligned}`) each get their own line separate from content. Native autosave remains on; source-editor panes handle Save normally. Obtain acceptance or agree a separate shortcut adjustment. |
| Reading selection handoff | Independent `local-reading-selection` 0.1.0, desktop-only. Human enables it, then **closes and reopens the note** (or opens a new note) to run the normal postprocessor; cached rendering is not reverse-engineered. Same-pane native Cmd/Ctrl+E or mode button; no replacement shortcut. Exact supported prose and whole `$…$` / `$$…$$` including delimiters, direction retained, one reveal; ambiguity/unsupported generated output leaves native behaviour alone. No note edits, focus calls or native patches. |
| PDF | Body12pt, footer10pt black, same typeface; exact margins20mm by default; independent H1 page-break toggle; Include date toggle default on (yyyy-mm-dd); title-only cover about35% down printable area. Previously saved native options are not proof that these adapters ran. |

The starter's real bibliography is intentionally empty. Do not invent real
records, access a Zotero account or overwrite user bibliography contents. Ask the
human to provide/import records locally, or mark real citation verification deferred.

### Citation URL/cache caveat

`dependencies.json` records a local CSL hash, while BPR's configured style URL
tracks repository **main**. Those are different verification targets. Compare the
bundled file with its recorded hash; if network use is approved, stage the URL
response separately and compare it too. Do not overwrite local CSL or a provider
cache to make a mismatch disappear. A provider may retain cached styles/locales;
use its normal rendering and a user-approved plugin toggle to verify output.
If the remote style differs, network fails or cache provenance cannot be established,
report the uncertainty. A local file/hash check alone does not establish BPR's
active style. Do not promise fully offline citations: style/locale resolution may
need network. Fira, by contrast, uses bundled local font/metric assets.

## 5. Acceptance checklist: do not substitute integrity tests for GUI proof

Use a disposable vault and obtain permission before creating test notes/records.
Never modify research or the real bibliography to satisfy checks. The agent may
prepare the following fictitious fixtures with exclusive creation; if the paths
already exist, stop and choose approved new ones. For example, exclusive-create
`Gobsidian smoke.md` and `_bibliography/gobsidian-smoke.bib` in the approved
scratch vault. The starter's `_bibliography/refs.bib` already exists: leave it
untouched. Ask the human to temporarily select `_bibliography/gobsidian-smoke.bib`
in BPR's bibliography setting for these tests, then restore their prior choice
when ready. Test/export while the synthetic bibliography is selected. Never
append these fictitious records to a real bibliography silently.

```bibtex
@book{gobsidian-smoke,
  author = {Example, Alice},
  title = {Synthetic Setup Check},
  year = {2026},
  publisher = {Example Press}
}
```

```markdown
---
authors:
  - Alice Example
number-headings: true
---
# Alpha
## Child
Native math $x^2$; shared notation $\R$ and $\E[X]$.

$$
\E[X] = \int x\,p(x)\dd x.
$$

A synthetic citation [@gobsidian-smoke] and an [external link](https://example.org).
Rendered dashes -- and ---; literal code `x--y` must stay unchanged.

> [!theorem] Synthetic statement
> This is a formatting check, not research.

| Item | Description |
| --- | --- |
| A | A deliberately long table cell for checking visual wrapping in Source mode. |

# Aside {-}
This heading must not increment the number counter.
```

Record each item as **pass / fail / deferred**, with what was actually observed:

- [ ] Human confirms trust/activation, Minimal selected, sixteen snippets enabled,
  nine required plugins running; no Heading Decorator/Loupe required.
- [ ] Native math and shared macros render without errors; Fira appears with
  sensible fraction/superscript positioning and no compatibility notice. An
  enabled plugin ID alone does not prove successful font loading.
- [ ] A newly opened note starts in Reading view, and switching to edit shows the
  literal Source editor (not Live Preview).
- [ ] **Reading selection handoff — actual native timing/visibility DEFERRED**
  until human acceptance: after enabling and closing/reopening a synthetic note,
  select the second of two identical words, switch in the same pane with native
  Cmd/Ctrl+E and the mode button; try backward selection, partial inline/display
  math and a prose/math passage. Confirm exact prose, whole math including dollar
  delimiters, retained direction and one visible reveal. Contents stay unchanged;
  subsequent cursor movement/typing is not overridden. Ambiguous/unsupported
  generated selections must retain native behaviour.
- [ ] On screen, the filename title is larger than before with a wider gap to the
  first block, in both Reading and Live Preview. PDF title geometry is separate.
- [ ] `.goblink`: create a reference from an unrelated synthetic note's context
  menu, confirm the italic `↗` entry appears **in that note's own folder**, drag
  it to another folder, confirm it opens the target in a tab, survives the move,
  and that deleting it with Obsidian's normal delete leaves the note intact. Then
  rename the *target* note and confirm the pointer's `target` value follows it. Do not test this on research notes
  that matter.
- [ ] macOS **Copy file**: the human chooses it on a disposable test file and
  pastes into an approved scratch Finder folder. Confirm a real file is copied,
  not path text; the source stays unchanged. For `.goblink`, it is the pointer,
  not its target. Agent tests must not replace the human's general clipboard.
- [ ] **Copy note source**: the human invokes it on a disposable Markdown note
  and pastes into an approved scratch text editor. Confirm the full source,
  including frontmatter/code/LaTeX and pending Source/Live Preview edits, is
  copied unchanged rather than only the selection or rendered text. Check
  Reading mode against saved source. Do not overwrite the general clipboard
  automatically merely to test; synthetic clipboard contract tests are separate.
- [ ] Heading labels appear in Reading/Live Preview, not literal Source; the
  unnumbered marker is hidden in rendered output and its number is skipped.
- [ ] Spacing, section dividers, warm-neutral UI, callout and Source table wrapping
  look correct; list bullets/numbers match normal text ink in rendered/editor
  views. Switching rendering does not rewrite the test note.
- [ ] `.sty`/`.bib`/`.csl`/`.tex` open in the literal source pane. Verify save/undo
  only in a disposable source file; confirm no encoding/EOL rewrite on opening.
- [ ] Citekey completion/rendering and the note's reference list work. A formatted
  label replaces raw citation syntax; citekey is unchanged in Source. Check the
  intended alphabetic style, not just any successful citation render.
- [ ] Human invokes native Export to PDF. Reviewed dialog shows four mm fields
  and independent section-page toggle without unsupported-version notices.
- [ ] Export Title field defaults to the filename without `.md`; a custom literal
  title changes the PDF heading and the suggested Save filename (`Title.pdf`),
  but never renames the note. Final Save name/location remains user-controlled.
  New dialogs default to their own filename. PDF title is not small caps and
  retains its existing size.
- [ ] Actual exported PDF has the selected title/authors, blue linked Contents,
  body12pt, black10pt continuous matching-typeface footers, expected margins,
  title-only cover near35%, optional yyyy-mm-dd date, cited-only References and embedded hierarchical
  bookmarks. Contents has bold section rows, compact subsections, dot leaders
  and right-aligned page references. Click destinations and compare printed page
  references against destination footers; an unavailable-page warning is fallback,
  not a full pass. Inspect bookmarks in a capable viewer.
- [ ] Export with H1 page breaks off flows body sections while generated
  title/Contents/References boundaries remain separate. A normal export without
  these controls/bookmarks is fallback, **not a full pass**.
- [ ] No notes, bibliography, settings, focus or synchronization were changed
  outside the approved test/installation scope.

The human owns GUI export invocation. If the agent cannot inspect the GUI/output,
mark those items deferred and give the human this checklist. Synthetic tests do
not justify marking them passed.

## 6. Optional developer checks and final report

Run the commands under [README: Verify](../README.md#verify-without-touching-research)
when Python/Node are available and testing is approved. Converter tests concern
an optional separate tool, not a prerequisite for everyday editing. No npm
installation is needed for the documented pure Node tests. Browser/render tests
have separate prerequisites and do not activate the real app. For the new helper:

```sh
node local-reading-selection/build.cjs --check
node --test tests/test_reading_selection_*.cjs
node tests/reading-selection-browser.cjs  # optional isolated Chrome; CHROME overrides path
```

This fixture models native public renderer/view/editor APIs and MathJax-like DOM.
It is **not** actual native GUI, CodeMirror, MathJax or native parser proof; human
actual-native timing/visibility acceptance remains **deferred**.

Report: repository commit; route and destination; OS; running/installer/engine
versions or unknowns; actual dependency versions/hash match status; Pandoc path;
configuration deviations; accepted human handoffs; and the checklist's pass/fail/
deferred results. Do not include private records, credentials or device IDs.
Never call this exact reproduction while required GUI checks or compatibility
questions remain unresolved. Preserve staged evidence/backups locally; do not
publish it. Do not delete the scratch vault or test files without permission.
