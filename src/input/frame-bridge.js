import { MIN_VISIBLE_AREA, doClick, getDeepActiveElement, goNextByNumberedUrl, viewArea } from '../core/dom.js';
import { ALT_MASK, CTRL_MASK, META_MASK, SHIFT_MASK, getKeyCode } from '../core/keys.js';
import { FullPage } from '../player/fullscreen.js';
import { triggerAnchorDownload } from '../player/screenshot.js';
import { isSeekRuleId, isSpeedRuleId } from './actions.js';

const FORWARDED = new Set([
  'playPause', 'volumeUp', 'volumeDown', 'mute', 'seekBack', 'seekBackLarge',
  'seekForward', 'seekForwardLarge', 'holdSpeed', 'previousFrame', 'nextFrame',
  'rotateLeft', 'rotateRight', 'rotateReset', 'resetRate', 'increaseRate', 'decreaseRate',
  'screenshot'
]);
const isForwarded = id => FORWARDED.has(id) || isSeekRuleId(id) || isSpeedRuleId(id);

export class FrameBridge {
  constructor(ctx) {
    this.ctx = ctx;
    this.iframeFullPage = null;
    this.videoFrameSources = new Set();
    this.videoFrameStates = new Map();
    this._forwardedKeys = new Map();
    this._announced = false;
    this._lastState = '';
    this._offChange = null;
    this._offScan = null;
    this._onState = () => this.announceVideoFrame();
    this.onMessage = this.onMessage.bind(this);
  }

  announceVideoFrame() {
    if (this.ctx.isTop) return;
    const session = this.ctx.currentSession;
    if (!session?.video && !this._announced) return;
    const available = !!this.ctx.hotkeys?.getUsableSession() &&
      (session.isVisible?.() !== false || !!session.fullPage?._isFull || this.ctx.doc.pictureInPictureElement === session.video);
    const state = {
      available,
      playing: available && !session.video.paused && !session.video.ended,
      bindings: available ? this.getForwardableBindings(session) : []
    };
    const serialized = JSON.stringify(state);
    if (serialized === this._lastState) return;
    this.ctx.win.top.postMessage({ id: 'h5ve:init-video-frame', state }, '*');
    this._lastState = serialized;
    this._announced = true;
  }

  createHotkeyEvent(payload) {
    const actions = this.ctx.hotkeys?.actions;
    if (!actions || !payload || !['keydown', 'keypress', 'keyup'].includes(payload.type)) return null;
    const key = actions.normalizeKey(payload.key);
    if (!Number.isInteger(payload.key) || key === null) return null;
    const code = key % SHIFT_MASK;
    return {
      type: payload.type,
      keyCode: code,
      which: code,
      code: typeof payload.code === 'string' && payload.code.length <= 64 ? payload.code : '',
      shiftKey: !!(key & SHIFT_MASK),
      ctrlKey: !!(key & CTRL_MASK),
      altKey: !!(key & ALT_MASK),
      metaKey: !!(key & META_MASK),
      repeat: payload.repeat === true,
      h5veForwarded: true,
      target: getDeepActiveElement(this.ctx.doc) || this.ctx.doc.body,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() {}
    };
  }

  getForwardableBindings(session) {
    const hotkeys = this.ctx.hotkeys;
    if (!hotkeys || !session?.video || this.ctx.hotkeyCaptureActive) return [];
    const actions = hotkeys.actions;
    const out = [];
    for (const def of actions.getDefinitions()) {
      const id = def.id;
      if (!isForwarded(id) || !actions.isEnabled(id)) continue;
      const digit = actions.getDigitActionIndex(id);
      if ((digit !== null || actions.isSeekRuleAction?.(id)) && !hotkeys.canSeekToPercent(session)) continue;
      if ((id.startsWith('seek') || id === 'previousFrame' || id === 'nextFrame') && session.canSeek?.() === false) continue;
      if ((id.endsWith('Rate') || isSpeedRuleId(id)) && session.isForcedLive?.()) continue;
      const keys = new Set([...actions.getActiveKeys(id), ...(digit === null ? [] : actions.getDigitFallbackKeys(digit))]);
      for (const key of keys) {
        const press = actions.getPressType(id);
        const owner = actions.getActionIdForKey(key, press);
        if (owner && owner !== id) continue;
        const ev = this.createHotkeyEvent({ type: 'keydown', key });
        if (ev && !hotkeys.shouldSkip(ev)) out.push({ key, action: id });
      }
    }
    return out;
  }

  findFrameBySource(source) {
    const frames = Array.from(this.ctx.doc.getElementsByTagName('iframe'));
    const direct = frames.find(f => { try { return f.contentWindow === source; } catch { return false; } });
    if (direct) return direct;
    return frames.find(f => {
      try {
        const target = f.contentWindow;
        for (let cur = source, d = 0; cur && d < 20; d++, cur = cur.parent) {
          if (cur === target) return true;
          if (cur === cur.parent) break;
        }
      } catch {}
      return false;
    }) || null;
  }

  findHotkeyTarget(key, action) {
    if (!isForwarded(action)) return null;
    let best = null;
    let bestScore = -1;
    for (const [source, state] of this.videoFrameStates) {
      if (!state.available || !state.bindings.some(b => b.key === key && b.action === action)) continue;
      const frame = this.findFrameBySource(source);
      if (!frame || frame.isConnected === false) continue;
      const cs = this.ctx.win.getComputedStyle?.(frame);
      if (cs && (cs.visibility === 'hidden' || cs.visibility === 'collapse' || cs.opacity === '0')) continue;
      const area = viewArea(this.ctx.win, this.ctx.doc, frame);
      if (area < MIN_VISIBLE_AREA) continue;
      const score = area + (state.playing ? 1e12 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { source, origin: state.origin };
      }
    }
    return best;
  }

