"""Keep the agent entry point and recommended setup inventory internally consistent."""
import json
from pathlib import Path
import re
import unittest
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]


class AgentSetupDocumentationTests(unittest.TestCase):
    def test_every_guide_is_in_agent_index(self):
        index = (ROOT / 'AGENTS.md').read_text()
        for guide in (ROOT / 'docs').glob('*.md'):
            with self.subTest(guide=guide.name):
                self.assertIn('docs/' + guide.name, index)

    def test_entry_point_and_execution_guide_have_resolvable_local_links(self):
        for name in ('README.md', 'AGENTS.md', 'docs/agent-setup.md'):
            path = ROOT / name
            text = path.read_text()
            if name != 'docs/agent-setup.md':
                self.assertIn('docs/agent-setup.md', text)
            for target in re.findall(r'\[[^\]]*\]\(([^)]+)\)', text):
                if '://' in target or target.startswith(('mailto:', '#')):
                    continue
                local = unquote(target.split('#', 1)[0])
                with self.subTest(file=name, target=target):
                    self.assertTrue((path.parent / local).exists())

    def test_recommended_order_excludes_optional_and_legacy_plugins(self):
        data = json.loads((ROOT / 'dependencies.json').read_text())
        order = data['desired_enabled_order']
        self.assertEqual(len(order), len(set(order)))
        required = set(data['bundled_local_plugins']) | {'obsidian-latex', 'better-pandoc-reference-list'}
        self.assertEqual(set(order), required)
        self.assertEqual(len(order), 9)
        self.assertEqual(order[-1], 'local-reading-selection')
        self.assertTrue(data['bundled_local_plugins']['local-reading-selection']['isDesktopOnly'])
        self.assertNotIn('loupe', order)
        self.assertNotIn('heading-decorator', order)
        self.assertTrue(data['community_plugins']['loupe']['optional'])
        self.assertFalse(data['community_plugins']['loupe']['default_enabled'])
        self.assertEqual(json.loads((ROOT / 'preset/.obsidian/community-plugins.json').read_text()), [])

    def test_guide_records_handoffs_and_integrity_limitations(self):
        text = (ROOT / 'docs/agent-setup.md').read_text()
        for section in range(7):
            self.assertRegex(text, r'(?m)^## ' + str(section) + r'\. ')
        for boundary in ('Restricted Mode', 'data.json', 'pass / fail / deferred',
                         'runtime CLI', 'GUI', 'SHA-256', 'Pandoc', 'main',
                         'partial', 'Existing unrelated vault'):
            self.assertIn(boundary, text)
        self.assertIn('it does not verify installed applications', text)
        self.assertIn('not proof of the running version', text)
        self.assertIn('do not infer it from the app version', text.lower())

    def test_recorded_local_versions_and_pdf_allowlist_are_explicit(self):
        data = json.loads((ROOT / 'dependencies.json').read_text())
        for plugin_id, item in data['bundled_local_plugins'].items():
            actual = json.loads((ROOT / 'preset/.obsidian/plugins' / plugin_id / 'manifest.json').read_text())
            self.assertEqual(item['version'], actual['version'])
        text = (ROOT / 'docs/agent-setup.md').read_text()
        for version in data['pdf_reviewed_app_versions']:
            self.assertIn(version, text)
        converter = (ROOT / 'latex-to-obsidian/src/latex_to_obsidian/__init__.py').read_text()
        version = re.search(r"__version__\s*=\s*['\"]([^'\"]+)", converter).group(1)
        self.assertEqual(data['tested_runtime']['portable_converter'], version)


if __name__ == '__main__':
    unittest.main()
