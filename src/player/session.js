import { clamp, getDigitPercent, getSetting, normalizeSetting } from '../core/config.js';
import {
  INTERACTIVE_SELECTOR,
  LINK_SELECTOR,
  clickDualButton,
  containsDeep,
  doClick,
  eventPath,
  goNextByNumberedUrl,
  isLinkActivationTarget,
  isVisibleEnough,
  nodeMetaText
} from '../core/dom.js';
import { getKeyCode } from '../core/keys.js';
import { findBuiltInShell, findVisiblePlayTrigger, hasVideoSource, isVideoRendered } from '../core/player-detect.js';
import { canBoostMediaSource, canUseAudioBoost, getVolumeBoost, hasKnownMediaSource } from './audio-boost.js';
import { FullPage, FullScreen } from './fullscreen.js';
import { SiteMemory } from './memory.js';
import { VideoRotator } from './rotation.js';
import { captureVideoScreenshot } from './screenshot.js';
import { SeekController } from './seek.js';
import { TipManager } from './tip.js';

const RATE_META_RE = /speed|playback[-_]?rate|倍速|播放速度/i;
const RATE_TEXT_RE = /^(?:\d+(?:\.\d+)?\s*x|0?\.\d+|[1-9](?:\.\d+)?|normal|正常|原速)$/i;
const VOL_META_RE = /volume|mute|sound|音量|静音/i;
const sameNum = (a, b, eps = 0.001) => Math.abs(Number(a) - Number(b)) < eps;

export class PlayerSession {
  constructor(ctx, video, adapter) {
    this.ctx = ctx;
    this.video = video;
    this.adapter = adapter;
    this.tip = ctx._tip || (ctx._tip = new TipManager(ctx));
    this.rotator = new VideoRotator(ctx, video);
    this.seeker = new SeekController(this);
    this.shell = this.fullPage = this.fullScreen = null;
    this.buttons = {};
    this.cleanups = [];
    this.cache = {
      cached: false, mode: false, playPos: 0, bufferedEnd: 0,
      onCache: () => this.onCacheProgress(),
      onPlay: () => { if (this.cache.cached) this.video?.pause?.(); }
    };
    this.volumeBoost = this.boostedLevel = this.pendingBoostLevel = this.boostNoticeReason = null;
    this.userActivated = this.isLongPressingSpeed = false;
    this.holdSpeedOriginalRate = this.recalledRate = this.lastRate = null;

    this.rateMemory = new SiteMemory(ctx, video, {
      event: 'ratechange',
      isBlocked: () => this.isLongPressingSpeed || !this.supportsPlaybackRate(),
      applyRemembered: () => this.applyRememberedRate(),
      isControlGesture: ev => this.isRateControlGesture(ev),
      onReady: mem => {
        if (this.isLongPressingSpeed || !this.supportsPlaybackRate()) return;
        if (this.getRememberedRate() !== null) mem.restore(800);
        else if (!mem.userModified) this.applyDefaultRate();
      },
      onChange: mem => {
        if (this.isLongPressingSpeed || !this.supportsPlaybackRate() || !this.shouldRememberRate()) return;
        const now = Date.now();
        const cur = this.getCurrentRate();
        if (now >= mem.ignoreUntil && now < mem.gestureUntil) {
          mem.restoreUntil = 0;
          mem.userModified = true;
          if (!sameNum(cur, this.getDefaultRate())) this.recalledRate = cur;
          this.rememberRate(cur);
          return;
        }
        const rem = this.getRememberedRate();
        if (rem !== null && !sameNum(cur, rem) && now < mem.restoreUntil) {
          clearTimeout(mem.restoreTimer);
          mem.restoreTimer = setTimeout(() => { if (!this.isLongPressingSpeed) this.applyRememberedRate(); }, 0);
        }
      }
    });

    this.volumeMemory = new SiteMemory(ctx, video, {
      event: 'volumechange',
      applyRemembered: () => this.applyRememberedVolume(),
      isControlGesture: ev => this.isVolumeControlGesture(ev),
      onAnyInput: () => {
        this.userActivated = true;
        if (this.pendingBoostLevel > 1) this.flushPendingBoost();
      },
      onReady: mem => {
        mem.restore(800);
        if (this.pendingBoostLevel > 1) this.flushPendingBoost();
      },
      onChange: mem => {
        const now = Date.now();
        const native = Number(this.video.volume);
        if (this.boostedLevel > 1 && Number.isFinite(native) && native < 0.995 && now >= mem.ignoreUntil) {
          this.dropVolumeBoost();
        }
        if (!this.shouldRememberVolume()) return;
        const rem = this.getRememberedVolume();
        if (now >= mem.ignoreUntil && now < mem.gestureUntil) {
          mem.restoreUntil = 0;
          this.rememberVolume(this.getVolumeLevel());
          return;
        }
        const needsUnmute = !!(rem > 0 && this.video.muted && this.adapter?.shouldUnmuteOnRestore?.(this, rem));
        if (rem !== null && (!sameNum(this.getVolumeLevel(), rem, 0.005) || needsUnmute) && now < mem.restoreUntil) {
          clearTimeout(mem.restoreTimer);
          mem.restoreTimer = setTimeout(() => this.applyRememberedVolume(), 0);
          return;
        }
        if (now < mem.ignoreUntil || now < mem.restoreUntil || now >= mem.gestureUntil) return;
        this.rememberVolume(this.getVolumeLevel());
      }
    });

    try {
      this.bind();
    } catch (err) {
      try { this.destroy(); } catch {}
      if (this.ctx.currentSession === this) this.ctx.currentSession = null;
      throw err;
    }
  }

