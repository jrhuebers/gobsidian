'use strict';
// Original, dependency-free source model. No source rewriting or app state.
function activeAt(text, end) {
  let ticks = 0, dollars = 0;
  for (let i = 0; i < end;) {
    if (text[i] === '\\') { i += 2; continue; }
    if (text[i] === '`') {
      let j = i; while (text[j] === '`') j++;
      if (!ticks) ticks = j - i; else if (ticks === j - i) ticks = 0;
      i = j; continue;
    }
    if (!ticks && text[i] === '$') {
      const n = text[i + 1] === '$' ? 2 : 1;
      if (!dollars) dollars = n; else if (dollars === n) dollars = 0;
      i += n; continue;
    }
    i++;
  }
  return !ticks && !dollars;
}
function stripMarker(raw) {
  const match = raw.match(/(?:^|[ \t]+)(\{(?:-|\.unnumbered)\})[ \t]*$/);
  if (!match || !activeAt(raw, match.index)) return { title: raw.trimEnd(), unnumbered: false };
  return { title: raw.slice(0, match.index).trimEnd(), unnumbered: true,
    markerStart: match.index, markerEnd: raw.length };
}
function headingDisabled(value) {
  return value === false || value === 0 || (typeof value === 'string' && /^(?:false|off|no|0)$/i.test(value.trim()));
}
function numberHeading(level, rawTitle, counters, { maxLevel = 3, disabled = false } = {}) {
  if (!Number.isInteger(level) || level < 1 || level > 6) throw new RangeError('heading level must be 1–6');
  const marker = stripMarker(rawTitle);
  let number = null;
  if (!marker.unnumbered) {
    counters[level - 1]++;
    for (let j = level; j < counters.length; j++) counters[j] = 0;
    if (level <= maxLevel && !disabled) number = counters.slice(0, level).filter(n => n > 0).join('.');
  }
  return { ...marker, number };
}
const HTML_BLOCK = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i;
function parseDocument(text, { maxLevel = 3 } = {}) {
  if (!Number.isInteger(maxLevel) || maxLevel < 1 || maxLevel > 6) throw new RangeError('maxLevel must be 1–6');
  const rawLines = text.split('\n'), lines = rawLines.map(l => l.endsWith('\r') ? l.slice(0, -1) : l);
  const starts = []; let offset = 0;
  for (const l of rawLines) { starts.push(offset); offset += l.length + 1; }
  const headings = [], counters = [0, 0, 0, 0, 0, 0];
  let yaml = /^\uFEFF?---\s*$/.test(lines[0] || ''), disabled = false;
  let fence = null, math = false, comment = false, htmlEnd = null, htmlBlank = false, listIndent = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], next = lines[i + 1] || '';
    if (yaml) {
      if (i && /^(?:---|\.\.\.)\s*$/.test(line)) yaml = false;
      else {
        const setting = line.match(/^number-headings:\s*(?:"([^"]*)"|'([^']*)'|([^#]*?))\s*(?:#.*)?$/);
        if (setting) disabled = headingDisabled(setting[1] ?? setting[2] ?? setting[3]);
      }
      continue;
    }
    if (fence) {
      const close = line.match(/^ {0,3}(`+|~+)\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      continue;
    }
    if (math) { if (/\$\$\s*$/.test(line)) math = false; continue; }
    if (comment) { if (line.includes('-->')) comment = false; continue; }
    if (htmlEnd) { if (htmlEnd.test(line)) htmlEnd = null; continue; }
    if (htmlBlank) { if (!line.trim()) htmlBlank = false; continue; }
    const opening = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (opening && (opening[1][0] !== '`' || !opening[2].includes('`'))) { fence = opening[1]; continue; }
    if (/^ {0,3}\$\$/.test(line)) {
      const tail = line.replace(/^ {0,3}\$\$/, ''); if (!tail.includes('$$')) math = true;
      continue;
    }
    if (/^ {0,3}<!--/.test(line)) { comment = !line.includes('-->'); continue; }
    const rawHtml = line.match(/^ {0,3}<(script|pre|style|textarea)(?:\s|>|$)/i);
    if (rawHtml) { const end = new RegExp('</' + rawHtml[1] + '\\s*>', 'i'); if (!end.test(line)) htmlEnd = end; continue; }
    if (/^ {0,3}<\?/.test(line)) { if (!line.includes('?>')) htmlEnd = /\?>/; continue; }
    if (/^ {0,3}<!\[CDATA\[/.test(line)) { if (!line.includes(']]>')) htmlEnd = /\]\]>/; continue; }
    if (/^ {0,3}<![A-Z]/.test(line)) { if (!line.includes('>')) htmlEnd = />/; continue; }
    if (HTML_BLOCK.test(line) || /^ {0,3}<\/?[a-z][\w-]*(?:\s[^<>]*)?\s*\/?>\s*$/i.test(line)) { htmlBlank = true; continue; }
    const list = line.match(/^ {0,3}(?:[-+*]|\d+[.)])[ \t]+/);
    if (list) { listIndent = list[0].length; continue; }
    if (listIndent !== null) {
      if (!line.trim() || line.startsWith(' '.repeat(listIndent)) || line.startsWith('\t')) continue;
      listIndent = null;
    }
    if (/^(?: {4}|\t| {0,3}>)/.test(line)) continue;
    let level, body, bodyColumn, endLine = i;
    const atx = line.match(/^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*)$/);
    if (atx) {
      level = atx[1].length; body = atx[2] || ''; bodyColumn = line.length - body.length;
      body = body.replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trimEnd();
    } else if (line.trim() && /^ {0,3}(?:=+|-+)\s*$/.test(next) && !/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
      level = next.trim()[0] === '=' ? 1 : 2; body = line.trim(); bodyColumn = line.indexOf(body); endLine = i + 1;
    } else continue;
    const marker = numberHeading(level, body, counters, { maxLevel, disabled });
    const number = marker.number;
    const heading = { line: i, endLine, from: starts[i], to: starts[endLine] + lines[endLine].length,
      level, rawTitle: body, title: marker.title, number, unnumbered: marker.unnumbered,
      markerFrom: marker.unnumbered ? starts[i] + bodyColumn + marker.markerStart : null,
      markerTo: marker.unnumbered ? starts[i] + bodyColumn + marker.markerEnd : null };
    headings.push(heading);
    if (endLine > i) i = endLine;
  }
  return { headings, disabled };
}
module.exports = { parseDocument, stripMarker, numberHeading, headingDisabled };
