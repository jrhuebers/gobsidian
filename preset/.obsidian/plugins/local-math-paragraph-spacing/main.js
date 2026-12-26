"use strict";
// Local, offline helper. Source blank lines control each display's two margins.
// No note writes, filesystem reads, network, or renderer replacement.
// Invalidate reused Reading sections after edits, with one cancellable debounce.
const { Plugin, MarkdownRenderChild } = require("obsidian");

function blankLine(line) {
  return line !== undefined && line.replace(/^\s*(?:>\s*)+/, "").trim() === "";
}
function displaysIn(text) {
  const lines = text.split("\n");
  let fence = null, frontmatter = lines[0]?.trim() === "---";
  const masked = lines.map((line, index) => {
    if (frontmatter) {
      if (index && /^(---|\.\.\.)\s*$/.test(line)) frontmatter = false;
      return " ".repeat(line.length);
    }
    const match = line.replace(/^\s*(?:>\s*)+/, "").match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length) fence = null;
      return " ".repeat(line.length);
    }
    if (match) { fence = match[1]; return " ".repeat(line.length); }
    return line.replace(/(`+).*?\1/g, code => " ".repeat(code.length));
  }).join("\n");
  const output = [], pattern = /(?<!\\)\$\$([\s\S]*?)(?<!\\)\$\$/g;
  let line = 0, offset = 0;
  for (const match of masked.matchAll(pattern)) {
    while (offset + lines[line].length < match.index) offset += lines[line++].length + 1;
    const start = line, column = match.index - offset;
    const endOffset = match.index + match[0].length;
    while (offset + lines[line].length < endOffset) offset += lines[line++].length + 1;
    const end = line, endColumn = endOffset - offset;
    const prefix = lines[start].slice(0, column).replace(/^\s*(?:>\s*)+/, "");
    const suffix = lines[end].slice(endColumn);
    output.push({
      start, end, text: match[1],
      before: !prefix.trim() && blankLine(lines[start - 1]) ? "paragraph" : "tight",
      after: !suffix.trim() && blankLine(lines[end + 1]) &&
        !(end + 1 === lines.length - 1 && lines[end + 1] === "") ? "paragraph" : "tight",
    });
  }
  return output;
}
function normalized(text) { return text.replace(/\s+/g, ""); }
function hasContent(node) {
  if (node.nodeType === 3) return !!node.textContent.trim();
  if (node.nodeType !== 1) return false;
  return !!node.textContent.trim() || node.matches(".math, mjx-container, img, video, audio, iframe, input") ||
    !!node.querySelector(".math, mjx-container, img, video, audio, iframe, input");
}
function atEdge(node, boundary, side) {
  for (let current = node; current && current !== boundary; current = current.parentElement) {
    if (!boundary.contains(current)) return false;
    for (let sibling = current[side]; sibling; sibling = sibling[side]) {
      if (hasContent(sibling)) return false;
    }
  }
  return true;
}
const edgeSelector = "[data-math-edge-start], [data-math-edge-end], [data-math-section-edge-start], [data-math-section-edge-end]";
function clearEdges(node) {
  delete node.dataset.mathEdgeStart;
  delete node.dataset.mathEdgeEnd;
  delete node.dataset.mathSectionEdgeStart;
  delete node.dataset.mathSectionEdgeEnd;
}
function markEdges(element, nodes, owns = () => true) {
  if (element.matches(edgeSelector) && owns(element)) clearEdges(element);
  element.querySelectorAll(edgeSelector).forEach(node => { if (owns(node)) clearEdges(node); });
  const paragraphs = new Set(), listItems = new Set(), sections = new Set();
  for (const node of nodes) {
    const paragraph = node.closest?.("p");
    const section = node.closest?.(".el-p, .el-div") || (element.nodeType === 1 ? element : null);
    if (paragraph) paragraphs.add(paragraph);
    // Tight lists have no <p>. Mark the actual item boundary too, checking text
    // siblings rather than :last-child (which would miss trailing prose).
    // An embedded render must never claim a containing, host-owned list item.
    const listItem = node.closest?.("li");
    if (listItem && (listItem === element || element.contains(listItem))) listItems.add(listItem);
    if (section) sections.add(section);
  }
  paragraphs.forEach(clearEdges);
  listItems.forEach(clearEdges);
  sections.forEach(clearEdges);
  for (const node of nodes) {
    for (const paragraph of paragraphs) {
      if (!paragraph.contains(node)) continue;
      if (atEdge(node, paragraph, "previousSibling")) paragraph.dataset.mathEdgeStart = "true";
      if (atEdge(node, paragraph, "nextSibling")) paragraph.dataset.mathEdgeEnd = "true";
    }
    for (const item of listItems) {
      if (item.contains(node) && atEdge(node, item, "nextSibling")) item.dataset.mathEdgeEnd = "true";
    }
    for (const section of sections) {
      if (!section.contains(node)) continue;
      if (atEdge(node, section, "previousSibling")) section.dataset.mathSectionEdgeStart = "true";
      if (atEdge(node, section, "nextSibling")) section.dataset.mathSectionEdgeEnd = "true";
    }
  }
}

class MathParagraphSpacing extends Plugin {
  onload() {
    this.sources = new Map();
    this.contexts = new WeakMap();
    this.roots = new Map();
    this.dirtyPreviews = new WeakSet();
    this.refreshTimer = null;
    this.stopped = false;
    this.registerMarkdownPostProcessor((element, context) => this.decorate(element, context), -100);
    // A blank-line-only edit can keep the same rendered HTML. Obsidian then
    // reuses the section without rerunning postprocessors, leaving old markers.
    this.registerEvent(this.app.workspace.on("editor-change", (_editor, info) => {
      this.invalidate(info?.file?.path);
    }));
    this.registerEvent(this.app.vault.on("modify", file => this.invalidate(file?.path)));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.scheduleRefresh()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.scheduleRefresh()));
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      this.dirtyPreviews.add(leaf.view);
    }
    this.scheduleRefresh();
    this.register(() => {
      this.stopped = true;
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
      this.dirtyPreviews = new WeakSet();
      this.sources.clear();
      this.contexts = new WeakMap();
      this.roots.clear();
      const document = this.app.workspace.containerEl.ownerDocument;
      document.querySelectorAll(`[data-source-math-spacing], ${edgeSelector}`).forEach(node => {
        clearEdges(node);
        delete node.dataset.sourceMathSpacing;
        delete node.dataset.mathGapBefore;
        delete node.dataset.mathGapAfter;
      });
    });
  }
  invalidate(path) {
    if (this.stopped || typeof path !== "string" || !/\.md$/i.test(path)) return;
    this.sources.delete(path);
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      if (leaf.view.file?.path === path) this.dirtyPreviews.add(leaf.view);
    }
    this.scheduleRefresh();
  }
  scheduleRefresh() {
    if (this.stopped) return;
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refreshPreviews(), 150);
  }
  refreshPreviews() {
    this.refreshTimer = null;
    if (this.stopped) return;
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (!this.dirtyPreviews.has(view) || view.getMode?.() !== "preview" ||
          typeof view.file?.path !== "string" || !view.contentEl?.contains) continue;
      // Reused sections retain a live postprocessor context: getSectionInfo()
      // reads the renderer's current source/coordinates, not the original text.
      // Update datasets only. rerender(true) empties sections before rebuilding
      // them, collapsing page height and potentially clamping the native scroll.
      const documents = new Set();
      for (const [element, context] of this.roots) {
        if (context.sourcePath === view.file?.path && view.contentEl.contains(element)) documents.add(context.docId);
      }
      // A background/transiently detached view may have no mounted root yet.
      // Keep it dirty for the next layout/activation event instead of losing it.
      if (!documents.size) continue;
      let complete = true;
      // Include cached/offscreen sections of this rendering document, not just
      // mounted math. Otherwise scrolling back could expose stale gap markers.
      for (const [element, context] of this.roots) {
        if (context.sourcePath !== view.file.path || !documents.has(context.docId)) continue;
        const info = context.getSectionInfo(element);
        if (!info || typeof info.text !== "string" || !this.decorate(element, context, true)) complete = false;
      }
      if (complete) this.dirtyPreviews.delete(view);
    }
  }
  findContext(node, boundary) {
    for (let element = node; element; element = element.parentElement) {
      const context = this.contexts?.get(element);
      if (context) return { element, context };
      if (element === boundary) break;
    }
    return null;
  }
  decorate(element, context, refresh = false) {
    if (this.stopped) return;
    if (!refresh && this.contexts) {
      const previous = this.contexts.get(element);
      // Even coordinate-less embedded renders are ownership boundaries. Keep
      // these weakly, but track native file sections only with reliable IDs.
      this.contexts.set(element, context);
      const track = typeof context.docId === "string" && typeof context.sourcePath === "string" && context.getSectionInfo(element);
      if (track) this.roots.set(element, context);
      if (track && previous !== context && typeof context.addChild === "function") {
        const child = new MarkdownRenderChild(element);
        child.register(() => {
          if (this.contexts.get(element) === context) {
            this.contexts.delete(element);
            this.roots.delete(element);
          }
        });
        context.addChild(child);
      }
    }
    // Embedded renderers own their own source/markers. A retained parent
    // section must not relabel or clear its later-rendered embedded children.
    const owns = node => !refresh || this.findContext(node, element)?.element === element;
    const nodes = [...element.querySelectorAll(".math-block")].filter(owns);
    if (element.matches(".math-block") && owns(element)) nodes.unshift(element);
    const infos = refresh ? new Map(nodes.map(node => [node, context.getSectionInfo(node)])) : null;
    // During a renderer transition, preserve known-good markers and retry on a
    // later layout event rather than erasing them against missing coordinates.
    if (infos && [...infos.values()].some(info => !info || typeof info.text !== "string")) return false;
    markEdges(element, nodes, owns);
    const groups = new Map();
    for (const node of nodes) {
      delete node.dataset.sourceMathSpacing;
      delete node.dataset.mathGapBefore;
      delete node.dataset.mathGapAfter;
      const info = infos ? infos.get(node) : context.getSectionInfo(node);
      // Live Preview widgets/hover renders without source coordinates are left
      // unchanged. The native editor already displays the real blank lines.
      if (!info || typeof info.text !== "string") continue;
      const key = `${info.lineStart}:${info.lineEnd}`;
      if (!groups.has(key)) groups.set(key, { info, nodes: [] });
      groups.get(key).nodes.push(node);
    }
    for (const { info, nodes: group } of groups.values()) {
      let cached = this.sources.get(context.sourcePath);
      if (!cached || cached.text !== info.text) {
        cached = { text: info.text, displays: displaysIn(info.text) };
        if (this.sources.size >= 20) this.sources.delete(this.sources.keys().next().value);
        this.sources.set(context.sourcePath, cached);
      }
      const candidates = cached.displays.filter(item => item.start >= info.lineStart && item.end <= info.lineEnd);
      for (let i = 0; i < group.length; i++) {
        const node = group[i];
        let display = candidates.length === group.length ? candidates[i] : null;
        if (!display && !node.classList.contains("is-loaded")) {
          const matching = candidates.filter(item => normalized(item.text) === normalized(node.textContent));
          if (matching.length === 1) display = matching[0];
        }
        if (!display) {
          delete node.dataset.sourceMathSpacing;
          delete node.dataset.mathGapBefore;
          delete node.dataset.mathGapAfter;
          continue; // Never guess a source location.
        }
        node.dataset.sourceMathSpacing = "true";
        node.dataset.mathGapBefore = display.before;
        node.dataset.mathGapAfter = display.after;
      }
    }
    return true;
  }
}
module.exports = MathParagraphSpacing;
// Pure parser exported for regression tests; not used as an Obsidian API.
module.exports.displaysIn = displaysIn;
