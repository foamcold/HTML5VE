import { getDigitPercents, getSetting, isDigitPercentCustomized, isSettingCustomized, normalizeSetting } from '../core/config.js';
import { SHIFT_MASK, formatKey, isMouseDblKey, keyId, mouseDblKeyId, mouseKeyId, normalizeKey } from '../core/keys.js';

export const CONFIG_VERSION = 3;
export const STORAGE_KEY = 'hotkeyConfig';
export const PREPARE_PRESS_TYPE = 'prepare';
export const DEFAULT_HOLD_SPEED_ID = 'holdSpeed';
export const SPEED_RULE_PREFIX = 'speedRule_';
export const SEEK_RULE_PREFIX = 'seekRule_';

export const isSpeedRuleId = id =>
  id === DEFAULT_HOLD_SPEED_ID || String(id || '').startsWith(SPEED_RULE_PREFIX);

export const isSeekRuleId = id =>
  /^seekPercent[0-9]$/.test(String(id || '')) || String(id || '').startsWith(SEEK_RULE_PREFIX);

const parseDefaultDigitIndex = id => {
  const m = String(id || '').match(/^seekPercent([0-9])$/);
  return m ? Number(m[1]) : null;
};

const toPress = v => (v === 'hold' ? 'hold' : (v === 'dbl' ? 'dbl' : 'tap'));
const slotOf = (key, press) => `${key}|${toPress(press)}`;
const hasOwn = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
const normalizeSpeedRate = (rate, fallback = 3) => normalizeSetting('defaultRate', rate, fallback);
const normalizeSeekPercent = (percent, fallback = 50) => normalizeSetting('digitPercent', percent, fallback);
const normalizeBindingEntry = (item, fallbackPress = 'tap') => {
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const n = normalizeKey(item.key);
    if (n === null) return null;
    const p = item.press === 'hold' || item.press === 'dbl' || item.press === 'tap' ? item.press : toPress(fallbackPress);
    return { key: n, press: p };
  }
  const n = normalizeKey(item);
  return n === null ? null : { key: n, press: toPress(fallbackPress) };
};
const cloneBindings = list => (Array.isArray(list) ? list.map(b => ({ key: b.key, press: b.press })) : []);

export const DEFAULT_SPEED_RULES = Object.freeze([
  Object.freeze({ id: DEFAULT_HOLD_SPEED_ID, mode: 'hold', rate: 3, defaultKeys: Object.freeze([39, mouseKeyId(0)]) })
]);

export const DEFAULT_SEEK_RULES = Object.freeze(
  Array.from({ length: 10 }, (_, d) =>
    Object.freeze({ id: `seekPercent${d}`, percent: d * 10, digitIndex: d, defaultKeys: Object.freeze([48 + d, 96 + d]) })
  )
);

const createSpeedRuleDefinition = rule => {
  const mode = toPress(rule.id === DEFAULT_HOLD_SPEED_ID ? (rule.mode || 'hold') : rule.mode);
  const rate = normalizeSpeedRate(rule.rate, rule.id === DEFAULT_HOLD_SPEED_ID ? 3 : 2);
  const defaultKeys = Array.isArray(rule.defaultKeys) ? rule.defaultKeys.slice() : [];
  return {
    id: rule.id,
    pressType: mode,
    speedRule: { mode, rate },
    defaultKeys,
    ...(defaultKeys.length ? { defaultKey: defaultKeys[0] } : {}),
    prepare: (s, ev) => (ev?.pressType === PREPARE_PRESS_TYPE ? s.beginHoldSpeed?.(ev) : false),
    handler: (s, ev) => (ev?.pressType === 'hold' ? s.armHoldSpeed?.(rate, ev) : s.togglePresetRate?.(rate, ev))
  };
};

const createSeekRuleDefinition = rule => {
  const digitIndex = Number.isInteger(rule.digitIndex) ? rule.digitIndex : null;
  const percent = normalizeSeekPercent(rule.percent, digitIndex !== null ? digitIndex * 10 : 50);
  const defaultKeys = Array.isArray(rule.defaultKeys) ? rule.defaultKeys.slice() : [];
  return {
    id: rule.id,
    pressType: 'tap',
    seekRule: { percent },
    defaultKeys,
    ...(defaultKeys.length ? { defaultKey: defaultKeys[0] } : {}),
    ...(digitIndex !== null ? { digitIndex } : {}),
    handler: session => {
      if (typeof session?.seekToPercent !== 'function') return false;
      try {
        const ok = typeof session.canSeekToPercent === 'function'
          ? session.canSeekToPercent()
          : !(session.isForcedLive?.() ?? session.ctx?.config?.isLive) &&
            Number.isFinite(Number(session.video?.duration)) && Number(session.video?.duration) > 0;
        if (!ok) return false;
        return session.seekToPercent(percent) !== false;
      } catch {
        return false;
      }
    }
  };
};

const getSeekSecs = (session, large = false, dir = 1) => {
  const name = large
    ? (dir < 0 ? 'seekBackLargeSeconds' : 'seekForwardLargeSeconds')
    : (dir < 0 ? 'seekBackSeconds' : 'seekForwardSeconds');
  try {
    const v = session?.getSeekSeconds?.(large, dir);
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0) {
      return normalizeSetting(name, v);
    }
  } catch {}
  return getSetting(session?.ctx?.GM || session?.GM, name);
};

