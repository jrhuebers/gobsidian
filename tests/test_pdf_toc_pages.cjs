'use strict';
// Synthetic Node tests for local-heading-numbers/src/toc-pages.cjs (plus
// read-only outline.cjs integration probes). Fake DOM/PDF.js/remote bindings
// exercise pure control flow only: real Chromium printToPDF + PDF.js behavior
// is NOT proven here and needs the separate actual-Chrome/browser-agent pass
// (AGENTS.md: synthetic checks are not native GUI/export proof).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { destinationPages, fillTocPages, clearTocPages } = require('../local-heading-numbers/src/toc-pages.cjs');
const { installOutlineBridge } = require('../local-heading-numbers/src/outline.cjs');

const BYTES = spec => Buffer.from(JSON.stringify(spec), 'utf8');
const specOf = (count, dests, extra = {}) => ({ count, dests, ...extra });

// Fake PDF.js: the parsed result is encoded in the "printed" draft bytes, so a
// fake printToPDF output deterministically drives destination resolution.
function fakeLoader(log = {}) {
  log.docs ??= []; log.dests ??= []; log.refs ??= []; log.pdfDestroy ??= 0;
  const loadPdfJs = async () => ({ getDocument: opts => {
    log.docs.push(opts);
    const spec = JSON.parse(Buffer.from(opts.data).toString('utf8'));
    return {
      promise: Promise.resolve({
        numPages: spec.count,
        getDestination: async id => { log.dests.push(id); return Object.hasOwn(spec.dests, id) ? spec.dests[id] : null; },
        getPageIndex: async ref => { log.refs.push(ref); return 'refIndex' in spec ? spec.refIndex : undefined; },
        destroy: async () => { log.pdfDestroy++; },
      }),
      destroy: async () => { log.taskDestroy = (log.taskDestroy ?? 0) + 1; },
    };
  } });
  loadPdfJs.log = log;
  return loadPdfJs;
}

// Popup webContents stand-in: records every draft print option object and
// serves the byte snapshots in order (the last one repeats if exhausted).
function fakeContents(specs, url = 'about:blank') {
  const calls = [];
  let served = 0;
  const contents = {
    getURL: () => url,
    printToPDF: async opts => { calls.push(opts); return BYTES(specs[Math.min(served++, specs.length - 1)]); },
  };
  return { contents, calls, served: () => served };
}

// Minimal nav DOM matching exactly what toc-pages.cjs/outline.cjs touch.
function tocFixture({ hrefs = ['#local-pdf-heading-1', '#local-pdf-heading-2'], withCells = true } = {}) {
  const created = [], removedElements = [];
  const cells = hrefs.map(() => ({ textContent: '' }));
  const links = hrefs.map((href, i) => ({
    getAttribute: name => (name === 'href' ? href : null),
    querySelector: sel => (sel === '.local-pdf-toc-page' && withCells ? cells[i] : null),
  }));
  const nav = {
    dataset: {}, appended: [], warning: null, linkQueries: 0,
    querySelectorAll: sel => {
      if (sel === 'a.local-pdf-toc-link') { nav.linkQueries++; return [...links]; }
      return sel === '.local-pdf-toc-page' ? [...cells] : [];
    },
    // A removed warning is detached: a real querySelector would no longer find it.
    querySelector: sel => (sel === '.local-pdf-toc-warning' && nav.warning && !nav.warning.removed ? nav.warning : null),
    append(el) { this.appended.push(el); this.warning = el; },
  };
  const doc = {
    fonts: { ready: Promise.resolve() },
    head: { appended: [], append(el) { this.appended.push(el); } },
    querySelector: sel => (sel === 'nav.local-pdf-toc' ? nav : null),
    createElement: tag => {
      const el = { tag, className: '', textContent: '', dataset: {}, removed: false, remove() { el.removed = true; removedElements.push(el); } };
      created.push(el); return el;
    },
  };
  return { win: { document: doc }, doc, nav, links, cells, created, removedElements, head: doc.head };
}

const drain = () => new Promise(resolve => setImmediate(resolve));

// --- destinationPages ---

