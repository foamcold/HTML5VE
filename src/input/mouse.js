import { containsDeep, eventPath, getDeepActiveElement, isEditableTarget, isLinkActivationTarget, releasePlayerControlFocus, stopEvent } from '../core/dom.js';
import { mouseDblKeyId, mouseKeyId } from '../core/keys.js';
import { GESTURE_SURFACE_SELECTOR, canTakeOverLeftClick, isOverlayInteractiveNode } from '../core/player-detect.js';

const SUPPRESS_WINDOW = 150;
const SINGLE_CLICK_DELAY = 200;
const DOUBLE_CLICK_WINDOW = 200;
const CLICK_DRAG_TOLERANCE = 24;
const STRONG_CONTROL_SEL =
  'input, progress, textarea, select, button, label, summary, option, fieldset, a[href], area[href], [contenteditable]:not([contenteditable="false"]), [aria-haspopup], [aria-valuenow], [aria-valuemin], [aria-expanded], .upvote-button';
const CONTROL_BAR_SEL = [
  '.ytp-chrome-bottom',
  '.ytp-chrome-top',
  '.ytp-chrome-controls',
  '.ytp-progress-bar-container',
  '.efyt-control-bar',
  '#ytp-efyt-controls',
  '.ytp-efyt-button',
  '.bpx-player-control-wrap',
  '.bpx-player-control-entity',
  '.bpx-player-control-top',
  '.bpx-player-control-bottom',
  '.bpx-player-sending-area',
  '.bpx-player-sending-bar',
  '.vjs-control-bar',
  '.vp-video__control-bar',
  '.dplayer-controller',
  '.dplayer-controller-mask',
  '.art-bottom',
  '.xgplayer-controls',
  '.plyr__controls',
  '.jw-controlbar',
  '.fp-controls',
  '.fluid_controls_container',
  '.txp_bottom',
  '.plugin_ctrl_txp_bottom',
  '.txp_controls',
  '.txp_progress',
  '.txp_progress_bar_container',
  '.txp_popup',
  '.barrage-control-v2',
  '.txp_contextmenu',
  '.kui-dashboard-dashboard-panel',
  '.kui-dashboard-bar-container',
  '.kui-dashboard-timer-container',
  '.kui-dashboard-right-panel',
  '.kui-top-0',
  '.kui-recommend-card-0',
  '.kui-frame-trial-end-card-0',
  '.kui-vip-layer-0',
  '.kui-end-layer-0',
  '.kui-iku-end-layer-0',
  '.kui-message-information-item',
  '[class*="XPlayer_bottom"]',
  '[class*="XPlayer_left"]',
  '[class*="XPlayer_right"]',
  '[class*="defaultController_playCtrl"]',
  '[class*="progressEx_container"]',
  '[class*="progressBar_"]',
  '.iqp-autoplay-sound-prompt',
  '[data-xplayer-control-key]',
  '.bar-bottom',
  '.operate-bar',
  '.video-bar',
  'media-control-bar',
  '.vds-controls-group',
  '[data-e2e="anchoring-playback-chrome"]',
  '[data-e2e="anchoring-progress-bar"]',
  '[data-e2e="anchoring-engagement-vertical"]',
  '[data-e2e="anchoring-scroll-controls"]',
  '[data-e2e="anchoring-description-layer"]',
  '[data-e2e="cinema-playback-control-speed"]',
  '[data-e2e="cinema-playback-control-volume"]',
  '[data-e2e="cinema-playback-control-captions"]',
  '[data-e2e="browse-close"]',
  '[data-e2e="browse-sound"]',
  '[data-e2e="browse-ellipsis"]',
  '[data-e2e="arrow-left"]',
  '[data-e2e="arrow-right"]',
  '[data-e2e="search-comment-container"]',
  'xg-controls',
  '.xgplayer-playswitch',
  '[data-e2e="video-switch-prev-arrow"]',
  '[data-e2e="video-switch-next-arrow"]',
  '[data-e2e="danmaku-container"]',
  '[data-e2e="xgplayer-page-full-screen"]',
  '[data-e2e="video-player-auto-play"]',
  '[data-e2e="video-avatar"]',
  '[data-e2e="live-avatar"]',
  '[data-e2e="web_homepage_hot"]',
  '[data-e2e="feed-follow-icon"]',
  '[data-e2e="video-player-digg"]',
  '[data-e2e="feed-comment-icon"]',
  '[data-e2e="video-player-collect"]',
  '[data-e2e="video-player-share"]',
  '[data-e2e="video-play-more"]',
  '[data-e2e="feed-video-nickname"]',
  '[data-e2e="video-desc"]',
  '[data-e2e="video-side-bar"]',
  '[data-e2e="comment-list"]',
  '#videoSideBar',
  '#videoSideCard',
  '.douyin_login_new_class'
].join(', ');
const SEMANTIC_CONTROL_SEL = `${STRONG_CONTROL_SEL}, [role], [tabindex]`;
const JS_HANDLER_RE = /^on(?:mouse|pointer|touch|click)/i;
const DATASET_CTRL_RE = /^(?:btn|button|slider|progress|volume|danmaku|toolbar|tooltip|menu|skipAd|adSkip)|(?:Btn|Button|Slider|ControlBtn)$/i;
const REACTIVE_STYLE_RE = /visibility|display|opacity|transform|translate|scale|width|height|bottom|top|left|right|-?margin/i;

