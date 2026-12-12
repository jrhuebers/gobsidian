/* Original local heading-number helper; local modules bundled by build.cjs. */
const { parseDocument, stripMarker, numberHeading, headingDisabled } = require('./model.cjs');
const { decorateDashes, restoreDashes } = require('./typography.cjs');
const { buildPdfLayout } = require('./pdf.cjs');
const { installMarginDialogBridge } = require('./margins.cjs');
const { Plugin, MarkdownRenderChild, Modal, Setting, apiVersion, Notice, loadPdfJs, editorLivePreviewField, editorInfoField, parseLinktext, resolveSubpath } = require('obsidian');
const { ViewPlugin, Decoration, WidgetType, EditorView } = require('@codemirror/view');
const { Prec } = require('@codemirror/state');
const HEADINGS = 'h1,h2,h3,h4,h5,h6';
const ATTRIBUTE = /(?:^|\s+)\{(?:-|\.unnumbered)\}\s*$/;
const cleanTitle = title => stripMarker(title).title;

class NumberWidget extends WidgetType {
  constructor(number, level) { super(); this.number = number; this.level = level; }
  eq(other) { return this.number === other.number && this.level === other.level; }
  toDOM(view) {
    const span = view.dom.ownerDocument.createElement('span');
    span.className = 'custom-heading-decorator preview-custom-heading-decorator before-heading-decorator';
    span.dataset.decoratorLevel = String(this.level);
    span.dataset.decoratorOpacity = '100%';
    span.dataset.localHeadingNumber = '';
    span.setAttribute('aria-hidden', 'true');
    span.textContent = this.number;
    return span;
  }
  ignoreEvent() { return true; }
}

function editorDecorations(state, model) {
  if (!state.field(editorLivePreviewField, false)) return Decoration.none;
  const ranges = [];
  for (const h of model.headings) {
    if (h.number) ranges.push(Decoration.widget({ widget: new NumberWidget(h.number, h.level), side: -1 }).range(h.from));
    if (h.unnumbered && h.markerFrom != null) {
      const line = state.doc.line(h.line + 1);
      const editing = state.selection.ranges.some(r => r.from <= line.to && r.to >= line.from);
      if (!editing) ranges.push(Decoration.replace({}).range(h.markerFrom, h.markerTo));
    }
  }
  return Decoration.set(ranges, true);
}

function restore(record) {
  if (record.pdfCleanup) { record.pdfCleanup(); record.pdfCleanup = null; }
  restoreDashes(record.dashEdits || []);
  const unchanged = heading => {
    if (record.isPrint) return true;
    const saved = record.sourceLines?.get(heading);
    if (!saved) return false;
    try {
      const info = record.context.getSectionInfo(heading);
      return !!info && info.text.split('\n').slice(info.lineStart, info.lineStart + saved.count).join('\n') === saved.text;
    } catch (_) { return false; }
  };
  for (const { node, before, after, heading } of record.textEdits) {
    if (unchanged(heading) && node.data === after) node.data = before;
  }
  for (const { node, before, after } of record.attributes) {
    if (unchanged(node) && node.getAttribute('data-heading') === after) {
      if (before === null) node.removeAttribute('data-heading');
      else node.setAttribute('data-heading', before);
    }
  }
  record.textEdits = []; record.attributes = [];
  record.element.querySelectorAll('[data-local-heading-number]').forEach(n => { if (owns(record.element, n)) n.remove(); });
}
function owns(root, node) {
  return root.closest('.markdown-embed-content') === node.closest('.markdown-embed-content');
}
function tailText(heading) {
  const walker = heading.ownerDocument.createTreeWalker(heading, 4);
  let node, tail;
  while ((node = walker.nextNode())) {
    if (!node.parentElement.closest('code,.math,mjx-container,.custom-heading-decorator,.heading-collapse-indicator') && node.data.trim()) tail = node;
  }
  return tail;
}
function stripRenderedMarker(heading, record) {
  const tail = tailText(heading);
  if (!tail || !ATTRIBUTE.test(tail.data)) return;
  const before = tail.data, after = before.replace(ATTRIBUTE, '');
  tail.data = after; record.textEdits.push({ node: tail, before, after, heading });
}