test('destinations resolve to 1-based physical pages with the physical count, refs through getPageIndex', async () => {
  const ref = { destArrayRef: true };
  const spec = specOf(4, { intro: [0], middle: [2], tail: [ref] }, { refIndex: 3 });
  const log = {};
  const result = await destinationPages(BYTES(spec), ['intro', 'middle', 'tail'], fakeLoader(log));
  assert.deepEqual(result.pages, [1, 3, 4]); // 0-based PDF indexes become 1-based physical pages
  assert.equal(result.count, 4);
  assert.equal(log.refs.length, 1);
  // dest[0] is handed to getPageIndex as-is (structurally equal here because the
  // fake transport round-trips through JSON bytes; never the integer path).
  assert.deepEqual(log.refs[0], ref);
  assert.equal(log.docs.length, 1);
  assert.equal(log.docs[0].isEvalSupported, false); // no script evaluation while parsing drafts
  assert.ok(log.docs[0].data instanceof Uint8Array);
  assert.equal(Buffer.from(log.docs[0].data).toString(), JSON.stringify(spec)); // data is copied into a Uint8Array
});

test('success destroys the parsed document exactly once and never the settled task', async () => {
  const log = {};
  await destinationPages(BYTES(specOf(2, { a: [1] })), ['a'], fakeLoader(log));
  assert.equal(log.pdfDestroy, 1);
  assert.equal(log.taskDestroy ?? 0, 0);
});

test('a rejected PDF.js task is destroyed via the task handle', async () => {
  let taskDestroys = 0, pdfDestroys = 0;
  const task = { promise: Promise.reject(new Error('corrupt draft')), destroy: async () => { taskDestroys++; } };
  const loader = async () => ({ getDocument: () => task });
  await assert.rejects(destinationPages(BYTES(specOf(1, {})), [], loader), /corrupt draft/);
  assert.equal(taskDestroys, 1);
  assert.equal(pdfDestroys, 0);
});

test('document-level failures still destroy the parsed document on every failure path', async () => {
  for (const [spec, id, pattern] of [
    [specOf(9, {}), 'ghost', /Missing PDF destination: ghost/],
    [specOf(9, { ghost: [] }), 'ghost', /Missing PDF destination: ghost/],
    [specOf(9, { a: [-1] }), 'a', /Invalid PDF destination page/],
    [specOf(9, { a: [9] }), 'a', /Invalid PDF destination page/],
    [specOf(9, { a: [1.5] }), 'a', /Invalid PDF destination page/], // non-integer index -> getPageIndex -> undefined
    [specOf(9, { a: [null] }, { refIndex: -1 }), 'a', /Invalid PDF destination page/],
    [specOf(9, { a: [null] }, { refIndex: 9 }), 'a', /Invalid PDF destination page/],
  ]) {
    const log = {};
    await assert.rejects(destinationPages(BYTES(spec), [id], fakeLoader(log)), pattern);
    assert.equal(log.pdfDestroy, 1, 'parsed document destroyed despite failure');
  }
});

test('page counts accept only integers 1..9999 and a missing PDF.js engine fails closed', async () => {
  const log = {};
  assert.deepEqual(await destinationPages(BYTES(specOf(1, { a: [0] })), ['a'], fakeLoader(log)), { pages: [1], count: 1 });
  assert.deepEqual(await destinationPages(BYTES(specOf(9999, { a: [9998] })), ['a'], fakeLoader(log)), { pages: [9999], count: 9999 });
  for (const count of [0, 10000]) {
    await assert.rejects(destinationPages(BYTES(specOf(count, { a: [0] })), ['a'], fakeLoader({})), /Unsupported PDF page count/);
  }
  const rawLoader = async () => ({ getDocument: () => ({ promise: Promise.resolve({ numPages: NaN, getDestination: async () => null, destroy: async () => {} }) }) });
  await assert.rejects(destinationPages(BYTES(specOf(1, {})), [], rawLoader), /Unsupported PDF page count/);
  await assert.rejects(destinationPages(BYTES(specOf(1, {})), [], async () => ({})), /PDF\.js is unavailable/);
});

// --- fillTocPages ---

