# Local heading numbers 0.7.3

Original local H1–H3 numbering with two equivalent, trailing unnumbered markers:

```markdown
# Main
## First
## Background {-}
## Details {.unnumbered}
## Second
```

The displayed numbers are `1`, `1.1`, none, none, `1.2`. A marked heading neither
increments its counter nor resets deeper counters. This is not an unnumbered
subtree: descendants continue the preceding counter state. On screen H4–H6 have
no labels; native PDF export numbers all six levels unless deactivated.
The attributes must be exact, lowercase, whitespace-separated suffixes. Ordinary
Markdown closing hashes are allowed. Inline code, escaped literals and math are
not attributes. Other Pandoc attributes/IDs are not implemented.

## Activate deliberately

1. Disable **Heading Decorator** in Community plugins.
2. Enable **Local heading numbers**. Do not enable both numbering plugins.
3. Reopen an already-open note once to apply the new Reading postprocessor.

No activation lists, notes, source files or metadata caches are rewritten. The
plugin never forces a reload, pane switch, focus, scroll or preview rebuild.
To roll back, disable this plugin, re-enable Heading Decorator and reopen notes.
The old plugin does not understand the attributes: it will count those headings
and display the suffixes. Remove suffixes yourself only if that is desired.

## Views and navigation

- **Reading:** numbered spans are added without replacing heading, math, link or
  fold-control nodes. Recognized suffix text is hidden; `data-heading` is cleaned.
  Source positions, not title guesses, map rendered headings. Missing coordinates
  leave the native rendering alone. Progressive-render sections are decorated
  before DOM attachment when their public context provides valid coordinates;
  detached state alone must never suppress numbering. This fixes the 0.1.0
  Reading-view regression. Detached cached sections retain decorations.
- **Live Preview:** supported inline CodeMirror widgets supply numbers. The suffix
  is hidden on inactive headings and visible when editing that heading. Native
  heading markup/folding remains; no block spacer or document transaction.
- **Source:** actual Markdown is unchanged and visible, with no number widgets.
- Simple `number-headings: false` frontmatter disables all note numbers (the
  old `heading` property no longer controls this helper). This is not a
  full reproduction of Heading Decorator's custom alphabets, per-mode settings,
  gutters or other third-party integrations.
- **Outline:** exact plain labels are cleaned via a narrow native-outline DOM
  adapter. Source-escaped/ambiguous and rich-text labels are left alone instead
  of guessing. Native line-based clicks remain untouched.
- Native metadata **retains the authored suffix**. Existing links containing it
  remain native. For clicks in rendered Markdown, clean heading links are resolved
  against a copied, cleaned heading list and navigated using public line state.
  Source/Live Preview Ctrl/Cmd-clicks on native Wiki-link tokens use the same
  bridge; literal code/math examples and ordinary selection are untouched.
  Native cache entries are never modified. Source-mode heading autocomplete,
  some rich outline labels, hover previews, external Obsidian URIs and third-party
  integrations may still expose/require the authored suffix. Universal clean-ID
  integration is not claimed. Prefer the native marker-bearing link there.

Numbers inherit heading ink at full opacity, with the existing 0.5em gap. The
`heading-decorator-levels` snippet intentionally works with both implementations.
Only the local helper's spans are removed on cleanup. Changed native text/source
is not overwritten to restore stale markers; reopen a note after disabling if
cached presentation remains. Nothing on disk is reformatted.

Reading refreshes also reconcile retained sibling sections after a new section
is postprocessed: native progressive rendering reuses unchanged heading DOM, so
those headings do not receive another postprocessor call after insertions. A
coalesced microtask refresh reads each retained public section context after the
native render stack. A shared, lifecycle-bounded observer on the public preview
container catches native child-list/virtual-spacer style changes, including
removals with no new postprocessor. Own number-span mutations are ignored; no
polling, preview rebuild, source reads, scroll setters or focus changes are used.
Observers disconnect with the last owning render child or plugin unload.

## PDF and render-only dashes