  bind() {
    this.ctx.currentSession = this;
    this.updateShell();
    this.cleanups.push(this.rateMemory.bind());
    if (!this.applyRememberedRate()) this.applyDefaultRate();
    this.cleanups.push(this.volumeMemory.bind());
    this.applyRememberedVolume();
    this.cleanups.push(this.tip.trackNativeControls(this.video));
    if (this.ctx._pageRotation?.angle && this.ctx._pageRotation.href === String(this.ctx.loc?.href || this.ctx._lastHref || '')) {
      this.rotator.apply(this.ctx._pageRotation.angle);
    }
    const onMediaReady = () => this.updateShell();
    for (const type of ['loadedmetadata', 'canplay', 'playing']) {
      this.video.addEventListener(type, onMediaReady);
      this.cleanups.push(() => this.video.removeEventListener(type, onMediaReady));
    }
    const adapterCleanup = this.adapter?.onVideoChange?.(this, this.ctx);
    if (typeof adapterCleanup === 'function') this.cleanups.push(adapterCleanup);
    this.ctx.bus.emit('videochange', this);
  }

  isForcedLive() { return !!this.ctx.config.isLive; }
  hasFiniteDuration() { return Number.isFinite(this.video?.duration) && this.video.duration > 0; }
  supportsPlaybackRate() { return !this.isForcedLive(); }
  getDefaultRate() { return getSetting(this.ctx?.GM, 'defaultRate'); }
  getSeekSeconds(large = false, dir = 1) {
    const name = large
      ? (dir < 0 ? 'seekBackLargeSeconds' : 'seekForwardLargeSeconds')
      : (dir < 0 ? 'seekBackSeconds' : 'seekForwardSeconds');
    return getSetting(this.ctx?.GM, name);
  }
  getVolumeStep(dir = 1) {
    return getSetting(this.ctx?.GM, dir < 0 ? 'volumeDownStep' : 'volumeUpStep');
  }
  getVolumeLimitRatio() { return getSetting(this.ctx?.GM, 'volumeLimit') / 100; }
  getDigitSeekPercent(digit) { return getDigitPercent(this.ctx?.GM, digit); }

  canSeek() {
    if (!this.video || this.isForcedLive()) return false;
    if (this.hasFiniteDuration()) return true;
    try { return !!(this.video.seekable?.length > 0); } catch { return false; }
  }

  canSeekToPercent() {
    try {
      const d = Number(this.video?.duration);
      return !this.isForcedLive() && Number.isFinite(d) && d > 0;
    } catch { return false; }
  }

  // ---- Rate ----

  shouldRememberRate() { return this.supportsPlaybackRate() && this.ctx?.GM?.getValue?.('rememberRate', true) !== false; }
  rateStorageKey() { return `playbackRate:${this.ctx?.domain || this.ctx?.host || 'global'}`; }

  getRememberedRate() {
    if (!this.shouldRememberRate()) return null;
    const raw = this.ctx?.GM?.getValue?.(this.rateStorageKey(), null);
    const n = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
    return Number.isFinite(n) && n > 0 ? normalizeSetting('defaultRate', n, this.getDefaultRate()) : null;
  }

  rememberRate(v) {
    if (this.shouldRememberRate()) this.ctx?.GM?.setValue?.(this.rateStorageKey(), normalizeSetting('defaultRate', v, this.getDefaultRate()));
  }

  normalizeRate(value) {
    const rate = normalizeSetting('defaultRate', value, this.getDefaultRate());
    try {
      const custom = Number(this.adapter?.normalizeRate?.(rate, this));
      if (Number.isFinite(custom) && custom > 0) return normalizeSetting('defaultRate', custom, this.getDefaultRate());
    } catch {}
    return rate;
  }

