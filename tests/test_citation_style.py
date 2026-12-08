"""Generic compact-label style checks; no research bibliography or app session."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PRESET = ROOT / 'preset'
STYLE = PRESET / '_bibliography/compact-alphabetic.csl'
NS = {'c': 'http://purl.org/net/xbiblio/csl'}


class CitationStyleTests(unittest.TestCase):
    def test_labels_and_disambiguation_configured_in_both_outputs(self):
        root = ET.parse(STYLE).getroot()
        citation = root.find('c:citation', NS)
        bibliography = root.find('c:bibliography', NS)
        self.assertEqual(citation.get('disambiguate-add-year-suffix'), 'true')
        for output in (citation, bibliography):
            self.assertIsNotNone(output.find('.//c:text[@variable="citation-label"]', NS))
            self.assertIsNone(output.find('.//c:text[@variable="citation-number"]', NS))
        self.assertEqual(bibliography.find('c:sort/c:key', NS).get('variable'), 'citation-label')

    def test_license_attribution_and_plugin_url_consistent(self):
        root = ET.parse(STYLE).getroot()
        rights = root.find('c:info/c:rights', NS)
        self.assertIn('creativecommons.org/licenses/by-sa/3.0', rights.get('license'))
        self.assertIsNotNone(root.find('c:info/c:link[@rel="template"]', NS))
        config = json.loads((PRESET / '.obsidian/plugins/better-pandoc-reference-list/data.json').read_text())
        metadata = json.loads((ROOT / 'dependencies.json').read_text())['citation_style']
        self.assertEqual(config['cslStyleURL'], root.find('c:info/c:id', NS).text)
        self.assertEqual(config['cslStyleURL'], metadata['url'])
        self.assertFalse(config.get('cslStylePath'))

    def render(self, markdown, items):
        pandoc = shutil.which('pandoc')
        if not pandoc:
            self.skipTest('Optional real Pandoc style check needs pandoc on PATH')
        with tempfile.TemporaryDirectory(prefix='citation-style-test-') as directory:
            bib = Path(directory) / 'synthetic.json'
            bib.write_text(json.dumps(items), encoding='utf8')
            result = subprocess.run([pandoc, '--citeproc', '--bibliography=' + str(bib),
                                     '--csl=' + str(STYLE), '-t', 'plain'], input=markdown,
                                    text=True, capture_output=True, check=True)
            self.assertFalse(result.stderr.strip(), result.stderr)
            return result.stdout

    def test_real_pandoc_labels_collisions_and_bibliography_match(self):
        items = [
            {'id': 'first', 'type': 'book', 'title': 'Alpha title',
             'author': [{'family': 'Smith', 'given': 'Sam'}], 'issued': {'date-parts': [[2021]]}},
            {'id': 'second', 'type': 'book', 'title': 'Beta title',
             'author': [{'family': 'Smith', 'given': 'Sam'}], 'issued': {'date-parts': [[2021]]}},
            {'id': 'pair', 'type': 'book', 'title': 'Pair title',
             'author': [{'family': 'Jones'}, {'family': 'Taylor'}], 'issued': {'date-parts': [[2020]]}},
        ]
        output = self.render('Example [@first; @second; @pair].', items)
        citation, bibliography = output.split('\n\n', 1)
        labels = re.findall(r'\[([^\]]+)\]', citation)
        self.assertEqual(len(labels), 3)
        self.assertEqual(len(set(labels)), 3)
        self.assertTrue(all(re.search('[A-Za-z]', label) for label in labels))
        self.assertIn('[Smit21a]', citation)
        self.assertIn('[Smit21b]', citation)
        self.assertEqual(set(labels), set(re.findall(r'^\[([^\]]+)\]', bibliography, re.M)))

    def test_real_pandoc_anonymous_and_locators(self):
        items = [{'id': 'anonymous', 'type': 'book', 'title': 'Reference Handbook',
                  'issued': {'date-parts': [[2019]]}}]
        output = self.render('Example [@anonymous, p. 7].', items)
        citation = output.split('\n\n', 1)[0]
        self.assertRegex(citation, r'\[[A-Za-z]+19, p\. 7\]')


if __name__ == '__main__':
    unittest.main()