The existing enabled appearance snippets change **native Obsidian Export to PDF**:
section divider strokes and the 180px screen gap disappear; each H1 begins a new
page by default, including the first H1; H2–H6 remain normal subsections.
Page numbers are centred in the bottom page margin, using the main text's
print-computed typeface (bound on `beforeprint`). Exact-margin mode defaults to
20mm on all sides; the older native-preset path retains its 16mm footer reserve. Footers are 10pt in the same black ink as body text; the normal
body remains 12pt at 100%. Footer margin boxes
require a recent Chromium engine (131+); the app's installer engine matters as
well as its app version. Page size and other export settings remain user-owned.

Native PDF postprocessing has no source-line context. The helper counts the
complete export's direct wrapped heading nodes in document order, using native
`data-heading` raw title/marker attributes and the export's frontmatter snapshot.
It excludes the optional direct filename H1 and nested callout/embed titles.
All H1–H6 labels are shown; whole-note `number-headings: false` still works. No live source
reread, metadata cache mutation, file race or counter guessing. Embedded outline
flags use the separate version-guarded transport adapter described below.
This is the native PDF DOM adapter, not a Pandoc/LaTeX export integration; nested
transcluded documents/custom exporters need separate validation.

PDF layout is generated only in that temporary export tree:

1. A title sheet: a large centred title in ordinary casing (same font and size as before) (filename by default), then the original
   introductory content before the first H1. A title-only cover (with optional
   authors) optically centres that block about **35% down the printable page
   area**, above the exact midpoint; paper, margins, orientation and print scale
   are respected. Any introductory prose
   retains normal top-aligned flow and natural pagination, not a fixed-height box.
   The title is generated even when
   native “include filename” is off; no saved setting changes. Long introductions
   paginate naturally rather than being clipped to one sheet.
   An optional `authors` YAML list supplies a centred, wrapping row of names
   beneath the title and above the introduction, like LaTeX author blocks. Names
   are plain text, kept in list order; no Markdown/HTML rendering, affiliations,
   linked-person lookup, or inferred authors. Empty/absent lists add no block.
   Invalid shapes produce a visible PDF diagnostic instead of partial attribution.
2. Separate **Contents**, with indented H1–H3 entries by default, bold section
   rows, compact subsection/subsubsection rows, wider number-to-title gaps,
   widely spaced dotted subsection leaders, subsection text at 93% of the section
   size, and a right-aligned page column. Unnumbered headings
   still appear, without a section number. Entry links retain real PDF destinations.
   Page numbers are physical PDF pages (including title/Contents), matching footers.
3. The first real section starts a new page; subsequent H1 sections do so by
   default, with an independent dialog toggle for natural section flow.
4. **References** on a new final page, only when references are cited or a
   citation diagnostic needs attention. Already-rendered CSL bibliography blocks
   are not duplicated. Generated headings are unnumbered.

The export dialog's **Title** text field is prefilled with the current note's
filename without `.md`. Edits change this PDF's displayed title as literal
text (not HTML/Markdown), and suggest the same name plus `.pdf` in Save. Unsafe
filename characters become hyphens; an empty title falls back to the note name.
The native Save dialog still owns the final path/name and overwrite confirmation.
The note itself is never renamed, and each new dialog starts from its own
filename rather than remembering another note's custom title. The
title is applied before page-number verification.

The export dialog's **Include date** toggle defaults on and remembers explicit
export choices. It adds the current local date (`yyyy-mm-dd`) beneath the title /
authors, in the same body typeface; switching it off omits the date. It is
independent of section pagination and exact margins.

For page references, the reviewed export popup uses Electron's public
`webContents.printToPDF` to create in-memory drafts with the exact final layout
options. Obsidian's public `loadPdfJs()` reads the linked heading destinations.
A fixed-width four-digit page column prevents number insertion changing layout;
page destinations and total page count must agree across consecutive drafts
(at most three draft passes). The native save then proceeds normally. No draft
file is written/opened, no new PDF engine or dependency is installed, and the
finished PDF is never rewritten. This costs extra print passes for TOC exports.
If APIs/destinations are unavailable or pagination fails to stabilise, all page
references are omitted and a visible Contents warning replaces guesses. The
binding is refused unless its current WebContents URL is the export popup's
`about:blank`; it must not print a main vault window through a copied binding.
Unknown app versions remain unsupported. No TOC means no draft-print passes.

