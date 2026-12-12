'use strict';
const { getBibliographySnapshot } = require('./bibliography.cjs');
const { installOutlineBridge } = require('./outline.cjs');

function tocDepth(value) {
  return Number.isInteger(value) && value >= 1 && value <= 6 ? value : 3;
}
function authorNames(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.some(n => typeof n !== 'string' || !n.trim())) return null;
  return value.map(n => n.trim());
}
function exportDate(today = new Date()) {
  return [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
}
function headingLabel(heading, anchor) {
  const copy = heading.cloneNode(true);
  copy.querySelectorAll('[data-local-heading-number],.heading-collapse-indicator').forEach(n => n.remove());
  copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
  copy.querySelectorAll('a').forEach(n => n.replaceWith(...n.childNodes));
  anchor.append(...copy.childNodes);
}
function bindFooterFont(root) {
  const doc = root.ownerDocument, win = doc.defaultView, style = doc.documentElement.style;
  const property = '--local-pdf-footer-font', before = style.getPropertyValue(property);
  const priority = style.getPropertyPriority(property); let applied;
  const update = () => {
    const computed = win.getComputedStyle(root);
    applied = win.matchMedia('print').matches ? computed.fontFamily
      : computed.getPropertyValue('--font-print').trim() || computed.fontFamily;
    style.setProperty(property, applied);
  };
  update(); win.addEventListener('beforeprint', update);
  return () => {
    win.removeEventListener('beforeprint', update);
    if (style.getPropertyValue(property) === applied) {
      if (before) style.setProperty(property, before, priority); else style.removeProperty(property);
    }
  };
}
function buildPdfLayout(app, root, context, headings, runtime = {}) {
  // Only the complete native export tree. Never touch live Reading/editor DOM.
  if (!root.ownerDocument.defaultView || !root.insertBefore || root.querySelector(':scope > .local-pdf-frontpage')) return () => {};
  const doc = root.ownerDocument, originals = [...root.childNodes], generated = [], ids = [];
  const unbind = bindFooterFont(root), fm = context.frontmatter || {};
  const outline = installOutlineBridge(doc.defaultView, runtime);
  if (!outline.installed && outline.reason !== 'not-export-popup') runtime.warn?.('PDF bookmarks and exact dialog layout controls could not be enabled (' + outline.reason + '; running Obsidian ' + String(runtime.appVersion) + '). Review the exported outline and margins.');
  const create = (tag, cls, text) => { const n = doc.createElement(tag); n.className = cls; if (text != null) n.textContent = text; return n; };
  const target = (node, base) => {
    if (node.id) return node.id;
    let id = base, suffix = 1; while (doc.getElementById(id)) id = base + '-' + suffix++;
    node.id = id; ids.push({ node, id }); return id;
  };
  // Snapshot formatted references BEFORE generated TOC clones duplicate cite spans.
  const bibliography = fm['pdf-bibliography'] === false ? null : getBibliographySnapshot(app, root, context.sourcePath);
  let references;
  if (bibliography && !bibliography.existing && (bibliography.entries.length || bibliography.warning || bibliography.missingKeys.length)) {
    references = create('section', 'local-pdf-bibliography');
    const title = create('h1', 'local-pdf-generated-heading', 'References');
    target(title, 'local-pdf-references'); references.append(title);
    if (bibliography.entries.length) {
      const body = create('div', 'csl-bib-body'); body.append(...bibliography.entries); references.append(body);
    }
    if (bibliography.warning) references.append(create('p', 'local-pdf-reference-warning', bibliography.warning));
    if (bibliography.missingKeys.length) references.append(create('p', 'local-pdf-reference-warning', 'Unresolved references: ' + bibliography.missingKeys.map(k => '@' + k).join(', ')));
    root.append(references); generated.push(references);
  }
  const firstSection = headings.find(h => h.tagName === 'H1') || headings[0];
  let boundary = firstSection;
  while (boundary && boundary.parentElement !== root) boundary = boundary.parentElement;
  const hadFirstClass = boundary?.classList.contains('local-pdf-first-section');
  boundary?.classList.add('local-pdf-first-section');
  const intro = [];
  for (const node of originals) { if (node === boundary) break; intro.push(node); }
  // Filename is a native direct H1, not a numbered section. If the export option
  // omits it, create a display-only title without changing the saved PDF setting.
  let title = originals.find(n => n.nodeType === 1 && n.tagName === 'H1' && !n.hasAttribute('data-heading'));
  const madeTitle = !title;
  if (!title) title = create('h1', '', String(context.sourcePath || 'Untitled').split('/').pop().replace(/\.md$/i, ''));
  title.classList.add('local-pdf-document-title');
  const front = create('section', 'local-pdf-frontpage'); front.append(title);
  const authors = authorNames(fm.authors);
  if (authors === null || authors.length) {
    const block = create('div', 'local-pdf-authors'); block.setAttribute('aria-label', 'Authors');
    if (authors === null) block.append(create('p', 'local-pdf-author-warning', 'Invalid authors metadata: use a YAML list of nonempty plain-text names.'));
    else authors.forEach(name => block.append(create('div', 'local-pdf-author', name)));
    front.append(block);
  }
  const date = create('div', 'local-pdf-date', exportDate());
  front.append(date);
  for (const node of intro) if (node !== title) front.append(node);
  root.insertBefore(front, root.firstChild); generated.push(front);
  if (fm['pdf-toc'] !== false && (headings.length || references)) {
    const toc = create('nav', 'local-pdf-toc'); toc.setAttribute('aria-label', 'Contents');
    toc.append(create('h1', 'local-pdf-generated-heading', 'Contents'));
    const list = create('ol', 'local-pdf-toc-list'), depth = tocDepth(fm['pdf-toc-depth']);
    const add = (heading, level, number, base) => {
      const li = create('li', ''); li.dataset.tocLevel = String(level);
      const a = create('a', 'local-pdf-toc-link');
      // Keep a fragment-only href: Chromium turns it into a PDF /Dest even in
      // native about:blank + resource-base windows. An absolute about: URL
      // instead becomes an unusable external /URI link.
      a.setAttribute('href', '#' + encodeURIComponent(target(heading, base)));
      if (number) a.append(create('span', 'local-pdf-toc-number', number));
      const entry = create('span', 'local-pdf-toc-entry');
      const label = create('span', 'local-pdf-toc-label'); headingLabel(heading, label);
      const leader = create('span', 'local-pdf-toc-leader'); leader.setAttribute('aria-hidden', 'true');
      entry.append(label, leader); a.append(entry);
      const page = create('span', 'local-pdf-toc-page');
      a.append(page); li.append(a); list.append(li);
    };
    headings.filter(h => Number(h.tagName.slice(1)) <= depth).forEach((h, i) => add(h, Number(h.tagName.slice(1)), h.querySelector('[data-local-heading-number]')?.textContent, 'local-pdf-heading-' + (i + 1)));
    if (references) add(references.firstElementChild, 1, null, 'local-pdf-references');
    toc.append(list);
    if (!outline.installed) {
      toc.dataset.pageNumbers = 'unavailable';
      toc.append(create('p', 'local-pdf-toc-warning', 'Contents page numbers unavailable. Use the linked entries or PDF bookmarks.'));
    }
    root.insertBefore(toc, front.nextSibling); generated.push(toc);
  }
  return () => {
    unbind(); outline.cleanup();
    title.classList.remove('local-pdf-document-title');
    if (!hadFirstClass) boundary?.classList.remove('local-pdf-first-section');
    ids.forEach(({node,id}) => { if (node.id === id) node.removeAttribute('id'); });
    originals.forEach(n => { if (root.contains(n)) root.append(n); });
    if (madeTitle) title.remove();
    generated.forEach(n => n.remove());
  };
}
module.exports = { tocDepth, authorNames, exportDate, bindFooterFont, buildPdfLayout };