export const markMouseEvent = event => {
  if (!event || event.h5veMouse === true) return event;
  try { Object.defineProperty(event, 'h5veMouse', { value: true, configurable: true, enumerable: false }); } catch {}
  return event;
};

const matches = (node, sel) => {
  try { return !!node?.matches?.(sel); } catch { return false; }
};

const isMedia = node => {
  const tag = String(node?.tagName || node?.nodeName || '').toLowerCase();
  return tag === 'video' || tag === 'audio' || tag === 'fake-iframe-video' || tag === 'fake-frame-video';
};

const rectOf = (node, requireSize = false) => {
  if (!node) return null;
  try {
    const r = node.getBoundingClientRect?.();
    if (r && Number.isFinite(r.width) && Number.isFinite(r.height)) {
      if (!requireSize || (r.width > 0 && r.height > 0)) {
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      }
    }
  } catch {}
  const w = Number(node.offsetWidth);
  const h = Number(node.offsetHeight);
  return Number.isFinite(w) && Number.isFinite(h) && (w > 0 || h > 0)
    ? { left: 0, top: 0, right: w, bottom: h, width: w, height: h }
    : null;
};

const readNodeMarks = node => {
  let style = '';
  let cls = '';
  let state = '';
  try { style = node.getAttribute?.('style') || ''; } catch {}
  try { cls = node.getAttribute?.('class') || ''; } catch {}
  try {
    const ds = node.dataset;
    if (ds && typeof ds === 'object') state = Object.keys(ds).map(k => `${k}=${String(ds[k]).slice(0, 32)}`).join(' ');
  } catch {}
  return { style, cls, state };
};

export class MouseHotkeyManager {
  constructor(hotkeys) {
    this.hotkeys = hotkeys;
    this.ctx = hotkeys.ctx;
    this.gesture = null;
    this.suppress = null;
    this.pendingClick = null;
    this.pending = null;
    this.mediaRect = null;
    this._controlBlurSession = null;
    this._blurTimers = [];
    this._pointerButtons = 0;
    this._lastTabAt = 0;
    this._dispatching = false;
    this._bound = [];
    this._docBound = [];
    this.onDown = this.onDown.bind(this);
    this.onUp = this.onUp.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onCancel = this.onCancel.bind(this);
    this.onFollowup = this.onFollowup.bind(this);
    this.onFocusIn = this.onFocusIn.bind(this);
    this.onKeyTrack = this.onKeyTrack.bind(this);
    this.onBlur = this.onBlur.bind(this);
  }

  start() {
    if (this._bound.length) return;
    const t = this.ctx.win;
    const bind = (type, fn, cap = true) => {
      try { t.addEventListener(type, fn, cap); this._bound.push([type, fn, cap]); } catch {}
    };
    const bindPassive = (type, fn) => {
      const opts = { capture: true, passive: true };
      try { t.addEventListener(type, fn, opts); this._bound.push([type, fn, opts]); } catch {}
    };
    bind('pointerdown', this.onDown);
    bind('mousedown', this.onDown);
    bindPassive('pointermove', this.onMove);
    bind('pointerup', this.onUp);
    bind('mouseup', this.onUp);
    bindPassive('pointercancel', this.onCancel);
    bindPassive('dragstart', this.onCancel);
    bindPassive('keydown', this.onKeyTrack);
    for (const type of ['click', 'auxclick', 'contextmenu', 'dblclick']) bind(type, this.onFollowup);
    // Non-capture blur so inner element focus changes never cancel gestures/suppression.
    bind('blur', this.onBlur, false);
    const d = this.ctx.doc;
    if (d?.addEventListener) {
      try { d.addEventListener('focusin', this.onFocusIn, true); this._docBound.push(['focusin', this.onFocusIn, true]); } catch {}
    }
  }

