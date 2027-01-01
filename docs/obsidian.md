# Obsidian notes: how the setup fits together

For installation, agents must first follow [the setup runbook](agent-setup.md),
including its human handoffs and acceptance checklist. This component reference
originated from the **notes** vault (`~/vaults/notes`); that is an example path,
not a destination to create or overwrite on another machine.
The important idea is simple: your notes are ordinary Markdown;
Obsidian renders them, and a small set of optional layers makes them comfortable
to read. Most customization changes the presentation, not the stored text.

The original baseline inspection used bundled Obsidian **1.14.5**, **MathJax
4.1.3** and **Minimal 8.0.0**. The subsequently reviewed running app is **1.15.1**:
a desktop auto-update can supersede the installer bundle. Both 1.14.5 and 1.15.1
are reviewed for the private PDF adapters; no arbitrary later version is implied.
Use `dependencies.json` and the runbook to record the actual running app and
installer separately. These are compatibility observations, not proof of a fresh
machine's GUI setup. Paths/version observations here are not portable defaults.

## Start here: the everyday workflow

1. Write in **Source mode** when you want predictable Markdown and TeX text.
2. Switch to **Reading view** to see the finished page, equations and callouts.
3. Use **Live Preview** only if you prefer rendered pieces while editing.
4. Use dollar delimiters for math. Obsidian already understands them.
5. Treat **Cmd+S as a math-formatting command**, not a necessary save action.

| View | What it is for | What to expect here |
| --- | --- | --- |
| Source mode | Edit the actual Markdown | Delimiters, heading marks and callout syntax remain visible. |
| Reading view | Read the rendered note | Justification, section rules, run-in headings and source-aware equation gaps. |
| Live Preview | Edit with some rendered content | Math widgets and Markdown styling, but not every Reading-view layout rule. |

The saved setting is **`livePreview: false`**. That selects Source rather than
Live Preview as the editing style; it does not disable Reading view or say which
pane is currently open. Use the note menu/command palette to change view, and
Settings → Editor to choose the default editing mode. This guide does not change it.

Other current basics: readable line length and line numbers are on, spellcheck
is off, strict line breaks are off, and links update automatically when renamed.
A blank line separates paragraphs; an ordinary single newline need not force a
new rendered line. Obsidian's usual autosave continues to save edits. The saved native PDF-export
preset is Letter/portrait, filename included, margin `0`, downscale 100%. New
notes open in **Reading view** (`defaultViewMode: "preview"`); writing still uses
the literal Source editor (`livePreview: false`), so "default view" is separate
from the Source/Live-Preview editing style. That
is distinct from a source LaTeX project's page size or Pandoc export.

## Editing LaTeX and bibliography source files

**Local source editor** (`local-source-editor`) registers `.csl`, `.sty`, `.tex`
and `.bib` files in the vault, so they appear in the file browser and open in an
editable plain-text pane. These are literal source files, not Markdown notes or
rendered LaTeX documents. Only files **inside the vault** are covered; this does
not import or expose external LaTeX projects.

Enable it manually in Settings → Community plugins. **Loupe is optional and not
part of the recommended installation. If chosen, load this editor before Loupe**,
which also registers `.tex` for read-only preview. With Loupe already running,
disable Loupe, enable Local source editor, then re-enable Loupe. The recorded
desired order puts the source editor first; the starter still enables nothing.
Existing registration owners are not forcibly replaced. If a conflict remains,
use the file's **Edit source** context-menu item or **Edit active source file**
command to deliberately open the editable pane instead of the default viewer.

A `.csl` file is a **Citation Style Language** XML document: it controls citation
labels, bibliography formatting and sorting. The compact-alphabetic CSL is an
intentional part of this setup and should be kept; `.bib` holds the actual
reference records. `.cls`, by contrast, is a LaTeX document-class file and is not
registered by this editor.

The editor uses a native textarea with ordinary selection, undo/redo and
horizontal/vertical scrolling. It is **14px monospace** plain text, **not** a syntax
highlighter or the Markdown CodeMirror editor. Opening/refreshing does not save
or reformat a file; existing line endings, BOM and lack of a final newline are
preserved. Changes retain untouched line endings and use the file's existing
newline style for inserted text. No automatic delimiter conversion, citation
rewriting or TeX execution occurs. Markdown's delimiter-conversion hotkey does
not apply here; Cmd/Ctrl+S within this pane requests an ordinary save.

Actual edits call Obsidian's public `TextFileView.requestSave()` (two-second
debounce). Native `TextFileView` handles saving on file unload and external-file
updates/merging; this is not a separate sync/conflict-locking implementation.
The plugin makes no independent vault writes, network requests or shell calls.
Disabling it removes its registrations through the native plugin lifecycle;
source files remain ordinary files. It does not compile `.tex`, validate BibTeX,
or reload Extended MathJax: preamble changes still need a user-controlled
MathJax plugin/vault reload. Test coverage is synthetic lifecycle/round-trip
verification, not a claim of working-app GUI verification.

## Native math, shared notation, and the Fira font

Inline math is `$x^2 + y^2$`. A display equation uses dollars on separate lines:

```markdown
The following is one display:
$$
\E[X] = \int x\,p(x)\dd x.
$$
```

Dollar math is **native Obsidian/MathJax**, not a feature supplied by the local
font plugin. Plain `$x^2$` should work even without the optional math helpers.
MathJax is a TeX-like math renderer, not a full LaTeX installation: document
classes, arbitrary packages and a complete paper preamble do not carry over.

**Extended MathJax** (`obsidian-latex`) loads the vault-relative
[`_math/preamble.sty`](../preset/_math/preamble.sty) once at plugin load.
It defines shared notation such as `\R`, `\E`, `\Prob`, `\dd`, `\L`, `\argmin`
and named operators. You do not import it in every note. Its `\sfrac` deliberately
uses `\frac` because MathJax does not load LaTeX's `xfrac` package.
After editing this preamble, reload/reopen the vault and then reopen the note.
The plugin setting is `_math/preamble.sty`; a wrong or missing path can make the
plugin create an empty preamble instead of loading your intended definitions.

