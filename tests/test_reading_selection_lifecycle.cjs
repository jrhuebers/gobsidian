'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../local-reading-selection/src/bridge.cjs'), 'utf8');
function fixture() {
  const frames = new Map(), timers = new Map(), observers = [], listeners = new Map(); let serial = 0, now = Date.now();
  class MarkdownView {}
  class Observer { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} disconnect() { this.stopped = true; } }
  const win = { MutationObserver: Observer, requestAnimationFrame(fn) { const id = ++serial; frames.set(id, fn); return id; }, cancelAnimationFrame(id) { frames.delete(id); }, setTimeout(fn) { const id = ++serial; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id); } };
  const doc = { defaultView: win, getSelection: () => null, hasFocus: () => true,
    addEventListener(n, f) { listeners.set(n, f); }, removeEventListener(n) { listeners.delete(n); } };
  const calls = [], file = { path: 'synthetic.md' }, view = new MarkdownView();
  let value = 'same same $x$', mode = 'preview';
  Object.assign(view, { contentEl: { ownerDocument: doc }, containerEl: {}, file, getMode: () => mode,
    editor: { getValue: () => value, setSelection: (a, h) => calls.push(['select', a, h]), scrollIntoView: (r, c) => calls.push(['scroll', r, c]), focus() { throw Error('Must never focus'); }, setValue() { throw Error('Must never write'); }, transaction() { throw Error('Must never edit'); } } });
  const app = { workspace: { getActiveViewOfType: () => view, getLeavesOfType: () => [{ view }] }, vault: { getAbstractFileByPath: () => file } };
  const box = { module: { exports: {} }, Date: { now: () => now }, require(name) { if (name === 'obsidian') return { MarkdownView, MarkdownRenderChild: class {} }; return require(path.resolve(__dirname, '../local-reading-selection/src', name)); } };
  vm.runInNewContext(source, box);
  const bridge = new box.module.exports.SelectionBridge(app); bridge.refresh();
  const record = bridge.records.get(view);
  const arm = () => record.pending = { text: 'same same $x$', file, from: 5, to: 9, anchor: { line: 0, ch: 5 }, head: { line: 0, ch: 9 }, armedUntil: Date.now() + 2000 };
  const tick = () => { const batch = [...frames.values()]; frames.clear(); for (const fn of batch) fn(); };
  const switchMode = () => { mode = 'source'; bridge.check(record); };
  return { bridge, app, view, file, doc, win, record, frames, timers, calls, observers, listeners, arm, tick, switchMode, advance: ms => now += ms, mode: x => mode = x, text: x => value = x };
}
test('one native selection and reveal after two matching frames; no content/focus API', () => {
  const f = fixture(); f.arm(); f.switchMode(); f.tick(); assert.equal(f.calls.length, 0); f.tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls)), [['select', { line: 0, ch: 5 }, { line: 0, ch: 9 }], ['scroll', { from: { line: 0, ch: 5 }, to: { line: 0, ch: 9 } }, true]]);
  f.bridge.check(f.record); f.tick(); assert.equal(f.calls.length, 2); assert.equal(f.record.pending, null);
});
test('backward anchor/head preserved, reveal uses ordered interval', () => {
  const f = fixture(); const p = f.arm(); [p.anchor, p.head] = [p.head, p.anchor]; f.switchMode(); f.tick(); f.tick();
  assert.equal(f.calls[0][1].ch, 9); assert.equal(f.calls[0][2].ch, 5); assert.equal(f.calls[1][1].from.ch, 5);
});
test('native delayed editor population can become ready within a bounded window', () => {
  const f = fixture(); f.arm(); f.text(''); f.switchMode(); f.tick(); f.tick();
  f.bridge.editorChanged(f.view.editor, f.view); assert.ok(f.record.pending);
  f.text('same same $x$'); f.tick(); f.tick(); assert.equal(f.calls.length, 2);
});
test('native population before mode observer uses live mode, not cached mode', () => {
  const f = fixture(); f.arm(); f.mode('source'); f.text('');
  f.bridge.editorChanged(f.view.editor, f.view); assert.ok(f.record.pending); assert.equal(f.record.mode, 'preview');
  f.bridge.check(f.record); f.text('same same $x$'); f.tick(); f.tick(); assert.equal(f.calls.length, 2);
});
test('delayed second matching frame cannot apply beyond the readiness deadline', () => {
  const f = fixture(); f.arm(); f.switchMode(); f.tick(); f.advance(5000); f.tick();
  assert.equal(f.calls.length, 0); assert.equal(f.record.pending, null); assert.equal(f.frames.size, 0);
});
test('unready or changed snapshot never selects and bounded retries stop', () => {
  const f = fixture(); f.arm(); f.text('different'); f.switchMode(); for (let i = 0; i < 65; i++) f.tick();
  assert.equal(f.calls.length, 0); assert.equal(f.frames.size, 0); assert.equal(f.record.pending, null);
});
test('document changed after first ready frame cancels rather than resetting readiness', () => {
  const f = fixture(); f.arm(); f.switchMode(); f.tick(); f.text('changed'); f.tick();
  assert.equal(f.calls.length, 0); assert.equal(f.record.pending, null);
});
test('line endings can differ without changing logical editor coordinates', () => {
  const f = fixture(); const p = f.arm(); p.text = 'same\nsame';
  p.anchor = { line: 1, ch: 0 }; p.head = { line: 1, ch: 4 };
  f.text('same\r\nsame'); f.switchMode(); f.tick(); f.tick(); assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[0], ['select', p.anchor, p.head]);
  assert.equal(f.calls[1][1].from.line, 1); assert.equal(f.calls[1][1].to.ch, 4);
});
for (const kind of ['file', 'active', 'identity', 'focus', 'mode', 'modify', 'rename', 'delete', 'pointerdown', 'keydown', 'beforeinput', 'unload', 'close']) test(kind + ' before application cancels handoff', () => {
  const f = fixture(); f.arm(); f.switchMode(); f.tick();
  if (kind === 'file') f.view.file = { path: 'other.md' };
  if (kind === 'active') f.app.workspace.getActiveViewOfType = () => null;
  if (kind === 'identity') f.app.vault.getAbstractFileByPath = () => ({ path: 'synthetic.md' });
  if (kind === 'focus') f.doc.hasFocus = () => false;
  if (kind === 'mode') f.mode('preview');
  if (['modify', 'rename', 'delete'].includes(kind)) f.bridge.invalidate(f.file);
  if (['pointerdown', 'keydown', 'beforeinput'].includes(kind)) f.bridge.gesture(f.doc, { type: kind });
  if (kind === 'unload') f.bridge.destroy();
  if (kind === 'close') { f.app.workspace.getLeavesOfType = () => []; f.bridge.refresh(); }
  f.tick(); assert.equal(f.calls.length, 0); assert.equal(f.frames.size, 0); assert.equal(f.record.pending, null);
});
test('source change notification cancels a ready editor; unrelated file does not', () => {
  const f = fixture(); f.arm(); f.switchMode(); f.tick(); f.text('edited');
  f.bridge.editorChanged(f.view.editor, { file: {} }); assert.ok(f.record.pending);
  f.bridge.editorChanged(f.view.editor, f.view); f.tick(); assert.equal(f.calls.length, 0);
});
test('moving an ancestor folder cancels its pending note selection', () => {
  const f = fixture(); f.file.path = 'Moved/note.md'; f.arm(); f.switchMode();
  f.bridge.invalidate({ path: 'Moved' }); f.tick(); assert.equal(f.calls.length, 0); assert.equal(f.record.pending, null);
});
test('native/public selection API error is contained and not retried/logged', () => {
  const f = fixture(); f.arm(); f.view.editor.setSelection = () => { throw Error('synthetic private payload'); };
  f.switchMode(); f.tick(); assert.doesNotThrow(() => f.tick()); assert.equal(f.record.pending, null); assert.equal(f.frames.size, 0);
});
test('expired collapsed browser selection does not override native mode switch', () => {
  const f = fixture(); f.arm().armedUntil = 0; f.switchMode(); f.tick(); assert.equal(f.calls.length, 0); assert.equal(f.record.pending, null);
});
test('cleanup removes document listeners/observers/frames and ignores late callbacks', () => {
  const f = fixture(); f.arm(); f.switchMode(); f.listeners.get('selectionchange')();
  assert.ok(f.frames.size); f.bridge.destroy(); f.tick(); f.bridge.refresh(); f.observers[0].fn();
  assert.equal(f.listeners.size, 0); assert.equal(f.frames.size, 0); assert.equal(f.bridge.records.size, 0);
  assert.equal(f.bridge.documents.size, 0); assert.equal(f.observers[0].stopped, true); assert.equal(f.calls.length, 0);
});
test('new source-mode view does not inherit another preview selection', () => {
  const f = fixture(); f.mode('source'); f.record.mode = 'source'; f.bridge.check(f.record); f.tick(); assert.equal(f.calls.length, 0);
});
