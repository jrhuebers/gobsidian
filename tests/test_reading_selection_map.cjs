'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { project, canonicalize } = require('../local-reading-selection/src/source-map.cjs');
const { equalProjection, position } = require('../local-reading-selection/src/dom-map.cjs');
const units = (s, base = 0, decode) => {
  const result = project(s, base, decode);
  assert.notEqual(result, null, JSON.stringify(s));
  return result.units;
};
const visible = s => canonicalize(units(s)).map(u => u.key).join('');
const maths = s => units(s).filter(u => u.kind === 'math');

test('UTF-16 identity mapping and absolute base offset; repeated words are not searched', () => {
  const s = 'same same 😀 same';
  const u = units(s, 100);
  assert.equal(u.length, s.length);
  for (let i = 0; i < s.length; i++) {
    assert.deepEqual(u[i], { key: s[i], from: 100 + i, to: 101 + i, kind: 'text' });
  }
  const repeated = units('**same** same [same](dest)', 50).filter(x => x.key === 's');
  assert.deepEqual(repeated.map(x => x.from), [52, 59, 65]);
});

test('API accepts normalized LF only; callers normalize CRLF before calculating offsets', () => {
  const raw = 'α\r\nβ\r\n$1$';
  assert.equal(project(raw), null);
  const normalized = raw.replace(/\r\n/g, '\n');
  assert.deepEqual(maths(normalized)[0], {
    key: 'math:inline:0', from: 4, to: 7, kind: 'math', tex: '1', display: false
  });
});

test('canonicalization collapses only ASCII whitespace, trims edges, and copies input', () => {
  const input = ' \ta \n\t b\u00a0 '.split('').map((key, from) => ({ key, from, to: from + 1, kind: 'text' }));
  const before = JSON.stringify(input);
  const out = canonicalize(input);
  assert.equal(out.map(x => x.key).join(''), 'a b\u00a0');
  assert.deepEqual(out[1], { key: ' ', from: 3, to: 7, kind: 'text' });
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(canonicalize(units(' \n\t')), []);
  assert.deepEqual(canonicalize([]), []);
});

test('canonicalization treats DOM boundary points as opaque, preserving endpoint identity', () => {
  const a = { node: 'first', offset: 1 }, b = { node: 'last', offset: 2 };
  const input = [
    { key: 'x', kind: 'text', from: {}, to: {} },
    { key: '\t', kind: 'text', from: a, to: {} },
    { key: '\n', kind: 'text', from: {}, to: b },
    { key: 'y', kind: 'text', from: {}, to: {} }
  ];
  const out = canonicalize(input);
  assert.equal(out[1].key, ' ');
  assert.equal(out[1].from, a);
  assert.equal(out[1].to, b);
  assert.notEqual(input[1].to, b);
});

test('basic emphasis, nesting, strike, mark, and intraword underscores', () => {
  assert.equal(visible('**bold** *em* __strong__ _em_ ~~gone~~ ==mark=='), 'bold em strong em gone mark');
  assert.equal(visible('**a _b_ c**'), 'a b c');
  assert.equal(visible('snake_case α_β'), 'snake_case α_β');
});

test('punctuation escapes retain their complete source span', () => {
  const u = units('\\* \\$ \\& \\_ \\\\', 9);
  assert.equal(u.map(x => x.key).join(''), '* $ & _ \\');
  assert.deepEqual(u[0], { key: '*', from: 9, to: 11, kind: 'text' });
  assert.equal(maths('\\$x\\$').length, 0);
});

test('entities decode through callback; expanded UTF-16 units share the entity span', () => {
  const seen = [];
  const u = units('a &custom; z', 10, e => { seen.push(e); return '😀x'; });
  assert.deepEqual(seen, ['&custom;']);
  assert.equal(u.map(x => x.key).join(''), 'a 😀x z');
  for (const x of u.slice(2, 5)) assert.deepEqual([x.from, x.to], [12, 20]);
  assert.equal(visible('&amp; &lt; &#65; &#x1F600;'), '& < A 😀');
  assert.equal(project('&unknown;'), null);
  assert.equal(project('&amp;', 0, () => { throw Error('decoder'); }), null);
  assert.equal(project('&amp;', 0, () => null), null);
  assert.equal(project('&#0;'), null);
  assert.equal(project('&#xD800;'), null);
});