  stop() {
    for (const [type, fn, cap] of this._bound.splice(0)) {
      try { this.ctx.win.removeEventListener(type, fn, cap); } catch {}
    }
    for (const [type, fn, cap] of this._docBound.splice(0)) {
      try { this.ctx.doc?.removeEventListener?.(type, fn, cap); } catch {}
    }
    this.reset();
  }

  cancelPendingClick() {
    if (!this.pendingClick) return;
    clearTimeout(this.pendingClick.timer);
    this.pendingClick.cleanup?.();
    this.pendingClick = null;
  }

  clearBlurTimers() {
    for (const t of this._blurTimers.splice(0)) clearTimeout(t);
  }

  scheduleControlBlur(session, delays = [0, 60], retriesLeft = 16) {
    if (!session || this.ctx.hotkeyCaptureActive) return;
    this.clearBlurTimers();
    const run = left => {
      if (this.ctx.hotkeyCaptureActive) return;
      if ((this._pointerButtons & 1) || session.video?.seeking) {
        if (left > 0) {
          const retry = setTimeout(() => run(left - 1), 150);
          retry?.unref?.();
          this._blurTimers.push(retry);
        }
        return;
      }
      releasePlayerControlFocus(this.ctx.doc, session);
    };
    for (const delay of delays) {
      const t = setTimeout(() => run(retriesLeft), delay);
      t?.unref?.();
      this._blurTimers.push(t);
    }
  }

  onKeyTrack(ev) {
    if (ev?.key === 'Tab' || ev?.keyCode === 9) {
      this._lastTabAt = Date.now();
      this.clearBlurTimers();
    }
  }

  onMove(ev) {
    if (typeof ev?.buttons === 'number') {
      const prev = this._pointerButtons;
      this._pointerButtons = ev.buttons;
      // When dragging ends inside native UA shadow controls (where pointerup doesn't bubble),
      // the first pointermove with buttons === 0 cleanly releases sticky focus.
      if ((prev & 1) && !(ev.buttons & 1)) {
        const s = this._controlBlurSession || this.getSession(false);
        if (s) this.scheduleControlBlur(s, [0]);
      }
    }
  }

  onFocusIn(ev) {
    try {
      if (this.ctx.hotkeyCaptureActive || this._dispatching) return;
      // Respect keyboard Tab navigation for accessibility.
      if (Date.now() - this._lastTabAt < 400) return;
      const target = ev?.target;
      if (!target || target.nodeType !== 1 || isEditableTarget(target)) return;
      const session = this.getSession(false);
      if (!session?.video) return;
      const isNativeVideo = target === session.video;
      const inShell = isNativeVideo || (session.shell && session.shell !== this.ctx.doc?.body &&
        session.shell !== this.ctx.doc?.documentElement && (target === session.shell || containsDeep(session.shell, target)));
      if (!inShell) return;
      this._controlBlurSession = session;
      // For native <video controls>, UA Shadow DOM clicks never bubble pointerup/click to window,
      // and leaving focus on <video> lets Chromium C++ swallow Arrow/Space keys before window capture!
      // Blur shortly after focusin (and re-check after 180ms in case of brief seek) without breaking drags.
      this.scheduleControlBlur(session, isNativeVideo ? [60, 180] : [0, 80]);
    } catch {}
  }

  reset() {
    this.cancelPendingClick();
    this.clearBlurTimers();
    this._controlBlurSession = null;
    this._pointerButtons = 0;
    this.gesture = null;
    this.suppress = null;
    this.pending = null;
    this._dispatching = false;
  }

  onBlur(ev) {
    if (ev?.target && ev.target !== this.ctx.win) return;
    this.reset();
  }

  getSession(resolve = false) {
    return this.hotkeys?.getUsableSession?.(resolve) || this.hotkeys?.getSession?.() || this.ctx?.currentSession || null;
  }

  getPath(ev) {
    return eventPath(ev).filter(n => n && n.nodeType === 1);
  }

  isWithinClickDistance(x1, y1, x2, y2) {
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return true;
    return Math.hypot(x2 - x1, y2 - y1) <= CLICK_DRAG_TOLERANCE;
  }

  isForeignOverlay(ev, session) {
    if (!ev || !session?.video) return false;
    const rawPath = eventPath(ev);
    const video = session.video;
    if (rawPath.includes(video)) return false;

    // 1. Clicks inside third-party extension Shadow DOM widgets (e.g. Video Speed Controller, download/pip overlays)
    for (const node of rawPath) {
      if (node?.nodeType === 11 && node.host && !containsDeep(node, video)) return true;
      if (node?.nodeType === 1 && node !== video && node !== session.shell && node.shadowRoot && !containsDeep(node.shadowRoot, video)) {
        return true;
      }
    }

    // 2. Detached floating overlays mounted outside a dedicated player shell (e.g. extension panels / popups on body)
    const shell = session.shell;
    const body = this.ctx.doc?.body;
    const docEl = this.ctx.doc?.documentElement;
    if (shell && shell !== body && shell !== docEl) {
      const inShell = rawPath.some(n => n === shell || (n?.nodeType === 1 && containsDeep(shell, n)));
      if (!inShell && session.isEventInPlayer?.(ev) !== true) return true;
    }
    return false;
  }

