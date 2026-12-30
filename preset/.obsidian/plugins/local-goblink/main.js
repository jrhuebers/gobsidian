'use strict';
/* .goblink reference files: a tiny JSON pointer in ANY folder that lists a note
   somewhere else in the vault without moving, copying or re-indexing it.
   Obsidian's indexer deliberately skips symlinks that point inside the vault
   (see docs/obsidian.md), so a filesystem symlink cannot appear in the file
   explorer. A registered file type can, while staying out of the note index:
   quick switcher, graph, backlinks, search and unresolved-link counts never
   see it as a note.
   Public plugin API: vault I/O, workspace file-menu/file-open and a registered
   ItemView. macOS Copy file uses the OS's public NSPasteboard/NSURL APIs via JXA.
   No DOM surgery, no native Obsidian patching. */
const { Plugin, ItemView, MarkdownView, Notice, normalizePath, Platform } = require('obsidian');

const EXTENSION = 'goblink';
const VIEW_TYPE = 'local-goblink';
const MAX_HOPS = 8;
const SCHEMA = 1;
const RENAME_DEBOUNCE = 120;

// A native file object, not clipboard text or the file's contents. Keep the
// program static; the path is a separate UTF-8 argument (never shell/script
// interpolation). No Finder/System Events, app activation or Automation access.
const COPY_FILE_SCRIPT = String.raw`
ObjC.import('AppKit');
function run(argv) {
  if (argv.length !== 1) throw new Error('Expected one file');
  var url = $.NSURL.fileURLWithPath(argv[0]);
  if (!url.checkResourceIsReachableAndReturnError(null)) throw new Error('File unavailable');
  var objects = $.NSArray.arrayWithObject(url);
  var pasteboard = $.NSPasteboard.generalPasteboard;
  pasteboard.clearContents;
  if (!pasteboard.writeObjects(objects)) throw new Error('Clipboard write failed');
}
`;

function isReference(file) {
  return !!file && typeof file === 'object' && typeof file.path === 'string' &&
    typeof file.extension === 'string' && file.extension.toLowerCase() === EXTENSION;
}
function formatReference(target) {
  return JSON.stringify({ version: SCHEMA, target }, null, 2) + '\n';
}
function parseReference(text) {
  if (typeof text !== 'string') return null;
  let value;
  try { value = JSON.parse(text); } catch (_) { return null; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.version !== SCHEMA || typeof value.target !== 'string') return null;
  const target = value.target.trim();
  if (!target || target.startsWith('/') || target.includes('\\')) return null;
  if (target.split('/').some(part => !part || part === '.' || part === '..')) return null;
  return { target };
}
// Apply recorded moves to one stored target. Returns the new path, or null when
// the pointer is unaffected. Longer source paths are applied first so a nested
// rename is not rewritten twice by its parent folder mapping.
function retarget(target, moves) {
  for (const [from, to] of moves) {
    if (target === from) return to;
    if (target.startsWith(from + '/')) return to + target.slice(from.length);
  }
  return null;
}
// Deterministic, collision-free sibling name: "Note.goblink", "Note 2.goblink", ...
function referencePath(folderPath, basename, exists) {
  const directory = !folderPath || folderPath === '/' ? '' : String(folderPath).replace(/\/+$/, '');
  const stem = String(basename || 'reference').replace(/\.goblink$/i, '');
  const candidate = suffix => (directory ? directory + '/' + suffix : suffix);
  for (let n = 1; ; n++) {
    const path = candidate(stem + (n === 1 ? '' : ' ' + n) + '.' + EXTENSION);
    if (!exists(path)) return path;
  }
}