With no H1, the first available heading starts the body; an entirely headingless
note has no empty TOC. Optional frontmatter `pdf-toc: false` and
`pdf-bibliography: false` disable those generated parts. Integer
`pdf-toc-depth: 1` through `6` changes the default TOC depth of three. These do
not affect the independent `number-headings: false` numbering switch.

PDF links use one print-only blue **#1565c0**, including printed Contents labels
and section numbers, ordinary hyperlinks, footnotes and bibliography URLs.
Contents page numbers and dot leaders use normal text ink, as do the Contents
heading and body heading numbers. Underlines/destinations remain
as before: this is not a resolver for cross-note hrefs removed by native export.
Reading/Source/Live Preview/UI colours are unchanged. The enabled print snippet
owns this styling; no plugin reload is needed for a CSS-only update.

### Exact page margins and section pagination in the native dialog

On inspected desktop Obsidian **1.14.5 and 1.15.1**, the existing Export to PDF dialog gains
an **Exact PDF margins (mm)** toggle (on by default) and four labelled Top/Right/
Bottom/Left number fields, initially **20mm each**, with 0.1mm input steps.
These physical page margins apply to title, Contents, body, continuation and
References pages alike. The title-only 18mm inset and body H1's extra top margin
are removed; print-root Reading padding is also reset so it cannot add hidden
insets to the requested physical margins. Normal typography is retained.

**Start each section on a new page** is a separate toggle, initially on. Off lets
H1 body sections flow naturally with normal heading spacing. The first body
section still follows the front matter on a new page; title, Contents and generated
References retain their separate pages. An authored References H1 is still a body
section, so it follows the toggle rather than a title-text heuristic. H2–H6, numbering, bookmark hierarchy and
TOC links are unchanged. This toggle also works when exact margins are off.
Its value is captured with the same export attempt and remembered in plugin
preferences; it is not a Markdown/frontmatter edit.

Values must be finite, 0–100mm, with **at least 12mm at the bottom** for the 10pt
footer, and leave at least 30mm printable width / 40mm height for the selected
paper/orientation. Invalid active values visibly block Export rather than using
another margin. Switch exact mode off to restore native presets and their saved
values. Native file/page/orientation/downscale/save/open controls stay native.
Preferences are read/written through this plugin's own data API, preserving other
keys; only an explicit valid Export click saves them (like native settings, even
if the following system save dialog is canceled). No source/frontmatter changes.

There is no supported core PDF-dialog extension event. A version/shape/app-guarded
wrapper around public `Modal.prototype.open` discovers only the inspected native
PDF modal, adds owned controls, and wraps only that instance's export method.
A capture-phase click snapshots/validates values before native settings/save-
dialog work. The native synchronous close→export handoff is retained; cleanup
is deferred through that handoff. Unload deactivates retained wrappers and
restores only still-owned methods/controls, never another plugin's later owner.
This remains a **private compatibility contract**, not a public dialog API.

A copied per-export marker crosses the existing popup bridge. The bridge strips
it and conflicting legacy margin options before native IPC and installs one
popup-owned numeric `@page` rule. **CSS is the single margin authority**: the
existing CSS footer reserve otherwise overrides an Electron bottom-margin option.
No shared IPC/app binary is patched, and no finished PDF is rewritten. Outside
exact mode no custom page-margin rule is added (the independent section toggle
may still add H1 flow rules). If the popup contract is unavailable, export can
continue with a warning and native fallback; review its actual margins/layout.
CSS-mm requests are subject to Chromium
PDF coordinate quantization, not a promise of printer calibration. Recheck this
adapter on upgrades; close/reopen the dialog after enabling the updated helper,
and do not toggle the plugin while an export is running. The guard uses the
running API version, not the version inside the `.app` bundle: desktop can load
a newer per-user auto-update. Unsupported-version notices report that running
version; do not broaden the allowlist without inspecting the actual update.
Version1.15.1's desktop dispatcher/token-authorized popup remains native-owned;
its removed redundant `scaleFactor` transport field is not required here.