const getVolStep = (session, dir = 1) => {
  const name = dir < 0 ? 'volumeDownStep' : 'volumeUpStep';
  try {
    const v = session?.getVolumeStep?.(dir);
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0) {
      return normalizeSetting(name, v);
    }
  } catch {}
  return getSetting(session?.ctx?.GM || session?.GM, name);
};

export const ACTION_DEFINITIONS = [
  { id: 'volumeUp', defaultKey: 38, repeatable: true, handler: s => s.adjustVolume(getVolStep(s, 1) / 100) },
  { id: 'volumeDown', defaultKey: 40, repeatable: true, handler: s => s.adjustVolume(-getVolStep(s, -1) / 100) },
  {
    id: 'seekForward',
    defaultKey: 39,
    repeatable: true,
    pressType: 'tap',
    handler: s => (typeof s.seekForward === 'function' ? s.seekForward() : s.seek(getSeekSecs(s, false, 1)))
  },
  { id: 'seekBack', defaultKey: 37, repeatable: true, handler: s => s.seek(-getSeekSecs(s, false, -1)) },
  { id: 'seekForwardLarge', defaultKey: 39 + SHIFT_MASK, repeatable: true, handler: s => s.seek(getSeekSecs(s, true, 1)) },
  { id: 'seekBackLarge', defaultKey: 37 + SHIFT_MASK, repeatable: true, handler: s => s.seek(-getSeekSecs(s, true, -1)) },
  { id: 'resetRate', defaultKey: 90, handler: s => s.resetOrRestoreRate() },
  { id: 'decreaseRate', defaultKey: 88, handler: s => s.adjustRate(-0.1) },
  { id: 'increaseRate', defaultKey: 67, handler: s => s.adjustRate(0.1) },
  { id: 'mute', defaultKey: 77, handler: s => s.toggleMute() },
  { id: 'previousFrame', defaultKey: 68, handler: s => s.previousFrame() },
  { id: 'nextFrame', defaultKey: 70, handler: s => s.nextFrame() },
  { id: 'rotateLeft', defaultKey: 81, handler: s => s.rotateVideo(-90) },
  { id: 'rotateRight', defaultKey: 69, handler: s => s.rotateVideo(90) },
  { id: 'rotateReset', defaultKey: 87, handler: s => s.rotateVideo(0, { reset: true }) },
  { id: 'playPause', defaultKey: 32, handler: s => s.playPause() },
  {
    id: 'fullscreen',
    defaultKeys: [13, mouseDblKeyId(0)],
    handler: (s, ev) => {
      if (typeof s?.fullscreenAction === 'function') return s.fullscreenAction(ev);
      if (typeof s?.toggleFullscreen === 'function') return s.toggleFullscreen();
      return false;
    }
  },
  {
    id: 'webFullscreen',
    defaultKeys: [13 + SHIFT_MASK, mouseKeyId(1)],
    allowOnControls: true,
    handler: (s, ev) => {
      if (typeof s?.webFullscreenAction === 'function') return s.webFullscreenAction(ev);
      if (typeof s?.toggleWebFullscreen === 'function') return s.toggleWebFullscreen();
      return false;
    }
  },
  { id: 'exitFullscreen', defaultKey: 27, handler: s => s.exitFullscreenOrWebFullscreen() },
  { id: 'pip', defaultKey: 73, handler: s => s.togglePip() },
  { id: 'screenshot', defaultKey: 80, handler: s => s.screenshot() },
  { id: 'cache', defaultKey: 77 + SHIFT_MASK, handler: s => s.toggleCache() },
  { id: 'next', defaultKey: 78, handler: s => s.playNext() }
];

export class ActionRegistry {
  constructor(ctx = {}) {
    this.ctx = ctx;
    this.actions = new Map();
    this.actionKeys = new Map();
    this.definitions = new Map();
    this.adapterKeys = new Map();
    this.manualActions = new Map();
    this.userBindings = new Map();
    this.userEnabled = new Map();
    this.speedRules = new Map();
    this.seekRules = new Map();
    this._speedRuleSeq = 1;
    this._seekRuleSeq = 1;
    this.conflicts = [];
    this.lastError = null;
    this.registerDefaults();
  }

  _syncDefinitionsOrder() {
    const nextDefs = new Map();
    for (const rule of this.speedRules.values()) {
      nextDefs.set(rule.id, createSpeedRuleDefinition(rule));
    }
    for (const def of ACTION_DEFINITIONS) {
      nextDefs.set(def.id, { ...def, pressType: toPress(def.pressType) });
    }
    for (const rule of this.seekRules.values()) {
      nextDefs.set(rule.id, createSeekRuleDefinition(rule));
    }
    this.definitions = nextDefs;
  }

  _setDefaultSpeedRules() {
    for (const id of Array.from(this.speedRules.keys())) {
      this.adapterKeys.delete(id);
      this.userBindings.delete(id);
      this.userEnabled.delete(id);
    }
    this.speedRules.clear();
    this._speedRuleSeq = 1;
    for (const def of DEFAULT_SPEED_RULES) {
      const rule = { id: def.id, mode: def.mode, rate: def.rate, defaultKeys: [...def.defaultKeys] };
      this.speedRules.set(rule.id, rule);
      this.adapterKeys.set(rule.id, new Set(rule.defaultKeys));
      this.userEnabled.set(rule.id, true);
    }
    this._syncDefinitionsOrder();
  }