  getCurrentRate() {
    const raw = Number(this.video?.playbackRate);
    return Number.isFinite(raw) && raw > 0 ? normalizeSetting('defaultRate', raw, this.getDefaultRate()) : this.getDefaultRate();
  }

  writePlaybackRate(rate) {
    if (!this.video || !this.supportsPlaybackRate()) return false;
    const next = this.normalizeRate(rate);
    this.rateMemory.ignoreFor(80);
    try { this.adapter?.syncRate?.(this, next); } catch {}
    try { this.video.playbackRate = next; return true; } catch { return false; }
  }

  setPlaybackRate(value, tipTpl = '', { persist = false } = {}) {
    if (!this.video || !this.supportsPlaybackRate()) return false;
    const rate = this.normalizeRate(value);
    if (!this.writePlaybackRate(rate)) return false;
    if (persist) { this.rateMemory.userModified = true; this.rememberRate(rate); }
    if (tipTpl) this.showTip(tipTpl.replace('%s', rate));
    return true;
  }

  applyDefaultRate() {
    if (!this.video || !this.supportsPlaybackRate()) return false;
    this.holdSpeedOriginalRate = null;
    this.isLongPressingSpeed = false;
    return this.writePlaybackRate(this.getDefaultRate());
  }

  applyRememberedRate() {
    if (!this.video || !this.supportsPlaybackRate() || this.isLongPressingSpeed) return false;
    const rem = this.getRememberedRate();
    return rem !== null && this.writePlaybackRate(rem);
  }

  restoreRememberedRate(duration = 800) { return this.rateMemory.restore(duration); }

  adjustRate(delta) {
    if (!this.video || !this.supportsPlaybackRate()) return false;
    const def = this.getDefaultRate();
    const prev = this.getCurrentRate();
    const next = this.normalizeRate(prev + delta);
    if (!sameNum(prev, next)) this.lastRate = prev;
    if (!sameNum(next, def)) this.recalledRate = next;
    return this.setPlaybackRate(next, `${this.ctx.MSG.speedRate}%sx`, { persist: true });
  }

  resetOrRestoreRate() {
    if (!this.video || !this.supportsPlaybackRate()) return false;
    const def = this.getDefaultRate();
    const cur = this.getCurrentRate();
    if (!sameNum(cur, def)) {
      this.recalledRate = cur;
      this.lastRate = cur;
      return this.setPlaybackRate(def, `${this.ctx.MSG.speedRate}%sx`, { persist: true });
    }
    const target = (this.recalledRate && !sameNum(this.recalledRate, def))
      ? this.recalledRate
      : ((this.lastRate && !sameNum(this.lastRate, def)) ? this.lastRate : def);
    if (!sameNum(target, cur)) this.lastRate = cur;
    return this.setPlaybackRate(target, `${this.ctx.MSG.speedRate}%sx`, { persist: true });
  }

  togglePresetRate(targetRate) {
    if (!this.video || !this.supportsPlaybackRate()) return false;
    const def = this.getDefaultRate();
    const cur = this.getCurrentRate();
    const wanted = this.normalizeRate(targetRate);
    if (sameNum(cur, wanted)) {
      const fallback = (this.lastRate && !sameNum(this.lastRate, cur))
        ? this.lastRate
        : (sameNum(cur, def) && this.recalledRate && !sameNum(this.recalledRate, cur) ? this.recalledRate : cur);
      if (!sameNum(fallback, cur)) {
        this.lastRate = cur;
        if (!sameNum(fallback, def)) this.recalledRate = fallback;
        return this.setPlaybackRate(fallback, this.ctx.MSG.speedReset || `${this.ctx.MSG.speedRate}%sx`, { persist: true });
      }
      return this.setPlaybackRate(cur, `${this.ctx.MSG.speedRate}%sx`, { persist: true });
    }
    this.lastRate = cur;
    if (!sameNum(wanted, def)) this.recalledRate = wanted;
    else if (!sameNum(cur, def)) this.recalledRate = cur;
    return this.setPlaybackRate(wanted, `${this.ctx.MSG.speedRate}%sx`, { persist: true });
  }

  isInsideShellPath(path) {
    const shell = this.shell || this.video;
    return path.some(n => n === this.video || n === shell || containsDeep(shell, n));
  }

  isRateControlGesture(ev) {
    const path = eventPath(ev);
    if (!this.isInsideShellPath(path)) return false;
    if (this.video?.controls && path.includes(this.video)) return true;
    return path.some(n => {
      if (!n || n.nodeType !== 1) return false;
      if (RATE_META_RE.test(nodeMetaText(n)) || n.matches?.('[role="menuitem"], [role="menuitemradio"], [role="option"]')) return true;
      const t = typeof n.textContent === 'string' ? n.textContent.trim() : '';
      return !!(t && t.length <= 20 && RATE_TEXT_RE.test(t));
    });
  }

