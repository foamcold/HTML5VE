import {
  SPECS,
  clamp,
  getSetting,
  normalizeSetting,
  setSetting
} from '../core/config.js';
import { appendNodes, clearChildren, containsDeep, h, stopEvent } from '../core/dom.js';
import { getKeyCode, isModifierOnly, isMouseDblKey, mouseDblKeyId, mouseKeyId } from '../core/keys.js';
import { PANEL_CSS } from './panel.css.js';

export const DEFAULT_HOTKEY_PAGE_SIZE = 10;
export const HOTKEY_PAGE_SIZES = [5, 10, 15, 20, 25, 30];

const GUARD_EVENTS = ['click', 'auxclick', 'contextmenu', 'dblclick'];
const DOUBLE_CLICK_CAPTURE_WINDOW = 300;
const DOUBLE_PRESS_CAPTURE_WINDOW = 300;
const HOLD_CAPTURE_MS = 450;
const STATUS_TOAST_MS = 2000;
const STATUS_TOAST_ERROR_MS = 3200;

const ACTION_PARAM_MAP = {
  volumeDown: { name: 'volumeDownStep', unit: '%', id: 'input-volume-down-step' },
  volumeUp: { name: 'volumeUpStep', unit: '%', id: 'input-volume-up-step' },
  seekBack: { name: 'seekBackSeconds', unit: 's', id: 'input-seek-back-seconds' },
  seekForward: { name: 'seekForwardSeconds', unit: 's', id: 'input-seek-forward-seconds' },
  seekBackLarge: { name: 'seekBackLargeSeconds', unit: 's', id: 'input-seek-back-large-seconds' },
  seekForwardLarge: { name: 'seekForwardLargeSeconds', unit: 's', id: 'input-seek-forward-large-seconds' }
};