class GoblinkView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.path = null;
    this.scheduled = false;
  }
  getViewType() { return VIEW_TYPE; }
  get api() { return this.plugin.app || this.app; }
  getDisplayText() {
    const file = this.path ? this.api.vault.getAbstractFileByPath(this.path) : null;
    return file && file.basename ? file.basename : 'Reference';
  }
  getIcon() { return 'file-symlink'; }
  // Obsidian opens the view (onOpen) BEFORE it delivers the file state, so the
  // redirect must be driven by setState as well; onOpen alone sees no path.
  async setState(state, result) {
    if (state && typeof state.file === 'string' && state.file !== this.path) {
      this.path = state.file;
      this.scheduled = false;
    }
    const base = typeof ItemView.prototype.setState === 'function'
      ? super.setState(state, result) : undefined;
    this.follow();
    return base;
  }
  async onOpen() { this.follow(); }
  // Deferred by one macrotask: the leaf is still inside setViewState here, and a
  // re-entrant openFile would be dropped by that guard. Never latches before a
  // path is known, and never schedules twice for the same file.
  follow() {
    if (this.scheduled || !this.path) return;
    this.scheduled = true;
    const view = this;
    setTimeout(() => { void view.redirect(); }, 0);
  }
  // Clicking the entry (or Cmd+clicking it into a new tab) opens this view in
  // that leaf; it then hands the leaf to the real note, so normal tab semantics
  // are preserved without touching the explorer's click handling.
  async redirect() {
    const file = this.path ? this.api.vault.getAbstractFileByPath(this.path) : null;
    if (!isReference(file)) { this.showUnresolved('This file is not a .goblink reference.'); return; }
    const resolved = await this.plugin.resolve(file);
    if (resolved.target && this.leaf?.openFile) {
      try { await this.leaf.openFile(resolved.target); return; }
      catch (error) {
        console.error('Local .goblink:', error);
        // Manual fallback: never leave the user with an unexplained blank pane.
        this.showUnresolved('The referenced note could not be opened automatically.', resolved.target, file);
        return;
      }
    }
    this.showUnresolved(this.plugin.describeFailure(resolved));
  }
  showUnresolved(message, target, file) {
    const content = this.contentEl;
    if (!content || typeof content.empty !== 'function') return;
    content.empty();
    content.createEl('p', { text: message });
    if (target && typeof content.createEl === 'function') {
      const button = content.createEl('button', { text: 'Open referenced note' });
      button.addEventListener?.('click', () => this.plugin.openReference(file));
    }
    content.createEl('p', { text: 'The reference itself can be deleted from the file explorer; the linked note is never touched.' });
  }
}

