'use strict';
// Original compatibility adapter for the inspected 1.14.5 / 1.15.1 desktop dialogs.
// The export-popup adapter must consume localPdfMarginsMm before Electron IPC.
const DEFAULT_MARGINS = Object.freeze({ top: 20, right: 20, bottom: 20, left: 20 });
const SIDES = ['top', 'right', 'bottom', 'left'];
const PAPER = Object.freeze({ A3: [297, 420], A4: [210, 297], A5: [148, 210], Legal: [215.9, 355.6], Letter: [215.9, 279.4], Tabloid: [279.4, 431.8] });
function validateMargins(value, pageSize, landscape) {
  const fail = error => ({ valid: false, error });
  if (!value || typeof value !== 'object') return fail('Enter all four margins in mm.');
  const margins = {};
  for (const side of SIDES) {
    const raw = value[side];
    if ((typeof raw !== 'number' && typeof raw !== 'string') || (typeof raw === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()))) return fail('Enter a finite number for each margin in mm.');
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) return fail('Each margin must be between 0 and 100 mm.');
    margins[side] = n;
  }
  if (margins.bottom < 12) return fail('Bottom margin must be at least 12 mm for the footer.');
  if (!Object.hasOwn(PAPER, pageSize) || typeof landscape !== 'boolean') return fail('Unsupported paper size or orientation.');
  const dimensions = PAPER[pageSize], width = dimensions[landscape ? 1 : 0], height = dimensions[landscape ? 0 : 1];
  if (width - margins.left - margins.right < 30 || height - margins.top - margins.bottom < 40) return fail('Margins must leave at least 30 mm width and 40 mm height.');
  return { valid: true, margins };
}
function suggestedPdfBasename(title, fallback) {
  // A suggestion only: the native Save dialog still owns the final path/name.
  const clean = String(title).trim().replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '-').replace(/[. ]+$/g, '').replace(/\.pdf$/i, '');
  return clean && !/^\.+$/.test(clean) ? clean : fallback;
}
function installMarginDialogBridge({ Modal, Setting } = {}, { app, appVersion, getPreferences, onPreferences, warn } = {}) {
  const skip = reason => ({ installed: false, reason, cleanup() {} });
  if (!['1.14.5', '1.15.1'].includes(appVersion)) return skip('unsupported-app-version');
  const proto = Modal?.prototype, descriptor = proto && Object.getOwnPropertyDescriptor(proto, 'open');
  if (!app || typeof Setting !== 'function' || typeof descriptor?.value !== 'function' || (!descriptor.configurable && !descriptor.writable)) return skip('unsupported-modal-api');
  let active = true;
  const records = new Map();
  const notify = message => { try { warn?.(message); } catch (_) { /* Diagnostics must not break native export. */ } };
  const optionsAre = (component, expected) => {
    const select = component?.selectEl;
    return typeof component?.getValue === 'function' && select && Array.from(select.options || []).map(o => o.value).sort().join('|') === [...expected].sort().join('|');
  };
  function identify(modal) {
    const p = Object.getPrototypeOf(modal);
    if (!(modal instanceof Modal) || modal.app !== app || !modal.file || typeof modal.file.path !== 'string' || !modal.file.path.endsWith('.md')) return null;
    if (!['printToPdf', 'print', 'testPrint'].every(key => typeof Object.getOwnPropertyDescriptor(p, key)?.value === 'function')) return null;
    if (!['includeName', 'landscape', 'scaleFactor'].every(key => typeof modal[key]?.getValue === 'function')) return null;
    if (!optionsAre(modal.marginsType, ['0', '2', '1']) || !optionsAre(modal.pageSize, Object.keys(PAPER))) return null;
    const row = modal.marginsType.selectEl.closest?.('.setting-item');
    if (!row || !modal.contentEl?.contains(row) || !modal.buttonContainerEl?.contains(modal.ctaEl) || typeof modal.ctaEl?.addEventListener !== 'function' || typeof modal.onClose !== 'function') return null;
    if (!modal.modalEl?.classList?.contains('mod-narrow') || !modal.containerEl?.classList?.contains('mod-confirmation')) return null;
    // Do not replace an existing per-instance export/close owner.
    if (Object.hasOwn(modal, 'printToPdf') || Object.hasOwn(modal, 'onClose') || !Object.isExtensible(modal)) return null;
    const file = Object.getOwnPropertyDescriptor(modal, 'file');
    if (!file?.writable || !('value' in file)) return null;
    return row;
  }
  function augment(modal, row) {
    const doc = modal.contentEl.ownerDocument, inputs = {}, elements = [];
    const record = { alive: true, snapshot: null, layoutSnapshot: null, enabled: true, sectionPages: true, includeDate: true, dateSnapshot: null, title: modal.file.path.split('/').pop().replace(/\.md$/i, ''), titleSnapshot: null, lastValid: { ...DEFAULT_MARGINS }, handoff: false };
    let previousDisplay = row.style.getPropertyValue('display'), previousPriority = row.style.getPropertyPriority('display');
    let hiding = false;
    const showNative = () => {
      if (hiding && row.style.getPropertyValue('display') === 'none' && row.style.getPropertyPriority('display') === 'important') {
        if (previousDisplay) row.style.setProperty('display', previousDisplay, previousPriority); else row.style.removeProperty('display');
      }
      hiding = false;
    };
    const display = () => {
      if (record.enabled) {
        if (!hiding) { previousDisplay = row.style.getPropertyValue('display'); previousPriority = row.style.getPropertyPriority('display'); }
        row.style.setProperty('display', 'none', 'important'); hiding = true;
      } else showNative();
      for (const input of Object.values(inputs)) input.disabled = !record.enabled;
    };
    const nativePrint = modal.printToPdf, nativeClose = modal.onClose;
    let suggestedFile;
    function restoreFile() {
      if (suggestedFile && modal.file === suggestedFile.after) modal.file = suggestedFile.before;
      suggestedFile = null;
    }
    function suggestFile() {
      restoreFile();
      const before = modal.file;
      const fallback = before.path.split('/').pop().replace(/\.md$/i, '');
      const after = Object.create(before, { basename: { value: suggestedPdfBasename(record.title, fallback), configurable: true } });
      suggestedFile = { before, after }; modal.file = after;
      // Reviewed native click handler reads file.basename synchronously when
      // opening Save. Restore before its await resumes: never substitute the
      // research file during rendering, nor patch any shared dialog/IPC object.
      queueMicrotask(restoreFile);
    }
    function print(options, ...args) {
      restoreFile();
      const snapshot = record.snapshot, layout = record.layoutSnapshot, includeDate = record.dateSnapshot, title = record.titleSnapshot;
      record.snapshot = null; record.layoutSnapshot = null; record.dateSnapshot = null; record.titleSnapshot = null;
      const copied = active && record.alive && layout !== null
        ? { ...options, localPdfSectionPages: layout, localPdfIncludeDate: includeDate, localPdfTitle: title, ...(snapshot ? { localPdfMarginsMm: { ...snapshot } } : {}) } : options;
      return Reflect.apply(nativePrint, this, [copied, ...args]);
    }
    function close(...args) {
      // onClose and the base close callback may synchronously open other modals.
      // Their discovery pass must not prune this detached dialog before native print.
      record.handoff = true;
      try { return Reflect.apply(nativeClose, this, args); }
      finally { queueMicrotask(() => { record.handoff = false; if (!modal.isOpen) cleanup(); }); }
    }
    function cleanup() {
      if (!record.alive) return;
      restoreFile();
      record.alive = false; record.snapshot = null; record.layoutSnapshot = null; record.dateSnapshot = null; record.titleSnapshot = null;
      modal.ctaEl.removeEventListener('click', capture, true);
      showNative(); elements.forEach(el => el.remove());
      if (Object.getOwnPropertyDescriptor(modal, 'printToPdf')?.value === print) delete modal.printToPdf;
      if (Object.getOwnPropertyDescriptor(modal, 'onClose')?.value === close) delete modal.onClose;
      records.delete(modal);
    }
    let errorEl;
    function capture(event) {
      record.snapshot = null; record.layoutSnapshot = null; record.dateSnapshot = null; record.titleSnapshot = null;
      if (!active || !record.alive) return;
      const result = validateMargins(Object.fromEntries(SIDES.map(side => [side, inputs[side].value])), modal.pageSize.getValue(), modal.landscape.getValue());
      errorEl.textContent = record.enabled && !result.valid ? result.error : '';
      for (const input of Object.values(inputs)) input.setAttribute('aria-invalid', String(record.enabled && !result.valid));
      if (record.enabled && !result.valid) {
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if (record.enabled) record.snapshot = { ...result.margins };
      record.layoutSnapshot = record.sectionPages;
      record.dateSnapshot = record.includeDate;
      record.titleSnapshot = record.title;
      if (result.valid) record.lastValid = { ...result.margins };
      try {
        const saved = onPreferences?.({ enabled: record.enabled, newSectionPages: record.sectionPages, includeDate: record.includeDate, ...record.lastValid });
        if (saved && typeof saved.then === 'function') Promise.resolve(saved).catch(() => notify('PDF margin preferences could not be saved.'));
      } catch (_) { notify('PDF margin preferences could not be saved.'); }
      if (active && record.alive) suggestFile();
    }
    record.cleanup = cleanup;
    records.set(modal, record);
    try {
      let prefs;
      try { prefs = getPreferences?.(); } catch (_) { notify('PDF margin preferences could not be read.'); }
      // Normalize stored fields against the largest paper, not the current selection:
      // valid saved margins may need user adjustment on smaller paper, not silent reset.
      const initial = validateMargins(prefs, 'A3', false);
      const values = initial.valid ? initial.margins : DEFAULT_MARGINS;
      record.enabled = typeof prefs?.enabled === 'boolean' ? prefs.enabled : true;
      record.sectionPages = typeof prefs?.newSectionPages === 'boolean' ? prefs.newSectionPages : true;
      record.includeDate = typeof prefs?.includeDate === 'boolean' ? prefs.includeDate : true;
      record.lastValid = { top: values.top, right: values.right, bottom: values.bottom, left: values.left };
      const title = new Setting(modal.contentEl).setName('Title');
      title.setDesc?.('Defaults to this note’s filename. Also suggests the PDF filename in Save; the note itself is unchanged.');
      elements.push(title.settingEl);
      title.addText(component => component.setValue(record.title).onChange(value => { record.title = value; }));
      const sections = new Setting(modal.contentEl).setName('Start each section on a new page');
      sections.setDesc?.('H1 body sections only. Title, Contents and generated References stay separate.');
      elements.push(sections.settingEl);
      sections.addToggle(component => component.setValue(record.sectionPages).onChange(value => { record.sectionPages = value; }));
      const toggle = new Setting(modal.contentEl).setName('Exact PDF margins (mm)');
      elements.push(toggle.settingEl);
      toggle.addToggle(component => component.setValue(record.enabled).onChange(value => { record.enabled = value; display(); if (!value) errorEl.textContent = ''; }));
      const date = new Setting(modal.contentEl).setName('Include date');
      date.setDesc?.('Today’s date on the title page (yyyy-mm-dd).');
      elements.push(date.settingEl);
      date.addToggle(component => component.setValue(record.includeDate).onChange(value => { record.includeDate = value; }));
      const fields = new Setting(modal.contentEl).setName('Margins (mm)');
      elements.push(fields.settingEl);
      fields.settingEl.classList.add('local-pdf-margins-values');
      fields.controlEl.classList.add('local-pdf-margin-fields');
      for (const side of SIDES) {
        const label = doc.createElement('label');
        label.textContent = side[0].toUpperCase() + side.slice(1) + ' (mm) ';
        const input = doc.createElement('input');
        input.type = 'number'; input.min = side === 'bottom' ? '12' : '0'; input.max = '100'; input.step = '0.1'; input.value = String(values[side]);
        label.appendChild(input); fields.controlEl.appendChild(label); inputs[side] = input;
      }
      errorEl = doc.createElement('div');
      errorEl.classList.add('local-pdf-margin-error'); errorEl.setAttribute('role', 'status'); errorEl.setAttribute('aria-live', 'polite'); errorEl.setAttribute('aria-atomic', 'true');
      elements.push(errorEl);
      let anchor = row;
      for (const el of elements) { anchor.after(el); anchor = el; }
      Object.defineProperty(modal, 'printToPdf', { configurable: true, writable: true, value: print });
      Object.defineProperty(modal, 'onClose', { configurable: true, writable: true, value: close });
      modal.ctaEl.addEventListener('click', capture, true);
      display();
    } catch (error) { cleanup(); throw error; }
  }
  function open(...args) {
    if (active) {
      try {
        // Disconnected stale dialogs must not accumulate if another owner suppresses onClose.
        for (const [modal, record] of records) if (!record.handoff && !modal.isOpen && !modal.containerEl.isConnected) record.cleanup();
        if (!records.has(this)) { const row = identify(this); if (row) augment(this, row); }
      } catch (_) { notify('Exact PDF margin controls could not be added; native presets remain available.'); }
    }
    try { return Reflect.apply(descriptor.value, this, args); }
    catch (error) { records.get(this)?.cleanup(); throw error; }
  }
  try { Object.defineProperty(proto, 'open', { ...descriptor, value: open }); }
  catch (_) { return skip('unsupported-modal-api'); }
  return { installed: true, reason: null, cleanup() {
    active = false;
    if (Object.getOwnPropertyDescriptor(proto, 'open')?.value === open) Object.defineProperty(proto, 'open', descriptor);
    for (const record of [...records.values()]) record.cleanup();
  } };
}
module.exports = { DEFAULT_MARGINS, validateMargins, suggestedPdfBasename, installMarginDialogBridge };