test('fillTocPages is a silent no-op without a Contents nav or without links, never touching the remote binding', async () => {
  const empty = { document: { fonts: { ready: Promise.resolve() }, querySelector: () => null, createElement: () => { throw new Error('must not create elements'); } } };
  assert.equal(await fillTocPages(empty, {}, { loadPdfJs: fakeLoader() }), undefined);
  const f = tocFixture({ hrefs: [] });
  let remoteTouches = 0;
  f.win.electron = { remote: { getCurrentWebContents: () => { remoteTouches++; return {}; } } };
  assert.equal(await fillTocPages(f.win, {}, { loadPdfJs: fakeLoader() }), undefined);
  assert.equal(remoteTouches, 0);
});

test('a missing public PDF.js loader throws before touching the remote binding or printing a draft', async () => {
  const f = tocFixture();
  let remoteTouches = 0, prints = 0;
  f.win.electron = { remote: { getCurrentWebContents: () => { remoteTouches++; return { getURL: () => 'about:blank', printToPDF: async () => { prints++; return BYTES(specOf(1, {})); } }; } } };
  await assert.rejects(fillTocPages(f.win, {}, {}), /public PDF\.js loader is unavailable/);
  await assert.rejects(fillTocPages(f.win, {}), /public PDF\.js loader is unavailable/); // default third argument
  assert.equal(remoteTouches, 0);
  assert.equal(prints, 0);
});

test('only a native about:blank popup webContents with printToPDF may print drafts', async () => {
  const printStub = async () => BYTES(specOf(1, {}));
  const cases = [
    undefined, // no electron binding at all
    {}, // no remote namespace
    { remote: {} }, // no getCurrentWebContents
    { remote: { getCurrentWebContents: () => ({ printToPDF: printStub }) } }, // no getURL
    { remote: { getCurrentWebContents: () => ({ getURL: () => 'app://obsidian.md/index.html', printToPDF: printStub }) } }, // main vault window URL must never print
    { remote: { getCurrentWebContents: () => ({ getURL: () => 'about:blank' }) } }, // no printToPDF
  ];
  for (const electron of cases) {
    const f = tocFixture();
    f.win.electron = electron;
    await assert.rejects(fillTocPages(f.win, {}, { loadPdfJs: fakeLoader() }), /export popup PDF API is unavailable/, 'must fail closed');
  }
});

test('two identical preflight passes verify fixed cells; drafts copy options and strip filepath/open', async () => {
  const f = tocFixture({ hrefs: ['#local-pdf-heading-1', '#local-pdf-heading-2'] });
  const spec = specOf(9, { 'local-pdf-heading-1': [0], 'local-pdf-heading-2': [2] });
  const { contents, calls } = fakeContents([spec, spec]);
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  const log = {};
  const options = Object.freeze({ filepath: '/synthetic/paper.pdf', open: true, pageSize: 'A4', scale: 2, margins: Object.freeze({ top: 20, bottom: 20 }) });
  await fillTocPages(f.win, options, { loadPdfJs: fakeLoader(log) });
  assert.equal(calls.length, 2);
  for (const draft of calls) {
    assert.notEqual(draft, options);
    assert.deepEqual(Object.keys(draft).sort(), ['margins', 'pageSize', 'scale']);
    assert.equal(draft.filepath, undefined); // no draft file is ever written
    assert.equal(draft.open, undefined); // and no viewer is launched
    assert.equal(draft.pageSize, 'A4');
    assert.equal(draft.scale, 2);
    assert.equal(draft.margins, options.margins);
  }
  assert.equal(options.filepath, '/synthetic/paper.pdf'); // the user's native options object is untouched
  assert.equal(options.open, true);
  assert.equal(f.nav.linkQueries, 1); // cells are resolved once, then rewritten in place
  assert.deepEqual(f.cells.map(c => c.textContent), ['1', '3']); // 1-based physical pages
  assert.equal(f.nav.dataset.pageNumbers, 'verified');
  assert.equal(log.pdfDestroy, 2); // every draft parse is destroyed
  assert.deepEqual(f.nav.appended, []); // no warning on success
});

