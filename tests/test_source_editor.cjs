/* Synthetic public-API/DOM contract checks, NOT Obsidian GUI or persistence tests. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(path.join(__dirname,
  '../preset/.obsidian/plugins/local-source-editor/main.js'), 'utf8');
const normalize = s => s.replace(/\r\n?|\n/g, '\n');

class Element {
  constructor(doc) {
    this.ownerDocument = doc;
    this.children = [];
    this.listeners = new Map();
    this.attributes = {};
    this.classList = { add: name => { this.className = name; } };
    this._value = '';
    this.assignments = 0;
    this.selectionStart = this.selectionEnd = this.scrollTop = this.scrollLeft = 0;
    this.selectionDirection = 'none';
  }
  set value(text) {
    this._value = normalize(text);
    this.assignments++;
    this.selectionStart = this.selectionEnd = this._value.length;
  }
  get value() { return this._value; }
  setAttribute(key, value) { this.attributes[key] = value; }
  appendChild(el) { this.children.push(el); el.parent = this; }
  remove() { this.parent.children = this.parent.children.filter(el => el !== this); }
  addEventListener(name, callback) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(callback);
  }
  removeEventListener(name, callback) { this.listeners.get(name)?.delete(callback); }
  dispatch(name, event = {}) { for (const fn of this.listeners.get(name) || []) fn(event); }
  setSelectionRange(start, end, direction) {
    this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction;
  }
  focus() { throw Error('must not focus'); }
}
function setup(conflict) {
  const registrations = new Map(conflict ? [[conflict, 'existing-owner']] : []);
  const attempts = [], notices = [], commands = [], opened = [], events = {};
  let factory, active;
  const doc = { createElement: () => new Element(doc) };
  class TextFileView {
    constructor() {
      this.contentEl = new Element(doc);
      this.cleanup = [];
      this.saves = 0;
      this.requestSave = () => this.saves++;
    }
    register(fn) { this.cleanup.push(fn); }
  }
  class Plugin {
    constructor() {
      this.app = {
        vault: new Proxy({}, { get() { throw Error('no vault I/O'); } }),
        workspace: {
          on(name, fn) { events[name] = fn; return { name }; },
          getActiveFile: () => active,
          getLeaf(reuse) {
            assert.equal(reuse, false);
            return { setViewState: state => opened.push(state) };
          }
        }
      };
    }
    registerView(type, fn) { assert.equal(type, 'local-source-editor'); factory = fn; }
    registerExtensions(exts, type) {
      assert.equal(exts.length, 1);
      const ext = exts[0]; attempts.push(ext);
      if (registrations.has(ext)) throw Error('collision');
      registrations.set(ext, type);
    }
    registerEvent(event) { assert.equal(event.name, 'file-menu'); }
    addCommand(command) { commands.push(command); }
  }
  const context = { module: { exports: {} }, console: { warn() {} },
    require(name) {
      assert.equal(name, 'obsidian');
      return { Plugin, TextFileView, Notice: class { constructor(text) { notices.push(text); } } };
    } };
  vm.runInNewContext(source, context, { filename: 'local-source-editor/main.js' });
  const plugin = new context.module.exports(); plugin.onload();
  return { plugin, view: factory({}), registrations, attempts, notices, commands, events, opened,
    activate(file) { active = file; } };
}
function input(view, value) { view.textarea.value = value; view.textarea.dispatch('input'); }
function listenerCount(editor) {
  return [...editor.listeners.values()].reduce((n, set) => n + set.size, 0);
}

test('deterministic mixed-EOL/Unicode edits always match displayed text', () => {
  const { view } = setup();
  let seed = 173;
  const random = n => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  for (let document = 0; document < 500; document++) {
    let raw = '';
    for (let i = 0; i < 20; i++) raw += ['a', 'β', '\r', '\n', '\r\n', '😀'][random(6)];
    view.setViewData(raw, true);
    assert.equal(view.getViewData(), raw);
    for (let edit = 0; edit < 8; edit++) {
      const text = view.textarea.value, start = random(text.length + 1);
      const end = start + random(text.length - start + 1);
      input(view, text.slice(0, start) + ['X', '\n', '😀', ''][random(4)] + text.slice(end));
      assert.equal(normalize(view.getViewData()), view.textarea.value);
    }
  }
});

test('only four extensions; collision preserves owner and warns; no automatic pane changes', () => {
  const h = setup('tex');
  assert.deepEqual(h.attempts, ['csl', 'sty', 'tex', 'bib']);
  assert.equal(h.registrations.get('tex'), 'existing-owner');
  assert.equal(h.registrations.get('bib'), 'local-source-editor');
  assert.equal(h.notices.length, 1);
  assert.match(h.notices[0], /disable Loupe/);
  assert.equal(h.opened.length, 0);
  assert.equal(h.view.editor, undefined, 'do not advertise a textarea as Obsidian.Editor');
  assert.equal(h.view.getIcon(), 'file-code');
  for (const ext of ['csl', 'sty', 'tex', 'bib', 'TEX', 'CSL']) assert.equal(h.view.canAcceptExtension(ext), true);
  for (const ext of ['cls', 'md', 'pdf', '']) assert.equal(h.view.canAcceptExtension(ext), false);
});

test('explicit eligible command and menu open view; checks/unrelated files never open', () => {
  const h = setup('tex'), cmd = h.commands[0];
  assert.equal(cmd.checkCallback(true), false);
  for (const extension of ['cls', 'md', 'pdf', undefined]) {
    h.activate({ extension, path: 'unrelated' });
    assert.equal(cmd.checkCallback(false), false);
    h.events['file-menu']({ addItem() { assert.fail('unrelated menu item'); } }, { extension });
  }
  for (const extension of ['csl', 'sty', 'tex', 'bib']) {
    const file = { extension, path: `synthetic/file.${extension}` };
    h.activate(file);
    const before = h.opened.length;
    assert.equal(cmd.checkCallback(true), true);
    assert.equal(h.opened.length, before);
    assert.equal(cmd.checkCallback(false), true);
    assert.equal(h.opened.at(-1).state.file, file.path);
    let click;
    h.events['file-menu']({ addItem(fn) {
      const item = { setTitle(title) { assert.equal(title, 'Edit source'); return item; },
        setIcon() { return item; }, onClick(fn) { click = fn; return item; } };
      fn(item);
    } }, file);
    assert.equal(h.opened.length, before + 1);
    click();
    assert.equal(h.opened.at(-1).type, 'local-source-editor');
  }
});

test('source font is explicitly 14px and scoped to this view only', () => {
  const css = fs.readFileSync(path.join(__dirname,
    '../preset/.obsidian/plugins/local-source-editor/styles.css'), 'utf8');
  assert.match(css, /\.workspace-leaf-content\[data-type="local-source-editor"\][^{]+\{[^}]*font-size: 14px;/s);
  assert.doesNotMatch(css, /font-size: var\(--font-text-size\)/);
});

test('exact raw load/get/refresh without saves, including literals, BOM, empty and EOL variants', () => {
  const { view } = setup();
  const fixtures = ['<?xml version="1.0" encoding="utf-8"?>\n<style xmlns="http://purl.org/net/xbiblio/csl"><text value="A &amp; B"/></style>', '', 'no EOF', 'a\r\nb\r\n', 'a\rb\r', 'a\nb',
    '\uFEFFα😀\r\nβ\rγ\nend', String.raw`\(x\) $$y$$ \input{literal} @book{fake}`];
  for (const raw of fixtures) {
    view.setViewData(raw, true);
    assert.equal(view.getViewData(), raw);
    assert.equal(view.textarea.value, normalize(raw));
    view.setViewData(raw, false);
    view.textarea.dispatch('input'); // no actual change
    assert.equal(view.getViewData(), raw);
  }
  assert.equal(view.saves, 0);
  const raw = String.raw`\(x\) $y$ \newcommand{\z}{z}`;
  view.setViewData(raw, true);
  input(view, raw + '!');
  assert.equal(view.getViewData(), raw + '!');
  assert.equal(view.saves, 1);
});

test('mixed EOL edit splices preserve untouched separators; undo recovers exact original', () => {
  const { view } = setup();
  const raw = '\uFEFFα\r\nbeta\rgamma\ndelta';
  view.setViewData(raw, true);
  input(view, '\uFEFFα\nBETA\ngamma\ndelta');
  assert.equal(view.getViewData(), '\uFEFFα\r\nBETA\rgamma\ndelta');
  input(view, '\uFEFFα\nBETA\nnew\ngamma\ndelta');
  assert.equal(view.getViewData(), '\uFEFFα\r\nBETA\rnew\r\ngamma\ndelta');
  input(view, normalize(raw)); // synthetic native undo result, not browser undo proof
  assert.equal(view.getViewData(), raw);
  for (const [raw, edited, expected] of [
    ['a\rb', 'a\nx\nb', 'a\rx\rb'],
    ['a\r\nb', 'A\nb', 'A\r\nb'],
    ['abc', 'abc\n', 'abc\n'], ['', '😀\nz', '😀\nz'],
    ['a\rb\nc', 'a\n\nc', 'a\r\n\nc']
  ]) {
    view.setViewData(raw, true); input(view, edited);
    assert.equal(view.getViewData(), expected);
  }
});

test('external refresh preserves selection/scroll and avoids identical normalized DOM assignment', () => {
  const { view } = setup();
  view.setViewData('abcdef\r\nz', true);
  const el = view.textarea;
  el.setSelectionRange(1, 4, 'backward'); el.scrollTop = 51; el.scrollLeft = 19;
  const assignments = el.assignments;
  view.setViewData('abcdef\rz', false);
  assert.equal(el.assignments, assignments);
  assert.equal(view.getViewData(), 'abcdef\rz');
  view.setViewData('ABcdef\rz', false);
  assert.equal(view.textarea, el);
  assert.equal(el.selectionStart, 1); assert.equal(el.selectionEnd, 4);
  assert.equal(el.selectionDirection, 'backward');
  assert.equal(el.scrollTop, 51); assert.equal(el.scrollLeft, 19);
  assert.equal(view.saves, 0);
});

test('new documents/clear recreate native history, remove listeners; cleanup retains save data', () => {
  const { view } = setup();
  for (let i = 0; i < 20; i++) {
    const previous = view.textarea;
    view.setViewData('file' + i, true);
    assert.notEqual(view.textarea, previous);
    assert.equal(listenerCount(previous), 0);
    assert.equal(listenerCount(view.textarea), 2);
    assert.equal(view.contentEl.children.length, 1);
    previous.dispatch('input');
  }
  assert.equal(view.cleanup.length, 1);
  assert.equal(view.saves, 0);
  view.clear(); assert.equal(view.getViewData(), '');
  input(view, 'keep for base save');
  view.cleanup.forEach(fn => fn());
  assert.equal(view.getViewData(), 'keep for base save');
  assert.equal(listenerCount(view.textarea), 0);
  assert.equal(view.textarea.attributes['aria-label'], 'Plain text source editor');
  assert.equal(view.textarea.attributes.spellcheck, 'false');
  for (const attr of ['autocomplete', 'autocorrect', 'autocapitalize', 'wrap'])
    assert.equal(view.textarea.attributes[attr], 'off');
});

test('Ctrl/Cmd+S only inside textarea requests native save; ordinary keys untouched', () => {
  const { view } = setup();
  for (const modifier of ['ctrlKey', 'metaKey']) {
    let prevented = 0, stopped = 0;
    view.textarea.dispatch('keydown', { key: 'S', [modifier]: true,
      preventDefault() { prevented++; }, stopPropagation() { stopped++; } });
    assert.equal(prevented, 1); assert.equal(stopped, 1);
  }
  assert.equal(view.saves, 2);
  for (const event of [{ key: 's' }, { key: 'z', metaKey: true },
    { key: 'Tab' }, { key: 's', ctrlKey: true, altKey: true },
    { key: 's', metaKey: true, isComposing: true }]) {
    view.textarea.dispatch('keydown', { ...event,
      preventDefault() { assert.fail('ordinary key prevented'); },
      stopPropagation() { assert.fail('ordinary key stopped'); } });
  }
  assert.equal(view.saves, 2);
});
