"""Dependency-free guards for neutral accents and UI-only contrast overrides.
Actual app/theme computed styles require a separate browser fixture.
"""
from pathlib import Path
import re
import unittest

SNIPPETS = Path(__file__).resolve().parents[1] / 'preset/.obsidian/snippets'


class NeutralAppearanceTests(unittest.TestCase):
    def test_both_theme_accents_and_bases_are_achromatic(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        for theme in ['light', 'dark']:
            block = re.search(r'body\.theme-' + theme + r'\s*\{([^}]+)\}', css)[1]
            for name in ['base-s', 'accent-s']:
                self.assertRegex(block, '--' + name + r':\s*0%;')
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
        self.assertIn('--tx2: #595959;', block)
        self.assertIn('--tx3: #737373;', block)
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

    def test_ribbon_corner_matches_primary_without_changing_drag_geometry(self):
        css = (SNIPPETS / 'green-notes.css').read_text()
        block = re.search(r'body \.workspace-ribbon\.mod-primary::before,\s*'
                          r'body \.workspace-ribbon\.mod-left::before\s*\{([^}]+)\}', css)[1]
        self.assertIn('background-color: var(--background-primary);', block)
        self.assertNotIn('app-region:', block)
        self.assertNotIn('display:', block)
        self.assertNotIn('content:', block)

    def test_custom_callout_colors_are_grey(self):
        css = (SNIPPETS / 'theorem-callouts.css').read_text()
        colors = re.findall(r'--callout-color:\s*(\d+),\s*(\d+),\s*(\d+);', css)
        self.assertEqual(len(colors), 3)
        self.assertTrue(all(r == g == b for r, g, b in colors))
        self.assertIn('background-color: transparent;', css)
        self.assertIn('content: "∎";', css)


if __name__ == '__main__':
    unittest.main()
