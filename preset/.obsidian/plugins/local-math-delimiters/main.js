"use strict";
const { Plugin, Notice } = require("obsidian");

// Deliberately bounded source formatting, not a TeX interpreter or algebra tool.
const RELATIONS = new Set(["le", "leq", "ge", "geq", "ne", "neq", "approx", "equiv", "sim", "simeq", "in", "notin"]);
const MATH_ARGUMENTS = new Set(["frac", "dfrac", "tfrac", "binom", "dbinom", "tbinom", "sqrt", "mathbb", "mathcal", "mathfrak", "mathbf", "mathrm", "mathit", "mathsf", "mathtt", "boldsymbol", "overline", "underline", "hat", "widehat", "bar", "vec", "dot", "ddot", "overset", "underset"]);
const ENVIRONMENTS = new Set(["aligned", "gathered", "split", "cases", "matrix", "pmatrix", "bmatrix", "Bmatrix", "vmatrix", "Vmatrix", "smallmatrix"]);
const UNSAFE = new Set(["verb", "Verb", "lstinline", "mintinline", "char", "catcode", "def", "gdef", "edef", "let", "newcommand", "renewcommand", "providecommand", "DeclareMathOperator", "newenvironment", "renewenvironment"]);
const escaped = (text, at) => {
  let n = 0;
  while (at > 0 && text[--at] === "\\") n++;
  return n % 2 === 1;
};
function groupEnd(text, start, open = "{", close = "}") {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (escaped(text, i)) continue;
    if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return i + 1;
  }
  return -1;
}
function mathTokens(body) {
  const tokens = [], environments = [];
  let braces = 0, multiline = false;
  for (let i = 0; i < body.length;) {
    const rest = body.slice(i), c = body[i];
    if (/[ \t\r\n]/.test(c)) {
      const text = rest.match(/^[ \t\r\n]+/)[0]; tokens.push({ type: "space", text }); i += text.length; continue;
    }
    if (c === "%") return { reason: "TeX comments are left unchanged" };
    if (c === "$" || c === "`") return { reason: "ambiguous math contents" };
    if (c === "\\") {
      const match = rest.match(/^\\([A-Za-z]+\*?|[^\r\n])/);
      if (!match) return { reason: "incomplete TeX command" };
      const name = match[1], bare = name.replace(/\*$/, "");
      let end = i + match[0].length;
      if (UNSAFE.has(bare)) return { reason: "literal or definition command" };
      if (name === "\\" || name === "cr") {
        if (body[end] === "*") end++;
        const optional = end + body.slice(end).match(/^[ \t]*/)[0].length;
        if (body[optional] === "[") {
          const to = groupEnd(body, optional, "[", "]");
          if (to < 0) return { reason: "unclosed row-spacing argument" };
          end = to;
        }
        tokens.push({ type: "row", text: body.slice(i, end) }); multiline = true; i = end; continue;
      }
      if (name === "begin" || name === "end") {
        const at = end + (body.slice(end).match(/^[ \t]*/)[0].length);
        if (body[at] !== "{") return { reason: "missing environment name" };
        let to = groupEnd(body, at);
        if (to < 0) return { reason: "unclosed environment name" };
        const env = body.slice(at + 1, to - 1);
        if (!ENVIRONMENTS.has(env)) return { reason: "environment outside the basic formatter" };
        if (name === "begin") environments.push(env);
        else if (environments.pop() !== env) return { reason: "mismatched environments" };
        let header = body.slice(i, to);
        // These two environments accept a simple optional vertical position.
        // Keep it on the opening line, not as apparent equation content.
        const position = name === "begin" && ["aligned", "gathered"].includes(env)
          ? body.slice(to).match(/^[ \t\r\n]*(\[[tbc]\])/) : null;
        if (position) { header += position[1]; to += position[0].length; }
        tokens.push({ type: "environment", boundary: name, text: header }); multiline = true; i = to; continue;
      }
      if (RELATIONS.has(name)) {
        tokens.push({ type: "operator", text: match[0] }); i = end; continue;
      }
      // Text-like and unknown macro arguments are opaque. Do not edit labels,
      // operator names, user macro text, or optional argument syntax by guessing.
      if (/^[A-Za-z]/.test(name) && !MATH_ARGUMENTS.has(name)) {
        while (true) {
          const at = end + body.slice(end).match(/^[ \t\r\n]*/)[0].length;
          const open = body[at];
          if (open !== "{" && open !== "[") break;
          const to = groupEnd(body, at, open, open === "{" ? "}" : "]");
          if (to < 0) return { reason: "unclosed macro argument" };
          const argument = body.slice(end, to);
          const comment = [...argument.matchAll(/%/g)].some(m => !escaped(argument, m.index));
          if (/[\r\n]/.test(argument) || comment) return { reason: "multiline or commented opaque argument" };
          if (/\\\\|\\(?:begin|end)\s*\{/.test(argument)) return { reason: "row/environment syntax in an opaque argument" };
          end = to;
        }
      }
      tokens.push({ type: "atom", text: body.slice(i, end) }); i = end; continue;
    }
    if (c === "{") braces++;
    if (c === "}" && --braces < 0) return { reason: "unbalanced braces" };
    if (c === "&") {
      const combined = rest.match(/^&[ \t]*=/);
      if (combined) { tokens.push({ type: "operator", text: "&=" }); i += combined[0].length; continue; }
    }
    const relation = rest.match(/^(?:<=|>=|!=|:=|=:|==)/);
    if (relation) { tokens.push({ type: "operator", text: relation[0] }); i += relation[0].length; continue; }
    tokens.push({ type: /[=<>]/.test(c) ? "operator" : c === "+" ? "plus" : "atom", text: c }); i++;
  }
  if (braces) return { reason: "unbalanced braces" };
  if (environments.length) return { reason: "unclosed environment" };
  return { tokens, multiline };
}
// Separate only plainly adjacent subscripted letters, e.g. z_jd_j. Groups
// and the remainder after a macro are excluded rather than inferring arguments.
function scriptedSymbolGaps(tokens) {
  const gaps = new Set(), letter = t => t?.type === "atom" && /^[A-Za-z]$/.test(t.text);
  const index = t => t?.type === "atom" && /^[A-Za-z0-9]$/.test(t.text);
  const groups = [], matching = { "}": "{", "]": "[", ")": "(" };
  let afterMacro = false, previous = null;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i], text = token.text;
    if (token.type === "space") continue;
    if (token.type === "atom" && ["{", "[", "("].includes(text)) groups.push(text);
    else if (token.type === "atom" && Object.hasOwn(matching, text)) {
      if (groups.at(-1) === matching[text]) groups.pop();
    } else if (!groups.length) {
      if (text.startsWith("\\")) afterMacro = true;
      if (!afterMacro && !["_", "^"].includes(previous?.text) &&
          letter(token) && tokens[i + 1]?.text === "_" && index(tokens[i + 2]) &&
          letter(tokens[i + 3]) && tokens[i + 4]?.text === "_" && index(tokens[i + 5])) gaps.add(i + 3);
    }
    previous = token;
  }
  return gaps;
}
function formatBody(body) {
  if (/\n[ \t]*\n/.test(body)) return { reason: "blank line inside math" };
  const parsed = mathTokens(body);
  if (parsed.reason) return parsed;
  const { tokens, multiline } = parsed, out = [], scriptGaps = scriptedSymbolGaps(tokens);
  const trimSpace = () => { while (out.at(-1)?.type === "space" && !out.at(-1).text.includes("\n")) out.pop(); };
  const space = () => { if (out.length && out.at(-1).type !== "space") out.push({ type: "space", text: " " }); };
  const newline = () => {
    trimSpace();
    if (out.length && !(out.at(-1).type === "space" && out.at(-1).text.includes("\n"))) out.push({ type: "space", text: "\n" });
  };
  let previous = null;
  for (const [at, token] of tokens.entries()) {
    if (scriptGaps.has(at)) space();
    if (token.type === "space") {
      const text = multiline && /[\r\n]/.test(token.text) ? "\n" : " ";
      if (out.length && out.at(-1).type !== "space") out.push({ type: "space", text });
      else if (text === "\n" && out.length) out.at(-1).text = text;
      continue;
    }
    const binaryPlus = token.type === "plus" && previous && !["operator", "row"].includes(previous.type) && !/[({\[=<>+\-^_,&]$/.test(previous.text);
    if (token.type === "operator" || binaryPlus) {
      trimSpace(); space(); out.push(token); out.push({ type: "space", text: " " });
    } else if (token.type === "row") {
      trimSpace(); space(); out.push(token); out.push({ type: "space", text: "\n" });
    } else if (token.type === "environment") {
      newline(); out.push(token); newline();
    } else out.push(token);
    previous = token.type === "environment" && token.boundary === "begin" ? null : token;
  }
  while (out[0]?.type === "space") out.shift();
  while (out.at(-1)?.type === "space") out.pop();
  if (!out.length) return { reason: "empty math expression" };
  return { body: out.map(t => t.text).join(""), multiline };
}
function containerAt(text, at) {
  const prefix = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
  const container = markdownLine(prefix);
  const continuation = container.continuation + container.content.match(/^[ \t]*/)[0];
  return { continuation, strict: !!continuation, standalone: container.content.trim() === "" };
}
function stripContinuation(body, context) {
  let mismatch = false;
  const lines = body.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].startsWith(context.continuation)) lines[i] = lines[i].slice(context.continuation.length);
    else if (context.strict && lines[i].trim()) mismatch = true;
    // Extra quote/list markers are a different Markdown container, including
    // before a closing delimiter; don't turn them into mathematical operators.
    if (markdownLine(lines[i]).continuation) mismatch = true;
  }
  return mismatch ? null : lines.join("\n");
}
function findClose(text, from, opener) {
  const display = opener === "$$" || opener === "\\[", close = opener === "\\(" ? "\\)" : opener === "\\[" ? "\\]" : opener;
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    // Never let an unmatched opener swallow a new paragraph or a fenced block.
    if (text[i] === "\n" && /^(?:[ \t]*\r?\n|[ \t]*(?:>[ \t]*)*(?:`{3,}|~{3,}))/.test(text.slice(i + 1))) return { stop: i, reason: "unpaired math delimiter" };
    if (escaped(text, i)) continue;
    if (text[i] === "\\") {
      const command = text.slice(i).match(/^\\([A-Za-z]+)\*?/);
      if (command && UNSAFE.has(command[1])) return { stop: i, reason: "literal or definition command" };
    }
    if (text[i] === "%") {
      const end = text.indexOf("\n", i);
      if (end < 0) break;
      i = end - 1; continue; // Delimiters/braces inside a TeX comment are inert.
    }
    if (text[i] === "`") return { stop: i, reason: "math crosses a code/literal delimiter" };
    if (text[i] === "{") depth++;
    if (text[i] === "}") depth = Math.max(0, depth - 1);
    if (depth) continue;
    if (text.startsWith(close, i)) {
      if (close === "$" && (text[i + 1] === "$" || /\d/.test(text[i + 1] || ""))) return { stop: i + (text[i + 1] === "$" ? 2 : 1), reason: "ambiguous dollar delimiters" };
      return { end: i, to: i + close.length, display };
    }
    if (!display && text.startsWith("$$", i)) return { stop: i + 2, reason: "mixed math delimiters" };
  }
  return { stop: text.length, reason: "unpaired math delimiter" };
}
// Recognize common Markdown containers without treating container-looking code
// inside an active fence as a new container. Unsupported forms stay protected.
function markdownLine(line) {
  let content = line, continuation = "";
  while (true) {
    const quote = content.match(/^ {0,3}>[ \t]?/);
    const list = content.match(/^ {0,3}(?:[-+*]|\d+[.)])[ \t]+/);
    if (quote) { continuation += quote[0]; content = content.slice(quote[0].length); }
    else if (list) { continuation += " ".repeat(list[0].length); content = content.slice(list[0].length); }
    else break;
  }
  return { content, continuation };
}
// Markdown/HTML syntax (not TeX): parentheses and tag terminators inside quoted
// titles/attributes must not expose their contents to the math scanner.
function syntaxEnd(text, start, open, close) {
  let depth = 0, quote = null;
  for (let i = start; i < text.length; i++) {
    if (escaped(text, i)) continue;
    const c = text[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === open) depth++;
    else if (c === close && --depth === 0) return i + 1;
  }
  return -1;
}
function mathChanges(text) {
  const changes = [], warnings = [];
  let fence = null, i = 0;
  const warn = (at, reason) => warnings.push({ line: text.slice(0, at).split("\n").length, reason });
  // YAML is metadata, not math. An unfinished header stays untouched too.
  if (/^\uFEFF?---[ \t]*\r?\n/.test(text)) {
    const end = /^(?:---|\.\.\.)[ \t]*\r?$/gm; end.lastIndex = text.indexOf("\n") + 1;
    const match = end.exec(text); i = match ? match.index + match[0].length : text.length;
  }
  while (i < text.length) {
    if (i === 0 || text[i - 1] === "\n") {
      const end = text.indexOf("\n", i), to = end < 0 ? text.length : end + 1, line = text.slice(i, to);
      if (fence) {
        const candidate = line.startsWith(fence.continuation) ? line.slice(fence.continuation.length) : "";
        const close = candidate.match(/^ {0,3}(`{3,}|~{3,})[ \t]*\r?\n?$/);
        if (close && close[1][0] === fence.mark[0] && close[1].length >= fence.mark.length) fence = null;
        i = to; continue;
      }
      const container = markdownLine(line), mark = container.content.match(/^ {0,3}(`{3,}|~{3,})/);
      if (mark) { fence = { mark: mark[1], continuation: container.continuation }; i = to; continue; }
      // Conservatively treat indented code as code, including quoted code.
      if (/^(?: {4}|\t)/.test(container.content) || /^ {0,3}\[[^\]\n]+\]:/.test(line)) { i = to; continue; }
    }
    // Link destinations, autolinks and raw HTML attributes are not math.
    if (text.startsWith("](", i)) {
      const end = syntaxEnd(text, i + 1, "(", ")");
      i = end < 0 ? text.length : end; continue;
    }
    const url = text.slice(i).match(/^(?:https?:\/\/|mailto:)[^\s<>]+/);
    if (url) { i += url[0].length; continue; }
    if (text[i] === "<" && /^<\/?[A-Za-z]/.test(text.slice(i))) {
      const tagEnd = syntaxEnd(text, i, "<", ">");
      const raw = text.slice(i).match(/^<(pre|code)\b/i);
      if (tagEnd < 0) { i = text.length; continue; }
      if (raw) {
        const end = text.toLowerCase().indexOf("</" + raw[1].toLowerCase() + ">", tagEnd);
        i = end < 0 ? text.length : end + raw[1].length + 3;
      } else i = tagEnd;
      continue;
    }
    if (text.startsWith("<!--", i) || text.startsWith("%%", i)) {
      const html = text.startsWith("<!--", i), close = html ? "-->" : "%%";
      const to = text.indexOf(close, i + (html ? 4 : 2)); i = to < 0 ? text.length : to + close.length; continue;
    }
    if (text[i] === "`" && !escaped(text, i)) {
      const run = text.slice(i).match(/^`+/)[0]; let end = i + run.length;
      while ((end = text.indexOf(run, end)) >= 0) {
        if (text[end - 1] !== "`" && text[end + run.length] !== "`") break;
        end += run.length;
      }
      i = end < 0 ? i + run.length : end + run.length; continue;
    }
    let opener = null;
    if (!escaped(text, i)) {
      if (text[i] === "$") opener = text.startsWith("$$", i) ? "$$" : "$";
      else if (text.startsWith("\\(", i)) opener = "\\(";
      else if (text.startsWith("\\[", i)) opener = "\\[";
    }
    if (!opener) { i++; continue; }
    if (text[i] === "$" && text[i + opener.length] === "$") {
      warn(i, "ambiguous dollar run"); break;
    }
    const found = findClose(text, i + opener.length, opener);
    // Once pairing is ambiguous, don't reinterpret a later closing delimiter
    // as a new opener and accidentally format prose or a protected example.
    if (found.reason) { warn(i, found.reason); break; }
    const context = containerAt(text, i), body = stripContinuation(text.slice(i + opener.length, found.end), context);
    const result = body === null ? { reason: "mixed Markdown container prefixes" } : formatBody(body);
    if (!result.reason && result.multiline && (!found.display || !context.standalone || text.slice(found.to, text.indexOf("\n", found.to) < 0 ? text.length : text.indexOf("\n", found.to)).trim())) result.reason = "multiline math needs a standalone display";
    if (result.reason) { warn(i, result.reason); i = found.to; continue; }
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    let replacement;
    if (!found.display) replacement = "$" + result.body + "$";
    else if (result.multiline) replacement = "$$" + eol + context.continuation + result.body.replace(/\n/g, eol + context.continuation) + eol + context.continuation + "$$";
    else replacement = "$$ " + result.body + " $$";
    const old = text.slice(i, found.to);
    if (old !== replacement) {
      // Keep unchanged edges out of the replacement for native cursor mapping.
      let left = 0, right = 0;
      while (left < old.length && left < replacement.length && old[left] === replacement[left]) left++;
      while (right < old.length - left && right < replacement.length - left && old[old.length - 1 - right] === replacement[replacement.length - 1 - right]) right++;
      changes.push({ from: i + left, to: found.to - right, text: replacement.slice(left, replacement.length - right) });
    }
    i = found.to;
  }
  return { changes, warnings };
}

module.exports = class LocalMathDelimiters extends Plugin {
  onload() {
    this.addCommand({
      // Retain the ID so existing explicit Cmd+S bindings keep working.
      id: "convert-to-dollars",
      name: "Format math (whole active note)",
      hotkeys: [{ modifiers: ["Mod"], key: "S" }],
      editorCallback: (editor) => {
        const { changes, warnings } = mathChanges(editor.getValue());
        if (changes.length) editor.transaction({
          changes: changes.map(edit => ({ from: editor.offsetToPos(edit.from), to: editor.offsetToPos(edit.to), text: edit.text })),
        }, "math-delimiters");
        if (warnings.length) {
          const first = warnings[0];
          new Notice("Math formatting: " + warnings.length + " item(s) left unchanged. Line " + first.line + ": " + first.reason + ".");
        }
      },
    });
  }
};
module.exports.mathChanges = mathChanges;
