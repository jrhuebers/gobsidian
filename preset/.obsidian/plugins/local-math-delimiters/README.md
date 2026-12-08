# Local math delimiters

In the **notes** vault, press **Cmd+S** (Ctrl+S on other platforms) while editing a Markdown note. This converts every unescaped `\(` and `\)` into `$`, and `\[` and `\]` into `$$`, across the **whole active note**, not just the selection. Existing dollar delimiters, whitespace, mathematics, macros and line breaks are left alone. Literal escaped backslashes and TeX row spacing such as `\\[2pt]` are preserved.

This is an explicit text conversion, including literal examples in code: it does not attempt to parse/pair math environments, remove code fences, trim math whitespace or repair malformed formulas. Use **Cmd+Z** to undo the single native editor transaction. Native cursor/multiple-selection mapping is retained. Notes are still saved by Obsidian's usual autosave; no custom file writes, timers, network access or background conversion are used.

Command palette: **Local math delimiters: Convert LaTeX math delimiters to dollars (whole active note)**. This is an editor command (Source mode or Live Preview), not a batch-vault action.

The native `editor:save-file` shortcut is unbound in `.obsidian/hotkeys.json` to avoid a Cmd+S conflict. The conversion command has its own explicit Cmd+S binding there. Obsidian already autosaves. To change the binding, use Settings → Hotkeys. Reload the vault once after initial installation, or enable the plugin in Community plugins.

Rollback: disable this plugin, remove its hotkey override, and restore the previous `editor:save-file` binding (or delete that override to restore its default). Initial config backups are under `~/admin-docs/backups/obsidian-math-delimiter-shortcut-20261205-015257/`; `hotkeys.json` did not previously exist. Do not restore the entire old community-plugin list over later user changes.
