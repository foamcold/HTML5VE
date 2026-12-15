import { findVideoRenderCanvas } from '../core/player-detect.js';

const sameBox = (a, b) =>
  !!(a && b && Math.abs(a.width - b.width) <= 1.5 && Math.abs(a.height - b.height) <= 1.5);

const stripSuffix = (value, suffix) => {
  const cur = String(value || '').trim();
  const suf = String(suffix || '').trim();
  if (!cur || !suf) return cur;
  if (cur === suf) return '';
  if (cur.endsWith(` ${suf}`)) return cur.slice(0, -(suf.length + 1)).trim();
  return cur;
};

export class VideoRotator {
  constructor(ctx, video) {
    this.ctx = ctx;
    this.video = video;
    this.targetAngle = 0;
    this.applied = null;
    this._applying = false;
    this._watchers = [];
    this._syncHandle = null;
    this._syncIsRaf = false;
    this._syncBurst = { ts: 0, count: 0 };
    this._onLayout = () => this.scheduleSync();
  }

  getAngle() {
    if (this.applied?.video === this.video) return this.applied.angle;
    return this.targetAngle;
  }

  canRotate() {
    if (!this.video?.style) return false;
    try {
      if (this.ctx.doc?.pictureInPictureElement === this.video) return false;
      if (String(this.video.tagName || '').toLowerCase() === 'canvas') return false;
    } catch {}
    return true;
  }

  rotate(delta, { reset = false } = {}) {
    if (!this.video || !this.canRotate()) return false;
    const step = Number.isFinite(Number(delta)) ? Math.round(Number(delta) / 90) * 90 : 0;
    const angle = (((reset ? 0 : this.getAngle() + step) % 360) + 360) % 360;
    this.apply(angle);
    return angle;
  }

  measure(node) {
    try {
      const ow = Number(node?.offsetWidth);
      const oh = Number(node?.offsetHeight);
      if (Number.isFinite(ow) && Number.isFinite(oh) && ow > 0 && oh > 0) {
        return { width: ow, height: oh };
      }
      const r = node?.getBoundingClientRect?.();
      if (!r || !Number.isFinite(r.width) || !Number.isFinite(r.height)) return null;
      return { width: ow || r.width, height: oh || r.height };
    } catch {
      return null;
    }
  }

  findFrame(quarter) {
    const stopA = this.ctx.doc?.body;
    const stopB = this.ctx.doc?.documentElement;
    const box = this.measure(this.video);
    for (let node = this.video?.parentElement, depth = 0; node && depth < 6; node = node.parentElement, depth++) {
      if (node === stopA || node === stopB) continue;
      const rect = this.measure(node);
      if (!rect || !box || rect.width < 48 || rect.height < 48) continue;
      if (rect.width * rect.height > box.width * box.height * 4) continue;
      try {
        const oy = this.ctx.win?.getComputedStyle?.(node)?.overflowY;
        if (oy && oy !== 'visible' && oy !== 'hidden') continue;
        if (oy === 'hidden' && !quarter) continue;
      } catch {}
      return node;
    }
    return this.video;
  }

  fitScale(frame) {
    const v = this.video;
    const box = this.measure(v);
    if (!box || box.width <= 0 || box.height <= 0) return 1;
    const vw = Number(v.videoWidth) || 0;
    const vh = Number(v.videoHeight) || 0;
    const natural = vw > 0 && vh > 0 ? vw / vh : 0;
    let fit = 'contain';
    try {
      fit = (v.style?.objectFit || this.ctx.win?.getComputedStyle?.(v)?.objectFit || 'contain').trim().toLowerCase();
    } catch {}
    let contentW = box.width;
    let contentH = box.height;
    if (natural > 0 && fit !== 'cover' && fit !== 'fill') {
      const boxRatio = box.width / box.height;
      if (natural < boxRatio) contentW = box.height * natural;
      else if (natural > boxRatio) contentH = box.width / natural;
    }
    if (frame && frame !== v) {
      const r = this.measure(frame);
      if (!r || r.width <= 0 || r.height <= 0) return 1;
      return Math.max(0.1, Math.min(1, Math.min(r.width / contentH, r.height / contentW)));
    }
    const visibleRatio = fit === 'cover' || !natural ? box.width / box.height : natural;
    return Math.max(0.1, Math.min(1, box.width / (box.height * visibleRatio)));
  }

  readVideoStyle() {
    const st = this.video.style || {};
    if (typeof st.rotate === 'string' && st.rotate !== '') {
      return { prop: 'rotate', value: st.rotate, scale: st.scale ?? '' };
    }
    return { prop: 'transform', value: st.transform || '', origin: st.transformOrigin || '', scale: st.scale || '' };
  }