test('links and wiki aliases map visible labels, never destination occurrences', () => {
  const s = '[same](same) [[same|same]] [[target]]';
  assert.equal(visible(s), 'same same target');
  assert.deepEqual(units(s).filter(u => u.key === 's').map(u => u.from), [1, 20]);
  assert.equal(visible('[**label**](https://example.test/a) [[path|*alias*]]'), 'label alias');
});

test('headings, quotes, list markers and tasks are not selectable text', () => {
  const s = '# Title ###\n> quote\n> - [x] done\n1. first\n- second';
  assert.equal(visible(s), 'Title quote done first second');
  assert.equal(units(s).find(x => x.key === 'T').from, 2);
});

test('heading-number optouts and trailing block IDs are hidden with original offsets retained', () => {
  assert.equal(visible('# Main {-}\n## Other {.unnumbered} ###\ntext ^block-id'), 'Main Other text');
  assert.equal(visible('## A{.unnumbered}'), 'A{.unnumbered}');
  assert.equal(visible('# Main {-} ### ^block-id'), 'Main');
  assert.equal(visible('text\n^block-id'), 'text');
  assert.equal(visible('## A \\{-}'), 'A {-}');
  assert.equal(visible('`text ^block-id`'), 'text ^block-id');
  assert.equal(visible('text ^block-id trailing'), 'text ^block-id trailing');
});

test('callout title line is excluded, body remains mapped to source', () => {
  const s = '> [!note]+ Title **not parsed**\n> Body $x$';
  assert.equal(visible(s), 'Body math:inline:0');
  assert.equal(units(s).find(u => u.key === 'B').from, s.indexOf('Body'));
  assert.equal(maths(s)[0].tex, 'x');
  assert.equal(visible('> [!warning]-\n> body'), 'body');
});

test('inline and display math carry delimiter-inclusive source spans and section ordinals', () => {
  const s = 'a $1$ b $$x+y$$ c $1$';
  const m = units(s, 30).filter(u => u.kind === 'math');
  assert.deepEqual(m.map(x => x.key), ['math:inline:0', 'math:display:1', 'math:inline:2']);
  assert.deepEqual(m.map(x => s.slice(x.from - 30, x.to - 30)), ['$1$', '$$x+y$$', '$1$']);
  assert.deepEqual(m.map(x => x.tex), ['1', 'x+y', '1']);
  assert.deepEqual(m.map(x => x.display), [false, true, false]);
  assert.equal(maths('$x$')[0].key, 'math:inline:0');
  assert.equal(canonicalize(units(' $x$ ')).length, 1);
});

test('quoted/list multiline math strips container prefixes only in TeX, not source ranges', () => {
  for (const s of ['> $$\n> a \\\\ b\n> $$', '- $$\n  a \\\\ b\n  $$', '> - $$\n>   a \\\\ b\n>   $$']) {
    const m = maths(s)[0];
    assert.equal(m.tex, '\na \\\\ b\n');
    assert.equal(s.slice(m.from, m.to), s.slice(s.indexOf('$$')));
  }
});

test('explicit TeX rows, escaped dollars, braces and comments are scanned safely', () => {
  const s = '$$\n\\begin{aligned}\na &= b \\\\\nc &= \\text{a $ b} \\$ % $$ ignored\n\\end{aligned}\n$$';
  assert.equal(maths(s).length, 1);
  assert.equal(maths(s)[0].tex, s.slice(2, -2));
  assert.equal(maths('$\\{x\\}$')[0].tex, '\\{x\\}');
  assert.equal(maths('$a% $ ignored\nb$')[0].tex, 'a% $ ignored\nb');
  assert.equal(maths('$$\n# literal\n- literal\n> literal\n$$')[0].tex, '\n# literal\n- literal\n> literal\n');
  assert.equal(project('$x}$'), null);
  assert.equal(project('$x{$'), null);
});