  // ---- Volume & Boost ----

  shouldRememberVolume() { return this.ctx.GM.getValue('rememberVolume', true) !== false; }
  volumeStorageKey() { return `volumeLevel:${this.ctx.domain || this.ctx.host || 'global'}`; }

  getRememberedVolume() {
    if (!this.shouldRememberVolume()) return null;
    const raw = this.ctx.GM.getValue(this.volumeStorageKey(), null);
    const n = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
    return Number.isFinite(n) ? +clamp(n, 0, this.getVolumeLimitRatio()).toFixed(2) : null;
  }

  rememberVolume(v) {
    if (this.shouldRememberVolume()) this.ctx.GM.setValue(this.volumeStorageKey(), +clamp(Number(v) || 0, 0, this.getVolumeLimitRatio()).toFixed(2));
  }

  getVolumeLevel() {
    if (this.boostedLevel > 1) return +this.boostedLevel.toFixed(2);
    const v = Number(this.video?.volume);
    return Number.isFinite(v) ? +clamp(v, 0, 1).toFixed(2) : 0;
  }

  canBoostMediaSource() { return canBoostMediaSource(this.ctx, this.video); }

  applyVolumeBoost(gain) {
    const wanted = Number.isFinite(gain) && gain > 1.001 ? gain : 1;
    if (typeof this.adapter?.applyVolumeBoost === 'function') {
      try {
        const res = this.adapter.applyVolumeBoost(this, wanted);
        if (res && typeof res === 'object') {
          if (res.boosted) {
            this.boostedLevel = wanted;
            this.pendingBoostLevel = this.boostNoticeReason = null;
          } else {
            this.pendingBoostLevel = this.boostedLevel = null;
          }
          return res;
        }
      } catch {}
    }
    if (wanted === 1) { this.dropVolumeBoost(); return { boosted: false, pending: false }; }
    if (!hasKnownMediaSource(this.video)) { this.pendingBoostLevel = wanted; this.boostedLevel = null; return { boosted: false, pending: true }; }
    if (!this.canBoostMediaSource()) { this.dropVolumeBoost(); return { boosted: false, refused: 'cross-origin' }; }
    if (!canUseAudioBoost(this.ctx?.win, this.userActivated)) { this.pendingBoostLevel = wanted; this.boostedLevel = null; return { boosted: false, pending: true }; }
    const boost = this.volumeBoost || (this.volumeBoost = getVolumeBoost(this.ctx?.win, this.video));
    if (!boost?.ensure()) { this.pendingBoostLevel = this.boostedLevel = null; return { boosted: false, refused: boost?.reason || 'unsupported' }; }
    boost.setGain(wanted);
    boost.resume();
    this.boostedLevel = wanted;
    this.pendingBoostLevel = this.boostNoticeReason = null;
    return { boosted: true };
  }

  showBoostRefusal(mediaVol, reason) {
    const MSG = this.ctx.MSG;
    const pct = Math.round(mediaVol * 100);
    if (this.boostNoticeReason !== reason) {
      this.boostNoticeReason = reason;
      try { console.info('[H5VE] volume boost unavailable:', reason, '| src:', this.video?.currentSrc || this.video?.src || '(empty)'); } catch {}
      const detail = { 'cross-origin': MSG.volumeBoostCrossOrigin, unsupported: MSG.volumeBoostUnsupported, context: MSG.volumeBoostContextFailed }[reason] || MSG.volumeBoostGraphFailed;
      if (detail) return this.showTip(detail.replace('%s', pct));
    }
    this.showTip((MSG.volumeBoostBlocked || MSG.volume).replace('%s', pct));
  }

  flushPendingBoost() {
    return !!(this.pendingBoostLevel > 1 && canUseAudioBoost(this.ctx?.win, this.userActivated) && this.applyVolumeBoost(this.pendingBoostLevel).boosted);
  }

  dropVolumeBoost() {
    this.pendingBoostLevel = this.boostedLevel = null;
    try { this.adapter?.applyVolumeBoost?.(this, 1); } catch {}
    this.volumeBoost?.reset();
  }

  applyVolumeLimit() {
    const lim = this.getVolumeLimitRatio();
    return this.getVolumeLevel() > lim + 0.004 && this.setVolume(lim, { persist: true });
  }