  readFrameStyle(node) {
    if (!node) return null;
    const st = node.style || {};
    let cs = null;
    try { cs = this.ctx.win?.getComputedStyle?.(node); } catch {}
    return {
      node,
      isVideo: node === this.video,
      posComputed: cs?.position || '',
      position: st.position || '',
      overflow: st.overflow || '',
      overflowClipMargin: st.overflowClipMargin || '',
      width: st.width || '',
      height: st.height || '',
      maxWidth: st.maxWidth || '',
      maxHeight: st.maxHeight || ''
    };
  }

  restoreVideoState(state) {
    const v = state?.video;
    const orig = state?.original;
    if (!v?.style || !orig) return;
    if (orig.prop === 'rotate') {
      v.style.rotate = orig.value;
      v.style.scale = orig.scale ?? '';
    } else {
      v.style.transform = orig.value;
      if (orig.origin !== undefined) v.style.transformOrigin = orig.origin;
    }
  }

  restoreFrameState(f) {
    if (!f?.node?.style) return;
    const st = f.node.style;
    st.position = f.position;
    st.overflow = f.overflow;
    st.overflowClipMargin = f.overflowClipMargin;
    st.width = f.width;
    st.height = f.height;
    st.maxWidth = f.maxWidth;
    st.maxHeight = f.maxHeight;
  }

  restoreProxyState(p) {
    if (!p?.el?.style) return;
    p.el.style.transform = p.transform;
    p.el.style.transformOrigin = p.origin;
    if (p.wrap?.style) {
      p.wrap.style.overflow = p.wrapOverflow;
      p.wrap.style.contain = p.wrapContain;
    }
  }

  restoreState(state) {
    this.restoreVideoState(state);
    this.restoreFrameState(state?.frame);
    this.restoreProxyState(state?.proxy);
  }

  disableTransition() {
    const st = this.video?.style;
    if (!st || st.transition === 'none') return;
    const prev = st.transition;
    st.transition = 'none';
    const restore = () => {
      const was = this._applying;
      this._applying = true;
      try { st.transition = prev; } finally { this._applying = was; }
    };
    try {
      const raf = this.ctx.win?.requestAnimationFrame;
      if (raf) raf(() => raf(restore));
      else {
        const t = setTimeout(restore, 32);
        t?.unref?.();
      }
    } catch {
      restore();
    }
  }

  cancelScheduledSync() {
    if (this._syncHandle === null) return;
    try {
      if (this._syncIsRaf) this.ctx.win?.cancelAnimationFrame?.(this._syncHandle);
      else clearTimeout(this._syncHandle);
    } catch {}
    this._syncHandle = null;
    this._syncIsRaf = false;
  }

  scheduleSync() {
    if (!this.targetAngle || this._syncHandle !== null) return;
    const run = () => {
      this._syncHandle = null;
      this._syncIsRaf = false;
      this.sync();
    };
    try {
      const raf = this.ctx.win?.requestAnimationFrame;
      if (typeof raf === 'function') {
        this._syncIsRaf = true;
        this._syncHandle = raf(run);
        return;
      }
    } catch {}
    this._syncIsRaf = false;
    const t = setTimeout(run, 16);
    t?.unref?.();
    this._syncHandle = t;
  }

  stopWatching() {
    this.cancelScheduledSync();
    for (const fn of this._watchers.splice(0)) {
      try { fn(); } catch {}
    }
  }

  startWatching() {
    this.stopWatching();
    if (!this.targetAngle || !this.video) return;
    const win = this.ctx.win;
    const doc = this.ctx.doc;
    const v = this.video;
    const frame = this.applied?.frame?.node;
    const MO = win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
    if (MO) {
      try {
        const obs = new MO(() => {
          if (!this._applying && this.targetAngle) this.sync();
        });
        obs.observe(v, { attributes: true, attributeFilter: ['style', 'class'] });
        if (frame && frame !== v) {
          obs.observe(frame, { attributes: true, attributeFilter: ['style', 'class'] });
        }
        this._watchers.push(() => obs.disconnect());
      } catch {}
    }
    const RO = win?.ResizeObserver || (typeof ResizeObserver !== 'undefined' ? ResizeObserver : null);
    if (RO) {
      try {
        const ro = new RO(() => {
          if (!this._applying && this.targetAngle) this.scheduleSync();
        });
        ro.observe(v);
        if (frame && frame !== v) ro.observe(frame);
        this._watchers.push(() => ro.disconnect());
      } catch {}
    }
    const bind = (target, type, fn, opts) => {
      if (!target?.addEventListener) return;
      try {
        target.addEventListener(type, fn, opts);
        this._watchers.push(() => { try { target.removeEventListener(type, fn, opts); } catch {} });
      } catch {}
    };
    bind(win, 'resize', this._onLayout, { passive: true });
    bind(doc, 'fullscreenchange', this._onLayout);
    bind(doc, 'webkitfullscreenchange', this._onLayout);
    bind(v, 'resize', this._onLayout);
    bind(v, 'loadedmetadata', this._onLayout);
    bind(v, 'leavepictureinpicture', this._onLayout);
  }

