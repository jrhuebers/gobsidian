"""Dependency-free guards for neutral accents and UI-only contrast overrides.
Actual app/theme computed styles require a separate browser fixture.
"""
from pathlib import Path
import re
import unittest

SNIPPETS = Path(__file__).resolve().parents[1] / 'preset/.obsidian/snippets'


class NeutralAppearanceTests(unittest.TestCase):
    def test_both_themes_use_subtle_warm_neutrals(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        for theme in ['light', 'dark']:
            block = re.search(r'body\.theme-' + theme + r'\s*\{([^}]+)\}', css)[1]
            for name in ['base-h', 'accent-h']:
                self.assertRegex(block, '--' + name + r':\s*35;')
            for name in ['base-s', 'accent-s']:
                saturation = int(re.search('--' + name + r':\s*(\d+)%;', block)[1])
                self.assertGreater(saturation, 0)
                self.assertLessEqual(saturation, 8)
        self.assertNotRegex(css, r'(?:font-size|font-family|line-height|margin|padding)\s*:')

    def test_ui_contrast_is_scoped_and_preserves_dark_mode(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        selector, block = re.search(r'(body\.theme-light\s+:is\([^}]+\))\s*\{([^}]+)\}', css).groups()
        for name in ['workspace-ribbon', 'workspace-tab-header-container', 'mod-left-split',
                     'mod-right-split', 'status-bar', 'modal', 'menu', 'prompt']:
            self.assertIn('.' + name, selector)
        self.assertNotIn('markdown', selector)
        for alias in ['text-muted', 'text-faint', 'nav-item-color', 'icon-color',
                      'tab-text-color', 'minimal-tab-text-color', 'frame-icon-color']:
            self.assertIn('--' + alias + ':', block)
        self.assertIn('--tx2: #5d5954;', block)
        self.assertIn('--tx3: #77736d;', block)
        self.assertNotIn('body.theme-dark :is(', css)

    def test_sidebar_surfaces_use_the_shared_minimal_color(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        block = re.search(r'body \.workspace-split\.mod-right-split\s*\{([^}]+)\}', css)[1]
        self.assertIn('--background-secondary: var(--bg2);', block)
        self.assertNotIn('--background-primary:', block)
        header = re.search(
            r'body \.workspace-split\.mod-right-split :not\(\.mod-top\) '
            r'\.workspace-tab-header-container\s*\{([^}]+)\}', css)[1]
        self.assertIn('--tab-container-background: var(--bg2);', header)

    def test_inactive_document_tabs_are_tinted_without_touching_active_tabs(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        block = re.search(
            r'body \.mod-root \.workspace-tab-header:not\(\.is-active\)\s*\{([^}]+)\}', css)[1]
        self.assertIn('background-color: color-mix(in srgb, var(--background-primary) 96%, var(--text-normal));', block)
        self.assertIn('body .mod-root .workspace-tab-header:not(.is-active):hover', css)
        self.assertNotIn('!important', block)

    def test_base_h2_h3_cadence_preserves_h1_and_run_ins(self):
        css = (SNIPPETS / 'heading-spacing-reading.css').read_text()
        block = re.search(r'\.markdown-preview-view :is\(h2, h3\)\s*\{([^}]+)\}', css)[1]
        self.assertIn('margin-block-start: calc(var(--p-spacing) + 8px);', block)
        self.assertIn('--heading-spacing: calc(2em + 8px);', block)
        self.assertNotIn('margin-block-end:', block)
        self.assertIn('p:not([data-math-edge-start])', css)

    def test_screen_h3_boundary_is_smaller_without_changing_pdf_or_editor(self):
        css = (SNIPPETS / 'heading-spacing-reading.css').read_text()
        screen = re.search(r'@media screen\s*\{\s*(\.markdown-preview-view h3\s*\{([^}]+)\})\s*\}', css)
        self.assertIsNotNone(screen)
        self.assertIn('margin-block-start: var(--p-spacing);', screen[2])
        self.assertIn('--heading-spacing: var(--p-spacing);', screen[2])
        self.assertNotIn('margin-block-end:', screen[2])
        self.assertNotIn('!important', screen[2])
        self.assertNotRegex(screen[1], r'h[12456]|source|cm-')
        self.assertEqual(css.count('@media screen'), 1)

    def test_tighter_h3_boundary_preserves_below_title_and_predecessor_gaps(self):
        css = (SNIPPETS / 'heading-spacing-reading.css').read_text()
        for level, gap in ((1, 16), (2, 10), (3, 6), (4, 4), (5, 2), (6, 2)):
            self.assertIn('.markdown-preview-view h%d { margin-block-end: %dpx; }' % (level, gap), css)
        self.assertRegex(css, r'p:not\(\[data-math-edge-end\]\)\s*\{\s*margin-block-end: 2rem;')
        self.assertIn('p:not([data-math-edge-start])', css)

    def test_heading_numbers_match_heading_ink_with_a_scoped_extra_gap(self):
        css = (SNIPPETS / 'heading-decorator-levels.css').read_text()
        selector, block = re.search(
            r'(body \.custom-heading-decorator:is\([^}]+\)\[data-decorator-opacity\])'
            r'\s*\{([^}]+)\}', css).groups()
        for mode in ['reading', 'preview', 'source']:
            self.assertIn('.' + mode + '-custom-heading-decorator', selector)
        self.assertIn('color: inherit;', block)
        self.assertIn('opacity: 1;', block)
        self.assertNotRegex(block, r'(?:display|font|margin|padding|width|height|transform|content)\s*:')
        self.assertIn('margin-inline-end: 0.5em;', css)
        self.assertIn(':is(.before-heading-decorator, .before-inside-heading-decorator)', css)
        for level in [1, 2, 3]:
            self.assertIn('color: var(--h' + str(level) + '-color, inherit);', css)
        for level in [4, 5, 6]:
            self.assertIn('[data-decorator-level="' + str(level) + '"]', css)
        self.assertIn('display: none !important;', css)

    def test_local_heading_hover_matches_legacy_timing_without_layout_animation(self):
        css = (SNIPPETS / 'heading-decorator-levels.css').read_text()
        selector = r'body \.reading-custom-heading-decorator\[data-local-heading-number\]'
        block = re.search(selector + r'\s*\{([^}]+)\}', css)[1]
        self.assertIn('transition: translate 0.25s ease-out;', block)
        self.assertNotRegex(block, r'(?:margin|padding|width|height|color|opacity)\s*:')
        self.assertNotIn('transition: all', block)
        reduced = re.search(r'@media \(prefers-reduced-motion: reduce\)\s*\{\s*' + selector + r'\s*\{([^}]+)\}', css)[1]
        self.assertIn('transition: none;', reduced)

    def test_reading_links_have_paint_only_non_color_affordance(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        block = re.search(r'\.markdown-preview-view a\.internal-link,\s*'
                          r'\.markdown-preview-view a\.external-link\s*\{([^}]+)\}', css)[1]
        self.assertIn('text-decoration-line: underline;', block)
        self.assertIn('text-decoration-thickness: 1px;', block)
        self.assertIn('text-underline-offset: 0.16em;', block)
        self.assertIn('currentColor 65%', block)
        self.assertNotRegex(block, r'(?:font-size|line-height|border|margin|padding)\s*:')
        self.assertIn('a.internal-link:is(:hover, :focus-visible)', css)

    def test_terminal_callout_math_uses_box_padding_not_a_second_gap(self):
        css = (SNIPPETS / 'compact-display-math.css').read_text()
        selector = '.callout-content > p:last-child[data-math-edge-end] > .math-block:last-child'
        self.assertIn(selector, css)
        block = re.search(re.escape(selector) + r' > mjx-container[^{}]+\{([^}]+)\}', css)[1]
        self.assertIn('margin-block-end: 0;', block)
        self.assertNotIn('margin-block-start:', block)
        self.assertIn('.callout-content > .math-block:last-child', css)
        self.assertIn('--display-math-gap-after: var(--p-spacing, 1em);', css)

    def test_reading_divider_geometry_does_not_depend_on_mounted_predecessor(self):
        css = (SNIPPETS / 'h1-sections-title.css').read_text()
        css = re.sub(r'/\*[\s\S]*?\*/', '', css)
        self.assertNotIn('--h1-section-gap: calc(4.5 * var(--p-spacing))', css)
        self.assertNotIn('.mod-header + .el-h1', css)
        wrapper = re.search(r'\.markdown-preview-view > \.markdown-preview-section > '
                            r'\.el-h1\s*\{([^}]+)\}', css)[1]
        self.assertIn('padding-block-start: calc(5.625 * var(--font-text-size, 1rem));', wrapper)
        heading = re.search(r'\.markdown-preview-view > \.markdown-preview-section > '
                            r'\.el-h1 > h1\s*\{([^}]+)\}', css)[1]
        self.assertIn('margin-block-start: 0;', heading)
        self.assertIn('--h1-section-gap: calc(11.25 * var(--font-text-size, 1rem));', css)

    def test_page_rules_do_not_insert_synthetic_editor_lines(self):
        css = (SNIPPETS / 'h1-sections-title.css').read_text()
        css = re.sub(r'/\*[\s\S]*?\*/', '', css)
        selector = '.markdown-source-view.mod-cm6 .cm-line.HyperMD-header-1::before'
        block = re.search(re.escape(selector) + r'\s*\{([^}]+)\}', css)[1]
        for declaration in ['position: absolute;', 'height: 0;', 'margin: 0;',
                            'padding: 0;', 'pointer-events: none;']:
            self.assertIn(declaration, block)
        self.assertIn('border-image-outset: 0 100vw;', block)
        self.assertNotIn('display: block;', block)
        self.assertNotIn('.cm-content::after', css)
        heading = re.search(r'\.markdown-source-view\.mod-cm6 \.cm-line\.HyperMD-header-1\s*\{([^}]+)\}', css)[1]
        self.assertIn('position: relative;', heading)
        self.assertIn('--editor-h1-section-gap: calc(11.25 * var(--font-text-size, 1rem));', heading)
        self.assertIn('padding-block-start: var(--editor-h1-section-gap) !important;', heading)
        self.assertNotRegex(heading, r'margin(?:-block(?:-start|-end)?)?\s*:')
        self.assertIn('inset-block-start: calc(var(--editor-h1-section-gap) / 2);', block)
        closing = re.search(r'\.markdown-source-view\.mod-cm6 \.cm-content > '
                            r'\.cm-line:last-child::after\s*\{([^}]+)\}', css)[1]
        for declaration in ['position: absolute;', 'height: 0;', 'margin: 0;',
                            'padding: 0;', 'pointer-events: none;']:
            self.assertIn(declaration, closing)
        self.assertIn('inset-block-start: calc(100% + var(--editor-closing-gap));', closing)
        self.assertIn('padding-block-end: calc(var(--editor-closing-gap) + 2px + var(--editor-closing-tail));', css)
        self.assertIn('.markdown-preview-view h1', css)
        self.assertIn('.markdown-preview-view > .markdown-preview-section::after', css)
        self.assertIn('--inline-title-size: 1.75em;', css)
        # Screen-only title gap; the PDF title sheet has its own geometry.
        self.assertRegex(css, r'@media screen \{\s*body\.theme-light,\s*body\.theme-dark \{\s*--inline-title-margin-bottom: 1\.4em;')
        # The enlarged gap must not stack on the 180px H1 section inset when the
        # note has no introductory paragraph (title directly above the first H1).
        self.assertIn('.mod-header:has(+ .el-h1) > .inline-title', css)
        self.assertIn('.cm-line:first-child.HyperMD-header-1) > .inline-title', css)
        collapse = re.search(r'\.markdown-preview-view \.mod-header:has\(\+ \.el-h1\)[^{]*\{([^}]+)\}', css)[1]
        self.assertIn('--inline-title-margin-bottom: 0.5em;', collapse)

    def test_ribbon_corner_matches_primary_without_changing_drag_geometry(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        block = re.search(r'body \.workspace-ribbon\.mod-primary::before,\s*'
                          r'body \.workspace-ribbon\.mod-left::before\s*\{([^}]+)\}', css)[1]
        self.assertIn('background-color: var(--background-primary);', block)
        self.assertNotIn('app-region:', block)
        self.assertNotIn('display:', block)
        self.assertNotIn('content:', block)

    def test_custom_callout_colors_are_subtle_warm_greys(self):
        css = (SNIPPETS / 'theorem-callouts.css').read_text()
        colors = re.findall(r'--callout-color:\s*(\d+),\s*(\d+),\s*(\d+);', css)
        self.assertEqual(len(colors), 3)
        for r, g, b in colors:
            r, g, b = int(r), int(g), int(b)
            self.assertGreater(r, g)
            self.assertGreater(g, b)
            self.assertLessEqual(r - b, 16)
        self.assertIn('background-color: transparent;', css)
        self.assertIn('content: "∎";', css)


if __name__ == '__main__':
    unittest.main()
