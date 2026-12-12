import { getDigitPercent, getSetting, normalizeSetting } from '../core/config.js';
import { SHIFT_MASK, formatKey, isMouseDblKey, keyId, mouseDblKeyId, mouseKeyId, normalizeKey } from '../core/keys.js';

export const CONFIG_VERSION = 2;
export const STORAGE_KEY = 'hotkeyConfig';
export const PREPARE_PRESS_TYPE = 'prepare';

const getSeekSecs = (session, large = false) => {
  const name = large ? 'seekLargeSeconds' : 'seekSeconds';
  try {
    const v = session?.getSeekSeconds?.(large);
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0) {
      return normalizeSetting(name, v);
    }
  } catch {}
  return getSetting(session?.ctx?.GM || session?.GM, name);
};

const getVolStep = session => {
  try {
    const v = session?.getVolumeStep?.();
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0) {
      return normalizeSetting('volumeStep', v);
    }
  } catch {}
  return getSetting(session?.ctx?.GM || session?.GM, 'volumeStep');
};

const getDigitPct = (session, digit) => {
  const fb = digit * 10;
  try {
    const v = session?.getDigitSeekPercent?.(digit);
    if (v !== undefined && v !== null && v !== '') return normalizeSetting('digitPercent', v, fb);
  } catch {}
  try {
    return getDigitPercent(session?.ctx?.GM || session?.GM, digit) ?? fb;
  } catch {
    return fb;
  }
};

const makeDigitHandler = digit => session => {
  if (typeof session?.seekToPercent !== 'function') return false;
  try {
    const ok = typeof session.canSeekToPercent === 'function'
      ? session.canSeekToPercent()
      : !(session.isForcedLive?.() ?? session.ctx?.config?.isLive) &&
        Number.isFinite(Number(session.video?.duration)) && Number(session.video?.duration) > 0;
    if (!ok) return false;
    return session.seekToPercent(getDigitPct(session, digit)) !== false;
  } catch {
    return false;
  }
};

export const ACTION_DEFINITIONS = [
  { id: 'resetRate', defaultKey: 90, handler: s => s.resetOrRestoreRate() },
  { id: 'decreaseRate', defaultKey: 88, handler: s => s.adjustRate(-0.1) },
  { id: 'increaseRate', defaultKey: 67, handler: s => s.adjustRate(0.1) },
  { id: 'volumeDown', defaultKey: 40, repeatable: true, handler: s => s.adjustVolume(-getVolStep(s) / 100) },
  { id: 'volumeUp', defaultKey: 38, repeatable: true, handler: s => s.adjustVolume(getVolStep(s) / 100) },
  { id: 'mute', defaultKey: 77, handler: s => s.toggleMute() },
  { id: 'seekBack', defaultKey: 37, repeatable: true, handler: s => s.seek(-getSeekSecs(s)) },
  { id: 'seekBackLarge', defaultKey: 37 + SHIFT_MASK, repeatable: true, handler: s => s.seek(-getSeekSecs(s, true)) },
  {
    id: 'seekForward',
    defaultKey: 39,
    repeatable: true,
    pressType: 'tap',
    handler: s => (typeof s.seekForward === 'function' ? s.seekForward() : s.seek(getSeekSecs(s)))
  },
  {
    id: 'holdSpeed',
    defaultKeys: [39, mouseKeyId(0)],
    pressType: 'hold',
    prepare: (s, ev) => s.beginHoldSpeed?.(ev),
    handler: (s, ev) => s.armHoldSpeed?.(ev)
  },
  { id: 'seekForwardLarge', defaultKey: 39 + SHIFT_MASK, repeatable: true, handler: s => s.seek(getSeekSecs(s, true)) },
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
  { id: 'next', defaultKey: 78, handler: s => s.playNext() },
  ...Array.from({ length: 10 }, (_, d) => ({
    id: `seekPercent${d}`,
    defaultKey: 48 + d,
    defaultKeys: [48 + d, 96 + d],
    digitIndex: d,
    handler: makeDigitHandler(d)
  }))
];