  _setDefaultSeekRules() {
    for (const id of Array.from(this.seekRules.keys())) {
      this.adapterKeys.delete(id);
      this.userBindings.delete(id);
      this.userEnabled.delete(id);
    }
    this.seekRules.clear();
    this._seekRuleSeq = 1;
    for (const def of DEFAULT_SEEK_RULES) {
      const rule = { id: def.id, percent: def.percent, digitIndex: def.digitIndex, defaultKeys: [...def.defaultKeys] };
      this.seekRules.set(rule.id, rule);
      this.adapterKeys.set(rule.id, new Set(rule.defaultKeys));
      this.userEnabled.set(rule.id, true);
    }
    this._syncDefinitionsOrder();
  }

  registerDefaults() {
    this.manualActions.clear();
    this.adapterKeys.clear();
    this.userEnabled.clear();
    for (const def of ACTION_DEFINITIONS) {
      const defaults = Array.isArray(def.defaultKeys) ? def.defaultKeys : [def.defaultKey];
      this.adapterKeys.set(def.id, new Set(defaults));
      this.userEnabled.set(def.id, true);
    }
    this._setDefaultSpeedRules();
    this._setDefaultSeekRules();
    this.rebuild();
  }

  normalizeKey(key) { return normalizeKey(key); }
  keyId(event) { return keyId(event); }
  mouseKeyId(button) { return mouseKeyId(button); }
  mouseDblKeyId(button = 0) { return mouseDblKeyId(button); }
  formatKey(key) { return formatKey(key, this.ctx?.lang || 'zh'); }

  getPressType(id) { return this.definitions.get(id)?.pressType || 'tap'; }
  isHoldAction(id) { return this.getPressType(id) === 'hold'; }
  isRepeatable(id) { return !!this.definitions.get(id)?.repeatable; }
  isDigitAction(id) { return Number.isInteger(this.definitions.get(id)?.digitIndex); }
  isSpeedRuleAction(id) { return this.speedRules.has(id); }
  isSeekRuleAction(id) { return this.seekRules.has(id); }

  // ---- Speed rules ----

  getSpeedRule(id) {
    const r = this.speedRules.get(id);
    if (!r) return null;
    return {
      id: r.id,
      mode: r.mode,
      rate: r.rate,
      isDefault: r.id === DEFAULT_HOLD_SPEED_ID,
      enabled: this.isEnabled(r.id),
      keys: this.getConfiguredKeys(r.id),
      bindings: this.getConfiguredBindings(r.id)
    };
  }

  getSpeedRules() {
    return Array.from(this.speedRules.keys(), id => this.getSpeedRule(id)).filter(Boolean);
  }

  _allocateSpeedRuleId() {
    let id = `${SPEED_RULE_PREFIX}${this._speedRuleSeq++}`;
    while (this.speedRules.has(id) || this.definitions.has(id)) {
      id = `${SPEED_RULE_PREFIX}${this._speedRuleSeq++}`;
    }
    return id;
  }

  addSpeedRule({ mode = 'tap', rate, keys = [], enabled = true } = {}) {
    this.lastError = null;
    const normMode = toPress(mode);
    const normRate = normalizeSpeedRate(rate, normMode === 'hold' ? 3 : 2);
    const id = this._allocateSpeedRuleId();
    const rule = { id, mode: normMode, rate: normRate, defaultKeys: [] };

    const keyList = Array.isArray(keys) ? keys : (keys === null || keys === undefined ? [] : [keys]);
    const normalizedBindings = [];
    for (const item of keyList) {
      if (item === null || item === undefined || item === '') continue;
      const entry = normalizeBindingEntry(item, normMode);
      if (!entry || ((entry.press === 'hold' || entry.press === 'dbl') && isMouseDblKey(entry.key))) {
        this.lastError = { type: 'invalid', actionId: id, key: item };
        return null;
      }
      if (!normalizedBindings.some(b => b.key === entry.key && b.press === entry.press)) normalizedBindings.push(entry);
    }

    this.speedRules.set(id, rule);
    this.adapterKeys.set(id, new Set());
    this.userBindings.set(id, normalizedBindings);
    this.userEnabled.set(id, Boolean(enabled));
    this._syncDefinitionsOrder();

    const ok = this.commit(id, () => {
      this.speedRules.delete(id);
      this.adapterKeys.delete(id);
      this.userBindings.delete(id);
      this.userEnabled.delete(id);
      this._syncDefinitionsOrder();
    });
    return ok ? this.getSpeedRule(id) : null;
  }

