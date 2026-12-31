'use strict';
// Optional isolated DOM test. Requires Chrome, not Obsidian or npm packages.
// This models public view/editor/renderer APIs; it is NOT native GUI proof.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const http = require('node:http'), { spawn } = require('node:child_process');
const bundle = fs.readFileSync(path.join(__dirname, '../preset/.obsidian/plugins/local-reading-selection/main.js'), 'utf8');
const fixture = String.raw`
(async () => {
  const results = [], hooks = {}, children = [];
  class MarkdownView {}
  class Plugin { register(f) { this.cleanup = f; } registerEvent() {} registerMarkdownPostProcessor(f, order) { this.processor = f; if (order >= 0) throw Error('Must precede MathJax'); } }
  class MarkdownRenderChild { register(f) { this.dispose = f; } }
  window.require = name => { if (name !== 'obsidian') throw Error(name); return { Plugin, MarkdownView, MarkdownRenderChild }; };
  window.module = { exports: {} };
  const script = document.createElement('script'); script.src = '/bundle.js'; document.head.append(script);
  await new Promise((ok, no) => { script.onload = ok; script.onerror = no; });
  const ViewPlugin = module.exports, host = document.querySelector('#host'), sections = document.querySelector('#sections');
  const view = new MarkdownView(), file = { path: 'synthetic.md' }; let text = '', mode = 'preview', calls = [];
  Object.assign(view, { containerEl: host, contentEl: host.querySelector('.view-content'), file, getMode: () => mode,
    editor: { getValue: () => text, setSelection: (a, h) => calls.push(['select', a, h]), scrollIntoView: (r, c) => calls.push(['scroll', r, c]), focus() { throw Error('Focus forbidden'); }, setValue() { throw Error('Writes forbidden'); } } });
  const app = { workspace: { on(n, f) { hooks[n] = f; return {}; }, onLayoutReady(f) { f(); }, getLeavesOfType: () => [{ view }], getActiveViewOfType: () => view },
    vault: { on(n, f) { hooks[n] = f; return {}; }, getAbstractFileByPath: () => file } };
  const plugin = new ViewPlugin(); plugin.app = app; plugin.onload(); const bridge = plugin.bridge;
  // Headless fixture represents a focused app document; no real window focus.
  Object.defineProperty(document, 'hasFocus', { value: () => true });
  const tick = () => new Promise(ok => requestAnimationFrame(ok));
  const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(JSON.stringify({ actual: a, expected: b })); };
  const t = el => el.firstChild;
  const select = (a, x, b, y) => { const s = getSelection(); s.removeAllRanges(); s.setBaseAndExtent(a, x, b, y); return s; };
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  async function setup(source, parts, opts = {}) {
    bridge.cancel(bridge.records.get(view)); for (const child of children.splice(0)) child.dispose();
    getSelection().removeAllRanges(); mode = 'preview'; host.dataset.mode = 'preview'; text = source; calls = [];
    sections.innerHTML = parts.map(p => '<div class="section">' + p.html + '</div>').join('');
    [...sections.children].forEach((root, i) => {
      const p = parts[i], ctx = { docId: p.docId || 'native-document', sourcePath: p.path || file.path,
        getSectionInfo: () => opts.nullInfo ? null : ({ text: opts.contextText ?? text, lineStart: p.start ?? 0, lineEnd: p.end ?? source.split('\n').length - 1 }), addChild(c) { children.push(c); } };
      if (!opts.untracked) plugin.processor(root, ctx);
      // Synthetic nested MathJax-like glyph DOM. We test actual Range/Selection
      // APIs; math source identity was captured BEFORE this replacement.
      for (const math of root.querySelectorAll('.math')) { math.innerHTML = '<mjx-container><mjx-mrow><mjx-mi>x</mjx-mi><mjx-mo>+</mjx-mo><mjx-mi>y</mjx-mi></mjx-mrow></mjx-container>'; math.classList.add('is-loaded'); }
    });
    bridge.refresh(); await tick();
    return sections;
  }
  async function run(name, source, parts, selection, expected, opts = {}) {
    try {
      const root = await setup(source, parts, opts); const s = selection(root);
      const record = bridge.records.get(view), p = bridge.resolve(record, s);
      if (expected === null) { eq(p, null); bridge.capture(document); mode = 'source'; host.dataset.mode = 'source'; await tick(); await tick(); await tick(); eq(calls, []); }
      else {
        if (!p) throw Error('No mapping'); eq([p.from, p.to], expected);
        bridge.capture(document); mode = 'source'; host.dataset.mode = 'source'; await tick(); await tick(); await tick();
        eq(calls.length, 2); eq(calls[0], ['select', p.anchor, p.head]); eq(calls[1][0], 'scroll'); eq(calls[1][2], true);
        await tick(); hooks['layout-change'](); await tick(); eq(calls.length, 2);
        eq(text, source);
      }
      results.push({ name, pass: true });
    } catch (error) { results.push({ name, pass: false, error: String(error.message) }); }
  }
  const para = html => [{ html: '<p>' + html + '</p>' }];
  await run('second repeated occurrence', 'same same same', para('same same same'), r => select(t(r.querySelector('p')), 5, t(r.querySelector('p')), 9), [5, 9]);
  await run('backward repeated occurrence', 'same same same', para('same same same'), r => select(t(r.querySelector('p')), 9, t(r.querySelector('p')), 5), [5, 9]);
  const formatted = 'Before **same** after [same](dest).';
  await run('formatted prose crossing a link', formatted, para('Before <strong>same</strong> after <a href="dest">same</a>.'), r => select(t(r.querySelector('strong')), 0, t(r.querySelector('a')), 4), [formatted.indexOf('same'), formatted.lastIndexOf('same') + 4]);
  await run('escaped punctuation whole source token', 'a \\* b &amp; c', para('a * b &amp; c'), r => select(t(r.querySelector('p')), 2, t(r.querySelector('p')), 3), [2, 4]);
  await run('entity whole source token', 'a \\* b &amp; c', para('a * b &amp; c'), r => select(t(r.querySelector('p')), 6, t(r.querySelector('p')), 7), [7, 12]);
  await run('UTF16 emoji', 'a 😀 same', para('a 😀 same'), r => select(t(r.querySelector('p')), 2, t(r.querySelector('p')), 4), [2, 4]);
  await run('element boundary points', '**same**', para('<strong>same</strong>'), r => { const p = r.querySelector('p'); return select(p, 0, p, 1); }, [2, 6]);
  await run('cross paragraph passage', 'first same\n\nsecond same', [{ html: '<p>first same</p>', start: 0, end: 0 }, { html: '<p>second same</p>', start: 2, end: 2 }], r => select(t(r.children[0].firstChild), 6, t(r.children[1].firstChild), 11), [6, 23]);
  const inline = 'Before $x_j+y_j$ after', math = '<span class="math math-inline">x_j+y_j</span>';
  await run('one glyph expands inline math', inline, para('Before ' + math + ' after'), r => select(t(r.querySelector('mjx-mo')), 0, t(r.querySelector('mjx-mo')), 1), [7, 16]);
  await run('prose to math endpoint expansion', inline, para('Before ' + math + ' after'), r => select(t(r.querySelector('p')), 3, t(r.querySelector('mjx-mo')), 1), [3, 16]);
  await run('math to prose endpoint expansion', inline, para('Before ' + math + ' after'), r => select(t(r.querySelector('mjx-mo')), 0, r.querySelector('p').lastChild, 4), [7, 20]);
  await run('duplicate equations use DOM/source order', '$x$ then $x$', para('<span class="math math-inline">x</span> then <span class="math math-inline">x</span>'), r => select(t(r.querySelectorAll('mjx-mi')[2]), 0, t(r.querySelectorAll('mjx-mi')[3]), 1), [9, 12]);
  const display = '$$\n\\begin{aligned}\nx &= y \\\\\nz &= w\n\\end{aligned}\n$$';
  await run('whole multiline display includes delimiters', display, [{ html: '<div class="math math-block">' + esc(display.slice(2, -2)) + '</div>' }], r => select(t(r.querySelector('mjx-mi')), 0, t(r.querySelector('mjx-mo')), 1), [0, display.length]);
  const quoted = '> - $$\n>   x \\\\ y\n>   $$';
  await run('quoted list multiline source prefixes retained', quoted, [{ html: '<blockquote><ul><li><span class="list-bullet"></span><div class="math math-block">\nx \\\\ y\n</div></li></ul></blockquote>' }], r => select(t(r.querySelector('mjx-mi')), 0, t(r.querySelector('mjx-mi')), 1), [4, quoted.length]);
  await run('heading ignores generated numbers', '## Heading', [{ html: '<h2><span class="custom-heading-decorator">1.2</span>Heading</h2>' }], r => select(r.querySelector('h2').lastChild, 0, r.querySelector('h2').lastChild, 7), [3, 10]);
  await run('generated heading number has no editable source', '## Heading', [{ html: '<h2><span class="custom-heading-decorator">1.2</span>Heading</h2>' }], r => select(t(r.querySelector('span')), 0, t(r.querySelector('span')), 1), null);
  await run('callout body but not generated title', '> [!note] Title\n> Body.', [{ html: '<div class="callout"><div class="callout-title">Title</div><div class="callout-content"><p>Body.</p></div></div>' }], r => select(t(r.querySelector('p')), 0, t(r.querySelector('p')), 4), [18, 22]);
  await run('callout title excluded', '> [!note] Title\n> Body.', [{ html: '<div class="callout"><div class="callout-title">Title</div><div class="callout-content"><p>Body.</p></div></div>' }], r => select(t(r.querySelector('.callout-title')), 0, t(r.querySelector('.callout-title')), 3), null);
  await run('whole callout boundary cannot silently drop authored title', '> [!note] Title\n> Body.', [{ html: '<div class="callout"><div class="callout-title">Title</div><div class="callout-content"><p>Body.</p></div></div>' }], r => { const el = r.querySelector('.callout'); return select(el, 0, el, el.childNodes.length); }, null);
  await run('math inside unsupported title is not a body endpoint', '> [!note] $x$\n> Body.', [{ html: '<div class="callout"><div class="callout-title"><span class="math math-inline">x</span></div><div class="callout-content"><p>Body.</p></div></div>' }], r => select(t(r.querySelector('mjx-mi')), 0, t(r.querySelector('p')), 4), null);
  await run('intervening unknown output invalidates entire range', 'start\n\nmiddle\n\nend', [{ html: '<p>start</p>', start: 0, end: 0 }, { html: '<p>UNKNOWN</p>', start: 2, end: 2 }, { html: '<p>end</p>', start: 4, end: 4 }], r => select(t(r.children[0].firstChild), 0, t(r.children[2].firstChild), 3), null);
  await run('foreign embed cannot map into host', 'text', para('<span class="internal-embed">text</span>'), r => select(t(r.querySelector('span')), 0, t(r.querySelector('span')), 4), null);
  await run('citation renderer unsupported', '[@key]', para('<span class="citation">[ABC20]</span>'), r => select(t(r.querySelector('span')), 0, t(r.querySelector('span')), 3), null);
  await run('different renderer identities', 'start\nend', [{ html: '<p>start</p>', start: 0, end: 0 }, { html: '<p>end</p>', start: 1, end: 1, docId: 'other' }], r => select(t(r.children[0].firstChild), 0, t(r.children[1].firstChild), 3), null);
  await run('source path mismatch', 'text', [{ html: '<p>text</p>', path: 'other.md' }], r => select(t(r.querySelector('p')), 0, t(r.querySelector('p')), 4), null);
  await run('untracked cached renderer', 'text', para('text'), r => select(t(r.querySelector('p')), 0, t(r.querySelector('p')), 4), null, { untracked: true });
  await run('missing current section coordinates', 'text', para('text'), r => select(t(r.querySelector('p')), 0, t(r.querySelector('p')), 4), null, { nullInfo: true });
  await run('stale DOM versus fresh source snapshot', 'NEW text', para('OLD text'), r => select(t(r.querySelector('p')), 4, t(r.querySelector('p')), 8), null);
  await run('different literal TeX never guessed', '$x$', para('<span class="math math-inline">y</span>'), r => select(t(r.querySelector('mjx-mi')), 0, t(r.querySelector('mjx-mi')), 1), null);
  await run('loaded math without captured provenance', '$x$', para('<span class="math math-inline is-loaded">x</span>'), r => select(t(r.querySelector('mjx-mi')), 0, t(r.querySelector('mjx-mi')), 1), null);
  try {
    const r = await setup('same same', para('same same'));
    select(t(r.querySelector('p')), 5, t(r.querySelector('p')), 9); bridge.capture(document);
    const button = document.createElement('button'); host.append(button);
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    getSelection().removeAllRanges(); mode = 'source'; host.dataset.mode = 'source';
    await tick(); await tick(); await tick(); eq(calls.length, 2); eq(calls[0][1].ch, 5); button.remove();
    results.push({ name: 'toolbar collapse retains synchronously armed selection', pass: true });
  } catch (error) { results.push({ name: 'toolbar collapse retains synchronously armed selection', pass: false, error: String(error.message) }); }
  try {
    const r = await setup('same same', para('same same'));
    select(t(r.querySelector('p')), 5, t(r.querySelector('p')), 9);
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'e', metaKey: true }));
    mode = 'source'; host.dataset.mode = 'source'; await Promise.resolve();
    document.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'insertText', data: 'a' }));
    await tick(); await tick(); await tick(); eq(calls, []);
    results.push({ name: 'source input before reveal cancels actual DOM listeners', pass: true });
  } catch (error) { results.push({ name: 'source input before reveal cancels actual DOM listeners', pass: false, error: String(error.message) }); }
  plugin.cleanup(); eq(bridge.records.size, 0); eq(bridge.documents.size, 0);
  await fetch('/result', { method: 'POST', body: JSON.stringify({ cases: results.length, passed: results.filter(r => r.pass).length, results }) });
})().catch(async error => fetch('/result', { method: 'POST', body: JSON.stringify({ fatal: String(error.stack) }) }));
`;
const html = '<!doctype html><meta charset="utf-8"><div id="host" data-mode="preview"><div class="view-content"><div class="markdown-reading-view"><div class="markdown-preview-view"><div id="sections"></div></div></div></div></div><script>' + fixture + '</script>';
(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gobsidian-selection-browser-'));
  let chrome, timer;
  const server = http.createServer((req, res) => {
    if (req.url === '/bundle.js') { res.setHeader('content-type', 'text/javascript'); res.end(bundle); }
    else if (req.url === '/result' && req.method === 'POST') {
      let body = ''; req.on('data', b => body += b); req.on('end', () => {
        const result = JSON.parse(body); res.end('ok'); console.log(JSON.stringify(result, null, 2));
        process.exitCode = result.fatal || result.passed !== result.cases ? 1 : 0;
        clearTimeout(timer); chrome.kill(); server.close();
      });
    } else { res.setHeader('content-type', 'text/html'); res.end(html); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--disable-gpu', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + profile, 'http://127.0.0.1:' + server.address().port], { stdio: 'ignore' });
  chrome.on('error', error => { console.error(error.message); clearTimeout(timer); process.exitCode = 1; server.close(); });
  chrome.on('exit', () => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }));
  timer = setTimeout(() => { console.error('Browser fixture timed out'); process.exitCode = 1; chrome.kill(); server.close(); }, 30000);
})();