test('currency and ambiguous or malformed math fail closed; numeric math is supported', () => {
  for (const s of ['$5 and $10', '$x', '$ x$', '$x $', '$$', '$$$x$$$', '$x$$', '$$x$y$$']) {
    assert.equal(project(s), null, s);
  }
  assert.equal(maths('$1$')[0].tex, '1');
});

test('inline code excludes Markdown, math and entities; matching backtick runs only', () => {
  assert.equal(visible('`$x$ &amp; **x**`'), '$x$ &amp; **x**');
  assert.equal(maths('``a ` $x$`` $y$').length, 1);
  assert.equal(visible('` a `'), 'a');
  assert.equal(visible('``a\nb``'), 'a b');
  assert.equal(visible('`   `'), '');
  assert.equal(project('`unclosed'), null);
});

test('fenced code is literal, including syntax-like lines and dollars', () => {
  const s = '```tex\n$x$ &amp; **literal**\n# heading\n```\n$y$';
  assert.equal(visible(s), '$x$ &amp; **literal** # heading math:inline:0');
  assert.equal(maths(s)[0].tex, 'y');
  assert.equal(visible('~~~~\n```\n$x$\n~~~~'), '``` $x$');
  assert.equal(visible('````\n```\n````'), '```');
  assert.equal(visible('> ```\n> $x$\n> ```'), '$x$');
  assert.equal(project('```\ntext'), null);
});

test('unsupported/ambiguous syntax is rejected rather than approximated', () => {
  for (const s of ['<b>x</b>', '<!-- hidden -->', '%% hidden %%', '<https://a.test>', 'a | b\n---|---',
    '[cite @a]', '[@a]', '[label][ref]', '[ref]: url', '![alt](img)', '![[embed]]',
    '[[a|b|c]]', '[[a#heading]]', '[x](a b)', '[x](a(b))', '***x***', '*open',
    '~~open', '==open', '** x**', 'a\\q', 'a\\', '    code', 'Title\n---', '---']) {
    assert.equal(project(s), null, s);
  }
});

test('bounds, argument validation and depth fail closed without throwing', () => {
  assert.equal(project('a'.repeat(65537)), null);
  assert.equal(units('a'.repeat(65536)).length, 65536);
  for (const base of [-1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER]) assert.equal(project('x', base), null);
  assert.equal(project(null), null);
  assert.equal(project('x', 0, null), null);
  assert.equal(project('> '.repeat(17) + 'x'), null);
  assert.equal(project('[[x|'.repeat(20) + 'a' + ']]'.repeat(20)), null);
  assert.deepEqual(project(''), { units: [] });
});

test('literal math identity permits ASCII padding, not Unicode or explicit TeX spacing changes', () => {
  const math = tex => [{ key: 'math:display:0', kind: 'math', tex }];
  assert.equal(equalProjection(math(' \nx + y\n '), math('x + y')), true);
  assert.equal(equalProjection(math('x\r\ny'), math('x\ny')), true);
  for (const [a, b] of [['x + y', 'x+y'], ['\u00a0x', 'x'], ['x\u2009', 'x'], [String.raw`x\ `, 'x\\'], [String.raw`x\,y`, 'x y']]) {
    assert.equal(equalProjection(math(a), math(b)), false, JSON.stringify([a, b]));
  }
  assert.equal(equalProjection(math('x'), [{ key: 'math:inline:0', kind: 'math', tex: 'x' }]), false);
});
test('UTF16 source offsets convert to logical line/ch positions without touching source', () => {
  assert.deepEqual(position('α\n😀 same', 4), { line: 1, ch: 2 });
  assert.deepEqual(position('a\nb\n', 4), { line: 2, ch: 0 });
});
test('successful units always have bounded, ordered source spans and single UTF-16 text keys', () => {
  const samples = ['**same** same', '&amp; &#x1f600;', '> - [x] α $x$\n>   $$y$$',
    '[one](two) [[three|four]]', '```\ntext\n```', '# Title {-}\ntext ^id'];
  for (const s of samples) {
    let previous = 7;
    for (const u of units(s, 7)) {
      assert.ok(u.from >= previous && u.from >= 7 && u.to > u.from && u.to <= s.length + 7);
      if (u.kind === 'text') assert.equal(u.key.length, 1);
      previous = u.from;
    }
  }
});
