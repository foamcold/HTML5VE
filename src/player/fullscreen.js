import { MIN_VISIBLE_AREA, climbUp, containsDeep, getStyle, nodeMetaText } from '../core/dom.js';
import { findSmartPlayerContainer } from '../core/player-detect.js';

const FULLPAGE_CSS = `
.gm-fp-root, .gm-fp-body { overflow: hidden !important; }
.gm-fp-body .gm-fp-zTop, .h5ve-fixed-ancestor {
  position: relative !important; z-index: 2147483646 !important;
  transform: none !important; contain: none !important; perspective: none !important;
  filter: none !important; backdrop-filter: none !important;
}
.h5ve-fixed-ancestor, .h5ve-fixed-root {
  overflow: visible !important; clip-path: none !important; mask: none !important; isolation: auto !important;
  transform: none !important; contain: none !important; perspective: none !important;
  filter: none !important; backdrop-filter: none !important;
}
.h5ve-fixed-ancestor { opacity: 1 !important; }
.gm-fp-wrapper {
  display: block !important; position: fixed !important;
  top: var(--h5-fp-top, 0px) !important; left: var(--h5-fp-left, 0px) !important;
  right: auto !important; bottom: auto !important;
  width: var(--h5-fp-vw, 100vw) !important; height: var(--h5-fp-vh, 100vh) !important;
  min-width: var(--h5-fp-vw, 100vw) !important; min-height: var(--h5-fp-vh, 100vh) !important;
  max-width: var(--h5-fp-vw, 100vw) !important; max-height: var(--h5-fp-vh, 100vh) !important;
  padding: 0 !important; margin: 0 !important; background: #000 !important;
  z-index: 2147483646 !important; overflow: hidden !important;
  transform: none !important; contain: none !important; aspect-ratio: auto !important;
  box-sizing: border-box !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important;
}
.gm-fp-wrapper .gm-fp-innerBox, .gm-fp-wrapper .gm-fp-fillBox {
  width: 100% !important; height: 100% !important;
  min-width: 0 !important; min-height: 0 !important;
  max-width: 100% !important; max-height: 100% !important;
  margin: 0 !important; padding: 0 !important;
  aspect-ratio: auto !important; box-sizing: border-box !important; flex: 1 1 auto !important;
}
.gm-fp-wrapper .gm-fp-absCover { position: absolute !important; inset: 0 !important; }
.gm-fp-wrapper .gm-fp-absCover:not([data-h5-angle]) { transform: none !important; }
.gm-fp-wrapper :is(video.gm-fp-innerBox, video.gm-fp-fillBox, canvas.gm-fp-fillBox, iframe.gm-fp-fillBox, embed.gm-fp-fillBox, object.gm-fp-fillBox) {
  object-fit: contain !important; background: #000 !important;
}
`;

const FILL_TAGS = /^(VIDEO|CANVAS|IFRAME|EMBED|OBJECT)$/;
const FILL_NAMES = /video|player|movie|media|screen|stage|poster|canvas|wrapper|container|viewport|render|play|area|box/i;
const styledDocs = new WeakSet();

export class FullScreen {
  constructor(ctx, target, getVideo = null) {
    this.ctx = ctx;
    this.target = target;
    this.getVideo = getVideo;
  }

  isFull() {
    const d = this.ctx.doc;
    return !!(d.fullscreen || d.webkitIsFullScreen || d.mozFullScreen || d.fullscreenElement || d.webkitFullscreenElement || d.mozFullScreenElement);
  }

  _requestOn(el) {
    const fn = el && (el.requestFullscreen || el.webkitRequestFullScreen || el.mozRequestFullScreen || el.msRequestFullScreen);
    return fn ? fn.call(el) : undefined;
  }

  enter() {
    const video = this.getVideo?.();
    const fallback = () => {
      if (!video || video === this.target) return;
      try {
        const res = this._requestOn(video);
        if (res?.catch) res.catch(() => { try { video.webkitEnterFullscreen?.(); } catch {} });
        else if (res === undefined) video.webkitEnterFullscreen?.();
      } catch {
        try { video.webkitEnterFullscreen?.(); } catch {}
      }
    };
    try {
      const res = this._requestOn(this.target);
      if (res?.catch) return res.catch(() => fallback());
      if (res === undefined) fallback();
      return res;
    } catch {
      fallback();
    }
  }

