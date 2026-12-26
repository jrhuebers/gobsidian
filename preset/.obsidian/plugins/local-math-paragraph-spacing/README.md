# Source-aware Math Spacing

Local offline helper for this vault's `compact-display-math` CSS snippet.

In Reading view, Obsidian can turn a multi-line `$$` display into its own block whether or not the source has a blank line before/after it. CSS alone cannot reliably recover that distinction. This plugin reads the existing render context's section text/line coordinates and marks each display's two sides independently:

- no source blank line: `tight` (the compact gap configured by CSS, currently 4px inside lists and 6px elsewhere with `comfortable-spacing`, otherwise 4px);
- source blank line: `paragraph` (the theme's paragraph spacing).

Therefore a paragraph break **after** an equation creates extra space below, not a matching gap above. If there is a blank line on both sides, both sides get paragraph spacing. A quoted empty line (`>`) counts as a blank line inside a callout. Fenced code, frontmatter, and inline code are excluded.

Paragraph-edge markers inspect meaningful DOM content, including text nodes. A display must actually be the first/last content of its paragraph before the corresponding outer paragraph margin is adjusted. A paragraph containing an equation in the middle retains both normal paragraph margins; its following prose is not pulled toward the next paragraph. The equation itself owns the gap only at a genuine equation/text boundary.

Version 0.1.4 also marks a list item when its last meaningful content is a display. Together with `compact-lists`, this removes that item's bottom padding and the next item's top padding, leaving only the equation's own below-display gap. Both tight and loose lists are covered. Trailing prose, media or a following sublist prevents the marker; nested and embedded renders do not claim a containing outer item. Ordinary list spacing, source paragraph gaps and the display's top margin are unchanged.

Obsidian may reuse a rendered section when blank-line edits leave its HTML unchanged. The helper listens for editor changes and vault modifications, marks only matching open Markdown views dirty, and coalesces refreshes with one 150ms debounce. It retains the public postprocessor context for each section: `getSectionInfo()` supplies the renderer's current text/coordinates even when HTML is reused. It updates spacing/edge datasets in place rather than forcing `rerender(true)`, which empties sections, temporarily collapses page height and can disturb mode-switch scroll restoration. The helper never sets scroll positions or rebuilds Markdown DOM.

Native `MarkdownRenderChild` lifetimes release section/context references. A rendering-document ID groups visible and cached/offscreen sections, without refreshing a hidden editor's old preview. Embedded renderers keep ownership of their own markers. Editing views stay dirty until a layout/active-leaf event shows Reading view; unrelated notes are not refreshed, and completed refreshes do not loop. Disable/unload cancels pending work, unregisters listeners and clears the context registry.

Native Source/Reading scroll synchronization is line-based and approximate: their layouts differ, especially for tall equations, collapsed blocks and large section gaps. Removing the extra forced rebuild avoids that additional source of jumping; this plugin does not replace Obsidian's mode-switch or scroll mapping.

No source files are changed. No network, vault reads, mode switches, focus changes, save commands, app reloads, polling, or MathJax renderer replacement. The refresh timer is cancellable and never writes note data. Renders without reliable source coordinates are left at the CSS fallback. Live Preview retains native source blank lines and the existing compact equation padding. Horizontal alignment is unchanged. Extra blank lines within an existing paragraph break do not multiply the gap.

After installing/updating the JavaScript, toggle **Source-aware Math Spacing** off and on once in Community plugins (or reopen the vault). Later source-spacing edits refresh without restarting Obsidian. Disable this plugin for the previous uniformly compact fallback. Disabling the `compact-display-math` snippet restores native theme margins.