  updateSpeedRule(id, patch = {}) {
    const prev = this.speedRules.get(id);
    if (!prev || !patch || typeof patch !== 'object') return false;
    this.lastError = null;
    const nextMode = patch.mode !== undefined ? toPress(patch.mode) : prev.mode;
    const nextRate = patch.rate !== undefined ? normalizeSpeedRate(patch.rate, prev.rate) : prev.rate;
    const hadCustom = this.hasCustomBinding(id);
    const prevBindings = hadCustom ? cloneBindings(this.userBindings.get(id)) : null;
    const currentBindings = this.getConfiguredBindings(id);
    if (patch.mode !== undefined) {
      const bad = nextMode === 'hold' ? currentBindings.find(b => isMouseDblKey(b.key)) : null;
      if (bad) {
        this.lastError = { type: 'invalid', actionId: id, key: bad.key };
        return false;
      }
    }
    const prevCopy = { ...prev, defaultKeys: [...prev.defaultKeys] };
    prev.mode = nextMode;
    prev.rate = nextRate;
    if (patch.mode !== undefined && hadCustom) {
      this.userBindings.set(id, currentBindings.map(b => ({ key: b.key, press: nextMode })));
    }
    this._syncDefinitionsOrder();
    return this.commit(id, () => {
      this.speedRules.set(id, prevCopy);
      if (patch.mode !== undefined && hadCustom) this.userBindings.set(id, prevBindings);
      this._syncDefinitionsOrder();
    });
  }

  removeSpeedRule(id) {
    if (!this.speedRules.has(id)) return false;
    this.lastError = null;
    this.speedRules.delete(id);
    this.adapterKeys.delete(id);
    this.userBindings.delete(id);
    this.userEnabled.delete(id);
    this._syncDefinitionsOrder();
    this.rebuild();
    return true;
  }

  resetSpeedRules() {
    this.lastError = null;
    this._setDefaultSpeedRules();
    this.rebuild();
    return true;
  }

  // ---- Seek percent rules ----

  getSeekRule(id) {
    const r = this.seekRules.get(id);
    if (!r) return null;
    return {
      id: r.id,
      percent: r.percent,
      digitIndex: Number.isInteger(r.digitIndex) ? r.digitIndex : null,
      isDefault: Number.isInteger(r.digitIndex),
      enabled: this.isEnabled(r.id),
      keys: this.getConfiguredKeys(r.id),
      bindings: this.getConfiguredBindings(r.id)
    };
  }

  getSeekRules() {
    return Array.from(this.seekRules.keys(), id => this.getSeekRule(id)).filter(Boolean);
  }

  _allocateSeekRuleId() {
    let id = `${SEEK_RULE_PREFIX}${this._seekRuleSeq++}`;
    while (this.seekRules.has(id) || this.definitions.has(id)) {
      id = `${SEEK_RULE_PREFIX}${this._seekRuleSeq++}`;
    }
    return id;
  }

  addSeekRule({ percent = 50, keys = [], enabled = true } = {}) {
    this.lastError = null;
    const normPercent = normalizeSeekPercent(percent, 50);
    const id = this._allocateSeekRuleId();
    const rule = { id, percent: normPercent, digitIndex: null, defaultKeys: [] };

    const keyList = Array.isArray(keys) ? keys : (keys === null || keys === undefined ? [] : [keys]);
    const normalizedBindings = [];
    for (const item of keyList) {
      if (item === null || item === undefined || item === '') continue;
      const entry = normalizeBindingEntry(item, 'tap');
      if (!entry || ((entry.press === 'hold' || entry.press === 'dbl') && isMouseDblKey(entry.key))) {
        this.lastError = { type: 'invalid', actionId: id, key: item };
        return null;
      }
      if (!normalizedBindings.some(b => b.key === entry.key && b.press === entry.press)) normalizedBindings.push(entry);
    }

    this.seekRules.set(id, rule);
    this.adapterKeys.set(id, new Set());
    this.userBindings.set(id, normalizedBindings);
    this.userEnabled.set(id, Boolean(enabled));
    this._syncDefinitionsOrder();

    const ok = this.commit(id, () => {
      this.seekRules.delete(id);
      this.adapterKeys.delete(id);
      this.userBindings.delete(id);
      this.userEnabled.delete(id);
      this._syncDefinitionsOrder();
    });
    return ok ? this.getSeekRule(id) : null;
  }

  updateSeekRule(id, patch = {}) {
    const prev = this.seekRules.get(id);
    if (!prev || !patch || typeof patch !== 'object') return false;
    this.lastError = null;
    const nextPercent = patch.percent !== undefined ? normalizeSeekPercent(patch.percent, prev.percent) : prev.percent;
    prev.percent = nextPercent;
    this._syncDefinitionsOrder();
    this.rebuild();
    return true;
  }

  removeSeekRule(id) {
    if (!this.seekRules.has(id)) return false;
    this.lastError = null;
    this.seekRules.delete(id);
    this.adapterKeys.delete(id);
    this.userBindings.delete(id);
    this.userEnabled.delete(id);
    this._syncDefinitionsOrder();
    this.rebuild();
    return true;
  }

  resetSeekRules() {
    this.lastError = null;
    this._setDefaultSeekRules();
    this.rebuild();
    return true;
  }

  // ---- Digit fallback helpers ----

  getDigitActionIndex(id) {
    const idx = this.definitions.get(id)?.digitIndex;
    return Number.isInteger(idx) && idx >= 0 && idx <= 9 ? idx : null;
  }

  getDigitActionId(digit) {
    const n = Number(digit);
    return Number.isInteger(n) && n >= 0 && n <= 9 ? `seekPercent${n}` : null;
  }

