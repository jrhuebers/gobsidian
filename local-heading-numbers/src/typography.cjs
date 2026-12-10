'use strict';
// Render-only TeX-style dash ligatures. Never change Markdown or attributes.
const PROTECTED = 'pre,code,kbd,samp,script,style,textarea,input,svg,math,.math,.MathJax,mjx-container,a,.internal-link,.external-link,.metadata-container,.frontmatter,.custom-heading-decorator';
function smartDashes(text) {
  return text.replace(/(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>]+|---|--/gi,
    run => run === '---' ? '—' : run === '--' ? '–' : run);
}
function decorateDashes(element, edits) {
  if (element.closest(PROTECTED)) return;
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  let node;
  while ((node = walker.nextNode())) {
    if (!node.data.includes('--') || node.parentElement.closest(PROTECTED)) continue;
    const before = node.data, after = smartDashes(before);
    node.data = after; edits.push({ node, before, after });
  }
}
function restoreDashes(edits) {
  for (const { node, before, after } of edits) if (node.data === after) node.data = before;
  edits.length = 0;
}
module.exports = { smartDashes, decorateDashes, restoreDashes };
