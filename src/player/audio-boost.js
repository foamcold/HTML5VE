const windows = new WeakMap();
const handles = new WeakMap();
const MAX_GAIN = 4;

const resolveCtor = win => {
  const Ctor = win && (win.AudioContext || win.webkitAudioContext);
  return typeof Ctor === 'function' ? Ctor : null;
};

export const canUseAudioBoost = (win, userActivated) => {
  try {
    const ua = win?.navigator?.userActivation;
    if (ua && typeof ua.hasBeenActive === 'boolean') return ua.hasBeenActive;
  } catch {}
  return !!userActivated;
};

export const hasKnownMediaSource = video =>
  !!(video && (video.srcObject || video.currentSrc || video.src));

export const canBoostMediaSource = (ctx, video) => {
  if (!video) return false;
  if (video.srcObject) return true;
  const src = video.currentSrc || video.src || '';
  if (!src) return true;
  const base = ctx?.loc?.href || ctx?.win?.location?.href || '';
  let mediaUrl;
  try { mediaUrl = new URL(src, base || undefined); } catch { return true; }
  if (mediaUrl.protocol === 'blob:' || mediaUrl.protocol === 'data:') return true;
  let baseUrl = null;
  try { baseUrl = base ? new URL(base) : null; } catch {}
  if (!baseUrl || mediaUrl.origin === baseUrl.origin) return true;
  try { if (typeof video.hasAttribute === 'function') return video.hasAttribute('crossorigin'); } catch {}
  return video.crossOrigin === 'anonymous' || video.crossOrigin === 'use-credentials' || video.crossOrigin === '';
};

export class VolumeBoost {
  constructor(win, video) {
    this.win = win;
    this.video = video;
    this.ctx = null;
    this.node = null;
    this.state = 'idle';
    this.reason = '';
    this.value = 1;
  }

  get isActive() { return this.state === 'active'; }
  get isUnavailable() { return this.state === 'unavailable'; }
  get supported() { return !!resolveCtor(this.win); }

  fail(reason) {
    this.state = 'unavailable';
    this.reason = reason;
    return false;
  }

  ensure() {
    if (this.state === 'active') return true;
    if (this.state === 'unavailable') return false;
    const Ctor = resolveCtor(this.win);
    if (!Ctor) return this.fail('unsupported');

    let record = windows.get(this.win);
    if (record?.ctx?.state === 'closed') record = null;
    if (!record) {
      try {
        record = { ctx: new Ctor(), gains: new WeakMap() };
        windows.set(this.win, record);
      } catch {
        return this.fail('context');
      }
    }

    let node = record.gains.get(this.video);
    if (!node) {
      try {
        const src = record.ctx.createMediaElementSource(this.video);
        node = record.ctx.createGain();
        src.connect(node);
        node.connect(record.ctx.destination);
        record.gains.set(this.video, node);
      } catch {
        return this.fail('graph');
      }
    }

    this.ctx = record.ctx;
    this.node = node;
    this.state = 'active';
    this.setGain(this.value);
    this.resume();
    return true;
  }

  resume() {
    if (!this.ctx || typeof this.ctx.resume !== 'function' || this.ctx.state === 'running') return;
    try { this.ctx.resume()?.catch?.(() => {}); } catch {}
  }

  setGain(value) {
    const n = Number(value);
    this.value = Number.isFinite(n) && n > 1 ? Math.min(n, MAX_GAIN) : 1;
    if (this.state !== 'active' || !this.node?.gain) return false;
    const param = this.node.gain;
    try {
      if (this.ctx && typeof param.setTargetAtTime === 'function') {
        param.setTargetAtTime(this.value, Number(this.ctx.currentTime) || 0, 0.02);
      } else {
        param.value = this.value;
      }
    } catch {
      try { param.value = this.value; } catch { return false; }
    }
    if (this.value > 1) this.resume();
    return true;
  }

  reset() { return this.setGain(1); }
}

export const getVolumeBoost = (win, video) => {
  if (!win || !video) return null;
  let handle = handles.get(video);
  if (!handle) handles.set(video, (handle = new VolumeBoost(win, video)));
  return handle;
};