  needsSync() {
    const a = this.applied;
    const v = this.video;
    if (!a || a.video !== v || !this.targetAngle) return { needed: true, styleTampered: true };
    const st = v.style || {};
    const styleTampered = a.original?.prop === 'rotate'
      ? (st.rotate !== a.writtenRotate || (a.writtenScale ? st.scale !== a.writtenScale : false))
      : (st.transform !== a.writtenTransform || st.transformOrigin !== 'center center');
    if (styleTampered) return { needed: true, styleTampered: true };

    if (v.parentElement !== a.parent) return { needed: true, styleTampered: false };
    const frameNode = a.frame?.node;
    if (frameNode && frameNode !== v) {
      if (frameNode.isConnected === false || !frameNode.contains?.(v)) {
        return { needed: true, styleTampered: false };
      }
      if (frameNode.style?.overflow !== 'visible') {
        return { needed: true, styleTampered: false };
      }
    }
    const vBox = this.measure(v);
    if (vBox && !sameBox(vBox, a.videoBox)) return { needed: true, styleTampered: false };
    if (frameNode && frameNode !== v) {
      const fBox = this.measure(frameNode);
      if (fBox && !sameBox(fBox, a.frameBox)) return { needed: true, styleTampered: false };
    }
    return { needed: false, styleTampered: false };
  }

  captureFreshOriginal(applied) {
    const cur = this.readVideoStyle();
    if (!applied?.original) return cur;
    if (cur.prop === 'rotate') {
      return {
        prop: 'rotate',
        value: stripSuffix(cur.value, applied.writtenSuffix),
        scale: cur.scale === applied.writtenScale ? (applied.original.scale ?? '') : cur.scale
      };
    }
    return {
      prop: 'transform',
      value: stripSuffix(cur.value, applied.writtenSuffix),
      origin: cur.origin === 'center center' ? (applied.original.origin ?? '') : cur.origin,
      scale: cur.scale
    };
  }

  sync() {
    if (!this.targetAngle || this._applying || !this.video || !this.canRotate()) return false;
    if (this.video.isConnected === false) return false;
    const { needed, styleTampered } = this.needsSync();
    if (!needed) return false;

    const now = Date.now();
    if (now - this._syncBurst.ts < 200) {
      if (this._syncBurst.count >= 20) return false;
      this._syncBurst.count++;
    } else {
      this._syncBurst = { ts: now, count: 1 };
    }

    const prevFrame = this.applied?.frame?.node || null;
    const freshOrig = styleTampered ? this.captureFreshOriginal(this.applied) : this.applied?.original;
    this.apply(this.targetAngle, { overrideOriginal: freshOrig });
    if (this.applied?.frame?.node !== prevFrame) this.startWatching();
    return true;
  }

