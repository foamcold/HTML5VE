import { clamp } from '../core/config.js';
import { containsDeep, eventPath } from '../core/dom.js';
import { getKeyCode } from '../core/keys.js';

const PLAY_CTRL_SEL = 'button, summary, a[href], area[href], input, textarea, select, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [contenteditable], [aria-haspopup]';
const PENDING_SEEK_TTL = 2500;

export class SeekController {
  constructor(session) {
    this.session = session;
    this.pending = null;
  }

  cancel() {
    this.pending?.cleanup();
  }

  hasPending() {
    const v = this.session.video;
    return !!this.pending && this.pending.video === v && this.pending.source === (v?.currentSrc || v?.src || '');
  }

  seekTo(target) {
    const s = this.session;
    const v = s.video;
    if (!v) return false;
    const posRaw = Number(target);
    const dur = Number(v.duration);
    if (!Number.isFinite(posRaw)) return false;
    const pos = clamp(posRaw, 0, Number.isFinite(dur) && dur > 0 ? dur : Infinity);
    if (v.currentTime === pos) return true;

    const source = v.currentSrc || v.src || '';
    const wasPlaying = v.ended !== true && (v.paused === false || this.hasPending());
    this.cancel();

    let scheduleResume = null;
    if (wasPlaying && typeof v.play === 'function') {
      const pending = { video: v, source, timer: null, expireTimer: null, cleanup: null };
      const cancelOnGesture = ev => {
        if (ev.type === 'keydown') {
          const code = getKeyCode(ev);
          if (![13, 32, 75, 179].includes(code) || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
          return cleanup();
        }
        if (ev.type === 'click' && ev.button > 0) return;
        const path = eventPath(ev);
        const ctrl = path.find(n => n === v || n?.matches?.(PLAY_CTRL_SEL));
        const playSel = s.ctx.config.selectors?.play;
        if (ctrl === v || (typeof playSel === 'string' && ctrl?.matches?.(playSel)) ||
            (ctrl && s.shell && containsDeep(s.shell, ctrl))) cleanup();
      };
      const onExternalPause = () => {
        if (!v.seeking) cleanup();
      };
      const cleanup = () => {
        clearTimeout(pending.timer);
        clearTimeout(pending.expireTimer);
        for (const t of ['seeked', 'canplay']) v.removeEventListener?.(t, scheduleResume);
        for (const t of ['emptied', 'loadstart', 'play']) v.removeEventListener?.(t, cleanup);
        v.removeEventListener?.('pause', onExternalPause);
        s.ctx.doc?.removeEventListener?.('click', cancelOnGesture, true);
        s.ctx.doc?.removeEventListener?.('keydown', cancelOnGesture, true);
        if (this.pending === pending) this.pending = null;
      };
      scheduleResume = () => {
        clearTimeout(pending.timer);
        pending.timer = setTimeout(() => {
          pending.timer = null;
          if (this.pending !== pending) return;
          if (s.video !== v || v.isConnected === false || v.ended ||
            (s.ctx.currentSession && s.ctx.currentSession !== s) ||
            (v.currentSrc || v.src || '') !== source) {
            return cleanup();
          }
          if (v.seeking) return;
          cleanup();
          if (v.paused) {
            try { v.play()?.catch?.(() => {}); } catch {}
          }
        }, 0);
      };
      pending.cleanup = cleanup;
      pending.expireTimer = setTimeout(cleanup, PENDING_SEEK_TTL);
      pending.expireTimer?.unref?.();
      this.pending = pending;
      for (const t of ['seeked', 'canplay']) v.addEventListener?.(t, scheduleResume);
      for (const t of ['emptied', 'loadstart', 'play']) v.addEventListener?.(t, cleanup);
      v.addEventListener?.('pause', onExternalPause);
      s.ctx.doc?.addEventListener?.('click', cancelOnGesture, true);
      s.ctx.doc?.addEventListener?.('keydown', cancelOnGesture, true);
    }

    try { v.currentTime = pos; } catch { this.cancel(); return false; }
    if (!v.seeking) scheduleResume?.();
    return true;
  }
}