  setVolume(value, { persist = false, unmute = false, showTip = false } = {}) {
    if (!this.video) return false;
    const target = +clamp(Number(value) || 0, 0, this.getVolumeLimitRatio()).toFixed(2);
    const mediaVol = Math.min(target, 1);
    this.volumeMemory.ignoreFor(80);
    if (unmute && mediaVol > 0) this.video.muted = false;
    this.video.volume = mediaVol;
    const boost = this.applyVolumeBoost(target > 1 ? target : 1);
    try { this.adapter?.syncVolume?.(this, { volume: mediaVol, unmute, boost: target > 1 ? target : 1, persist }); } catch {}
    if (persist) this.rememberVolume(boost.refused ? mediaVol : target);
    if (showTip) {
      if (boost.boosted) this.showTip((this.ctx.MSG.volumeBoost || this.ctx.MSG.volume).replace('%s', Math.round(target * 100)));
      else if (boost.refused) this.showBoostRefusal(mediaVol, boost.refused);
      else this.showTip(this.ctx.MSG.volume.replace('%s', Math.round(mediaVol * 100)));
    }
    return true;
  }

  adjustVolume(delta) {
    if (this.video) this.setVolume(+clamp(this.getVolumeLevel() + delta, 0, this.getVolumeLimitRatio()).toFixed(2), { persist: true, unmute: true, showTip: true });
  }

  toggleMute() {
    if (!this.video) return false;
    this.volumeMemory.ignoreFor(80);
    const nextMuted = !(this.adapter?.isMuted ? this.adapter.isMuted(this) : this.video.muted);
    this.video.muted = nextMuted;
    if (!nextMuted && this.pendingBoostLevel > 1) this.flushPendingBoost();
    try { this.adapter?.syncMute?.(this, nextMuted); } catch {}
    try { this.adapter?.syncVolume?.(this, { volume: this.video.volume, unmute: !nextMuted }); } catch {}
    this.showTip(nextMuted ? this.ctx.MSG.muted : this.ctx.MSG.unmuted);
    return true;
  }

  applyRememberedVolume() {
    const rem = this.getRememberedVolume();
    if (rem === null) return false;
    const unmute = this.adapter?.shouldUnmuteOnRestore?.(this, rem) === true;
    return this.setVolume(rem, { unmute });
  }

  restoreRememberedVolume(duration = 800) { return this.volumeMemory.restore(duration); }

  isVolumeControlGesture(ev) {
    const path = eventPath(ev);
    if (!this.isInsideShellPath(path)) return false;
    const code = getKeyCode(ev);
    if (ev.type === 'keydown' && (code === 38 || code === 40)) return true;
    if (this.video?.controls && path.includes(this.video)) return true;
    return path.some(n => n?.nodeType === 1 && (n.matches?.('input[type="range"], [role="slider"]') || VOL_META_RE.test(nodeMetaText(n))));
  }

  // ---- Shell & controls ----

  updateShell() {
    if (this.fullPage?._isFull) { this.resolveButtons(); return this.shell; }
    const owns = n => !!n && (n === this.video || containsDeep(n, this.video));
    let adapterShell = null;
    try { adapterShell = this.adapter?.getShell?.(this.video, this.ctx) || null; } catch {}
    if (!owns(adapterShell)) adapterShell = null;

    const cfgShell = this.ctx.config.selectors.shell;
    let selShell = null;
    if (typeof cfgShell === 'function') {
      try { selShell = cfgShell(this.video, this.ctx) || null; } catch {}
    } else if (cfgShell) {
      try {
        const list = this.ctx.queryAll(cfgShell);
        selShell = list.find(owns) || list[0] || this.ctx.query(cfgShell);
      } catch {}
    }
    if (!owns(selShell)) selShell = null;

    const builtIn = findBuiltInShell(this.video);
    const strictBuiltIn = builtIn?.matches?.('.dplayer, .art-video-player, .video-js') ? builtIn : null;

    const nextShell = adapterShell || strictBuiltIn || selShell || builtIn ||
      (!this.ctx.isTop ? (this.ctx.doc.body || this.ctx.doc.documentElement) : FullPage.getPlayerContainer(this.ctx, this.video));

    if (this.shell === nextShell && this.fullPage && this.fullScreen) {
      this.resolveButtons();
      if (this.rotator.getAngle()) this.rotator.sync();
      return this.shell;
    }
    this.fullPage?.destroy();
    this.shell = nextShell;
    this.buttons = {};
    this.fullPage = new FullPage(this.ctx, this.shell, () => this.video,
      this.adapter?.isFixedShell?.(this.shell, this.video, this.ctx) ? { fixedMode: true } : {});
    this.fullScreen = new FullScreen(this.ctx, this.shell || this.video, () => this.video);
    this.resolveButtons();
    if (this.rotator.getAngle()) this.rotator.sync();
    return this.shell;
  }

