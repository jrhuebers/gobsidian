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

function load(options = {}) {
  const notices = [], warnings = [], errors = [], creates = [], deletions = [], modifies = [], events = {}, copies = [];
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
          adapter: options.noAdapter ? {} : { getBasePath: () => options.basePath || '/synthetic/vault' },
          getAllLoadedFiles: () => [...files.values()],
          getAbstractFileByPath: p => files.get(p) || null,
          read: async file => { const text = texts.get(file.path); if (typeof text !== 'string') throw Error('unreadable'); return text; },
          create: async (p, data) => { const file = new TFile(p); creates.push({ path: p, data }); files.set(p, file); texts.set(p, data); return file; },
          getFiles: () => [...files.values()].filter(f => f instanceof TFile),
          modify: async (file, data) => {
            if (self.modifyFails?.has(file.path)) throw Error('EACCES');
            modifies.push({ path: file.path, data }); texts.set(file.path, data);
          },
          on: (name, fn) => { events[name] = fn; return { name }; },
          delete: async file => { deletions.push(file.path); files.delete(file.path); texts.delete(file.path); }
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
      if (name === 'path') return path;
      if (name === 'child_process') return { execFile: (executable, args, settings, callback) => {
        copies.push({ executable, args, settings }); callback(options.copyError || null);
      } };
      assert.equal(name, 'obsidian');
      return {
        Plugin, ItemView, TFile, TFolder,
        Platform: options.platform || { isDesktopApp: false, isMacOS: false },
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
    tick: (ms = 5) => new Promise(resolve => setTimeout(resolve, ms)),
    PluginClass, plugin, notices, warnings, errors, creates, deletions, modifies, events, files, texts, copies,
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

const mac = { isDesktopApp: true, isMacOS: true };

test('macOS Copy file is offered for every file, including the pointer itself, never folders', () => {
  const h = load({ platform: mac });
  for (const name of ['note.md', 'image.png', 'paper.pdf', 'source.tex', 'no-extension']) {
    assert.deepEqual(captureMenu(h.menu(), new TFile(name)).map(i => i.title),
      ['Copy file', 'Create .goblink reference here']);
  }
  assert.deepEqual(captureMenu(h.menu(), new TFile('ref.goblink')).map(i => i.title), ['Copy file', 'Open referenced note']);
  assert.deepEqual(captureMenu(h.menu(), new TFolder('folder')).map(i => i.title), []);
  assert.equal(h.copies.length, 0, 'opening a menu never changes the clipboard');
});

test('Copy file passes a literal UTF-8 path separately to a static native pasteboard program', async () => {
  const h = load({ platform: mac });
  const name = 'A/é 中文 "quote" \'single\' $(touch unsafe)\nline.md';
  const file = h.add(new TFile(name), '# Unchanged');
  assert.equal(await captureMenu(h.menu(), file)[0].click(), true);
  assert.equal(h.copies.length, 1);
  const call = h.copies[0];
  assert.equal(call.executable, '/usr/bin/osascript');
  assert.deepEqual(Array.from(call.args.slice(0, 3)), ['-l', 'JavaScript', '-e']);
  assert.equal(call.args.length, 6);
  assert.equal(call.args[4], '--');
  assert.equal(call.args[5], '/synthetic/vault/' + name);
  assert.ok(!call.args[3].includes(name), 'filename is never interpolated into code');
  assert.match(call.args[3], /NSPasteboard\.generalPasteboard/);
  assert.match(call.args[3], /NSURL\.fileURLWithPath\(argv\[0\]\)/);
  assert.match(call.args[3], /writeObjects\(objects\)/);
  assert.ok(call.args[3].indexOf('checkResourceIsReachable') < call.args[3].indexOf('clearContents'));
  assert.doesNotMatch(call.args[3], /Application\(|System Events|setString|writeText/);
  assert.deepEqual(plain(call.settings), { timeout: 5000, maxBuffer: 16384 });
  assert.equal(call.settings.shell, undefined);
  assert.match(h.notices[0], /File copied/);
  assert.equal(h.texts.get(name), '# Unchanged');
  assert.equal(h.creates.length + h.modifies.length + h.deletions.length, 0);
});

test('Copy file uses a pointer file, not its resolved target or contents', async () => {
  const h = load({ platform: mac });
  h.add(new TFile('Target.md'), '# Target');
  const pointer = h.add(new TFile('R/ref.goblink'), h.PluginClass.formatReference('Target.md'));
  await captureMenu(h.menu(), pointer)[0].click();
  assert.equal(h.copies[0].args[5], '/synthetic/vault/R/ref.goblink');
  assert.equal(h.plugin.openedFile, undefined);
});

test('Copy file resolves an already-renamed file at click time and rejects stale deleted objects', async () => {
  const h = load({ platform: mac });
  const file = h.add(new TFile('Before.md'), '# note');
  const item = captureMenu(h.menu(), file)[0];
  h.files.delete(file.path); file.path = 'After.md'; h.files.set(file.path, file);
  await item.click();
  assert.equal(h.copies[0].args[5], '/synthetic/vault/After.md');
  h.files.delete(file.path);
  assert.equal(await item.click(), false);
  assert.equal(h.copies.length, 1);
});

test('Copy file is unavailable on other platforms and non-filesystem adapters', async () => {
  for (const options of [{}, { platform: { isDesktopApp: true, isMacOS: false } },
    { platform: { isDesktopApp: false, isMacOS: true } }, { platform: mac, noAdapter: true }]) {
    const h = load(options), file = h.add(new TFile('Note.md'));
    assert.ok(!captureMenu(h.menu(), file).some(i => i.title === 'Copy file'));
    assert.equal(await h.plugin.copyFile(file), false);
    assert.equal(h.copies.length, 0);
  }
});

test('Copy file rejects invalid/outside-vault paths before spawning any process', async () => {
  for (const name of ['../outside.md', '/tmp/outside.md', 'A/../../outside.md', 'bad\0name.md']) {
    const h = load({ platform: mac }), file = h.add(new TFile(name));
    assert.equal(await h.plugin.copyFile(file), false, JSON.stringify(name));
    assert.equal(h.copies.length, 0);
  }
  const h = load({ platform: mac, basePath: 'not-absolute' }), file = h.add(new TFile('Note.md'));
  assert.equal(await h.plugin.copyFile(file), false);
  assert.equal(h.copies.length, 0);
});

test('Copy file reports OS errors/timeouts without a misleading success or file writes', async () => {
  for (const error of [Error('EACCES'), Error('Timed out')]) {
    const h = load({ platform: mac, copyError: error }), file = h.add(new TFile('Note.md'), '# safe');
    assert.equal(await h.plugin.copyFile(file), false);
    assert.equal(h.copies.length, 1);
    assert.deepEqual(h.notices, ['Copy file: could not copy the file to the clipboard.']);
    assert.equal(h.texts.get(file.path), '# safe');
    assert.equal(h.creates.length + h.modifies.length + h.deletions.length, 0);
  }
});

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
  // The plugin adds no destructive action: native Delete on a pointer already
  // removes only that small file, never the linked note.
  const pointer = captureMenu(handler, new TFile('B/ref.goblink'));
  assert.deepEqual(list(pointer).map(i => i.title), ['Open referenced note']);
  assert.deepEqual(list(pointer).map(i => i.icon), ['arrow-up-right']);
});

test('clicking a reference opens the target note and offers no plugin delete action', async () => {
  const h = load(), P = h.PluginClass;
  const note = h.add(new TFile('A/real.md'), '# real');
  const pointer = h.add(new TFile('B/ref.goblink'), P.formatReference('A/real.md'));
  const items = captureMenu(h.menu(), pointer);
  assert.equal(items.length, 1);
  await items[0].click();
  assert.equal(h.plugin.openedFile, note);
  assert.equal(typeof h.plugin.deleteReference, 'undefined', 'no duplicate delete implementation');
  assert.equal(h.texts.get('A/real.md'), '# real');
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

test('retarget applies the longest matching move once and ignores unrelated pointers', () => {
  const { PluginClass } = load();
  const moves = [['A/B', 'X/Y'], ['A/B/C.md', 'Z/C.md']].sort((a, b) => b[0].length - a[0].length);
  assert.equal(PluginClass.retarget('A/B/C.md', moves), 'Z/C.md');
  assert.equal(PluginClass.retarget('A/B/other.md', moves), 'X/Y/other.md');
  assert.equal(PluginClass.retarget('A/Other.md', moves), null);
  assert.equal(PluginClass.retarget('A/B.md', moves), null);
  assert.equal(PluginClass.retarget('A/B/C.md', [['A', 'Q']]), 'Q/B/C.md');
  assert.equal(PluginClass.retarget('Elsewhere.md', []), null);
});

test('moving a note rewrites only the pointers that target it', async () => {
  const h = load(), P = h.PluginClass;
  const note = h.add(new TFile('A/real.md'), '# real');
  const other = h.add(new TFile('A/other.md'), '# other');
  h.add(new TFile('B/ref.goblink'), P.formatReference('A/real.md'));
  h.add(new TFile('B/keep.goblink'), P.formatReference('A/other.md'));
  h.add(new TFile('B/broken.goblink'), 'not json');

  // Obsidian delivers the already-updated file object plus its previous path.
  note.path = 'B/real.md';
  h.events.rename(note, 'A/real.md');
  assert.equal(h.modifies.length, 0, 'writes are debounced, never synchronous');
  await h.tick(200);

  assert.deepEqual(h.modifies.map(m => m.path), ['B/ref.goblink']);
  assert.deepEqual(plain(P.parseReference(h.texts.get('B/ref.goblink'))), { target: 'B/real.md' });
  assert.deepEqual(plain(P.parseReference(h.texts.get('B/keep.goblink'))), { target: 'A/other.md' });
  assert.equal(h.texts.get('B/broken.goblink'), 'not json', 'invalid pointers are left alone');
  assert.equal(h.notices.filter(n => /reference updated/.test(n)).length, 1);
});

test('a folder move retargets every nested pointer, and pointer moves are ignored', async () => {
  const h = load(), P = h.PluginClass;
  const folder = new TFolder('Old');
  h.add(folder);
  h.add(new TFile('Refs/a.goblink'), P.formatReference('Old/deep/a.md'));
  h.add(new TFile('Refs/b.goblink'), P.formatReference('Old/b.md'));
  h.add(new TFile('Refs/c.goblink'), P.formatReference('Elsewhere/c.md'));
  h.add(new TFile('Refs/d.goblink'), P.formatReference('Old/deep/a.md'));

  folder.path = 'New';
  h.events.rename(folder, 'Old');
  h.events.rename(h.files.get('Refs/d.goblink'), 'Refs/d.goblink'); // pointer itself moved
  await h.tick(200);

  assert.deepEqual(plain(P.parseReference(h.texts.get('Refs/a.goblink'))), { target: 'New/deep/a.md' });
  assert.deepEqual(plain(P.parseReference(h.texts.get('Refs/b.goblink'))), { target: 'New/b.md' });
  assert.deepEqual(plain(P.parseReference(h.texts.get('Refs/c.goblink'))), { target: 'Elsewhere/c.md' });
  assert.deepEqual(plain(P.parseReference(h.texts.get('Refs/d.goblink'))), { target: 'New/deep/a.md' });
  assert.equal(h.modifies.length, 3);
});

test('a failed rewrite is reported and leaves the other pointers updated', async () => {
  const h = load(), P = h.PluginClass;
  const note = h.add(new TFile('A/a.md'), '# a');
  h.add(new TFile('R/one.goblink'), P.formatReference('A/a.md'));
  h.add(new TFile('R/two.goblink'), P.formatReference('A/a.md'));
  h.plugin.modifyFails = new Set(['R/one.goblink']);
  note.path = 'B/a.md'; h.events.rename(note, 'A/a.md');
  await h.tick(200);
  assert.equal(h.modifies.length, 1);
  assert.deepEqual(plain(P.parseReference(h.texts.get('R/two.goblink'))), { target: 'B/a.md' });
  assert.match(h.notices.join(' '), /could not be updated/);
});