**Local Fira Math** supplies the real Fira Math font **and matching MathJax
layout metrics**. It is not a CSS-only font substitution or a command that turns
all mathematics upright. Explicit alphabets such as `\mathbb`, `\mathcal` and
`\mathfrak` keep their mathematical meanings; the note's TeX is unchanged.

The bundled official font package is `@mathjax/mathjax-fira-font@4.1.3`.
Local CHTML components, dynamic metric data and WOFF2 assets are loaded from the
plugin's `font/` directory. No system-font install, npm install, second MathJax
engine or runtime font download is needed. Metric blocks are preloaded because
Obsidian performs synchronous math conversions. See the bundled
[README](../preset/.obsidian/plugins/local-fira-math/README.md) and
[implementation](../preset/.obsidian/plugins/local-fira-math/main.js).

Compatibility matters: the plugin explicitly requires **MathJax 4.1.x with
CHTML output**, and its manifest requires Obsidian 1.14.0 or later. It uses some
MathJax internals, so re-test after application updates. On a failed compatibility
check or load it shows a notice and preserves/restores the original renderer.
Disabling it restores renderer references; already-rendered equations need a
note/vault refresh. Ordinary dollar math should still render in the default font.

### Equation spacing follows the source

The `compact-display-math` snippet and **Source-aware Math Spacing** work together.
In Reading view, a source blank line before a display requests paragraph space
**above** it; one after requests paragraph space **below** it. The two sides are
independent. Without a blank line, the current compact gap is **6px**, or
**4px for displays inside lists**.
With one, the source-aware equation gap remains **2rem (32px at 16px body
text)**. This is separate from the tighter 24px ordinary-prose paragraph rhythm.
When a display ends a callout body's final paragraph, or is its final standalone
math block, the box's existing padding owns the bottom inset: its terminal math
margin is zero, rather than adding the
blank line outside the callout as extra space inside it. Paragraph-contained
math requires a genuine text-aware end marker, so prose after an equation is not
mistaken for an empty tail. Interior equation/prose gaps and the margin above the
final display are unchanged.

This avoids treating every display as a whole new paragraph. In callouts, an
empty quoted line (`>`) also counts as a paragraph break. Fenced code,
frontmatter and inline code are excluded by this spacing helper. It checks actual
paragraph edges, including text nodes, so math in the middle of prose does not
remove the paragraph's outer margins. It marks rendered elements only: no note
writes or independent vault reads. Without reliable render coordinates, it
leaves the compact CSS fallback rather than guessing. Live Preview already
shows source blank lines and gets compact widget padding instead.

Blank-line-only edits can leave the HTML unchanged, causing Obsidian to reuse
old spacing markers. Helper 0.1.4 invalidates affected open previews on editor/vault
changes and coalesces metadata-only refreshes with a cancellable 150ms debounce.
Retained postprocessor contexts supply current source positions; mounted and
cached sections update without clearing/rebuilding the preview. This avoids the
extra height collapse/scroll clamp caused by the old forced full rerender.
Editing views wait until Reading mode opens; embedded renderers retain their own
markers, and unrelated notes are not refreshed. It does not set scroll positions,
switch modes, move focus, save files or reload the app. Native mode-switch scroll
mapping remains approximate because Source and Reading layouts differ.
After updating the plugin code, toggle **Source-aware Math Spacing** off/on once
in Community plugins to load it; subsequent spacing edits need no restart.

### Cmd+S formats math; it does not mean “save now”

**Local math delimiters: Format math (whole active note)** is bound to **Cmd+S**
on macOS (**Ctrl+S** elsewhere) in Source mode or Live Preview. Version 0.2.2
extends delimiter conversion with small, conservative formatting rules:

- Pair `\(…\)`, `\[…\]`, `$…$` and `$$…$$`, converting the first two to dollars.
- Trim inline delimiter-edge whitespace; normalize ordinary whitespace and
  spacing around relations and binary `+`, without inferring unary signs/minus.
- Separate plain adjacent subscripted letters (`z_jd_j` → `z_j d_j`) without a
  rendering change. This narrow rule leaves grouped expressions and macro-led
  remainders alone rather than guessing arguments or script grouping.
- Plain single logical display rows use `$$ expression $$`; explicit rows and
  supported structured environments use opening/closing `$$` on separate lines.
  Each supported `\begin{…}` / `\end{…}` also gets its own line, separate from
  content, even in one-row `aligned`. Simple `[t]`, `[b]`, `[c]` positions remain
  attached to `aligned`/`gathered` opening headers.
- Preserve explicit TeX spacing, row commands/spacing, literal text and unknown
  macro arguments. Source blank lines outside math keep their existing meaning.
- **Skip code examples, initial YAML and Markdown comments.** This deliberately
  replaces the older conversion-inside-code behaviour. Indented code is treated
  conservatively, including ambiguous four-space-indented list content.
- Leave uncertain constructs unchanged and show a brief source-line warning.
  Comments/definitions and unsupported environments are not rewritten. If pairing
  is ambiguous, stop there rather than reinterpret later prose as math.
- Process only the active note, in **one native undoable editor transaction**.
  This is not a full TeX/MathJax checker, algebra tool, or batch-vault action.

Native autosave is unaffected; there are no custom file writes, timers or
background formatting. Existing command/hotkey IDs are retained and native
`editor:save-file` remains unbound in Markdown to avoid conflict. Toggle **Local
math delimiters** off/on after updating its JavaScript. A no-op makes no edit.
To remove this workflow, disable the plugin/remove its hotkey override, and remove
the empty native-save override to restore Obsidian's default shortcut. See
[hotkeys.json](../preset/.obsidian/hotkeys.json) and the
[formatter README](../preset/.obsidian/plugins/local-math-delimiters/README.md).

## Callouts, headings and labels

Callouts are ordinary Obsidian blockquotes, with custom styling for research:

```markdown
> [!theorem] Theorem 1 — A useful statement
> Let $x \in \R$. Then the statement goes here.

> [!proof] Proof
> Give the argument here.
```

