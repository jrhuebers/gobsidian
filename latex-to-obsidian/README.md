# latex-to-obsidian — plan-driven research-note conversion

Portable gobsidian snapshot **0.1.6**, derived from the workstation's 0.1.3 converter. No existing local installation is replaced by checking out this repository. This snapshot retains renderer path overrides and filename-independent conversion from 0.1.4, retains bounded source-proven local mathcal and setminus expansions from 0.1.5, and adds reviewed fractional-image and literal-spacing adaptations. See the gobsidian guide `docs/latex-to-obsidian.md` for deployment/platform setup.

A local, conservative CLI. **You and the assistant decide the note boundaries and filenames.** The program does not propose splits, approve plans, update existing notes, or execute TeX.

Python 3.9+ and Pandoc are required. The bundled isolated MathJax/Fira validation adapter uses Node 22+, installed Obsidian/Chrome apps, and the destination vault's existing Fira/Extended MathJax plugins. It defaults to macOS app paths; `OBSIDIAN_APP_ASAR`, `OBSIDIAN_CHROME` and `OBSIDIAN_PANDOC` can select the local installations. The adapter takes only explicitly supplied Markdown files. No Python packages, sudo or Obsidian CLI activation are needed; the expected vault plugins must already be installed.

## Workflow

1. Read the project's `AGENTS.md`, main/includes, macros and bibliography. Agree the note organization.
2. Inventory the available source units:

   ```sh
   latex-to-obsidian inspect /path/to/project --output catalog.json
   latex-to-obsidian init-plan catalog.json --output plan.json
   ```

   `inspect` reads local inputs and preamble/bibliography dependencies without executing them. `init-plan` writes **`approved: false` and an empty `notes` list**. It deliberately makes no organizational decisions.
3. Fill in the agreed note paths and source-unit assignments, review them, then set `approved` to `true`.
4. Stage and validate, outside both the source project and the vault:

   ```sh
   latex-to-obsidian convert plan.json --output /path/to/new-stage
   latex-to-obsidian validate /path/to/new-stage
   latex-to-obsidian render /path/to/new-stage
   ```

   `convert` also runs the mechanical validation. A failed conversion leaves `FAILED.json`, source snapshots and any available diagnostics; it never installs partial results. `render` checks the actual MathJax engine, candidate preamble compilation and Fira font loading in a disposable browser, not the actual GUI. A renderer failure leaves its log and blocks installation.
5. Review the staged Markdown/report, then explicitly install:

   ```sh
   latex-to-obsidian install /path/to/new-stage
   ```

   New notes are created exclusively. **Existing notes are never overwritten**, and there is no `--force`, refresh, cleanup, batch-rewrite or historical-snapshot restore mode. Existing notes may be edited independently during conversion. Current source and shared-file fingerprints are rechecked; conflicts require a new review/stage, not a forced overwrite.

Keep the staging directory as the audit/backup. Do not delete it before reviewing the installed result. Its `report.json`, `plan.json`, `source/`, `before/`, `candidate/`, `notes/`, renderer log and inventory record what was done. Only appended shared notation requires a user-controlled vault reload; ordinary new notes do not.

## Minimal human plan

```json
{
  "schema": 1,
  "approved": true,
  "project": "/absolute/path/to/project",
  "main": "main.tex",
  "source_hashes": {"main.tex": "COPY THE COMPLETE OBJECT FROM catalog.json"},
  "notes": [
    {
      "path": "topic/Generators.md",
      "units": [
        {"id": "sections/processes.tex::section:2", "keep_heading": false}
      ]
    }
  ]
}
```

Copy the **entire** source-hash object from the reviewed catalog. Every source unit must be assigned exactly once; stale hashes, duplicate assignments, missing units, case-equivalent filenames and unsafe paths are errors. Unit IDs refer to top-level part/chapter/section chunks, with supporting subsections kept inside their parent. A leading-prose `front` unit is included when present. A section with the same name in two places has distinct IDs. Inserting/reordering sections invalidates the pinned plan instead of silently changing its selection.

`keep_heading: false` removes that unit's root heading when the native filename supplies its title; child sections are promoted. Do not retain a duplicate native filename/H1 title. Use `true` when combining several titled topics into one note. Source `\paragraph` headings normally use H4 to preserve unnumbered run-in semantics with this vault's existing CSS; `paragraph_level` may be set explicitly (1–5). The converter never changes CSS or editor settings.

An optional `vault` field changes the default `~/vaults/notes`; `convert --vault PATH` overrides it. Note paths are relative to the vault and end in `.md`.

An overview can be a synthetic note with `"units": []` and explicit navigation:

```json
"navigation": [{
  "heading": "Contents",
  "links": [{"path": "topic/Generators.md", "title": "Generators"}]
}]
```