  forwardHotkey(ev, type, action = null) {
    if (!this.ctx.isTop || !['keydown', 'keypress', 'keyup'].includes(type)) return false;
    const token = ev.code || String(getKeyCode(ev));
    const key = this.ctx.hotkeys.actions.keyId(ev);
    const target = this._forwardedKeys.get(token) || (type === 'keydown' && action ? this.findHotkeyTarget(key, action) : null);
    if (!target) return false;
    try {
      target.source.postMessage({ id: 'h5ve:hotkey', event: { type, key, code: ev.code || '', repeat: ev.repeat === true } }, target.origin);
      if (type === 'keydown') this._forwardedKeys.set(token, target);
      if (type === 'keyup') this._forwardedKeys.delete(token);
      return true;
    } catch {
      this._forwardedKeys.delete(token);
      return false;
    }
  }

  resetForwardedHotkeys() {
    const targets = new Map(Array.from(this._forwardedKeys.values(), t => [t.source, t.origin]));
    this._forwardedKeys.clear();
    for (const [src, origin] of targets) {
      try { src.postMessage({ id: 'h5ve:reset-hotkeys' }, origin); } catch {}
    }
  }

  ensureFrameFullPage(source) {
    const frame = this.findFrameBySource(source);
    if (!frame) return null;
    if (!this.iframeFullPage || this.iframeFullPage.container !== frame) {
      this.iframeFullPage = new FullPage(this.ctx, frame, () => frame);
    }
    return this.iframeFullPage;
  }

  onMessage(ev) {
    const id = ev.data?.id;
    if (!ev.source || typeof id !== 'string' || !id.startsWith('h5ve:')) return;

    if (id === 'h5ve:hotkey' || id === 'h5ve:reset-hotkeys') {
      if (this.ctx.isTop || ev.source !== this.ctx.win.top) return;
      if (id === 'h5ve:reset-hotkeys') { this.ctx.hotkeys?.resetTransientState(); return; }
      const syn = this.createHotkeyEvent(ev.data.event);
      if (!syn) return;
      if (syn.type === 'keydown' && !this.getForwardableBindings(this.ctx.currentSession).some(b => b.key === this.ctx.hotkeys.actions.keyId(syn))) return;
      const method = { keydown: 'onKeyDown', keypress: 'onKeyPress', keyup: 'onKeyUp' }[syn.type];
      this.ctx.hotkeys?.[method](syn);
      return;
    }

    if (id === 'h5ve:init-video-frame') {
      if (!this.findFrameBySource(ev.source)) return;
      this.videoFrameSources.add(ev.source);
      const st = ev.data.state;
      this.videoFrameStates.set(ev.source, {
        available: st?.available === true,
        playing: st?.playing === true,
        origin: ev.origin && ev.origin !== 'null' ? ev.origin : '*',
        bindings: Array.isArray(st?.bindings) ? st.bindings.slice(0, 64).filter(b => Number.isInteger(b?.key) && isForwarded(b?.action)) : []
      });
      return;
    }

    if (id === 'h5ve:download-screenshot') {
      if (!this.ctx.isTop) return;
      const dataUrl = ev.data?.dataUrl;
      const filename = String(ev.data?.filename || 'screenshot.png').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 80) || 'screenshot.png';
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return;
      try {
        triggerAnchorDownload(this.ctx.doc, this.ctx.win, dataUrl, filename);
        const origin = ev.origin && ev.origin !== 'null' ? ev.origin : '*';
        ev.source.postMessage({ id: 'h5ve:download-screenshot-ack', reqId: ev.data?.reqId || '' }, origin);
      } catch {}
      return;
    }

    if (!this.videoFrameSources.has(ev.source)) return;
    if (id === 'h5ve:toggle-iframe-web-fullscreen') {
      this.ensureFrameFullPage(ev.source)?.toggle();
    } else if (id === 'h5ve:is-iframe-web-fullscreen') {
      if ((this.ctx.doc.body || this.ctx.doc.documentElement).classList.contains('gm-fp-body')) {
        this.ensureFrameFullPage(ev.source)?.toggle();
      }
    } else if (id === 'h5ve:play-next') {
      if (this.ctx.config.selectors.next) doClick(this.ctx.doc, this.ctx.config.selectors.next);
      else if (this.ctx.config.isNumURL) goNextByNumberedUrl(this.ctx.loc);
    } else if (id === 'h5ve:toggle-fullscreen') {
      this.ctx.currentSession?.toggleFullscreen();
    }
  }

  start() {
    this.ctx.win.addEventListener('message', this.onMessage, false);
    this._offChange = this.ctx.bus.on('videochange', this._onState);
    this._offScan = this.ctx.bus.on('videoscan', this._onState);
    this.ctx.doc.addEventListener?.('focusin', this._onState, true);
    this.ctx.doc.addEventListener?.('focusout', this._onState, true);
    if (this.ctx.currentSession?.video) this.announceVideoFrame();
  }

  stop() {
    this.ctx.win.removeEventListener('message', this.onMessage, false);
    this._offChange?.();
    this._offScan?.();
    this.ctx.doc.removeEventListener?.('focusin', this._onState, true);
    this.ctx.doc.removeEventListener?.('focusout', this._onState, true);
    this._offChange = this._offScan = null;
    this.resetForwardedHotkeys();
    this.videoFrameStates.clear();
    this.videoFrameSources.clear();
  }
}