Use `theorem`, `lemma`, `proposition`, `remark` or `proof` as the callout type.
The first four get warm-grey styling and different icons. Proofs have a
neutral transparent style and a visual end-of-proof square. Keep `>` on blank
lines within a callout. You can write an explicit title/number yourself; this
CSS does **not** implement theorem counters or LaTeX cross-reference machinery.
Callout bodies use an **8px entry gap** below the title and no trailing margin
on their last block. The existing box padding supplies the bottom inset instead
of stacking a full paragraph margin on top of it. Interior paragraphs follow
the ordinary prose rhythm; equations retain their separate source-aware rules.
This applies to native
callouts generally, not to ordinary prose outside the boxes. The body uses
`display: flow-root` with visible overflow so it contains paragraph margins
without becoming a nested scroll viewport; tiny glyph/line overflow must not
make the whole box scroll.

For durable references, use ordinary Obsidian heading links or block IDs rather
than assuming a displayed heading number is a permanent label.

**Local heading numbers** adds display-only H1–H3 numbering in Reading and Live
Preview, not Source. H4–H6 remain unnumbered. It replaces the optional legacy
**Heading Decorator** for this workflow; **do not enable both**. Disable Heading
Decorator, enable Local heading numbers yourself, then reopen an existing note
once. No activation or app reload is forced by deployment. The existing
`heading-decorator-levels` snippet works with both implementations. Prose-heading
labels match their heading colour at **full opacity**, rather than the upstream
20%. Reading labels inherit the heading ink; Live Preview/Source labels use the
matching H1–H3 theme colours. Before-heading labels have a **0.5em gap** after
them (about9–11px at the current H1–H3 sizes, up from6px). Local Reading labels
use the original extension's **250ms ease-out** hover-in/out timing, scoped to
paint-only translation; heading text/layout and movement distance stay unchanged.
The enabled appearance snippet hot-updates this rule and respects reduced motion. The snippet takes
precedence over the plugin's per-label opacity setting. It does not hide headings
or folding controls, change counters, or affect outline/sidebar labels. The gap
is deliberately horizontal; ordinary wrapping remains native. This numbering is
presentation, not `\label`/`\ref`.

Disable numbering for a **whole note** in Local heading numbers with frontmatter:

```yaml
---
number-headings: false
---
```

`number-headings` replaces the old helper property `heading`; that old key no
longer controls the local helper. The optional, unchanged legacy Heading
Decorator still has its own original property contract.

With **Local heading numbers enabled**, both Pandoc-style suffixes work:

```markdown
## Background {-}
## Details {.unnumbered}
```

These exact, whitespace-separated trailing attributes are equivalent. A marked
heading neither increments its counter nor resets deeper counters; descendants
continue the preceding state (it is not an unnumbered subtree). Reading hides the
suffix without replacing heading/math/link/fold elements. Live Preview hides it
on inactive headings and shows it for editing; Source remains literal Markdown.
The legacy Heading Decorator does **not** recognize these attributes.

The helper makes no note writes or core metadata mutations. Exact plain outline
labels are cleaned while native line-based navigation stays intact. Rendered
Markdown clicks and Source/Live Preview Ctrl/Cmd-clicks on native Wiki-link
tokens can resolve clean heading links through copied metadata; native autocomplete, rich/ambiguous outline labels, hover previews, external
Obsidian URIs and third-party tools may still show/require the authored suffix.
Use the native marker-bearing link there. Universal clean heading-ID integration
is not claimed. Its conservative source scanner supports top-level ATX and
single-line Setext headings, not all complex nested/multiline Markdown.
See the [helper README](../preset/.obsidian/plugins/local-heading-numbers/README.md)
for exact scope, cleanup and testing limits. No native GUI verification is implied.

Reading numbering reconciles retained native sections after insertions/removals,
not just newly postprocessed headings. A coalesced, event-driven refresh and
lifecycle-bounded public-container observer keep reused labels current without
rebuilding the preview, reading source files or changing scroll/focus. Own number
span mutations are excluded to avoid refresh loops.

## Native PDF export and rendered dash typography

With Local heading numbers **0.3.0+** enabled, native **Export to PDF** uses all
six heading levels for numbers, respecting the same `{-}` / `{.unnumbered}` and
whole-note `number-headings: false` exclusions. It counts the complete export's original
heading attributes, not the currently mounted Reading fragments or a reread of
the changing file. The optional filename heading is not a numbered section.
Nested callout/embed headings and custom/Pandoc exporters are not included in
this top-level native-PDF adapter.

The enabled appearance snippets remove the decorative H1 divider/end rules and
screen-only large gaps **on paper only**. The export starts with a dedicated
large title sheet in ordinary casing and the original pre-first-H1 introductory text,
with an optional centred `authors` list beneath the title, then a separate
indented H1–H3 **Contents** list with real PDF destination links, bold section
rows, compact subsection rows at 93% size, widely spaced dotted leaders, a wider number/title
gap and right-aligned page references. The export dialog's **Title** text field
starts with the note's filename (without `.md`); edits change this PDF's
literal displayed title and suggest the same name plus `.pdf` in Save. Invalid
filename characters become hyphens; an empty title uses the note name. The Save
dialog retains final name/location and overwrite control; the note is not renamed. Each new dialog
starts from its own filename, rather than remembering another note's custom title.
The export dialog also offers **Include date** (default on), adding the current
local date in `yyyy-mm-dd` format beneath the title/authors, using the body font.
Physical page numbers include the title
and Contents pages and match the footer. They are read from in-memory native
PDF drafts using Obsidian's built-in PDF.js, then verified against a second draft
before the ordinary native save. At most three draft passes are allowed; no
screen-height approximation, extra PDF engine, draft file or finished-PDF rewrite
is used. Missing APIs/destinations or unstable pagination produce a visible
Contents warning and omit page numbers rather than guess. TOC exports take extra
print passes; exports with `pdf-toc: false` do not. By default every real H1 starts a new page, including the
first section after the TOC. H2–H6 do not force new pages. Long introductions and
TOCs paginate naturally. Authored horizontal rules remain content. Page numbers
run continuously at bottom centre, in the main text's print typeface and black
ink (10pt footer; body stays 12pt),
in the bottom page margin. Exact mode defaults to 20mm on all four sides;
the older native-preset path retains a 16mm footer reserve. CSS page margin boxes need a
recent installer/Chromium engine (131+); app updates alone do not update an old
installer engine. Existing paper size, orientation and scaling settings stay yours.

