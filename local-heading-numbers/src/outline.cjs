'use strict';
const { fillTocPages, clearTocPages } = require('./toc-pages.cjs');
// Original, export-window-only compatibility adapter. This private Obsidian
// transport contract was inspected for 1.14.5 / 1.15.1; do not guess after app upgrades.
function installOutlineBridge(win, { appVersion, mainWindow, loadPdfJs, warn } = {}) {
  const skip = reason => ({ installed: false, reason, cleanup() {} });
  if (!win || win === mainWindow) return skip('not-export-popup');
  let original, ipc, descriptor;
  try {
    if (win.location?.href !== 'about:blank' || !win.electron) return skip('not-export-popup');
    if (!['1.14.5', '1.15.1'].includes(appVersion)) return skip('unsupported-app-version');
    const major = Number.parseInt(win.process?.versions?.electron || '', 10);
    if (Number.isFinite(major) && major < 29) return skip('installer-engine-too-old');
    descriptor = Object.getOwnPropertyDescriptor(win, 'electron');
    if (!descriptor?.writable || !('value' in descriptor)) return skip('unsupported-window-binding');
    original = win.electron; ipc = original.ipcRenderer;
    if (typeof ipc?.send !== 'function' || typeof ipc?.once !== 'function') return skip('unsupported-print-transport');
  } catch (_) { return skip('unsupported-window-binding'); }
  const originalSend = ipc.send;
  let active = true, exportStyle, pending = false, titleEdit;
  const send = (channel, ...args) => {
    if (active && channel === 'print-to-pdf' && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0]) && typeof args[0].filepath === 'string') {
      if (pending) throw new Error('A PDF export is already being prepared.');
      // Copy, never mutate the user's native options or persisted PDF settings.
      // Chromium needs tagging as well as outline generation for bookmarks.
      args[0] = { ...args[0], generateTaggedPDF: true, generateDocumentOutline: true };
      const rules = [];
      if (Object.prototype.hasOwnProperty.call(args[0], 'localPdfMarginsMm')) {
        const m = args[0].localPdfMarginsMm;
        if (!m || Array.isArray(m) || !['top', 'right', 'bottom', 'left'].every(k => typeof m[k] === 'number' && Number.isFinite(m[k]) && m[k] >= 0 && m[k] <= 100) || m.bottom < 12) {
          throw new Error('Invalid exact PDF margins; export stopped rather than using different margins.');
        }
        // CSS is the ONE authority for custom page margins: the existing footer
        // @page rule otherwise overrides Electron's bottom-margin option. All
        // four sides are literal validated mm, never settings-derived CSS text.
        rules.push('@page { margin: ' + ['top', 'right', 'bottom', 'left'].map(k => m[k] + 'mm').join(' ') + '; }');
        delete args[0].localPdfMarginsMm;
        delete args[0].margins;
        delete args[0].marginsType;
      }
      if (Object.prototype.hasOwnProperty.call(args[0], 'localPdfSectionPages')) {
        if (typeof args[0].localPdfSectionPages !== 'boolean') throw new Error('Invalid PDF section-page option; export stopped.');
        if (!args[0].localPdfSectionPages) rules.push(
          '.print .markdown-preview-view.markdown-rendered h1[data-heading] { break-before: auto; margin-block-start: var(--p-spacing, 1em); }' +
          '.print .markdown-preview-view.markdown-rendered .local-pdf-first-section > h1[data-heading] { margin-block-start: 0; }'
        );
        delete args[0].localPdfSectionPages;
      }
      if (Object.prototype.hasOwnProperty.call(args[0], 'localPdfIncludeDate')) {
        if (typeof args[0].localPdfIncludeDate !== 'boolean') throw new Error('Invalid PDF date option; export stopped.');
        const date = win.document?.querySelector?.('.local-pdf-date');
        if (date) date.hidden = !args[0].localPdfIncludeDate;
        delete args[0].localPdfIncludeDate;
      }
      if (Object.prototype.hasOwnProperty.call(args[0], 'localPdfTitle')) {
        if (typeof args[0].localPdfTitle !== 'string') throw new Error('Invalid PDF title; export stopped.');
        const title = win.document?.querySelector?.('.local-pdf-document-title');
        if (title) {
          if (!titleEdit || titleEdit.node !== title) titleEdit = { node: title, before: title.textContent, children: title.childNodes ? [...title.childNodes] : null };
          titleEdit.after = args[0].localPdfTitle;
          title.textContent = titleEdit.after; // Literal text, never HTML/Markdown.
        }
        delete args[0].localPdfTitle;
      }
      let style;
      if (rules.length) {
        style = win.document.createElement('style'); style.dataset.localPdfLayout = '';
        style.textContent = '@media print { ' + rules.join(' ') + ' }';
        win.document.head.append(style);
      }
      exportStyle?.remove(); exportStyle = style;
      if (win.document?.querySelector?.('nav.local-pdf-toc')) {
        pending = true;
        void (async () => {
          try { await fillTocPages(win, args[0], { loadPdfJs, isActive: () => active }); }
          catch (_) {
            if (active) {
              clearTocPages(win);
              try { warn?.('Contents page numbers could not be verified; the PDF will show a warning instead of guessed numbers.'); } catch (_) {}
            }
          }
          finally { pending = false; }
          if (active) Reflect.apply(originalSend, ipc, [channel, ...args]);
        })().catch(error => {
          console.error('Local PDF export transport failed:', error);
          if (active) { try { warn?.('Native PDF saving could not start. Close this export and try again.'); } catch (_) {} }
        });
        return;
      }
    }
    return Reflect.apply(originalSend, ipc, [channel, ...args]);
  };
  const scopedIPC = new Proxy(ipc, { get(target, key) {
    if (key === 'send') return send;
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  const scopedElectron = new Proxy(original, { get(target, key) {
    return key === 'ipcRenderer' ? scopedIPC : Reflect.get(target, key, target);
  } });
  try {
    win.electron = scopedElectron;
    if (win.electron !== scopedElectron) return skip('unsupported-window-binding');
  } catch (_) { return skip('unsupported-window-binding'); }
  return { installed: true, reason: null, cleanup() {
    active = false;
    exportStyle?.remove(); exportStyle = null;
    if (titleEdit && titleEdit.node.textContent === titleEdit.after) {
      if (titleEdit.children && titleEdit.node.replaceChildren) titleEdit.node.replaceChildren(...titleEdit.children);
      else titleEdit.node.textContent = titleEdit.before;
    }
    titleEdit = null;
    // No shared IPC function/prototype/global is patched. Restore only the
    // namespace on this one short-lived popup, if it is still ours.
    try { if (win.electron === scopedElectron) Object.defineProperty(win, 'electron', descriptor); }
    catch (_) { /* A closing window must not interrupt native export cleanup. */ }
  } };
}
module.exports = { installOutlineBridge };
