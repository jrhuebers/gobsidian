"""Dependency-free guards for the native-PDF print rules in the appearance snippets.

These checks inspect the snippet bytes only. They do not render a PDF or prove
that Obsidian's export pipeline picks these snippets up; a real export in the
app remains a separate manual check. Native export keeps
`.print > .markdown-preview-view.markdown-rendered` as its root. Without the
layout helper it has an optional direct child filename h1 (no data-heading)
followed by one wrapper div per rendered top-level element. With the helper the
same root instead contains `section.local-pdf-frontpage` (moved filename h1 with
class `local-pdf-document-title` plus moved pre-first-H1 prose),
`nav.local-pdf-toc` (generated h1, `ol.local-pdf-toc-list` with numbered links),
the original div wrappers (the first marked `.local-pdf-first-section`), and
`section.local-pdf-bibliography` (generated h1 plus cloned CSL entries).
Print wrappers carry no .el-h1 or .markdown-preview-section. The footer font
custom property is bound on the HTML root on beforeprint; this file only guards
the fallback.
"""
from pathlib import Path
import re
import unittest

SNIPPETS = Path(__file__).resolve().parents[1] / 'preset/.obsidian/snippets'
H1 = SNIPPETS / 'h1-sections-title.css'
DECORATOR = SNIPPETS / 'heading-decorator-levels.css'


def no_comments(css):
    return re.sub(r'/\*[\s\S]*?\*/', '', css)


def print_blocks(css):
    """Every `@media print { ... }` body, with balanced outer braces removed."""
    text = no_comments(css)
    blocks = []
    for match in re.finditer(r'@media\s+print\s*\{', text):
        start = match.end() - 1
        depth = 0
        for index in range(start, len(text)):
            if text[index] == '{':
                depth += 1
            elif text[index] == '}':
                depth -= 1
                if depth == 0:
                    blocks.append(text[start + 1:index])
                    break
        else:
            raise AssertionError('unbalanced @media print block')
    return blocks


def parse_rules(text, context=()):
    """Flat rules as (selector, body, enclosing at-rule context) triples."""
    rules = []
    depth = 0
    prelude_start = 0
    body_start = 0
    prelude = ''
    for index, char in enumerate(text):
        if char == '{':
            if depth == 0:
                prelude = text[prelude_start:index].strip()
                body_start = index + 1
            depth += 1
        elif char == '}':
            depth -= 1
            if depth == 0:
                body = text[body_start:index]
                if prelude.startswith('@'):
                    rules.append((prelude, body, context))
                    rules.extend(parse_rules(body, context + (prelude,)))
                else:
                    rules.append((prelude, body, context))
                prelude_start = index + 1
        elif char == ';' and depth == 0:
            # At-rule bodies may hold declarations before a nested block.
            prelude_start = index + 1
    return rules


def outside_print(css):
    text = no_comments(css)
    for match in reversed(list(re.finditer(r'@media\s+print\s*\{', text))):
        start = match.end() - 1
        depth = 0
        for index in range(start, len(text)):
            if text[index] == '{':
                depth += 1
            elif text[index] == '}':
                depth -= 1
                if depth == 0:
                    text = text[:match.start()] + text[index + 1:]
                    break
    return text


