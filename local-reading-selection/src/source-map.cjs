'use strict';

// Deliberately a subset of Markdown, not a renderer. A null result means that
// the caller must leave the selection alone. All spans are half-open UTF-16
// offsets into the original, LF-normalized document; no substring searching is
// used. Math ordinals start at zero and are local to this projection.
const MAX_LENGTH = 65536;
const MAX_DEPTH = 16;
const SPACE = /^[\t\n\f\r ]$/;
const word = c => !!c && /[\p{L}\p{N}]/u.test(c);

function canonicalize(units) {
  const out = [];
  for (const unit of units) {
    if (unit.kind === 'text' && SPACE.test(unit.key)) {
      const prev = out[out.length - 1];
      if (prev && prev.kind === 'text' && prev.key === ' ') {
        // Spans may be numeric source offsets or opaque DOM boundary points.
        // Preserve the first start and the last end without interpreting them.
        prev.to = unit.to;
      } else out.push({ key: ' ', from: unit.from, to: unit.to, kind: 'text' });
    } else out.push({ ...unit });
  }
  if (out[0]?.kind === 'text' && out[0].key === ' ') out.shift();
  if (out.at(-1)?.kind === 'text' && out.at(-1).key === ' ') out.pop();
  return out;
}

function defaultDecode(entity) {
  const named = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': '\u00a0' };
  if (Object.hasOwn(named, entity)) return named[entity];
  const m = /^&#(x[0-9a-f]+|[0-9]+);$/i.exec(entity);
  if (!m) throw Error('unsupported entity');
  const n = m[1][0].toLowerCase() === 'x' ? parseInt(m[1].slice(1), 16) : Number(m[1]);
  // Invalid and legacy HTML numeric references require the renderer's decoder.
  if (!n || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) || (n >= 0x80 && n <= 0x9f)) throw Error('entity');
  return String.fromCodePoint(n);
}

