"""Regression guards for the note list-marker ink change in comfortable-spacing.css.

These inspect snippet bytes only. They do not render a note, activate the app or
export a PDF; a native on-screen/PDF check stays a separate human step.

Why re-point the native variables instead of styling ``li::marker``:

* Reading view paints ordered/unordered markers through the native rule
  ``ol > li::marker, ul > li::marker { color: var(--list-marker-color) }`` but
  hides real bullets (``ul.has-list-bullet > li::marker { color: transparent }``)
  and draws them with ``.list-bullet:after { color/background-color:
  var(--list-marker-color) }``. ``.list-bullet`` itself is transparent, so
  ``inherit``/``currentColor`` cannot feed the bullet ``background-color``.
* Source / Live Preview paint the list glyphs through
  ``.cm-s-obsidian .cm-formatting-list { color: var(--list-marker-color) }`` and
  reuse ``.list-bullet:after``. Minimal's more-specific generic formatting ink
  needs a note-scoped list-punctuation override, excluding task tokens.
* Native PDF export clones ``.print > .markdown-preview-view.markdown-rendered``
  onto a body forced to ``theme-light`` (the app removes ``theme-dark`` and adds
  ``theme-light`` before printing), so the same variables and ``.markdown-rendered``
  scope resolve on paper too.

Re-point the native variables to ``--text-normal`` on screen and to native
PDF's forced black body ink on paper, leaving task checkboxes,
strikethrough/callout colors, spacing and app chrome untouched.
"""
from pathlib import Path
import re
import unittest

SNIPPET = (Path(__file__).resolve().parents[1]
           / 'preset/.obsidian/snippets/comfortable-spacing.css')
CSS = SNIPPET.read_text()
MARKER_VARS = ('--list-marker-color', '--list-marker-color-hover',
               '--list-marker-color-collapsed')
EXPECTED_SCOPE = ('.markdown-rendered', '.markdown-source-view.mod-cm6')
NORMAL_TEXT = 'var(--text-normal)'


def _strip_comments(css):
    return re.sub(r'/\*[\s\S]*?\*/', '', css)


def _flat_rules(css):
    """Flat (selector, body) pairs. A rule nested in an at-rule keeps the
    at-rule for its prelude, so an accidental ``@media screen`` wrapper shows up
    as an unexpected selector instead of passing silently."""
    text = _strip_comments(css)
    rules, depth, prelude_start, body_start, prelude = [], 0, 0, 0, ''
    for index, char in enumerate(text):
        if char == '{':
            if depth == 0:
                prelude = text[prelude_start:index].strip()
                body_start = index + 1
            depth += 1
        elif char == '}':
            depth -= 1
            if depth == 0:
                rules.append((prelude, text[body_start:index]))
                prelude_start = index + 1
    return rules


def _declarations(body):
    declarations = {}
    for part in body.split(';'):
        part = part.strip()
        if not part:
            continue
        name, _, value = part.partition(':')
        declarations[name.strip()] = value.strip()
    return declarations


class ListMarkerInkTests(unittest.TestCase):
    def setUp(self):
        self.rules = _flat_rules(CSS)
        self.marker_rules = [(selector, body) for selector, body in self.rules
                             if not selector.startswith('@') and any(var + ':' in body.replace(' ', '')
                                    for var in MARKER_VARS)]
        self.assertEqual(len(self.marker_rules), 1,
                         'exactly one rule should set the list-marker variables')
        self.selector, self.body = self.marker_rules[0]
        self.declarations = _declarations(self.body)
        self.selector_parts = {part.strip() for part in self.selector.split(',')}

    def test_declares_only_the_three_native_marker_variables_as_normal_text(self):
        self.assertEqual(set(self.declarations), set(MARKER_VARS))
        for var in MARKER_VARS:
            self.assertEqual(self.declarations[var], NORMAL_TEXT,
                             var + ' must equal the ordinary note-text ink')

    def test_scope_is_exactly_note_content_and_reaches_every_surface(self):
        # Reading + native PDF share `.markdown-rendered`; the editor adds the
        # `.markdown-source-view.mod-cm6` wrapper for both Source and Live Preview.
        self.assertEqual(self.selector_parts, set(EXPECTED_SCOPE))
        self.assertIn('.markdown-rendered', self.selector_parts)
        self.assertIn('.markdown-source-view.mod-cm6', self.selector_parts)
        self.assertFalse(self.selector.startswith('@'),
                         'not wrapped in an at-rule, so native PDF print sees it')

    def test_scope_does_not_leak_to_app_chrome_or_math(self):
        for forbidden in ('body', '*', ':root', '.bases', '.list-number',
                          '.workspace', '.nav', 'svg', 'math', 'mjx', '::marker',
                          'list-bullet', 'cm-formatting'):
            self.assertNotIn(forbidden, self.selector,
                             'selector must not touch ' + forbidden)

    def test_changes_paint_only_via_variables_not_layout_or_direct_color(self):
        # No direct paint, geometry or generated content in the rule body.
        self.assertNotIn('::marker', self.body)
        self.assertNotIn('list-bullet', self.body)
        self.assertNotIn('background', self.body)
        self.assertNotIn('!important', self.body)
        self.assertNotRegex(self.body, r'(?<![\w-])color\s*:')
        self.assertNotRegex(
            self.body,
            r'(?<![\w-])(?:font|line-height|margin|padding|width|height|'
            r'content|display|position|top|bottom|inset)\s*:')

    def test_each_marker_variable_has_only_screen_and_native_pdf_authorities(self):
        for var in MARKER_VARS:
            self.assertEqual(len(re.findall(re.escape(var) + r'\s*:', CSS)), 2,
                             var + ' must have only screen and native-PDF authorities')

    def test_native_pdf_markers_match_forced_black_body_ink(self):
        selector, body = next((s, b) for s, b in self.rules if s == '@media print')
        self.assertIn('.print .markdown-preview-view.markdown-rendered', body)
        for var in MARKER_VARS:
            self.assertRegex(body, re.escape(var) + r'\s*:\s*#000\s*;')
        self.assertNotIn('font', body)
        self.assertNotIn('!important', body)

    def test_spacing_and_semantic_colors_are_untouched(self):
        # The existing spacing authority is intact and not re-declared here.
        self.assertEqual(CSS.count('--list-spacing: 0.1em;'), 1)
        self.assertEqual(CSS.count('--p-spacing: 2rem;'), 1)
        for spacing in ('--list-spacing', '--list-indent', '--list-bullet',
                        '--compact-block-gap'):
            self.assertNotIn(spacing, self.body)
        # No checkbox / strikethrough / callout / task-list semantic overrides.
        for semantic in ('checkbox', 'strikethrough', 'task-list', '--callout'):
            self.assertNotIn(semantic, self.body.lower())
            self.assertNotIn(semantic, self.selector.lower())
        for semantic_var in ('--checkbox-color', '--strikethrough-color',
                             '--callout-color'):
            self.assertNotIn(semantic_var, CSS)

    def test_minimal_formatting_cascade_is_overridden_only_for_list_punctuation(self):
        selector = '.markdown-source-view.mod-cm6 .cm-formatting-list:not(.cm-formatting-task)'
        matches = [(s, b) for s, b in self.rules if s == selector]
        self.assertEqual(len(matches), 1)
        self.assertEqual(_declarations(matches[0][1]), {'color': NORMAL_TEXT})
        self.assertNotIn('!important', matches[0][1])

    def test_braces_are_balanced(self):
        self.assertEqual(CSS.count('{'), CSS.count('}'))


if __name__ == '__main__':
    unittest.main()