## Explicit companion Markdown (0.1.1)

A separately reviewed Markdown draft can be included without reformatting it:

```json
{"path": "topic/Original outline.md", "units": [], "markdown_source": "Outline.md"}
```

The source must be a confined project-local `.md` file, explicitly included in the plan's `source_hashes` (inspection of the compiled TeX alone does not automatically select companion files). This mode preserves the literal Markdown body, headings, lists and code rather than rewriting it through Pandoc. Only required math-delimiter/environment adaptations and a final newline are applied; fenced/inline code is protected, and Markdown percent signs are not TeX comments. Source snapshots, byte hashes, exact math and AST checks, actual rendering and exclusive-create installation cover the companion too. It cannot mix TeX units/generated navigation into the same note. Raw HTML/TeX, images and relative companion links require review rather than automatic copying/guessing.

Version 0.1.1 also unwraps native alignment-only `center`/`flushleft`/`flushright` divisions so tables remain native Markdown, not raw HTML blocks. It recognizes an exact bibliography-only group consisting of `begingroup`, an `emergencystretch` dimension, `printbibliography` and `endgroup`; prose within such a group is never stripped by that rule. Abstracts can use an explicit `environments` callout mapping.

## Explicit local images and existing-note coverage (0.1.3)

A reviewed local PNG/JPEG can be copied byte-for-byte with an explicit mapping:

```json
"assets": [{"source": "figures/roofline_model.png", "path": "machine learning/_attachments/roofline_model.png"}]
```

Add the source image's SHA-256 to the approved `source_hashes`; ordinary TeX inspection does not infer/copy assets. Only literal, confined local raster paths are accepted, and the output extension must match detected PNG/JPEG magic bytes. There is no downloading, SVG/executable support, image conversion, inferred copying or overwrite mode. Symlink components are rejected. Assets are source-snapshotted, hash-checked, staged and installed exclusively; a partial failure only removes unchanged files created by that attempt, never a concurrent image. Only referenced assets may be copied. Bare `\includegraphics` or its exact `width=\textwidth` option is supported. Version 0.1.6 also accepts a literal positive decimal fraction in (0,1] of `\textwidth`, e.g. `\includegraphics[width=0.9\textwidth]{figures/a.png}`. Fraction spellings are `0.DIGITS`, `.DIGITS`, `1` or `1.0...`; zero, signs, arithmetic, macros, other lengths, height/angle and combined options are rejected. Validated fractional literals are normalized to `width=\textwidth` **before** Pandoc (arbitrary AST percentage attributes remain rejected), with a `fractional_image_to_full_column` adaptation recording the unit, original literal, source, fraction and loss: **the TeX print-width fraction is discarded**. Other graphics/float/layout options require review. Full-column graphics become native note-relative Markdown images without Pandoc-only attributes or implicit figure captions. Image decoding and actual app GUI rendering remain separate from byte/format-header checks.

When a source unit is already represented in an existing note, its explicit human-reviewed reuse may replace a new-note assignment:

```json
"covered_units": [{"id": "main.tex::section:4", "path": "statistics/Entropy.md",
  "sha256": "CURRENT EXISTING NOTE HASH", "review": "Reviewed source vs current note; preserve existing content."}]
```

Every source unit must still occur exactly once across new-note assignments and reviewed coverage. This field is **not an automatic semantic-equivalence test**: review differences yourself and state what is intentionally retained. Existing bytes are snapshotted and checked during staging, validation and installation; changed notes cause refusal, never restoration. Covered source labels are rejected pending explicit reference mapping. A coverage record does not rewrite, refresh or invent links to the existing note; add navigation explicitly.

`equation_anchors: true` is an optional, bounded adaptation for labeled top-level displays. One source label per display becomes its own native block-ID line outside the math, with the block separation needed by native links. Consecutive labeled equations can therefore retain distinct targets rather than ambiguously labeling their entire shared paragraph. Formula bytes, surrounding word order and existing meaningful paragraph boundaries are retained; required extra native display boundaries are recorded. Lists/callouts and ambiguous multi-label displays still require separate review. Default behavior is unchanged.

## Source-declared local math aliases (0.1.2; extended in 0.1.5)

Do not redefine a source-local alphabet or symbol globally when it conflicts with existing vault notation or built-ins. These two optional, separately typed plan fields expand only explicitly approved aliases **inside protected source math**, including math in headings and companion Markdown:

```json
"math_alphabet_aliases": [
  {"name": "H", "body": "\\mathbb{H}", "count": 2},
  {"name": "U", "body": "\\mathcal{U}", "count": 3},
  {"name": "Q", "body": "\\mathcal{Q}", "count": 4},
  {"name": "O", "body": "\\mathcal{O}", "count": 1}
],
"math_symbol_aliases": [
  {"name": "setminus", "body": "\\smallsetminus", "count": 2}
]
```

