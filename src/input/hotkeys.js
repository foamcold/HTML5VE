import { getDigitPercent, normalizeSetting } from '../core/config.js';
import { isTypingContext, releasePlayerControlFocus, stopEvent } from '../core/dom.js';
import { HOLD_DELAY, getDigitKeyIndex, getKeyCode } from '../core/keys.js';
import { PREPARE_PRESS_TYPE } from './actions.js';
import { MouseHotkeyManager } from './mouse.js';

const isPlainDigit = ev => !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey;
const DOUBLE_PRESS_WINDOW = 200;

export const getEventToken = ev => {
  if (!ev) return '';
  if (ev.h5veMouse === true) return `mouse:${ev.button}`;
  if (typeof ev.code === 'string' && ev.code) return ev.code;
  return `key:${getKeyCode(ev)}`;
};

export class HotkeyManager {
  constructor(ctx, actions, getSession) {
    this.ctx = ctx;
    this.actions = actions;
    this.getSession = getSession;
    this._bound = false;
    this.target = null;
    this._consumedKeys = new Map();
    this._heldKeys = new Map();
    this._pendingTaps = new Map();
    this._pendingDblArms = new Map();
    this._pendingDbls = new Map();
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyPress = this.onKeyPress.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.resetTransientState = this.resetTransientState.bind(this);
    this._docPipWins = new Map();
    this._onDocPipEnter = e => this.bindDocPipWindow(e?.window || this.ctx.win?.documentPictureInPicture?.window);
    try {
      this.mouse = new MouseHotkeyManager(this);
    } catch {
      this.mouse = null;
    }
  }

  getActiveDocPipWindow() {
    const pipWin = this.ctx.win?.documentPictureInPicture?.window;
    return pipWin && !pipWin.closed ? pipWin : null;
  }

  bindDocPipWindow(pipWin) {
    if (!pipWin || pipWin.closed || this._docPipWins.has(pipWin)) return;
    const cleanup = () => {
      pipWin.removeEventListener?.('keydown', this.onKeyDown, true);
      pipWin.removeEventListener?.('keypress', this.onKeyPress, true);
      pipWin.removeEventListener?.('keyup', this.onKeyUp, true);
      pipWin.removeEventListener?.('blur', this.resetTransientState);
      pipWin.removeEventListener?.('pagehide', onHide);
      this._docPipWins.delete(pipWin);
    };
    const onHide = () => {
      cleanup();
      this.resetTransientState();
    };
    this._docPipWins.set(pipWin, cleanup);
    pipWin.addEventListener?.('keydown', this.onKeyDown, true);
    pipWin.addEventListener?.('keypress', this.onKeyPress, true);
    pipWin.addEventListener?.('keyup', this.onKeyUp, true);
    pipWin.addEventListener?.('blur', this.resetTransientState);
    pipWin.addEventListener?.('pagehide', onHide);
  }

  isUsableSession(session) {
    if (!session?.video) return null;
    const inDocPip = !!this.getActiveDocPipWindow();
    if (!inDocPip && !session.isConnected?.()) return null;
    const ok = inDocPip ||
      (typeof session.isVisible !== 'function' || session.isVisible()) ||
      this.ctx.doc.pictureInPictureElement === session.video ||
      session.isWebFullscreen?.() ||
      session.fullScreen?.isFull?.();
    return ok ? session : null;
  }

  getUsableSession(resolve = false) {
    let session = this.isUsableSession(this.getSession());
    if (!session && resolve) {
      this.ctx.bus?.emit?.('resolveVideoSession');
      session = this.isUsableSession(this.getSession());
    }
    return session;
  }

  shouldSkip(event) {
    const code = getKeyCode(event);
    const key = this.actions.keyId(event);
    const hasAction = this.actions.has(key);
    const doc = event?.target?.ownerDocument || this.ctx.doc;
    if (!code || event.isComposing || code === 229 || event.defaultPrevented || (event.isTrusted === false && !event.h5veForwarded)) return true;
    if ((event.ctrlKey || event.metaKey || event.altKey) && !hasAction) return true;
    if (isTypingContext(doc, event)) return true;
    if (event.shiftKey && !hasAction && ![13, 37, 39].includes(code)) return true;
    return false;
  }

