import { MIN_VISIBLE_AREA, LINK_SELECTOR, climbUp, closest, eventPath, isVisibleEnough, nodeMetaText, viewArea } from './dom.js';
import { hasVideoSource, isAdVideo, isVideoRendered } from './player-detect.js';

const MEDIA_READY_EVENTS = ['loadedmetadata', 'loadeddata', 'canplay', 'play', 'playing', 'ended', 'emptied'];
const PREVIEW_RE = /(^|[\s_-])(preview|thumbnail|thumb|poster|teaser|hover|card|tile|feed|recommend|related|gallery|grid)([\s_-]|$)/i;
const PLAYER_RE = /(^|[\s_-])(player|dplayer|xgplayer|art-video-player|bpx-player|watch|theater|cinema)([\s_-]|$)/i;

export class VideoRegistry {
  constructor(ctx) {
    this.ctx = ctx;
    this.shadowRoots = ctx.shadowRoots || new Set();
    this.activeVideo = null;
    this.lastInteractedVideo = null;
    this._observers = new Map();
    this._timer = null;
    this._scheduled = 0;
    this._shadowDirty = true;
    this._lastShadowScanAt = 0;
    this._onChange = null;
    this._offUrl = null;
    this._onDocPipEnter = e => {
      const pipWin = e?.window || this.ctx.win?.documentPictureInPicture?.window;
      if (!pipWin || pipWin.closed) return;
      this.observeRoot(pipWin.document);
      pipWin.addEventListener?.('pagehide', () => this.scheduleScan(0), { once: true });
      this.scheduleScan(0);
    };
    this._onReady = () => this.scheduleScan(0);
    this._onPointerDown = ev => {
      this._recordInteraction(ev);
      if (!this.activeVideo || this.activeVideo.isConnected === false || this.lastInteractedVideo !== this.activeVideo) {
        this.scan();
      }
    };
    this._onClick = ev => {
      this._recordInteraction(ev);
      if (!this.activeVideo || this.activeVideo.isConnected === false || this.lastInteractedVideo !== this.activeVideo) {
        this.scheduleScan(40);
      }
    };
    this._onResume = () => {
      if (this.ctx.doc?.visibilityState !== 'hidden') this.scheduleScan(0);
    };
  }

  isMediaElement(node) {
    if (!node || node.nodeType !== 1) return false;
    if (String(node.tagName || '').toUpperCase() === 'VIDEO') return true;
    const mediaSel = this.ctx.config.selectors.media;
    if (!mediaSel) return false;
    try { return !!node.matches?.(mediaSel); } catch { return false; }
  }

  _recordInteraction(ev) {
    try {
      const path = eventPath(ev);
      const direct = path.find(n => this.isMediaElement(n));
      if (direct) { this.lastInteractedVideo = direct; return; }
      const x = Number(ev?.clientX);
      const y = Number(ev?.clientY);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      for (const v of this.collectVideos(false)) {
        const r = v.getBoundingClientRect?.();
        if (r && r.width > 8 && r.height > 8 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          if (isVideoRendered(this.ctx.win, this.ctx.doc, v)) {
            this.lastInteractedVideo = v;
            break;
          }
        }
      }
    } catch {}
  }

  _hasRelevantMutation(records) {
    if (!records?.length) return true;
    for (const m of records) {
      if (m.type === 'childList') {
        for (const n of m.addedNodes || []) {
          if (!n || n.nodeType !== 1) continue;
          const tag = String(n.tagName || '').toUpperCase();
          if (tag === 'VIDEO' || n.shadowRoot || tag.includes('-')) {
            this._shadowDirty = true;
            return true;
          }
          if (n.getElementsByTagName?.('video')?.length) return true;
          if (n.querySelector?.('*')) this._shadowDirty = true;
        }
        for (const n of m.removedNodes || []) {
          if (!n || n.nodeType !== 1) continue;
          if (n === this.activeVideo || (this.activeVideo && n.contains?.(this.activeVideo))) return true;
          if (this.isMediaElement(n)) return true;
        }
        continue;
      }
      if (m.type === 'attributes') {
        const t = m.target;
        if (!t || t.nodeType !== 1) continue;
        if (this.isMediaElement(t)) return true;
        if (m.attributeName === 'src') return true;
        if (this.activeVideo && (t === this.activeVideo || t.contains?.(this.activeVideo))) return true;
      }
    }
    return false;
  }

