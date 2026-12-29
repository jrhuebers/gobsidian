"""Static scope guards, not native GUI proof, for tall-inline-math bullets.

Obsidian floats its custom .list-bullet at the top of the first line. An inline
fraction can move the text baseline down without moving that float. Only tight
Reading unordered items with a direct inline-math child opt into baseline flow;
loose paragraph-wrapped items, tasks, ordered lists and Source retain native CSS.
Computed baseline/indentation/height checks belong in the browser fixture.
"""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
CSS = (ROOT / 'preset/.obsidian/snippets/compact-lists.css').read_text()
SELECTOR = ('.markdown-preview-view ul > li:has(> .math-inline)'
            ':not(:has(> .math-block)):not(.task-list-item) > .list-bullet')


class ListBulletBaselineTests(unittest.TestCase):
    def test_only_direct_inline_math_in_tight_reading_bullets_is_targeted(self):
        rules = re.findall(re.escape(SELECTOR) + r'\s*\{([^}]+)\}', CSS)
        self.assertEqual(len(rules), 1)
        self.assertNotIn('.markdown-source-view', SELECTOR)
        self.assertNotIn(' ol ', SELECTOR)
        self.assertIn(':has(> .math-inline)', SELECTOR)
        self.assertIn(':not(:has(> .math-block))', SELECTOR)
        self.assertIn(':not(.task-list-item)', SELECTOR)

    def test_native_inline_flex_baseline_and_columns_are_preserved(self):
        block = re.search(re.escape(SELECTOR) + r'\s*\{([^}]+)\}', CSS)[1]
        declarations = dict(part.strip().split(':', 1)
                            for part in block.split(';') if part.strip())
        declarations = {k.strip(): v.strip() for k, v in declarations.items()}
        self.assertEqual(declarations,
                         {'float': 'none', 'margin-inline-end': '0.8em'})
        # Do not replace native glyph/hover/collapse paint or shrink the math.
        for forbidden in ('!important', 'font', 'color', 'transform', 'content',
                          'padding', 'width', 'height', 'position'):
            self.assertNotIn(forbidden, block)

    def test_existing_display_gap_and_item_padding_authorities_remain(self):
        self.assertIn('li[data-math-edge-end] {\n  padding-block-end: 0;', CSS)
        self.assertIn('li[data-math-edge-end] + li {\n  padding-block-start: 0;', CSS)
        ordinary = (ROOT / 'preset/.obsidian/snippets/comfortable-spacing.css').read_text()
        self.assertIn('--list-spacing: 0.1em;', ordinary)
        self.assertIn('--compact-block-gap: 6px;', ordinary)
        displays = (ROOT / 'preset/.obsidian/snippets/compact-display-math.css').read_text()
        self.assertIn('.markdown-rendered :is(ul, ol) .math-block {\n  --compact-block-gap: 4px;', displays)


if __name__ == '__main__':
    unittest.main()