PDFs also embed an actual **outline/bookmark tree**, separate from the printed
Contents list. Chromium builds hierarchical H1–H6 bookmarks with real page
locations, including the title, Contents and References headings. The tree uses
clean accessible heading names, not decorative number spans. It remains enabled
when `pdf-toc: false` suppresses the printed list; `pdf-toc-depth` only controls
the printed list. This is not PDF-reader-sidebar automation or a PDF/UA claim.

**Exact margins:** on inspected desktop Obsidian1.14.5 / 1.15.1, the native export dialog gains an
**Exact PDF margins (mm)** toggle (initially on) and labelled Top/Right/Bottom/Left
fields, default **20mm each**, in 0.1mm steps. These apply equally to title,
Contents, body/continuation and References pages. Print-only Reading padding,
the title-only inset and H1's extra top margin are removed, rather than stacking
with physical page margins. Body remains 12pt at 100%.

A separate **Start each section on a new page** toggle defaults on. Off lets H1
body sections flow naturally; the first body section still follows front matter
on its own page. Title, Contents and generated References remain separate sheets
(an authored References H1 remains a body section). H2–H6,
numbering, TOC links and bookmark hierarchy are unchanged. It works independently
of exact margins and is remembered with the plugin's export preferences.

Active values must be finite, 0–100mm; bottom must be **at least 12mm** for the
footer and paper/orientation must leave 30mm width / 40mm height for text. Invalid
values block Export with an explanation. Turn exact mode off to restore the
original preset controls and values. Only a valid explicit Export click saves
plugin-owned preferences; native settings stay native, and no note is edited.
Like native settings, preferences can save even if the following file dialog is
canceled. Close/reopen the export dialog after toggling the updated helper.

This is a version/shape/app-guarded **private dialog adapter**, not a supported
core-dialog extension API. It reversibly discovers the PDF instance via public
Modal.open, snapshots before native Export, and preserves the close→print handoff.
The export-popup bridge consumes a copied marker and installs one numeric CSS
page rule (the single margin authority), stripping marker/legacy margin options
before IPC. No app binary/shared IPC/finished-PDF patch; all native rendering,
file-choice, save/open and errors remain native. Chromium's PDF coordinate
quantization still applies; this is not physical printer calibration. Unknown
versions/contracts are declined. An unavailable popup adapter warns and can fall
back to native layout, so review the output; recheck after upgrades, and do not toggle the
helper while an export is running. Desktop may load a per-user auto-update newer
than the `.app` bundle: the guard uses the actual running API version, which is
included in unsupported-version diagnostics. Inspect that update before adding
another supported version.

**Title-only covers:** when the front page contains only the filename title and
optional authors, that block is optically centred about **35% down the printable
page area**, rather than at its exact midpoint, and stays horizontally centred.
It follows the chosen paper, margins, orientation
and print scale. There is no fixed-height clipping: covers with introductory
prose retain ordinary top-aligned flow and natural pagination.

**PDF link colour:** Contents entries (including their numbers), hyperlinks,
footnote anchors and bibliography URLs use the same print-only blue **#1565c0**.
The Contents page references, dot leaders, Contents heading and ordinary body
heading numbers stay in normal ink.
Existing underline choices and destinations are preserved; colour does not add
or repair cross-note destinations stripped by native export. Reading/editor/UI
link colours remain unchanged.

The inspected Obsidian1.14.5 / 1.15.1 dialogs do not forward outline flags. A narrow
**private, version-guarded transport adapter** therefore replaces only the
short-lived export popup's own `window.electron` namespace with a forwarding
proxy. Its one `print-to-pdf` request receives a COPY of native options with
`generateTaggedPDF` and `generateDocumentOutline` enabled. The main window,
shared Electron/IPC objects/functions, app code and saved settings are not
patched. Native save/cancel/open/error handling remains native; no finished PDF
is rewritten. Cleanup restores the owned namespace. App upgrades need review;
unknown app versions/unsupported bindings or known Electron engines below29
are declined with a visible notice, not guessed. The inspected **1.14.5 and
1.15.1** contracts are supported for this bridge; later versions need review.

For LaTeX-like names beneath the PDF title, use a YAML list:

```yaml
---
authors:
  - "Alice Example"
  - "Bob Example"
number-headings: true
---
```

Names are literal plain text, in authored order, centred and wrapping across
rows as needed. The existing introductory text follows the author block.
Absent/empty authors lists add no block. Invalid lists produce a visible PDF
diagnostic rather than silently losing an author; affiliations and person-note
lookups are not inferred. The PDF uses its frontmatter snapshot, not a reread.

A final **References** page clones only the current note's rendered cited entries,
in the existing CSL order/format, through a read-only compatibility bridge to
Better Pandoc Reference List **3.1.4**. The bridge uses a version-guarded private
provider lookup/cache contract, not a stable Obsidian API; provider upgrades need
review. No bibliography-file reads, Pandoc execution, cache/sidebar changes or
Reading refresh are introduced. Missing/unresolved entries or an incompatible
provider yield visible PDF diagnostics rather than fabricated references. Existing
rendered CSL bibliography blocks are not duplicated; nested-note bibliographies
are not covered. Optional frontmatter `pdf-toc: false`, `pdf-bibliography: false`,
and integer `pdf-toc-depth: 1`–`6` control these export-only sections. Source files
are not edited. The title is still generated if native “include filename” is off,
without changing the saved export option.

Reading/PDF prose and heading text renders `--` as an en dash (`–`) and `---` as an
em dash (`—`), without changing Markdown or link IDs. Code, math, links/URLs, SVG
and properties are excluded. Raw Source/Live Preview typing remains unchanged;
use inline code for literal dash runs. This is not general TeX/smart-quote parsing.

After copying a new helper **JavaScript** version, toggle Local heading numbers
off/on yourself and reopen the note before testing an export. CSS snippets usually
hot-update. No automatic activation, PDF command invocation or reload is forced.
Body print size remains the existing 16px (12pt) at 100% export scale unless you
deliberately choose a print-only override. These rules are verified with synthetic
DOM/public API fixtures and actual Chromium-generated PDFs, not a forced native
Obsidian GUI export.