  getDigitSeekPercent(session, digit) {
    const rule = this.actions.getSeekRule?.(this.actions.getDigitActionId(digit));
    if (rule && Number.isFinite(rule.percent)) return rule.percent;
    try {
      const v = session?.getDigitSeekPercent?.(digit);
      if (v !== undefined && v !== null && v !== '') return normalizeSetting('digitPercent', v, digit * 10);
    } catch {}
    return getDigitPercent(this.ctx.GM || session?.ctx?.GM, digit);
  }

  canSeekToPercent(session) {
    if (typeof session?.seekToPercent !== 'function') return false;
    if (typeof session.canSeekToPercent === 'function') {
      try { return !!session.canSeekToPercent(); } catch { return false; }
    }
    const forced = session.isForcedLive?.() ?? !!session.ctx?.config?.isLive;
    const d = Number(session.video?.duration);
    return !forced && Number.isFinite(d) && d > 0;
  }

  tokenList(ev) {
    if (!ev) return [];
    if (ev.h5veMouse === true) return [`mouse:${ev.button}`];
    const list = [];
    if (typeof ev.code === 'string' && ev.code) list.push(`code:${ev.code}`, ev.code);
    if (typeof ev.key === 'string' && ev.key) list.push(`keyval:${ev.key}`);
    const code = getKeyCode(ev);
    if (code) list.push(`key:${code}`);
    return list;
  }

  consumeEvent(ev, pressType = 'tap') {
    for (const token of this.tokenList(ev)) {
      if (!this._consumedKeys.has(token)) this._consumedKeys.set(token, pressType);
    }
  }

  isOwned(ev) {
    return this.tokenList(ev).some(t => this._consumedKeys.has(t));
  }

  consumeFollowupEvent(ev) {
    if (!this.isOwned(ev)) return false;
    stopEvent(ev);
    return true;
  }

  // ---- Tap & hold scheduling (timer-driven, zero polling) ----