test('fragment hrefs are decoded before destination lookup and every link needs its page cell', async () => {
  const f = tocFixture({ hrefs: ['#local%20pdf%20one'] });
  const { contents } = fakeContents([specOf(5, { 'local pdf one': [3] })]);
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  const log = {};
  await fillTocPages(f.win, {}, { loadPdfJs: fakeLoader(log) });
  // Both bounded passes decode the fragment identically before lookup.
  assert.deepEqual(log.dests, ['local pdf one', 'local pdf one']);
  assert.deepEqual(f.cells.map(c => c.textContent), ['4']);
  const broken = tocFixture({ hrefs: ['#a'], withCells: false });
  broken.win.electron = { remote: { getCurrentWebContents: () => ({ getURL: () => 'about:blank', printToPDF: async () => BYTES(specOf(1, {})) }) } };
  await assert.rejects(fillTocPages(broken.win, {}, { loadPdfJs: fakeLoader() }), /Missing Contents page column/);
});

test('non-fragment hrefs stop verification before any draft print', async () => {
  const f = tocFixture({ hrefs: ['#ok', 'https://example.invalid/x'] });
  const { contents, calls } = fakeContents([specOf(5, { ok: [0] })]);
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  await assert.rejects(fillTocPages(f.win, {}, { loadPdfJs: fakeLoader() }), /Invalid Contents destination/);
  assert.equal(calls.length, 0);
});

test('pagination stabilises within the three-pass bound when the final two passes agree', async () => {
  const f = tocFixture({ hrefs: ['#h'] });
  const { contents, calls } = fakeContents([specOf(9, { h: [0] }), specOf(9, { h: [1] }), specOf(9, { h: [1] })]);
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  await fillTocPages(f.win, {}, { loadPdfJs: fakeLoader() });
  assert.equal(calls.length, 3);
  assert.deepEqual(f.cells.map(c => c.textContent), ['2']);
  assert.equal(f.nav.dataset.pageNumbers, 'verified');
});

test('a changed page count blocks stability even when destination pages look identical', async () => {
  const f = tocFixture({ hrefs: ['#h'] });
  const { contents, calls } = fakeContents([specOf(9, { h: [0] }), specOf(10, { h: [0] }), specOf(10, { h: [0] })]);
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  await fillTocPages(f.win, {}, { loadPdfJs: fakeLoader() });
  assert.equal(calls.length, 3);
  assert.equal(f.nav.dataset.pageNumbers, 'verified');
  assert.deepEqual(f.cells.map(c => c.textContent), ['1']);
});

test('non-convergence throws after exactly three passes instead of shipping guessed numbers', async () => {
  const f = tocFixture({ hrefs: ['#h'] });
  const { contents, calls } = fakeContents([specOf(9, { h: [0] }), specOf(9, { h: [1] }), specOf(9, { h: [2] })]);
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  await assert.rejects(fillTocPages(f.win, {}, { loadPdfJs: fakeLoader() }), /did not stabilise/);
  assert.equal(calls.length, 3);
  assert.notEqual(f.nav.dataset.pageNumbers, 'verified');
});

test('an inactive export is cancelled before any draft print', async () => {
  const f = tocFixture({ hrefs: ['#h'] });
  const { contents, calls } = fakeContents([specOf(1, { h: [0] })]);
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  await fillTocPages(f.win, {}, { loadPdfJs: fakeLoader(), isActive: () => false });
  assert.equal(calls.length, 0);
  assert.equal(f.cells[0].textContent, '');
  assert.equal(f.nav.dataset.pageNumbers, undefined);
});

test('cancelling after a draft prints no further passes and leaves no written numbers', async () => {
  const f = tocFixture({ hrefs: ['#h'] });
  let active = true, prints = 0;
  const contents = {
    getURL: () => 'about:blank',
    printToPDF: async () => { prints++; const bytes = BYTES(specOf(9, { h: [0] })); active = false; return bytes; },
  };
  f.win.electron = { remote: { getCurrentWebContents: () => contents } };
  await fillTocPages(f.win, {}, { loadPdfJs: fakeLoader(), isActive: () => active });
  assert.equal(prints, 1); // the post-print activity check precedes any cell write or second pass
  assert.equal(f.cells[0].textContent, '');
  assert.notEqual(f.nav.dataset.pageNumbers, 'verified');
});

// --- clearTocPages ---