## Citations: three separate pieces

**Better Pandoc Reference List** recognizes Pandoc-style citekeys, offers
completion/tooltips, renders citations and provides a formatted reference list
for the current note. A typical source citation is `[@example-key]`; that is a
placeholder, not an assertion that such an entry exists in your bibliography.

1. **The plugin** supplies the Obsidian UI and citation rendering.
2. **Pandoc**, an external executable, performs bibliography processing.
3. **The shared bibliography** supplies the records for the citekeys.

Current configuration uses `/opt/homebrew/bin/pandoc`, the vault-relative
`_bibliography/refs.bib`, the bundled **compact alphabetic** CSL style,
`en-US`, a 400ms tooltip delay, completion enabled, and citation rendering in
both editing and Reading modes. Zotero pulling is **off**. The bibliography's
contents were not inspected for this guide and are not part of the starter.
An empty starter cannot resolve your real citations until you supply it.

The executable path is machine-specific: use the actual Pandoc path on the new
machine, not blindly the Homebrew path above. A configured path is not proof
that Pandoc runs. The plugin loads the style from its gobsidian raw-GitHub URL/cache, so style or
locale acquisition can still fail independently of the bibliography and Pandoc.
The same style is bundled at `_bibliography/compact-alphabetic.csl` for explicit
local/Pandoc use; the plugin's configured URL is recorded in `dependencies.json`.
This plugin is desktop-only. It is not needed for native dollar math, and
Pandoc export is not the same operation as Obsidian's native PDF export.

Citations now use labels such as **[HoJA20]** and **[SSKK21]**, not note-local
numbers. The processor constructs compact author/year labels from bibliography
metadata, not from the spelling/year in the citation key. Repeated labels receive
letter suffixes such as `[Smit21a]` / `[Smit21b]`; the generated reference list uses
the same labels and is alphabetically sorted. Locators and citation links remain.
No note or bibliography-record rewriting is required. This uses citeproc's
trigraph convention, not an exact emulation of BibLaTeX's `alphabetic` algorithm;
missing years can yield `00`, and missing authors fall back to title letters.

The CSL preserves IEEE's reference-entry formatting, with modified labels/sorting.
It is derived from the IEEE CSL under **CC BY-SA 3.0**, retaining its credits,
template link and license in the bundled file. After changing the style setting
on disk, toggle **Better Pandoc Reference List** off/on once to load it. This is
not a request to reload the app, change citation keys or insert static references.

## Appearance: Minimal plus small, named layers

Minimal supplies the baseline theme; snippets are independent adjustments.
The current body rhythm is **1.5 line height**, **1.5rem ordinary rendered
paragraph separation** (24px at the default size), and **6px compact gaps**,
with **4px above/below display math inside lists only**. Ordinary list spacing
is unchanged; prose-to-list lead-ins use the **6px** gap;
list-to-prose transitions remain **1rem (16px)**. Pre-heading separation is protected independently, including
H4–H6 run-ins; structural `--p-spacing` and Source-mode blank lines remain 2rem,
so tightening prose does not shrink H1 rules, other heading breaks or math gaps. A new paragraph
after a list gets a moderate **1rem (16px) gap**. Its source blank line is required
to end the list, not a request for an extra-large visual break; additional blank
lines are not counted. If the list ends with a display equation, its trailing
source-paragraph margin is suppressed at that boundary: the following paragraph
owns the 16px gap, rather than stacking it with another 32px equation margin.
When a display ends an item, its own below-display margin supplies the gap to
the next item: the current item's bottom padding and the next item's top padding
are suppressed (normally 1.6px each at 16px text). Text-aware markers cover tight
and loose lists without guessing from the last element alone. Normal item
spacing and genuine source paragraph breaks are unchanged. Math followed by
prose or a sublist within the item keeps its normal list padding. In tight
Reading-view unordered lists, custom bullets in inline-math-only items follow the
text baseline instead of floating at line-top: a tall inline fraction no longer leaves
the bullet above its text. Indentation, item height and native marker paint are
preserved. Source, task, ordered, display-containing and paragraph-wrapped
loose-list markers keep their native positioning. Before an
H2–H6 heading, a list instead supplies a **minimum 2rem (32px) break**; H4–H6
run-ins and their body move together. H1 retains its special section geometry.
The terminal equation margin is not stacked at these heading boundaries either.
Reading-view tables use **1rem (16px)** prose lead-in/lead-out gaps and a
**2rem (32px) minimum break before H2–H6**, including run-in headings. The native
outer table section owns the margin; its inner table does not add a second gap.
H1 retains its previous table-side margin and separate section-rule geometry.
Rendered tables inherit the main text's font size (headers remain bold) and are
left-aligned in their existing text container, including native Live Preview
widgets. Cell alignment from Markdown is unchanged; oversized tables retain
horizontal scrolling. Minimal's native column padding is retained so tables
line up with the prose; editing drag handles are unchanged.
In **Source mode**, long Markdown table rows now soft-wrap within the existing
editor column instead of forcing a single off-screen line. Physical Markdown
rows, source bytes, monospace type and native caret navigation remain unchanged;
no real newlines are inserted into cells. This does not change Live Preview's
native table widgets/column controls or Reading/PDF table layout. Source still
shows pipe syntax rather than a grid; native Live Preview remains an optional
manual choice for grid-style editing.
H4–H6 run in only before prose: if the next paragraph starts with a display
(as marked by the text-aware math helper), the heading stays above the equation.
A paragraph with genuine prose before a display still supports the run-in.
Older snippet
fallback values such as 4px do not describe the current combined setup.

Definitions, corollaries, claims, conjectures, examples, assumptions, axioms,
observations, notation, facts, results, properties, exercises and problems share
the theorem/lemma/proposition/remark warm-grey statement style. Solutions,
demonstrations and proof-sketch/proofsketch callouts share the neutral transparent
proof style and closing square. Generic notes, tips, warnings and questions keep
their native treatment. This is CSS for explicit callout types, not title-based
inference or note rewriting.