  isInsidePlayer(ev, resolve = false) {
    const session = this.getSession(resolve);
    if (!session?.video) return false;
    if (this.isForeignOverlay(ev, session)) return false;
    try { if (session.isEventInPlayer?.(ev) || session.isEventOnVideoSurface?.(ev)) return true; } catch {}
    const path = eventPath(ev);
    if (path.includes(session.video)) return true;
    const shell = session.shell;
    if (!shell || shell === this.ctx.doc?.body || shell === this.ctx.doc?.documentElement) return false;
    return path.some(n => n?.nodeType === 1 && (n === shell || containsDeep(shell, n)));
  }

  isLinkTarget(ev) {
    if (!ev) return false;
    if (isLinkActivationTarget(ev)) return true;
    return this.getPath(ev).some(n =>
      matches(n, 'a[href], area[href], [role="link"]') ||
      (String(n.tagName || '').toLowerCase() === 'a' && !!(n.hasAttribute?.('href') || n.hasAttribute?.('xlink:href')))
    );
  }

  shouldOverrideLink(ev) {
    if (Number(ev?.button) !== 1) return false;
    try { return !!this.getSession()?.shouldOverrideMiddleLinkActivation?.(ev); } catch { return false; }
  }

  hasSemanticMarker(node, checkComputedCursor = false) {
    if (matches(node, SEMANTIC_CONTROL_SEL)) return true;
    try {
      for (const k of Object.keys(node)) if (JS_HANDLER_RE.test(k) && typeof node[k] === 'function') return true;
    } catch {}
    if (String(node.style?.cursor || '').toLowerCase() === 'pointer') return true;
    if (checkComputedCursor) {
      try {
        if (String(this.ctx.win?.getComputedStyle?.(node)?.cursor || '').toLowerCase() === 'pointer') return true;
      } catch {}
    }
    const ds = node.dataset;
    if (ds && typeof ds === 'object') {
      for (const k of Object.keys(ds)) if (DATASET_CTRL_RE.test(k)) return true;
    }
    return false;
  }

  isPictureLayer(node, surface) {
    if (!surface || !node) return false;
    const r = rectOf(node);
    if (!r) return false;
    const tol = Math.max(4, Math.min(surface.width, surface.height) * 0.03);
    if (Math.abs(r.left - surface.left) <= tol && Math.abs(r.top - surface.top) <= tol &&
        Math.abs(r.width - surface.width) <= tol && Math.abs(r.height - surface.height) <= tol) return true;
    const encloses = r.left <= surface.left + tol && r.right >= surface.right - tol &&
      r.top <= surface.top + tol && r.bottom >= surface.bottom - tol;
    const area = surface.width * surface.height;
    if (encloses && area > 0 && r.width * r.height <= area * 2.5) return true;
    // Also treat large inner video click areas (>= 75% width & height, e.g. excluding bottom bar) as picture surface.
    const within = r.left >= surface.left - tol && r.right <= surface.right + tol &&
      r.top >= surface.top - tol && r.bottom <= surface.bottom + tol;
    return within && r.width >= surface.width * 0.75 && r.height >= surface.height * 0.75;
  }

  isControlBarLayer(node, surface) {
    if (!surface || !node || this.isPictureLayer(node, surface)) return false;
    const r = rectOf(node);
    if (!r || r.width < surface.width * 0.5) return false;
    if (r.top >= surface.bottom - 1 || r.bottom <= surface.top + 1) return false;
    return r.top >= surface.top + surface.height * 0.55 || r.bottom <= surface.top + surface.height * 0.45;
  }

  isBorderLayer(node, surface) {
    if (!surface) return false;
    const r = rectOf(node);
    if (!r || this.isPictureLayer(node, surface)) return false;
    if (r.width >= surface.width * 0.7 && r.height >= surface.height * 0.7) return false;
    const tolX = Math.max(2, surface.width * 0.02);
    const tolY = Math.max(2, surface.height * 0.02);
    const freeL = r.left - surface.left >= tolX;
    const freeR = surface.right - r.right >= tolX;
    const freeT = r.top - surface.top >= tolY;
    const freeB = surface.bottom - r.bottom >= tolY;
    return freeL || freeR || freeT || freeB ||
      ((!freeB || !freeT) && r.width >= surface.width * 0.5) ||
      ((!freeL || !freeR) && r.height >= surface.height * 0.5);
  }