  isDigitFallbackEnabled(digit) {
    const id = this.getDigitActionId(digit);
    return !!id && this.seekRules.has(id) && this.isEnabled(id) && !this.hasCustomBinding(id);
  }

  getDigitFallbackIndexForKey(key) {
    const n = normalizeKey(key);
    if (n === null) return null;
    for (let d = 0; d <= 9; d++) {
      if (this.isDigitFallbackEnabled(d) && this.adapterKeys.get(`seekPercent${d}`)?.has(n)) return d;
    }
    return null;
  }

  getDigitFallbackKeys(digit) {
    return this.isDigitFallbackEnabled(digit) ? Array.from(this.adapterKeys.get(`seekPercent${digit}`) || []) : [];
  }

  getDefinitions() {
    return Array.from(this.definitions.values(), d => ({
      id: d.id,
      defaultKey: d.defaultKey,
      pressType: d.pressType,
      ...(Array.isArray(d.defaultKeys) ? { defaultKeys: [...d.defaultKeys] } : {}),
      ...(Number.isInteger(d.digitIndex) ? { digitIndex: d.digitIndex } : {}),
      ...(d.speedRule ? { speedRule: { ...d.speedRule } } : {}),
      ...(d.seekRule ? { seekRule: { ...d.seekRule } } : {})
    }));
  }

  getDefinition(id) {
    const d = this.definitions.get(id);
    return d ? {
      id: d.id,
      defaultKey: d.defaultKey,
      pressType: d.pressType,
      ...(Array.isArray(d.defaultKeys) ? { defaultKeys: [...d.defaultKeys] } : {}),
      ...(Number.isInteger(d.digitIndex) ? { digitIndex: d.digitIndex } : {}),
      ...(d.speedRule ? { speedRule: { ...d.speedRule } } : {}),
      ...(d.seekRule ? { seekRule: { ...d.seekRule } } : {})
    } : null;
  }

  hasCustomBinding(id) { return this.userBindings.has(id); }
  isEnabled(id) { return this.definitions.has(id) && this.userEnabled.get(id) !== false; }

  getConfiguredBindings(id) {
    if (!this.definitions.has(id)) return [];
    if (this.userBindings.has(id)) return cloneBindings(this.userBindings.get(id));
    const press = this.getPressType(id);
    return Array.from(this.adapterKeys.get(id) || [], key => ({ key, press }));
  }

  getConfiguredKeys(id) {
    return this.getConfiguredBindings(id).map(b => b.key);
  }

  getActiveKeys(id) {
    const out = [];
    for (const [slot, actionId] of this.actionKeys) {
      if (actionId === id) out.push(Number(slot.split('|')[0]));
    }
    return out;
  }

  getKeys(id) { return this.isEnabled(id) ? this.getConfiguredKeys(id) : []; }

  getActionIdForKey(key, pressType = null) {
    const n = normalizeKey(key);
    if (n === null) return null;
    if (pressType) return this.actionKeys.get(slotOf(n, pressType)) || null;
    return this.actionKeys.get(slotOf(n, 'tap')) || this.actionKeys.get(slotOf(n, 'hold')) || this.actionKeys.get(slotOf(n, 'dbl')) || null;
  }

  has(key, pressType = null) {
    const n = normalizeKey(key);
    if (n === null) return false;
    if (pressType) return this.actionKeys.has(slotOf(n, pressType));
    return this.actionKeys.has(slotOf(n, 'tap')) || this.actionKeys.has(slotOf(n, 'hold')) || this.actionKeys.has(slotOf(n, 'dbl'));
  }

  get(key) {
    const n = normalizeKey(key);
    if (n === null) return undefined;
    return this.actions.get(slotOf(n, 'tap')) || this.actions.get(slotOf(n, 'hold')) || this.actions.get(slotOf(n, 'dbl'));
  }

  rebuild() {
    this.actions.clear();
    this.actionKeys.clear();
    this.conflicts = [];
    const list = [];
    let order = 0;

    for (const [id, def] of this.definitions) {
      if (!this.isEnabled(id)) { order++; continue; }
      const custom = this.hasCustomBinding(id);
      if (this.isDigitAction(id) && !custom) { order++; continue; }
      const bindings = this.getConfiguredBindings(id);
      for (const b of bindings) {
        const n = normalizeKey(b.key);
        if (n !== null) list.push({ id, key: n, pressType: toPress(b.press), handler: def.handler, prio: custom ? 2 : 1, order });
      }
      order++;
    }
    for (const [raw, handler] of this.manualActions) {
      const n = normalizeKey(raw);
      if (n !== null && typeof handler === 'function') list.push({ id: null, key: n, pressType: 'tap', handler, prio: 3, order: -1 });
    }

    list.sort((a, b) => b.prio - a.prio || a.order - b.order);
    for (const c of list) {
      const slot = slotOf(c.key, c.pressType);
      if (this.actionKeys.has(slot)) {
        this.conflicts.push({ key: c.key, id: c.id, pressType: c.pressType, winner: this.actionKeys.get(slot) });
        continue;
      }
      this.actions.set(slot, c.handler);
      this.actionKeys.set(slot, c.id);
    }
    return this.conflicts;
  }

  getConflicts() { return this.conflicts.map(c => ({ ...c })); }
  getLastError() { return this.lastError ? { ...this.lastError } : null; }