  observeRoot(root) {
    if (!root || this._observers.has(root)) return;
    const MO = this.ctx.win.MutationObserver || MutationObserver;
    const observer = new MO(records => {
      if (!this._hasRelevantMutation(records)) return;
      this.scheduleScan(120);
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style', 'class', 'hidden'] });
    this._observers.set(root, observer);
    for (const type of MEDIA_READY_EVENTS) root.addEventListener?.(type, this._onReady, true);
  }

  registerShadowRoot(root) {
    if (!root) return;
    this.shadowRoots.add(root);
    this.observeRoot(root);
  }

  collectOpenShadowRoots(root = this.ctx.doc.documentElement, seen = new Set()) {
    if (!root || seen.has(root)) return;
    seen.add(root);
    const visit = node => {
      if (!node?.shadowRoot) return;
      this.registerShadowRoot(node.shadowRoot);
      this.collectOpenShadowRoots(node.shadowRoot, seen);
    };
    visit(root);
    if (root.querySelectorAll) {
      for (const node of root.querySelectorAll('*')) visit(node);
    }
  }

  collectVideos(allowShadowCrawl = true) {
    const out = Array.from(this.ctx.doc.getElementsByTagName('video'));
    const mediaSel = this.ctx.config.selectors.media;
    if (mediaSel) {
      try { out.push(...this.ctx.doc.querySelectorAll(mediaSel)); } catch {}
    }
    const pipWin = this.ctx.win?.documentPictureInPicture?.window;
    const pipDoc = pipWin && !pipWin.closed ? pipWin.document : null;
    if (pipDoc && pipDoc !== this.ctx.doc) {
      try { out.push(...pipDoc.getElementsByTagName('video')); } catch {}
      if (mediaSel) {
        try { out.push(...pipDoc.querySelectorAll(mediaSel)); } catch {}
      }
    }
    // Avoid expensive `document.querySelectorAll('*')` shadow-DOM full tree crawls on every scan:
    // crawl only when DOM actually added shadow/custom elements OR no light-DOM video exists (throttled).
    if (allowShadowCrawl) {
      const now = Date.now();
      const shouldCrawl = !out.length
        ? (this._shadowDirty || now - this._lastShadowScanAt >= 2000)
        : (this._shadowDirty && now - this._lastShadowScanAt >= 1500);
      if (shouldCrawl) {
        this._shadowDirty = false;
        this._lastShadowScanAt = now;
        this.collectOpenShadowRoots();
      }
    }
    for (const root of this.shadowRoots) {
      if (root?.host && root.host.isConnected === false) {
        this.shadowRoots.delete(root);
        continue;
      }
      try {
        out.push(...root.querySelectorAll(mediaSel ? `video, ${mediaSel}` : 'video'));
      } catch {}
    }
    return out.length > 1 ? Array.from(new Set(out)) : out;
  }

  ancestorText(video, limit = 6) {
    const stop = this.ctx.doc.body || this.ctx.doc.documentElement;
    let text = '';
    for (let node = video, depth = 0; node && node !== stop && depth < limit; node = climbUp(node), depth++) {
      text += ' ' + nodeMetaText(node);
    }
    return text;
  }

  isPreviewVideo(video) {
    if (closest(video, LINK_SELECTOR) && !this.ctx.config.flags.middleClickVideoOverridesLink) return true;
    const text = this.ancestorText(video);
    if (!PREVIEW_RE.test(text) || PLAYER_RE.test(text)) return false;
    const area = viewArea(this.ctx.win, this.ctx.doc, video);
    const vp = (this.ctx.win.innerWidth || 0) * (this.ctx.win.innerHeight || 0);
    const small = vp > 0 && area > 0 && area < vp * 0.35;
    return small && !!(video.muted || video.defaultMuted || video.autoplay || video.loop || video.playsInline);
  }

  isIgnored(video) {
    if (!video) return true;
    if (this.ctx.activeAdapter?.isIgnoredVideo?.(video, this.ctx)) return true;
    return this.isPreviewVideo(video);
  }

  isCandidate(video) {
    if (!video || video.isConnected === false || this.isIgnored(video)) return false;
    const sel = this.ctx.config.selectors.video;
    if (sel && !video.matches?.(sel)) return false;
    const r = video.getBoundingClientRect?.() || { width: 0, height: 0 };
    return video.offsetWidth > 9 || r.width * r.height >= MIN_VISIBLE_AREA || video.readyState > 0;
  }

  score(video) {
    const pipWin = this.ctx.win?.documentPictureInPicture?.window;
    const pipDoc = pipWin && !pipWin.closed ? pipWin.document : null;
    const inDocPip = !!(pipDoc && video?.ownerDocument === pipDoc);
    const win = inDocPip ? pipWin : this.ctx.win;
    const doc = inDocPip ? pipDoc : this.ctx.doc;
    const isPip = inDocPip || video === this.ctx.doc.pictureInPictureElement;
    const area = viewArea(win, doc, video);
    if (this.ctx.config.smartVideo && !isPip) {
      if (area < MIN_VISIBLE_AREA || !isVideoRendered(win, doc, video)) return -1;
    }
    const playing = !video.paused && !video.ended;
    const ad = isAdVideo(video, this.ctx.doc);
    return area +
      (playing ? (ad ? 5e11 : 1e12) : 0) +
      (isPip ? 1e11 : 0) +
      (hasVideoSource(video) ? 1e8 : 0) +
      (!ad ? 1e7 : 0) +
      (video.readyState >= 2 ? 1e6 : 0) +
      (video === this.lastInteractedVideo ? 5e5 : 0) +
      (video.currentTime > 0 ? 1e4 : 0);
  }

  findActiveVideo() {
    const candidates = this.collectVideos().filter(v => this.isCandidate(v));
    if (!candidates.length) return null;
    if (!this.ctx.config.smartVideo) return candidates[0];
    let best = null;
    let bestScore = -1;
    for (const v of candidates) {
      const s = this.score(v);
      if (s > bestScore) {
        best = v;
        bestScore = s;
      }
    }
    return best;
  }

  getPinnedVideo() {
    const session = this.ctx.currentSession;
    if (!session?.video || !session.isConnected?.()) return null;
    const pendingSeek = session.hasPendingSeek?.() && session.isVisible?.();
    return session.isWebFullscreen?.() || pendingSeek ? session.video : null;
  }

  scheduleScan(delay = 80) {
    if (this._scheduled && delay > 0) return;
    clearTimeout(this._scheduled);
    this._scheduled = setTimeout(() => {
      this._scheduled = 0;
      this.scan();
    }, delay);
  }

  scan() {
    try {
      this.ctx.checkUrlChange?.();
      const pinned = this.getPinnedVideo();
      if (pinned) {
        this.activeVideo = pinned;
        return pinned;
      }
      const next = this.findActiveVideo();
      if (!next) {
        const pipWin = this.ctx.win?.documentPictureInPicture?.window;
        if (pipWin && !pipWin.closed && this.ctx.currentSession?.video === this.activeVideo) {
          return this.activeVideo;
        }
        if (this.activeVideo && this.activeVideo.isConnected === false && this.ctx.currentSession?.video === this.activeVideo) {
          try { this.ctx.currentSession.destroy?.(); } catch {}
        }
        this.activeVideo = null;
        return null;
      }
      if (next === this.activeVideo && (!this.ctx.currentSession || this.ctx.currentSession.video === next)) return next;
      if (this._onChange?.(next) === false) return null;
      this.activeVideo = next;
      this.ctx.debug('active video changed:', next);
      return next;
    } catch (err) {
      this.ctx.debug('video activation failed; will retry:', err);
      return null;
    } finally {
      this.ctx.bus?.emit?.('videoscan');
    }
  }

  start(onChange) {
    this._onChange = onChange;
    this.observeRoot(this.ctx.doc);
    this.ctx.win.addEventListener('pointerdown', this._onPointerDown, true);
    this.ctx.win.addEventListener('click', this._onClick, true);
    this.ctx.win.addEventListener('focus', this._onResume);
    this.ctx.doc.addEventListener?.('visibilitychange', this._onResume);
    this.ctx.win.documentPictureInPicture?.addEventListener?.('enter', this._onDocPipEnter);
    this._timer = setInterval(() => {
      if (this.ctx.doc?.visibilityState === 'hidden') return;
      this.scan();
    }, 1800);
    this._timer?.unref?.();
    this._offUrl = this.ctx.bus.on('urlchange', () => {
      this.activeVideo = null;
      this.lastInteractedVideo = null;
      this._shadowDirty = true;
      this.scheduleScan(990);
    });
    this.scheduleScan(0);
  }

  isActiveVisible() {
    return isVisibleEnough(this.ctx.win, this.ctx.doc, this.activeVideo) &&
      isVideoRendered(this.ctx.win, this.ctx.doc, this.activeVideo);
  }

  stop() {
    this.ctx.win.removeEventListener('pointerdown', this._onPointerDown, true);
    this.ctx.win.removeEventListener('click', this._onClick, true);
    this.ctx.win.removeEventListener('focus', this._onResume);
    this.ctx.doc.removeEventListener?.('visibilitychange', this._onResume);
    this.ctx.win.documentPictureInPicture?.removeEventListener?.('enter', this._onDocPipEnter);
    for (const [root, observer] of this._observers) {
      observer.disconnect();
      for (const type of MEDIA_READY_EVENTS) root.removeEventListener?.(type, this._onReady, true);
    }
    this._observers.clear();
    this._offUrl?.();
    clearInterval(this._timer);
    clearTimeout(this._scheduled);
    this._scheduled = 0;
  }
}
