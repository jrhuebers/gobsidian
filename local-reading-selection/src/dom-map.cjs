'use strict';
const { canonicalize } = require('./source-map.cjs');

// Generated controls have no editable source characters. Embeds and citations
// are separate renderers, not permission to search the host note for their text.
const IGNORE = 'script,style,button,input,textarea,svg,.custom-heading-decorator,[data-local-heading-number],.collapse-indicator,.heading-collapse-indicator,.list-collapse-indicator,.list-bullet,.copy-code-button,.callout-title';
const FOREIGN = '.internal-embed,.markdown-embed,.pdf-embed,.image-embed,iframe,canvas,.metadata-container,.inline-title,.footnotes,.footnote-ref,.footnote-link,.citation,.pandoc-citation,[data-local-bibliography]';
const BLOCKS = new Set(['P','DIV','LI','UL','OL','BLOCKQUOTE','PRE','H1','H2','H3','H4','H5','H6','BR']);
const normalize = text => text.replace(/\r\n?/g, '\n');
function elementOf(node) { return node?.nodeType === 1 ? node : node?.parentElement; }
function excludedPoint(node) {
  const element = elementOf(node);
  if (!element) return false;
  // SVG glyphs inside a math wrapper are still math, but controls/titles do
  // not become source-mappable merely because they contain an equation.
  return !!element.closest(FOREIGN + ',' + IGNORE.replace('svg,', '')) ||
    (!!element.closest('svg') && !element.closest('.math'));
}
function comparePoints(doc, a, b) {
  const left = doc.createRange(), right = doc.createRange();
  left.setStart(a.node, a.offset); left.collapse(true);
  right.setStart(b.node, b.offset); right.collapse(true);
  return left.compareBoundaryPoints(0, right);
}
function edge(node, after = false) { return { node, offset: after ? node.childNodes.length : 0 }; }
function domProjection(root, rawMath, owns = () => true, clip = null) {
  const units = []; let mathIndex = 0, failed = false;
  const space = point => units.push({ key: ' ', kind: 'text', from: point, to: point });
  function visit(node) {
    if (failed || units.length > 65536) { failed = true; return; }
    if (clip && !clip.intersectsNode(node)) return;
    if (node.nodeType === 3) {
      if (node.data.length > 65536 - units.length) { failed = true; return; }
      for (let i = 0; i < node.data.length; i++) units.push({ key: /[ \t\r\n]/.test(node.data[i]) ? ' ' : node.data[i], kind: 'text', from: { node, offset: i }, to: { node, offset: i + 1 } });
      return;
    }
    if (node.nodeType !== 1) return;
    if (!owns(node) || node.matches(FOREIGN)) { failed = true; return; }
    if (node.matches(IGNORE)) return;
    if (node.matches('.math')) {
      const tex = rawMath.get(node);
      if (typeof tex !== 'string') { failed = true; return; }
      const display = node.classList.contains('math-block');
      if (display) space(edge(node));
      units.push({ key: 'math:' + (display ? 'display:' : 'inline:') + mathIndex++, kind: 'math', tex, display, from: edge(node), to: edge(node, true) });
      if (display) space(edge(node, true));
      return;
    }
    const block = BLOCKS.has(node.tagName);
    if (block) space(edge(node));
    for (const child of node.childNodes) visit(child);
    if (block) space(edge(node, true));
  }
  visit(root);
  return failed ? null : canonicalize(units);
}
function paddedTex(text) {
  const value = normalize(text).replace(/^[ \t\n]+/, '');
  const end = value.search(/[ \t\n]+$/);
  if (end < 0) return value;
  let slashes = 0;
  for (let i = end - 1; i >= 0 && value[i] === '\\'; i--) slashes++;
  return slashes % 2 ? value : value.slice(0, end);
}
function equalProjection(source, dom) {
  return !!dom && source.length === dom.length && source.every((unit, i) => {
    const rendered = dom[i];
    if (unit.key !== rendered.key || unit.kind !== rendered.kind) return false;
    // Native math wrappers can omit outer delimiter padding. This is only an
    // identity check, never a rewrite/interpretation of TeX or its whitespace.
    return unit.kind !== 'math' || paddedTex(unit.tex) === paddedTex(rendered.tex);
  });
}
function boundary(doc, dom, source, point, end) {
  if (!dom.length) return null;
  // Binary search in DOM order; math is one indivisible unit. A point anywhere
  // inside its glyph tree therefore expands to the complete source expression.
  let low = 0, high = dom.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    const relation = comparePoints(doc, end ? dom[mid].from : dom[mid].to, point);
    if (end ? relation < 0 : relation <= 0) low = mid + 1;
    else high = mid;
  }
  return end ? (low ? source[low - 1].to : source[0].from) : (low < source.length ? source[low].from : source.at(-1).to);
}
function position(text, offset) {
  const prefix = text.slice(0, offset), line = prefix.split('\n').length - 1;
  return { line, ch: offset - prefix.lastIndexOf('\n') - 1 };
}
module.exports = { IGNORE, FOREIGN, normalize, elementOf, excludedPoint, comparePoints, domProjection, equalProjection, boundary, position };
