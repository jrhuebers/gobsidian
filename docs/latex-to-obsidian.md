# LaTeX research projects → native Obsidian notes

This is an **optional import tool**, not a requirement for everyday writing.
It is separate from the Cmd+S math-formatting/delimiter shortcut. Read [obsidian.md](obsidian.md)
first if you want to understand the note-taking system itself.

The repository carries the tool's source in
[`latex-to-obsidian/`](../latex-to-obsidian/), its complete
[plan format and limits](../latex-to-obsidian/README.md), and the optional
[assistant skill](../skills/latex-to-obsidian/SKILL.md).

## The important division of work

**A human chooses the notes; the program does the mechanics.** It does not
invent chapter splits, approve its own plan, rewrite research, correct disputed
formulas, or update previously imported notes. Draft questions, repetitions,
spelling mistakes and unfinished proofs are retained. It is not a complete TeX
interpreter, and a successful AST round trip is not proof of arbitrary TeX's
meaning. Always review the original project against the staged notes.

The supported installation creates **new notes only** and, when explicitly
required, appends minimal shared notation/bibliography. Existing notes are never
overwritten. Current edits and renames outrank historical conversion reports.
There is no force, refresh, cleanup or restore-old-counts mode.

## Run it without an installer

The portable copy is **0.1.6**, derived from the original 0.1.3 converter.
It includes executable/archive/browser path overrides, filename-independent
rendering, bounded source-proven local math-alphabet/symbol expansions, and
reviewed fractional-image/literal-spacing adaptations. Checking out gobsidian does **not** replace
an existing locally installed version or its launcher.

Requirements:

- **Python 3.9+**, standard library only.
- **Pandoc**, on PATH; tested with 3.12, no TeX compilation required.
- For actual renderer validation: **Node 22+**, a compatible installed Obsidian
  app, Chrome/Chromium, and the vault's Local Fira Math/Extended MathJax plugins.
- The destination already has its shared `_math/preamble.sty` and
  `_bibliography/refs.bib` infrastructure; an empty bibliography is fine when no
  source citation needs an entry.

```sh
# This exact path runs the checked-out source; no pip/npm install is needed.
~/gobsidian/latex-to-obsidian/bin/latex-to-obsidian --version
~/gobsidian/latex-to-obsidian/bin/latex-to-obsidian --help
```

Optionally put a launcher on PATH on a **new** machine:

```sh
mkdir -p "$HOME/.local/bin"
ln -s "$HOME/gobsidian/latex-to-obsidian/bin/latex-to-obsidian" \
  "$HOME/.local/bin/latex-to-obsidian"
```

There is deliberately no `-f`: an existing command/symlink causes refusal. Inspect
and back up an old installation before choosing a separate upgrade procedure.
Alternatively, copy the whole converter directory to a new user-local versioned
location and link its `bin/latex-to-obsidian`. Do not copy only the launcher; it
resolves its package's `src/` relative to its own real path.

## Normal workflow

Use new work/staging directories **outside both the source project and vault**.
The default destination is `~/vaults/notes`; `convert --vault PATH` can select a
different existing vault. The compiled document convention is `main.tex`, with
literal confined local includes; the source project is read only.

```sh
latex-to-obsidian inspect /path/to/project --output catalog.json
latex-to-obsidian init-plan catalog.json --output plan.json
# Stop here: agree the filenames and grouping, assign every source unit once,
# choose whether to retain each root heading, then explicitly approve the plan.
latex-to-obsidian convert plan.json --output /path/to/new-stage
latex-to-obsidian validate /path/to/new-stage
latex-to-obsidian render /path/to/new-stage
# Review Markdown, source snapshots, diagnostics and actual rendering first.
latex-to-obsidian install /path/to/new-stage
```

`init-plan` produces an **empty, unapproved plan**. Source hashes must still
match. Native filenames supply note titles; duplicate filename/H1 titles are
rejected. Real sections use ordinary Markdown headings; statements use native
callouts and references use meaningful file-qualified links/block IDs.

The stage retains the plan, source snapshots, candidate/shared backups, exact
math and structural signatures, staged Markdown, syntax-adaptation records,
render log and installation report. Keep this audit separately from the
portable repository. Do not commit research, bibliography records, project
plans or generated notes into gobsidian as configuration.

### Explicit exceptions, not guesses

See the package README for exact schemas. Current bounded features include:

- Typed recovery of explicitly reviewed rough lists/simple tab-separated tables.
- Literal pinned companion Markdown; no automatic import of neighboring drafts.
- Explicit local PNG/JPEG figures, source-hash pinned and byte-preserved. No
  asset discovery, download, SVG execution, raster conversion or overwrite.
  Literal positive decimal fractions in (0,1] of `\textwidth` are accepted
  and explicitly recorded before normalization to native full-column images;
  the TeX print-width fraction is discarded. Arbitrary AST percentages,
  height/angle and combined graphics options remain unsupported.
- Hash-pinned `covered_units` for a unit manually reviewed as already represented
  in a current existing note. This is not semantic-equivalence inference; changes
  to the existing note require review, not restoration.
- Source-proven single-letter math-alphabet aliases to the letter's exact
  `\mathbb` or `\mathcal` body, preserving local meaning without replacing shared
  commands or accents. A separate symbol alias permits only source-declared
  `\setminus` → `\smallsetminus`. Both require exact declaration proof and
  explicit occurrence counts; neither is a general replacement hook.
- Counted `layout_omit` entries can explicitly omit one complete literal
  `\vspace{positive dimension}` in `pt/mm/cm/em/ex`. No macros, nested TeX,
  suffix/prose or automatic omission: unapproved prose `\vspace` still fails.
- Optional native anchors for top-level labeled displays, with necessary block
  separation recorded. Ambiguous unsupported labels still fail.

Unknown commands/environments, arbitrary figures/graphics options, executable
body definitions and ambiguous constructs fail for review instead of silently
vanishing. Do not bypass checks with a general search/replace or old one-off
project script.

## Rendering on another machine

The bundled adapter is tested with the observed macOS app layout and MathJax
4.1 CHTML/Fira. `render` always supplies an explicit JSON file list; the adapter
has no fallback to particular personal research filenames.

Environment overrides select the **installed executables/assets**, not new
software to download:

| Variable | Default / purpose |
| --- | --- |
| `OBSIDIAN_PANDOC` | `pandoc` on PATH; the renderer's bibliography/Markdown parser. The Python converter also needs Pandoc on PATH. |
| `OBSIDIAN_APP_ASAR` | `/Applications/Obsidian.app/Contents/Resources/obsidian.asar`; supply the actual installed archive elsewhere. |
| `OBSIDIAN_CHROME` | `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; supply an installed Chrome/Chromium executable. |
| `OBSIDIAN_MATH_FILES` | JSON array file of explicit Markdown paths; supplied automatically by the CLI. |
| `OBSIDIAN_MATH_PREAMBLE` | Candidate preamble path; supplied automatically by the CLI. |

Example for the usual macOS Pandoc path:

```sh
OBSIDIAN_PANDOC="$(command -v pandoc)" latex-to-obsidian render /path/to/stage
```

For Linux or Windows, use the actual app archive/browser paths and a compatible
MathJax/Fira setup. Do not assume desktop layout or GUI-app PATH matches macOS.
These platforms and mobile are **not claimed as GUI-verified**. If the adapter
cannot support the installed renderer, supply a reviewed compatible
`render --script PATH --node PATH` adapter; it must genuinely test all math,
preamble/font loading and built-in-name conflicts, not just print a fake PASS.

Actual tests use a temporary browser profile and loopback-only HTTP. They do not
open the working Obsidian window, enable Obsidian's runtime CLI, reload a vault,
rewrite notes, or install dependencies. A failed renderer blocks installation;
changed renderer code needs a new render. Preamble additions are tested against
**current** vault notes and the actual MathJax macro/delimiter registry, not only
against old fixture counts. Existing-note edits after that check require rerender.

## Safety, maintenance, and tests

```sh
python3 -m unittest discover -s ~/gobsidian/latex-to-obsidian/tests -v
```

The current portable release passed **80 disposable/fault-injection tests**.
Machine-local corpus plans and live research harnesses are deliberately absent.
New fixtures should use synthetic text and temporary vaults. No old count or
snapshot is authorization to rewrite the current research vault.

Installation rechecks source/shared hashes and uses exclusive creation.
Preamble/bibliography changes must preserve existing bytes as a prefix. If a
partial failure occurs, only unchanged files newly created by that attempt can
be removed. Successful shared appends and concurrent user edits are **never**
rolled back by truncating/restoring old shared files. Preserve the failed-stage
report and compare current state before retrying.

No note reload is needed merely because new Markdown files arrived. Shared
preamble/plugin-code changes require a user-controlled reload; none is forced.
For rollback/removal, remove only an identified launcher/package if desired,
never research notes, shared bibliography, Syncthing metadata, or user edits.