All sixteen currently enabled snippets are mapped below. Source files live in
[`preset/.obsidian/snippets/`](../preset/.obsidian/snippets/).

| Enabled snippet | What it does |
| --- | --- |
| `file-border` | Thin right-hand border on the editor sizer. |
| `no-tooltip-animation` | Removes tooltip animation/transitions. |
| `no-cursor-blink` | Requests a steady caret. |
| `readable-width` | Sets Minimal's readable text column to 750px. |
| `justify-reading` | Justifies Reading-view paragraphs except list paragraphs; editing unchanged. |
| `heading-spacing-reading` | Smaller below-heading gaps; H2 keeps its enlarged subsection boundary, while screen H3 subsubsection boundaries use the tighter structural paragraph gap (32px at the default root size). H4–H6 retain their Reading-only run-in treatment before prose. H1 section geometry, Source and PDF spacing are unchanged. |
| `green-notes` | Legacy filename: subtly warm-grey accents/chrome in both themes (35° hue, at most 8% saturation), matching left/right sidebar backgrounds (including lower tab strips), white light-mode note background. Inactive document tabs have a subtle 4% theme-adaptive tint (6% on hover); active tabs and sidebar icon tabs retain native surfaces. The top-left ribbon corner matches the main header's primary background, preserving its drag region and dimensions. Reading-view internal/external links retain warm colours but have subtle 1px underlines, stronger on hover/keyboard focus; UI and raw Source are unchanged. Light-mode muted UI labels/icons use darker greys (#5d5954 / #77736d), scoped to chrome/dialogs rather than note paragraphs; dark text is not darkened against a dark background. |
| `theorem-callouts` | Research callout colors/icons and a visual proof-ending square. |
| `larger-headings` | H1/H2/H3 sizes 1.35/1.25/1.125em; H4–H6 body-sized. |
| `bold-headings` | Weight 700 for all six heading levels, editor and Reading. |
| `compact-display-math` | Compact equations plus the spacing helper's independent source-aware gaps. |
| `heading-decorator-levels` | Matches prose heading numbers to heading ink at full opacity, with a 0.5em gap after before-heading labels; hides only H4–H6 labels, preserving heading text, counters and fold controls. |
| `compact-lists` | Compact interiors and 6px prose lead-ins; baseline-aligned tight-list bullets beside inline math; terminal displays own the inter-item gap without extra item padding; 1rem list-to-prose gaps, including Reading-view wrappers; larger heading breaks preserved. |
| `comfortable-spacing` | Normal-text ink for list bullets/numbers; 1.5 line height, 1.5rem prose gaps, 6px compact gaps; body-sized left-aligned rendered tables, Source-only soft-wrapped table rows; 1rem prose gaps / 2rem heading margin in Reading; structural/math spacing and Source blank lines remain 2rem. |
| `h1-sections-title` | Reading H1 section rules/gaps and closing rule; separate small-caps filename title. Editing restores the 180px H1 inset and 90px closing gap using measured line/content padding, with paint-only rules rather than in-flow generated blocks. |
| `column-rails` | Paint-only continuous rails outside the readable column; hidden when too narrow. |

H1 separators are Reading-view decoration, not extra note content or page boxes.
Reading view uses a uniform **180px** pre-H1 gap at 16px body text, split around a
full-pane 2px rule. Every native H1 wrapper owns the outer 90px as intrinsic
padding; its heading owns the inner border/padding half with zero top margin.
This geometry does not change when an off-screen predecessor or native title is
detached/remounted by progressive rendering. The earlier neighbour-dependent
144px fallback and title-dependent wrapper layout are deliberately gone.
Predecessor end margins, including a scrolling table's inner end margin, are
not added on top of the heading-owned gap. The native renderer normally retains
a trailing guard section while measuring those predecessor boundaries; unusual
folded/hidden-section transitions need separate checks. Plain rendered HTML
keeps the equivalent split heading gap. No virtualization override, forced
preview rebuild or scroll-position setter is introduced.

The closing rule sits **90px after the true document end**, not the last currently
rendered section. Editing rules and H4–H6 run-in behavior are unchanged by this
Reading-divider stabilization.

Editing preserves the **180px H1 inset**, with its rule halfway through at 90px,
and the **90px closing gap**. H1 uses real line padding; the final gap is reserved
with outer `.cm-content` padding, both measurable by CodeMirror. The EOF stroke
is anchored to the actual final line rather than a minimum-height content box
or a temporary last visible line before a virtualization gap. Ordinary Source
blank lines and literal markup still remain visible, so the entire raw editor
is not a pixel-for-pixel rendering of Reading view.

Every editor stroke is absolute, zero-height and pointer-transparent;
border-image outsets paint across the pane without increasing scrolling width.
There are no line margins or in-flow generated blocks. Those can disagree with
CodeMirror's line measurements and make boundary lines unreachable by click or
vertical cursor movement; use supported padding instead. Editing keeps normal
heading fonts, Source blank-line spacing and paint-only column rails. Never
insert blank lines into research text or intercept arrow keys to repair geometry.
Rails sit **90px outside either side of the text column**. These dimensions
scale with body font size; they are not unconditional fixed pixels.
H4–H6 run into following prose **only in Reading view**, not in Source/Live
Preview, and only for the supported adjacent paragraph structure.
`underlined-headings.css` exists in the live snippet directory but is **not enabled**.

## Plugins, trust, and reloads

