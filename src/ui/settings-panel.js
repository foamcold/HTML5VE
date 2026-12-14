import {
  SPECS,
  clamp,
  getSetting,
  normalizeSetting,
  setSetting
} from '../core/config.js';
import { appendNodes, clearChildren, containsDeep, h, stopEvent } from '../core/dom.js';
import { getKeyCode, isModifierOnly, mouseDblKeyId, mouseKeyId } from '../core/keys.js';
import { PANEL_CSS } from './panel.css.js';

export const DEFAULT_HOTKEY_PAGE_SIZE = 10;
export const HOTKEY_PAGE_SIZES = [5, 10, 15, 20];

const GUARD_EVENTS = ['click', 'auxclick', 'contextmenu', 'dblclick'];
const DOUBLE_CLICK_CAPTURE_WINDOW = 350;
const STATUS_TOAST_MS = 2000;
const STATUS_TOAST_ERROR_MS = 3200;

export class SettingsPanel {
  constructor(ctx, actions) {
    this.ctx = ctx;
    this.actions = actions;
    this.sidebar = null;
    this.started = false;
    this.pendingOpen = false;
    this.hotkeyTableBody = null;
    this.hotkeyStatus = null;
    this.speedRuleList = null;
    this.seekRuleList = null;
    this._statusTimer = null;
    this._statusClearTimer = null;
    this.hotkeyPageSize = DEFAULT_HOTKEY_PAGE_SIZE;
    this.hotkeyPage = 1;
    this.hotkeySearchQuery = '';
    this.hotkeySearchInput = null;
    this.hotkeyPagination = null;
    this.hotkeyPageInfo = null;
    this.hotkeyPrevButton = null;
    this.hotkeyNextButton = null;
    this.hotkeyResultInfo = null;
    this.hotkeyPageSizeSelect = null;
    this.boostDiagnostic = null;

    this.captureActionId = null;
    this.capturePendingCode = 0;
    this.capturePendingPhysical = '';
    this.captureButton = null;
    this.captureCancelButton = null;
    this.captureAddButton = null;
    this.captureRow = null;
    this.capturePrevious = null;
    this.captureAppend = false;
    this.captureChanged = false;
    this.captureLeftClickTimer = null;
    this._guardFn = null;
    this._guardUntil = 0;
    this._guardTimer = null;

    this.onCaptureKeyDown = this.onCaptureKeyDown.bind(this);
    this.onCaptureKeyPress = this.onCaptureKeyPress.bind(this);
    this.onCaptureKeyUp = this.onCaptureKeyUp.bind(this);
    this.onCaptureMouseDown = this.onCaptureMouseDown.bind(this);
    this.onCaptureMouseUp = this.onCaptureMouseUp.bind(this);
    this.onCaptureContextMenu = this.onCaptureContextMenu.bind(this);
    this.onCaptureSelectStart = this.onCaptureSelectStart.bind(this);
  }

  getActionInfo(id) {
    const MSG = this.ctx.MSG || {};
    const speedRule = this.actions.getSpeedRule?.(id);
    if (speedRule) {
      const rate = String(speedRule.rate);
      if (speedRule.mode === 'hold') {
        return {
          label: (MSG.speedRuleHoldActionLabel || 'Hold speed (%sx)').replace('%s', rate),
          desc: (MSG.speedRuleHoldActionDesc || '').replace('%s', rate)
        };
      }
      return {
        label: (MSG.speedRuleTapActionLabel || 'Set speed (%sx)').replace('%s', rate),
        desc: (MSG.speedRuleTapActionDesc || '').replace('%s', rate)
      };
    }
    const seekRule = this.actions.getSeekRule?.(id);
    if (seekRule) {
      const pct = String(seekRule.percent);
      return {
        label: (MSG.seekRuleActionLabel || 'Seek to %s%').replace('%s', pct),
        desc: (MSG.seekRuleActionDesc || '').replace('%s', pct)
      };
    }
    return MSG.hotkeyActions?.[id] || {};
  }

  clearHotkeyStatusTimers() {
    clearTimeout(this._statusTimer);
    clearTimeout(this._statusClearTimer);
    this._statusTimer = this._statusClearTimer = null;
  }

