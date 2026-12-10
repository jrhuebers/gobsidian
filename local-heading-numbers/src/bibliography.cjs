'use strict';
// Read-only compatibility bridge, NOT a stable Obsidian API. No refresh/format
// calls: those can rebuild Reading views. Pin the inspected provider contract.
const PROVIDER = 'better-pandoc-reference-list', VERSION = '3.1.4';
function getBibliographySnapshot(app, root, sourcePath) {
  const result = { entries: [], citedKeys: [], missingKeys: [], warning: null, existing: false };
  if ([...root.querySelectorAll('.csl-bib-body')].some(n => !n.closest?.('.markdown-embed,.internal-embed'))) {
    result.existing = true; return result;
  }
  const keys = new Set();
  root.querySelectorAll('.pandoc-citation[data-citekey]').forEach(node => {
    if (node.getAttribute('data-source') !== sourcePath || node.closest?.('pre,code,.math,math,mjx-container,.metadata-container,.frontmatter,.markdown-embed,.internal-embed')) return;
    (node.getAttribute('data-citekey') || '').split('|').filter(Boolean).forEach(k => keys.add(k));
  });
  result.citedKeys = [...keys];
  if (!keys.size) {
    // Diagnose unformatted bracket citations without guessing keys/references.
    if (root.ownerDocument?.createTreeWalker) {
      const walker = root.ownerDocument.createTreeWalker(root, 4); let node;
      while ((node = walker.nextNode())) {
        if (!node.parentElement.closest('pre,code,.math,math,mjx-container,a,.metadata-container,.frontmatter,.markdown-embed,.internal-embed') && /\[@[^\]\s;,]+/.test(node.data)) {
          result.warning = 'Unformatted citations remain. Check the reference list and citation provider before exporting a final PDF.'; break;
        }
      }
    }
    return result;
  }
  try {
    const provider = app.plugins?.getPlugin?.(PROVIDER);
    if (provider?.manifest?.version !== VERSION || typeof provider?.bibManager?.getCacheForPath !== 'function') {
      result.warning = 'Automatic references unavailable: the citation provider is absent or its version needs a compatibility review.';
      result.missingKeys = [...keys]; return result;
    }
    const cache = provider.bibManager.getCacheForPath(sourcePath);
    if (!cache?.bib) {
      result.warning = 'Automatic references unavailable: the citation provider has no formatted bibliography for this note.';
      result.missingKeys = [...keys]; return result;
    }
    const found = new Set();
    cache.bib.querySelectorAll('.csl-entry[data-citekey]').forEach(entry => {
      const key = entry.getAttribute('data-citekey');
      if (!keys.has(key) || found.has(key)) return;
      const copy = entry.cloneNode(true);
      ['aria-label','aria-label-position','data-tooltip-position','tabindex'].forEach(a => copy.removeAttribute(a));
      result.entries.push(copy); found.add(key);
    });
    result.missingKeys = [...keys].filter(k => !found.has(k));
  } catch (_) {
    result.entries = []; result.missingKeys = [...keys];
    result.warning = 'Automatic references unavailable: the citation-provider snapshot could not be read safely.';
  }
  return result;
}
module.exports = { getBibliographySnapshot };
