/* Original local plugin: public Obsidian APIs only; no build step or dependencies. */
const { Plugin, TextFileView, Notice } = require('obsidian');

const VIEW_TYPE = 'local-source-editor';
const EXTENSIONS = ['cls', 'sty', 'tex', 'bib'];
const normalize = (text) => text.replace(/\r\n?|\n/g, '\n');

// Textarea offsets are UTF-16 offsets with every line separator represented by LF.
function rawOffset(raw, normalizedOffset) {
  let rawIndex = 0;
  for (let index = 0; index < normalizedOffset; index++, rawIndex++) {
    if (raw[rawIndex] === '\r' && raw[rawIndex + 1] === '\n') rawIndex++;
  }
  return rawIndex;
}

class SourceDocument {
  constructor(raw = '') { this.load(raw); }

  load(raw) {
    this.raw = this.originalRaw = raw;
    this.normalized = this.originalNormalized = normalize(raw);
    this.eol = (raw.match(/\r\n|\r|\n/) || ['\n'])[0];
  }

  update(text) {
    const next = normalize(text);
    if (next === this.normalized) return false;
    if (next === this.originalNormalized) {
      // Native undo back to the loaded text must recover even mixed separators.
      this.raw = this.originalRaw;
    } else {
      let start = 0;
      while (start < this.normalized.length && start < next.length &&
             this.normalized[start] === next[start]) start++;
      let oldEnd = this.normalized.length;
      let newEnd = next.length;
      while (oldEnd > start && newEnd > start &&
             this.normalized[oldEnd - 1] === next[newEnd - 1]) { oldEnd--; newEnd--; }
      const pieces = [this.raw.slice(0, rawOffset(this.raw, start)),
        next.slice(start, newEnd).replace(/\n/g, this.eol),
        this.raw.slice(rawOffset(this.raw, oldEnd))];
      this.raw = pieces.reduce((left, right) => {
        // A deleted middle can bring lone CR and LF together. Keep two
        // logical separators rather than accidentally turning them into one.
        if (left.endsWith('\r') && right.startsWith('\n')) left += '\n';
        return left + right;
      }, '');
    }
    this.normalized = next;
    return true;
  }
}

class SourceView extends TextFileView {
  constructor(leaf) {
    super(leaf);
    this.document = new SourceDocument();
    this.contentEl.classList.add('local-source-editor-view');
    this.replaceEditor();
    // Do not clear here: the base view must still be able to save on unload.
    this.register(() => this.removeEditorListeners());
  }

  canAcceptExtension(extension) { return EXTENSIONS.includes(extension.toLowerCase()); }
  getViewType() { return VIEW_TYPE; }
  getIcon() { return 'file-code'; }
  getDisplayText() { return this.file ? this.file.name : 'Source editor'; }

  removeEditorListeners() {
    if (!this.textarea) return;
    this.textarea.removeEventListener('input', this.onInput);
    this.textarea.removeEventListener('keydown', this.onKeyDown);
  }

  replaceEditor() {
    this.removeEditorListeners();
    if (this.textarea) this.textarea.remove();
    const editor = this.contentEl.ownerDocument.createElement('textarea');
    editor.className = 'local-source-editor-textarea';
    editor.setAttribute('aria-label', 'Plain text source editor');
    editor.setAttribute('spellcheck', 'false');
    editor.setAttribute('autocomplete', 'off');
    editor.setAttribute('autocorrect', 'off');
    editor.setAttribute('autocapitalize', 'off');
    editor.setAttribute('wrap', 'off');
    this.textarea = editor;
    this.onInput = () => {
      if (this.document.update(editor.value)) this.requestSave();
    };
    this.onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey &&
          !event.isComposing && event.key.toLowerCase() === 's') {
        event.preventDefault();
        event.stopPropagation();
        this.requestSave();
      }
    };
    editor.addEventListener('input', this.onInput);
    editor.addEventListener('keydown', this.onKeyDown);
    this.contentEl.appendChild(editor);
  }

  getViewData() { return this.document.raw; }

  setViewData(data, clear) {
    if (clear) this.clear();
    this.document.load(data);
    const editor = this.textarea;
    const next = this.document.normalized;
    if (editor.value === next) return;
    const { selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = editor;
    editor.value = next;
    if (!clear) {
      editor.setSelectionRange(Math.min(selectionStart, next.length),
        Math.min(selectionEnd, next.length), selectionDirection);
      editor.scrollTop = scrollTop;
      editor.scrollLeft = scrollLeft;
    }
  }

  clear() {
    this.document.load('');
    // A fresh native control resets the previous file's undo/redo history.
    this.replaceEditor();
  }
}

module.exports = class LocalSourceEditor extends Plugin {
  onload() {
    this.registerView(VIEW_TYPE, (leaf) => new SourceView(leaf));
    const eligible = (file) => file && typeof file.extension === 'string' &&
      EXTENSIONS.includes(file.extension.toLowerCase());
    const open = (file) => this.app.workspace.getLeaf(false).setViewState({
      type: VIEW_TYPE, state: { file: file.path }
    });
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (eligible(file)) menu.addItem((item) => item.setTitle('Edit source')
        .setIcon('file-code').onClick(() => open(file)));
    }));
    this.addCommand({
      id: 'edit-active-source-file',
      name: 'Edit active source file',
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!eligible(file)) return false;
        if (!checking) open(file);
        return true;
      }
    });
    for (const extension of EXTENSIONS) {
      try {
        this.registerExtensions([extension], VIEW_TYPE);
      } catch (error) {
        new Notice(`Local source editor: could not register .${extension}; its existing handler is unchanged. Use Edit source. For Loupe .tex ownership: disable Loupe, enable Local source editor, then re-enable Loupe.`);
        console.warn(`Local source editor: .${extension} registration failed`, error);
      }
    }
  }
};