  apply(angle, { overrideOriginal = null } = {}) {
    const v = this.video;
    if (!v?.style) return;
    const normalized = (((Math.round(Number(angle) / 90) * 90) % 360) + 360) % 360;
    this.targetAngle = normalized;
    this._applying = true;
    try {
      if (this.applied?.video === v) {
        this.restoreProxyState(this.applied.proxy);
        if (overrideOriginal) this.restoreFrameState(this.applied.frame);
        else this.restoreState(this.applied);
      }
      if (normalized === 0) {
        this.stopWatching();
        try { v.removeAttribute?.('data-h5-angle'); } catch {}
        this.applied = { video: v, angle: 0, original: null, frame: null };
        return;
      }
      try { v.setAttribute?.('data-h5-angle', String(normalized)); } catch {}
      const snap = overrideOriginal ? { ...overrideOriginal } : this.readVideoStyle();
      // Temporarily restore base video transform before measuring if overrideOriginal came from an already-rotated state
      if (overrideOriginal) {
        if (snap.prop === 'rotate') {
          v.style.rotate = snap.value;
          v.style.scale = snap.scale ?? '';
        } else {
          v.style.transform = snap.value;
          if (snap.origin !== undefined) v.style.transformOrigin = snap.origin;
        }
      }
      const quarter = normalized % 180 !== 0;
      const frame = this.findFrame(quarter);
      const photo = this.readFrameStyle(frame);
      const scale = quarter ? Math.min(1, this.fitScale(frame)) : 1;
      const rot = `rotate(${normalized}deg)`;
      const scalePart = scale < 1 ? `scale(${+scale.toFixed(4)})` : '';
      let proxyState = null;
      const proxyCanvas = findVideoRenderCanvas(this.ctx.win, v);
      if (proxyCanvas && proxyCanvas !== v && proxyCanvas.style) {
        const wrap = proxyCanvas.closest?.('tt-vod-sr-wrap') || proxyCanvas.parentElement;
        proxyState = {
          el: proxyCanvas,
          transform: proxyCanvas.style.transform || '',
          origin: proxyCanvas.style.transformOrigin || '',
          wrap,
          wrapOverflow: wrap?.style?.overflow || '',
          wrapContain: wrap?.style?.contain || ''
        };
      }
      let baseCsTransform = '';
      if (snap.prop !== 'rotate' && !snap.value.trim()) {
        try {
          const csTransform = this.ctx.win?.getComputedStyle?.(v)?.transform;
          if (csTransform && csTransform !== 'none' && !/\brotate\(/i.test(csTransform)) {
            baseCsTransform = csTransform.trim();
          }
        } catch {}
      }
      let writtenTransform = '';
      let writtenRotate = '';
      let writtenScale = '';
      let writtenSuffix = rot;
      if (snap.prop === 'rotate') {
        writtenRotate = [snap.value.trim(), rot].filter(Boolean).join(' ');
        v.style.rotate = writtenRotate;
        if (scale < 1) {
          writtenScale = String(+scale.toFixed(4));
          v.style.scale = writtenScale;
        }
      } else {
        const kept = snap.value.trim() || baseCsTransform;
        writtenSuffix = [scalePart, rot].filter(Boolean).join(' ');
        const parts = [kept && kept !== 'none' ? kept : '', writtenSuffix].filter(Boolean);
        writtenTransform = parts.join(' ');
        v.style.transform = writtenTransform;
        v.style.transformOrigin = 'center center';
      }
      if (scale < 1 && !overrideOriginal) this.disableTransition();
      if (frame?.style) {
        if (photo.posComputed === 'static') frame.style.position = 'relative';
        frame.style.overflow = 'visible';
        if ('overflowClipMargin' in frame.style) frame.style.overflowClipMargin = '200%';
        if (photo.isVideo && scale < 1) {
          frame.style.maxWidth = 'none';
          frame.style.maxHeight = 'none';
        }
      }
      if (proxyState?.el?.style) {
        if (proxyState.wrap?.style) {
          proxyState.wrap.style.overflow = 'visible';
          proxyState.wrap.style.contain = 'none';
        }
        let proxyBase = proxyState.transform.trim();
        if (!proxyBase) {
          try {
            const pcs = this.ctx.win?.getComputedStyle?.(proxyState.el)?.transform;
            if (pcs && pcs !== 'none' && !/\brotate\(/i.test(pcs)) proxyBase = pcs.trim();
          } catch {}
        }
        let proxyScale = scale;
        if (quarter && frame && frame !== v) {
          const pBox = this.measure(proxyState.el);
          const fBox = this.measure(frame);
          if (pBox && fBox && pBox.width > 0 && pBox.height > 0 && fBox.width > 0 && fBox.height > 0) {
            proxyScale = Math.max(0.1, Math.min(1, Math.min(fBox.width / pBox.height, fBox.height / pBox.width)));
          }
        }
        const proxyScalePart = proxyScale < 1 ? `scale(${+proxyScale.toFixed(4)})` : '';
        proxyState.el.style.transform = [proxyBase && proxyBase !== 'none' ? proxyBase : '', proxyScalePart, rot].filter(Boolean).join(' ');
        proxyState.el.style.transformOrigin = 'center center';
      }
      this.applied = {
        video: v,
        angle: normalized,
        original: snap,
        frame: photo,
        proxy: proxyState,
        parent: v.parentElement,
        videoBox: this.measure(v),
        frameBox: frame && frame !== v ? this.measure(frame) : null,
        writtenTransform,
        writtenRotate,
        writtenScale,
        writtenSuffix
      };
      this.startWatching();
    } finally {
      this._applying = false;
    }
  }

  reset() {
    this.stopWatching();
    this.targetAngle = 0;
    this._applying = true;
    try {
      const v = this.applied?.video || this.video;
      try { v?.removeAttribute?.('data-h5-angle'); } catch {}
      if (this.applied) this.restoreState(this.applied);
      this.applied = null;
    } finally {
      this._applying = false;
    }
  }
}