module.exports = class LocalHeadingNumbers extends Plugin {
  onload() {
    this.stopped = false;
    this.records = new Set(); this.models = new Map(); this.outlineObservers = new Map(); this.outlineEdits = new Map();
    this.printTitles = new WeakMap();
    this.previewObservers = new Map(); this.pendingPaths = new Set(); this.refreshQueued = false;
    this.registerMarkdownPostProcessor((element, context) => {
      const record = { element, context, textEdits: [], attributes: [], dashEdits: [], isPrint: element.matches('.print > .markdown-preview-view') };
      const click = event => this.followCleanLink(event, context.sourcePath, element);
      record.click = click;
      element.addEventListener('click', click, true);
      this.records.add(record);
      const plugin = this;
      class HeadingChild extends MarkdownRenderChild {
        onunload() {
          restore(record); element.removeEventListener('click', click, true);
          plugin.records.delete(record);
          plugin.releasePreview(record.previewContainer);
          if (![...plugin.records].some(r => r.context.sourcePath === context.sourcePath)) plugin.models.delete(context.sourcePath);
        }
      }
      context.addChild(new HeadingChild(element));
      if (record.isPrint) return this.decoratePrint(record);
      this.decorate(record);
      this.watchPreview(record);
      this.scheduleRefresh(context.sourcePath);
    }, 100);
    this.registerEvent(this.app.metadataCache.on('changed', file => {
      this.models.delete(file.path);
      for (const record of this.records) if (record.context.sourcePath === file.path && !record.isPrint) this.decorate(record);
      this.scheduleRefresh(file.path);
      this.refreshOutlines();
    }));
    this.registerEvent(this.app.workspace.on('layout-change', () => this.refreshOutlines()));
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.refreshOutlines()));
    this.app.workspace.onLayoutReady(() => { if (!this.stopped) this.refreshOutlines(); });
    this.registerEditorExtension(ViewPlugin.fromClass(class {
      constructor(view) { this.doc = view.state.doc; this.model = parseDocument(this.doc.toString()); this.decorations = editorDecorations(view.state, this.model); }
      update(update) {
        if (update.docChanged) { this.doc = update.state.doc; this.model = parseDocument(this.doc.toString()); }
        if (update.docChanged || update.selectionSet || update.viewportChanged || update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false)) {
          this.decorations = editorDecorations(update.state, this.model);
        }
      }
    }, { decorations: value => value.decorations }));
    const owner = this;
    this.registerEditorExtension(Prec.highest(EditorView.domEventHandlers({
      click(event, view) { return owner.followEditorLink(event, view); }
    })));
    this.marginReady = this.initializePdfMargins();
  }
  async initializePdfMargins() {
    if (!Modal || !Setting) return; // Isolated/non-desktop API fixtures.
    const warn = message => { console.warn(message); if (Notice) new Notice(message, 10000); };
    let data;
    try { data = await this.loadData(); }
    catch (_) { warn('Exact PDF margin preferences could not be read; the native dialog is unchanged.'); return; }
    if (this.stopped) return;
    if (data != null && (typeof data !== 'object' || Array.isArray(data))) {
      warn('Unexpected PDF margin preference data; review rather than overwrite it.'); return;
    }
    this.marginData = data || {}; this.marginSave = Promise.resolve();
    this.marginBridge = installMarginDialogBridge({ Modal, Setting }, {
      app: this.app, appVersion: apiVersion, warn,
      getPreferences: () => this.marginData.pdfMargins,
      onPreferences: preferences => {
        // Only an explicit validated Export click writes our own preferences.
        // Preserve unrelated plugin keys and serialize saves, never native PDF settings.
        const snapshot = { ...this.marginData, pdfMargins: { ...preferences } };
        this.marginData = snapshot;
        this.marginSave = this.marginSave.then(() => this.saveData(snapshot)).catch(() => warn('Exact PDF margin preferences could not be saved.'));
      }
    });
    if (!this.marginBridge.installed) warn('Exact PDF dialog controls are unavailable (' + this.marginBridge.reason + '; running Obsidian ' + String(apiVersion) + '); native presets remain available.');
  }
  scheduleRefresh(path) {
    if (this.stopped) return;
    this.pendingPaths.add(path);
    if (this.refreshQueued) return;
    this.refreshQueued = true;
    // A new section's postprocessor runs after parsing, but unchanged sections
    // retain their DOM and never run postprocessors again. Reconcile those
    // siblings after the native render stack has updated all public positions.
    Promise.resolve().then(() => {
      this.refreshQueued = false;
      const paths = new Set(this.pendingPaths); this.pendingPaths.clear();
      if (this.stopped) return;
      for (const r of this.records) if (!r.isPrint && paths.has(r.context.sourcePath)) this.decorate(r);
    });
  }
  watchPreview(record) {
    const container = record.context.containerEl;
    const Observer = container?.ownerDocument?.defaultView?.MutationObserver;
    if (!Observer) return;
    record.previewContainer = container;
    if (this.previewObservers.has(container)) return;
    const observer = new Observer(mutations => {
      const external = mutations.some(m => {
        const target = m.target.nodeType === 3 ? m.target.parentElement : m.target;
        if (target?.closest?.('[data-local-heading-number]')) return false;
        if (m.type === 'attributes') return true; // Native virtual-spacer sizing.
        return [...m.addedNodes, ...m.removedNodes].some(n => n.dataset?.localHeadingNumber === undefined);
      });
      if (!external || this.stopped) return;
      // A reused-only native render may have no new postprocessor at all.
      for (const r of this.records) if (r.previewContainer === container) this.scheduleRefresh(r.context.sourcePath);
    });
    observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    this.previewObservers.set(container, observer);
  }
  releasePreview(container) {
    if (!container || [...this.records].some(r => r.previewContainer === container)) return;
    this.previewObservers.get(container)?.disconnect(); this.previewObservers.delete(container);
  }
  model(path, text) {
    let cached = this.models.get(path);
    if (!cached || cached.text !== text) { cached = { text, model: parseDocument(text) }; this.models.set(path, cached); }
    return cached.model;
  }
  decorate(record) {
    const { element, context } = record;
    // Obsidian postprocesses progressive-render sections before DOM attachment.
    // Its public context can resolve those detached sections; connectivity is
    // not a validity check. Missing source coordinates below still fail closed.
    if (this.stopped) return;
    const headings = [...(element.matches(HEADINGS) ? [element] : []), ...element.querySelectorAll(HEADINGS)].filter(h => owns(element, h));
    const jobs = [];
    for (const heading of headings) {
      let section;
      try { section = context.getSectionInfo(heading); } catch (_) { continue; }
      if (!section || typeof section.text !== 'string') continue;
      const model = this.model(context.sourcePath, section.text);
      const level = Number(heading.tagName.slice(1));
      const candidates = model.headings.filter(h => h.level === level && h.line >= section.lineStart && h.line <= section.lineEnd);
      const h = candidates.find(h => h.line === section.lineStart);
      if (h) jobs.push({ heading, h, sourceText: section.text });
    }
    if (!jobs.length) { this.typography(record); return; } // Never guess heading numbers.
    const sourceLines = new Map(jobs.map(({ heading, h, sourceText }) => [heading, {
      text: sourceText.split('\n').slice(h.line, h.endLine + 1).join('\n'), count: h.endLine - h.line + 1
    }]));
    const fingerprint = JSON.stringify(jobs.map(({ h }) => [h.level, h.number, h.rawTitle]));
    const intact = record.fingerprint === fingerprint && jobs.every(({ heading, h }, index) => {
      if (record.headingNodes[index] !== heading) return false;
      const spans = heading.querySelectorAll('[data-local-heading-number]');
      if (h.number ? spans.length !== 1 || spans[0].textContent !== h.number : spans.length !== 0) return false;
      return !h.unnumbered || (!ATTRIBUTE.test(tailText(heading)?.data || '') && !ATTRIBUTE.test(heading.getAttribute('data-heading') || ''));
    });
    if (intact) { record.sourceLines = sourceLines; this.typography(record); return; }
    restore(record);
    record.sourceLines = sourceLines; record.fingerprint = fingerprint; record.headingNodes = jobs.map(j => j.heading);
    for (const { heading, h } of jobs) this.decorateHeading(record, heading, h);
    this.typography(record);
  }
  typography(record) {
    // Public container ownership works even before a Reading section is attached.
    const reading = record.context.containerEl?.closest('.markdown-preview-view') || record.element.closest('.markdown-preview-view');
    if (!record.isPrint && !reading) return;
    record.dashEdits ||= [];
    decorateDashes(record.element, record.dashEdits);
  }
  decoratePrint(record) {
    if (record.pdfCleanup || record.element.querySelector?.(':scope > .local-pdf-frontpage')) return;
    // Native PDF exposes the COMPLETE export snapshot in DOM order. Its native
    // data-heading attributes retain authored inline Markdown/marker text, so
    // no source reread, cache mutation, title guessing or live-file race is needed.
    if (this.stopped) return;
    const counters = [0, 0, 0, 0, 0, 0];
    const value = record.context.frontmatter?.['number-headings'];
    const disabled = headingDisabled(value);
    // Native PDF wraps source blocks; its optional filename H1 is a direct child
    // and must not become a numbered section. Ignore nested callout/embed titles.
    const wrapped = [...record.element.children].flatMap(wrapper => wrapper.tagName === 'DIV'
      ? [...wrapper.children].filter(h => h.matches(HEADINGS)) : []);
    const headings = wrapped.filter(h => h.hasAttribute('data-heading'));
    if (headings.length !== wrapped.length) console.warn('Local heading numbers: HTML/unsupported PDF headings without native data-heading attributes are not counted.');
    for (const heading of headings) {
      const level = Number(heading.tagName.slice(1));
      if (!this.printTitles.has(heading)) this.printTitles.set(heading, heading.getAttribute('data-heading'));
      const h = numberHeading(level, this.printTitles.get(heading), counters, { maxLevel: 6, disabled });
      this.decorateHeading(record, heading, { ...h, level });
    }
    this.typography(record);
    record.pdfCleanup = buildPdfLayout(this.app, record.element, record.context, headings, {
      appVersion: apiVersion, mainWindow: globalThis.window, loadPdfJs,
      warn: message => { console.warn('Local heading numbers: ' + message); if (typeof Notice === 'function') new Notice(message, 10000); }
    });
    this.typography(record); // New bibliography clones are rendered prose, too.
  }
  decorateHeading(record, heading, h) {
    if (h.unnumbered) {
      stripRenderedMarker(heading, record);
      const before = heading.getAttribute('data-heading');
      if (before !== null) {
        const after = cleanTitle(before);
        if (after !== before) { heading.setAttribute('data-heading', after); record.attributes.push({ node: heading, before, after }); }
      }
    }
    const spans = [...heading.querySelectorAll('[data-local-heading-number]')];
    if (h.number) {
      const existing = spans.shift();
      const span = existing || heading.ownerDocument.createElement('span');
      span.className = 'custom-heading-decorator reading-custom-heading-decorator before-heading-decorator';
      span.dataset.decoratorLevel = String(h.level); span.dataset.decoratorOpacity = '100%'; span.dataset.localHeadingNumber = '';
      span.setAttribute('aria-hidden', 'true'); span.textContent = h.number;
      if (!existing) heading.insertBefore(span, heading.firstChild);
    }
    spans.forEach(span => span.remove());
  }
  followCleanLink(event, sourcePath, root) {
    if (this.stopped || event.defaultPrevented || event.button !== 0 || event.altKey || event.shiftKey) return;
    const anchor = event.target.closest?.('a.internal-link');
    if (!anchor || !root.contains(anchor) || !owns(root, anchor)) return;
    const link = anchor.getAttribute('data-href') || anchor.getAttribute('href');
    if (!link) return;
    return this.openCleanLink(link, sourcePath, event);
  }
  followEditorLink(event, view) {
    if (this.stopped || event.defaultPrevented || event.button !== 0 || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false;
    // Require a native internal-link token, not text inside code/math examples.
    if (!event.target.closest?.('.cm-hmd-internal-link')) return false;
    const file = view.state.field(editorInfoField, false)?.file;
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (!file || pos == null) return false;
    const line = view.state.doc.lineAt(pos);
    for (const match of line.text.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
      const from = line.from + match.index, to = from + match[0].length;
      if (pos >= from && pos <= to) return !!this.openCleanLink(match[1].split('|')[0], file.path, event);
    }
    return false;
  }
  openCleanLink(link, sourcePath, event) {
    const { path, subpath } = parseLinktext(link);
    if (!subpath || subpath.startsWith('#^')) return;
    const file = this.app.metadataCache.getFirstLinkpathDest(path || sourcePath, sourcePath);
    if (!file) return;
    const cache = this.app.metadataCache.getFileCache(file);
    if (!cache?.headings?.some(h => stripMarker(h.heading).unnumbered)) return;
    if (resolveSubpath(cache, subpath)) return; // Native links that already work stay native.
    const headings = cache.headings.map(h => ({ ...h, heading: cleanTitle(h.heading) }));
    const cleaned = subpath.split('#').map(cleanTitle).join('#');
    const resolved = resolveSubpath({ ...cache, headings }, cleaned);
    if (!resolved || resolved.type !== 'heading') return;
    event.preventDefault(); event.stopPropagation();
    this.app.workspace.getLeaf(event.metaKey || event.ctrlKey ? 'tab' : false).openFile(file, { eState: { line: resolved.start.line } });
    return true;
  }
  refreshOutlines() {
    if (this.stopped) return;
    const live = new Set();
    for (const leaf of this.app.workspace.getLeavesOfType('outline')) {
      const container = leaf.view.containerEl; live.add(container);
      if (!this.outlineObservers.has(container)) {
        const Observer = container.ownerDocument.defaultView.MutationObserver;
        const observer = new Observer(() => this.cleanOutline(container, leaf));
        observer.observe(container, { subtree: true, childList: true, characterData: true });
        this.outlineObservers.set(container, observer);
      }
      this.cleanOutline(container, leaf);
    }
    for (const [node, observer] of this.outlineObservers) if (!live.has(node)) { observer.disconnect(); this.outlineObservers.delete(node); }
  }
  cleanOutline(container, leaf) {
    if (this.stopped) return;
    // Restrict cleanup to exact, source-marked plain labels. Rich or ambiguous
    // labels retain their authored suffix rather than guessing from display text.
    const file = leaf.view.file || this.app.workspace.getActiveFile();
    const headings = file && this.app.metadataCache.getFileCache(file)?.headings || [];
    const allowed = new Set(headings.filter(h => stripMarker(h.heading).unnumbered).map(h => h.heading));
    const blocked = new Set(headings.filter(h => !stripMarker(h.heading).unnumbered).map(h => h.heading.replace(/\\([{}])/g, '$1')));
    for (const [node, edit] of this.outlineEdits) {
      if (container.contains(node) && (edit.path !== file?.path || !allowed.has(edit.before))) this.outlineEdits.delete(node);
    }
    // Public view container, narrow native outline text only; never alter cache or click handlers.
    for (const element of container.querySelectorAll('.tree-item-inner')) {
      if (!allowed.has(element.textContent) || blocked.has(element.textContent)) continue;
      const walker = element.ownerDocument.createTreeWalker(element, 4); let node, tail;
      while ((node = walker.nextNode())) if (node.data.trim()) tail = node;
      if (!tail || !ATTRIBUTE.test(tail.data)) continue;
      const before = tail.data, after = cleanTitle(before); tail.data = after;
      this.outlineEdits.set(tail, { before, after, path: file.path });
    }
    for (const [node] of this.outlineEdits) if (!node.isConnected) this.outlineEdits.delete(node);
  }
  onunload() {
    this.stopped = true;
    this.marginBridge?.cleanup();
    this.pendingPaths.clear();
    for (const observer of this.previewObservers.values()) observer.disconnect();
    this.previewObservers.clear();
    for (const record of this.records) {
      restore(record);
      record.element.removeEventListener('click', record.click, true);
    }
    this.records.clear(); this.models.clear();
    for (const observer of this.outlineObservers.values()) observer.disconnect();
    this.outlineObservers.clear();
    for (const [node, { before, after }] of this.outlineEdits) if (node.data === after) node.data = before;
    this.outlineEdits.clear();
  }
};
module.exports._test = { editorDecorations, cleanTitle, NumberWidget, restore, stripRenderedMarker, owns };
