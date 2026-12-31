'use strict';
const { MarkdownView, MarkdownRenderChild } = require('obsidian');
const { project, canonicalize } = require('./source-map.cjs');
const { FOREIGN, normalize, elementOf, excludedPoint, comparePoints, domProjection, equalProjection, boundary, position } = require('./dom-map.cjs');

const MAX_DOCUMENT = 2 * 1024 * 1024;
class SelectionBridge {
  constructor(app) {
    this.app = app;
    this.contexts = new WeakMap();
    this.rawMath = new WeakMap();
    this.records = new Map();
    this.documents = new Map();
    this.stopped = false;
  }
  track(root, context) {
    if (this.stopped) return;
    this.contexts.set(root, context); // Coordinate-less embeds are boundaries too.
    if (typeof context.addChild === 'function') {
      const child = new MarkdownRenderChild(root);
      child.register(() => { if (this.contexts.get(root) === context) this.contexts.delete(root); });
      context.addChild(child);
    }
    const nodes = [...root.querySelectorAll('.math')];
    if (root.matches('.math')) nodes.unshift(root);
    for (const node of nodes) if (!node.classList.contains('is-loaded')) this.rawMath.set(node, normalize(node.textContent));
  }
  contextFor(node, offset, end) {
    let current = elementOf(node);
    while (current) {
      const context = this.contexts.get(current);
      if (context) return { root: current, context };
      current = current.parentElement;
    }
    // Browser selections can end at an element child boundary rather than a
    // text node. Descend only that boundary child, never search other sections.
    current = node?.nodeType === 1 ? node.childNodes[end ? offset - 1 : offset] : null;
    while (current) {
      const context = this.contexts.get(current);
      if (context) return { root: current, context };
      current = end ? current.lastChild : current.firstChild;
    }
    return null;
  }
  previewFor(record, selection) {
    if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return null;
    const a = elementOf(selection.anchorNode), b = elementOf(selection.focusNode);
    const preview = a?.closest('.markdown-preview-view');
    const native = record.view.contentEl.querySelector('.markdown-reading-view .markdown-preview-view');
    return preview && preview === native && b?.closest('.markdown-preview-view') === preview ? preview : null;
  }
  live(record, pending = record.pending) {
    const selection = record.doc.getSelection();
    if (!pending || !this.previewFor(record, selection)) return false;
    const range = selection.getRangeAt(0), saved = pending.dom;
    return range.startContainer === saved.startNode && range.startOffset === saved.startOffset &&
      range.endContainer === saved.endNode && range.endOffset === saved.endOffset;
  }
  cancel(record) {
    record.pending = null;
    if (record.frame !== null) record.win.cancelAnimationFrame(record.frame);
    if (record.timer !== null) record.win.clearTimeout(record.timer);
    record.frame = record.timer = null;
  }
  refresh(activeChanged = false) {
    if (this.stopped) return;
    const leaves = this.app.workspace.getLeavesOfType('markdown'), seen = new Set(), docs = new Set();
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    for (const leaf of leaves) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView) || !view.contentEl?.ownerDocument) continue;
      seen.add(view);
      let record = this.records.get(view);
      if (!record) {
        const doc = view.contentEl.ownerDocument, win = doc.defaultView;
        if (!win?.MutationObserver || !win.requestAnimationFrame) continue;
        record = { view, doc, win, mode: view.getMode(), pending: null, frame: null, timer: null };
        record.observer = new win.MutationObserver(() => this.check(record));
        // Observe the existing mode signal; do not wrap/replace native handlers.
        record.observer.observe(view.containerEl, { attributes: true, attributeFilter: ['data-mode'] });
        this.records.set(view, record);
      }
      docs.add(record.doc);
      if (activeChanged && active !== view) this.cancel(record);
      this.check(record);
    }
    for (const [view, record] of this.records) if (!seen.has(view)) {
      this.cancel(record); record.observer.disconnect(); this.records.delete(view);
    }
    for (const doc of docs) if (!this.documents.has(doc)) this.listen(doc);
    for (const [doc, entry] of this.documents) if (!docs.has(doc)) {
      entry.dispose(); this.documents.delete(doc);
    }
  }
  listen(doc) {
    const win = doc.defaultView, entry = { frame: null };
    const selection = () => {
      if (entry.frame !== null) return;
      entry.frame = win.requestAnimationFrame(() => { entry.frame = null; this.capture(doc); });
    };
    const gesture = event => this.gesture(doc, event);
    doc.addEventListener('selectionchange', selection);
    for (const type of ['pointerdown', 'keydown', 'beforeinput']) doc.addEventListener(type, gesture, true);
    entry.dispose = () => {
      if (entry.frame !== null) win.cancelAnimationFrame(entry.frame);
      doc.removeEventListener('selectionchange', selection);
      for (const type of ['pointerdown', 'keydown', 'beforeinput']) doc.removeEventListener(type, gesture, true);
    };
    this.documents.set(doc, entry);
  }
  capture(doc) {
    if (this.stopped) return;
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    for (const record of this.records.values()) {
      if (record.doc !== doc || record.view.getMode() !== 'preview') continue;
      const selection = doc.getSelection();
      if (record.view !== active || !this.previewFor(record, selection)) {
        if (!record.pending || Date.now() >= record.pending.armedUntil) this.cancel(record);
        continue;
      }
      const pending = this.resolve(record, selection);
      this.cancel(record);
      record.pending = pending;
    }
  }
  gesture(doc, event) {
    if (this.stopped) return;
    for (const record of this.records.values()) if (record.doc === doc && record.view.getMode() === 'source') this.cancel(record);
    const active = this.app.workspace.getActiveViewOfType(MarkdownView), record = this.records.get(active);
    if (!record || record.doc !== doc || active.getMode() !== 'preview') return;
    const selection = doc.getSelection(), preview = this.previewFor(record, selection);
    if (!preview || (event.type === 'pointerdown' && event.button === 0 && preview.contains(event.target))) {
      this.cancel(record); return;
    }
    // Capture synchronously before a toolbar click can collapse the DOM range.
    this.capture(doc);
    const pending = record.pending;
    if (!pending) return;
    pending.armedUntil = Date.now() + 2000;
    record.timer = record.win.setTimeout(() => {
      record.timer = null;
      if (record.pending === pending) {
        pending.armedUntil = 0;
        if (!this.live(record, pending)) this.cancel(record);
      }
    }, 2000);
  }
  resolve(record, selection) {
    try {
      const range = selection.getRangeAt(0), doc = record.doc;
      if (excludedPoint(range.startContainer) || excludedPoint(range.endContainer)) return null;
      const preview = this.previewFor(record, selection);
      if (!preview) return null;
      for (const foreign of preview.querySelectorAll(FOREIGN + ',.callout-title')) if (range.intersectsNode(foreign)) return null;
      const start = this.contextFor(range.startContainer, range.startOffset, false);
      const end = this.contextFor(range.endContainer, range.endOffset, true);
      if (!start || !end || typeof start.context.docId !== 'string' || start.context.docId !== end.context.docId) return null;
      const file = record.view.file;
      if (!file || start.context.sourcePath !== file.path || end.context.sourcePath !== file.path ||
          this.app.vault.getAbstractFileByPath(file.path) !== file) return null;
      const first = start.context.getSectionInfo(start.root), last = end.context.getSectionInfo(end.root);
      if (!first || !last || typeof first.text !== 'string' || first.text.length > MAX_DOCUMENT || first.text !== last.text) return null;
      const text = normalize(first.text), lines = text.split('\n'), offsets = [0];
      for (const line of lines) offsets.push(offsets.at(-1) + line.length + 1);
      const decode = entity => { const el = doc.createElement('textarea'); el.innerHTML = entity; return el.value; };
      const valid = info => Number.isInteger(info.lineStart) && Number.isInteger(info.lineEnd) && info.lineStart >= 0 && info.lineEnd >= info.lineStart && info.lineEnd < lines.length;
      if (!valid(first) || !valid(last) || first.lineStart > last.lineStart || first.lineEnd > last.lineEnd) return null;
      let root = start.root, clip = null;
      if (root !== end.root) {
        clip = doc.createRange(); clip.setStartBefore(root); clip.setEndAfter(end.root);
        root = elementOf(clip.commonAncestorContainer);
        if (!preview.contains(root)) return null;
      }
      const sourceStart = offsets[first.lineStart], sourceEnd = Math.min(text.length, offsets[last.lineEnd + 1]);
      const parsed = project(text.slice(sourceStart, sourceEnd), sourceStart, decode);
      if (!parsed) return null;
      const owns = node => {
        const owner = this.contextFor(node, 0, false)?.context;
        return !owner || (owner.docId === start.context.docId && owner.sourcePath === start.context.sourcePath);
      };
      // Validate the ENTIRE selected block interval, including intervening
      // sections/output, not just two endpoints that happen to match.
      const dom = domProjection(root, this.rawMath, owns, clip), source = canonicalize(parsed.units);
      if (!equalProjection(source, dom)) return null;
      const from = boundary(doc, dom, source, { node: range.startContainer, offset: range.startOffset }, false);
      const to = boundary(doc, dom, source, { node: range.endContainer, offset: range.endOffset }, true);
      if (from === null || to === null || from >= to) return null;
      const backward = comparePoints(doc, { node: selection.anchorNode, offset: selection.anchorOffset }, { node: selection.focusNode, offset: selection.focusOffset }) > 0;
      return { file, text, from, to, anchor: position(text, backward ? to : from), head: position(text, backward ? from : to), armedUntil: 0,
        dom: { startNode: range.startContainer, startOffset: range.startOffset, endNode: range.endContainer, endOffset: range.endOffset } };
    } catch (_) { return null; } // Unsupported renderers/coordinates never guess.
  }
  check(record) {
    if (this.stopped) return;
    const mode = record.view.getMode(), previous = record.mode;
    record.mode = mode;
    if (record.pending && record.view.file !== record.pending.file) { this.cancel(record); return; }
    if (mode === 'preview') return;
    if (mode !== 'source' || previous !== 'preview' || !record.pending) return;
    const pending = record.pending;
    if (Date.now() >= pending.armedUntil && !this.live(record, pending)) { this.cancel(record); return; }
    pending.deadline = Date.now() + 1000;
    pending.frames = pending.stable = 0;
    const ready = () => {
      record.frame = null;
      let again = false;
      try {
        const view = record.view, editor = view.editor;
        if (this.stopped || Date.now() >= pending.deadline || record.pending !== pending || view.getMode() !== 'source' || view.file !== pending.file ||
            this.app.workspace.getActiveViewOfType(MarkdownView) !== view || !record.doc.hasFocus() ||
            this.app.vault.getAbstractFileByPath(pending.file.path) !== pending.file) return;
        const matches = editor && normalize(editor.getValue()) === pending.text;
        if (!matches && pending.stable) return; // A ready document changed.
        pending.stable = matches ? pending.stable + 1 : 0;
        // Bounded readiness only: two matching frames, <=60 frames/one second.
        // Never reselect or correct scroll after the single application.
        if (pending.stable < 2) {
          again = ++pending.frames < 60 && Date.now() < pending.deadline;
          return;
        }
        editor.setSelection(pending.anchor, pending.head);
        editor.scrollIntoView({ from: position(pending.text, pending.from), to: position(pending.text, pending.to) }, true);
      } catch (_) { /* A closed/unready public editor leaves native behaviour alone. */ }
      finally {
        if (again) record.frame = record.win.requestAnimationFrame(ready);
        else this.cancel(record);
      }
    };
    record.frame = record.win.requestAnimationFrame(ready);
  }
  editorChanged(editor, info) {
    for (const record of this.records.values()) {
      const pending = record.pending;
      if (!pending || pending.file !== info?.file) continue;
      // Initial native editor population can emit a change before readiness.
      // User input is independently cancelled in capture-phase DOM listeners.
      if (info === record.view && record.view.getMode() === 'source' && !pending.stable) continue;
      try { if (normalize(editor.getValue()) !== pending.text) this.cancel(record); }
      catch (_) { this.cancel(record); }
    }
  }
  invalidate(file) {
    for (const record of this.records.values()) {
      const target = record.pending?.file;
      if (target && (target === file || (file?.path && target.path.startsWith(file.path + '/')))) this.cancel(record);
    }
  }
  destroy() {
    this.stopped = true;
    for (const record of this.records.values()) { this.cancel(record); record.observer.disconnect(); }
    for (const entry of this.documents.values()) entry.dispose();
    this.records.clear(); this.documents.clear();
    this.contexts = new WeakMap(); this.rawMath = new WeakMap();
  }
}
module.exports = { SelectionBridge };
