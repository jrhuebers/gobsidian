'use strict';
// Read native Chromium PDF destinations, never estimate pages from screen DOM.
// Draft PDFs exist only in memory; the user's final file is saved by Obsidian.
async function destinationPages(bytes, ids, loadPdfJs) {
  const pdfjs = await loadPdfJs();
  if (typeof pdfjs?.getDocument !== 'function') throw new Error('PDF.js is unavailable');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
  let pdf;
  try {
    pdf = await task.promise;
    if (!Number.isInteger(pdf.numPages) || pdf.numPages < 1 || pdf.numPages > 9999) throw new Error('Unsupported PDF page count');
    const pages = [];
    for (const id of ids) {
      const dest = await pdf.getDestination(id);
      if (!Array.isArray(dest) || !dest.length) throw new Error('Missing PDF destination: ' + id);
      const index = Number.isInteger(dest[0]) ? dest[0] : await pdf.getPageIndex(dest[0]);
      if (!Number.isInteger(index) || index < 0 || index >= pdf.numPages) throw new Error('Invalid PDF destination page');
      pages.push(index + 1);
    }
    return { pages, count: pdf.numPages };
  } finally {
    if (pdf) await pdf.destroy(); else await task.destroy?.();
  }
}
async function fillTocPages(win, options, { loadPdfJs, isActive = () => true } = {}) {
  const toc = win.document.querySelector('nav.local-pdf-toc');
  if (!toc) return;
  const links = [...toc.querySelectorAll('a.local-pdf-toc-link')];
  if (!links.length) return;
  if (typeof loadPdfJs !== 'function') throw new Error('The public PDF.js loader is unavailable');
  const contents = win.electron?.remote?.getCurrentWebContents?.();
  // A copied remote binding must never accidentally print the main vault window.
  if (!contents || contents.getURL?.() !== 'about:blank' || typeof contents.printToPDF !== 'function') throw new Error('The export popup PDF API is unavailable');
  const ids = links.map(link => {
    const href = link.getAttribute('href');
    if (!href?.startsWith('#')) throw new Error('Invalid Contents destination');
    return decodeURIComponent(href.slice(1));
  });
  const cells = links.map(link => link.querySelector('.local-pdf-toc-page'));
  if (cells.some(cell => !cell)) throw new Error('Missing Contents page column');
  await win.document.fonts?.ready;
  if (!isActive()) return;
  // A reused popup must not verify with a previous fallback's hidden columns
  // and then reveal them only after verification (which could change pagination).
  toc.querySelector('.local-pdf-toc-warning')?.remove?.();
  delete toc.dataset.pageNumbers;
  cells.forEach(cell => { cell.textContent = ''; });
  // Layout options are copied from the exact final native request. No draft file,
  // viewer launch, additional engine, or settings write is involved.
  const draft = { ...options };
  delete draft.filepath; delete draft.open;
  let previous;
  for (let pass = 0; pass < 3; pass++) {
    if (!isActive()) return;
    const bytes = await contents.printToPDF(draft);
    if (!isActive()) return;
    const result = await destinationPages(bytes, ids, async () => {
      const api = await loadPdfJs();
      if (!isActive()) throw new Error('PDF export cancelled');
      return api;
    });
    if (!isActive()) return;
    if (previous && previous.count === result.count && previous.pages.every((p, i) => p === result.pages[i])) {
      toc.dataset.pageNumbers = 'verified';
      return;
    }
    result.pages.forEach((page, i) => { cells[i].textContent = String(page); });
    previous = result;
  }
  throw new Error('Contents pagination did not stabilise');
}
function clearTocPages(win, reason) {
  const toc = win.document.querySelector('nav.local-pdf-toc');
  if (!toc) return;
  toc.querySelectorAll('.local-pdf-toc-page').forEach(cell => { cell.textContent = ''; });
  toc.dataset.pageNumbers = 'unavailable';
  let warning = toc.querySelector('.local-pdf-toc-warning');
  if (!warning) {
    warning = win.document.createElement('p'); warning.className = 'local-pdf-toc-warning';
    toc.append(warning);
  }
  warning.textContent = 'Contents page numbers unavailable. Use the linked entries or PDF bookmarks.';
  // Do not embed runtime paths/errors in the research PDF.
  void reason;
}
module.exports = { destinationPages, fillTocPages, clearTocPages };
