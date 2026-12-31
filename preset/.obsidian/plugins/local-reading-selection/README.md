# Reading selection handoff

Desktop-only, best-effort selection preservation for an ordinary **Reading →
editing** switch in the same Markdown pane. Select a passage, then use native
**Cmd/Ctrl+E** or the mode button. No replacement command or shortcut is installed.

- Supported prose is mapped to its source characters, including repeated text
  when the complete source/DOM interval agrees. There is no global text search,
  nearest-occurrence fallback, or fuzzy matching.
- An endpoint inside inline math expands to the entire `$…$`; an endpoint inside
  display math expands to the entire `$$…$$`, **including delimiters**. A partial
  rendered symbol selection therefore selects the complete expression. For a
  prose/math passage, only endpoints inside math expand; prose stays selected.
- Forward/backward selection direction is retained. The public editor receives
  one selection and one reveal request, not ongoing scroll correction.
- **No note edits, save, formatter invocation, disk/network IO, clipboard change,
  focus call, forced mode switch, native-handler patch, or source/error logging.**

## Activation and first use

The human enables **Reading selection handoff** in Community plugins. After
first enabling/reloading the plugin, **close and reopen the note** (or open a new
note) so its normal renderer runs the postprocessor. Already-cached sections,
including already-typeset math without captured literal TeX, are deliberately
not reverse-engineered or force-rerendered. Existing settings/hotkeys need no
change. Disabling the plugin restores native behaviour; it changes no settings.

## Deliberate limits

This is not a general rendered-Markdown source-map API. It supports a conservative
subset: ordinary paragraphs, basic emphasis/strong/strike/highlight, escapes and
entities, simple inline links/wiki aliases, headings, lists/quotes, callout bodies,
inline code/basic fenced code, and dollar-delimited math. It validates **all**
source and DOM in the selected block interval, not just the two endpoints.

Embeds, citations/footnotes, generated bibliography, callout titles, generated
heading numbers, raw HTML, tables, reference-style links, complex/ambiguous syntax,
missing coordinates and mismatched/stale rendering leave the native switch
alone. Unsupported content anywhere in the relevant interval can prevent the
handoff even when both endpoint words look simple. Split-pane/modifier-click
mode changes, arbitrary plugin-generated content and mobile are not supported.
Limits are 65,536 UTF-16 code units per projected interval and 2,097,152 per
source snapshot.

Renderer ownership and source snapshots are checked freshly. Literal TeX is
captured before native MathJax typesets it; inline/display type, order and payload
must agree. Known outer ASCII delimiter padding may differ; explicit TeX spacing
and Unicode whitespace are not treated as equivalent. There is no inverse-symbol
parser, formula guessing, algebra/semantic comparison or note-text cache on disk.

The helper observes the existing mode signal plus public layout events; native
Cmd/Ctrl+E and the button retain their normal behaviour. A collapsed toolbar
selection has a two-second gesture window. Source readiness is bounded to one
second/60 animation frames and needs two matching public-editor snapshots.
Navigation, file/folder rename/delete, source change, intervening input, loss of
active view/document focus, expiration or unload cancel the pending operation.
No guaranteed public “mode switch finished” hook exists; late native/editor/plugin
restoration can still defeat the handoff. No repeated reassertion is attempted.

## Source and verification

Original source: `local-reading-selection/src/*.cjs`. Build with
`node local-reading-selection/build.cjs`; verify with `--check`. This small,
dependency-free bundle contains only this repository's four modules.

```sh
node --test tests/test_reading_selection_*.cjs
node tests/reading-selection-browser.cjs  # optional Chrome; CHROME overrides path
```

The browser fixture uses actual DOM Range/Selection, mutation observers and
animation frames with **modeled** public renderer/view/editor APIs and nested
MathJax-like DOM. It is not the native Markdown parser, MathJax engine, CodeMirror
integration or an actual Obsidian GUI test.

**Human disposable-note acceptance remains required:** reopen a synthetic note,
select the second of two identical words, switch with Cmd/Ctrl+E and the mode
button, then try a partial inline/display formula and a prose/math passage.
Confirm the expected source selection is visible and revealed, contents are
unchanged, and moving the cursor/typing is not overridden. Unsupported selections
should retain native behaviour. Native timing/visibility is deferred until that
check; preset hashes and isolated tests do not certify application compatibility.