test('clearTocPages wipes cells, marks the column unavailable and installs one static warning without the reason', () => {
  const f = tocFixture();
  f.cells[0].textContent = '7'; f.cells[1].textContent = '12'; f.nav.dataset.pageNumbers = 'verified';
  clearTocPages(f.win, new Error('boom at /Users/someone/secret/vault/note.md'));
  assert.deepEqual(f.cells.map(c => c.textContent), ['', '']);
  assert.equal(f.nav.dataset.pageNumbers, 'unavailable');
  assert.equal(f.created.length, 1);
  assert.equal(f.created[0].className, 'local-pdf-toc-warning');
  assert.equal(f.nav.appended.length, 1);
  assert.equal(f.created[0].textContent, 'Contents page numbers unavailable. Use the linked entries or PDF bookmarks.');
  clearTocPages(f.win, new Error('a different runtime error'));
  assert.equal(f.created.length, 1); // reused, never duplicated
  assert.equal(f.nav.appended.length, 1);
  assert.equal(f.created[0].textContent, 'Contents page numbers unavailable. Use the linked entries or PDF bookmarks.');
});

test('clearTocPages without a Contents nav is a silent no-op', () => {
  const win = { document: { querySelector: () => null, createElement: () => { throw new Error('must not create elements'); } } };
  assert.equal(clearTocPages(win, new Error('x')), undefined);
});

// --- outline.cjs integration (read-only): async verification, cancel, failure, privacy ---

function bridgeFixture(specs, hrefs) {
  const f = tocFixture({ hrefs: hrefs ?? ['#h1', '#h2'] });
  const sends = [], warnings = [];
  const ipc = { send(...args) { sends.push(args); return 'sent'; }, once(...a) { return this; } };
  const { contents, calls } = fakeContents(specs);
  f.win.location = { href: 'about:blank' };
  f.win.process = { versions: { electron: '43.8.3' } };
  f.win.electron = { ipcRenderer: ipc, remote: { getCurrentWebContents: () => contents } };
  const original = f.win.electron;
  const loadPdfJs = fakeLoader();
  const bridge = installOutlineBridge(f.win, { appVersion: '1.14.5', mainWindow: {}, loadPdfJs, warn: m => warnings.push(m) });
  return { ...f, ipc, sends, warnings, contents, printCalls: calls, original, bridge };
}

test('bridge integration: verified contents forward the native print with the user destination intact', async () => {
  const spec = specOf(9, { h1: [0], h2: [2] });
  const fx = bridgeFixture([spec, spec], ['#h1', '#h2']);
  assert.equal(fx.bridge.installed, true);
  fx.win.electron.ipcRenderer.send('print-to-pdf', { filepath: 'synthetic.pdf', pageSize: 'A4' });
  await drain();
  assert.equal(fx.sends.length, 1);
  assert.equal(fx.sends[0][0], 'print-to-pdf');
  assert.equal(fx.sends[0][1].filepath, 'synthetic.pdf'); // the real export keeps the user's destination
  assert.equal(fx.sends[0][1].generateDocumentOutline, true); // bridge flags preserved on the forwarded copy
  assert.deepEqual(fx.printCalls[0].filepath, undefined); // draft passes never wrote files
  assert.deepEqual(fx.cells.map(c => c.textContent), ['1', '3']);
  assert.equal(fx.nav.dataset.pageNumbers, 'verified');
  assert.deepEqual(fx.warnings, []);
  assert.equal(fx.printCalls.length, 2);
  fx.win.electron.ipcRenderer.send('print-to-pdf', { filepath: 'synthetic.pdf' }); // pending must reset after completion
  await drain();
  assert.equal(fx.sends.length, 2);
  assert.equal(fx.printCalls.length, 4);
  fx.bridge.cleanup();
  assert.equal(fx.win.electron, fx.original);
});

test('bridge integration: verification failure clears numbers, warns statically and still exports', async () => {
  const fx = bridgeFixture([specOf(9, {})], ['#h1']); // no destinations -> fill fails
  fx.win.electron.ipcRenderer.send('print-to-pdf', { filepath: 'synthetic.pdf' });
  await drain();
  assert.equal(fx.sends.length, 1); // export continues without guessed page numbers
  assert.equal(fx.sends[0][1].filepath, 'synthetic.pdf');
  assert.equal(fx.nav.dataset.pageNumbers, 'unavailable');
  assert.deepEqual(fx.cells.map(c => c.textContent), ['']);
  assert.match(fx.warnings.join(' '), /Contents page numbers could not be verified/);
  assert.equal(fx.nav.appended[0].textContent, 'Contents page numbers unavailable. Use the linked entries or PDF bookmarks.');
  fx.bridge.cleanup();
});