  beginHoldInput(token, key, session) {
    if (!token) return null;
    this.finishHoldInput(token);
    const entry = { token, key, session: session || null, armed: false, isSpeedHold: false, timer: null };
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (this._heldKeys.get(token) === entry) this.armHoldEntry(entry);
    }, HOLD_DELAY);
    entry.timer?.unref?.();
    this._heldKeys.set(token, entry);
    return entry;
  }

  armHoldEntry(entry) {
    if (!entry || entry.armed) return false;
    clearTimeout(entry.timer);
    entry.timer = null;
    this.cancelPendingTap(entry.token);
    const session = entry.session || this.getUsableSession();
    if (!session) return false;
    entry.armed = true;
    entry.session = session;
    this.cancelPendingDblArm(entry.token);
    this.cancelPendingDbl(entry.key, false);
    try {
      const handled = this.actions.handle({ h5veKeyId: entry.key, pressType: 'hold' }, session);
      if (handled === false && !this.actions.has(entry.key, 'hold')) {
        session.armHoldSpeed?.();
      }
      return true;
    } catch {
      entry.armed = false;
      return false;
    }
  }

  isHoldArmed(token) {
    return !!(token && this._heldKeys.get(token)?.armed);
  }

  finishHoldInput(token) {
    const entry = this._heldKeys.get(token);
    if (!entry) return null;
    clearTimeout(entry.timer);
    this._heldKeys.delete(token);
    if (entry.isSpeedHold || !this.actions.has(entry.key, 'hold')) {
      const session = entry.session || this.getSession();
      try { session?.endHoldSpeed?.(); } catch {}
    }
    return entry;
  }

  armPendingTap(token, tapId, key, session) {
    if (!token) return;
    this.cancelPendingTap(token);
    const entry = { tapId, key, session, timer: null };
    entry.timer = setTimeout(() => {
      if (this._pendingTaps.get(token) === entry) this._pendingTaps.delete(token);
    }, HOLD_DELAY);
    entry.timer?.unref?.();
    this._pendingTaps.set(token, entry);
  }

  cancelPendingTap(token) {
    const entry = token && this._pendingTaps.get(token);
    if (!entry) return false;
    clearTimeout(entry.timer);
    this._pendingTaps.delete(token);
    return true;
  }

  flushPendingTap(token) {
    const entry = token && this._pendingTaps.get(token);
    if (!entry) return null;
    clearTimeout(entry.timer);
    this._pendingTaps.delete(token);
    const session = entry.session || this.getSession();
    if (session) entry.handled = this.actions.handle({ h5veKeyId: entry.key, pressType: 'tap' }, session) !== false;
    return entry;
  }

  cancelPendingDblArm(token) {
    return !!(token && this._pendingDblArms.delete(token));
  }

  cancelPendingDbl(key = null, flushTap = true) {
    if (key != null) {
      const entry = this._pendingDbls.get(key);
      if (!entry) return false;
      clearTimeout(entry.timer);
      this._pendingDbls.delete(key);
      if (flushTap && entry.tapId && entry.session) {
        this.actions.handle({ h5veKeyId: entry.key, pressType: 'tap' }, entry.session);
      }
      return true;
    }
    for (const entry of this._pendingDbls.values()) clearTimeout(entry.timer);
    this._pendingDbls.clear();
    return true;
  }

  armPendingDbl(key, tapId, session) {
    this.cancelPendingDbl(key, false);
    const entry = { key, tapId, session, timer: null };
    entry.timer = setTimeout(() => {
      if (this._pendingDbls.get(key) !== entry) return;
      this._pendingDbls.delete(key);
      if (tapId && session) {
        this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session);
      }
    }, DOUBLE_PRESS_WINDOW);
    entry.timer?.unref?.();
    this._pendingDbls.set(key, entry);
  }

  // ---- Unified physical press / release ----

  pressInput(key, source, repeat = false, event = null, resolved = null, { deferTapForDbl = false } = {}) {
    const tapId = this.actions.getActionIdForKey(key, 'tap');
    const holdId = this.actions.getActionIdForKey(key, 'hold');
    const dblId = this.actions.getActionIdForKey(key, 'dbl');
    if (!tapId && !holdId && !dblId) {
      if (source === 'mouse' && event) {
        this.consumeEvent(event, 'tap');
        return { handled: false, tap: false, hold: false, token: getEventToken(event) || `input:${key}`, silent: true };
      }
      return { handled: false, tap: false, hold: false };
    }
    this.resetSpeed(key);
    for (const otherKey of Array.from(this._pendingDbls.keys())) {
      if (otherKey !== key) this.cancelPendingDbl(otherKey, true);
    }

    const session = resolved || this.getUsableSession(!repeat);
    if (!session) return { handled: false, tap: !!tapId, hold: !!holdId, dbl: !!dblId, missingSession: true };
    const token = getEventToken(event) || `input:${key}`;

    if (repeat) {
      if (holdId) {
        this.cancelPendingTap(token);
        this.cancelPendingDblArm(token);
        const entry = this._heldKeys.get(token);
        if (entry) this.armHoldEntry(entry);
        return { handled: true, tap: false, hold: true, session };
      }
      if (dblId && this._pendingDblArms.has(token)) {
        this.cancelPendingDblArm(token);
        if (!this.actions.isRepeatable(tapId)) {
          if (event) { this.consumeEvent(event, 'tap'); stopEvent(event); }
          return { handled: true, tap: !!tapId, hold: false, repeated: true, session };
        }
        if (event) this.consumeEvent(event, 'tap');
        const handled = this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session) !== false;
        return { handled, tap: true, hold: false, repeated: true, session };
      }
      if (!this.actions.isRepeatable(tapId)) {
        if (event) { this.consumeEvent(event, 'tap'); stopEvent(event); }
        return { handled: true, tap: true, hold: false, repeated: true, session };
      }
      if (event) this.consumeEvent(event, 'tap');
      const handled = this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session) !== false;
      return { handled, tap: true, hold: false, repeated: true, session };
    }

    // Second quick press within DOUBLE_PRESS_WINDOW fires double-press immediately (for keyboard; mouse.js coordinates pointer double-clicks).
    if (source !== 'mouse' && dblId && this._pendingDbls.has(key)) {
      this.cancelPendingDbl(key, false);
      this.cancelPendingDblArm(token);
      if (event) this.consumeEvent(event, 'dbl');
      const dblHandled = this.actions.handle({ h5veKeyId: key, pressType: 'dbl' }, session) !== false;
      if (event) {
        this.ctx.debug('hotkey captured (dbl):', this.actions.formatKey(key));
        stopEvent(event);
      }
      return { handled: true, tap: false, hold: false, dbl: true, dblHandled, session, token };
    }

    if (event) this.consumeEvent(event, holdId && !tapId && !dblId ? 'hold' : 'tap');
    if (holdId) {
      const entry = this.beginHoldInput(token, key, session);
      const prepared = this.actions.handle({ h5veKeyId: key, pressType: PREPARE_PRESS_TYPE }, session);
      if (entry && prepared) entry.isSpeedHold = true;
    }

    let pendingTap = false;
    let tapHandled = false;
    if (source !== 'mouse' && dblId) {
      this._pendingDblArms.set(token, { key, tapId, session });
    } else if (source === 'mouse' && deferTapForDbl) {
      pendingTap = !!tapId;
    } else if (tapId && holdId) {
      this.armPendingTap(token, tapId, key, session);
      pendingTap = true;
    } else if (tapId) {
      tapHandled = this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session) !== false;
    }

    if (event) {
      this.ctx.debug('hotkey captured:', this.actions.formatKey(key));
      if (source !== 'mouse') stopEvent(event);
    }
    return { handled: true, tap: !!tapId, hold: !!holdId, dbl: !!dblId, pendingTap, tapHandled, session, token };
  }

  releaseInput(key, _source, event = null) {
    const token = getEventToken(event) || `input:${key}`;
    const pending = this.flushPendingTap(token);
    const dblArm = this._pendingDblArms.get(token);
    this._pendingDblArms.delete(token);
    const entry = this.finishHoldInput(token);
    const pressType = this._consumedKeys.get(token) || null;
    for (const t of this.tokenList(event)) this._consumedKeys.delete(t);
    this._consumedKeys.delete(token);
    if (dblArm && !entry?.armed) {
      this.armPendingDbl(dblArm.key, dblArm.tapId, dblArm.session);
      return { handled: true, armed: false, tap: false, dblPending: true, hold: !!entry };
    }
    if (pending) return { handled: true, armed: false, tap: true, tapHandled: pending.handled !== false, hold: !!entry };
    if (entry) return { handled: true, armed: entry.armed, tap: false, hold: true };
    return { handled: pressType !== null, armed: false, tap: pressType === 'tap', hold: false };
  }

  // ---- Keyboard event listeners ----

  onKeyDown(event) {
    try {
      if (this.ctx.hotkeyCaptureActive) return;
      const code = getKeyCode(event);
      const key = this.actions.keyId(event);
      const hasAction = this.actions.has(key);
      const digitKey = getDigitKeyIndex(event);
      const eventDoc = event?.target?.ownerDocument || this.ctx.doc;
      const canResolve = !event.defaultPrevented && !event.isComposing &&
        !isTypingContext(eventDoc, event) &&
        (hasAction || (isPlainDigit(event) && digitKey !== null));
      const session = this.getUsableSession(canResolve);
      const skip = this.shouldSkip(event);
      if (event.repeat) this.consumeFollowupEvent(event);
      if (skip) return;
      this.resetSpeed(key);

      if (this.ctx.frameBridge?.forwardHotkey(event, 'keydown')) {
        this.consumeEvent(event, this.actions.getActionIdForKey(key, 'tap') ? 'tap' : 'hold');
        stopEvent(event);
        return;
      }
      if (!session) {
        const digit = isPlainDigit(event) ? this.actions.getDigitFallbackIndexForKey(code) : null;
        const fwd = this.actions.getActionIdForKey(key, 'tap') || this.actions.getActionIdForKey(key, 'hold') || (digit !== null ? `seekPercent${digit}` : null);
        if (fwd && this.ctx.frameBridge?.forwardHotkey(event, 'keydown', fwd)) {
          this.consumeEvent(event, this.actions.getActionIdForKey(key, 'tap') ? 'tap' : 'hold');
          stopEvent(event);
        }
        return;
      }

      const tapId = this.actions.getActionIdForKey(key, 'tap');
      const isSeekRuleTap = this.actions.getDigitActionIndex(tapId) !== null || !!this.actions.isSeekRuleAction?.(tapId);
      const fallbackDigit = !hasAction && isPlainDigit(event) ? this.actions.getDigitFallbackIndexForKey(code) : null;
      const fallbackPct = fallbackDigit !== null ? this.getDigitSeekPercent(session, fallbackDigit) : null;
      const hasPercentFallback = fallbackDigit !== null && fallbackPct !== null && this.canSeekToPercent(session);

      if (!hasAction && !hasPercentFallback) return;
      this.mouse?.cancelPendingClick?.();
      releasePlayerControlFocus(eventDoc, session);

      if (isSeekRuleTap && !this.actions.getActionIdForKey(key, 'hold') && !this.actions.getActionIdForKey(key, 'dbl')) {
        if (event.repeat) {
          if (this.isOwned(event)) { this.consumeEvent(event, 'tap'); stopEvent(event); }
          return;
        }
        if (!this.canSeekToPercent(session)) return;
        if (this.actions.handle(event, session) === false) return;
        this.consumeEvent(event, 'tap');
        stopEvent(event);
        return;
      }

      if (hasPercentFallback) {
        if (event.repeat) {
          if (this.isOwned(event)) { this.consumeEvent(event, 'tap'); stopEvent(event); }
          return;
        }
        if (session.seekToPercent(fallbackPct) === false) return;
        this.consumeEvent(event, 'tap');
        stopEvent(event);
        return;
      }

      this.pressInput(key, 'keyboard', event.repeat, event, session);
    } catch (err) {
      this.ctx.debug('hotkey keydown failed:', err);
    }
  }

  onKeyPress(event) {
    try {
      if (this.ctx.hotkeyCaptureActive) return;
      this.ctx.frameBridge?.forwardHotkey(event, 'keypress');
      this.consumeFollowupEvent(event);
    } catch {}
  }

  onKeyUp(event) {
    try {
      if (this.ctx.hotkeyCaptureActive) return;
      this.ctx.frameBridge?.forwardHotkey(event, 'keyup');
      const tokens = this.tokenList(event);
      let owned = false;
      for (const token of tokens) {
        if (this._pendingTaps.has(token)) { this.flushPendingTap(token); owned = true; }
        const dblArm = this._pendingDblArms.get(token);
        if (dblArm) {
          this._pendingDblArms.delete(token);
          const entry = this.finishHoldInput(token);
          if (!entry?.armed) this.armPendingDbl(dblArm.key, dblArm.tapId, dblArm.session);
          owned = true;
        } else if (this._heldKeys.has(token)) {
          this.finishHoldInput(token);
          owned = true;
        }
        if (this._consumedKeys.has(token)) owned = true;
      }
      for (const token of tokens) this._consumedKeys.delete(token);
      if (owned) stopEvent(event);
    } catch {}
  }

  resetSpeed(preservedKey = null) {
    if (preservedKey != null && this.actions.getActionIdForKey(preservedKey, 'hold')) return;
    for (const entry of this._pendingTaps.values()) clearTimeout(entry.timer);
    this._pendingTaps.clear();
    this._pendingDblArms.clear();
    if (preservedKey == null) {
      this.cancelPendingDbl(null, false);
    } else {
      for (const k of Array.from(this._pendingDbls.keys())) {
        if (k !== preservedKey) this.cancelPendingDbl(k, true);
      }
    }
    const held = Array.from(this._heldKeys.values());
    this._heldKeys.clear();
    for (const entry of held) {
      clearTimeout(entry.timer);
      if (entry.isSpeedHold || !this.actions.has(entry.key, 'hold')) {
        try { entry.session?.endHoldSpeed?.(); } catch {}
      }
    }
    try { this.getSession()?.resetTemporarySpeed?.(); } catch {}
  }

  resetTransientState() {
    this.ctx.frameBridge?.resetForwardedHotkeys();
    this.mouse?.reset();
    this.resetSpeed();
    this._consumedKeys.clear();
  }

  start() {
    if (this._bound) return;
    this._bound = true;
    this.target = this.ctx.win;
    this.target.addEventListener('keydown', this.onKeyDown, true);
    this.target.addEventListener('keypress', this.onKeyPress, true);
    this.target.addEventListener('keyup', this.onKeyUp, true);
    this.target.addEventListener('blur', this.resetTransientState);
    this.ctx.doc.addEventListener('visibilitychange', this.resetTransientState);
    this.ctx.win?.documentPictureInPicture?.addEventListener?.('enter', this._onDocPipEnter);
    const existingPip = this.getActiveDocPipWindow();
    if (existingPip) this.bindDocPipWindow(existingPip);
    this.mouse?.start();
  }

  stop() {
    if (!this._bound) return;
    this._bound = false;
    this.target?.removeEventListener('keydown', this.onKeyDown, true);
    this.target?.removeEventListener('keypress', this.onKeyPress, true);
    this.target?.removeEventListener('keyup', this.onKeyUp, true);
    this.target?.removeEventListener('blur', this.resetTransientState);
    this.target = null;
    this.ctx.doc.removeEventListener('visibilitychange', this.resetTransientState);
    this.ctx.win?.documentPictureInPicture?.removeEventListener?.('enter', this._onDocPipEnter);
    for (const cleanup of Array.from(this._docPipWins.values())) {
      try { cleanup(); } catch {}
    }
    this._docPipWins.clear();
    this.mouse?.stop();
    this.resetTransientState();
  }
}