function project(text, baseOffset = 0, decodeEntity = defaultDecode) {
  if (typeof text !== 'string' || text.length > MAX_LENGTH || text.includes('\r') ||
      !Number.isSafeInteger(baseOffset) || baseOffset < 0 ||
      !Number.isSafeInteger(baseOffset + text.length) || typeof decodeEntity !== 'function') return null;
  try {
    // Remove only recognized block/container syntax, retaining a source map for
    // every remaining code unit. Thus a multiline math span includes prefixes
    // between its endpoints, while its TeX body does not.
    let source = '', positions = [], literal = [];
    let fence = null, listIndent = 0, mathWidth = 0, mathBraces = 0, codeWidth = 0, containerQuotes = 0;
    function trackInline(s) {
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '\\' && !codeWidth) { i++; continue; }
        if (!mathWidth && c === '`') {
          let n = 1; while (s[i + n] === '`') n++;
          if (!codeWidth) codeWidth = n;
          else if (codeWidth === n) codeWidth = 0;
          i += n - 1; continue;
        }
        if (codeWidth) continue;
        if (mathWidth) {
          if (c === '%') break;
          if (c === '{') mathBraces++;
          if (c === '}') mathBraces--;
          if (c === '$' && !mathBraces && (mathWidth === 1 || s[i + 1] === '$')) {
            i += mathWidth - 1; mathWidth = 0;
          }
        } else if (c === '$') {
          mathWidth = s[i + 1] === '$' ? 2 : 1;
          mathBraces = 0; i += mathWidth - 1;
        }
      }
    }
    function append(s, offset, isLiteral = false) {
      source += s;
      for (let k = 0; k < s.length; k++) { positions.push(baseOffset + offset + k); literal.push(isLiteral); }
    }
    let offset = 0;
    for (const line of text.split('\n')) {
      let start = 0, quoteDepth = 0;
      while (!mathWidth || quoteDepth < containerQuotes) {
        const q = /^ {0,3}> ?/.exec(line.slice(start));
        if (!q) break;
        start += q[0].length;
        if (++quoteDepth > MAX_DEPTH) throw Error('containers');
      }
      if (!mathWidth) containerQuotes = quoteDepth;
      let rest = line.slice(start);
      if (listIndent && rest.trim()) {
        if (rest.startsWith(' '.repeat(listIndent))) { start += listIndent; rest = line.slice(start); }
        else listIndent = 0;
      }
      if (!fence && !mathWidth && !codeWidth) {
        const list = /^ {0,3}(?:[-+*]|\d{1,9}[.)]) +/.exec(rest);
        if (list) {
          start += list[0].length;
          listIndent += list[0].length;
          rest = line.slice(start);
          const task = /^\[[ xX]\] +/.exec(rest);
          if (task) { start += task[0].length; rest = line.slice(start); }
        }
      }
      const fm = !mathWidth && !codeWidth && /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(rest);
      if (fence) {
        if (fm && fm[1][0] === fence.char && fm[1].length >= fence.size && !fm[2].trim()) fence = null;
        else append(rest, offset + start, true);
      } else if (fm) {
        if (fm[1][0] === '`' && fm[2].includes('`')) throw Error('fence');
        fence = { char: fm[1][0], size: fm[1].length };
      } else {
        // Indented code, setext/rules, reference definitions and table rows are
        // outside this small grammar. Pipes in wiki links are handled inline.
        if (!mathWidth && !codeWidth && ((rest.trim() && /^(?: {4}|\t)/.test(rest)) || /^ {0,3}(?:(?:[-*_] *){3,}|=+|-+)\s*$/.test(rest) ||
            /^ {0,3}\[[^\]]+\]:/.test(rest))) throw Error('block');
        if (!mathWidth && !codeWidth && quoteDepth && /^\[![A-Za-z][\w-]*\][+-]?(?:\s.*)?$/.test(rest)) {
          rest = ''; // The caller excludes the entire callout title subtree.
        }
        if (!mathWidth && !codeWidth) {
          const anchor = /(?:^| +)\^[A-Za-z0-9-]+ *$/.exec(rest);
          if (anchor) rest = rest.slice(0, anchor.index);
        }
        const heading = !mathWidth && !codeWidth && /^ {0,3}#{1,6}(?: +|$)/.exec(rest);
        if (heading) {
          start += heading[0].length;
          rest = rest.slice(heading[0].length);
          // Closing heading hashes are syntax, but only following whitespace.
          const closing = / +#+ *$/.exec(rest);
          if (closing) rest = rest.slice(0, closing.index);
          const directive = / (?:\{-\}|\{\.unnumbered\})$/.exec(rest);
          if (directive) rest = rest.slice(0, directive.index);
        }
        append(rest, offset + start);
        trackInline(rest);
      }
      if (offset + line.length < text.length) append('\n', offset + line.length, !!fence);
      offset += line.length + 1;
    }
    if (fence) throw Error('unclosed fence');

    const units = [];
    let ordinal = 0;
    function emit(value, a, b) {
      for (let k = 0; k < value.length; k++) units.push({ key: value[k], from: positions[a], to: positions[b - 1] + 1, kind: 'text' });
    }
    function math(i, end) {
      const display = source.startsWith('$$', i), width = display ? 2 : 1;
      let j = i + width, braces = 0, comment = false;
      for (; j < end; j++) {
        if (literal[j]) throw Error('math crossing code');
        const c = source[j];
        if (comment) { if (c === '\n') comment = false; continue; }
        if (c === '\\') { j++; continue; }
        if (c === '%') { comment = true; continue; }
        if (c === '{') braces++;
        if (c === '}' && --braces < 0) throw Error('math brace');
        if (c !== '$' || braces) continue;
        if (display && !source.startsWith('$$', j)) throw Error('single dollar in display');
        const tex = source.slice(i + width, j);
        if (!tex.trim() || (!display && (/^\s|\s$/.test(tex) || source[j + 1] === '$'))) throw Error('ambiguous math');
        units.push({ key: `math:${display ? 'display' : 'inline'}:${ordinal++}`, from: positions[i], to: positions[j + width - 1] + 1, kind: 'math', tex, display });
        return j + width;
      }
      throw Error('unclosed math');
    }
    function parse(begin, end, depth = 0, stop = '') {
      if (depth > MAX_DEPTH) throw Error('depth');
      let i = begin;
      while (i < end) {
        if (!literal[i] && stop && source.startsWith(stop, i)) {
          if (i === begin || /\s/.test(source[i - 1])) throw Error('empty/loose delimiter');
          return i + stop.length;
        }
        const c = source[i];
        if (literal[i]) { emit(c, i, i + 1); i++; continue; }
        if (c === '\\') {
          if (i + 1 >= end || !/[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~]/.test(source[i + 1])) throw Error('escape');
          emit(source[i + 1], i, i + 2); i += 2; continue;
        }
        if (c === '`') {
          let n = 1;
          while (source[i + n] === '`') n++;
          let j = i + n, close = -1;
          while (j < end) {
            if (literal[j]) throw Error('code crossing fence');
            if (source[j] !== '`') { j++; continue; }
            let run = 1; while (source[j + run] === '`') run++;
            if (run === n) { close = j; break; } j += run;
          }
          if (close < 0) throw Error('unclosed code');
          let a = i + n, b = close;
          const body = source.slice(a, b).replace(/\n/g, ' ');
          if (body.startsWith(' ') && body.endsWith(' ') && /[^ ]/.test(body)) { a++; b--; }
          for (let k = a; k < b; k++) emit(source[k] === '\n' ? ' ' : source[k], k, k + 1);
          i = close + n; continue;
        }
        if (c === '$') { i = math(i, end); continue; }
        if (c === '&') {
          const m = /^&(?:#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);/.exec(source.slice(i, end));
          if (m) {
            const decoded = decodeEntity(m[0]);
            if (typeof decoded !== 'string' || !decoded.length || decoded.length > 32) throw Error('entity');
            emit(decoded, i, i + m[0].length); i += m[0].length; continue;
          }
        }
        if (source.startsWith('[[', i)) {
          const j = source.indexOf(']]', i + 2);
          if (j < 0 || j >= end) throw Error('wiki');
          const body = source.slice(i + 2, j);
          if (!body || /[\[\]\n#^]/.test(body) || body.split('|').length > 2) throw Error('wiki');
          const a = i + 2 + (body.includes('|') ? body.indexOf('|') + 1 : 0);
          if (a === j) throw Error('wiki alias');
          parse(a, j, depth + 1); i = j + 2; continue;
        }
        if (c === '[') {
          const j = source.indexOf(']', i + 1);
          if (j < 0 || j >= end || source[j + 1] !== '(' || /[\[\]\n]/.test(source.slice(i + 1, j))) throw Error('link');
          const m = /^\((?:[^\s()<>\\]|\\[()])+\)/.exec(source.slice(j + 1, end));
          if (!m || i + 1 === j) throw Error('destination');
          parse(i + 1, j, depth + 1); i = j + 1 + m[0].length; continue;
        }
        if (c === '*' || c === '_' || source.startsWith('~~', i) || source.startsWith('==', i)) {
          if (c === '_' && word(source[i - 1]) && word(source[i + 1])) { emit(c, i, i + 1); i++; continue; }
          let n = 1; while (source[i + n] === c) n++;
          if (n > 2 || ((c === '~' || c === '=') && n !== 2) || /\s/.test(source[i + n] || ' ')) throw Error('delimiter');
          const marker = c.repeat(n);
          i = parse(i + n, end, depth + 1, marker); continue;
        }
        if (c === '<' || c === '|' || c === ']' || (c === '!' && source[i + 1] === '[') ||
            (c === '%' && source[i + 1] === '%') || c === '~') throw Error('unsupported inline');
        emit(c, i, i + 1); i++;
      }
      if (stop) throw Error('unclosed delimiter');
      return i;
    }
    parse(0, source.length);
    return { units };
  } catch (_) { return null; }
}

module.exports = { project, canonicalize };