test('bridge integration: cleanup during verification cancels the draft and never forwards the native print', async () => {
  const f = tocFixture({ hrefs: ['#h1'] });
  const sends = [];
  const ipc = { send(...args) { sends.push(args); return 'sent'; }, once() { return this; } };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const contents = { getURL: () => 'about:blank', printToPDF: async () => { const bytes = BYTES(specOf(9, { h1: [0] })); await gate; return bytes; } };
  f.win.location = { href: 'about:blank' };
  f.win.process = { versions: { electron: '43.8.3' } };
  f.win.electron = { ipcRenderer: ipc, remote: { getCurrentWebContents: () => contents } };
  const original = f.win.electron;
  const bridge = installOutlineBridge(f.win, { appVersion: '1.14.5', mainWindow: {}, loadPdfJs: fakeLoader(), warn: () => {} });
  assert.equal(bridge.installed, true);
  f.win.electron.ipcRenderer.send('print-to-pdf', { filepath: 'synthetic.pdf' });
  await drain(); // verification is now parked inside the draft print
  bridge.cleanup(); // popup closed / re-render cancelled the export
  release();
  await drain(); await drain();
  assert.equal(sends.length, 0); // a cancelled verification must not print
  assert.notEqual(f.nav.dataset.pageNumbers, 'verified');
  assert.equal(f.win.electron, original);
});

// Regression: the pending-export guard sits at the START of the print branch,
// before the style swap and with no passthrough skip for non-TOC payloads.
test('bridge integration: a racing print while verification is pending throws before any style swap or extra send', async () => {
  const f = tocFixture({ hrefs: ['#h1'] });
  const sends = [];
  const ipc = { send(...args) { sends.push(args); return 'sent'; }, once() { return this; } };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const contents = { getURL: () => 'about:blank', printToPDF: async () => { const bytes = BYTES(specOf(9, { h1: [0] })); await gate; return bytes; } };
  f.win.location = { href: 'about:blank' };
  f.win.process = { versions: { electron: '43.8.3' } };
  f.win.electron = { ipcRenderer: ipc, remote: { getCurrentWebContents: () => contents } };
  const original = f.win.electron;
  const bridge = installOutlineBridge(f.win, { appVersion: '1.14.5', mainWindow: {}, loadPdfJs: fakeLoader(), warn: () => {} });
  assert.equal(bridge.installed, true);
  f.win.electron.ipcRenderer.send('print-to-pdf', { filepath: 'synthetic.pdf', localPdfMarginsMm: { top: 20, right: 18, bottom: 24, left: 22 } });
  await drain(); // first export is parked inside its gated draft print, pending = true
  assert.equal(f.head.appended.length, 1); // the running export owns one @page style
  const racer = { filepath: 'synthetic.pdf', localPdfMarginsMm: { top: 40, right: 40, bottom: 40, left: 40 } };
  assert.throws(() => f.win.electron.ipcRenderer.send('print-to-pdf', racer), /already being prepared/);
  const plainRacer = { filepath: 'synthetic.pdf' };
  assert.throws(() => f.win.electron.ipcRenderer.send('print-to-pdf', plainRacer), /already being prepared/); // no non-TOC skip
  assert.equal(f.created.length, 1); // no second style element was ever created
  assert.equal(f.head.appended.length, 1); // and nothing new was appended
  assert.equal(f.created[0].removed, false); // the running export's owned style was not removed mid-flight
  assert.equal(racer.localPdfMarginsMm.top, 40); // racers are rejected before any copy/mutation
  assert.equal(racer.generateTaggedPDF, undefined);
  assert.equal(plainRacer.generateTaggedPDF, undefined);
  release();
  await drain(); await drain();
  assert.equal(sends.length, 1); // exactly the first export reaches the native transport
  assert.equal(f.created[0].textContent, '@media print { @page { margin: 20mm 18mm 24mm 22mm; } }'); // first margins, never the racer's
  assert.equal(f.nav.dataset.pageNumbers, 'verified');
  bridge.cleanup();
  assert.equal(f.created[0].removed, true); // cleanup still owns and removes the style
  assert.equal(f.win.electron, original);
});

