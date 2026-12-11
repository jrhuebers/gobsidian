import unittest
from pathlib import Path

CSS = (Path(__file__).resolve().parents[1] / 'preset/.obsidian/snippets/comfortable-spacing.css').read_text()
SELECTOR = '.markdown-source-view.mod-cm6:not(.is-live-preview) .cm-line.HyperMD-table-row'


class SourceTableWrapTests(unittest.TestCase):
    def test_wrap_is_exclusively_for_raw_source_table_rows(self):
        self.assertEqual(CSS.count(SELECTOR), 1)
        self.assertIn(':not(.is-live-preview)', SELECTOR)
        self.assertNotIn('cm-table-widget', SELECTOR)
        self.assertNotIn('markdown-preview-view', SELECTOR)

    def test_both_native_nowrap_and_max_content_minimum_are_overridden(self):
        body = CSS.split(SELECTOR, 1)[1].split('}', 1)[0]
        for declaration in ('white-space: pre-wrap;', 'overflow-wrap: anywhere;',
                            'word-break: normal;', 'min-width: 0;', 'max-width: 100%;'):
            self.assertIn(declaration, body)

    def test_no_font_geometry_or_generated_content_hacks(self):
        body = CSS.split(SELECTOR, 1)[1].split('}', 1)[0]
        self.assertNotRegex(body, r'(?<![\w-])(?:font|height|content|position|display|padding|margin|overflow-x)\s*[:\-]')
        self.assertNotIn('!important', body)
        self.assertNotIn('max-content', body)


if __name__ == '__main__':
    unittest.main()
