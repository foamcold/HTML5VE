import { closest, containsDeep, eventPath, getMainDomain, stopEvent } from './dom.js';
import { BUILTIN_SHELL_SELECTOR, isVideoRendered } from './player-detect.js';

const POPUP_GUARD_WINDOW = 1200;
const PLAYER_HINT_RE = /(?:^|[\s_-])(player|vidstack|video[-_]?(?:shell|box|wrap|wrapper|container|stage|area)|vjs|jwplayer|plyr|fluid|dplayer|xgplayer|artplayer)(?:$|[\s_-])/i;
const SAFE_ACTION_TEXT_RE = /download|login|sign\s*in|sign\s*up|register|share|save|bookmark|comment|subscribe|下载|登录|注册|分享|收藏|评论/i;

const parseUrl = (raw, base) => {
  try { return new URL(String(raw || ''), base); } catch { return null; }
};

const isCrossDomainPopup = (rawUrl, ctx) => {
  const s = String(rawUrl || '').trim();
  if (!s || /^about:blank$/i.test(s)) return true;
  if (/^javascript:/i.test(s)) return false;
  const u = parseUrl(s, ctx.loc?.href);
  if (!u || !/^https?:$/i.test(u.protocol)) return false;
  const targetDomain = getMainDomain(u.hostname);
  return !!targetDomain && !!ctx.domain && targetDomain !== ctx.domain;
};

const isTransparentHijackLink = (anchor, ctx) => {
  if (!anchor || String(anchor.tagName || '').toUpperCase() !== 'A') return false;
  const href = anchor.getAttribute?.('href') || anchor.href || '';
  if (!href || !isCrossDomainPopup(href, ctx)) return false;
  const target = String(anchor.getAttribute?.('target') || anchor.target || '').toLowerCase();
  if (target && target !== '_blank' && target !== '_top') return false;
  // Never block legitimate visible text links.
  const text = String(anchor.textContent || '').trim();
  if (text.length > 0) return false;
  const ar = anchor.getBoundingClientRect?.();
  if (!ar || ar.width < 120 || ar.height < 80) return false;
  // Check whether this blank cross-domain <a> overlays a video area (>= 50% overlap).
  const videos = Array.from(ctx.doc?.getElementsByTagName?.('video') || []);
  for (const v of videos) {
    const vr = v.getBoundingClientRect?.();
    if (!vr || vr.width < 80 || vr.height < 60) continue;
    const ow = Math.max(0, Math.min(ar.right, vr.right) - Math.max(ar.left, vr.left));
    const oh = Math.max(0, Math.min(ar.bottom, vr.bottom) - Math.max(ar.top, vr.top));
    if (ow * oh >= vr.width * vr.height * 0.5) return true;
  }
  return false;
};

export class PlayerPopupGuard {
  constructor(ctx) {
    this.ctx = ctx;
    this._guardUntil = 0;
    this._origOpen = null;
    this._wrappedOpen = null;
    this._bound = [];
    this.onInteract = this.onInteract.bind(this);
    this.onClick = this.onClick.bind(this);
  }

  isEnabled() {
    return this.ctx?.config?.flags?.blockPlayerPopups !== false;
  }