// Regression: every new verification clears a previous fallback's stale state
// (owned warning detached, pageNumbers marker absent, cells emptied) BEFORE its
// drafts, so a reused popup cannot verify hidden columns and reveal them after.
test('bridge integration: retry after a failed export clears stale cells, marker and owned warning before its drafts', async () => {
  const f = tocFixture({ hrefs: ['#h1', '#h2'] });
  // Seed the popup exactly as a previous failed export left it.
  f.cells[0].textContent = '7'; f.cells[1].textContent = '12';
  f.nav.dataset.pageNumbers = 'unavailable';
  const stale = { textContent: 'stale warning', removed: false, remove() { this.removed = true; } };
  f.nav.warning = stale; // returned by toc.querySelector('.local-pdf-toc-warning')
  const sends = [], warnings = [], atPrint = [];
  const ipc = { send(...args) { sends.push(args); return 'sent'; }, once() { return this; } };
  const specs = [specOf(9, {}), specOf(9, { h1: [0], h2: [2] })]; // first print fails, then two stable passes
  let served = 0;
  const contents = {
    getURL: () => 'about:blank',
    printToPDF: async () => {
      atPrint.push({
        marker: f.nav.dataset.pageNumbers,
        cells: f.cells.map(c => c.textContent),
        warningDetached: !f.nav.warning || f.nav.warning.removed === true,
        warning: f.nav.warning,
      });
      return BYTES(specs[Math.min(served++, specs.length - 1)]);
    },
  };
  f.win.location = { href: 'about:blank' };
  f.win.process = { versions: { electron: '43.8.3' } };
  f.win.electron = { ipcRenderer: ipc, remote: { getCurrentWebContents: () => contents } };
  const original = f.win.electron;
  const bridge = installOutlineBridge(f.win, { appVersion: '1.14.5', mainWindow: {}, loadPdfJs: fakeLoader(), warn: m => warnings.push(m) });
  assert.equal(bridge.installed, true);

  f.win.electron.ipcRenderer.send('print-to-pdf', { filepath: 'synthetic.pdf' }); // export #1 fails verification
  await drain();
  assert.equal(sends.length, 1); // the failed export still prints, without numbers
  assert.equal(f.nav.dataset.pageNumbers, 'unavailable'); // fallback state restored after the failure
  assert.equal(stale.removed, true); // the pre-draft reset detached the previous export's warning
  assert.equal(f.created.length, 1); // clearTocPages installed a fresh owned warning
  assert.deepEqual(f.cells.map(c => c.textContent), ['', '']);
  assert.equal(atPrint[0].marker, undefined); // no pageNumbers marker while drafting
  assert.deepEqual(atPrint[0].cells, ['', '']); // stale '7'/'12' cleared before the first draft
  assert.equal(atPrint[0].warningDetached, true);
  assert.equal(atPrint[0].warning, stale);

  f.win.electron.ipcRenderer.send('print-to-pdf', { filepath: 'synthetic.pdf' }); // export #2 is the valid retry
  await drain();
  assert.equal(sends.length, 2);
  assert.equal(f.nav.dataset.pageNumbers, 'verified');
  assert.deepEqual(f.cells.map(c => c.textContent), ['1', '3']);
  assert.equal(f.created[0].removed, true); // the failure warning was detached before the retry drafted
  assert.deepEqual(f.nav.appended, [f.created[0]]); // a successful retry never re-adds a warning
  assert.equal(atPrint[1].marker, undefined);
  assert.deepEqual(atPrint[1].cells, ['', '']); // retry drafts start from cleared cells, not the fallback
  assert.equal(atPrint[1].warningDetached, true);
  assert.equal(atPrint[1].warning, f.created[0]);
  assert.equal(atPrint[2].marker, undefined); // marker stays absent until stability is proven
  assert.equal(warnings.length, 1); // only the failed export warned
  bridge.cleanup();
  assert.equal(f.win.electron, original);
});