  setHotkeyStatus(msg, error = false, { sticky = false } = {}) {
    this.clearHotkeyStatusTimers();
    const el = this.hotkeyStatus;
    if (!el) return;
    if (!msg) {
      el.classList.remove('is-visible', 'is-error');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.classList.toggle('is-error', !!error);
    el.classList.add('is-visible');
    if (!sticky) {
      this._statusTimer = setTimeout(() => {
        this._statusTimer = null;
        el.classList.remove('is-visible');
        this._statusClearTimer = setTimeout(() => {
          this._statusClearTimer = null;
          if (!el.classList.contains('is-visible')) {
            el.classList.remove('is-error');
            el.textContent = '';
          }
        }, 200);
        this._statusClearTimer?.unref?.();
      }, error ? STATUS_TOAST_ERROR_MS : STATUS_TOAST_MS);
      this._statusTimer?.unref?.();
    }
  }

  // ---- Search & pagination ----

  getHotkeyEntries() {
    return this.actions.getDefinitions().map(def => ({ type: 'action', definition: def }));
  }

  getEntrySearchText(entry) {
    const id = entry?.definition?.id || '';
    const info = this.getActionInfo(id);
    const keys = this.actions.getConfiguredKeys(id);
    const labels = keys.map(k => this.actions.formatKey(k) || k);
    return [id, info.label, info.desc, ...keys, ...labels].map(v => String(v ?? '')).join(' ').toLocaleLowerCase();
  }

  getFilteredHotkeyEntries(query = this.hotkeySearchQuery) {
    const terms = String(query ?? '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const entries = this.getHotkeyEntries();
    if (!terms.length) return entries;
    return entries.filter(e => {
      const hay = this.getEntrySearchText(e);
      return terms.every(t => hay.includes(t));
    });
  }

  filterHotkeyEntries(query = this.hotkeySearchQuery) { return this.getFilteredHotkeyEntries(query); }

  normalizeHotkeyPageSize(v) {
    const n = Math.floor(Number(v));
    return HOTKEY_PAGE_SIZES.includes(n) ? n : DEFAULT_HOTKEY_PAGE_SIZE;
  }

  setHotkeyPageSize(size) {
    const next = this.normalizeHotkeyPageSize(size);
    if (next === this.hotkeyPageSize) return false;
    this.hotkeyPageSize = next;
    this.hotkeyPage = 1;
    if (this.hotkeyPageSizeSelect) this.hotkeyPageSizeSelect.value = String(next);
    this.renderHotkeyRows();
    return true;
  }

  getHotkeyPageCount(entries = this.getFilteredHotkeyEntries()) {
    return Math.max(1, Math.ceil(entries.length / Math.max(1, this.hotkeyPageSize)));
  }

  getHotkeyPageEntries(entries = this.getFilteredHotkeyEntries()) {
    const count = this.getHotkeyPageCount(entries);
    this.hotkeyPage = clamp(Math.floor(Number(this.hotkeyPage) || 1), 1, count);
    const start = (this.hotkeyPage - 1) * this.hotkeyPageSize;
    return entries.slice(start, start + this.hotkeyPageSize);
  }

  setHotkeySearch(query) {
    if (this.captureActionId) {
      this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
      return false;
    }
    this.hotkeySearchQuery = String(query ?? '');
    this.hotkeyPage = 1;
    if (this.hotkeySearchInput && this.hotkeySearchInput.value !== this.hotkeySearchQuery) {
      this.hotkeySearchInput.value = this.hotkeySearchQuery;
    }
    this.renderHotkeyRows();
    return true;
  }

  setHotkeyPage(page) {
    if (this.captureActionId) {
      this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
      return false;
    }
    const n = Number(page);
    this.hotkeyPage = Number.isFinite(n) ? clamp(Math.floor(n), 1, this.getHotkeyPageCount()) : 1;
    this.renderHotkeyRows();
    return true;
  }

  // ---- Hotkey row rendering & mutations ----

  buildKeyChip(id, key, hold) {
    const doc = this.ctx.doc;
    const MSG = this.ctx.MSG;
    const label = h(doc, 'span', { className: 'h5-chip-label', text: this.actions.formatKey(key) || String(key) });
    const remove = h(doc, 'button', {
      type: 'button',
      className: 'h5-chip-x',
      text: '\u00d7',
      title: MSG.hotkeyRemoveShortcut,
      'aria-label': `${MSG.hotkeyRemoveShortcut}: ${label.textContent}`
    });
    remove.addEventListener('click', ev => { ev.stopPropagation(); this.removeShortcut(id, key); });
    return h(doc, 'span', { className: hold ? 'h5-chip is-hold' : 'h5-chip' }, [label, remove]);
  }

  buildHotkeyRows(entries = this.getHotkeyPageEntries()) {
    const doc = this.ctx.doc;
    const MSG = this.ctx.MSG;
    const conflicts = this.actions.getConflicts();
    return entries.map(entry => {
      const def = entry?.type === 'action' ? entry.definition : entry;
      if (!def) return null;
      const id = def.id;
      const enabled = this.actions.isEnabled(id);
      const info = this.getActionInfo(id);
      const keys = this.actions.getConfiguredKeys(id);
      const hold = this.actions.isHoldAction(id);
      const conflict = conflicts.find(c => c.id === id || c.winner === id);

      const toggle = h(doc, 'input', {
        type: 'checkbox', className: 'h5-switch', checked: enabled,
        'aria-label': `${MSG.hotkeyEnabled}: ${info.label || id}`
      });
      toggle.addEventListener('change', () => this.toggleAction(id, toggle));

      const descText = conflict ? `${info.desc || ''}${info.desc ? ' \u00b7 ' : ''}${MSG.hotkeyConflict}` : (info.desc || '');
      const desc = h(doc, 'div', {
        className: conflict ? 'h5-hk-desc is-error' : 'h5-hk-desc',
        text: descText,
        title: descText
      });
      const main = h(doc, 'div', { className: 'h5-hk-main' }, [
        h(doc, 'div', { className: 'h5-hk-name' }, [
          h(doc, 'span', { className: 'h5-hk-name-text', text: info.label || id, title: info.label || id }),
          h(doc, 'span', { className: hold ? 'h5-badge is-hold' : 'h5-badge', text: hold ? MSG.hotkeyHoldBadge : MSG.hotkeyTapBadge })
        ]),
        desc
      ]);

      const recordBtn = h(doc, 'button', {
        type: 'button', className: 'h5-chip is-recording', text: MSG.hotkeyRecording,
        title: MSG.hotkeyRecording, 'aria-label': `${MSG.hotkeyRecording}: ${info.label || id}`
      });
      recordBtn.style.display = 'none';
      recordBtn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); });

      const cancelBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn is-danger', text: MSG.hotkeyCancel,
        title: MSG.hotkeyRecordingCancel || MSG.hotkeyCancel
      });
      cancelBtn.style.display = 'none';
      cancelBtn.addEventListener('click', () => this.cancelCapture());

