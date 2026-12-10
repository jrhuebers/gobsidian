# Local heading numbers 0.2.0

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
- Simple `heading: false` frontmatter disables all note numbers. This is not a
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

## PDF and render-only dashes

The existing enabled appearance snippets change **native Obsidian Export to PDF**:
section divider strokes and the 180px screen gap disappear; each H1 begins a new
page (a leading H1 can share the filename page); H2–H6 remain normal subsections.
Page numbers are centred in a reserved 16mm bottom margin. Footer margin boxes
require a recent Chromium engine (131+); the app's installer engine matters as
well as its app version. Page size and other export settings remain user-owned.

Native PDF postprocessing has no source-line context. The helper counts the
complete export's direct wrapped heading nodes in document order, using native
`data-heading` raw title/marker attributes and the export's frontmatter snapshot.
It excludes the optional direct filename H1 and nested callout/embed titles.
All H1–H6 labels are shown; whole-note `heading: false` still works. No live source
reread, metadata cache mutation, file race, private print API or counter guessing.
This is the native PDF DOM adapter, not a Pandoc/LaTeX export integration; nested
transcluded documents/custom exporters need separate validation.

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

Original source: `local-heading-numbers/src/{model,plugin,typography}.cjs`. Rebuild from the
repository root with `node local-heading-numbers/build.cjs`; `--check` verifies the
single-file runtime bundle. No npm install, filesystem/network access at runtime,
private plugin manager, cache mutation or third-party source copying.

Run `node --test tests/test_heading_number_*.cjs tests/test_render_typography.cjs`. These are synthetic model and
public-API contract tests, not native Obsidian GUI/CodeMirror integration proof.
Isolated browser tests can verify DOM/CSS but do not prove working-app metadata,
outline virtualisation, external URI navigation or mobile behavior. The outline
adapter is version-sensitive and should be rechecked after Obsidian upgrades.
