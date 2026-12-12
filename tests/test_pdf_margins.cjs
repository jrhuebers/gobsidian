'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_MARGINS, validateMargins, suggestedPdfBasename, installMarginDialogBridge } = require('../local-heading-numbers/src/margins.cjs');

// Deliberately small DOM model: browser behavior is verified separately by the parent fixture.
class Element {
  constructor(doc, tag = 'div') {
    this.ownerDocument = doc; this.tagName = tag; this.children = []; this.parentNode = null; this.listeners = []; this.attributes = {}; this.value = ''; this.textContent = ''; this.isConnected = false;
    const classes = new Set(); this.classList = { add: (...names) => names.forEach(n => classes.add(n)), contains: n => classes.has(n) };
    const styles = new Map(); this.style = { setProperty: (k, v, p = '') => styles.set(k, [v, p]), getPropertyValue: k => styles.get(k)?.[0] || '', getPropertyPriority: k => styles.get(k)?.[1] || '', removeProperty: k => styles.delete(k) };
  }
  appendChild(el) { el.remove(); this.children.push(el); el.parentNode = this; return el; }
  after(el) { el.remove(); const siblings = this.parentNode.children; siblings.splice(siblings.indexOf(this) + 1, 0, el); el.parentNode = this.parentNode; }
  remove() { if (this.parentNode) { const siblings = this.parentNode.children; siblings.splice(siblings.indexOf(this), 1); this.parentNode = null; } }
  contains(el) { return el === this || this.children.some(child => child.contains(el)); }
  closest(selector) { return selector === '.setting-item' && this.classList.contains('setting-item') ? this : this.parentNode?.closest(selector); }
  setAttribute(k, v) { this.attributes[k] = v; }
  addEventListener(type, fn, capture = false) { this.listeners.push({ type, fn, capture }); }
  removeEventListener(type, fn, capture) { this.listeners = this.listeners.filter(l => l.type !== type || l.fn !== fn || l.capture !== capture); }
  click() {
    const event = { prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
    for (const listener of [...this.listeners].sort((a, b) => Number(b.capture) - Number(a.capture))) { if (listener.type === 'click' && !event.stopped) listener.fn(event); }
    return event;
  }
}
function fixture(overrides = {}) {
  const doc = { createElement: tag => new Element(doc, tag) }, app = {}, saved = [], warnings = [], calls = [];
  class Modal {
    open(...args) { this.openArgs = args; this.isOpen = true; this.containerEl.isConnected = true; if (this.openError) throw this.openError; return 'opened'; }
  }
  class Setting {
    constructor(parent) { this.settingEl = doc.createElement('div'); this.settingEl.classList.add('setting-item'); this.controlEl = doc.createElement('div'); this.settingEl.appendChild(this.controlEl); parent.appendChild(this.settingEl); }
    setName(name) { this.name = name; return this; }
    addText(fn) {
      const component = { setValue(v) { this.value = v; return this; }, onChange(fn) { this.change = fn; return this; } };
      this.settingEl.text = component; fn(component); return this;
    }
    addToggle(fn) {
      const component = { setValue(v) { this.value = v; return this; }, onChange(fn) { this.change = fn; return this; } };
      this.settingEl.toggle = component; fn(component); return this;
    }
  }
  const dropdown = values => { const selectEl = doc.createElement('select'); selectEl.options = values.map(value => ({ value })); return { selectEl, getValue() { return this.value; }, value: values[0] }; };
  class PDF extends Modal {
    constructor() {
      super(); this.app = app; this.file = { path: 'synthetic.md' }; this.isOpen = false;
      this.containerEl = doc.createElement('div'); this.containerEl.classList.add('mod-confirmation');
      this.modalEl = doc.createElement('div'); this.modalEl.classList.add('mod-narrow'); this.containerEl.appendChild(this.modalEl);
      this.contentEl = doc.createElement('div'); this.modalEl.appendChild(this.contentEl);
      this.buttonContainerEl = doc.createElement('div'); this.modalEl.appendChild(this.buttonContainerEl);
      this.ctaEl = doc.createElement('button'); this.buttonContainerEl.appendChild(this.ctaEl);
      this.marginsType = dropdown(['0', '2', '1']); this.pageSize = dropdown(['A3', 'A4', 'A5', 'Legal', 'Letter', 'Tabloid']); this.pageSize.value = 'A4';
      this.row = doc.createElement('div'); this.row.classList.add('setting-item'); this.row.appendChild(this.marginsType.selectEl); this.contentEl.appendChild(this.row);
      this.includeName = { getValue: () => true }; this.landscape = { value: false, getValue() { return this.value; } }; this.scaleFactor = { getValue: () => 100 };
      this.ctaEl.addEventListener('click', () => { this.nativeClicks = (this.nativeClicks || 0) + 1; });
    }
    printToPdf(...args) { calls.push({ receiver: this, args }); if (this.printError) throw this.printError; return this.printResult || 'printed'; }
    print() {}
    testPrint() {}
    onClose(...args) { this.closeArgs = args; this.closeHook?.(); if (this.closeError) throw this.closeError; return 'closed'; }
    close(...args) { this.isOpen = false; this.containerEl.isConnected = false; const result = this.onClose(...args); this.closeCallback?.(); return result; }
  }
  const original = Modal.prototype.open;
  const bridge = installMarginDialogBridge({ Modal, Setting }, { app, appVersion: '1.14.5', getPreferences: () => DEFAULT_MARGINS, onPreferences: v => saved.push(v), warn: v => warnings.push(v), ...overrides });
  const modal = new PDF();
  const descendants = root => root.children.flatMap(el => [el, ...descendants(el)]);
  const inputs = () => descendants(modal.contentEl).filter(el => el.tagName === 'input');
  const toggles = () => modal.contentEl.children.filter(el => el.toggle).map(el => el.toggle);
  const toggle = () => toggles()[1];
  const sectionToggle = () => toggles()[0];
  const error = () => modal.contentEl.children.find(el => el.classList.contains('local-pdf-margin-error'));
  return { doc, app, Modal, Setting, PDF, modal, bridge, original, saved, warnings, calls, inputs, toggle, sectionToggle, error };
}

test('both explicitly reviewed app versions augment the dialog; 1.15.1 needs no redundant scaleFactor transport field', () => {
  for (const appVersion of ['1.14.5', '1.15.1']) {
    const f = fixture({ appVersion }); assert.equal(f.bridge.installed, true); f.modal.open();
    assert.equal(f.inputs().length, 4); f.modal.ctaEl.click();
    const native = Object.freeze({ filepath: 'synthetic.pdf', pageSize: 'A4', scale: 1 }); f.modal.close(); f.modal.printToPdf(native);
    const sent = f.calls[0].args[0]; assert.equal(sent.localPdfSectionPages, true); assert.equal(sent.localPdfMarginsMm.top, 20);
    assert.equal(sent.scale, 1); assert.equal(sent.scaleFactor, undefined); assert.equal(native.localPdfMarginsMm, undefined); f.bridge.cleanup();
  }
});

test('include date defaults on, persists off, snapshots before close and respects saved preferences', () => {
  const f = fixture(); f.modal.open();
  const dateToggle = f.modal.contentEl.children.filter(el => el.toggle)[2].toggle;
  assert.equal(dateToggle.value, true); dateToggle.change(false); f.modal.ctaEl.click();
  assert.equal(f.saved[0].includeDate, false); dateToggle.change(true);
  f.modal.printToPdf(Object.freeze({ filepath: 'synthetic.pdf' }));
  assert.equal(f.calls[0].args[0].localPdfIncludeDate, false); f.bridge.cleanup();
  const g = fixture({ getPreferences: () => ({ ...DEFAULT_MARGINS, includeDate: false }) }); g.modal.open();
  assert.equal(g.modal.contentEl.children.filter(el => el.toggle)[2].toggle.value, false); g.bridge.cleanup();
});
test('title text defaults to the filename per dialog and snapshots literal edits without persisting or renaming', () => {
  const f = fixture(); f.modal.file.path = 'Folder/Printable α.md'; f.modal.open();
  const field = f.modal.contentEl.children.find(el => el.text).text;
  assert.equal(field.value, 'Printable α'); field.change('<b>Custom title</b>');
  f.modal.ctaEl.click(); field.change('Later edit');
  const native = Object.freeze({ filepath: 'unchanged-output.pdf' }); f.modal.printToPdf(native);
  assert.equal(f.calls[0].args[0].localPdfTitle, '<b>Custom title</b>');
  assert.equal(f.calls[0].args[0].filepath, 'unchanged-output.pdf');
  assert.equal(f.modal.file.path, 'Folder/Printable α.md'); assert.equal(native.localPdfTitle, undefined);
  assert.equal('title' in f.saved[0], false); assert.equal('localPdfTitle' in f.saved[0], false);
  f.modal.printToPdf(native); assert.equal(f.calls[1].args[0], native);
  const next = new f.PDF(); next.file.path = 'Other note.md'; next.open();
  assert.equal(next.contentEl.children.find(el => el.text).text.value, 'Other note'); f.bridge.cleanup();
});
test('Save dialog suggestion follows title only during synchronous native handoff, never mutating the file', async () => {
  const f=fixture(); f.modal.open(); const file=f.modal.file;
  const field=f.modal.contentEl.children.find(el=>el.text).text; field.change('New PDF title');
  let suggested;f.modal.ctaEl.addEventListener('click',()=>{suggested=f.modal.file.basename+'.pdf'});
  f.modal.ctaEl.click();assert.equal(suggested,'New PDF title.pdf');assert.notEqual(f.modal.file,file);
  assert.equal(file.basename,undefined);assert.equal(file.path,'synthetic.md');
  await Promise.resolve();assert.equal(f.modal.file,file);
  f.modal.printToPdf(Object.freeze({filepath:'user-picked-another-name.pdf'}));
  assert.equal(f.calls[0].args[0].filepath,'user-picked-another-name.pdf');assert.equal(f.modal.file,file);
  field.change('Retry');f.modal.ctaEl.click();const nextOwner={path:'other.md'};f.modal.file=nextOwner;
  await Promise.resolve();assert.equal(f.modal.file,nextOwner);f.bridge.cleanup();assert.equal(f.modal.file,nextOwner);
});
test('PDF filename suggestions keep Unicode, avoid path/filename controls and duplicate extension, and have a blank fallback',()=>{
 assert.equal(suggestedPdfBasename('Résumé α','Original'),'Résumé α');
 assert.equal(suggestedPdfBasename(' My title.pdf ','Original'),'My title');
 assert.equal(suggestedPdfBasename('A/B\\\\C: D?','Original'),'A-B--C- D-');
 for(const title of ['', '   ', '..', '.pdf'])assert.equal(suggestedPdfBasename(title,'Original'),'Original');
});
test('defaults are immutable and validation copies numeric per-side mm', () => {
  assert.equal(Object.isFrozen(DEFAULT_MARGINS), true);
  const input = { top: ' 0 ', right: '12.5', bottom: '12', left: 100 };
  assert.deepEqual(validateMargins(input, 'A4', false), { valid: true, margins: { top: 0, right: 12.5, bottom: 12, left: 100 } });
  assert.equal(input.right, '12.5');
});
test('validation rejects empty, nonnumeric, nonfinite, range and footer violations', () => {
  for (const bad of ['', ' ', null, undefined, true, [], {}, Infinity, NaN, '-0.1', 100.1, '20mm', '0x10', '0b10']) assert.equal(validateMargins({ ...DEFAULT_MARGINS, top: bad }, 'A4', false).valid, false, String(bad));
  assert.equal(validateMargins({ ...DEFAULT_MARGINS, bottom: 11.99 }, 'A4', false).valid, false);
  assert.equal(validateMargins(null, 'A4', false).valid, false);
  for (const size of ['a4', 'Other', '__proto__']) assert.equal(validateMargins(DEFAULT_MARGINS, size, false).valid, false);
  assert.equal(validateMargins(DEFAULT_MARGINS, 'A4', 'false').valid, false);
});
test('six physical formats, landscape swaps, remaining content bounds inclusive', () => {
  for (const page of ['A3', 'A4', 'A5', 'Legal', 'Letter', 'Tabloid']) for (const landscape of [false, true]) assert.equal(validateMargins(DEFAULT_MARGINS, page, landscape).valid, true);
  assert.equal(validateMargins({ top: 20, right: 59, bottom: 20, left: 59 }, 'A5', false).valid, true); // 148 - 118 = 30
  assert.equal(validateMargins({ top: 20, right: 59.1, bottom: 20, left: 59 }, 'A5', false).valid, false);
  assert.equal(validateMargins({ top: 54, right: 0, bottom: 54, left: 0 }, 'A5', true).valid, true); // 148 - 108 = 40
  assert.equal(validateMargins({ top: 54.1, right: 0, bottom: 54, left: 0 }, 'A5', true).valid, false);
  assert.equal(validateMargins({ top: 20, right: 100, bottom: 20, left: 100 }, 'Letter', false).valid, false);
  assert.equal(validateMargins({ top: 20, right: 100, bottom: 20, left: 100 }, 'Letter', true).valid, true);
});
test('augments once, no activation writes; valid CTA captures copy before close and wrapper preserves native return/binding', async () => {
  const f = fixture(); assert.equal(f.bridge.installed, true);
  assert.equal(f.modal.open(1), 'opened'); assert.deepEqual(f.modal.openArgs, [1]);
  const wrapped = f.modal.printToPdf; f.modal.open(); assert.equal(f.modal.printToPdf, wrapped);
  assert.equal(f.inputs().length, 4); assert.equal(f.saved.length, 0);
  assert.equal(f.modal.row.style.getPropertyValue('display'), 'none');
  assert.deepEqual(f.inputs().map(el => el.step), ['0.1', '0.1', '0.1', '0.1']);
  f.inputs()[0].value = '24.5'; f.modal.ctaEl.click();
  assert.equal(f.modal.nativeClicks, 1); assert.equal(f.saved[0].top, 24.5);
  assert.equal(f.modal.close('reason'), 'closed'); assert.deepEqual(f.modal.closeArgs, ['reason']);
  f.inputs()[0].value = '99'; // Export may not read controls after close.
  const options = Object.freeze({ filepath: 'synthetic.pdf', margins: Object.freeze({ bottom: 0 }), scale: .8 });
  assert.equal(f.modal.printToPdf(options, 'extra'), 'printed');
  const call = f.calls[0]; assert.equal(call.receiver, f.modal); assert.equal(call.args[1], 'extra');
  assert.notEqual(call.args[0], options); assert.equal(call.args[0].localPdfMarginsMm.top, 24.5); assert.equal(call.args[0].margins, options.margins); assert.equal(options.localPdfMarginsMm, undefined);
  await Promise.resolve(); assert.equal(Object.hasOwn(f.modal, 'printToPdf'), false); assert.equal(f.inputs().length, 0); assert.equal(f.modal.row.style.getPropertyValue('display'), '');
  f.bridge.cleanup(); assert.equal(f.Modal.prototype.open, f.original);
});
test('invalid CTA stops native listener, reports accessible error, resets prior canceled-save snapshot', () => {
  const f = fixture(); f.modal.open(); f.modal.ctaEl.click(); // First attempt: system save dialog could cancel.
  f.inputs()[2].value = '5'; const event = f.modal.ctaEl.click();
  assert.equal(event.prevented, true); assert.equal(event.stopped, true); assert.equal(f.modal.nativeClicks, 1);
  assert.match(f.error().textContent, /12 mm/); assert.equal(f.error().attributes['aria-live'], 'polite'); assert.equal(f.inputs()[2].attributes['aria-invalid'], 'true');
  const options = {}; f.modal.printToPdf(options); assert.equal(f.calls[0].args[0], options);
  assert.equal(f.saved.length, 1);
  f.inputs()[2].value = '25'; f.modal.ctaEl.click(); f.modal.printToPdf(options); assert.equal(f.calls[1].args[0].localPdfMarginsMm.bottom, 25);
  f.bridge.cleanup();
});
test('validation uses current native paper and orientation, not active view', () => {
  const f = fixture(); f.modal.open(); f.inputs()[1].value = '100'; f.inputs()[3].value = '100';
  f.modal.pageSize.value = 'Letter'; assert.equal(f.modal.ctaEl.click().stopped, true);
  f.modal.landscape.value = true; assert.equal(f.modal.ctaEl.click().stopped, false); assert.equal(f.saved.length, 1);
  f.bridge.cleanup();
});
test('toggle off restores exact native display and presets, no margin marker, persists only explicit valid attempt', () => {
  const f = fixture(); f.modal.row.style.setProperty('display', 'flex', 'important'); f.modal.open();
  f.toggle().change(false); assert.equal(f.modal.row.style.getPropertyValue('display'), 'flex'); assert.equal(f.modal.row.style.getPropertyPriority('display'), 'important');
  assert.equal(f.saved.length, 0); assert.equal(f.inputs().every(input => input.disabled), true);
  f.modal.ctaEl.click(); assert.equal(f.saved[0].enabled, false); assert.equal(f.modal.marginsType.value, '0');
  const options = { marginsType: 0, margins: { top: 0 } }; f.modal.printToPdf(options); assert.notEqual(f.calls[0].args[0], options); assert.equal(f.calls[0].args[0].margins, options.margins); assert.equal(f.calls[0].args[0].localPdfSectionPages, true); assert.equal(f.calls[0].args[0].localPdfMarginsMm, undefined);
  f.toggle().change(true); assert.equal(f.modal.row.style.getPropertyValue('display'), 'none');
  f.modal.row.style.setProperty('display', 'grid'); f.bridge.cleanup(); assert.equal(f.modal.row.style.getPropertyValue('display'), 'grid');
});
test('unknown version and non-PDF shapes/app/prototype owners are untouched', () => {
  const f = fixture({ appVersion: 'future' }); assert.equal(f.bridge.installed, false); assert.equal(f.Modal.prototype.open, f.original);
  const g = fixture();
  for (const change of [m => { m.app = {}; }, m => { m.marginsType.selectEl.options.push({ value: 'custom' }); }, m => { m.printToPdf = () => {}; }, m => { m.onClose = () => {}; }, m => { m.file = null; }, m => { m.modalEl.classList = { contains: () => false }; }]) {
    const modal = new g.PDF(); change(modal); assert.equal(modal.open(), 'opened'); assert.equal(modal.contentEl.children.length, 1);
  }
  class Other extends g.Modal { constructor() { super(); this.containerEl = g.doc.createElement('div'); } }
  assert.equal(new Other().open(), 'opened'); g.bridge.cleanup();
});
test('native print, open and close errors propagate, close cleanup is deferred even on error', async () => {
  const f = fixture(); f.modal.open(); f.modal.ctaEl.click(); f.modal.printError = new Error('native print'); assert.throws(() => f.modal.printToPdf({}), /native print/);
  f.modal.closeError = new Error('native close'); assert.throws(() => f.modal.close(), /native close/); assert.equal(Object.hasOwn(f.modal, 'printToPdf'), true);
  await Promise.resolve(); assert.equal(Object.hasOwn(f.modal, 'printToPdf'), false);
  const next = new f.PDF(); next.openError = new Error('native open'); assert.throws(() => next.open(), /native open/); f.bridge.cleanup();
});
test('unload restores owned wrappers, deactivates retained ones and leaves later owners untouched', async () => {
  const f = fixture(); f.modal.open(); f.modal.ctaEl.click();
  const retainedPrint = f.modal.printToPdf, retainedOpen = f.Modal.prototype.open;
  const otherOpen = function (...args) { return Reflect.apply(retainedOpen, this, args); };
  const otherPrint = () => 'later owner'; f.Modal.prototype.open = otherOpen; f.modal.printToPdf = otherPrint;
  const otherClose = () => 'other close'; f.modal.onClose = otherClose;
  f.bridge.cleanup(); f.bridge.cleanup(); assert.equal(f.Modal.prototype.open, otherOpen); assert.equal(f.modal.printToPdf, otherPrint); assert.equal(f.modal.onClose, otherClose);
  const options = {}; retainedPrint.call(f.modal, options); assert.equal(f.calls[0].args[0], options);
  const next = new f.PDF(); next.open(); assert.equal(next.contentEl.children.length, 1); assert.equal(f.modal.ctaEl.listeners.filter(l => l.capture).length, 0);
  await Promise.resolve();
});
test('cancel close removes controls after microtask; stale disconnected records cleaned on next open', async () => {
  const f = fixture(); f.modal.open(); f.modal.close(); await Promise.resolve(); assert.equal(f.inputs().length, 0);
  f.modal.open(); f.modal.onClose = () => {}; f.modal.close(); assert.equal(f.inputs().length, 4);
  const next = new f.PDF(); next.open(); assert.equal(f.inputs().length, 0); f.bridge.cleanup();
});
test('preference callback failure warns but cannot interrupt native click/export', () => {
  const f = fixture({ getPreferences() { throw Error('read'); }, onPreferences() { throw Error('save'); } });
  f.modal.open(); assert.equal(f.inputs()[0].value, '20'); assert.equal(f.modal.ctaEl.click().stopped, false); f.modal.printToPdf({}); assert.equal(f.calls[0].args[0].localPdfMarginsMm.top, 20); assert.equal(f.warnings.length, 2); f.bridge.cleanup();
});
test('async preference save rejection is reported without an unhandled rejection', async () => {
  const f = fixture({ onPreferences: () => Promise.reject(Error('async save')) }); f.modal.open(); f.modal.ctaEl.click();
  await Promise.resolve(); await Promise.resolve(); assert.match(f.warnings[0], /could not be saved/); assert.equal(f.modal.nativeClicks, 1); f.bridge.cleanup();
});
test('native open failure rolls back injected instance controls and listeners', () => {
  const f = fixture(); f.modal.openError = new Error('open failed'); assert.throws(() => f.modal.open(), /open failed/);
  assert.equal(f.inputs().length, 0); assert.equal(Object.hasOwn(f.modal, 'printToPdf'), false); assert.equal(f.modal.row.style.getPropertyValue('display'), ''); assert.equal(f.modal.ctaEl.listeners.length, 1); f.bridge.cleanup();
});
test('unsupported public modal descriptor fails closed and preserves owner descriptor', () => {
  class Locked { open() {} }
  Object.defineProperty(Locked.prototype, 'open', { writable: false, configurable: false });
  const descriptor = Object.getOwnPropertyDescriptor(Locked.prototype, 'open');
  const bridge = installMarginDialogBridge({ Modal: Locked, Setting: class {} }, { app: {}, appVersion: '1.14.5' });
  assert.equal(bridge.installed, false); assert.deepEqual(Object.getOwnPropertyDescriptor(Locked.prototype, 'open'), descriptor);
});
test('saved valid numeric margins remain visible when current smaller paper requires adjustment', () => {
  const f = fixture({ getPreferences: () => ({ enabled: true, top: 20, right: 100, bottom: 20, left: 100 }) });
  f.modal.open(); assert.equal(f.inputs()[1].value, '100'); assert.equal(f.modal.ctaEl.click().stopped, true); assert.equal(f.saved.length, 0); f.bridge.cleanup();
});
test('onClose and native close callback opening other dialogs cannot prune the close-to-print handoff', async () => {
  const f = fixture(); f.modal.open(); f.inputs()[0].value = '27.5';
  const nested = [];
  const openNested = () => { const next = new f.PDF(); next.open(); nested.push(next); };
  f.modal.closeHook = openNested; f.modal.closeCallback = openNested;
  f.modal.ctaEl.click(); const wrapped = f.modal.printToPdf;
  assert.equal(f.modal.close('accepted'), 'closed');
  assert.equal(nested.length, 2); assert.equal(f.modal.printToPdf, wrapped); assert.equal(f.inputs().length, 4);
  // The export handoff must use only the pre-save-dialog snapshot: all later reads fail.
  for (const input of f.inputs()) Object.defineProperty(input, 'value', { get() { throw Error('closed input read'); } });
  f.modal.pageSize.getValue = () => { throw Error('closed paper read'); };
  f.modal.landscape.getValue = () => { throw Error('closed orientation read'); };
  f.modal.printToPdf(Object.freeze({ filepath: 'synthetic.pdf' }));
  assert.equal(f.calls[0].args[0].localPdfMarginsMm.top, 27.5);
  await Promise.resolve(); assert.equal(Object.hasOwn(f.modal, 'printToPdf'), false); assert.equal(f.inputs().length, 0);
  assert.equal(nested.every(modal => Object.hasOwn(modal, 'printToPdf')), true); f.bridge.cleanup();
});
test('capture snapshot precedes native target listeners and later control mutations', () => {
  const f = fixture(); f.modal.open(); f.inputs()[0].value = '26';
  f.modal.ctaEl.addEventListener('click', () => { assert.equal(f.saved[0].top, 26); f.inputs()[0].value = '90'; });
  f.modal.ctaEl.click(); f.modal.printToPdf({}); assert.equal(f.calls[0].args[0].localPdfMarginsMm.top, 26); f.bridge.cleanup();
});
test('section pagination defaults true, captures false independently of exact mode, and consumes each attempt once', () => {
  const f = fixture(); f.modal.open(); assert.equal(f.sectionToggle().value, true);
  const options = Object.freeze({ marginsType: 1, margins: Object.freeze({ top: 0 }) });
  f.modal.printToPdf(options); assert.equal(f.calls[0].args[0], options);
  f.sectionToggle().change(false); f.toggle().change(false); f.modal.ctaEl.click();
  assert.equal(f.saved[0].newSectionPages, false); f.sectionToggle().change(true);
  f.modal.printToPdf(options); const passed = f.calls[1].args[0]; assert.notEqual(passed, options); assert.equal(passed.localPdfSectionPages, false); assert.equal(passed.localPdfMarginsMm, undefined); assert.equal(passed.margins, options.margins); assert.equal(passed.marginsType, options.marginsType);
  f.modal.printToPdf(options); assert.equal(f.calls[2].args[0], options);
  f.modal.ctaEl.click(); f.modal.printToPdf(options); assert.equal(f.calls[3].args[0].localPdfSectionPages, true); f.bridge.cleanup();
});
test('captured margin and section snapshots survive subsequent toggle and field mutations', () => {
  const f = fixture({ getPreferences: () => ({ ...DEFAULT_MARGINS, enabled: true, newSectionPages: false }) }); f.modal.open();
  assert.equal(f.sectionToggle().value, false); f.modal.ctaEl.click(); f.toggle().change(false); f.sectionToggle().change(true); f.inputs()[0].value = '95';
  f.modal.printToPdf({}); assert.equal(f.calls[0].args[0].localPdfMarginsMm.top, 20); assert.equal(f.calls[0].args[0].localPdfSectionPages, false); f.bridge.cleanup();
});
test('disabled exact mode persists layout and mode despite stale invalid fields using last valid margins', () => {
  const f = fixture(); f.modal.open(); f.inputs()[0].value = '24'; f.modal.ctaEl.click();
  f.toggle().change(false); f.sectionToggle().change(false); f.inputs()[0].value = ''; f.inputs()[2].value = '2';
  assert.equal(f.modal.ctaEl.click().stopped, false); assert.deepEqual(f.saved[1], { ...DEFAULT_MARGINS, top: 24, enabled: false, newSectionPages: false, includeDate: true });
  f.modal.printToPdf({}); assert.equal(f.calls[0].args[0].localPdfSectionPages, false); assert.equal(f.calls[0].args[0].localPdfMarginsMm, undefined); f.bridge.cleanup();
});