      const keyCell = h(doc, 'div', { className: 'h5-hk-keys' },
        keys.length
          ? keys.map(k => this.buildKeyChip(id, k, hold))
          : [h(doc, 'span', { className: 'h5-hk-desc', text: enabled ? MSG.hotkeyUnassigned : MSG.hotkeyDisabled })]
      );
      const addBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn', text: '+',
        title: MSG.hotkeyAddShortcutTitle, 'aria-label': `${MSG.hotkeyAddShortcut}: ${info.label || id}`
      });
      addBtn.addEventListener('click', () => this.startCapture(id, recordBtn, cancelBtn, { append: true, addButton: addBtn }));
      appendNodes(keyCell, [addBtn, recordBtn, cancelBtn]);

      const speedRule = this.actions.getSpeedRule?.(id);
      const seekRule = this.actions.getSeekRule?.(id);
      const customRule = (speedRule && !speedRule.isDefault) ? 'speed' : ((seekRule && !seekRule.isDefault) ? 'seek' : null);
      const opBtn = customRule
        ? h(doc, 'button', {
            type: 'button', className: 'h5-btn is-danger', text: MSG.speedRuleDelete || 'Delete',
            title: `${MSG.speedRuleDelete || 'Delete'}: ${info.label || id}`
          })
        : h(doc, 'button', {
            type: 'button', className: 'h5-btn', text: MSG.hotkeyReset,
            title: `${MSG.hotkeyReset}: ${info.label || id}`
          });
      opBtn.addEventListener('click', () => {
        if (customRule === 'speed') this.removeSpeedRule(id);
        else if (customRule === 'seek') this.removeSeekRule(id);
        else this.resetAction(id);
      });

      return h(doc, 'div', { className: enabled ? 'h5-hk-row' : 'h5-hk-row is-off' }, [
        h(doc, 'div', { className: 'h5-hk-toggle' }, toggle),
        main,
        keyCell,
        h(doc, 'div', { style: 'text-align:right;' }, opBtn)
      ]);
    }).filter(Boolean);
  }

  renderHotkeyRows() {
    if (!this.hotkeyTableBody) return;
    const entries = this.getFilteredHotkeyEntries();
    const pageCount = this.getHotkeyPageCount(entries);
    const rows = this.buildHotkeyRows(this.getHotkeyPageEntries(entries));
    clearChildren(this.hotkeyTableBody);
    appendNodes(this.hotkeyTableBody, rows.length ? rows : [
      h(this.ctx.doc, 'div', { className: 'h5-hk-empty', text: this.ctx.MSG.hotkeySearchEmpty })
    ]);
    if (this.hotkeyPageInfo) this.hotkeyPageInfo.textContent = `${this.hotkeyPage} / ${pageCount}`;
    if (this.hotkeyResultInfo) this.hotkeyResultInfo.textContent = this.ctx.MSG.hotkeySearchResult.replace('%s', entries.length);
    if (this.hotkeyPrevButton) this.hotkeyPrevButton.disabled = this.hotkeyPage <= 1;
    if (this.hotkeyNextButton) this.hotkeyNextButton.disabled = this.hotkeyPage >= pageCount;
  }

  renderSpeedRules() {
    if (!this.speedRuleList) return;
    const doc = this.ctx.doc;
    const MSG = this.ctx.MSG;
    const rules = this.actions.getSpeedRules?.() || [];
    const spec = SPECS.defaultRate;
    const rows = rules.map(rule => {
      const id = rule.id;
      const hold = rule.mode === 'hold';
      const info = this.getActionInfo(id);
      const toggle = h(doc, 'input', {
        type: 'checkbox', className: 'h5-switch', checked: rule.enabled,
        'aria-label': `${MSG.hotkeyEnabled}: ${info.label || id}`
      });
      toggle.addEventListener('change', () => this.toggleAction(id, toggle));

      const optHold = h(doc, 'option', { value: 'hold', text: MSG.speedRuleModeHold || MSG.hotkeyHoldBadge });
      const optTap = h(doc, 'option', { value: 'tap', text: MSG.speedRuleModeTap || MSG.hotkeyTapBadge });
      if (hold) optHold.selected = true;
      else optTap.selected = true;
      const modeSelect = h(doc, 'select', {
        className: hold ? 'h5-select h5-sr-mode is-hold' : 'h5-select h5-sr-mode',
        'aria-label': MSG.speedRuleModeLabel || 'Mode'
      }, [optHold, optTap]);
      modeSelect.value = rule.mode;
      modeSelect.addEventListener('change', () => {
        this.updateSpeedRule(id, { mode: modeSelect.value }, () => { modeSelect.value = rule.mode; });
      });

      const rateInput = h(doc, 'input', {
        type: 'number', className: 'h5-input h5-sr-rate', value: rule.rate,
        min: String(spec.min), max: String(spec.max), step: String(spec.step),
        'aria-label': MSG.speedRuleRateLabel || 'Rate'
      });
      rateInput.addEventListener('change', () => {
        const nextRate = normalizeSetting('defaultRate', rateInput.value, rule.rate);
        rateInput.value = nextRate;
        this.updateSpeedRule(id, { rate: nextRate }, () => { rateInput.value = rule.rate; });
      });

      const recordBtn = h(doc, 'button', {
        type: 'button', className: 'h5-chip is-recording', text: MSG.hotkeyRecording,
        title: MSG.hotkeyRecording, 'aria-label': `${MSG.hotkeyRecording}: ${info.label || id}`
      });
      recordBtn.style.display = 'none';
      recordBtn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); });

      const cancelBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn is-danger', text: MSG.hotkeyCancel,
        title: MSG.hotkeyRecordingCancel || MSG.hotkeyCancel
      });
      cancelBtn.style.display = 'none';
      cancelBtn.addEventListener('click', () => this.cancelCapture());

      const keyCell = h(doc, 'div', { className: 'h5-hk-keys' },
        rule.keys.length
          ? rule.keys.map(k => this.buildKeyChip(id, k, hold))
          : [h(doc, 'span', { className: 'h5-hk-desc', text: rule.enabled ? MSG.hotkeyUnassigned : MSG.hotkeyDisabled })]
      );
      const addBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn', text: '+',
        title: MSG.hotkeyAddShortcutTitle, 'aria-label': `${MSG.hotkeyAddShortcut}: ${info.label || id}`
      });
      addBtn.addEventListener('click', () => this.startCapture(id, recordBtn, cancelBtn, { append: true, addButton: addBtn }));
      appendNodes(keyCell, [addBtn, recordBtn, cancelBtn]);

      const delBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn is-danger', text: MSG.speedRuleDelete || 'Delete',
        title: `${MSG.speedRuleDelete || 'Delete'}: ${info.label || id}`
      });
      delBtn.addEventListener('click', () => this.removeSpeedRule(id));

      return h(doc, 'div', { className: rule.enabled ? 'h5-sr-row' : 'h5-sr-row is-off' }, [
        h(doc, 'div', { className: 'h5-hk-toggle' }, toggle),
        modeSelect,
        h(doc, 'div', { className: 'h5-sr-rate-wrap' }, [rateInput, h(doc, 'span', { className: 'h5-unit', text: 'x' })]),
        keyCell,
        h(doc, 'div', { className: 'h5-sr-ops' }, delBtn)
      ]);
    });
    clearChildren(this.speedRuleList);
    appendNodes(this.speedRuleList, rows.length ? rows : [
      h(doc, 'div', { className: 'h5-hk-empty', text: MSG.speedRuleEmpty })
    ]);
  }

  renderSeekRules() {
    if (!this.seekRuleList) return;
    const doc = this.ctx.doc;
    const MSG = this.ctx.MSG;
    const rules = this.actions.getSeekRules?.() || [];
    const spec = SPECS.digitPercent;
    const rows = rules.map(rule => {
      const id = rule.id;
      const info = this.getActionInfo(id);
      const toggle = h(doc, 'input', {
        type: 'checkbox', className: 'h5-switch', checked: rule.enabled,
        'aria-label': `${MSG.hotkeyEnabled}: ${info.label || id}`
      });
      toggle.addEventListener('change', () => this.toggleAction(id, toggle));

      const pctInput = h(doc, 'input', {
        type: 'number', className: 'h5-input h5-sr-percent', value: rule.percent,
        min: String(spec.min), max: String(spec.max), step: String(spec.step),
        'aria-label': MSG.seekRulePercentLabel || 'Percent'
      });
      pctInput.addEventListener('change', () => {
        const nextPct = normalizeSetting('digitPercent', pctInput.value, rule.percent);
        pctInput.value = nextPct;
        this.updateSeekRule(id, { percent: nextPct }, () => { pctInput.value = rule.percent; });
      });

      const recordBtn = h(doc, 'button', {
        type: 'button', className: 'h5-chip is-recording', text: MSG.hotkeyRecording,
        title: MSG.hotkeyRecording, 'aria-label': `${MSG.hotkeyRecording}: ${info.label || id}`
      });
      recordBtn.style.display = 'none';
      recordBtn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); });

      const cancelBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn is-danger', text: MSG.hotkeyCancel,
        title: MSG.hotkeyRecordingCancel || MSG.hotkeyCancel
      });
      cancelBtn.style.display = 'none';
      cancelBtn.addEventListener('click', () => this.cancelCapture());

      const keyCell = h(doc, 'div', { className: 'h5-hk-keys' },
        rule.keys.length
          ? rule.keys.map(k => this.buildKeyChip(id, k, false))
          : [h(doc, 'span', { className: 'h5-hk-desc', text: rule.enabled ? MSG.hotkeyUnassigned : MSG.hotkeyDisabled })]
      );
      const addBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn', text: '+',
        title: MSG.hotkeyAddShortcutTitle, 'aria-label': `${MSG.hotkeyAddShortcut}: ${info.label || id}`
      });
      addBtn.addEventListener('click', () => this.startCapture(id, recordBtn, cancelBtn, { append: true, addButton: addBtn }));
      appendNodes(keyCell, [addBtn, recordBtn, cancelBtn]);

      const delBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn is-danger', text: MSG.speedRuleDelete || 'Delete',
        title: `${MSG.speedRuleDelete || 'Delete'}: ${info.label || id}`
      });
      delBtn.addEventListener('click', () => this.removeSeekRule(id));

      return h(doc, 'div', { className: rule.enabled ? 'h5-sr-row h5-seek-row' : 'h5-sr-row h5-seek-row is-off' }, [
        h(doc, 'div', { className: 'h5-hk-toggle' }, toggle),
        h(doc, 'div', { className: 'h5-sr-rate-wrap' }, [pctInput, h(doc, 'span', { className: 'h5-unit', text: '%' })]),
        keyCell,
        h(doc, 'div', { className: 'h5-sr-ops' }, delBtn)
      ]);
    });
    clearChildren(this.seekRuleList);
    appendNodes(this.seekRuleList, rows.length ? rows : [
      h(doc, 'div', { className: 'h5-hk-empty', text: MSG.seekRuleEmpty })
    ]);
  }

  renderAllRuleViews() {
    this.renderHotkeyRows();
    this.renderSpeedRules();
    this.renderSeekRules();
  }

  runMutation(fn, onFail) {
    if (this.captureActionId) {
      onFail?.();
      this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
      return;
    }
    if (!fn()) {
      onFail?.();
      const err = this.actions.getLastError();
      this.setHotkeyStatus(err?.type === 'conflict' ? this.ctx.MSG.hotkeyConflict : this.ctx.MSG.hotkeyInvalid, true);
      return;
    }
    this.actions.saveToStorage(this.ctx.GM);
    this.renderAllRuleViews();
    this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
  }

  toggleAction(id, checkbox) {
    this.runMutation(() => this.actions.setEnabled(id, checkbox.checked), () => { checkbox.checked = this.actions.isEnabled(id); });
  }

  addSpeedRule(mode = 'tap', rate = mode === 'hold' ? 3 : 2) {
    let created = null;
    this.runMutation(() => {
      created = this.actions.addSpeedRule?.({ mode, rate });
      return !!created;
    });
    return created;
  }

  updateSpeedRule(id, patch, onFail) {
    this.runMutation(() => this.actions.updateSpeedRule?.(id, patch), onFail);
  }

  removeSpeedRule(id) {
    this.runMutation(() => this.actions.removeSpeedRule?.(id));
  }

  resetSpeedRules() {
    if (this.captureActionId) this.cancelCapture();
    this.actions.resetSpeedRules?.();
    this.actions.saveToStorage(this.ctx.GM);
    this.renderAllRuleViews();
    this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
  }

  addSeekRule(percent = 50) {
    let created = null;
    this.runMutation(() => {
      created = this.actions.addSeekRule?.({ percent });
      return !!created;
    });
    return created;
  }

  updateSeekRule(id, patch, onFail) {
    this.runMutation(() => this.actions.updateSeekRule?.(id, patch), onFail);
  }

  removeSeekRule(id) {
    this.runMutation(() => this.actions.removeSeekRule?.(id));
  }

  resetSeekRules() {
    if (this.captureActionId) this.cancelCapture();
    this.actions.resetSeekRules?.();
    this.actions.saveToStorage(this.ctx.GM);
    this.renderAllRuleViews();
    this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
  }

  removeShortcut(id, key) { this.runMutation(() => this.actions.removeBinding(id, key)); }
  resetAction(id) { this.runMutation(() => this.actions.resetAction(id)); }

  resetAllHotkeys() {
    if (this.captureActionId) this.cancelCapture();
    this.actions.resetAll();
    this.actions.saveToStorage(this.ctx.GM);
    this.renderAllRuleViews();
    this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
  }

  // ---- Shortcut capture ----

  toggleCaptureListeners(add) {
    const op = add ? 'addEventListener' : 'removeEventListener';
    const w = this.ctx.win;
    w[op]('keydown', this.onCaptureKeyDown, true);
    w[op]('keypress', this.onCaptureKeyPress, true);
    w[op]('keyup', this.onCaptureKeyUp, true);
    w[op]('mousedown', this.onCaptureMouseDown, true);
    w[op]('mouseup', this.onCaptureMouseUp, true);
    w[op]('auxclick', this.onCaptureMouseUp, true);
    w[op]('contextmenu', this.onCaptureContextMenu, true);
    this.ctx.doc?.[op]?.('selectstart', this.onCaptureSelectStart, true);
  }

  startCapture(id, keyBtn, cancelBtn, { append = false, addButton = null } = {}) {
    if (!this.actions.getDefinition(id) || !keyBtn || !cancelBtn) return;
    if (this.captureActionId) {
      this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
      return;
    }
    this.captureAppend = !!append;
    this.captureActionId = id;
    this.capturePendingCode = 0;
    this.capturePendingPhysical = '';
    this.captureButton = keyBtn;
    this.captureCancelButton = cancelBtn;
    this.captureAddButton = addButton;
    this.captureRow = keyBtn.closest?.('.h5-hk-row, .h5-sr-row') || null;
    this.capturePrevious = { hadCustom: this.actions.hasCustomBinding(id), keys: this.actions.getConfiguredKeys(id) };
    this.captureChanged = false;
    this.ctx.currentSession?.resetTemporarySpeed?.();
    this.ctx.hotkeyCaptureActive = true;
    this.sidebar?.classList?.add('is-capturing');
    this.captureRow?.classList?.add('is-capturing-row');
    try { this.ctx.win?.getSelection?.()?.removeAllRanges?.(); } catch {}
    this.toggleCaptureListeners(true);
    keyBtn.classList.add('recording');
    keyBtn.textContent = this.ctx.MSG.hotkeyRecording;
    keyBtn.style.display = 'inline-flex';
    cancelBtn.style.display = 'inline-flex';
    try { keyBtn.focus?.({ preventScroll: true }); } catch {}
    if (addButton?.style) addButton.style.display = 'none';
    this.setHotkeyStatus(this.ctx.MSG.hotkeyRecording, false, { sticky: true });
  }

  clearLeftClickCapture() {
    if (this.captureLeftClickTimer) {
      clearTimeout(this.captureLeftClickTimer);
      this.captureLeftClickTimer = null;
    }
  }

  finishCapture(message = '') {
    if (!this.captureActionId) return;
    this.clearLeftClickCapture();
    this.toggleCaptureListeners(false);
    this.ctx.hotkeyCaptureActive = false;
    this.sidebar?.classList?.remove('is-capturing');
    this.captureRow?.classList?.remove('is-capturing-row');
    this.captureActionId = null;
    this.capturePendingCode = 0;
    this.capturePendingPhysical = '';
    this.captureButton = this.captureCancelButton = this.captureAddButton = this.captureRow = this.capturePrevious = null;
    this.captureAppend = this.captureChanged = false;
    if (this.hotkeySearchInput && this.hotkeySearchInput.value !== this.hotkeySearchQuery) {
      this.hotkeySearchInput.value = this.hotkeySearchQuery;
    }
    this.renderAllRuleViews();
    if (message) this.setHotkeyStatus(message);
  }

  cancelCapture() {
    if (this.captureActionId && this.captureChanged) {
      const prev = this.capturePrevious;
      this.actions.setBindings(this.captureActionId, prev?.hadCustom ? prev.keys : null);
      this.actions.saveToStorage(this.ctx.GM);
    }
    this.finishCapture(this.ctx.MSG.hotkeyCaptureCancelled);
  }

  commitCapturedKey(key) {
    if (!this.captureActionId) return false;
    const id = this.captureActionId;
    const press = this.actions.getPressType(id);
    let ok;
    if (this.captureAppend) {
      ok = this.actions.addBinding(id, key);
    } else {
      const kept = this.actions.getConfiguredKeys(id).filter(k => {
        if (k === key) return false;
        const owner = this.actions.getActionIdForKey(k, press);
        return !!owner && owner !== id;
      });
      ok = this.actions.setBindings(id, kept.concat(key));
    }
    if (!ok) {
      const err = this.actions.getLastError();
      this.setHotkeyStatus(err?.type === 'conflict' ? this.ctx.MSG.hotkeyConflict : this.ctx.MSG.hotkeyInvalid, true);
      return false;
    }
    this.captureChanged = true;
    this.actions.saveToStorage(this.ctx.GM);
    this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
    return true;
  }

  onCaptureKeyDown(ev) {
    if (!this.captureActionId) return;
    stopEvent(ev);
    this.clearLeftClickCapture();
    if (ev.repeat || this.capturePendingCode) return;
    const code = getKeyCode(ev);
    if (!code || isModifierOnly(ev, code)) {
      this.setHotkeyStatus(this.ctx.MSG.hotkeyInvalid, true);
      return;
    }
    const key = this.actions.keyId(ev);
    if (!this.commitCapturedKey(key)) return;
    this.capturePendingCode = code;
    this.capturePendingPhysical = typeof ev.code === 'string' ? ev.code : '';
    if (this.captureButton) {
      this.captureButton.textContent = `${this.actions.formatKey(key)} (${this.ctx.MSG.hotkeyRelease})`;
    }
  }

  onCaptureKeyPress(ev) { if (this.captureActionId) stopEvent(ev); }

  onCaptureKeyUp(ev) {
    if (!this.captureActionId) return;
    stopEvent(ev);
    if ((this.capturePendingCode && getKeyCode(ev) === this.capturePendingCode) ||
        (this.capturePendingPhysical && ev.code === this.capturePendingPhysical)) {
      this.finishCapture(this.ctx.MSG.hotkeySaved);
    }
  }

  isCaptureEscapeControl(target) {
    if (!target) return false;
    if (this.captureCancelButton && containsDeep(this.captureCancelButton, target)) return true;
    if (!containsDeep(this.sidebar, target)) return false;
    try { return !!target.closest?.('.h5-sidebar-close, .h5-tab'); } catch { return false; }
  }

  isCaptureControl(target) {
    if (this.captureActionId) return this.isCaptureEscapeControl(target);
    if (!target || !containsDeep(this.sidebar, target)) return false;
    if (this.captureButton && containsDeep(this.captureButton, target)) return false;
    try { return !!target.closest?.('button, input, select, textarea, a, label'); } catch { return false; }
  }

  onCaptureSelectStart(ev) {
    if (this.captureActionId) stopEvent(ev);
  }

  onCaptureMouseDown(ev) {
    if (!this.captureActionId) return;
    const t = ev.target || null;
    // Allow cancelling or closing/switching tabs during capture; treat the entire rest of the surface as capture area.
    if (this.isCaptureEscapeControl(t)) return;
    stopEvent(ev);
    try { this.ctx.win?.getSelection?.()?.removeAllRanges?.(); } catch {}
    const button = Number(ev.button);
    const key = mouseKeyId(button);
    if (key === null) {
      this.setHotkeyStatus(this.ctx.MSG.hotkeyMouseUnsupported || this.ctx.MSG.hotkeyInvalid, true);
      return;
    }

    // For tap actions, left click waits briefly so a second click anywhere in the capture area records Double-Click Left.
    if (button === 0 && !this.actions.isHoldAction(this.captureActionId)) {
      this.guardCaptureClick();
      if (this.captureLeftClickTimer) {
        this.clearLeftClickCapture();
        const dblKey = mouseDblKeyId(0);
        if (this.commitCapturedKey(dblKey)) {
          this.finishCapture(this.ctx.MSG.hotkeySaved);
        } else if (this.captureButton) {
          this.captureButton.textContent = this.ctx.MSG.hotkeyRecording;
        }
        return;
      }
      if (this.captureButton) {
        this.captureButton.textContent = this.ctx.MSG.hotkeyRecordingDoubleClick || this.ctx.MSG.hotkeyRecording;
      }
      this.setHotkeyStatus(this.ctx.MSG.hotkeyLeftClickPending || this.ctx.MSG.hotkeyRecording, false, { sticky: true });
      this.captureLeftClickTimer = setTimeout(() => {
        this.captureLeftClickTimer = null;
        if (!this.captureActionId) return;
        if (this.commitCapturedKey(key)) {
          this.finishCapture(this.ctx.MSG.hotkeySaved);
        } else if (this.captureButton) {
          this.captureButton.textContent = this.ctx.MSG.hotkeyRecording;
        }
      }, DOUBLE_CLICK_CAPTURE_WINDOW);
      this.captureLeftClickTimer?.unref?.();
      return;
    }

    this.clearLeftClickCapture();
    this.guardCaptureClick();
    if (this.commitCapturedKey(key)) {
      this.finishCapture(this.ctx.MSG.hotkeySaved);
    }
  }

  guardCaptureClick() {
    this._guardUntil = Date.now() + 450;
    if (this._guardFn) return;
    this._guardFn = ev => {
      if (this.captureActionId && this.isCaptureEscapeControl(ev.target)) return;
      if (Date.now() > this._guardUntil) return this.releaseCaptureClickGuard();
      stopEvent(ev);
    };
    for (const type of GUARD_EVENTS) this.ctx.win.addEventListener(type, this._guardFn, true);
    this._guardTimer = setTimeout(() => this.releaseCaptureClickGuard(), 500);
    this._guardTimer?.unref?.();
  }

  releaseCaptureClickGuard() {
    clearTimeout(this._guardTimer);
    if (this._guardFn) {
      for (const type of GUARD_EVENTS) this.ctx.win.removeEventListener(type, this._guardFn, true);
    }
    this._guardFn = this._guardTimer = null;
  }

  onCaptureMouseUp(ev) {
    if (this.captureActionId && !this.isCaptureEscapeControl(ev?.target)) stopEvent(ev);
  }
  onCaptureContextMenu(ev) {
    if (this.captureActionId && !this.isCaptureEscapeControl(ev?.target)) stopEvent(ev);
  }
  onCaptureBlur() { return false; }

  // ---- Boost diagnostic ----

  describeVolumeBoost() {
    const MSG = this.ctx.MSG;
    const session = this.ctx.currentSession;
    if (!session?.video) return MSG.volumeBoostDiagNone;
    const b = session.volumeBoost;
    if (b?.isUnavailable) {
      if (b.reason === 'graph') return MSG.volumeBoostDiagOwned;
      if (b.reason === 'context') return MSG.volumeBoostDiagContext;
      return MSG.volumeBoostDiagUnsupported;
    }
    if (session.boostedLevel > 1) return MSG.volumeBoostDiagActive;
    try { if (session.canBoostMediaSource?.() === false) return MSG.volumeBoostDiagCrossOrigin; } catch {}
    if (session.pendingBoostLevel > 1) return MSG.volumeBoostDiagPending;
    return MSG.volumeBoostDiagReady;
  }

  refreshVolumeBoostDiagnostic() {
    if (!this.boostDiagnostic) return;
    const msg = this.describeVolumeBoost() || '';
    this.boostDiagnostic.textContent = msg;
    this.boostDiagnostic.style.display = msg ? 'block' : 'none';
  }

  // ---- DOM construction ----

  init() {
    if (this.sidebar || !this.ctx.doc.body) return;
    this.ctx.addStyle(PANEL_CSS);
    const doc = this.ctx.doc;
    const MSG = this.ctx.MSG;
    const GM = this.ctx.GM;

    const text = (tag, className, content) => h(doc, tag, { className, text: content });
    const row = (label, desc, controls, cls = '') => h(doc, 'div', { className: cls ? `h5-row ${cls}` : 'h5-row' }, [
      h(doc, 'div', { className: 'h5-row-text' }, [
        text('span', 'h5-row-label', label),
        desc ? text('span', 'h5-row-desc', desc) : null
      ]),
      h(doc, 'div', { className: 'h5-row-control' }, controls)
    ]);
    const card = (title, hint, children, bodyCls = 'h5-card-body') => h(doc, 'section', { className: 'h5-card' }, [
      h(doc, 'div', { className: 'h5-card-head' }, [
        text('h4', 'h5-card-title', title),
        hint ? text('p', 'h5-card-hint', hint) : null
      ]),
      h(doc, 'div', { className: bodyCls }, children)
    ]);
    const numRow = (id, specName, label, desc, unitText, onCommit) => {
      const spec = SPECS[specName];
      const input = h(doc, 'input', {
        type: 'number', id, className: 'h5-input', value: getSetting(GM, specName),
        min: String(spec.min), max: String(spec.max), step: String(spec.step), 'aria-label': label
      });
      input.addEventListener('change', () => {
        const val = normalizeSetting(specName, input.value);
        input.value = val;
        setSetting(GM, specName, val);
        onCommit?.(val);
      });
      return row(label, desc, [input, text('span', 'h5-unit', unitText)]);
    };
    const switchRow = (id, key, label, desc, onCommit) => {
      const box = h(doc, 'input', {
        type: 'checkbox', id, className: 'h5-switch',
        checked: GM.getValue(key, true) !== false, 'aria-label': label
      });
      box.addEventListener('change', () => {
        GM.setValue(key, box.checked);
        onCommit?.(box.checked);
      });
      return row(label, desc, [box, text('span', 'h5-unit', '')], 'h5-row-switch');
    };

    this.boostDiagnostic = text('p', 'h5-row-desc', '');
    const playbackCard = card(MSG.settingsPlayback, null, [
      numRow('input-default-rate', 'defaultRate', MSG.defaultRateLabel, MSG.defaultRateHint, 'x', () => this.ctx.currentSession?.applyDefaultRate?.()),
      switchRow('checkbox-remember-rate', 'rememberRate', MSG.rememberRate, MSG.rememberRateHint, on => { if (on) this.ctx.currentSession?.restoreRememberedRate?.(0); }),
      numRow('input-volume-limit', 'volumeLimit', MSG.volumeLimitLabel, MSG.volumeLimitHint, '%', () => this.ctx.currentSession?.applyVolumeLimit?.()),
      switchRow('checkbox-remember-volume', 'rememberVolume', MSG.rememberVolume, null, on => { if (on) this.ctx.currentSession?.restoreRememberedVolume?.(0); }),
      this.boostDiagnostic
    ]);

    this.speedRuleList = h(doc, 'div', { className: 'h5-sr-body', role: 'group' });
    const addHoldRuleBtn = h(doc, 'button', { type: 'button', id: 'button-speed-rule-add-hold', className: 'h5-btn', text: MSG.speedRuleAddHold });
    const addTapRuleBtn = h(doc, 'button', { type: 'button', id: 'button-speed-rule-add-tap', className: 'h5-btn', text: MSG.speedRuleAddTap });
    const resetSpeedRulesBtn = h(doc, 'button', { type: 'button', id: 'button-speed-rule-reset', className: 'h5-btn is-danger', text: MSG.speedRuleReset });
    addHoldRuleBtn.addEventListener('click', () => this.addSpeedRule('hold', 3));
    addTapRuleBtn.addEventListener('click', () => this.addSpeedRule('tap', 2));
    resetSpeedRulesBtn.addEventListener('click', () => this.resetSpeedRules());

    const speedRulesCard = card(MSG.settingsSpeedRules, MSG.settingsSpeedRulesHint, [
      h(doc, 'div', { className: 'h5-sr-toolbar' }, [
        h(doc, 'div', { className: 'h5-sr-toolbar-left' }, [addHoldRuleBtn, addTapRuleBtn]),
        resetSpeedRulesBtn
      ]),
      this.speedRuleList
    ], 'h5-card-body h5-card-body-flush');
    speedRulesCard.classList.add('h5-card-speed-rules');

    const controlsCard = card(MSG.settingsControls, null, [
      numRow('input-volume-step', 'volumeStep', MSG.volumeStepLabel, null, '%'),
      numRow('input-seek-seconds', 'seekSeconds', MSG.seekSecondsLabel, null, 's'),
      numRow('input-seek-large-seconds', 'seekLargeSeconds', MSG.seekLargeSecondsLabel, null, 's')
    ]);

    this.seekRuleList = h(doc, 'div', { className: 'h5-sr-body', role: 'group' });
    const addSeekRuleBtn = h(doc, 'button', { type: 'button', id: 'button-seek-rule-add', className: 'h5-btn', text: MSG.seekRuleAdd });
    const resetSeekRulesBtn = h(doc, 'button', { type: 'button', id: 'button-seek-rule-reset', className: 'h5-btn is-danger', text: MSG.seekRuleReset });
    addSeekRuleBtn.addEventListener('click', () => this.addSeekRule(50));
    resetSeekRulesBtn.addEventListener('click', () => this.resetSeekRules());

    const seekRulesCard = card(MSG.settingsSeekRules, MSG.settingsSeekRulesHint, [
      h(doc, 'div', { className: 'h5-sr-toolbar' }, [
        h(doc, 'div', { className: 'h5-sr-toolbar-left' }, [addSeekRuleBtn]),
        resetSeekRulesBtn
      ]),
      this.seekRuleList
    ], 'h5-card-body h5-card-body-flush');
    seekRulesCard.classList.add('h5-card-seek-rules');

    const panelSettings = h(doc, 'div', { id: 'panel-settings' }, [playbackCard, controlsCard, speedRulesCard, seekRulesCard]);

    this.hotkeyStatus = h(doc, 'div', { className: 'h5-panel-toast', role: 'status', 'aria-live': 'polite' });
    this.hotkeySearchInput = h(doc, 'input', {
      type: 'search', id: 'input-hotkey-search', className: 'h5-search',
      placeholder: MSG.hotkeySearchPlaceholder, 'aria-label': MSG.hotkeySearchLabel
    });
    this.hotkeyResultInfo = h(doc, 'span', { className: 'h5-search-count', 'aria-live': 'polite' });
    this.hotkeyTableBody = h(doc, 'div', { className: 'h5-hk-body', role: 'group' });
    this.hotkeyPrevButton = h(doc, 'button', { type: 'button', id: 'button-hotkey-previous', className: 'h5-btn', text: MSG.hotkeyPreviousPage, disabled: true });
    this.hotkeyPageInfo = h(doc, 'span', { id: 'hotkey-page-info', className: 'h5-pager-info', 'aria-live': 'polite', text: '1 / 1' });
    this.hotkeyNextButton = h(doc, 'button', { type: 'button', id: 'button-hotkey-next', className: 'h5-btn', text: MSG.hotkeyNextPage, disabled: true });
    this.hotkeyPagination = h(doc, 'div', { className: 'h5-pager' }, [this.hotkeyPrevButton, this.hotkeyPageInfo, this.hotkeyNextButton]);
    this.hotkeyPageSizeSelect = h(doc, 'select', {
      id: 'select-hotkey-page-size', className: 'h5-select', 'aria-label': MSG.hotkeyPageSizeLabel
    }, HOTKEY_PAGE_SIZES.map(s => {
      const opt = h(doc, 'option', { value: String(s), text: String(s) });
      if (s === this.hotkeyPageSize) opt.selected = true;
      return opt;
    }));
    this.hotkeyPageSizeSelect.value = String(this.hotkeyPageSize);
    this.hotkeyPageSizeSelect.addEventListener('change', () => this.setHotkeyPageSize(this.hotkeyPageSizeSelect.value));
    this.hotkeySearchInput.addEventListener('input', () => this.setHotkeySearch(this.hotkeySearchInput.value));
    this.hotkeyPrevButton.addEventListener('click', () => this.setHotkeyPage(this.hotkeyPage - 1));
    this.hotkeyNextButton.addEventListener('click', () => this.setHotkeyPage(this.hotkeyPage + 1));

    const resetAllBtn = h(doc, 'button', { type: 'button', className: 'h5-btn is-danger', text: MSG.hotkeyResetAll });
    resetAllBtn.addEventListener('click', () => this.resetAllHotkeys());

    const hotkeyCard = card(MSG.tabHotkeys, MSG.hotkeyHint, [
      h(doc, 'div', { className: 'h5-toolbar' }, [this.hotkeySearchInput, this.hotkeyResultInfo]),
      h(doc, 'div', { className: 'h5-hk-nav' }, [
        h(doc, 'div', { className: 'h5-hk-nav-left' }, [
          this.hotkeyPagination,
          h(doc, 'label', { className: 'h5-page-size' }, [text('span', 'h5-page-size-label', MSG.hotkeyPageSize), this.hotkeyPageSizeSelect])
        ]),
        resetAllBtn
      ]),
      h(doc, 'div', { className: 'h5-hk-head' }, [
        text('span', '', MSG.hotkeyEnabled),
        text('span', '', MSG.hotkeyAction),
        text('span', '', MSG.hotkeyShortcut),
        text('span', '', MSG.hotkeyOperation)
      ]),
      this.hotkeyTableBody
    ], 'h5-card-body h5-card-body-flush');
    const panelHotkeys = h(doc, 'div', { id: 'panel-hotkeys', style: 'display:none;' }, [hotkeyCard]);

    const closeBtn = h(doc, 'button', { type: 'button', className: 'h5-sidebar-close', text: '\u00d7', 'aria-label': 'Close' });
    const tabSettings = h(doc, 'button', { type: 'button', className: 'h5-tab active', text: MSG.tabSettings });
    const tabHotkeys = h(doc, 'button', { type: 'button', className: 'h5-tab', text: MSG.tabHotkeys });
    const switchTab = showHotkeys => {
      if (this.captureActionId) this.cancelCapture();
      tabHotkeys.classList.toggle('active', showHotkeys);
      tabSettings.classList.toggle('active', !showHotkeys);
      panelHotkeys.style.display = showHotkeys ? 'block' : 'none';
      panelSettings.style.display = showHotkeys ? 'none' : 'block';
    };
    closeBtn.addEventListener('click', () => {
      if (this.captureActionId) this.cancelCapture();
      this.setHotkeyStatus('');
      this.sidebar.classList.remove('active');
    });
    tabSettings.addEventListener('click', () => switchTab(false));
    tabHotkeys.addEventListener('click', () => switchTab(true));

    this.sidebar = h(doc, 'div', { className: 'h5-enhanced-sidebar' }, [
      h(doc, 'div', { className: 'h5-sidebar-header' }, [
        h(doc, 'div', {}, [text('h3', 'h5-sidebar-title', MSG.settingsTitle), text('p', 'h5-sidebar-subtitle', MSG.settingsSubtitle)]),
        closeBtn
      ]),
      h(doc, 'div', { className: 'h5-tabs' }, [h(doc, 'div', { className: 'h5-tabs-inner' }, [tabSettings, tabHotkeys])]),
      h(doc, 'div', { className: 'h5-sidebar-body' }, [panelSettings, panelHotkeys]),
      this.hotkeyStatus
    ]);
    doc.body.appendChild(this.sidebar);
    switchTab(false);
    this.renderAllRuleViews();
  }

  open() {
    if (!this.ctx.doc.body) {
      if (!this.pendingOpen) {
        this.pendingOpen = true;
        this.ctx.doc.addEventListener('DOMContentLoaded', () => { this.pendingOpen = false; this.open(); }, { once: true });
      }
      return;
    }
    this.init();
    this.sidebar?.classList.add('active');
    this.refreshVolumeBoostDiagnostic();
  }

  start() {
    if (this.started || !this.ctx.isTop) return;
    this.started = true;
    this.ctx.bus.on('openSettingsPanel', () => this.open());
    this.ctx.GM.registerMenuCommand(this.ctx.MSG.menuSettings, () => this.ctx.bus.emit('openSettingsPanel'));
  }
}

SettingsPanel.DEFAULT_HOTKEY_PAGE_SIZE = DEFAULT_HOTKEY_PAGE_SIZE;
SettingsPanel.HOTKEY_PAGE_SIZES = HOTKEY_PAGE_SIZES;
