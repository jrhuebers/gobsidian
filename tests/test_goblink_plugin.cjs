/* Synthetic public-API contract checks for the .goblink plugin.
   NOT an Obsidian GUI test: no app, explorer, index or file is touched. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname,
  '../preset/.obsidian/plugins/local-goblink/main.js'), 'utf8');

class TAbstractFile { constructor(path) { this.path = path; this.name = path.split('/').pop(); } }
class TFile extends TAbstractFile {
  constructor(path) { super(path); this.extension = path.includes('.') ? path.split('.').pop() : ''; this.basename = this.name.replace(/\.[^.]+$/, ''); }
}
class TFolder extends TAbstractFile { constructor(path) { super(path); this.extension = undefined; } }

function load() {
  const notices = [], warnings = [], errors = [], creates = [], trashes = [], deletions = [];
  let viewFactory, registered = null, menuHandler = null, commands = [];
  const files = new Map(), texts = new Map();

  class ItemView {
    constructor(leaf) { this.leaf = leaf; this.app = leaf?.app; this.contentEl = null; }
    getViewType() { return 'unset'; }
  }
  class Plugin {
    constructor() {
      const self = this;
      this.app = {
        vault: {
          getAllLoadedFiles: () => [...files.values()],
          getAbstractFileByPath: p => files.get(p) || null,
          read: async file => { const text = texts.get(file.path); if (typeof text !== 'string') throw Error('unreadable'); return text; },
          create: async (p, data) => { const file = new TFile(p); creates.push({ path: p, data }); files.set(p, file); texts.set(p, data); return file; },
          delete: async file => { deletions.push(file.path); files.delete(file.path); texts.delete(file.path); }
        },
        fileManager: {
          trashFile: async file => {
            if (!(file instanceof TFile) || file.extension !== 'goblink') throw Error('not a reference');
            trashes.push(file.path); files.delete(file.path); texts.delete(file.path);
          }
        },
        workspace: {
          on: (name, fn) => { assert.equal(name, 'file-menu'); menuHandler = fn; return { name }; },
          getLeaf: reuse => { assert.equal(reuse, false); return self.leaf; }
        }
      };
      this.leaf = { openFile: async file => { self.openedFile = file; } };
    }
    registerView(type, factory) { assert.equal(type, 'local-goblink'); viewFactory = factory; }
    registerExtensions(extensions, type) { registered = { extensions, type }; }
    registerEvent() {}
    addCommand(command) { commands.push(command); }
  }

  const context = {
    module: { exports: {} },
    setTimeout,
    console: { warn: (...a) => warnings.push(a), error: (...a) => errors.push(a) },
    require(name) {
      assert.equal(name, 'obsidian');
      return {
        Plugin, ItemView, TFile, TFolder,
        normalizePath: p => p.replace(/\/{2,}/g, '/').replace(/\/$/, ''),
        Notice: class { constructor(text) { notices.push(String(text)); } }
      };
    }
  };
  vm.runInNewContext(source, context, { filename: 'local-goblink/main.js' });
  const PluginClass = context.module.exports;
  const plugin = new PluginClass();
  plugin.onload();
  return {
    tick: () => new Promise(resolve => setTimeout(resolve, 5)),
    PluginClass, plugin, notices, warnings, errors, creates, trashes, deletions, files, texts,
    view: () => viewFactory(plugin.leaf), menu: () => menuHandler, commands,
    registered: () => registered,
    add(file, text) { files.set(file.path, file); if (text !== undefined) texts.set(file.path, text); return file; }
  };
}

// Values created inside the vm realm have a different prototype; compare plain copies.
const plain = value => JSON.parse(JSON.stringify(value));
const list = value => Array.from(value);

function menuItems(menu, file) {
  const items = [];
  menu(items.push.bind(items), file);
  return items.map(item => item.title);
}
function captureMenu(handler, file) {
  const items = [];
  handler({ addItem: configure => {
    const item = { setTitle(t) { item.title = t; return item; }, setIcon(i) { item.icon = i; return item; }, onClick(fn) { item.click = fn; return item; } };
    configure(item); items.push(item);
  } }, file);
  return items;
}

test('pointer text is a small, literal, versioned JSON target with no ambient authority', () => {
  const { PluginClass } = load();
  assert.equal(PluginClass.formatReference('A/B.md'), '{\n  "version": 1,\n  "target": "A/B.md"\n}\n');
  assert.deepEqual(plain(PluginClass.parseReference(PluginClass.formatReference('A/B.md'))), { target: 'A/B.md' });
  for (const bad of ['', 'null', '[]', '{}', '{"version":2,"target":"a.md"}', '{"version":1}',
    '{"version":1,"target":42}', '{"version":1,"target":""}', '{"version":1,"target":"/etc/passwd"}',
    '{"version":1,"target":"../outside.md"}', '{"version":1,"target":"a//b.md"}', '{"version":1,"target":"a\\\\b.md"}',
    '"target"', null, undefined, 12]) {
    assert.equal(PluginClass.parseReference(bad), null, String(bad));
  }
  // Surrounding whitespace is tolerated; the stored text is never executed.
  assert.deepEqual(plain(PluginClass.parseReference('  {"version":1,"target":" a.md "}\n')), { target: 'a.md' });
});

test('reference names are deterministic and collision-free for every folder', () => {
  const { PluginClass } = load();
  assert.equal(PluginClass.referencePath('/', 'Note', () => false), 'Note.goblink');
  assert.equal(PluginClass.referencePath('Generative modeling', 'Diffusion', () => false), 'Generative modeling/Diffusion.goblink');
  assert.equal(PluginClass.referencePath('A/', 'Note', () => false), 'A/Note.goblink');
  const taken = new Set(['A/Note.goblink', 'A/Note 2.goblink']);
  assert.equal(PluginClass.referencePath('A', 'Note', p => taken.has(p)), 'A/Note 3.goblink');
  assert.equal(PluginClass.referencePath('/', 'Already.goblink', () => false), 'Already.goblink');
  assert.equal(PluginClass.referencePath('/', '', () => false), 'reference.goblink');
});

test('a new reference lands in the source note\'s own folder and never touches the note', async () => {
  const h = load();
  const note = h.add(new TFile('Generative modeling/Diffusion models.md'), '# Diffusion');
  h.add(new TFolder('Generative modeling'));
  h.add(new TFile('Generative modeling/Diffusion models.goblink'), h.PluginClass.formatReference('old.md'));

  const [item] = captureMenu(h.menu(), note);
  assert.equal(item.title, 'Create .goblink reference here');
  await item.click();

  assert.equal(h.creates.length, 1);
  // Sibling naming keeps both the first pointer and a second, non-colliding one.
  assert.equal(h.creates[0].path, 'Generative modeling/Diffusion models 2.goblink');
  assert.deepEqual(plain(h.PluginClass.parseReference(h.creates[0].data)), { target: 'Generative modeling/Diffusion models.md' });
  assert.equal(h.texts.get('Generative modeling/Diffusion models.md'), '# Diffusion', 'source note is unchanged');
  assert.match(h.notices[0], /Reference created: Generative modeling\/Diffusion models 2\.goblink/);
  assert.match(h.notices[0], /drag it to another folder/);

  // A note at the vault root gets a root-level pointer; no folder choice is asked.
  const rootNote = h.add(new TFile('Root note.md'), '# root');
  await h.plugin.createReference(rootNote);
  assert.equal(h.creates[1].path, 'Root note.goblink');
  assert.equal(h.pickers, undefined);
});

test('resolution follows chains and fails closed on loops, missing, invalid or unreadable pointers', async () => {
  const h = load();
  const P = h.PluginClass;
  const note = h.add(new TFile('A/real.md'), '# real');
  h.add(new TFile('B/one.goblink'), P.formatReference('A/real.md'));
  h.add(new TFile('C/two.goblink'), P.formatReference('B/one.goblink'));
  h.add(new TFile('D/missing.goblink'), P.formatReference('Gone/note.md'));
  h.add(new TFile('D/invalid.goblink'), 'not json');
  h.add(new TFile('D/loop-a.goblink'), P.formatReference('D/loop-b.goblink'));
  h.add(new TFile('D/loop-b.goblink'), P.formatReference('D/loop-a.goblink'));

  assert.equal((await h.plugin.resolve(h.files.get('B/one.goblink'))).target, note);
  assert.equal((await h.plugin.resolve(h.files.get('C/two.goblink'))).target, note);
  assert.equal((await h.plugin.resolve(h.files.get('D/missing.goblink'))).failure, 'missing');
  assert.equal((await h.plugin.resolve(h.files.get('D/invalid.goblink'))).failure, 'invalid');
  assert.equal((await h.plugin.resolve(h.files.get('D/loop-a.goblink'))).failure, 'loop');
  const broken = new TFile('D/broken.goblink'); h.files.set('D/broken.goblink', broken); h.texts.set('D/broken.goblink', '{}');
  const read = h.plugin.app.vault.read; h.plugin.app.vault.read = async () => { throw Error('EACCES'); };
  assert.equal((await h.plugin.resolve(broken)).failure, 'unreadable');
  h.plugin.app.vault.read = read;
  assert.match(h.plugin.describeFailure({ failure: 'missing', target: 'Gone/note.md' }), /no longer exists/);
  assert.match(h.plugin.describeFailure({ failure: 'loop' }), /loop/);
});

test('file menu offers creation on files only and pointer actions on references only', () => {
  const h = load(), handler = h.menu();
  assert.deepEqual(list(captureMenu(handler, new TFile('A/note.md'))).map(i => i.title), ['Create .goblink reference here']);
  assert.deepEqual(list(captureMenu(handler, new TFile('A/other.tex'))).map(i => i.title), ['Create .goblink reference here']);
  assert.deepEqual(list(captureMenu(handler, new TFolder('A'))).map(i => i.title), []);
  const pointer = captureMenu(handler, new TFile('B/ref.goblink'));
  assert.deepEqual(list(pointer).map(i => i.title), ['Open referenced note', 'Delete reference (keeps the note)']);
  assert.deepEqual(list(pointer).map(i => i.icon), ['arrow-up-right', 'trash-2']);
});

test('clicking a reference opens the target note; deleting removes only the pointer', async () => {
  const h = load(), P = h.PluginClass;
  const note = h.add(new TFile('A/real.md'), '# real');
  const pointer = h.add(new TFile('B/ref.goblink'), P.formatReference('A/real.md'));
  const [open] = captureMenu(h.menu(), pointer);
  await open.click();
  assert.equal(h.plugin.openedFile, note);
  const items = captureMenu(h.menu(), pointer);
  await items[1].click();
  assert.deepEqual(list(h.trashes), ['B/ref.goblink']);
  assert.equal(h.texts.get('A/real.md'), '# real');
  assert.equal(h.deletions.length, 0);
  assert.equal(await h.plugin.deleteReference(note), false, 'a normal note is never deleted through this action');
  assert.deepEqual(list(h.trashes), ['B/ref.goblink']);
});

test('the view follows Obsidian\'s real lifecycle: onOpen before setState, redirect afterwards', async () => {
  const h = load();
  assert.deepEqual(plain(h.registered()), { extensions: ['goblink'], type: 'local-goblink' });
  const note = h.add(new TFile('A/real.md'), '# real');
  h.add(new TFile('B/ref.goblink'), h.PluginClass.formatReference('A/real.md'));
  const view = h.view();
  assert.equal(view.getViewType(), 'local-goblink');
  assert.equal(view.getIcon(), 'file-symlink');

  // Obsidian: setViewState -> view.onOpen() (no file state yet) -> view.setState().
  await view.onOpen();
  assert.equal(h.plugin.openedFile, undefined, 'onOpen alone has no path; nothing is opened or shown');
  await view.setState({ file: 'B/ref.goblink' });
  assert.equal(view.getDisplayText(), 'ref');
  await h.tick();
  assert.equal(h.plugin.openedFile, note, 'the pointer hands its own leaf to the target note');

  // A recycled view must not schedule a second redirect for the same file.
  await view.onOpen();
  await view.setState({ file: 'B/ref.goblink' });
  await h.tick();
  assert.equal(h.plugin.openedFile, note);
});

test('a broken pointer stays in a readable pane instead of opening anything', async () => {
  const h = load();
  h.add(new TFile('B/broken.goblink'), h.PluginClass.formatReference('Gone/note.md'));
  const created = [];
  const view = h.view();
  view.contentEl = {
    empty() { created.length = 0; },
    createEl: (tag, options) => { created.push(options?.text ?? ''); return options; }
  };
  await view.onOpen();
  await view.setState({ file: 'B/broken.goblink' });
  await h.tick();
  assert.equal(h.plugin.openedFile, undefined);
  assert.match(created[0], /no longer exists/);
  assert.match(created.join(' '), /never touched/);
});

test('a failed automatic redirect leaves a manual Open button, never a blank pane', async () => {
  const h = load();
  const note = h.add(new TFile('A/real.md'), '# real');
  h.add(new TFile('B/ref.goblink'), h.PluginClass.formatReference('A/real.md'));
  let button = null;
  const created = [];
  const view = h.view();
  view.contentEl = {
    empty() { created.length = 0; },
    createEl(tag, options) {
      created.push(options?.text ?? '');
      if (tag !== 'button') return options;
      button = { ...options, addEventListener: (name, fn) => { button.click = fn; } };
      return button;
    }
  };
  h.plugin.leaf.openFile = async () => { throw Error('leaf busy'); };
  await view.setState({ file: 'B/ref.goblink' });
  await h.tick();
  assert.equal(h.plugin.openedFile, undefined);
  assert.match(created[0], /could not be opened automatically/);
  assert.equal(h.errors.length, 1);
  h.plugin.leaf.openFile = async file => { h.plugin.openedFile = file; };
  await button.click();
  assert.equal(h.plugin.openedFile, note);
});