  exit() {
    const d = this.ctx.doc;
    const fn = d.exitFullscreen || d.webkitExitFullscreen || d.mozCancelFullScreen || d.msExitFullscreen;
    return fn ? fn.call(d) : undefined;
  }

  toggle() {
    return this.isFull() ? this.exit() : this.enter();
  }
}

export class FullPage {
  constructor(ctx, container, getVideo, options = {}) {
    this.ctx = ctx;
    this.container = container;
    this.getVideo = getVideo;
    this.fixedMode = !!options.fixedMode;
    this.extraRoots = options.extraRoots || [];
    this._isFull = false;
    this._marked = [];
    this._hasEvents = false;
    this._scroll = null;
    this._onResize = () => {
      this.syncViewport();
      if (!this.fixedMode) this.notifyResize(60);
    };
    this.injectStyle();
  }

  injectStyle() {
    const doc = this.ctx.doc;
    if (doc && styledDocs.has(doc)) return;
    this.ctx.addStyle(FULLPAGE_CSS);
    if (doc) styledDocs.add(doc);
  }

  static contains(container, child) {
    return containsDeep(container, child);
  }

  static getPlayerContainer(ctx, video) {
    return findSmartPlayerContainer(ctx, video);
  }

  static isFull(ctx, el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return Math.abs(ctx.win.innerWidth - r.width) < 5 && Math.abs(ctx.win.innerHeight - r.height) < 5;
  }

  mark(el, cls) {
    if (!el?.classList) return;
    el.classList.add(cls);
    this._marked.push([el, cls]);
  }

  clearMarks() {
    for (const [el, cls] of this._marked.splice(0)) el?.classList?.remove(cls);
  }

  ensureContainer() {
    const video = this.getVideo?.();
    if (!this.container || (video && !containsDeep(this.container, video))) {
      this.container = FullPage.getPlayerContainer(this.ctx, video);
    }
    return this.container;
  }

  shouldFillNode(el, baseRect, baseArea) {
    if (!el || el.nodeType !== 1) return false;
    const tag = String(el.tagName || '').toUpperCase();
    const st = this.ctx.win.getComputedStyle?.(el);
    if (st && (st.display === 'none' || st.visibility === 'hidden')) return false;
    if (tag === 'IFRAME') {
      if (st?.pointerEvents === 'none' || /magicdanmaku|danmaku|barrage|comment|bullet/i.test(nodeMetaText(el))) {
        return false;
      }
      return true;
    }
    if (FILL_TAGS.test(tag)) return true;
    const r = el.getBoundingClientRect();
    const minArea = Math.max(MIN_VISIBLE_AREA, baseArea * 0.35);
    if (r.width * r.height < minArea || r.width < Math.max(80, baseRect.width * 0.35) || r.height < Math.max(60, baseRect.height * 0.35)) {
      return false;
    }
    return FILL_NAMES.test(nodeMetaText(el));
  }

  applyNodeMarks() {
    const video = this.getVideo?.();
    const body = this.ctx.doc.body || this.ctx.doc.documentElement;
    for (let el = video; el && el !== this.container; el = climbUp(el)) {
      if (el.nodeType === 1) this.mark(el, 'gm-fp-innerBox');
    }
    if (!this.fixedMode && video && this.container?.querySelectorAll) {
      const baseRect = video.getBoundingClientRect();
      const baseArea = Math.max(MIN_VISIBLE_AREA, baseRect.width * baseRect.height);
      let count = 0;
      for (const el of this.container.querySelectorAll('video, canvas, iframe, embed, object, [class], [id]')) {
        if (count > 120) break;
        if (el === this.container || !this.shouldFillNode(el, baseRect, baseArea)) continue;
        this.mark(el, 'gm-fp-fillBox');
        const pos = getStyle(this.ctx.win, el, 'position');
        if (pos === 'absolute' || pos === 'fixed') this.mark(el, 'gm-fp-absCover');
        count++;
      }
    }
    const ancestorCls = this.fixedMode ? 'h5ve-fixed-ancestor' : 'gm-fp-zTop';
    for (let el = climbUp(this.container); el && el !== body; el = climbUp(el)) {
      if (el.nodeType === 1) this.mark(el, ancestorCls);
    }
    if (this.fixedMode) {
      this.mark(this.container, 'h5ve-fixed-root');
      for (const root of this.extraRoots) this.mark(root, 'h5ve-fixed-root');
    }
  }