module.exports = class LocalGoblink extends Plugin {
  static get EXTENSION() { return EXTENSION; }
  static isReference = isReference;
  static formatReference = formatReference;
  static parseReference = parseReference;
  static referencePath = referencePath;
  static retarget = retarget;

  onload() {
    this.pendingRenames = new Map();
    this.renameTimer = null;
    this.registerView(VIEW_TYPE, leaf => new GoblinkView(leaf, this));
    try { this.registerExtensions([EXTENSION], VIEW_TYPE); }
    catch (error) {
      new Notice('Local .goblink: the .goblink extension is already owned by another plugin; references are unchanged.');
      console.warn('Local .goblink: extension registration failed', error);
    }
    // Keep pointers valid when their note (or a folder above it) is renamed or
    // moved inside the vault. Native links get this from alwaysUpdateLinks;
    // .goblink targets are plain JSON, so the plugin rewrites them explicitly.
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.queueRename(file, oldPath)));
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (!file || typeof file.path !== 'string' || typeof file.extension !== 'string') return;
      if (this.canCopyFile()) {
        menu.addItem(item => item.setTitle('Copy file').setIcon('copy')
          .onClick(() => this.copyFile(file)));
      }
      if (this.canCopyNoteSource(file)) {
        menu.addItem(item => item.setTitle('Copy note source').setIcon('file-text')
          .onClick(() => this.copyNoteSource(file)));
      }
      if (isReference(file)) {
        // Deleting the pointer is ordinary file deletion: it is a separate small
        // file, so the native menu already leaves the linked note untouched.
        menu.addItem(item => item.setTitle('Open referenced note').setIcon('arrow-up-right')
          .onClick(() => this.openReference(file)));
        return;
      }
      // No dialog: the pointer appears in the note's own folder, where you can
      // see and drag it to the folder that should also list the note.
      menu.addItem(item => item.setTitle('Create .goblink reference here').setIcon('file-symlink')
        .onClick(() => this.createReference(file)));
    }));
  }

  canCopyFile() {
    return !!(Platform?.isDesktopApp && Platform?.isMacOS &&
      typeof this.app.vault.adapter?.getBasePath === 'function');
  }

  async copyFile(file) {
    try {
      if (!this.canCopyFile() || !file || typeof file.path !== 'string' ||
          typeof file.extension !== 'string' ||
          this.app.vault.getAbstractFileByPath(file.path) !== file) throw new Error('File unavailable');
      const path = require('path');
      const base = this.app.vault.adapter.getBasePath();
      if (!path.isAbsolute(base) || path.isAbsolute(file.path) || file.path.includes('\0')) throw new Error('Invalid file path');
      // Resolve at click time, so an already-renamed file uses its current path.
      const fullPath = path.resolve(base, file.path), relative = path.relative(base, fullPath);
      if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('Outside vault');
      await new Promise((resolve, reject) => {
        require('child_process').execFile('/usr/bin/osascript',
          ['-l', 'JavaScript', '-e', COPY_FILE_SCRIPT, '--', fullPath],
          { timeout: 5000, maxBuffer: 16384 }, error => error ? reject(error) : resolve());
      });
      new Notice('File copied — paste it into Finder or another app that accepts files.');
      return true;
    } catch (error) {
      new Notice('Copy file: could not copy the file to the clipboard.');
      console.error('Local .goblink: Copy file failed', error);
      return false;
    }
  }

  canCopyNoteSource(file) {
    return !!(file && typeof file.extension === 'string' &&
      file.extension.toLowerCase() === 'md' &&
      typeof globalThis.navigator?.clipboard?.writeText === 'function');
  }

  async copyNoteSource(file) {
    try {
      if (!this.canCopyNoteSource(file) ||
          this.app.vault.getAbstractFileByPath(file.path) !== file) throw new Error('Note unavailable');
      const workspace = this.app.workspace;
      const active = workspace.getActiveViewOfType(MarkdownView);
      const views = [active, ...workspace.getLeavesOfType('markdown').map(leaf => leaf.view)];
      // A matching editing view contains pending edits. Never use a preview's
      // possibly stale editor, another note, the selection, or rendered HTML.
      const view = views.find(view => view instanceof MarkdownView && view.file === file &&
        view.getMode() === 'source' && typeof view.editor?.getValue === 'function');
      const source = view ? view.editor.getValue() : await this.app.vault.read(file);
      if (typeof source !== 'string' || !this.canCopyNoteSource(file) ||
          this.app.vault.getAbstractFileByPath(file.path) !== file) throw new Error('Note unavailable');
      await globalThis.navigator.clipboard.writeText(source);
      new Notice('Note source copied.');
      return true;
    } catch (_) {
      new Notice('Copy note source: could not copy the note to the clipboard.');
      // Do not log research text or raw clipboard-error payloads.
      console.warn('Local .goblink: Copy note source failed.');
      return false;
    }
  }

  queueRename(file, oldPath) {
    if (!file || typeof file.path !== 'string' || typeof oldPath !== 'string') return;
    if (file.path === oldPath || isReference(file)) return; // A pointer moving is not a target change.
    this.pendingRenames.set(oldPath, file.path);
    if (this.renameTimer) return;
    this.renameTimer = setTimeout(() => {
      this.renameTimer = null;
      void this.flushRenames();
    }, RENAME_DEBOUNCE);
  }

  async flushRenames() {
    const moves = [...this.pendingRenames.entries()].sort((a, b) => b[0].length - a[0].length);
    this.pendingRenames.clear();
    if (!moves.length) return 0;
    let updated = 0, failed = 0;
    for (const pointer of this.app.vault.getFiles().filter(isReference)) {
      let text;
      try { text = await this.app.vault.read(pointer); }
      catch (_) { continue; }
      const parsed = parseReference(text);
      if (!parsed) continue;
      const next = retarget(parsed.target, moves);
      if (!next || next === parsed.target) continue;
      try {
        await this.app.vault.modify(pointer, formatReference(next));
        updated++;
      } catch (error) {
        failed++;
        console.error('Local .goblink: could not update ' + pointer.path, error);
      }
    }
    if (updated) new Notice(updated === 1 ? '1 reference updated for the moved note.' : updated + ' references updated for the moved notes.');
    if (failed) new Notice('Local .goblink: ' + failed + ' reference(s) could not be updated.');
    return updated;
  }

  // `folderPath` is only used by tests/tools; the menu always uses the source
  // file's own folder.
  async createReference(file, folderPath = file.path.split('/').slice(0, -1).join('/')) {
    try {
      const path = normalizePath(referencePath(folderPath, file.basename,
        candidate => !!this.app.vault.getAbstractFileByPath(candidate)));
      const created = await this.app.vault.create(path, formatReference(file.path));
      new Notice('Reference created: ' + path + ' — drag it to another folder to list the note there.');
      return created;
    } catch (error) {
      new Notice('Local .goblink: could not create the reference.');
      console.error('Local .goblink:', error);
      return null;
    }
  }

  async openReference(file) {
    const resolved = await this.resolve(file);
    if (!resolved.target) { new Notice('Local .goblink: ' + this.describeFailure(resolved)); return null; }
    await this.app.workspace.getLeaf(false).openFile(resolved.target);
    return resolved.target;
  }

  async resolve(start) {
    const seen = new Set();
    let current = start;
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      if (!current || seen.has(current.path)) return { failure: 'loop' };
      seen.add(current.path);
      let text;
      try { text = await this.app.vault.read(current); }
      catch (_) { return { failure: 'unreadable' }; }
      const parsed = parseReference(text);
      if (!parsed) return { failure: 'invalid' };
      const next = this.app.vault.getAbstractFileByPath(parsed.target);
      if (!next || typeof next.path !== 'string') return { failure: 'missing', missing: parsed.target };
      if (!isReference(next)) return { target: next };
      current = next;
    }
    return { failure: 'loop' };
  }

  describeFailure(resolved) {
    if (resolved?.failure === 'missing') return 'The referenced note no longer exists (' + resolved.missing + ').';
    if (resolved?.failure === 'loop') return 'These references point at each other in a loop.';
    if (resolved?.failure === 'unreadable') return 'The reference file could not be read.';
    return 'This reference does not contain a valid target note.';
  }
};
