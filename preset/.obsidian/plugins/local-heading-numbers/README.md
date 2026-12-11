# Local heading numbers 0.5.0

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
page, including the first H1; H2–H6 remain normal subsections.
Page numbers are centred in a reserved 16mm bottom margin, using the main text's
print-computed typeface (bound on `beforeprint`). Footers remain 9pt; the normal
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

1. A title sheet: a large centred small-caps filename title, then the original
   introductory content before the first H1. The title is generated even when
   native “include filename” is off; no saved setting changes. Long introductions
   paginate naturally rather than being clipped to one sheet.
   An optional `authors` YAML list supplies a centred, wrapping row of names
   beneath the title and above the introduction, like LaTeX author blocks. Names
   are plain text, kept in list order; no Markdown/HTML rendering, affiliations,
   linked-person lookup, or inferred authors. Empty/absent lists add no block.
   Invalid shapes produce a visible PDF diagnostic instead of partial attribution.
2. Separate **Contents**, with indented H1–H3 entries by default, section numbers
   where enabled, and real PDF destination links. Unnumbered headings still
   appear, without a number. No guessed TOC page numbers.
3. The first real section starts a new page, as do subsequent H1 sections.
4. **References** on a new final page, only when references are cited or a
   citation diagnostic needs attention. Already-rendered CSL bibliography blocks
   are not duplicated. Generated headings are unnumbered.

With no H1, the first available heading starts the body; an entirely headingless
note has no empty TOC. Optional frontmatter `pdf-toc: false` and
`pdf-bibliography: false` disable those generated parts. Integer
`pdf-toc-depth: 1` through `6` changes the default TOC depth of three. These do
not affect the independent `number-headings: false` numbering switch.

### Embedded PDF outline/bookmarks

The PDF also embeds a real hierarchical bookmark tree, distinct from the printed
TOC. Chromium generates it from semantic H1–H6 headings, with true page locations
and clean accessible titles (decorative number spans stay aria-hidden). Generated
title/Contents/References headings appear too. `pdf-toc: false` and
`pdf-toc-depth` only affect the printed list, not this navigational outline.
No reader panel is forced open; tagging is experimental, not a PDF/UA guarantee.

A **private compatibility adapter for Obsidian1.14.5** supplies the missing native
print flags. It runs only on the distinct about:blank export popup with a known,
writable Electron binding and print transport. It temporarily replaces ONLY that
window's own `electron` namespace with forwarding proxies, adding
`generateTaggedPDF: true` and `generateDocumentOutline: true` to a COPY of the
one `print-to-pdf` payload. The native backend forwards these to Electron's public
`webContents.printToPDF` API. No app binary/prototype, main window, shared module,
IPC function, settings or finished PDF is patched. Other channels pass through;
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

Original source: `local-heading-numbers/src/{model,plugin,typography,pdf,bibliography,outline}.cjs`. Rebuild from the
repository root with `node local-heading-numbers/build.cjs`; `--check` verifies the
single-file runtime bundle. No npm install, additional filesystem/network access,
cache mutation, plugin-manager mutation or third-party source copying. The PDF-only
read-only citation-provider lookup and export-popup namespace adapter are the
explicit version-guarded exceptions to otherwise public lifecycle/DOM integration.

Run `node --test tests/test_heading_number_*.cjs tests/test_render_typography.cjs tests/test_pdf_*.cjs`. These are synthetic model and
public-API contract tests, not native Obsidian GUI/CodeMirror integration proof.
Isolated browser tests can verify DOM/CSS but do not prove working-app metadata,
outline virtualisation, external URI navigation or mobile behavior. The outline
adapter is version-sensitive and should be rechecked after Obsidian upgrades.