  set(key, handler) {
    const n = normalizeKey(key);
    if (n === null || typeof handler !== 'function') return false;
    this.manualActions.set(n, handler);
    this.rebuild();
    return true;
  }

  delete(key, rebuild = true, includeUser = true) {
    const n = normalizeKey(key);
    if (n === null) return false;
    let changed = this.manualActions.delete(n);
    if (includeUser) {
      for (const [id, list] of this.userBindings) {
        const next = list.filter(b => b.key !== n);
        if (next.length === list.length) continue;
        this.userBindings.set(id, next);
        changed = true;
      }
    }
    for (const set of this.adapterKeys.values()) changed = set.delete(n) || changed;
    if (rebuild) this.rebuild();
    return changed;
  }

  remap(from, to, keepOriginal = false, rebuild = true, includeUser = true) {
    const f = normalizeKey(from);
    const t = normalizeKey(to);
    if (f === null || t === null) return false;
    if (includeUser && !keepOriginal) {
      let changed = false;
      for (const [id, list] of this.userBindings) {
        if (!list.some(b => b.key === f)) continue;
        const next = [];
        for (const b of list) {
          const item = b.key === f ? { key: t, press: b.press } : { key: b.key, press: b.press };
          if (!next.some(x => x.key === item.key && x.press === item.press)) next.push(item);
        }
        this.userBindings.set(id, next);
        changed = true;
      }
      if (changed) { if (rebuild) this.rebuild(); return true; }
    }
    if (this.manualActions.has(f)) {
      const fn = this.manualActions.get(f);
      if (!keepOriginal) {
        this.manualActions.delete(f);
        for (const set of this.adapterKeys.values()) set.delete(f);
      }
      this.manualActions.set(t, fn);
      if (rebuild) this.rebuild();
      return true;
    }
    for (const [id, set] of this.adapterKeys) {
      if (!set.has(f)) continue;
      if (!keepOriginal) set.delete(f);
      set.add(t);
      if (rebuild) this.rebuild();
      return true;
    }
    return false;
  }

  applyHotkeys(patch = {}) {
    if (!patch || typeof patch !== 'object') return;
    for (const k of Array.isArray(patch.delete) ? patch.delete : []) this.delete(k, false, false);
    for (const r of Array.isArray(patch.remap) ? patch.remap : []) {
      if (r && typeof r === 'object') this.remap(r.from, r.to, r.keepOriginal, false, false);
    }
    this.rebuild();
  }

  handle(event, session) {
    const key = keyId(event);
    if (event?.pressType === PREPARE_PRESS_TYPE) {
      const prepare = this.definitions.get(this.actionKeys.get(slotOf(key, 'hold')) || '')?.prepare;
      return typeof prepare === 'function' && prepare(session, event) !== false;
    }
    const press = event?.pressType;
    const fn = press
      ? this.actions.get(slotOf(key, press))
      : (this.actions.get(slotOf(key, 'tap')) || this.actions.get(slotOf(key, 'hold')));
    return !!fn && fn(session, event) !== false;
  }

  commit(id, restore) {
    const conflicts = this.rebuild();
    const hit = this.isEnabled(id) && conflicts.find(c => c.id === id || c.winner === id);
    if (!hit) return true;
    restore();
    this.rebuild();
    this.lastError = { type: 'conflict', actionId: id, key: hit.key, pressType: hit.pressType, with: hit.winner ?? hit.id ?? null };
    return false;
  }