const toPress = v => (v === 'hold' ? 'hold' : 'tap');
const slotOf = (key, press) => `${key}|${toPress(press)}`;
const hasOwn = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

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
    this.conflicts = [];
    this.lastError = null;
    this.registerDefaults();
  }

  registerDefaults() {
    this.manualActions.clear();
    for (const def of ACTION_DEFINITIONS) {
      this.definitions.set(def.id, { ...def, pressType: toPress(def.pressType) });
      const defaults = Array.isArray(def.defaultKeys) ? def.defaultKeys : [def.defaultKey];
      this.adapterKeys.set(def.id, new Set(defaults));
      this.userEnabled.set(def.id, true);
    }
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
    return !!id && this.isEnabled(id) && !this.hasCustomBinding(id);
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
      ...(Number.isInteger(d.digitIndex) ? { digitIndex: d.digitIndex } : {})
    }));
  }

  getDefinition(id) {
    const d = this.definitions.get(id);
    return d ? {
      id: d.id,
      defaultKey: d.defaultKey,
      pressType: d.pressType,
      ...(Array.isArray(d.defaultKeys) ? { defaultKeys: [...d.defaultKeys] } : {}),
      ...(Number.isInteger(d.digitIndex) ? { digitIndex: d.digitIndex } : {})
    } : null;
  }

  hasCustomBinding(id) { return this.userBindings.has(id); }
  isEnabled(id) { return this.definitions.has(id) && this.userEnabled.get(id) !== false; }

  getConfiguredKeys(id) {
    if (!this.definitions.has(id)) return [];
    if (this.userBindings.has(id)) return this.userBindings.get(id).slice();
    return Array.from(this.adapterKeys.get(id) || []);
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
    return this.actionKeys.get(slotOf(n, 'tap')) || this.actionKeys.get(slotOf(n, 'hold')) || null;
  }

  has(key, pressType = null) {
    const n = normalizeKey(key);
    if (n === null) return false;
    if (pressType) return this.actionKeys.has(slotOf(n, pressType));
    return this.actionKeys.has(slotOf(n, 'tap')) || this.actionKeys.has(slotOf(n, 'hold'));
  }

  get(key) {
    const n = normalizeKey(key);
    if (n === null) return undefined;
    return this.actions.get(slotOf(n, 'tap')) || this.actions.get(slotOf(n, 'hold'));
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
      const keys = custom ? this.userBindings.get(id) : this.adapterKeys.get(id);
      for (const k of keys || []) {
        const n = normalizeKey(k);
        if (n !== null) list.push({ id, key: n, pressType: def.pressType, handler: def.handler, prio: custom ? 2 : 1, order });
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
        const next = list.filter(k => k !== n);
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
        if (!list.includes(f)) continue;
        this.userBindings.set(id, Array.from(new Set(list.map(k => (k === f ? t : k)))));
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

  isKeyAllowedForAction(id, key) {
    return !(this.isHoldAction(id) && isMouseDblKey(key));
  }

  normalizeBindingList(input, id = null) {
    const keys = [];
    for (const item of Array.isArray(input) ? input : [input]) {
      if (item === null || item === undefined || item === '') continue;
      const n = normalizeKey(item);
      if (n === null || (id && !this.isKeyAllowedForAction(id, n))) return null;
      if (!keys.includes(n)) keys.push(n);
    }
    return keys;
  }

  setBinding(id, key) { return this.setBindings(id, key); }

  setBindings(id, input) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const resetToDefault = input === null || input === undefined;
    const clearAll = Array.isArray(input) && !input.length;
    const next = (resetToDefault || clearAll) ? [] : this.normalizeBindingList(input, id);
    if (next === null) {
      this.lastError = { type: 'invalid', actionId: id, key: input };
      return false;
    }
    const hadPrev = this.hasCustomBinding(id);
    const prev = this.userBindings.get(id);
    if (resetToDefault) this.userBindings.delete(id);
    else this.userBindings.set(id, next);
    return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
  }

  addBinding(id, key) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const n = normalizeKey(key);
    if (n === null || !this.isKeyAllowedForAction(id, n)) {
      this.lastError = { type: 'invalid', actionId: id, key };
      return false;
    }
    const hadPrev = this.hasCustomBinding(id);
    const prev = this.userBindings.get(id);
    const base = hadPrev ? prev.slice() : this.getConfiguredKeys(id);
    if (!base.includes(n)) base.push(n);
    this.userBindings.set(id, base);
    return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
  }

  removeBinding(id, key) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const n = normalizeKey(key);
    if (n === null) {
      this.lastError = { type: 'invalid', actionId: id, key };
      return false;
    }
    const hadPrev = this.hasCustomBinding(id);
    const prev = this.userBindings.get(id);
    const current = hadPrev ? prev : this.getConfiguredKeys(id);
    const base = current.filter(k => k !== n);
    if (base.length === current.length) return false;
    // Keep an explicit empty array `[]` when the user removes the last shortcut so the action
    // becomes unassigned instead of snapping back to its default key (which could even conflict
    // with another action that took over the default key).
    this.userBindings.set(id, base);
    return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
  }

  resetAction(id) {
    if (!this.definitions.has(id)) return false;
    this.lastError = null;
    const hadPrev = this.hasCustomBinding(id);
    const prevBind = this.userBindings.get(id);
    const prevEn = this.isEnabled(id);
    this.userBindings.delete(id);
    this.userEnabled.set(id, true);
    return this.commit(id, () => {
      if (hadPrev) this.userBindings.set(id, prevBind);
      this.userEnabled.set(id, prevEn);
    });
  }

  resetAll() {
    this.manualActions.clear();
    this.userBindings.clear();
    for (const id of this.definitions.keys()) this.userEnabled.set(id, true);
    this.lastError = null;
    this.rebuild();
    return true;
  }

  loadUserConfig(raw) {
    this.manualActions.clear();
    this.userBindings.clear();
    for (const id of this.definitions.keys()) this.userEnabled.set(id, true);
    this.lastError = null;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { raw = null; }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      this.rebuild();
      return false;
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
      const keys = [];
      for (const item of list) {
        const n = normalizeKey(item);
        if (n !== null && this.isKeyAllowedForAction(id, n) && !keys.includes(n)) keys.push(n);
      }
      if (keys.length) this.userBindings.set(id, keys);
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
      const keys = this.userBindings.get(id);
      if (!keys?.length) bindings[id] = [];
      else bindings[id] = keys.length === 1 ? keys[0] : keys.slice();
    }
    return { version: CONFIG_VERSION, enabled, bindings };
  }

  loadFromStorage(storage, key = STORAGE_KEY) {
    let raw = null;
    try { raw = storage?.getValue?.(key, null); } catch {}
    return this.loadUserConfig(raw);
  }

  saveToStorage(storage, key = STORAGE_KEY) {
    try {
      return typeof storage?.setValue === 'function' && storage.setValue(key, this.getUserConfig()) !== false;
    } catch { return false; }
  }
}