  syncViewport() {
    if (!this._isFull || !this.container) return;
    const vv = this.ctx.win.visualViewport;
    const vw = Math.round(vv?.width || this.ctx.win.innerWidth || this.ctx.doc.documentElement.clientWidth || 0);
    const vh = Math.round(vv?.height || this.ctx.win.innerHeight || this.ctx.doc.documentElement.clientHeight || 0);
    if (vw) this.container.style.setProperty('--h5-fp-vw', `${vw}px`);
    if (vh) this.container.style.setProperty('--h5-fp-vh', `${vh}px`);
    if (this.fixedMode && this.container.isConnected) {
      this.container.style.setProperty('--h5-fp-left', '0px');
      this.container.style.setProperty('--h5-fp-top', '0px');
      this.ctx.win.requestAnimationFrame?.(() => {
        if (!this._isFull || !this.container?.isConnected) return;
        const r = this.container.getBoundingClientRect?.();
        if (!r) return;
        this.container.style.setProperty('--h5-fp-left', Math.abs(r.left) > 1 ? `${Math.round(-r.left)}px` : '0px');
        this.container.style.setProperty('--h5-fp-top', Math.abs(r.top) > 1 ? `${Math.round(-r.top)}px` : '0px');
      });
    }
  }

  notifyResize(delay = 0) {
    setTimeout(() => this.ctx.win.dispatchEvent(new Event('resize')), delay);
  }

  restoreScroll(delay = 0) {
    const pos = this._scroll;
    if (!pos) return;
    setTimeout(() => { try { this.ctx.win.scrollTo(pos.x, pos.y); } catch {} }, delay);
  }

  setViewportListeners(add) {
    if (this._hasEvents === add) return;
    this._hasEvents = add;
    const op = add ? 'addEventListener' : 'removeEventListener';
    this.ctx.win[op]('resize', this._onResize, true);
    this.ctx.win.visualViewport?.[op]('resize', this._onResize);
  }

  enter() {
    if (!this.ensureContainer()) return;
    const body = this.ctx.doc.body || this.ctx.doc.documentElement;
    if (this.fixedMode && (!body || !this.container?.isConnected)) return;
    this._scroll = {
      x: this.ctx.win.scrollX || this.ctx.win.pageXOffset || this.ctx.doc.documentElement.scrollLeft || 0,
      y: this.ctx.win.scrollY || this.ctx.win.pageYOffset || this.ctx.doc.documentElement.scrollTop || 0
    };
    this.ctx.bus.emit('switchWebFullscreen', true);
    this.clearMarks();
    this.applyNodeMarks();
    this.container.classList.add('gm-fp-wrapper');
    if (!this.fixedMode) {
      body.classList.add('gm-fp-body');
      this.ctx.doc.documentElement.classList.add('gm-fp-root');
    }
    this._isFull = true;
    this.setViewportListeners(true);
    this.syncViewport();
    for (const d of [0, 80, 240]) this.notifyResize(d);
  }

  exit() {
    const body = this.ctx.doc.body || this.ctx.doc.documentElement;
    this.ctx.bus.emit('switchWebFullscreen', false);
    this.setViewportListeners(false);
    this.container?.classList?.remove('gm-fp-wrapper');
    for (const p of ['--h5-fp-vw', '--h5-fp-vh', '--h5-fp-left', '--h5-fp-top']) {
      this.container?.style?.removeProperty(p);
    }
    if (!this.fixedMode) {
      body.classList.remove('gm-fp-body');
      this.ctx.doc.documentElement.classList.remove('gm-fp-root');
    }
    this.clearMarks();
    this._isFull = false;
    for (const d of [0, 80]) this.notifyResize(d);
    for (const d of [0, 80, 240, 600]) this.restoreScroll(d);
  }

  toggle() {
    this._isFull ? this.exit() : this.enter();
  }

  destroy() {
    if (this._isFull) this.exit();
    this.setViewportListeners(false);
  }
}