  isInPlayerArea(ev) {
    const doc = this.ctx.doc;
    const body = doc?.body;
    const docEl = doc?.documentElement;
    const session = this.ctx.currentSession;
    const path = eventPath(ev).filter(n => n && n.nodeType === 1);

    // Explicit non-hijack navigation links or action buttons (Download/Login/Share) do not arm popup blocking.
    for (const n of path) {
      if (n === body || n === docEl) break;
      const tag = String(n.tagName || '').toUpperCase();
      if (tag === 'A' && !isTransparentHijackLink(n, this.ctx)) return false;
      if (tag === 'BUTTON' || tag === 'INPUT') {
        const txt = `${n.textContent || ''} ${n.getAttribute?.('aria-label') || ''}`.trim();
        if (txt && txt.length <= 40 && SAFE_ACTION_TEXT_RE.test(txt)) return false;
      }
    }

    if (session?.video) {
      try {
        if (session.isEventInPlayer?.(ev) || session.isEventOnVideoSurface?.(ev)) return true;
      } catch {}
    }

    // Also detect pre-boot player shells (e.g. #vidstack-shell wrapping a preload="none" <video>)
    for (const n of path) {
      if (n === body || n === docEl) break;
      const tag = String(n.tagName || '').toUpperCase();
      if (tag === 'VIDEO') return true;
      try { if (n.matches?.(BUILTIN_SHELL_SELECTOR)) return true; } catch {}
      const idCls = `${n.id || ''} ${typeof n.className === 'string' ? n.className : ''}`;
      if (PLAYER_HINT_RE.test(idCls) && n.querySelector?.('video')) return true;
    }

    // Fallback coordinate check against any rendered/pre-boot video rect
    const x = Number(ev?.clientX);
    const y = Number(ev?.clientY);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      for (const v of Array.from(doc?.getElementsByTagName?.('video') || [])) {
        const r = v.getBoundingClientRect?.();
        if (r && r.width >= 100 && r.height >= 60 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          if (isVideoRendered(this.ctx.win, doc, v) || containsDeep(v.parentElement, ev.target)) return true;
        }
      }
    }
    return false;
  }

  arm(ms = POPUP_GUARD_WINDOW) {
    this._guardUntil = Math.max(this._guardUntil, Date.now() + ms);
  }

  onInteract(ev) {
    if (!this.isEnabled() || !ev) return;
    if (ev.type === 'keydown') {
      const k = ev.key;
      if (k !== ' ' && k !== 'Enter') return;
    }
    if (this.isInPlayerArea(ev)) this.arm();
  }

  onClick(ev) {
    if (!this.isEnabled() || !ev) return;
    const anchor = closest(ev.target, 'a[href]');
    if (anchor && isTransparentHijackLink(anchor, this.ctx)) {
      stopEvent(ev);
      try {
        anchor.style.setProperty('pointer-events', 'none', 'important');
        anchor.style.setProperty('display', 'none', 'important');
      } catch {}
      this.arm();
      this.ctx.debug('blocked transparent player ad-hijack link:', anchor.href || anchor.getAttribute?.('href'));
      return;
    }
    if (this.isInPlayerArea(ev)) this.arm();
  }

  installOpenGuard() {
    const win = this.ctx.win;
    if (!win || typeof win.open !== 'function' || this._origOpen) return;
    const orig = win.open;
    const self = this;
    const guarded = function h5veOpenGuard(url, ...rest) {
      if (self.isEnabled() && Date.now() <= self._guardUntil && isCrossDomainPopup(url, self.ctx)) {
        self.ctx.debug('blocked player ad popup:', url);
        return null;
      }
      return orig.call(this, url, ...rest);
    };
    try {
      Object.defineProperty(win, 'open', { value: guarded, configurable: true, writable: true });
      this._origOpen = orig;
      this._wrappedOpen = guarded;
    } catch {
      try {
        win.open = guarded;
        this._origOpen = orig;
        this._wrappedOpen = guarded;
      } catch {}
    }
  }

  uninstallOpenGuard() {
    const win = this.ctx.win;
    if (!win || !this._origOpen) return;
    try {
      if (win.open === this._wrappedOpen) {
        Object.defineProperty(win, 'open', { value: this._origOpen, configurable: true, writable: true });
      }
    } catch {
      try { if (win.open === this._wrappedOpen) win.open = this._origOpen; } catch {}
    }
    this._origOpen = null;
    this._wrappedOpen = null;
  }

  start() {
    if (this._bound.length) return;
    this.installOpenGuard();
    const bind = (type, fn) => {
      try { this.ctx.win.addEventListener(type, fn, true); this._bound.push([type, fn]); } catch {}
    };
    bind('pointerdown', this.onInteract);
    bind('mousedown', this.onInteract);
    bind('keydown', this.onInteract);
    bind('click', this.onClick);
  }

  stop() {
    for (const [type, fn] of this._bound.splice(0)) {
      try { this.ctx.win.removeEventListener(type, fn, true); } catch {}
    }
    this.uninstallOpenGuard();
    this._guardUntil = 0;
  }
}