  resolveButton(name) {
    const sel = this.ctx.config.selectors[name];
    if (!sel) return (this.buttons[name] = null);
    const valid = el => !!(el && (el.offsetWidth > 1 || el.getBoundingClientRect?.().width > 1));
    const cur = this.buttons[name];
    if (valid(cur) || valid(cur?.nextElementSibling)) return cur;
    let next = null;
    try { if (this.shell?.matches?.(sel)) next = this.shell; } catch {}
    return (this.buttons[name] = next || this.ctx.query(sel, this.shell) || this.ctx.query(sel));
  }

  resolveButtons() { for (const name of ['webFullscreen', 'fullscreen', 'next', 'play']) this.resolveButton(name); }

  callControl(name, arg) {
    const ctrl = this.ctx.config.controls[name];
    if (typeof ctrl === 'function') { try { return ctrl(this, this.ctx, arg) !== false; } catch { return false; } }
    if (typeof ctrl === 'string') { doClick(this.ctx.doc, ctrl); return true; }
    return false;
  }

  clickButton(name) {
    const btn = this.resolveButton(name);
    if (!btn) return false;
    clickDualButton(this.ctx.doc, this.ctx.win, btn);
    return true;
  }

  showTip(msg) { this.tip.show(this.video, this.shell, msg); }

  // ---- Playback, Seek, Hold, Rotation, Fullscreen, Tools ----

  playPause() {
    this.seeker.cancel();
    if (this.cache.cached) this.finishCache(true);
    if (this.isLongPressingSpeed) this.endHoldSpeed();
    if (!(this.callControl('play') || this.clickButton('play'))) {
      if (this.video.paused) {
        const triggerPlayBtn = () => {
          if (!this.video?.paused) return;
          const btn = findVisiblePlayTrigger(this.ctx.win, this.shell, this.video);
          if (btn) doClick(this.ctx.doc, btn);
        };
        if (!hasVideoSource(this.video)) {
          triggerPlayBtn();
        } else {
          try {
            const p = this.video.play?.();
            if (p?.catch) {
              p.catch(err => {
                // Only fall back to clicking a play trigger when media has no loaded source;
                // never re-click on AbortError (caused by rapid pause or another extension).
                if (err?.name === 'NotSupportedError') triggerPlayBtn();
              });
            }
          } catch {
            triggerPlayBtn();
          }
        }
      } else {
        this.video.pause?.();
      }
    }
  }

  seek(seconds) {
    if (!this.canSeek()) return;
    const amount = Number(seconds);
    if (!Number.isFinite(amount) || amount === 0 || !this.seeker.seekTo(Math.max(0, this.video.currentTime + amount))) return;
    this.showTip((amount >= 0 ? this.ctx.MSG.forward : this.ctx.MSG.rewind).replace('%s', Math.abs(amount)));
  }

  seekForward() { return this.seek(this.getSeekSeconds(false, 1)); }
  hasPendingSeek() { return this.seeker.hasPending(); }

  seekToPercent(percent) {
    if (!this.video || this.isForcedLive() || percent == null || (typeof percent === 'string' && !percent.trim())) return false;
    const p = Number(percent);
    const dur = Number(this.video.duration);
    if (!Number.isFinite(p) || !Number.isFinite(dur) || dur <= 0) return false;
    const clamped = clamp(p, 0, 100);
    if (!this.seeker.seekTo(clamp(dur * clamped / 100, 0, dur))) return false;
    const disp = Number.isInteger(clamped) ? String(clamped) : String(+clamped.toFixed(2));
    this.showTip((this.ctx.MSG.seekPercent || 'Seek to %s%').replace('%s', disp));
    return true;
  }

  stepFrame(delta, tip) {
    if (!this.canSeek()) return;
    this.seeker.cancel();
    this.video.currentTime = Math.max(0, this.video.currentTime + delta);
    this.video.pause();
    this.showTip(tip);
  }

  previousFrame() { this.stepFrame(-0.03, this.ctx.MSG.prevFrame); }
  nextFrame() { this.stepFrame(0.03, this.ctx.MSG.nextFrame); }

  beginHoldSpeed() {
    if (!this.video) return false;
    if (this.supportsPlaybackRate()) this.holdSpeedOriginalRate = this.getCurrentRate();
    return true;
  }