export class SettingsPanel {
  constructor(ctx, actions) {
    this.ctx = ctx;
    this.actions = actions;
    this.sidebar = null;
    this.started = false;
    this.pendingOpen = false;
    this.hotkeyTableBody = null;
    this.hotkeyStatus = null;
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
    this.capturePendingKey = 0;
    this.capturePendingCode = 0;
    this.capturePendingPhysical = '';
    this.capturePendingHoldCommitted = false;
    this.capturePendingDblCommitted = false;
    this.captureTapCommitted = false;
    this.captureMouseButton = null;
    this.captureHoldTimer = null;
    this.captureDblTimer = null;
    this.captureDblKey = 0;
    this.captureDblButton = null;
    this.captureDblCommittedTap = false;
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
      return {
        label: (MSG.speedRuleActionLabel || 'Speed (%sx)').replace('%s', rate),
        desc: (MSG.speedRuleActionDesc || '').replace(/%s/g, rate)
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
    const bindings = this.actions.getConfiguredBindings?.(id) ||
      this.actions.getConfiguredKeys(id).map(key => ({ key, press: this.actions.getPressType(id) }));
    const holdLabel = this.ctx.MSG?.hotkeyHoldBadge || 'hold';
    const dblLabel = this.ctx.MSG?.hotkeyDblBadge || 'double';
    const labels = bindings.map(b => {
      const pTag = b.press === 'hold' ? holdLabel : (b.press === 'dbl' ? dblLabel : '');
      return `${this.actions.formatKey(b.key) || b.key} ${pTag}`;
    });
    return [id, info.label, info.desc, ...bindings.map(b => b.key), ...labels].map(v => String(v ?? '')).join(' ').toLocaleLowerCase();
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

  buildKeyChip(id, binding) {
    const doc = this.ctx.doc;
    const MSG = this.ctx.MSG;
    const key = binding && typeof binding === 'object' ? binding.key : binding;
    const rawPress = binding && typeof binding === 'object' ? binding.press : 'tap';
    const press = rawPress === 'hold' ? 'hold' : (rawPress === 'dbl' ? 'dbl' : 'tap');
    const dblVisual = press === 'dbl' || isMouseDblKey(key);
    const label = h(doc, 'span', { className: 'h5-chip-label', text: this.actions.formatKey(key) || String(key) });
    const tag = press === 'hold'
      ? h(doc, 'span', { className: 'h5-chip-tag', text: MSG.hotkeyHoldBadge })
      : (press === 'dbl' && !isMouseDblKey(key)
          ? h(doc, 'span', { className: 'h5-chip-tag', text: MSG.hotkeyDblBadge })
          : null);
    const remove = h(doc, 'button', {
      type: 'button',
      className: 'h5-chip-x',
      text: '\u00d7',
      title: MSG.hotkeyRemoveShortcut,
      'aria-label': `${MSG.hotkeyRemoveShortcut}: ${label.textContent}`
    });
    remove.addEventListener('click', ev => { ev.stopPropagation(); this.removeShortcut(id, key, press); });
    const cls = press === 'hold' ? 'h5-chip is-hold' : (dblVisual ? 'h5-chip is-dbl' : 'h5-chip');
    return h(doc, 'span', { className: cls }, [label, tag, remove]);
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
      const bindings = this.actions.getConfiguredBindings?.(id) ||
        this.actions.getConfiguredKeys(id).map(key => ({ key, press: this.actions.getPressType(id) }));
      const conflict = conflicts.find(c => c.id === id || c.winner === id);
      const speedRule = this.actions.getSpeedRule?.(id);
      const seekRule = this.actions.getSeekRule?.(id);
      const paramCfg = ACTION_PARAM_MAP[id];

      const toggle = h(doc, 'input', {
        type: 'checkbox', className: 'h5-switch', checked: enabled,
        'aria-label': `${MSG.hotkeyEnabled}: ${info.label || id}`
      });
      toggle.addEventListener('change', () => this.toggleAction(id, toggle));

      let titleNodes;
      if (speedRule) {
        const spec = SPECS.defaultRate;
        const rateInput = h(doc, 'input', {
          type: 'number', className: 'h5-input h5-hk-param', value: speedRule.rate,
          min: String(spec.min), max: String(spec.max), step: String(spec.step),
          'aria-label': MSG.speedRuleRateLabel || 'Rate'
        });
        rateInput.addEventListener('change', () => {
          const nextRate = normalizeSetting('defaultRate', rateInput.value, speedRule.rate);
          rateInput.value = nextRate;
          this.updateSpeedRule(id, { rate: nextRate }, () => { rateInput.value = speedRule.rate; });
        });
        titleNodes = [
          h(doc, 'span', { className: 'h5-hk-name-text', text: MSG.speedRuleLabelPrefix || 'Speed' }),
          h(doc, 'span', { className: 'h5-hk-param-wrap' }, [rateInput, h(doc, 'span', { className: 'h5-unit', text: 'x' })])
        ];
      } else if (seekRule) {
        const spec = SPECS.digitPercent;
        const pctInput = h(doc, 'input', {
          type: 'number', className: 'h5-input h5-hk-param', value: seekRule.percent,
          min: String(spec.min), max: String(spec.max), step: String(spec.step),
          'aria-label': MSG.seekRulePercentLabel || 'Percent'
        });
        pctInput.addEventListener('change', () => {
          const nextPct = normalizeSetting('digitPercent', pctInput.value, seekRule.percent);
          pctInput.value = nextPct;
          this.updateSeekRule(id, { percent: nextPct }, () => { pctInput.value = seekRule.percent; });
        });
        titleNodes = [
          h(doc, 'span', { className: 'h5-hk-name-text', text: MSG.seekRuleLabelPrefix || 'Seek to' }),
          h(doc, 'span', { className: 'h5-hk-param-wrap' }, [pctInput, h(doc, 'span', { className: 'h5-unit', text: '%' })])
        ];
      } else if (paramCfg) {
        const spec = SPECS[paramCfg.name];
        const paramInput = h(doc, 'input', {
          type: 'number', id: paramCfg.id, className: 'h5-input h5-hk-param', value: getSetting(this.ctx.GM, paramCfg.name),
          min: String(spec.min), max: String(spec.max), step: String(spec.step),
          'aria-label': `${info.label || id} (${paramCfg.unit})`
        });
        paramInput.addEventListener('change', () => {
          const val = normalizeSetting(paramCfg.name, paramInput.value, getSetting(this.ctx.GM, paramCfg.name));
          paramInput.value = val;
          setSetting(this.ctx.GM, paramCfg.name, val);
        });
        titleNodes = [
          h(doc, 'span', { className: 'h5-hk-name-text', text: info.label || id, title: info.label || id }),
          h(doc, 'span', { className: 'h5-hk-param-wrap' }, [paramInput, h(doc, 'span', { className: 'h5-unit', text: paramCfg.unit })])
        ];
      } else {
        titleNodes = [
          h(doc, 'span', { className: 'h5-hk-name-text', text: info.label || id, title: info.label || id })
        ];
      }

      const descText = conflict ? `${info.desc || ''}${info.desc ? ' \u00b7 ' : ''}${MSG.hotkeyConflict}` : (info.desc || '');
      const desc = h(doc, 'div', {
        className: conflict ? 'h5-hk-desc is-error' : 'h5-hk-desc',
        text: descText,
        title: descText
      });
      const main = h(doc, 'div', { className: 'h5-hk-main' }, [
        h(doc, 'div', { className: 'h5-hk-name' }, titleNodes),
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
        bindings.length
          ? bindings.map(b => this.buildKeyChip(id, b))
          : [h(doc, 'span', { className: 'h5-hk-desc', text: enabled ? MSG.hotkeyUnassigned : MSG.hotkeyDisabled })]
      );
      const addBtn = h(doc, 'button', {
        type: 'button', className: 'h5-btn', text: '+',
        title: MSG.hotkeyAddShortcutTitle, 'aria-label': `${MSG.hotkeyAddShortcut}: ${info.label || id}`
      });
      addBtn.addEventListener('click', () => this.startCapture(id, recordBtn, cancelBtn, { append: true, addButton: addBtn }));
      appendNodes(keyCell, [addBtn, recordBtn, cancelBtn]);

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

  renderAllRuleViews() {
    this.renderHotkeyRows();
  }

  revealActionRow(id) {
    if (!id) return;
    let filtered = this.getFilteredHotkeyEntries();
    let idx = filtered.findIndex(e => e.definition?.id === id);
    if (idx < 0 && this.hotkeySearchQuery) {
      this.hotkeySearchQuery = '';
      if (this.hotkeySearchInput) this.hotkeySearchInput.value = '';
      filtered = this.getFilteredHotkeyEntries();
      idx = filtered.findIndex(e => e.definition?.id === id);
    }
    if (idx >= 0) {
      this.hotkeyPage = Math.floor(idx / Math.max(1, this.hotkeyPageSize)) + 1;
    }
    this.renderAllRuleViews();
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

  addSpeedRule(rateOrMode = 2, maybeRate) {
    const rate = typeof rateOrMode === 'string' ? (maybeRate ?? 2) : rateOrMode;
    let created = null;
    this.runMutation(() => {
      created = this.actions.addSpeedRule?.({ mode: 'tap', rate });
      return !!created;
    });
    if (created) this.revealActionRow(created.id);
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
    if (created) this.revealActionRow(created.id);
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

  removeShortcut(id, key, press = null) { this.runMutation(() => this.actions.removeBinding(id, key, press)); }
  resetAction(id) { this.runMutation(() => this.actions.resetAction(id)); }

  resetAllHotkeys() {
    if (this.captureActionId) this.cancelCapture();
    this.actions.resetAll();
    this.actions.saveToStorage(this.ctx.GM);
    this.renderAllRuleViews();
    this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
  }

  // ---- Shortcut capture (tap vs hold detected live on key/mouse hold duration) ----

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
    this.capturePendingKey = 0;
    this.capturePendingCode = 0;
    this.capturePendingPhysical = '';
    this.capturePendingHoldCommitted = false;
    this.capturePendingDblCommitted = false;
    this.captureTapCommitted = false;
    this.captureMouseButton = null;
    this.captureDblKey = 0;
    this.captureDblButton = null;
    this.captureDblCommittedTap = false;
    this.captureButton = keyBtn;
    this.captureCancelButton = cancelBtn;
    this.captureAddButton = addButton;
    this.captureRow = keyBtn.closest?.('.h5-hk-row') || null;
    const prevBindings = this.actions.getConfiguredBindings?.(id) ||
      this.actions.getConfiguredKeys(id).map(key => ({ key, press: this.actions.getPressType(id) }));
    this.capturePrevious = { hadCustom: this.actions.hasCustomBinding(id), bindings: prevBindings };
    this.captureChanged = false;
    this.ctx.currentSession?.resetTemporarySpeed?.();
    this.ctx.hotkeyCaptureActive = true;
    this.sidebar?.classList?.add('is-capturing');
    this.captureRow?.classList?.add('is-capturing-row');
    try { this.ctx.win?.getSelection?.()?.removeAllRanges?.(); } catch {}
    this.toggleCaptureListeners(true);
    keyBtn.classList.remove('is-hold', 'is-dbl');
    keyBtn.classList.add('recording');
    keyBtn.textContent = this.ctx.MSG.hotkeyRecording;
    keyBtn.style.display = 'inline-flex';
    cancelBtn.style.display = 'inline-flex';
    try { keyBtn.focus?.({ preventScroll: true }); } catch {}
    if (addButton?.style) addButton.style.display = 'none';
    this.setHotkeyStatus(this.ctx.MSG.hotkeyRecording, false, { sticky: true });
  }

  clearCaptureTimers() {
    if (this.captureHoldTimer) {
      clearTimeout(this.captureHoldTimer);
      this.captureHoldTimer = null;
    }
    if (this.captureDblTimer) {
      clearTimeout(this.captureDblTimer);
      this.captureDblTimer = null;
    }
    if (this.captureLeftClickTimer) {
      clearTimeout(this.captureLeftClickTimer);
      this.captureLeftClickTimer = null;
    }
  }

  clearLeftClickCapture() { this.clearCaptureTimers(); }

  restoreCaptureBindings() {
    if (!this.captureActionId || !this.captureChanged) return;
    const prev = this.capturePrevious;
    this.actions.setBindings(this.captureActionId, prev?.hadCustom ? prev.bindings : null);
    this.actions.saveToStorage(this.ctx.GM);
    this.captureChanged = false;
  }

  finishCapture(message = '') {
    if (!this.captureActionId) return;
    this.clearCaptureTimers();
    this.toggleCaptureListeners(false);
    this.ctx.hotkeyCaptureActive = false;
    this.sidebar?.classList?.remove('is-capturing');
    this.captureRow?.classList?.remove('is-capturing-row');
    this.captureActionId = null;
    this.capturePendingKey = 0;
    this.capturePendingCode = 0;
    this.capturePendingPhysical = '';
    this.capturePendingHoldCommitted = false;
    this.capturePendingDblCommitted = false;
    this.captureTapCommitted = false;
    this.captureMouseButton = null;
    this.captureDblKey = 0;
    this.captureDblButton = null;
    this.captureDblCommittedTap = false;
    this.captureButton = this.captureCancelButton = this.captureAddButton = this.captureRow = this.capturePrevious = null;
    this.captureAppend = this.captureChanged = false;
    if (this.hotkeySearchInput && this.hotkeySearchInput.value !== this.hotkeySearchQuery) {
      this.hotkeySearchInput.value = this.hotkeySearchQuery;
    }
    this.renderAllRuleViews();
    if (message) this.setHotkeyStatus(message);
  }

  cancelCapture() {
    this.restoreCaptureBindings();
    this.finishCapture(this.ctx.MSG.hotkeyCaptureCancelled);
  }

  commitCapturedKey(key, press = 'tap', { silentError = false, replacePrevious = false } = {}) {
    if (!this.captureActionId) return false;
    const id = this.captureActionId;
    const targetPress = press === 'hold' ? 'hold' : (press === 'dbl' ? 'dbl' : 'tap');
    if (replacePrevious && this.capturePrevious) {
      this.actions.setBindings(id, this.capturePrevious.hadCustom ? this.capturePrevious.bindings : null);
    }
    let ok;
    if (this.captureAppend) {
      ok = this.actions.addBinding(id, key, targetPress);
    } else {
      const kept = (this.actions.getConfiguredBindings?.(id) || []).filter(b => {
        if (b.key === key && b.press === targetPress) return false;
        const owner = this.actions.getActionIdForKey(b.key, b.press);
        return !!owner && owner !== id;
      });
      ok = this.actions.setBindings(id, kept.concat({ key, press: targetPress }));
    }
    if (!ok) {
      if (replacePrevious) this.captureChanged = false;
      if (!silentError) {
        const err = this.actions.getLastError();
        this.setHotkeyStatus(err?.type === 'conflict' ? this.ctx.MSG.hotkeyConflict : this.ctx.MSG.hotkeyInvalid, true);
      }
      return false;
    }
    this.captureChanged = true;
    this.actions.saveToStorage(this.ctx.GM);
    if (!silentError) this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
    return true;
  }

  _captureLabel(tpl, fallback, key) {
    const name = this.actions.formatKey(key) || String(key);
    return (tpl || fallback).replace('%s', name);
  }

  _resetPendingKeyInput() {
    this.capturePendingKey = 0;
    this.capturePendingCode = 0;
    this.capturePendingPhysical = '';
    this.capturePendingHoldCommitted = false;
    this.capturePendingDblCommitted = false;
    this.captureTapCommitted = false;
    this.captureMouseButton = null;
  }

  onCaptureKeyDown(ev) {
    if (!this.captureActionId) return;
    stopEvent(ev);
    if (ev.repeat || this.capturePendingKey || this.capturePendingCode) return;
    const code = getKeyCode(ev);
    if (!code || isModifierOnly(ev, code)) {
      this.setHotkeyStatus(this.ctx.MSG.hotkeyInvalid, true);
      return;
    }
    const key = this.actions.keyId(ev);
    const MSG = this.ctx.MSG;

    // Second quick press of the same keyboard key within DOUBLE_PRESS_CAPTURE_WINDOW binds double-press!
    if (this.captureDblTimer && this.captureDblButton === null && this.captureDblKey === key) {
      clearTimeout(this.captureDblTimer);
      this.captureDblTimer = null;
      const hadTap = this.captureDblCommittedTap;
      this.captureDblKey = 0;
      this.captureDblCommittedTap = false;
      this.capturePendingKey = key;
      this.capturePendingCode = code;
      this.capturePendingPhysical = typeof ev.code === 'string' ? ev.code : '';
      this.capturePendingHoldCommitted = false;
      this.capturePendingDblCommitted = false;
      if (this.commitCapturedKey(key, 'dbl', { silentError: false, replacePrevious: hadTap })) {
        this.capturePendingDblCommitted = true;
        if (this.captureButton) {
          this.captureButton.classList.remove('is-hold');
          this.captureButton.classList.add('is-dbl');
          this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingDblReady, '%s [Double]', key);
        }
      } else {
        this.restoreCaptureBindings();
        this._resetPendingKeyInput();
        if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecording;
        }
      }
      return;
    }

    if (this.captureDblTimer) {
      clearTimeout(this.captureDblTimer);
      this.captureDblTimer = null;
      this.captureDblKey = 0;
      this.captureDblButton = null;
      if (this.captureDblCommittedTap) {
        this.restoreCaptureBindings();
        this.captureDblCommittedTap = false;
      }
    }
    this.clearCaptureTimers();

    this.capturePendingKey = key;
    this.capturePendingCode = code;
    this.capturePendingPhysical = typeof ev.code === 'string' ? ev.code : '';
    this.capturePendingHoldCommitted = false;
    this.capturePendingDblCommitted = false;
    this.captureTapCommitted = this.commitCapturedKey(key, 'tap', { silentError: true });

    const tapErr = !this.captureTapCommitted ? this.actions.getLastError() : null;
    if (!this.captureTapCommitted && tapErr?.type !== 'conflict') {
      this.setHotkeyStatus(MSG.hotkeyInvalid, true);
      this._resetPendingKeyInput();
      return;
    }

    if (this.captureButton) {
      this.captureButton.classList.remove('is-hold', 'is-dbl');
      this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingTapOrHold, '%s', key);
    }
    if (!this.captureTapCommitted && tapErr?.type === 'conflict') {
      this.setHotkeyStatus(this._captureLabel(MSG.hotkeyHoldPromptOnTapConflict, '%s', key), false, { sticky: true });
    }

    this.captureHoldTimer = setTimeout(() => {
      this.captureHoldTimer = null;
      if (!this.captureActionId || this.capturePendingKey !== key) return;
      const ok = this.commitCapturedKey(key, 'hold', { silentError: false, replacePrevious: this.captureTapCommitted });
      if (ok) {
        this.capturePendingHoldCommitted = true;
        if (this.captureButton) {
          this.captureButton.classList.remove('is-dbl');
          this.captureButton.classList.add('is-hold');
          this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingHoldReady, '%s [Hold]', key);
        }
      } else {
        this.restoreCaptureBindings();
        this.captureTapCommitted = false;
        if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecording;
        }
      }
    }, HOLD_CAPTURE_MS);
    this.captureHoldTimer?.unref?.();
  }