class PdfPrintCssTests(unittest.TestCase):
    def setUp(self):
        self.h1_css = H1.read_text()
        self.decorator_css = DECORATOR.read_text()
        self.h1_blocks = print_blocks(self.h1_css)
        self.decorator_blocks = print_blocks(self.decorator_css)
        self.assertEqual(len(self.h1_blocks), 1, 'one print block expected in h1 CSS')
        self.assertEqual(len(self.decorator_blocks), 1, 'one print block expected in decorator CSS')
        self.h1_rules = parse_rules(self.h1_blocks[0])
        self.decorator_rules = parse_rules(self.decorator_blocks[0])

    def rule_for(self, rules, *fragments):
        matches = [(selector, body) for selector, body, context in rules
                   if not context and all(fragment in selector for fragment in fragments)]
        self.assertTrue(matches, 'no print rule for ' + ' / '.join(fragments))
        return matches[0]

    def test_print_rules_are_scoped_to_the_native_pdf_dom(self):
        for rules in (self.h1_rules, self.decorator_rules):
            for selector, _body, context in rules:
                if selector.startswith('@'):
                    self.assertIn(selector, ('@page', '@bottom-center'),
                                  'unexpected at-rule ' + selector)
                    self.assertIn(context, ((), ('@page',)))
                    continue
                self.assertTrue(selector.startswith('.print .markdown-preview-view'),
                                'unscoped print selector: ' + selector)
                self.assertNotIn('markdown-source-view', selector)
        # Screen styling must stay untouched: print-only tooling outside the block is a leak.
        for css in (self.h1_css, self.decorator_css):
            self.assertNotRegex(outside_print(css),
                                r'(?:break-before|break-after|break-inside|counter\(page\)|@page)')
            self.assertNotIn('local-pdf-', outside_print(css))

    def test_print_root_has_no_hidden_reading_padding_added_to_physical_margins(self):
        selector, body = self.rule_for(self.h1_rules, '.print .markdown-preview-view.markdown-rendered')
        self.assertEqual(selector, '.print .markdown-preview-view.markdown-rendered')
        for reset in ('padding: 0;', 'margin: 0;', 'max-width: none;'):
            self.assertIn(reset, body)

    def test_pdf_links_and_toc_share_blue_without_changing_screen_links(self):
        _, root = self.rule_for(self.h1_rules, '.print .markdown-preview-view.markdown-rendered')
        self.assertIn('--local-pdf-link-color: #1565c0;', root)
        for variable in ('--link-color', '--link-color-hover', '--link-external-color', '--link-external-color-hover'):
            self.assertIn(variable + ': var(--local-pdf-link-color);', root)
        _, links = self.rule_for(self.h1_rules, ':is(a[href], a.internal-link)')
        _, toc = self.rule_for(self.h1_rules, 'nav.local-pdf-toc .local-pdf-toc-list a')
        for body in (links, toc):
            self.assertIn('color: var(--local-pdf-link-color);', body)
        self.assertNotIn('--local-pdf-link-color', outside_print(self.h1_css))

    def test_only_pure_title_author_covers_use_page_area_optical_centering(self):
        selector, body = self.rule_for(self.h1_rules, 'section.local-pdf-frontpage:not(:has(')
        self.assertIn(':not(.local-pdf-document-title, .local-pdf-authors, .local-pdf-date)' , selector)
        for declaration in ('display: flex;', 'flex-direction: column;', 'justify-content: center;', 'box-sizing: border-box;', 'min-height: 100vh;', 'padding-block-end: 30vh;'):
            self.assertIn(declaration, body)
        self.assertNotRegex(body, r'(?<![-\w])height\s*:|overflow\s*:|position\s*:')
        _, last = self.rule_for(self.h1_rules, 'section.local-pdf-frontpage:not(:has(', '> :last-child')
        self.assertIn('margin-block-end: 0;', last)

    def test_page_footer_counts_pages_and_reserves_the_bottom_margin(self):
        page = [body for selector, body, context in self.h1_rules
                if selector == '@page' and not context]
        self.assertEqual(len(page), 1)
        self.assertRegex(page[0], r'margin-bottom:\s*16mm;')
        footer = [(selector, body) for selector, body, context in self.h1_rules
                  if selector == '@bottom-center' and context == ('@page',)]
        self.assertEqual(len(footer), 1)
        self.assertRegex(footer[0][1], r'content:\s*counter\(page\);')
        self.assertRegex(footer[0][1], r'font-family:\s*var\(--local-pdf-footer-font, Arial, sans-serif\);')
        self.assertRegex(footer[0][1], r'font-size:\s*10pt;')
        self.assertRegex(footer[0][1], r'color:\s*#000;')

    def test_decorative_h1_stroke_and_end_rule_are_removed_on_paper(self):
        selector, body = self.rule_for(self.h1_rules, 'h1[data-heading]')
        self.assertIn('markdown-rendered', selector)
        self.assertIn('border-block-start: 0;', body)
        self.assertIn('border-image: none;', body)
        self.assertIn('padding-block-start: 0;', body)
        end_selector, end_body = self.rule_for(self.h1_rules, '.markdown-preview-section::after')
        self.assertTrue(end_selector.endswith('.markdown-preview-section::after'))
        self.assertIn('content: none;', end_body)
        self.assertIn('border-block-start: 0;', end_body)
        # Authored content is never neutralised: the print block styles no hr/table/img.
        for selector, _body, _context in self.h1_rules:
            self.assertNotRegex(selector, r'(?:^|[\s>+~])hr\b')
            self.assertNotIn('table', selector)
            self.assertNotIn('img', selector)

    def test_screen_180px_inset_does_not_reach_the_printed_page(self):
        _selector, body = self.rule_for(self.h1_rules, 'h1[data-heading]')
        for screen_value in ('11.25', '5.625', 'font-text-size', 'border-image-outset'):
            self.assertNotIn(screen_value, body)
        self.assertIn('margin-block-start: 0;', body)

    def test_each_real_h1_always_starts_a_page(self):
        _selector, body = self.rule_for(self.h1_rules, 'h1[data-heading]')
        self.assertIn('break-before: page;', body)
        self.assertIn('break-after: avoid;', body)
        # The old leading-H1 exemption must not survive in any selector.
        for selector, _body, _context in self.h1_rules:
            self.assertNotIn('first-of-type > h1[data-heading]', selector)
            self.assertNotIn('h1[data-heading]:first-child', selector)
        _selector, first_body = self.rule_for(self.h1_rules, '.local-pdf-first-section')
        self.assertIn('break-before: page;', first_body)

    def test_generated_headings_have_no_inherited_screen_geometry(self):
        title_selector, title_body = self.rule_for(
            self.h1_rules, 'section.local-pdf-frontpage', 'local-pdf-document-title')
        self.assertIn('section.local-pdf-frontpage > .local-pdf-document-title', title_selector)
        self.assertIn('font-size: 2.5em;', title_body)
        self.assertIn('text-align: center;', title_body)
        self.assertIn('font-variant: small-caps;', title_body)
        for reset in ('margin-block-start: 0;', 'padding-block-start: 0;',
                      'border-block-start: 0;', 'border-image: none;'):
            self.assertIn(reset, title_body)
        for screen_value in ('11.25', '5.625', 'font-text-size', 'border-image-outset'):
            self.assertNotIn(screen_value, title_body)

        for section in ('nav.local-pdf-toc', 'section.local-pdf-bibliography'):
            selector, body = self.rule_for(self.h1_rules, section, '> h1:not([data-heading])')
            self.assertIn(section, selector)
            for reset in ('margin-block-start: 0;', 'padding-block-start: 0;',
                          'border-block-start: 0;', 'border-image: none;'):
                self.assertIn(reset, body)
            self.assertNotIn('break-before: page', body)
            self.assertNotRegex(body, r'display:\s*none')
            for screen_value in ('11.25', '5.625', 'font-text-size', 'border-image-outset'):
                self.assertNotIn(screen_value, body)

    def test_title_page_is_centred_and_followed_by_a_page_boundary(self):
        selector, body = self.rule_for(self.h1_rules, 'section.local-pdf-frontpage')
        self.assertEqual(selector.split(',')[0].strip(),
                         '.print .markdown-preview-view.markdown-rendered section.local-pdf-frontpage')
        self.assertIn('break-after: page;', body)
        self.assertIn('padding-block-start: 0;', body, 'all pages share their physical top margin')
        # Only the moved title is styled; moved intro prose keeps its authored look.
        for selector, body, _context in self.h1_rules:
            if 'local-pdf-frontpage' in selector and 'local-pdf-document-title' not in selector:
                self.assertNotRegex(body, r'(?:font-size|text-align|font-variant|color|margin-block-start)')

    def test_authors_are_a_centred_wrapping_plain_name_row(self):
        _selector, body = self.rule_for(self.h1_rules, '.markdown-rendered .local-pdf-authors')
        for rule in ('display: flex;', 'justify-content: center;', 'flex-wrap: wrap;',
                     'text-align: center;', 'font-weight: normal;', 'font-variant: normal;'):
            self.assertIn(rule, body)
        _selector, title = self.rule_for(self.h1_rules, ':has(> .local-pdf-authors)')
        self.assertIn('margin-block-end: 6mm;', title)

    def test_toc_has_latex_like_hierarchy_fixed_page_column_and_no_css_guesses(self):
        _selector, nav_body = self.rule_for(self.h1_rules, 'nav.local-pdf-toc')
        self.assertIn('break-after: page;', nav_body)
        list_selector, list_body = self.rule_for(self.h1_rules, 'local-pdf-toc-list')
        self.assertIn('list-style: none;', list_body)
        self.assertIn('padding-inline-start: 0;', list_body)
        _number_selector, number_body = self.rule_for(self.h1_rules, 'local-pdf-toc-number')
        self.assertIn('margin-inline-end: 0.25em;', number_body)
        self.assertIn('min-width: 1.5em;', number_body)
        _selector, links = self.rule_for(self.h1_rules, 'local-pdf-toc-list a')
        self.assertIn('gap: 0.6em;', links)
        self.assertIn('font-weight: inherit;', links)  # Native --link-weight must not unbold H1 rows.
        _selector, page = self.rule_for(self.h1_rules, '.local-pdf-toc-page')
        for rule in ('flex: 0 0 4ch;', 'text-align: end;', 'color: var(--text-normal);'):
            self.assertIn(rule, page)
        _selector, leader = self.rule_for(self.h1_rules, '.local-pdf-toc-leader')
        self.assertIn('overflow: hidden;', leader)
        _selector, dots = self.rule_for(self.h1_rules, '.local-pdf-toc-leader::after')
        self.assertIn('letter-spacing: 0.55em;', dots)
        self.assertRegex(dots, r'content:\s*"\.{100,}";')
        _selector, smaller = self.rule_for(self.h1_rules, 'li:not([data-toc-level="1"])')
        self.assertIn('font-size: 0.93em;', smaller)
        _selector, sections = self.rule_for(self.h1_rules, 'local-pdf-toc-list > [data-toc-level="1"]')
        self.assertIn('font-weight: bold;', sections)
        self.assertIn('margin-block-start: 0.85em;', sections)
        _selector, rows = self.rule_for(self.h1_rules, 'local-pdf-toc-list > li')
        self.assertIn('margin-block: 0.04em;', rows)
        # Native PDF destinations supply verified pages; CSS must not guess any.
        for selector, body, _context in self.h1_rules:
            if 'local-pdf-toc' in selector:
                self.assertNotRegex(body, r'(?:counter\(|target-counter)')
                if 'content:' in body:
                    self.assertIn('.local-pdf-toc-leader::after', selector)

    def test_bibliography_starts_a_page_and_keeps_entries_and_columns_sane(self):
        _selector, section_body = self.rule_for(self.h1_rules, 'section.local-pdf-bibliography')
        self.assertIn('break-before: page;', section_body)
        _entry_selector, entry_body = self.rule_for(self.h1_rules, 'local-pdf-bibliography', '.csl-entry')
        self.assertIn('break-inside: avoid;', entry_body)
        grid_selector, grid_body = self.rule_for(
            self.h1_rules, '.csl-entry:has(> .csl-left-margin + .csl-right-inline)')
        self.assertIn('display: grid;', grid_body)
        self.assertIn('grid-template-columns: auto 1fr;', grid_body)
        self.assertIn('gap: 0.6em;', grid_body)
        right_rules = [(selector, body) for selector, body, context in self.h1_rules
                       if not context and selector.endswith('.csl-right-inline')]
        self.assertEqual(len(right_rules), 1)
        _right_selector, right_body = right_rules[0]
        self.assertIn('min-width: 0;', right_body)
        self.assertIn('overflow-wrap: anywhere;', right_body)
        button_selector, button_body = self.rule_for(self.h1_rules, 'local-pdf-bibliography', 'button')
        self.assertIn('display: none !important;', button_body)
        self.assertIn('local-pdf-bibliography', button_selector)

    def test_native_filename_heading_is_not_numbered_or_forced_onto_a_page(self):
        selector, body = self.rule_for(self.h1_rules, '> h1:not([data-heading])')
        self.assertIn('> h1:not([data-heading])', selector)
        self.assertIn('break-before: auto;', body)
        self.assertIn('border-block-start: 0;', body)
        self.assertNotIn('break-before: page', body)
        self.assertNotRegex(body, r'display:\s*none')
        # Only the native filename title is matched, never a real section heading.
        for print_selector, _body, _context in self.h1_rules:
            if 'not([data-heading])' in print_selector:
                self.assertNotIn('[data-heading]', print_selector.replace('not([data-heading])', ''))

    def test_other_headings_avoid_a_stranded_page_break(self):
        selector, body = self.rule_for(self.h1_rules, ':is(h2, h3, h4, h5, h6)[data-heading]')
        for level in ['h2', 'h3', 'h4', 'h5', 'h6']:
            self.assertIn(level, selector)
        self.assertIn('break-after: avoid;', body)
        self.assertIn('break-inside: avoid;', body)

    def test_print_shows_the_hidden_h4_h6_number_labels_only(self):
        selector, body = self.rule_for(self.decorator_rules, 'data-local-heading-number')
        for level in ['4', '5', '6']:
            self.assertIn('[data-decorator-level="' + level + '"]', selector)
        self.assertIn('display: inline-block !important;', body)
        self.assertIn('opacity: 1 !important;', body)
        self.assertIn('margin-inline-end: 0.5em;', body)
        self.assertNotIn('heading-decorator-gutter-marker', selector)

    def test_print_labels_have_no_hover_shift_or_timing(self):
        _selector, body = self.rule_for(self.decorator_rules, 'data-local-heading-number')
        self.assertIn('translate: none !important;', body)
        self.assertIn('transition: none !important;', body)
        self.assertNotRegex(body, r'translate:\s*-?\d')

    def test_on_screen_rules_survive_verbatim(self):
        screen_h1 = no_comments(self.h1_css)
        for declaration in ('--h1-section-gap: calc(11.25 * var(--font-text-size, 1rem));',
                            'border-block-start: 2px solid var(--text-muted);',
                            'border-image-outset: 0 100vw;'):
            self.assertIn(declaration, screen_h1)
        screen_decorator = no_comments(self.decorator_css)
        for declaration in ('transition: translate 0.25s ease-out;',
                            'display: none !important;',
                            'margin-inline-end: 0.5em;',
                            'color: var(--h1-color, inherit);'):
            self.assertIn(declaration, screen_decorator)
        self.assertLess(screen_h1.index('@media print'), len(screen_h1))
        self.assertLess(screen_decorator.index('@media print'), len(screen_decorator))


if __name__ == '__main__':
    unittest.main()
