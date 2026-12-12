const READY_EVENTS = ['loadedmetadata', 'canplay', 'playing'];
const INPUT_EVENTS = ['pointerdown', 'mousedown', 'keydown'];

// Shared site-level preference memory & restore-window watcher for playback rate and volume.
export class SiteMemory {
  constructor(ctx, video, opts) {
    this.ctx = ctx;
    this.video = video;
    this.opts = opts;
    this.restoreUntil = 0;
    this.restoreTimer = null;
    this.ignoreUntil = 0;
    this.gestureUntil = 0;
    this.userModified = false;
  }

  ignoreFor(ms = 80) {
    this.ignoreUntil = Date.now() + ms;
  }

  restore(duration = 800) {
    if (this.opts.isBlocked?.()) return false;
    this.restoreUntil = Math.max(this.restoreUntil, Date.now() + duration);
    const applied = this.opts.applyRemembered();
    clearTimeout(this.restoreTimer);
    if (applied) {
      this.restoreTimer = setTimeout(() => {
        if (!this.opts.isBlocked?.()) this.opts.applyRemembered();
      }, 120);
    }
    return applied;
  }

  bind() {
    const { win } = this.ctx;
    const { video, opts } = this;
    const onReady = () => opts.onReady?.(this);
    const onInput = ev => {
      opts.onAnyInput?.(ev);
      if (opts.isControlGesture(ev)) this.gestureUntil = Date.now() + 1500;
    };
    const onChange = () => opts.onChange(this);

    for (const t of INPUT_EVENTS) win.addEventListener(t, onInput, true);
    for (const t of READY_EVENTS) video.addEventListener(t, onReady);
    video.addEventListener(opts.event, onChange);
    this.restoreUntil = Date.now() + 1200;

    return () => {
      clearTimeout(this.restoreTimer);
      for (const t of INPUT_EVENTS) win.removeEventListener(t, onInput, true);
      for (const t of READY_EVENTS) video.removeEventListener(t, onReady);
      video.removeEventListener(opts.event, onChange);
    };
  }
}