  isMeasurable(node) {
    const r = rectOf(node);
    return !!r && r.width >= 8 && r.height >= 8;
  }

  getPlayerRect(path) {
    const v = this.getSession()?.video;
    const box = v && rectOf(v, true);
    if (box && box.width > 8 && box.height > 8) return box;
    const media = path.find(n => isMedia(n) && this.isMeasurable(n));
    return (media && rectOf(media, true)) || this.mediaRect || null;
  }

  isOnNativeControls(ev, media) {
    if (!media?.controls && !matches(media, 'audio[controls], video[controls]')) return false;
    if (String(media.tagName || '').toUpperCase() === 'AUDIO') return true;
    const r = rectOf(media, true);
    const y = Number(ev?.clientY);
    if (!r || !Number.isFinite(y)) return true;
    return y >= r.bottom - Math.min(64, r.height * 0.25);
  }

  isInVisibleControlBarZone(ev, session, rect) {
    if (!ev || !session?.video || !rect) return false;
    const x = Number(ev.clientX);
    const y = Number(ev.clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    // Clicks in chrome strips sitting below the <video> surface (e.g. toolbars/danmaku bars inside shell)
    if (y > rect.bottom + 1) return true;
    // Fast path: upper 65% of video surface never overlaps a bottom control bar
    if (y < rect.top + rect.height * 0.65) return false;
    const band = session.tip?.getVisibleControlBarBand?.(session.video, session.shell);
    return !!(band && x >= band.left - 2 && x <= band.right + 2 && y >= band.top - 2 && y <= band.bottom + 4);
  }

  isControlTarget(ev, snapshot, { allowControlBar = false } = {}) {
    if (this.isLinkTarget(ev) && !this.shouldOverrideLink(ev)) return true;
    const path = this.getPath(ev);
    const session = this.getSession();
    const video = session?.video || null;
    const shell = session?.shell || null;
    const body = this.ctx.doc?.body;
    const docEl = this.ctx.doc?.documentElement;
    const rect = this.getPlayerRect(path);
    if (rect) this.mediaRect = rect;
    if (snapshot?.changed) return true;

    // Pass 1: inspect full target->shell path for strong controls, iframes, ad/skip overlays & action text.
    // This prevents leaf <img>/<svg> elements inside buttons or ad overlays from short-circuiting parent checks.
    for (const node of path) {
      if (isMedia(node)) {
        if (this.isOnNativeControls(ev, node)) return true;
        break;
      }
      if (node === shell || node === body || node === docEl) break;
      if (matches(node, STRONG_CONTROL_SEL)) return true;
      if (!allowControlBar && matches(node, CONTROL_BAR_SEL)) return true;
      if (isOverlayInteractiveNode(node, { win: this.ctx.win, video, shell })) return true;
    }

    // Pass 2: geometric & semantic layer checks.
    const inBarZone = () => !allowControlBar && this.isInVisibleControlBarZone(ev, session, rect);
    for (const node of path) {
      if (isMedia(node)) return this.isOnNativeControls(ev, node) || inBarZone();
      if (node === body || node === docEl) break;
      if (matches(node, GESTURE_SURFACE_SELECTOR)) return inBarZone();
      if (String(node.tagName || '').toUpperCase() === 'CANVAS' && this.isPictureLayer(node, rect) && !this.hasSemanticMarker(node, false)) {
        return inBarZone();
      }
      if (this.isPictureLayer(node, rect)) return inBarZone();
      if (this.hasSemanticMarker(node, true)) return true;
      if (!this.isMeasurable(node)) continue;
      if (allowControlBar && this.isControlBarLayer(node, rect)) continue;
      if (this.isBorderLayer(node, rect)) return true;
    }
    return inBarZone();
  }

  takeSnapshot(path) {
    const marks = [];
    for (const node of path) {
      if (isMedia(node) || node === this.ctx.doc?.body || node === this.ctx.doc?.documentElement) break;
      marks.push({ node, ...readNodeMarks(node) });
    }
    return { marks, changed: false };
  }

  resolveSnapshot(snap) {
    if (!snap || snap.changed) return snap;
    for (const m of snap.marks) {
      const cur = readNodeMarks(m.node);
      const styleChanged = cur.style !== m.style && REACTIVE_STYLE_RE.test(`${cur.style} ${m.style}`);
      if (styleChanged || cur.cls !== m.cls || cur.state !== m.state) {
        snap.changed = true;
        break;
      }
    }
    return snap;
  }

  hasLeftDblBinding() {
    const dbl = mouseDblKeyId(0);
    const left = mouseKeyId(0);
    return (dbl !== null && this.hotkeys.actions.has(dbl, 'tap')) ||
      (left !== null && this.hotkeys.actions.has(left, 'dbl'));
  }

  hasDblBinding(button, key) {
    return (key !== null && this.hotkeys.actions.has(key, 'dbl')) || (button === 0 && this.hasLeftDblBinding());
  }

  allowsOnControls(key, button = -1) {
    // Left button drives player controls and uses single-click play/pause takeover;
    // never let it bypass control bar strips even if an allowOnControls action (e.g. webFullscreen)
    // is bound to left-click or double-click left.
    if (button === 0) return false;
    const id = this.hotkeys.actions.getActionIdForKey(key, 'tap') ||
      this.hotkeys.actions.getActionIdForKey(key, 'hold') ||
      this.hotkeys.actions.getActionIdForKey(key, 'dbl');
    return !!(id && this.hotkeys.actions.definitions.get(id)?.allowOnControls);
  }

  shouldTakeOverLeftHold(button, res) {
    return button === 0 && !!res?.hold && !res?.tap && this.ctx.config.flags?.takeOverLeftHoldOnVideo !== false;
  }

  startGesture(ev, key) {
    const button = Number(ev.button);
    const hasTap = this.hotkeys.actions.has(key, 'tap');
    const hasHold = this.hotkeys.actions.has(key, 'hold');
    const hasDbl = this.hasDblBinding(button, key);
    const session = this.getSession(true);
    if (button === 0 && !hasTap) {
      const adapterAllow = this.ctx.activeAdapter?.shouldTakeOverLeftClick?.(ev, session, this.ctx);
      if (adapterAllow === false) return null;
      const allowLeftTakeOver = this.ctx.config.flags?.takeOverLeftHoldOnVideo !== false;
      if (((hasHold && allowLeftTakeOver) || hasDbl) && !canTakeOverLeftClick(ev, session, this.ctx.win, this.ctx.doc)) {
        return null;
      }
    }

    const x = Number(ev.clientX);
    const y = Number(ev.clientY);
    const prev = this.pendingClick?.button === button ? this.pendingClick : null;
    const isDoubleClick = !!(hasDbl && prev && Date.now() - prev.time <= DOUBLE_CLICK_WINDOW &&
      this.isWithinClickDistance(prev.x, prev.y, x, y));
    this.cancelPendingClick();

    const media = this.getPath(ev).find(isMedia);
    const box = media && rectOf(media, true);
    if (box) this.mediaRect = box;

    // 1. Second click of a bound double-click (left or any mouse button): skip hold/tap pressInput so we never flicker or arm holdSpeed.
    if (isDoubleClick) {
      if (!session) return null;
      this.gesture = {
        button, key, token: `mouse:${button}`, tap: false, silent: false, takeOver: true,
        isDoubleClick: true, syntheticOnly: true, deferredTapKey: null, skipDefaultClick: false, session,
        fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y
      };
      this.suppress = null;
      stopEvent(ev);
      return { handled: true, tap: false, hold: false, dbl: true, session };
    }

    // 2. Double-click bound without hold (any mouse button):
    // defer single-click so a double-click executes cleanly with zero flicker.
    if (hasDbl && !hasHold) {
      if (!session) return null;
      this.gesture = {
        button, key, token: `mouse:${button}`, tap: false, silent: false, takeOver: true,
        isDoubleClick: false, syntheticOnly: true, deferredTapKey: hasTap ? key : null,
        skipDefaultClick: button !== 0 && !hasTap, session,
        fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y
      };
      this.suppress = null;
      stopEvent(ev);
      return { handled: true, tap: false, hold: false, dbl: true, session };
    }

    const res = this.hotkeys.pressInput(key, 'mouse', false, markMouseEvent(ev), session, { deferTapForDbl: hasDbl });
    if (res?.silent) {
      this.gesture = { button, key, token: res.token, tap: false, silent: true, takeOver: false, isDoubleClick: false, syntheticOnly: false, deferredTapKey: null, skipDefaultClick: false, fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y };
      this.suppress = null;
      stopEvent(ev);
      return res;
    }
    if (!res?.handled) return null;
    const takeOver = this.shouldTakeOverLeftHold(button, res) || (hasDbl && (button !== 0 || !hasTap));
    this.gesture = {
      button, key, token: res.token, tap: !!res.tap, silent: false, takeOver,
      isDoubleClick: false, syntheticOnly: false,
      deferredTapKey: hasDbl && hasTap ? key : null,
      skipDefaultClick: hasDbl && button !== 0 && !hasTap,
      session: res.session || null, fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y
    };
    this.suppress = null;
    if (button !== 0 || res.tap || takeOver) stopEvent(ev);
    return res;
  }

  blurNonPlayerFocus(session) {
    try {
      const active = getDeepActiveElement(this.ctx.doc);
      if (active && active !== this.ctx.doc.body && active !== this.ctx.doc.documentElement &&
          active !== session.video && active !== session.shell) active.blur?.();
    } catch {}
  }

  handleTakeOverClick(gesture, ev) {
    const session = gesture.session || this.getSession();
    if (!session) return;
    const x = Number(ev?.clientX);
    const y = Number(ev?.clientY);
    if (!this.isWithinClickDistance(gesture.x, gesture.y, x, y)) {
      this.cancelPendingClick();
      return;
    }
    this.blurNonPlayerFocus(session);

    if (gesture.isDoubleClick) {
      this.cancelPendingClick();
      const leftDblKey = gesture.button === 0 ? mouseDblKeyId(0) : null;
      if (leftDblKey !== null && this.hotkeys.actions.has(leftDblKey, 'tap')) {
        this._dispatching = true;
        try {
          this.hotkeys.actions.handle({ h5veKeyId: leftDblKey, pressType: 'tap' }, session);
        } finally {
          this._dispatching = false;
        }
      } else if (gesture.key !== null && this.hotkeys.actions.has(gesture.key, 'dbl')) {
        this._dispatching = true;
        try {
          this.hotkeys.actions.handle({ h5veKeyId: gesture.key, pressType: 'dbl' }, session);
        } finally {
          this._dispatching = false;
        }
      }
      return;
    }

    this.cancelPendingClick();
    const video = session.video;
    const wasPaused = !!video?.paused;
    let externallyToggled = false;
    const onExternalState = () => {
      externallyToggled = true;
      if (this.pendingClick?.timer === timer) this.cancelPendingClick();
    };
    const cleanup = () => {
      video?.removeEventListener?.('play', onExternalState);
      video?.removeEventListener?.('pause', onExternalState);
    };
    if (!gesture.deferredTapKey && !gesture.skipDefaultClick && gesture.button === 0) {
      video?.addEventListener?.('play', onExternalState, { once: true });
      video?.addEventListener?.('pause', onExternalState, { once: true });
    }

    const timer = setTimeout(() => {
      if (this.pendingClick?.timer !== timer) return;
      this.pendingClick = null;
      cleanup();
      if (gesture.skipDefaultClick) return;
      if (gesture.deferredTapKey) {
        this._dispatching = true;
        try {
          this.hotkeys.actions.handle({ h5veKeyId: gesture.deferredTapKey, pressType: 'tap' }, session);
        } finally {
          this._dispatching = false;
        }
        return;
      }
      if (gesture.button !== 0) return;
      // If another extension/script or the site already toggled play/pause during the delay,
      // do NOT toggle again (which would cause stuck-playing / stuck-paused oscillation!).
      if (externallyToggled || (video && !!video.paused !== wasPaused)) return;
      this._dispatching = true;
      try {
        session.playPause?.();
      } finally {
        this._dispatching = false;
      }
    }, SINGLE_CLICK_DELAY);
    timer?.unref?.();
    this.pendingClick = { button: gesture.button, time: Date.now(), x, y, session, timer, cleanup };
  }

  abortGesture() {
    const g = this.gesture;
    this.gesture = null;
    this.pending = null;
    this.suppress = null;
    if (!g) return;
    this.hotkeys.cancelPendingTap(g.token);
    this.hotkeys.finishHoldInput(g.token);
    this.hotkeys._consumedKeys.delete(g.token);
  }

  onCancel() {
    this.cancelPendingClick();
    if (this.gesture) this.abortGesture();
  }

  onDown(ev) {
    try {
      if (this.ctx.hotkeyCaptureActive || this._dispatching || ev?.isTrusted === false) return;
      const button = Number(ev?.button);
      if (!ev || !Number.isInteger(button)) return;

      if (typeof ev.buttons === 'number') this._pointerButtons = ev.buttons;
      else if (button === 0) this._pointerButtons |= 1;

      // Track clicks/drags starting on non-editable player controls (sliders, volume bars, buttons)
      // so we can cleanly release sticky focus after release/click without breaking dragging or menus.
      if (button === 0) {
        if (isEditableTarget(ev.target) || eventPath(ev).some(isEditableTarget)) {
          this._controlBlurSession = null;
          this.clearBlurTimers();
        } else {
          const s = this.getSession(false);
          this._controlBlurSession = s?.video && this.isInsidePlayer(ev, false) ? s : null;
        }
      }

      if (ev.defaultPrevented) return;

      if (ev.type === 'mousedown' && this.gesture?.button === button && this.gesture.fromPointer && !this.gesture.sawMouse) {
        const pending = this.pending;
        this.pending = null;
        if (pending && this.resolveSnapshot(pending).changed) {
          this.abortGesture();
          return;
        }
        this.gesture.sawMouse = true;
        if (button !== 0 || this.gesture.tap || this.gesture.silent || this.gesture.takeOver) stopEvent(ev);
        return;
      }

      if (this.gesture) this.abortGesture();
      this.suppress = null;

      const key = mouseKeyId(button);
      const hasKeyBinding = key !== null && this.hotkeys.actions.has(key);
      const hasDblBinding = button === 0 && this.hasLeftDblBinding();
      if (key === null || (!hasKeyBinding && !hasDblBinding)) return;
      if (this.isLinkTarget(ev) && !this.shouldOverrideLink(ev)) return;
      if (!this.isInsidePlayer(ev, true)) return;

      const allowControlBar = this.allowsOnControls(key, button);
      if (ev.type === 'pointerdown') {
        const snap = this.takeSnapshot(this.getPath(ev));
        if (this.isControlTarget(ev, snap, { allowControlBar })) return;
        const res = this.startGesture(ev, key);
        this.pending = res?.handled && !this.gesture?.takeOver ? snap : null;
        return;
      }

      this.pending = null;
      if (!this.isControlTarget(ev, null, { allowControlBar })) this.startGesture(ev, key);
    } catch (err) {
      this.ctx.debug('mouse hotkey down failed:', err);
    }
  }

  onUp(ev) {
    try {
      if (this._dispatching || ev?.isTrusted === false) return;
      const button = Number(ev?.button);
      if (typeof ev?.buttons === 'number') this._pointerButtons = ev.buttons;
      else if (button === 0) this._pointerButtons &= ~1;
      if (button === 0 && this._controlBlurSession) {
        this.scheduleControlBlur(this._controlBlurSession);
      }
      const g = this.gesture;
      if (!g || !ev || g.button !== button) {
        if (ev?.type === 'mouseup' && this.suppress?.consumeUp && this.suppress.button === button && Date.now() <= this.suppress.until) {
          this.suppress.consumeUp = false;
          stopEvent(ev);
        }
        return;
      }
      this.gesture = null;
      this.pending = null;
      let res;
      if (g.syntheticOnly) {
        res = { handled: true, armed: false, tap: false, hold: false };
      } else {
        this._dispatching = true;
        try { res = this.hotkeys.releaseInput(g.key, 'mouse', markMouseEvent(ev)); } finally { this._dispatching = false; }
      }

      const shouldSuppress = !!(g.takeOver || res?.tap || res?.armed);
      this.suppress = shouldSuppress ? {
        button: g.button,
        until: Date.now() + SUPPRESS_WINDOW,
        consumeUp: ev.type === 'pointerup',
        consumeClick: true,
        consumeDbl: !!g.takeOver
      } : null;
      if (button !== 0 || shouldSuppress) stopEvent(ev);
      if (g.takeOver) {
        if (res?.armed) this.cancelPendingClick();
        else this.handleTakeOverClick(g, ev);
      }
    } catch (err) {
      this.ctx.debug('mouse hotkey up failed:', err);
    }
  }

  onFollowup(ev) {
    try {
      if (this._dispatching || ev?.isTrusted === false) return;
      if (ev?.type === 'click' && this._controlBlurSession) {
        const blurSession = this._controlBlurSession;
        this._controlBlurSession = null;
        this.scheduleControlBlur(blurSession);
      }
      if (ev?.type === 'contextmenu' && this.gesture?.button === 0) {
        this.abortGesture();
        return;
      }
      if (ev?.type === 'contextmenu' && this.gesture?.button === 2 &&
          (this.gesture.tap || this.gesture.takeOver || this.hotkeys.isHoldArmed?.(this.gesture.token))) {
        stopEvent(ev);
        return;
      }
      const s = this.suppress;
      if (!s) return;
      const now = Date.now();
      if (now > s.until) { this.suppress = null; return; }
      if (ev?.button !== undefined && Number(ev.button) !== s.button) return;
      if (ev?.type === 'dblclick') {
        if (!s.consumeDbl && !s.consumeClick) return;
        this.suppress = null;
        stopEvent(ev);
        return;
      }
      if (!s.consumeClick) return;
      stopEvent(ev);
      if (s.consumeDbl && ev?.type === 'click') {
        s.consumeClick = false;
        s.consumeUp = false;
        s.until = Math.min(s.until, now + 80);
      } else {
        this.suppress = null;
      }
    } catch {}
  }
}