  onCaptureKeyPress(ev) { if (this.captureActionId) stopEvent(ev); }

  onCaptureKeyUp(ev) {
    if (!this.captureActionId) return;
    stopEvent(ev);
    const match = (this.capturePendingCode && getKeyCode(ev) === this.capturePendingCode) ||
      (this.capturePendingPhysical && ev.code === this.capturePendingPhysical);
    if (!match) return;
    if (this.captureHoldTimer) {
      clearTimeout(this.captureHoldTimer);
      this.captureHoldTimer = null;
    }
    const MSG = this.ctx.MSG;
    if (this.capturePendingHoldCommitted || this.capturePendingDblCommitted) {
      this._resetPendingKeyInput();
      this.finishCapture(MSG.hotkeySaved);
      return;
    }
    const key = this.capturePendingKey;
    const tapCommitted = this.captureTapCommitted;
    this._resetPendingKeyInput();
    this.captureDblKey = key;
    this.captureDblButton = null;
    this.captureDblCommittedTap = tapCommitted;
    if (this.captureButton) {
      this.captureButton.classList.remove('is-hold', 'is-dbl');
      this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingDblWait, '%s', key);
    }
    this.setHotkeyStatus(
      this._captureLabel(tapCommitted ? MSG.hotkeyRecordingDblWait : MSG.hotkeyRecordingDblConflictPending, '%s', key),
      false,
      { sticky: true }
    );
    this.captureDblTimer = setTimeout(() => {
      this.captureDblTimer = null;
      this.captureDblKey = 0;
      const hadTap = this.captureDblCommittedTap;
      this.captureDblCommittedTap = false;
      if (!this.captureActionId) return;
      if (hadTap) {
        this.finishCapture(MSG.hotkeySaved);
      } else {
        if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecording;
        }
        this.setHotkeyStatus(MSG.hotkeyConflict, true);
      }
    }, DOUBLE_PRESS_CAPTURE_WINDOW);
    this.captureDblTimer?.unref?.();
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

    this.guardCaptureClick();
    const MSG = this.ctx.MSG;
    // Second click of the SAME mouse button within double-click window captures double-click!
    const waitingDbl = (button === 0 && this.captureLeftClickTimer) ||
      (this.captureDblTimer && this.captureDblButton === button);
    if (waitingDbl) {
      this.clearCaptureTimers();
      this.captureDblKey = 0;
      this.captureDblButton = null;
      this.captureDblCommittedTap = false;
      this._resetPendingKeyInput();
      const ok = button === 0
        ? this.commitCapturedKey(mouseDblKeyId(0), 'tap')
        : this.commitCapturedKey(key, 'dbl');
      if (ok) {
        this.finishCapture(MSG.hotkeySaved);
      } else if (this.captureButton) {
        this.captureButton.classList.remove('is-hold', 'is-dbl');
        this.captureButton.textContent = MSG.hotkeyRecording;
      }
      return;
    }

    if (this.captureDblTimer) {
      clearTimeout(this.captureDblTimer);
      this.captureDblTimer = null;
      this.captureDblKey = 0;
      this.captureDblButton = null;
      if (this.captureDblCommittedTap) {
        this.restoreCaptureBindings();
        this.captureDblCommittedTap = false;
      }
    }

    if (this.captureMouseButton !== null) return;
    this.clearCaptureTimers();
    this.captureMouseButton = button;
    this.capturePendingKey = key;
    this.capturePendingHoldCommitted = false;
    this.capturePendingDblCommitted = false;

    if (this.captureButton) {
      this.captureButton.classList.remove('is-hold', 'is-dbl');
      this.captureButton.textContent = button === 0
        ? (MSG.hotkeyRecordingLeftAny || MSG.hotkeyRecording)
        : this._captureLabel(MSG.hotkeyRecordingTapOrHold, '%s', key);
    }

    this.captureHoldTimer = setTimeout(() => {
      this.captureHoldTimer = null;
      if (!this.captureActionId || this.captureMouseButton !== button) return;
      if (this.commitCapturedKey(key, 'hold')) {
        this.capturePendingHoldCommitted = true;
        if (this.captureButton) {
          this.captureButton.classList.remove('is-dbl');
          this.captureButton.classList.add('is-hold');
          this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingHoldReady, '%s [Hold]', key);
        }
      } else {
        this._resetPendingKeyInput();
        if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecording;
        }
      }
    }, HOLD_CAPTURE_MS);
    this.captureHoldTimer?.unref?.();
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
    if (!this.captureActionId || this.isCaptureEscapeControl(ev?.target)) return;
    stopEvent(ev);
    const button = Number(ev?.button);
    if (this.captureMouseButton === null || button !== this.captureMouseButton) return;
    const key = this.capturePendingKey;
    const holdCommitted = this.capturePendingHoldCommitted;
    if (this.captureHoldTimer) {
      clearTimeout(this.captureHoldTimer);
      this.captureHoldTimer = null;
    }
    this._resetPendingKeyInput();
    if (holdCommitted) {
      this.finishCapture(this.ctx.MSG.hotkeySaved);
      return;
    }
    const MSG = this.ctx.MSG;
    if (button === 0) {
      if (this.captureButton) {
        this.captureButton.classList.remove('is-hold', 'is-dbl');
        this.captureButton.textContent = MSG.hotkeyRecordingDoubleClick || MSG.hotkeyRecording;
      }
      this.setHotkeyStatus(MSG.hotkeyLeftClickPending || MSG.hotkeyRecording, false, { sticky: true });
      this.captureLeftClickTimer = setTimeout(() => {
        this.captureLeftClickTimer = null;
        if (!this.captureActionId) return;
        if (this.commitCapturedKey(key, 'tap')) {
          this.finishCapture(MSG.hotkeySaved);
        } else if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecording;
        }
      }, DOUBLE_CLICK_CAPTURE_WINDOW);
      this.captureLeftClickTimer?.unref?.();
      return;
    }
    this.captureDblKey = key;
    this.captureDblButton = button;
    this.captureDblCommittedTap = false;
    if (this.captureButton) {
      this.captureButton.classList.remove('is-hold', 'is-dbl');
      this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingDblWait, '%s', key);
    }
    this.setHotkeyStatus(this._captureLabel(MSG.hotkeyRecordingDblWait, '%s', key), false, { sticky: true });
    this.captureDblTimer = setTimeout(() => {
      this.captureDblTimer = null;
      this.captureDblKey = 0;
      this.captureDblButton = null;
      this.captureDblCommittedTap = false;
      if (!this.captureActionId) return;
      if (this.commitCapturedKey(key, 'tap')) {
        this.finishCapture(MSG.hotkeySaved);
      } else if (this.captureButton) {
        this.captureButton.classList.remove('is-hold', 'is-dbl');
        this.captureButton.textContent = MSG.hotkeyRecording;
      }
    }, DOUBLE_PRESS_CAPTURE_WINDOW);
    this.captureDblTimer?.unref?.();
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
    const row = (label, desc, controls, cls = '', extraDesc = null) => h(doc, 'div', { className: cls ? `h5-row ${cls}` : 'h5-row' }, [
      h(doc, 'div', { className: 'h5-row-text' }, [
        text('span', 'h5-row-label', label),
        desc ? text('span', 'h5-row-desc', desc) : null,
        extraDesc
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
    const numRow = (id, specName, label, desc, unitText, onCommit, extraDesc = null) => {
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
      return row(label, desc, [input, text('span', 'h5-unit', unitText)], '', extraDesc);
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
      numRow('input-volume-limit', 'volumeLimit', MSG.volumeLimitLabel, MSG.volumeLimitHint, '%', () => this.ctx.currentSession?.applyVolumeLimit?.(), this.boostDiagnostic),
      switchRow('checkbox-remember-volume', 'rememberVolume', MSG.rememberVolume, null, on => { if (on) this.ctx.currentSession?.restoreRememberedVolume?.(0); })
    ]);

    const webFullscreenCard = card(MSG.settingsWebFullscreen, null, [
      switchRow('checkbox-bili-auto-webfs', 'autoBilibiliWebFullscreen', MSG.autoBilibiliWebFullscreen, MSG.autoBilibiliWebFullscreenHint, on => { if (on) this.ctx.bus.emit('bilibiliAutoWebFullscreen'); }),
      switchRow('checkbox-bili-scroll-webfs', 'bilibiliWebFullscreenScroll', MSG.bilibiliWebFullscreenScroll, MSG.bilibiliWebFullscreenScrollHint, on => { this.ctx.bus.emit('bilibiliScrollWebFullscreen', on); }),
      switchRow('checkbox-yt-auto-webfs', 'autoYoutubeWebFullscreen', MSG.autoYoutubeWebFullscreen, MSG.autoYoutubeWebFullscreenHint, on => { if (on) this.ctx.bus.emit('youtubeAutoWebFullscreen'); }),
      switchRow('checkbox-yt-scroll-webfs', 'youtubeWebFullscreenScroll', MSG.youtubeWebFullscreenScroll, MSG.youtubeWebFullscreenScrollHint, on => { this.ctx.bus.emit('youtubeScrollWebFullscreen', on); })
    ]);

    const panelSettings = h(doc, 'div', { id: 'panel-settings' }, [playbackCard, webFullscreenCard]);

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

    const addSpeedRuleBtn = h(doc, 'button', { type: 'button', id: 'button-speed-rule-add', className: 'h5-btn', text: MSG.speedRuleAdd });
    const addSeekRuleBtn = h(doc, 'button', { type: 'button', id: 'button-seek-rule-add', className: 'h5-btn', text: MSG.seekRuleAdd });
    const resetAllBtn = h(doc, 'button', { type: 'button', className: 'h5-btn is-danger', text: MSG.hotkeyResetAll });
    addSpeedRuleBtn.addEventListener('click', () => this.addSpeedRule(2));
    addSeekRuleBtn.addEventListener('click', () => this.addSeekRule(50));
    resetAllBtn.addEventListener('click', () => this.resetAllHotkeys());

    const hotkeyCard = card(MSG.tabHotkeys, MSG.hotkeyHint, [
      h(doc, 'div', { className: 'h5-toolbar' }, [this.hotkeySearchInput, this.hotkeyResultInfo]),
      h(doc, 'div', { className: 'h5-hk-nav' }, [
        h(doc, 'div', { className: 'h5-hk-nav-left' }, [
          this.hotkeyPagination,
          h(doc, 'label', { className: 'h5-page-size' }, [text('span', 'h5-page-size-label', MSG.hotkeyPageSize), this.hotkeyPageSizeSelect])
        ]),
        h(doc, 'div', { className: 'h5-hk-nav-right' }, [addSpeedRuleBtn, addSeekRuleBtn, resetAllBtn])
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