### Embedded PDF outline/bookmarks

The PDF also embeds a real hierarchical bookmark tree, distinct from the printed
TOC. Chromium generates it from semantic H1–H6 headings, with true page locations
and clean accessible titles (decorative number spans stay aria-hidden). Generated
title/Contents/References headings appear too. `pdf-toc: false` and
`pdf-toc-depth` only affect the printed list, not this navigational outline.
No reader panel is forced open; tagging is experimental, not a PDF/UA guarantee.

A **private compatibility adapter for Obsidian1.14.5 / 1.15.1** supplies the missing native
print flags. It runs only on the distinct about:blank export popup with a known,
writable Electron binding and print transport. It temporarily replaces ONLY that
window's own `electron` namespace with forwarding proxies, adding
`generateTaggedPDF: true` and `generateDocumentOutline: true` to a COPY of the
one `print-to-pdf` payload. The native backend forwards these to Electron's public
`webContents.printToPDF` API. This popup adapter patches no app binary/prototype, main window, shared module,
IPC function, native settings or finished PDF. Other channels pass through;
native save/open/error handling stays native. Cleanup deactivates/restores the
owned namespace and preserves another owner's changes. Unknown app versions,
unsupported bindings or known Electron engines below29 are declined with a
notice. Review this adapter after app/installer upgrades; this is explicitly
**not a stable public Obsidian API**. Ordinary Reading/LP needs no such bridge.

The bibliography uses a **read-only, version-pinned interoperability bridge**
to Better Pandoc Reference List **3.1.4**: `app.plugins.getPlugin`, then
`bibManager.getCacheForPath(sourcePath).bib`. This is **not a stable public
Obsidian API**. It snapshots already-formatted CSL entries in provider order,
filters to the frozen export's same-note rendered citation keys, and clones only
those entries. It does not reformat citations, read bibliography files,
change the citation cache/sidebar, launch Pandoc, or refresh Reading views.
Unresolved keys, a missing cache/provider, or an unsupported provider version
produce visible PDF diagnostics, not fabricated references. Unformatted bracket
citations are diagnosed without guessing bibliography records. Citation-provider
upgrades need compatibility review before this adapter is enabled for them.
Nested transclusion bibliographies and custom export pipelines are not covered.

In Reading/PDF rendered prose and headings, `--` becomes `–` and `---` becomes `—`.
Single hyphens stay unchanged. Code/preformatted text, math, links, URLs, SVG,
properties and number labels are excluded. Source/Live Preview typing and all
Markdown/HTML attributes stay authored; use inline code for a literal dash run.
This is not a full TeX parser or smart-quotes feature. Cleanup restores only owned
text still matching its transformed bytes. Source heading-link IDs remain raw.

## Parsing and maintenance

The small source model recognizes top-level ATX headings and single-line Setext
headings; excludes frontmatter, backtick/tilde fences, display dollar math,
comments, indented code, quote/list containers and common HTML blocks. It is a
conservative scanner, not a complete CommonMark/Obsidian parser. Complex nested
or multiline Setext constructions need separate validation. Reading decorations
require exact source-line coordinates and otherwise fail closed.

Original source: `local-heading-numbers/src/{model,plugin,typography,pdf,bibliography,outline,margins}.cjs`. Rebuild from the
repository root with `node local-heading-numbers/build.cjs`; `--check` verifies the
single-file runtime bundle. No npm install, network access, research-file writes,
cache mutation, plugin-manager mutation or third-party source copying. The helper
uses its own public plugin data API for margin preferences only. PDF-only citation
lookup, export-popup namespace and native-dialog adapters are the explicit
version-guarded exceptions to otherwise public lifecycle/DOM integration.

Run `node --test tests/test_heading_number_*.cjs tests/test_render_typography.cjs tests/test_pdf_*.cjs`. These are synthetic model and
public-API contract tests, not native Obsidian GUI/CodeMirror integration proof.
Isolated browser tests can verify DOM/CSS but do not prove working-app metadata,
outline virtualisation, external URI navigation or mobile behavior. The outline
adapter is version-sensitive and should be rechecked after Obsidian upgrades.
