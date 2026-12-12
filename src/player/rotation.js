export class VideoRotator {
  constructor(ctx, video) {
    this.ctx = ctx;
    this.video = video;
    this.applied = null;
  }

  getAngle() {
    return this.applied?.video === this.video ? this.applied.angle : 0;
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
      const r = node?.getBoundingClientRect?.();
      if (!r || !Number.isFinite(r.width) || !Number.isFinite(r.height)) return null;
      return { width: Number(node.offsetWidth) || r.width, height: Number(node.offsetHeight) || r.height };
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
    if (frame && frame !== v) {
      const r = this.measure(frame);
      if (!r || r.width <= 0 || r.height <= 0) return 1;
      return Math.max(0.1, Math.min(1, Math.min(r.width / box.height, r.height / box.width)));
    }
    const vw = Number(v.videoWidth) || 0;
    const vh = Number(v.videoHeight) || 0;
    const natural = vw > 0 && vh > 0 ? vw / vh : 0;
    let fit = 'contain';
    try {
      fit = (v.style?.objectFit || this.ctx.win?.getComputedStyle?.(v)?.objectFit || 'contain').trim().toLowerCase();
    } catch {}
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

  restoreState(state) {
    const v = state?.video;
    const orig = state?.original;
    if (v?.style && orig) {
      if (orig.prop === 'rotate') {
        v.style.rotate = orig.value;
        v.style.scale = orig.scale ?? '';
      } else {
        v.style.transform = orig.value;
        if (orig.origin !== undefined) v.style.transformOrigin = orig.origin;
      }
    }
    const f = state?.frame;
    if (f?.node?.style) {
      const st = f.node.style;
      st.position = f.position;
      st.overflow = f.overflow;
      st.overflowClipMargin = f.overflowClipMargin;
      st.width = f.width;
      st.height = f.height;
      st.maxWidth = f.maxWidth;
      st.maxHeight = f.maxHeight;
    }
  }

  disableTransition() {
    const st = this.video?.style;
    if (!st || st.transition === 'none') return;
    const prev = st.transition;
    st.transition = 'none';
    const restore = () => { st.transition = prev; };
    try {
      const raf = this.ctx.win?.requestAnimationFrame;
      if (raf) raf(() => raf(restore));
      else setTimeout(restore, 32);
    } catch {
      restore();
    }
  }

  apply(angle) {
    const v = this.video;
    if (!v?.style) return;
    if (this.applied?.video === v) this.restoreState(this.applied);
    const snap = this.readVideoStyle();
    if (angle === 0) {
      this.applied = { video: v, angle: 0, original: null, frame: null };
      return;
    }
    const quarter = angle % 180 !== 0;
    const frame = this.findFrame(quarter);
    const photo = this.readFrameStyle(frame);
    const scale = quarter ? Math.min(1, this.fitScale(frame)) : 1;
    const rot = `rotate(${angle}deg)`;
    if (snap.prop === 'rotate') {
      v.style.rotate = [snap.value.trim(), rot].filter(Boolean).join(' ');
      if (scale < 1) v.style.scale = String(+scale.toFixed(4));
    } else {
      const kept = snap.value.trim();
      const parts = [kept && kept !== 'none' ? kept : '', scale < 1 ? `scale(${+scale.toFixed(4)})` : '', rot].filter(Boolean);
      v.style.transform = parts.join(' ');
      v.style.transformOrigin = 'center center';
    }
    if (scale < 1) this.disableTransition();
    if (frame?.style) {
      if (photo.posComputed === 'static') frame.style.position = 'relative';
      frame.style.overflow = 'visible';
      if ('overflowClipMargin' in frame.style) frame.style.overflowClipMargin = '200%';
      if (photo.isVideo && scale < 1) {
        frame.style.maxWidth = 'none';
        frame.style.maxHeight = 'none';
      }
    }
    this.applied = { video: v, angle, original: snap, frame: photo };
  }

  reset() {
    if (this.applied) this.restoreState(this.applied);
    this.applied = null;
  }
}