  armHoldSpeed(rate) {
    if (!this.video || this.isLongPressingSpeed) return false;
    if (!this.supportsPlaybackRate()) return this.seekForward() !== false;
    if (this.holdSpeedOriginalRate === null) this.holdSpeedOriginalRate = this.getCurrentRate();
    const num = Number(rate);
    const target = this.normalizeRate(
      Number.isFinite(num) && num > 0 ? num : getSetting(this.ctx.GM, 'longPressRate')
    );
    this.isLongPressingSpeed = true;
    try { this.adapter?.syncRate?.(this, target); } catch {}
    try { this.video.playbackRate = target; } catch { this.isLongPressingSpeed = false; return false; }
    let resumed = false;
    if (this.video.paused && !this.video.ended) {
      try { this.callControl('play'); } catch {}
      if (this.video.paused) { try { this.video.play?.()?.catch?.(() => {}); } catch {} }
      resumed = true;
    }
    this.showTip(`${this.ctx.MSG.longPressSpeedRate}${target}x${resumed ? (this.ctx.MSG.longPressAutoplay || '') : ''}`);
    return true;
  }

  endHoldSpeed() {
    const orig = this.holdSpeedOriginalRate;
    this.holdSpeedOriginalRate = null;
    if (!this.video || !this.isLongPressingSpeed) { this.isLongPressingSpeed = false; return false; }
    this.isLongPressingSpeed = false;
    this.rateMemory.ignoreFor(80);
    const rest = this.normalizeRate(Number(orig) || this.getDefaultRate());
    try { this.adapter?.syncRate?.(this, rest); } catch {}
    try { this.video.playbackRate = rest; } catch {}
    this.showTip(this.ctx.MSG.speedReset.replace('%s', this.video.playbackRate));
    return true;
  }

  resetTemporarySpeed() { this.endHoldSpeed(); }

  rotateVideo(delta, opts = {}) {
    if (!this.video) return false;
    const angle = this.rotator.rotate(delta, opts);
    if (angle === false) { this.showTip(this.ctx.MSG.rotateUnavailable); return false; }
    this.ctx._pageRotation = angle ? { href: String(this.ctx.loc?.href || this.ctx._lastHref || ''), angle } : null;
    return angle;
  }

  getRotation() { return this.rotator.getAngle(); }

  isWebFullscreen() {
    try { if (this.adapter?.isWebFullscreen?.(this, this.ctx) === true) return true; } catch {}
    if (this.fullPage?._isFull) return true;
    const body = this.ctx.doc.body || this.ctx.doc.documentElement;
    return body.classList.contains('gm-fp-body') || (!this.fullScreen?.isFull() && FullPage.isFull(this.ctx, this.shell || this.video));
  }

  toggleFullscreen() {
    this.updateShell();
    if (!(this.callControl('fullscreen') || this.clickButton('fullscreen'))) this.fullScreen.toggle();
  }

  toggleWebFullscreen() {
    if (!this.ctx.isTop) return this.ctx.win.top.postMessage({ id: 'h5ve:toggle-iframe-web-fullscreen' }, '*');
    this.updateShell();
    if (!(this.callControl('webFullscreen') || this.clickButton('webFullscreen'))) this.fullPage.toggle();
  }

  fullscreenAction(ev) {
    if (ev?.button === 1 && isLinkActivationTarget(ev) && !this.shouldOverrideMiddleLinkActivation(ev)) return false;
    return this.toggleFullscreen();
  }

  webFullscreenAction(ev) {
    if (ev?.button === 1 && isLinkActivationTarget(ev) && !this.shouldOverrideMiddleLinkActivation(ev)) return false;
    return this.toggleWebFullscreen();
  }

  exitFullscreenOrWebFullscreen() {
    if (this.fullScreen?.isFull()) {
      if (!(this.callControl('fullscreen') || this.clickButton('fullscreen'))) this.fullScreen.exit();
      return;
    }
    if (!this.ctx.isTop) return this.ctx.win.top.postMessage({ id: 'h5ve:is-iframe-web-fullscreen' }, '*');
    if (this.isWebFullscreen()) {
      if (!(this.callControl('webFullscreen', { exit: true }) || this.clickButton('webFullscreen'))) this.fullPage.exit();
    }
  }

  togglePip() {
    if (this.callControl('pip')) return;
    if (!this.video?.requestPictureInPicture) return;
    if (!this.ctx.doc.pictureInPictureElement) {
      this.video.requestPictureInPicture().catch(err => alert(this.ctx.MSG.cantOpenPIP + err));
    } else {
      this.ctx.doc.exitPictureInPicture().catch(err => alert(this.ctx.MSG.cantExitPIP + err));
    }
  }

  screenshot() {
    return captureVideoScreenshot(this);
  }

  checkCacheProgress() {
    const buf = this.video.buffered;
    if (!buf.length) return false;
    this.cache.bufferedEnd = buf.end(buf.length - 1);
    return this.cache.mode
      ? this.cache.bufferedEnd > this.video.duration - 55
      : buf.start(0) >= this.cache.playPos || this.cache.bufferedEnd > this.video.duration - 55;
  }

