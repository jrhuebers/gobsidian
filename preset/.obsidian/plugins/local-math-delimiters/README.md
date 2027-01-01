# Local math delimiters and basic formatting

Press **Cmd+S** (Ctrl+S elsewhere) in a Markdown editor to format math throughout
**the active note**, not only the selection. This is an explicit editor command,
not an autosave hook or a whole-vault action. Native autosave still handles saving.
Command palette: **Local math delimiters: Format math (whole active note)**.

## Small, predictable rules

- Pair `\(…\)`, `\[…\]`, `$…$` and `$$…$$`; convert the first two to dollars.
- Inline math becomes `$expression$`, without delimiter-edge whitespace.
- A plain single logical display row becomes `$$ expression $$`, even if its source
  was unnecessarily wrapped across lines.
- Explicit `\\` / `\cr` rows and supported structured environments keep a
  multiline display with `$$` on its own opening/closing lines. Each explicit
  row ends a source line; each supported `\begin{…}` and `\end{…}` goes on its
  **own line**, separate from the equation content, even for one-row `aligned`.
  Simple `[t]`, `[b]` or `[c]` positions stay with `aligned`/`gathered` opening
  headers. Row-spacing syntax such as `\\[2pt]` and `\\*` stays intact. The small
  environment allowlist is aligned/gathered/split, cases and the standard matrix
  variants; unfamiliar
  environments are left alone.
- Normalize ordinary whitespace, space `=`, `<`, `>`, common ASCII relation
  pairs, selected relation commands (`\leq`, `\geq`, `\approx`, `\in`, etc.) and
  binary `+`. Unary signs and binary minus are not inferred/reformatted.
- Separate plainly adjacent subscripted letters: `z_jd_j` → `z_j d_j`.
  This source-only space does not change rendering. The small rule handles plain
  letters with unbraced single-letter/digit indices, outside grouped expressions
  and before any macro in that expression. It leaves groups, macro arguments,
  superscripts and uncertain runs alone; it never infers multiplication/grouping.
- Preserve commands and explicit spacing (`\,`, `\!`, `\;`, `\quad`, `\ `, `~`).
  Text-like and braced/optional unknown macro arguments are opaque: their literal
  contents are not reformatted. Known math arguments such as those of `\frac`
  are formatted. Arbitrary custom delimiter-based literal macros are not parsed.
- Preserve the source blank lines **outside** math, which control this vault's
  rendered equation spacing. This command does not change CSS or notation.

For example:

```tex
$ a=b+c $                 → $a = b + c$
$z_jd_j$                  → $z_j d_j$
\[x=y\]                  → $$ x = y $$
```

```tex
$$a=b\\c=d$$
```

becomes:

```tex
$$
a = b \\
c = d
$$
```

For example, `$$\begin{aligned}a&=b\end{aligned}$$` becomes:

```tex
$$
\begin{aligned}
a &= b
\end{aligned}
$$
```

Common list/blockquote continuation prefixes and the document's CRLF line style
are preserved when inserting display lines. A multiline expression embedded
beside prose, a mixed container prefix, or an inline expression with explicit
rows is left unchanged rather than restructuring the surrounding Markdown.

## Conservative exclusions and warnings

Unlike version 0.1.0, **code examples are not converted**: fenced/inline code,
indented code, initial YAML, Markdown comments, link destinations/URLs and raw
HTML attributes/code are protected. Ambiguous
four-space-indented list content may therefore also be left alone.

TeX comments, definitions, verbatim constructs, multiline opaque arguments,
empty expressions, unbalanced braces/environments and unfamiliar environments
are left unchanged. A brief Notice gives the first original source line/reason.
If delimiter pairing itself is ambiguous (including unescaped currency), the
formatter stops at that point rather than guessing how later text is delimited;
earlier independent edits can still be applied. Escape literal currency as `\$`.
This is not a full TeX parser, a MathJax syntax checker or mathematical validation.
It never changes algebra, chooses notation, or converts `\frac` to `\dfrac`.

All changes are one **native editor transaction**; Cmd+Z undoes them together.
Offsets refer to the original document, with native cursor/selection mapping and
unchanged fragment edges excluded from replacements. A second invocation is a
no-op. There is no `setValue`, custom file write, background timer or network use.

The existing plugin ID and `convert-to-dollars` command ID are retained so the
explicit Cmd+S binding in `hotkeys.json` still works. Native `editor:save-file`
remains unbound in Markdown to avoid a conflict; source-editor panes still save
normally. After this JavaScript update, toggle **Local math delimiters** off/on
once in Community plugins. The plugin never reloads itself or the app.

Rollback: disable the plugin and remove its hotkey override; remove the empty
native-save override to restore Obsidian's default shortcut. Do not replace the
whole community-plugin list or restore old research notes. Deployment backups
are machine-local, outside this public repository.