| Plugin ID | Inspected version | Role |
| --- | --- | --- |
| `loupe` | 1.1.5 | Optional desktop extra-file viewer, not required or enabled by recommendation; not a magnifier. |
| `heading-decorator` | 3.1.2 | Optional legacy alternative; keep disabled when Local heading numbers is enabled. |
| `local-heading-numbers` | 0.7.3 | Heading exclusions/dashes; native PDF title/LaTeX-like Contents with verified page references, cited references, bookmarks, exact margins and matching-typeface footers. |
| `local-fira-math` | 1.0.0 | Offline Fira font and matching MathJax metrics. |
| `obsidian-latex` | 0.5.0 | Extended MathJax shared preamble. |
| `better-pandoc-reference-list` | 3.1.4 | Desktop citation UI using Pandoc and bibliography. |
| `local-math-paragraph-spacing` | 0.1.4 | Source-aware math gaps and text-aware terminal-list markers; updates reused sections without a scroll-disrupting DOM rebuild. |
| `local-math-delimiters` | 0.2.2 | Explicit active-note delimiter conversion/basic math formatting; code protected, one undo step. |
| `local-goblink` | 0.4.0 | Small `.goblink` note references, macOS **Copy file**, and **Copy note source** as full Markdown text. |
| `local-reading-selection` | 0.1.0 | Independent desktop-only, conservative Reading → editing selection handoff on same-pane native switches. |
| `local-source-editor` | 0.1.1 | Literal 14px monospace in-pane editing and file-browser registration for `.csl`, `.sty`, `.tex`, `.bib`; load before Loupe. |

Loupe registers extra extensions so files appear/open in its own view. The
source previews HTML, CSV/TSV, JSON, spreadsheets, DOCX and code/config text.
PowerPoint and some other registered formats instead offer **Open in default
app**; the manifest's broad Office description does not mean every format has
an in-app renderer. HTML uses a sandboxed iframe with scripts allowed and can
inline local assets: preview trusted HTML only, not arbitrary active content.

The recommended activation order in `dependencies.json` records **nine** plugins:
seven local plugins plus Extended MathJax and Better Pandoc Reference List. Local
heading numbers replaces Heading Decorator. Loupe is optional and omitted; if
chosen, load it after Local source editor. Installation
alone does not change the existing live activation list. A saved ID is not proof that a plugin
loaded successfully. Third-party minimums also matter: Heading Decorator
requires Obsidian 1.13.0, Better Pandoc 1.8.7, and Minimal 1.9.0.
After installation, review/trust plugins in Settings → Community plugins and
enable deliberately. Reopen a note after presentation changes; reload/reopen
the vault after preamble or plugin-code changes. Do not use automatic reloads
against a working vault. Obsidian's runtime CLI is disabled here and not needed.

### Reading selection handoff

The human enables **Reading selection handoff**, then **closes and reopens the
note** (or opens a new note). Cached sections without captured source/TeX are not
reverse-engineered. Select in Reading and use native **Cmd/Ctrl+E** or the mode
button in the **same Markdown pane**; no replacement shortcut is installed.

Supported prose maps exactly to source characters, including repeated text only
when the full source/DOM interval agrees. Endpoints inside math expand to whole
`$…$` or `$$…$$`, **including delimiters**; prose endpoints stay exact. Forward/
backward direction is preserved, with one selection and one reveal request.
Ambiguity, stale rendering or unsupported generated output fails closed, leaving
the native switch alone, with no fuzzy/global-search fallback. This supports a
conservative prose subset, not arbitrary Markdown: embeds, citations, tables,
raw HTML and other unsupported content anywhere in the interval can prevent
handoff. Generated heading-number endpoints and any selection crossing a callout
title are unsupported. No note edits, focus calls, forced
switches or native-handler patches. See the [plugin README](../preset/.obsidian/plugins/local-reading-selection/README.md)
for supported syntax, cancellation and timing limits.

Verify with `node local-reading-selection/build.cjs --check` and
`node --test tests/test_reading_selection_*.cjs`; optionally run isolated Chrome
`node tests/reading-selection-browser.cjs`. The fixture models native public APIs
and MathJax-like DOM, **not** actual native GUI, CodeMirror, MathJax or native parser
proof. Human actual-native timing/visibility acceptance remains **deferred**; use
the runbook checklist, including both native switch gestures and partial math.

## Copying a file to Finder or another app

On macOS desktop, **Local .goblink references** also adds **Copy file** to the
file-explorer context menu. This copies the selected file as a native clipboard
file object, not path text or Markdown contents. Paste with Cmd+V into Finder or
an app that accepts files. The original stays in place; the receiving app handles
the paste. A `.goblink` selection copies the pointer itself, not its target note.
The action replaces the clipboard only when clicked, never on menu opening.
Folders/multiple selections and non-macOS platforms are not handled by this action.

Uses built-in macOS JXA and public NSPasteboard/NSURL APIs, not Finder scripting,
shell interpolation, a native Obsidian patch or clipboard monitoring. No extra
installation or Automation/Accessibility grants are needed. Errors produce a
notice rather than silently copying path text. After updating JavaScript, the
human toggles **Local .goblink references** off/on; no app-wide reload is required.

## Copying the full note source

Right-click a Markdown note → **Copy note source**. This puts the complete source
on the clipboard as text, including frontmatter, headings, links, code and LaTeX.
It does not copy only a selection, strip Markdown, render math, reformat or save
the note. Empty and large notes are not truncated.

The active matching Source/Live Preview buffer is preferred, then an open matching
editing view, to include pending edits without forcing autosave. Otherwise the
saved note is read through the public vault API; potentially stale Reading-mode
editors are ignored. Deleted/replaced notes and clipboard/read errors fail with
a notice, without logging note text or raw clipboard-error payloads.

This is another action in **Local .goblink references**, separate from **Copy
file** and **Copy path**. It is offered only for `.md` notes when the standard
clipboard text API is available. It does not resolve `.goblink` targets or read
binary files, and never monitors the clipboard or invokes a subprocess/network
request. The clipboard changes only when clicked. Toggle the plugin off/on once
after updating JavaScript; no app-wide reload is required.

## Cross-listing a note in several folders: `.goblink`

A note can only live in one folder. To make it *appear* under a second topical
folder, **Local .goblink references** creates a tiny pointer file there:

```json
{ "version": 1, "target": "Generative modeling/Diffusion models.md" }
```

- Right-click a file in the explorer → **Create .goblink reference here**. The
  pointer is created in that note's own folder (`Note.goblink`, then
  `Note 2.goblink`, …) and then dragged to the folder(s) that should list the
  note. Creating it beside the original keeps the action immediate and lets you
  see where it came from.
- Pointer entries are italic with a `↗` badge, are ordinary draggable files, and
  can be renamed or moved like any other file.
