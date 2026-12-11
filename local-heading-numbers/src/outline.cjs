'use strict';
// Original, export-window-only compatibility adapter. This private Obsidian
// transport contract was inspected for 1.14.5; do not guess after app upgrades.
function installOutlineBridge(win, { appVersion, mainWindow } = {}) {
  const skip = reason => ({ installed: false, reason, cleanup() {} });
  if (!win || win === mainWindow) return skip('not-export-popup');
  let original, ipc, descriptor;
  try {
    if (win.location?.href !== 'about:blank' || !win.electron) return skip('not-export-popup');
    if (appVersion !== '1.14.5') return skip('unsupported-app-version');
    const major = Number.parseInt(win.process?.versions?.electron || '', 10);
    if (Number.isFinite(major) && major < 29) return skip('installer-engine-too-old');
    descriptor = Object.getOwnPropertyDescriptor(win, 'electron');
    if (!descriptor?.writable || !('value' in descriptor)) return skip('unsupported-window-binding');
    original = win.electron; ipc = original.ipcRenderer;
    if (typeof ipc?.send !== 'function' || typeof ipc?.once !== 'function') return skip('unsupported-print-transport');
  } catch (_) { return skip('unsupported-window-binding'); }
  const originalSend = ipc.send;
  let active = true;
  const send = (channel, ...args) => {
    if (active && channel === 'print-to-pdf' && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0]) && typeof args[0].filepath === 'string') {
      // Copy, never mutate the user's native options or persisted PDF settings.
      // Chromium needs tagging as well as outline generation for bookmarks.
      args[0] = { ...args[0], generateTaggedPDF: true, generateDocumentOutline: true };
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
    // No shared IPC function/prototype/global is patched. Restore only the
    // namespace on this one short-lived popup, if it is still ours.
    try { if (win.electron === scopedElectron) Object.defineProperty(win, 'electron', descriptor); }
    catch (_) { /* A closing window must not interrupt native export cleanup. */ }
  } };
}
module.exports = { installOutlineBridge };