  onCacheProgress() {
    if (!this.cache.cached) return;
    if (this.checkCacheProgress()) this.finishCache();
    else { this.video.currentTime = this.cache.bufferedEnd; this.video.pause(); }
  }

  startCache() {
    if (this.isForcedLive() || !this.video || !this.hasFiniteDuration() || !confirm(this.ctx.MSG.cacheConfirm)) return;
    this.seeker.cancel();
    this.cache.mode = this.cache.cached = true;
    this.video.pause();
    this.cache.playPos = this.video.currentTime;
    this.video.addEventListener('canplaythrough', this.cache.onCache);
    this.video.addEventListener('play', this.cache.onPlay, true);
    this.checkCacheProgress();
    this.video.currentTime = this.cache.bufferedEnd;
    this.showTip(this.ctx.MSG.cacheStart);
  }

  finishCache(silent = false) {
    if (!this.cache.cached) return;
    this.video.removeEventListener('canplaythrough', this.cache.onCache);
    this.video.removeEventListener('play', this.cache.onPlay, true);
    this.video.currentTime = this.cache.playPos;
    this.cache.cached = false;
    setTimeout(() => this.video.pause(), 33);
    if (!silent) this.showTip(this.ctx.MSG.cacheEnd);
  }

  toggleCache() { this.cache.cached ? this.finishCache() : this.startCache(); }

  playNext() {
    if (!this.ctx.isTop) return this.ctx.win.top.postMessage({ id: 'h5ve:play-next' }, '*');
    const scoped = this.ctx.config.flags?.scopedNextControl === true || this.adapter?.flags?.scopedNextControl === true;
    if (this.callControl('next') || scoped || this.clickButton('next')) return;
    if (this.ctx.config.isNumURL) goNextByNumberedUrl(this.ctx.loc);
  }

  isEventInPlayer(ev) {
    const path = eventPath(ev);
    if (path.includes(this.video)) return true;
    const shell = this.shell;
    if (shell && shell !== this.ctx.doc.body && shell !== this.ctx.doc.documentElement &&
      path.some(n => n?.nodeType === 1 && containsDeep(shell, n))) return true;
    try {
      if (this.adapter?.isEventInPlayer?.(ev, this) === true) return true;
    } catch {}
    return false;
  }

  isEventOnVideoSurface(ev) {
    if (!this.video) return false;
    if (eventPath(ev).includes(this.video)) return true;
    const r = this.video.getBoundingClientRect?.();
    return !!(r && ev.clientX != null && ev.clientY != null && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom);
  }

  shouldOverrideMiddleLinkActivation(ev) {
    if (!this.ctx?.config?.flags?.middleClickVideoOverridesLink || !this.video) return false;
    if (eventPath(ev).includes(this.video)) return true;
    const t = ev?.target;
    if (!t || t.nodeType !== 1) return false;
    try { if (t.matches?.(LINK_SELECTOR) || t.closest?.(INTERACTIVE_SELECTOR)) return false; } catch { return false; }
    const box = t.getBoundingClientRect?.();
    const pic = this.video.getBoundingClientRect?.();
    return !!(box && pic && pic.width >= 2 && pic.height >= 2 &&
      Math.abs(box.left - pic.left) <= 2 && Math.abs(box.top - pic.top) <= 2 &&
      Math.abs(box.width - pic.width) <= 2 && Math.abs(box.height - pic.height) <= 2);
  }

  isVisible() {
    const pipWin = this.ctx.win?.documentPictureInPicture?.window;
    const pipDoc = pipWin && !pipWin.closed ? pipWin.document : null;
    const inPip = !!(pipDoc && this.video?.ownerDocument === pipDoc);
    const win = inPip ? pipWin : this.ctx.win;
    const doc = inPip ? pipDoc : this.ctx.doc;
    return isVisibleEnough(win, doc, this.video) && isVideoRendered(win, doc, this.video);
  }

  isConnected() {
    if (!this.video) return false;
    if (this.video.isConnected) return true;
    const root = this.video.getRootNode?.();
    const pipWin = this.ctx?.win?.documentPictureInPicture?.window;
    const pipDoc = pipWin && !pipWin.closed ? pipWin.document : null;
    return root === this.ctx.doc || (!!pipDoc && root === pipDoc) || !!root?.host?.isConnected;
  }

  destroy() {
    this.seeker.cancel();
    this.finishCache(true);
    this.resetTemporarySpeed();
    this.rotator.reset();
    this.dropVolumeBoost();
    for (const fn of this.cleanups.splice(0)) { try { fn(); } catch {} }
    if (this.tip?.activeVideo === this.video) this.tip.clear();
    this.fullPage?.destroy();
    if (this.ctx.currentSession === this) this.ctx.currentSession = null;
  }
}
