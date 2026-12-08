---
name: latex-to-obsidian
description: Convert a LaTeX research-note project into faithful, linked Markdown notes in the Obsidian notes vault, preserving mathematics, bibliography citations, theorem labels, and paragraph structure. Use for initial conversions and carefully scoped refreshes.
---

# LaTeX research notes → Obsidian

## Inspect and plan

- Default destination: `~/vaults/notes`; sources usually live under `~/latex-notes`. Read the project's `AGENTS.md`, main document, included files, macros, and bibliography before planning.
- Leave the original project untouched. Agree note names/organization first. Usually split by main topic; keep supporting subsections inside their topic note unless requested otherwise.
- Inventory destination files, back up affected files, and stage the conversion outside the vault. Never overwrite existing notes without checking for user edits. Preserve workspace, other vaults, `.git`, `.stfolder`, and existing Syncthing setup.

## Reusable local CLI (initial conversions)

- Use `~/.local/bin/latex-to-obsidian` when installed. The portable gobsidian copy can instead run directly at `~/gobsidian/latex-to-obsidian/bin/latex-to-obsidian`; its workflow/plan guide is the adjacent package's `README.md`, with installation/platform notes in `~/gobsidian/docs/latex-to-obsidian.md`. A standalone installation conventionally keeps its guide at `~/.local/share/latex-to-obsidian/README.md`. Read the guide for the program actually used before preparing a plan or declaring new constructs supported.
- Run `inspect PROJECT --output catalog.json`, then `init-plan catalog.json --output plan.json`. The initializer deliberately makes an **unapproved, empty** plan. Decide filenames and source-unit grouping with the user, assign every pinned unit exactly once, explicitly choose root-heading retention, then approve. Never auto-approve or silently choose note boundaries.
- Run `convert plan.json --output STAGE` outside source/vault, review staged Markdown against the original, then `validate STAGE`, `render STAGE`, and only after review `install STAGE`. Exact math/layout, paragraph/list/table/citation round trips, labels and current dependency/shared-file hashes are checked. New preamble additions require a current-vault math regression; the actual built-in registry is protected. Preserve the complete stage as the audit/backup.
- Explicit `assets` can pin and exclusively copy reviewed local PNG/JPEG figures into native Markdown images; no discovery/download/image conversion. Explicit `covered_units` can reuse a current existing note only after human source/content comparison, with its byte hash and review recorded; this is not automatic semantic equivalence or permission to skip overlap. Changed coverage notes cause refusal, never restoration. Optional `equation_anchors` supports distinct top-level labeled display targets with recorded native block-boundary adaptations. See the README for bounded syntax and plan fields.
- The CLI exclusively creates **new notes** and appends only explicit, actually-needed notation/bibliography additions. It is not a refresh/overwrite tool. A stale plan, existing target, changed shared file or failed renderer requires review/restaging, not hash/count rewriting or restoring old snapshots. User edits must remain intact.
- Unsupported prose commands/environments/assets and ambiguous constructs must be flagged. Use only reviewed typed draft repairs or a separately tested, explicitly scoped enhancement; do not bypass safeguards with arbitrary replacements or old project-specific converters. Supported-AST round trips do not prove arbitrary TeX semantics: original-source prose/list checks and human review still matter.
- Synthetic tests: `python3 -m unittest discover -s ~/.local/share/latex-to-obsidian/tests -v`. Machine-local example plans encode historical approved groupings, not new proposals or refresh authorization.

## Convert faithfully

- Preserve draft wording, placeholders, repeated text, editorial reminders, equations, and citation keys. Do not silently correct or complete the mathematics.
- Use the filename/native inline title as the document title: **no duplicate Markdown title H1**. Real top-level sections use `#`, with deeper headings below. An overview may link the topic notes.
- Pandoc can parse prose, lists, and citations, but protect raw mathematics first: do not let LaTeX macro expansion rewrite notation. Preserve single-line/multiline display layout and source paragraph breaks. Adapt only necessary MathJax syntax, e.g. `align*`/`gather*` to `aligned`/`gathered` inside `$$`.
- When a source conflicts with shared notation, bounded `math_alphabet_aliases` can expand a single letter to its source-declared exact `mathbb`/`mathcal` body, and `math_symbol_aliases` permits only source-declared `setminus` → `smallsetminus`. Require explicit counts and matching declarations; never replace global accents/shared meanings or treat these as general rewrite hooks.
- Preserve tight lists and real paragraphs within items. Keep a blank line after a list when needed to end its final item: Markdown lazy continuation differs from LaTeX.
- Use exact native callouts `[!theorem]`, `[!lemma]`, `[!proposition]`, `[!proof]`; retain optional titles. Preserve LaTeX labels as stable Obsidian block IDs outside their callouts, and rewrite cross-references as meaningful links. Add descriptive IDs for unlabelled statements when useful.

## Reuse vault infrastructure

- Extend `_math/preamble.sty` minimally for notation actually required. Respect existing commands, especially `\L`; do not invent substitutes such as `\Loss`. Check MathJax support instead of importing LaTeX packages or wholesale macro files. Preserve current user additions.
- Retain Pandoc citations such as `[@key]` and use `_bibliography/refs.bib`. Copy/merge bibliography entries deliberately; source and vault copies are independent. Better Pandoc Reference List supplies compact alphabetic citations and a generated reference sidebar; do not flatten references into manually maintained text.
- Appearance belongs in CSS, not source rewrites. Existing source-aware math spacing distinguishes blank lines before/after displays. Never shrink an entire paragraph merely because an equation occurs somewhere inside it. Do not retune plugins/styles unless asked.

## Validate and deliver

- Compare mathematics, citation-key occurrences, lists, and prose before/after; account explicitly for necessary syntax adaptations. Resolve all bibliography keys, wikilinks, block IDs, and cross-references. Check the actual MathJax renderer, not only Pandoc output.
- On refreshes, compare against **current backed-up notes**, not an obsolete initial-conversion snapshot. Never erase later user edits to satisfy an old count.
- Portable synthetic tests ship in `~/gobsidian/latex-to-obsidian/tests/`; machine-specific tests/audits may additionally live under `~/admin-docs/`, outside this repository. Portable setup details are in `~/gobsidian/docs/obsidian.md`; a completed host may keep its current deployment record in `~/admin-docs/`. Archived one-off converters are not safe overwrite/update tools.
- Report changes, backups, and limits of validation. Distinguish isolated renderer tests from actual in-app verification. Reload the vault only when plugin/preamble changes require it.