Exact bounded schemas (the example counts are illustrative, not defaults):

- Each field is a list (default `[]`). Each item has **exactly** `name`, `body`, and `count`; duplicate names within a field are rejected.
- `math_alphabet_aliases`: `name` is one ASCII letter `[A-Za-z]`. `body` is exactly `\mathbb{LETTER}` or `\mathcal{LETTER}`, where `LETTER` equals `name`, case-sensitively. No other alphabet, different letter, unbraced variant, trailing space, parameters or extra tokens are accepted.
- `math_symbol_aliases`: the **only** accepted name/body pair is `"name": "setminus", "body": "\\smallsetminus"`. No other symbol, macro, arguments or body grammar is supported.
- `count` is a required positive JSON integer (not a boolean, string or float). The total active occurrences across converted protected math must equal it exactly; unused aliases, missing occurrences and extra occurrences fail conversion.
- Each item must match exactly one active source declaration in the pinned `.tex` dependencies: an unstarred `\newcommand`, `\renewcommand` or `\providecommand` with a braced command name and a direct braced, parameter-free body, e.g. `\renewcommand{\Q}{\mathcal{Q}}` or `\renewcommand{\setminus}{\smallsetminus}`. The existing declaration-body comparison ignores outer whitespace only. Absent, mismatching or duplicate declarations are refused, not inferred. Commented, escaped, code and math-contained declaration text is excluded from proof. This is not a TeX interpreter; review conditional definitions and unsupported declaration syntax yourself.

Both fields may be used together. Replacement uses the same guarded occurrence machinery: ASCII command-name prefixes (e.g. `\QOther` or `\setminusOther`), escaped commands/row breaks and TeX math comments are not expanded or counted. Prose and fenced/inline code are untouched; an unsupported prose command is still rejected rather than expanded. Ordinary companion Markdown percent signs retain their existing Markdown semantics.

Source snapshots and each math record's `original` bytes are unchanged. Each affected math ID has an explicit adaptation record with `unit`, `math_id`, `source_macro`, `body`, and per-math `count`: existing `source_math_alphabet_expansion` for alphabets, new `source_math_symbol_expansion` for the symbol. No source or shared preamble is rewritten by either field. In particular, expanding source-local `\Q`/`\O` in formulas preserves a vault's existing `\Q = \mathbb{Q}` and built-in `\O`; do not add or replace their global definitions. Other declarations such as a `Train` operator are not accepted through these fields. This is not a generic search/replace hook.

Version 0.1.2 also excludes protected code/math from block-ID and wikilink detection, and strips genuine block IDs without swallowing adjacent equations. Powers such as `^d` are not mistaken for duplicate IDs.

## Faithful content, bounded support

- Raw math is protected **before** Pandoc, including math in headings/titles. Macros are not expanded by Pandoc; original single-/multiline layouts and paragraph breaks are retained. Only necessary delimiter/environment adaptations and explicitly declared, source-proven alphabet/symbol aliases (above) are made (`\(...\)` → `$...$`, `\[...\]` → `$$...$$`, align/gather → aligned/gathered). Inline delimiter-edge whitespace is trimmed for Markdown compatibility.
- Native lists and real item paragraphs are checked item-by-item. Tight sibling items stay tight; required Markdown list terminators are retained.
- Theorem, lemma, proposition, proof, corollary, conjecture, definition, remark, example and claim environments become native callouts. Optional titles are retained. Source labels are placed outside callouts. Labels with characters Obsidian cannot use get a deterministic sanitized/hash-suffixed block ID; the original-to-anchor map remains in the report. There are no guessed numerical references.
- Cross-references become meaningful file-qualified block links. `reference_titles` can supply better aliases for particular labels. Label aliases on root headings can attach to distinct opening blocks after title removal; ambiguous multi-label body blocks are flagged rather than silently assigned to unrelated equations.
- Keyed Pandoc citations remain keyed. Missing bibliography entries require explicit `bibliography_merge_keys`; only those raw entries are appended. Existing conflicting entries require manual resolution. The tool does not invent citations from author names, scraped link remnants, or unused template bibliography entries.
- Verbatim/code and escaped dollar signs are not math. Language-free code is fenced as `text` so literal examples cannot become lists/equations. Native pipe tables are used, not Pandoc-only simple/grid tables.
- Current shared notation is preserved byte-for-byte as a prefix. `math_definitions` accepts explicit, actually-used additions (`name`, `body`, optional `args`), never packages or a wholesale macro file. Existing commands, `\L`, accents and other protected built-ins are not silently replaced. The actual MathJax macro/delimiter registry is checked before additions load; candidate names cannot shadow built-ins. Preamble additions also trigger an actual-math regression across current vault notes. Those notes are only read, never rewritten; edits after that regression require another render before installing the shared change.
- Preamble, bibliography, source snapshots, current research notes and workspace are never restored from old initial-conversion states. Shared changes are append-only with immediate conflict checks. On a partial install failure, unchanged newly-created notes are removed; any successful shared appends are retained and flagged for review, **never rolled back by truncating user data**.