- Clicking one (Cmd/Ctrl+click for a new tab) opens the target note in that tab.
- Right-click a pointer → **Open referenced note**. Deleting the pointer is a
  normal file deletion of that small file; the note is never affected, so the
  plugin adds no duplicate delete command.
- Pointers follow their note: renaming/moving the target (or a folder above it)
  rewrites the affected `target` values automatically (debounced, matching
  records only). Moving the pointer itself never changes its target.
- Broken, invalid or looping references show an explanatory pane.

Why not a filesystem symlink: Obsidian's own indexer resolves each symlink and
deliberately skips it when the target lies inside an already-watched path
(`reconcileSymbolicLinkCreation` returns early for targets under the vault
root), specifically to prevent duplicate/looping index entries. An in-vault
symlink therefore never reaches the file explorer. A registered, non-note file
type is the supported equivalent: it is listed, draggable and deletable, while
staying out of quick switcher, graph, backlinks, search and unresolved links.

Boundaries: creating/following references never modifies or copies the target.
Target moves are tracked while the plugin is active; moves while disabled may
need pointer repair. Pointers are ordinary synced files; disabling the plugin
returns `.goblink` handling to the app default. **Copy file** and **Copy note
source** are separate, explicit actions on the selected file/note.

## Moving to another machine: choose one path

Execute [the agent setup runbook](agent-setup.md) for prerequisites, manual asset
paths/hash checks, human actions and the native GUI acceptance checklist.

**A. Existing setup: synchronize it (preferred).** Follow
[Obsidian vault sync](obsidian-sync.md), wait for Syncthing to finish, and open
the existing local vault. This preserves notes, bibliography, assets and vault
settings. Never overlay a reconstruction preset onto a real synced vault.
The observed live core-plugin setting had `sync: true`; that capability flag
alone does **not** mean Obsidian Sync is configured/active. The reconstruction
starter sets it to `false`. No account configuration was inspected.
Do not add Obsidian Sync as a second synchronization system.

**B. Empty starter: reconstruct presentation only.** The repository snapshot
is stored under [`preset/`](../preset/), with this bootstrap
entry point:

```sh
# From the gobsidian checkout; the destination must be absent or completely EMPTY.
python3 bootstrap.py --vault /absolute/path/to/empty-starter
# Supply this machine's executable path when needed:
python3 bootstrap.py --vault /absolute/path/to/another-empty-starter --pandoc /absolute/path/to/pandoc
```

See the [starter README](../README.md) for a ready-to-copy scratch-vault
command and the exact starter deviations. The starter passed integrity checks
and disposable installation/refusal tests;
that is not actual app GUI verification. Inspect `--help` before use. It must never be
used to merge into, overwrite or “repair” an existing real vault. The starter
contains approved configuration, snippets, preamble and the seven vetted local
plugins (including Fira assets/licenses), not research notes or bibliography
entries. A configuration snapshot is not an instruction to force-enable plugins.

Third-party plugin binaries and Minimal are **not vendored**. The
[`dependencies.json`](../dependencies.json) records versions,
hashes and upstream URLs alongside the saved configuration. Install these
through Obsidian's GUI or reviewed release assets before activating the saved
theme/plugin choices; optional Loupe may require manual installation. Review and enable
explicitly. The starter's community activation list is deliberately empty. Version/hash locks document provenance and support
future integration, **not a promise of exact-version automatic fetching**.
If the GUI offers a different version, treat it as a compatibility change,
not an exact reconstruction. Mobile support is limited by desktop-only plugins
and the external Pandoc requirement even where local presentation layers work.

For paper-to-note conversion, the separate portable CLI package is at
[`latex-to-obsidian/`](../latex-to-obsidian/), with the agent
[skill](../skills/latex-to-obsidian/SKILL.md) and
[conversion guide](latex-to-obsidian.md). That is a separate conversion workflow,
not something Cmd+S runs, and not required for normal Obsidian editing.

## Troubleshoot one layer at a time

| Symptom | Check this layer first |
| --- | --- |
| Even `$x^2$` fails | Native syntax/view and Obsidian's MathJax; try an approved scratch note without custom macros. |
| Plain math works, `\E` fails | Extended MathJax enabled, correct preamble path, reload after changes. |
| Math works but font is wrong | Local Fira notice/console, 4.1 CHTML compatibility, complete local assets; refresh rendered notes. |
| Equation gaps look wrong/stay stale after edits | Source blank lines on each side, spacing helper 0.1.4 loaded (toggle off/on once after update), both CSS snippets enabled; Reading vs Live Preview. |
| Cmd+S does nothing | Active Markdown editor, formatter plugin enabled, hotkey conflict; already-formatted math is a no-op; check any warning. |
| Cmd+S changed code examples | Old delimiter plugin still loaded: 0.2.0 protects code. Undo once, then user-controlled plugin toggle. |
| Citekeys stay unresolved | Plugin activation, Pandoc executable, bibliography path/key, then CSL/network; diagnose separately. |
| Layout/rails/headings differ | Minimal installed/selected, readable width on, enabled snippet list, pane width and view mode. |
| Numbering is absent in Source | Expected: Local heading numbers decorates Reading/Live Preview, not literal Source; H4–H6 have no labels. |
| Ordinary H1–H3 numbers missing in Reading | Use Local heading numbers 0.1.1+: 0.1.0 incorrectly skipped progressive-render sections while detached. Toggle this plugin off/on after copying the update, then reopen the note; no app-wide reload required. |
| Unnumbered attributes remain visible/count as headings | Disable legacy Heading Decorator, enable Local heading numbers, reopen the note; use exact trailing `{-}` or `{.unnumbered}`. |
| `.csl`/`.sty`/`.tex`/`.bib` missing or read-only | Enable Local source editor; for `.tex`, load it before Loupe (disable Loupe → enable source editor → re-enable Loupe), or use Edit source. Files must be inside the vault. |
| A plugin cannot enable | Installed files, manifest minimum version, Restricted Mode/trust and console error; do not enable unrelated plugins. |

For rollback, disable the one relevant snippet/plugin first and reopen the
note; preserve notes and other settings. Do not restore an old entire community
list over newer choices. Removing the starter integration never requires
removing a real vault, its `.obsidian` directory, or Syncthing metadata.