  setEnabled(id, enabled) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const prev = this.isEnabled(id);
    this.userEnabled.set(id, Boolean(enabled));
    return this.commit(id, () => this.userEnabled.set(id, prev));
  }

  isKeyAllowedForAction(id, key, press = null) {
    const p = press ? toPress(press) : this.getPressType(id);
    return !((p === 'hold' || p === 'dbl') && isMouseDblKey(key));
  }

  normalizeBindingList(input, id = null, fallbackPress = null) {
    const fallback = fallbackPress ? toPress(fallbackPress) : (id ? this.getPressType(id) : 'tap');
    const out = [];
    for (const item of Array.isArray(input) ? input : [input]) {
      if (item === null || item === undefined || item === '') continue;
      const entry = normalizeBindingEntry(item, fallback);
      if (!entry || (id && !this.isKeyAllowedForAction(id, entry.key, entry.press))) return null;
      if (!out.some(b => b.key === entry.key && b.press === entry.press)) out.push(entry);
    }
    return out;
  }

  setBinding(id, key, press = null) { return this.setBindings(id, key, press); }

  setBindings(id, input, press = null) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const resetToDefault = input === null || input === undefined;
    const clearAll = Array.isArray(input) && !input.length;
    const next = (resetToDefault || clearAll) ? [] : this.normalizeBindingList(input, id, press);
    if (next === null) {
      this.lastError = { type: 'invalid', actionId: id, key: input };
      return false;
    }
    const hadPrev = this.hasCustomBinding(id);
    const prev = cloneBindings(this.userBindings.get(id));
    if (resetToDefault) this.userBindings.delete(id);
    else this.userBindings.set(id, next);
    return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
  }

  addBinding(id, input, press = null) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const fallback = press ? toPress(press) : this.getPressType(id);
    const entry = normalizeBindingEntry(input, fallback);
    if (!entry || !this.isKeyAllowedForAction(id, entry.key, entry.press)) {
      this.lastError = { type: 'invalid', actionId: id, key: input };
      return false;
    }
    const hadPrev = this.hasCustomBinding(id);
    const prev = cloneBindings(this.userBindings.get(id));
    const base = hadPrev ? cloneBindings(prev) : this.getConfiguredBindings(id);
    if (!base.some(b => b.key === entry.key && b.press === entry.press)) base.push(entry);
    this.userBindings.set(id, base);
    return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
  }

  removeBinding(id, input, press = null) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const explicitPress = press
      ? toPress(press)
      : (input && typeof input === 'object' && (input.press === 'hold' || input.press === 'dbl' || input.press === 'tap') ? input.press : null);
    const keyNum = normalizeKey(input && typeof input === 'object' ? input.key : input);
    if (keyNum === null) {
      this.lastError = { type: 'invalid', actionId: id, key: input };
      return false;
    }
    const hadPrev = this.hasCustomBinding(id);
    const prev = cloneBindings(this.userBindings.get(id));
    const current = hadPrev ? prev : this.getConfiguredBindings(id);
    const base = current.filter(b => !(b.key === keyNum && (!explicitPress || b.press === explicitPress)));
    if (base.length === current.length) return false;
    this.userBindings.set(id, base);
    return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
  }

  resetAction(id) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const hadPrev = this.hasCustomBinding(id);
    const prevBind = cloneBindings(this.userBindings.get(id));
    const prevEn = this.isEnabled(id);
    const prevSpeed = this.speedRules.has(id) ? { ...this.speedRules.get(id), defaultKeys: [...this.speedRules.get(id).defaultKeys] } : null;
    const prevSeek = this.seekRules.has(id) ? { ...this.seekRules.get(id), defaultKeys: [...this.seekRules.get(id).defaultKeys] } : null;

    if (id === DEFAULT_HOLD_SPEED_ID && prevSpeed) {
      const def = DEFAULT_SPEED_RULES[0];
      this.speedRules.set(id, { id: def.id, mode: def.mode, rate: def.rate, defaultKeys: [...def.defaultKeys] });
      this._syncDefinitionsOrder();
    }
    const dIdx = parseDefaultDigitIndex(id);
    if (dIdx !== null && prevSeek) {
      const def = DEFAULT_SEEK_RULES[dIdx];
      this.seekRules.set(id, { id: def.id, percent: def.percent, digitIndex: def.digitIndex, defaultKeys: [...def.defaultKeys] });
      this._syncDefinitionsOrder();
    }
    this.userBindings.delete(id);
    this.userEnabled.set(id, true);
    return this.commit(id, () => {
      if (prevSpeed) this.speedRules.set(id, prevSpeed);
      if (prevSeek) this.seekRules.set(id, prevSeek);
      if (prevSpeed || prevSeek) this._syncDefinitionsOrder();
      if (hadPrev) this.userBindings.set(id, prevBind);
      this.userEnabled.set(id, prevEn);
    });
  }

  resetAll() {
    this.manualActions.clear();
    this.userBindings.clear();
    this._setDefaultSpeedRules();
    this._setDefaultSeekRules();
    for (const id of this.definitions.keys()) this.userEnabled.set(id, true);
    this.lastError = null;
    this.rebuild();
    return true;
  }

  loadUserConfig(raw, { legacyHoldRate = null, legacyDigitPercents = null } = {}) {
    this.manualActions.clear();
    this.userBindings.clear();
    this._setDefaultSpeedRules();
    this._setDefaultSeekRules();
    for (const id of this.definitions.keys()) this.userEnabled.set(id, true);
    this.lastError = null;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { raw = null; }
    }
    const applyLegacy = () => {
      let dirty = false;
      if (legacyHoldRate !== null) {
        const defRule = this.speedRules.get(DEFAULT_HOLD_SPEED_ID);
        if (defRule) {
          defRule.rate = normalizeSpeedRate(legacyHoldRate, defRule.rate);
          dirty = true;
        }
      }
      if (Array.isArray(legacyDigitPercents)) {
        for (let d = 0; d <= 9; d++) {
          const rule = this.seekRules.get(`seekPercent${d}`);
          if (rule && legacyDigitPercents[d] !== undefined) {
            rule.percent = normalizeSeekPercent(legacyDigitPercents[d], rule.percent);
            dirty = true;
          }
        }
      }
      if (dirty) this._syncDefinitionsOrder();
    };

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      applyLegacy();
      this.rebuild();
      return false;
    }

    if (Array.isArray(raw.speedRules)) {
      for (const id of Array.from(this.speedRules.keys())) {
        this.adapterKeys.delete(id);
        this.userBindings.delete(id);
        this.userEnabled.delete(id);
      }
      this.speedRules.clear();
      let maxSeq = 0;
      for (const item of raw.speedRules) {
        if (!item || typeof item !== 'object') continue;
        const rawId = typeof item.id === 'string' && isSpeedRuleId(item.id) ? item.id : null;
        const id = rawId && !this.speedRules.has(rawId) ? rawId : this._allocateSpeedRuleId();
        const m = id.match(/^speedRule_(\d+)$/);
        if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
        const mode = toPress(item.mode);
        const rate = normalizeSpeedRate(item.rate, mode === 'hold' ? 3 : 2);
        const defaultKeys = id === DEFAULT_HOLD_SPEED_ID ? [...DEFAULT_SPEED_RULES[0].defaultKeys] : [];
        this.speedRules.set(id, { id, mode, rate, defaultKeys });
        this.adapterKeys.set(id, new Set(defaultKeys));
        this.userEnabled.set(id, true);
      }
      this._speedRuleSeq = Math.max(this._speedRuleSeq, maxSeq + 1);
      this._syncDefinitionsOrder();
    } else if (legacyHoldRate !== null) {
      const defRule = this.speedRules.get(DEFAULT_HOLD_SPEED_ID);
      if (defRule) {
        defRule.rate = normalizeSpeedRate(legacyHoldRate, defRule.rate);
        this._syncDefinitionsOrder();
      }
    }

    if (Array.isArray(raw.seekRules)) {
      for (const id of Array.from(this.seekRules.keys())) {
        this.adapterKeys.delete(id);
        this.userBindings.delete(id);
        this.userEnabled.delete(id);
      }
      this.seekRules.clear();
      let maxSeq = 0;
      for (const item of raw.seekRules) {
        if (!item || typeof item !== 'object') continue;
        const rawId = typeof item.id === 'string' && isSeekRuleId(item.id) ? item.id : null;
        const id = rawId && !this.seekRules.has(rawId) ? rawId : this._allocateSeekRuleId();
        const m = id.match(/^seekRule_(\d+)$/);
        if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
        const dIdx = parseDefaultDigitIndex(id);
        const defaultKeys = dIdx !== null ? [...DEFAULT_SEEK_RULES[dIdx].defaultKeys] : [];
        const percent = normalizeSeekPercent(item.percent, dIdx !== null ? dIdx * 10 : 50);
        this.seekRules.set(id, { id, percent, digitIndex: dIdx, defaultKeys });
        this.adapterKeys.set(id, new Set(defaultKeys));
        this.userEnabled.set(id, true);
      }
      this._seekRuleSeq = Math.max(this._seekRuleSeq, maxSeq + 1);
      this._syncDefinitionsOrder();
    } else if (Array.isArray(legacyDigitPercents)) {
      for (let d = 0; d <= 9; d++) {
        const rule = this.seekRules.get(`seekPercent${d}`);
        if (rule && legacyDigitPercents[d] !== undefined) {
          rule.percent = normalizeSeekPercent(legacyDigitPercents[d], rule.percent);
        }
      }
      this._syncDefinitionsOrder();
    }

    const enabled = raw.enabled && typeof raw.enabled === 'object' ? raw.enabled : {};
    const bindings = raw.bindings && typeof raw.bindings === 'object' ? raw.bindings : {};
    for (const id of this.definitions.keys()) {
      if (hasOwn(enabled, id) && enabled[id] === false) this.userEnabled.set(id, false);
      if (!hasOwn(bindings, id)) continue;
      const rawVal = bindings[id];
      if (Array.isArray(rawVal) && rawVal.length === 0) {
        this.userBindings.set(id, []);
        continue;
      }
      const list = Array.isArray(rawVal) ? rawVal : [rawVal];
      const defPress = this.getPressType(id);
      const entries = [];
      for (const item of list) {
        const entry = normalizeBindingEntry(item, defPress);
        if (entry && this.isKeyAllowedForAction(id, entry.key, entry.press) &&
            !entries.some(b => b.key === entry.key && b.press === entry.press)) {
          entries.push(entry);
        }
      }
      if (entries.length) this.userBindings.set(id, entries);
    }
    this.rebuild();
    return true;
  }

  getUserConfig() {
    const enabled = {};
    const bindings = {};
    for (const id of this.definitions.keys()) {
      if (!this.isEnabled(id)) enabled[id] = false;
      if (!this.userBindings.has(id)) continue;
      const defPress = this.getPressType(id);
      const list = this.userBindings.get(id) || [];
      if (!list.length) {
        bindings[id] = [];
      } else {
        const serialized = list.map(b => (b.press === defPress ? b.key : { key: b.key, press: b.press }));
        bindings[id] = serialized.length === 1 ? serialized[0] : serialized;
      }
    }
    const speedRules = Array.from(this.speedRules.values(), r => ({
      id: r.id,
      mode: r.mode,
      rate: r.rate
    }));
    const seekRules = Array.from(this.seekRules.values(), r => ({
      id: r.id,
      percent: r.percent
    }));
    return { version: CONFIG_VERSION, enabled, bindings, speedRules, seekRules };
  }

  loadFromStorage(storage, key = STORAGE_KEY) {
    let raw = null;
    try { raw = storage?.getValue?.(key, null); } catch {}
    const legacyHoldRate = isSettingCustomized(storage, 'longPressRate')
      ? getSetting(storage, 'longPressRate')
      : null;
    const legacyDigitPercents = isDigitPercentCustomized(storage)
      ? getDigitPercents(storage)
      : null;
    return this.loadUserConfig(raw, { legacyHoldRate, legacyDigitPercents });
  }

  saveToStorage(storage, key = STORAGE_KEY) {
    try {
      return typeof storage?.setValue === 'function' && storage.setValue(key, this.getUserConfig()) !== false;
    } catch { return false; }
  }
}