**This is not a complete TeX interpreter.** Unknown prose macros, computed/external inputs, figures/assets, unusual environments, advanced table/list syntax, multiple labeled equations in one paragraph, and some advanced citation constructs can require manual attention or be rejected. Unsupported raw TeX is not silently discarded. Body definitions are prohibited except explicitly reviewed numbering-only omissions. Basic top-level section planning is supported, not arbitrary fragment cuts inside an environment. Files must be UTF-8. Standard inputs must stay inside the project; input cycles, path escapes and destination symlink escapes are refused. Inspection/reading is not compilation and cannot emulate every TeX whitespace or macro trick. Prose checks compare the supported transformed AST with parsed Markdown; they are not a proof that arbitrary TeX has been interpreted perfectly. Review original source versus staged notes, especially for unfamiliar constructs. Plans, stages and custom renderer scripts are trusted local artifacts, not a hostile-input security boundary.

## Explicit exceptions, not automatic guesses

A custom environment such as a titled editorial box can be declared in the plan:

```json
"environments": {
  "editorialnote": {"callout": "note", "title_argument": true}
},
"color_commands": {"red": "red"}
```

`title_argument` consumes the braced title following `\begin{editorialnote}`; standard square-bracket optional statement titles are supported normally. `color_commands` only maps an explicit prose color wrapper to `\textcolor`, preserving its contents. It does not expand math macros.

Rough pasted plain-text lists/tables require **reviewed typed repairs**, not automatic inference. An example, keyed by the selected source-unit ID:

```json
"repairs": {
  "main.tex::section:2": [
    {"type": "list", "start": "1. First direction", "end_before": "Outside paragraph.",
     "style": "ordered", "items": 3}
  ],
  "main.tex::section:5": [
    {"type": "tab_table", "start": "Source\tTarget", "end_before": "Following prose.",
     "rows": 4, "columns": 2}
  ]
}
```

Boundaries must be unique non-math phrases, and counts/shapes must match. List repair preserves item text/paragraphs and explicitly ends the list before the outside paragraph. Table repair only accepts a simple literal tab-separated block. No generic search/replace content-rewriting hook is provided.

`layout_omit` may list exact numbering directives or, since 0.1.6, **one complete literal** `\vspace{DIMENSION}` per entry, with required positive integer occurrence counts. For example:

```json
"layout_omit": [{"tex": "\\vspace{0.5cm}", "count": 1}]
```

The dimension must be a positive unsigned integer or decimal (`2`, `0.5`, `.5`) immediately followed by `pt`, `mm`, `cm`, `em` or `ex`. No zero/negative spacing, star, macros, nested TeX, arithmetic, glue, extra commands or trailing prose is accepted. Duplicate entries and missing/extra active occurrences fail; protected math/code/comments do not count. Each omission is recorded as `explicit_numbering_layout_omission`, retaining its exact literal and count; source snapshots stay unchanged. Without this explicit reviewed entry, prose `\vspace` still fails conversion. This supports reviewed counter/printed-numbering and literal vertical-spacing setup, not arbitrary deletion of prose. `link_rewrites` can explicitly map a legacy URL to `{"note": "topic/Overview.md"}` or a reviewed external URL. Local `file://` references remain external, not secretly copied into an unapproved new note.

Machine-local example plans, source projects and live-corpus regression harnesses are intentionally excluded from this portable snapshot. Create a new catalog and an unapproved plan for each project; obtain human decisions before approving. Never reconstruct old initial-conversion states over current notes.

## Tests and installed paths

```sh
python3 -m unittest discover -s ~/.local/share/latex-to-obsidian/tests -v
```

Synthetic tests use disposable source directories and vaults. Real-project regressions stage only; they do not replace the already converted notes. Actual MathJax checks are separate from actual in-app visual acceptance.

- Program/source: `~/.local/share/latex-to-obsidian/`
- Launcher: `~/.local/bin/latex-to-obsidian`
- Main modules: conservative lexer/project reader, Pandoc/AST invariants, typed repairs, conversion engine, guarded storage/installation, CLI.
- Renderer adapter: `render/obsidian-math.cjs`. On other platforms or vault setups, supply a reviewed `render --script PATH --node PATH` adapter; the bundled adapter expects macOS Obsidian/Chrome and the existing math plugins. It does not install or enable them.

To uninstall the CLI, remove only its launcher symlink and this program directory. Do not delete stages/backups or revert any research notes/shared files as part of uninstalling the tool.
