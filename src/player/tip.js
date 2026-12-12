import { climbUp, closest, containsDeep, getStyle } from '../core/dom.js';

const MAX_TIP_ITEMS = 5;
const TIP_DURATION = 1500;
const TIP_LEAVE_MS = 240;
const BASE_BOTTOM = 16;
const BAR_GAP = 10;
const NATIVE_CONTROLS_BOTTOM = 64;
const NATIVE_CONTROLS_IDLE_MS = 2600;
const TRACK_POLL_MS = 120;
const MAX_WRAPPER_SCAN = 160;
const VISUAL_LEAF_TAGS = new Set(['SVG', 'PATH', 'CANVAS', 'IMG', 'INPUT', 'BUTTON', 'PROGRESS', 'METER']);
const CLIP_HIDDEN_RE = /inset\(\s*100%|circle\(\s*0(?:px|%|rem|em)?(?:\s|\))|polygon\(\s*0(?:px|%)?\s+0(?:px|%)?\s*,\s*0(?:px|%)?\s+0(?:px|%)?|rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/i;
const DIRECT_SLIDER_SEL = 'input[type="range"], [role="slider"], media-time-slider';
const TRACK_ATTRS = ['class', 'style', 'hidden', 'data-ctrl-hidden', 'data-visible', 'data-controls', 'data-state'];

const TIP_CSS = `
.h5-video-tip-stack {
  position: absolute !important;
  left: 16px !important;
  bottom: ${BASE_BOTTOM}px !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  gap: 6px !important;
  max-width: calc(100% - 32px) !important;
  z-index: 2147483647 !important;
  pointer-events: none !important;
  transition: bottom 0.16s ease-out !important;
}
.h5-video-tip-item {
  display: inline-block !important;
  max-width: 100% !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  white-space: nowrap !important;
  background: rgba(20, 22, 26, 0.84) !important;
  backdrop-filter: blur(8px) !important;
  -webkit-backdrop-filter: blur(8px) !important;
  color: #fff !important;
  border: 1px solid rgba(255, 255, 255, 0.14) !important;
  border-radius: 6px !important;
  padding: 5px 11px !important;
  font-size: 12.5px !important;
  font-weight: 500 !important;
  line-height: 1.35 !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.32) !important;
  opacity: 0 !important;
  transform: translateY(8px) !important;
  transition: opacity 0.22s ease, transform 0.22s ease !important;
}
.h5-video-tip-item.show {
  opacity: 1 !important;
  transform: translateY(0) !important;
}
.h5-video-tip-item.is-leaving {
  opacity: 0 !important;
  transform: translateY(-10px) !important;
}
`;

const PLAYER_LAYER_SELECTOR = '#movie_player, .html5-video-player, .html5-video-container, .dplayer, .art-video-player, .video-js';
const PROGRESS_BAR_SELECTOR = [
  '.ytp-chrome-bottom',
  '.ytp-progress-bar-container',
  '.bpx-player-control-wrap',
  '.bpx-player-control-top',
  '.bpx-player-control-bottom',
  '.bpx-player-progress-wrap',
  '.vjs-control-bar',
  '.dplayer-controller',
  '.art-bottom',
  '.xgplayer-controls',
  '.plyr__controls',
  '.jw-controlbar',
  '.fp-controls',
  '.fluid_controls_container',
  '.vds-controls-group',
  'media-time-slider',
  '.txp_bottom',
  '.txp_progress',
  '[role="slider"]',
  'input[type="range"]',
  '[class*="control-bar" i]',
  '[class*="controlbar" i]',
  '[class*="controls-bar" i]',
  '[class*="progress-bar" i]',
  '[class*="progress_bar" i]',
  '[class*="seekbar" i]',
  '[class*="seek-bar" i]',
  '[class*="bottom-bar" i]',
  '[class*="player-bar" i]',
  '[class*="player-controls" i]'
].join(', ');

const styledDocs = new WeakSet();

const readRect = el => {
  try {
    const r = el?.getBoundingClientRect?.();
    if (r && Number.isFinite(r.width) && Number.isFinite(r.height)) return r;
  } catch {}
  return null;
};

const readStyle = (win, el, camel, kebab) => {
  if (!el) return '';
  try {
    const cs = win?.getComputedStyle?.(el);
    if (cs) {
      const val = cs.getPropertyValue?.(kebab);
      if (val !== undefined && val !== null && val !== '') return String(val);
      const direct = cs[camel];
      if (direct !== undefined && direct !== null && direct !== '') return String(direct);
    }
  } catch {}
  const inline = el.style?.[camel];
  return inline !== undefined && inline !== null && inline !== '' ? String(inline) : '';
};

const parseOpacity = raw => {
  if (raw === '' || raw === null || raw === undefined) return 1;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 1;
};

const isTransparentColor = raw => {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'initial' || s === 'inherit' || s === 'unset') return true;
  const m = s.match(/^(?:rgba?|hsla?)\(([^)]+)\)$/);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length >= 4) {
      const a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
      if (Number.isFinite(a) && a <= 0.02) return true;
    }
  }
  return false;
};

const isClippedHidden = (win, el) => {
  const cp = readStyle(win, el, 'clipPath', 'clip-path');
  if (cp && cp !== 'none' && CLIP_HIDDEN_RE.test(cp)) return true;
  const clip = readStyle(win, el, 'clip', 'clip');
  return !!(clip && clip !== 'auto' && CLIP_HIDDEN_RE.test(clip));
};

const getElementChildren = el => {
  if (!el) return [];
  if (el.children?.length) return Array.from(el.children);
  const out = [];
  for (const ch of el.childNodes || []) if (ch?.nodeType === 1) out.push(ch);
  return out;
};

const hasDirectText = el => {
  for (const ch of el?.childNodes || []) {
    if (ch?.nodeType === 3 && String(ch.data || '').trim()) return true;
  }
  return false;
};

const hasVisibleBorder = (win, el) => {
  for (const [sC, sK, wC, wK, cC, cK] of [
    ['borderTopStyle', 'border-top-style', 'borderTopWidth', 'border-top-width', 'borderTopColor', 'border-top-color'],
    ['borderBottomStyle', 'border-bottom-style', 'borderBottomWidth', 'border-bottom-width', 'borderBottomColor', 'border-bottom-color']
  ]) {
    const st = readStyle(win, el, sC, sK);
    if (!st || st === 'none' || st === 'hidden') continue;
    const w = parseFloat(readStyle(win, el, wC, wK));
    if (Number.isFinite(w) && w > 0 && !isTransparentColor(readStyle(win, el, cC, cK))) return true;
  }
  return false;
};

const hasOwnVisualPaint = (win, el) => {
  if (!el || el.nodeType !== 1) return false;
  if (VISUAL_LEAF_TAGS.has(String(el.tagName || '').toUpperCase())) return true;
  if (hasDirectText(el)) return true;
  const bgImg = readStyle(win, el, 'backgroundImage', 'background-image');
  if (bgImg && bgImg !== 'none') return true;
  const bgColor = readStyle(win, el, 'backgroundColor', 'background-color');
  if (!isTransparentColor(bgColor)) return true;
  return hasVisibleBorder(win, el);
};

const clipByOverflow = (win, el, box) => {
  const ov = readStyle(win, el, 'overflow', 'overflow');
  const ovX = readStyle(win, el, 'overflowX', 'overflow-x');
  const ovY = readStyle(win, el, 'overflowY', 'overflow-y');
  const clipX = ov === 'hidden' || ov === 'clip' || ovX === 'hidden' || ovX === 'clip';
  const clipY = ov === 'hidden' || ov === 'clip' || ovY === 'hidden' || ovY === 'clip';
  if (!clipX && !clipY) return box;
  const cr = readRect(el);
  if (!cr) return box;
  const left = clipX ? Math.max(box.left, cr.left) : box.left;
  const right = clipX ? Math.min(box.right, cr.right) : box.right;
  const top = clipY ? Math.max(box.top, cr.top) : box.top;
  const bottom = clipY ? Math.min(box.bottom, cr.bottom) : box.bottom;
  if (right - left <= 1 || bottom - top <= 1) return null;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
};

const getEffectiveVisibleRect = (win, el, scope, doc) => {
  if (!el || el.nodeType !== 1 || el.isConnected === false || el.hidden) return null;
  const r = readRect(el);
  if (!r || r.width <= 1 || r.height <= 1) return null;

  let box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  let effectiveOpacity = 1;
  const body = doc?.body;
  const docEl = doc?.documentElement;

  for (let cur = el, depth = 0; cur && cur !== body && cur !== docEl && depth < 16; cur = climbUp(cur), depth++) {
    if (cur === scope) break;
    if (cur.nodeType !== 1) continue;
    if (cur.hidden) return null;
    const disp = readStyle(win, cur, 'display', 'display');
    const vis = readStyle(win, cur, 'visibility', 'visibility');
    if (disp === 'none' || vis === 'hidden' || vis === 'collapse') return null;
    effectiveOpacity *= parseOpacity(readStyle(win, cur, 'opacity', 'opacity'));
    if (effectiveOpacity <= 0.05) return null;
    if (isClippedHidden(win, cur)) return null;
    if (cur !== el) {
      box = clipByOverflow(win, cur, box);
      if (!box) return null;
    }
  }
  return { box, opacity: effectiveOpacity };
};

const resolveVisibleBarBounds = (win, el, scope, hostRect, doc) => {
  const selfInfo = getEffectiveVisibleRect(win, el, scope, doc);
  if (!selfInfo) return null;
  const selfBox = selfInfo.box;
  if (selfBox.top >= hostRect.bottom - 2 || selfBox.bottom <= hostRect.top) return null;

  const children = getElementChildren(el);
  const bgRaw = readStyle(win, el, 'backgroundColor', 'background-color');
  const hasComputedBg = bgRaw !== '';

  if (children.length === 0) {
    if (hasComputedBg && !hasOwnVisualPaint(win, el)) {
      let isSlider = false;
      try { isSlider = !!el.matches?.(DIRECT_SLIDER_SEL); } catch {}
      if (!isSlider) return null;
    }
    return selfBox;
  }

  if (hasOwnVisualPaint(win, el)) return selfBox;

  // Transparent layout wrapper (e.g. .bpx-player-control-wrap): aggregate actually visible descendants
  // in the lower band so hidden inner controls never leave an invisible shell propping the toast up.
  const bandTop = hostRect.top + hostRect.height * 0.55;
  const rootClip = clipByOverflow(win, el, selfBox) || selfBox;
  const queue = children.map(node => ({ node, opacity: selfInfo.opacity, clip: rootClip }));
  let scanned = 0;
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;
  let found = false;

  while (queue.length && scanned < MAX_WRAPPER_SCAN) {
    const { node, opacity, clip } = queue.shift();
    if (!node || node.nodeType !== 1 || node.isConnected === false || node.hidden) continue;
    scanned++;
    try { if (node.closest?.('.h5-video-tip-stack')) continue; } catch {}

    const disp = readStyle(win, node, 'display', 'display');
    const vis = readStyle(win, node, 'visibility', 'visibility');
    if (disp === 'none' || vis === 'hidden' || vis === 'collapse') continue;
    const nextOpacity = opacity * parseOpacity(readStyle(win, node, 'opacity', 'opacity'));
    if (nextOpacity <= 0.05 || isClippedHidden(win, node)) continue;

    const nr = readRect(node);
    if (!nr || nr.width <= 1 || nr.height <= 1) continue;
    const left = Math.max(nr.left, clip.left);
    const right = Math.min(nr.right, clip.right);
    const top = Math.max(nr.top, clip.top);
    const bottom = Math.min(nr.bottom, clip.bottom);
    if (right - left <= 1 || bottom - top <= 1) continue;

    const nodeChildren = getElementChildren(node);
    const nodeBgRaw = readStyle(win, node, 'backgroundColor', 'background-color');
    const painted = hasOwnVisualPaint(win, node) || (nodeChildren.length === 0 && nodeBgRaw === '');

    if (painted && top >= bandTop && top < hostRect.bottom - 2 && bottom <= hostRect.bottom + 12) {
      minLeft = Math.min(minLeft, left);
      minTop = Math.min(minTop, top);
      maxRight = Math.max(maxRight, right);
      maxBottom = Math.max(maxBottom, bottom);
      found = true;
    }

    if (nodeChildren.length && String(node.tagName || '').toUpperCase() !== 'SVG') {
      const nextClip = clipByOverflow(win, node, { left, top, right, bottom, width: right - left, height: bottom - top });
      if (!nextClip) continue;
      for (const ch of nodeChildren) queue.push({ node: ch, opacity: nextOpacity, clip: nextClip });
    }
  }

  if (!found) return null;
  return { left: minLeft, top: minTop, right: maxRight, bottom: maxBottom, width: maxRight - minLeft, height: maxBottom - minTop };
};

export class TipManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.entries = [];
    this.activeHost = null;
    this.activeVideo = null;
    this.activeShell = null;
    this.activeStack = null;
    this.lastBottom = null;
    this.trackObserver = null;
    this.trackTimer = null;
    this.trackCleanups = [];
    this.nativeActivity = new WeakMap();
  }

  injectStyle() {
    const doc = this.ctx.doc;
    if (doc && styledDocs.has(doc)) return;
    this.ctx.addStyle(TIP_CSS);
    if (doc) styledDocs.add(doc);
  }

  trackNativeControls(video) {
    if (!video?.addEventListener) return () => {};
    const onActive = () => {
      if (!video.controls) return;
      this.nativeActivity.set(video, { inside: true, activeUntil: Date.now() + NATIVE_CONTROLS_IDLE_MS });
      if (this.entries.length && this.activeVideo === video) this.syncBottomOffset();
    };
    const onLeave = () => {
      if (!video.controls) return;
      this.nativeActivity.set(video, { inside: false, activeUntil: 0 });
      if (this.entries.length && this.activeVideo === video) this.syncBottomOffset();
    };
    const onState = () => {
      if (this.entries.length && this.activeVideo === video) this.syncBottomOffset();
    };
    const activeEvents = ['pointermove', 'mousemove', 'pointerdown'];
    const leaveEvents = ['pointerleave', 'mouseleave'];
    const stateEvents = ['play', 'pause', 'ended'];
    for (const t of activeEvents) video.addEventListener(t, onActive, { passive: true });
    for (const t of leaveEvents) video.addEventListener(t, onLeave, { passive: true });
    for (const t of stateEvents) video.addEventListener(t, onState);
    return () => {
      for (const t of activeEvents) video.removeEventListener(t, onActive, { passive: true });
      for (const t of leaveEvents) video.removeEventListener(t, onLeave, { passive: true });
      for (const t of stateEvents) video.removeEventListener(t, onState);
    };
  }

  isNativeControlsVisible(video) {
    if (!video?.controls) return false;
    if (video.paused || video.ended) return true;
    if (this.ctx.doc?.activeElement === video) return true;
    const st = this.nativeActivity.get(video);
    return !!(st && st.inside && Date.now() < st.activeUntil);
  }

  resolveHost(video, shell) {
    const sel = this.ctx.config.selectors.tipHost;
    if (sel) {
      try { if (shell?.matches?.(sel)) return shell; } catch {}
      const near = closest(video, sel);
      if (near) return near;
      const scoped = shell?.querySelector?.(sel);
      if (scoped) return scoped;
      const global = this.ctx.query(sel);
      if (global) return global;
    }
    return video?.closest?.(PLAYER_LAYER_SELECTOR) || video?.parentNode || shell;
  }

  computeBottomOffset(host, video, shell) {
    let offset = BASE_BOTTOM;
    if (this.isNativeControlsVisible(video)) offset = Math.max(offset, NATIVE_CONTROLS_BOTTOM);

    const hostRect = readRect(host);
    if (!hostRect || hostRect.height <= 0 || hostRect.width <= 0) return offset;

    const scopes = [host];
    if (shell && shell !== host && shell !== this.ctx.doc?.body && shell !== this.ctx.doc?.documentElement) {
      scopes.push(shell);
    }

    const seen = new Set();
    const minBarWidth = Math.min(120, hostRect.width * 0.25);
    const maxBarHeight = Math.min(150, hostRect.height * 0.4);

    for (const scope of scopes) {
      let nodes = [];
      try { nodes = Array.from(scope?.querySelectorAll?.(PROGRESS_BAR_SELECTOR) || []); } catch {}
      for (const el of nodes) {
        if (!el || seen.has(el)) continue;
        seen.add(el);
        try { if (el.closest?.('.h5-video-tip-stack')) continue; } catch {}
        const r = resolveVisibleBarBounds(this.ctx.win, el, scope, hostRect, this.ctx.doc);
        if (!r || r.width < minBarWidth || r.height <= 0 || r.width < r.height * 1.5) continue;
        if (r.top < hostRect.top + hostRect.height * 0.55 || r.top >= hostRect.bottom - 2 || r.bottom > hostRect.bottom + 12) continue;
        const barHeight = hostRect.bottom - r.top;
        if (barHeight > 0 && barHeight <= maxBarHeight) {
          offset = Math.max(offset, Math.round(barHeight + BAR_GAP));
        }
      }
    }

    return Math.min(offset, Math.max(BASE_BOTTOM, Math.round(hostRect.height - 44)));
  }

  applyBottomOffset(stack, bottom) {
    if (!stack || (stack === this.activeStack && this.lastBottom === bottom)) return;
    if (stack.style?.setProperty) stack.style.setProperty('bottom', `${bottom}px`, 'important');
    else if (stack.style) stack.style.bottom = `${bottom}px`;
    this.lastBottom = bottom;
  }

  syncBottomOffset() {
    if (!this.entries.length || !this.activeHost || !this.activeStack) {
      this.stopTracking();
      return;
    }
    const bottom = this.computeBottomOffset(this.activeHost, this.activeVideo, this.activeShell);
    this.applyBottomOffset(this.activeStack, bottom);
  }

  startTracking(host, video, shell, stack) {
    if (this.activeHost === host && this.activeVideo === video && this.activeShell === shell && this.activeStack === stack && this.trackTimer) {
      return;
    }
    this.stopTracking();
    this.activeHost = host;
    this.activeVideo = video;
    this.activeShell = shell;
    this.activeStack = stack;

    const body = this.ctx.doc?.body;
    const docEl = this.ctx.doc?.documentElement;
    const observeRoot = (shell && shell !== body && shell !== docEl && containsDeep(shell, host)) ? shell : host;
    const MO = this.ctx.win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
    if (MO && observeRoot) {
      try {
        const obs = new MO(records => {
          if (records?.length && records.every(m => m.target === stack || containsDeep(stack, m.target))) return;
          this.syncBottomOffset();
        });
        obs.observe(observeRoot, { attributes: true, attributeFilter: TRACK_ATTRS, childList: true, subtree: true });
        this.trackObserver = obs;
      } catch {}
    }

    const onResize = () => this.syncBottomOffset();
    if (this.ctx.win?.addEventListener) {
      this.ctx.win.addEventListener('resize', onResize, { passive: true });
      this.trackCleanups.push(() => this.ctx.win.removeEventListener('resize', onResize, { passive: true }));
    }

    this.trackTimer = setInterval(() => this.syncBottomOffset(), TRACK_POLL_MS);
    this.trackTimer?.unref?.();
  }

  stopTracking() {
    try { this.trackObserver?.disconnect?.(); } catch {}
    this.trackObserver = null;
    clearInterval(this.trackTimer);
    this.trackTimer = null;
    for (const fn of this.trackCleanups.splice(0)) { try { fn(); } catch {} }
    this.activeVideo = this.activeShell = this.activeStack = null;
    this.lastBottom = null;
  }

  ensureStack(host) {
    let stack = host.querySelector?.('.h5-video-tip-stack');
    if (!stack) {
      stack = this.ctx.doc.createElement('div');
      stack.className = 'h5-video-tip-stack';
      host.appendChild(stack);
      const pos = getStyle(this.ctx.win, host, 'position');
      if (!this.ctx.config.flags?.preserveTipHostPosition && (!pos || pos === 'static')) {
        host.style.position = 'relative';
      }
    }
    return stack;
  }

  removeEntry(entry) {
    if (!entry) return;
    clearTimeout(entry.hideTimer);
    clearTimeout(entry.removeTimer);
    entry.hideTimer = entry.removeTimer = null;
    try { entry.el?.remove?.(); } catch {}
    const idx = this.entries.indexOf(entry);
    if (idx !== -1) this.entries.splice(idx, 1);
    if (!this.entries.length) {
      this.stopTracking();
      this.activeHost = null;
    }
  }

  dismiss(entry) {
    if (!entry || entry.leaving) return;
    entry.leaving = true;
    clearTimeout(entry.hideTimer);
    entry.hideTimer = null;
    entry.el?.classList?.remove('show');
    entry.el?.classList?.add('is-leaving');
    entry.removeTimer = setTimeout(() => this.removeEntry(entry), TIP_LEAVE_MS);
    entry.removeTimer?.unref?.();
  }

  show(video, shell, msg) {
    if (!msg || (!video && !shell)) return;
    const host = video ? this.resolveHost(video, shell) : shell;
    if (!host) return;
    this.injectStyle();

    if (this.activeHost && this.activeHost !== host) this.clear();
    const stack = this.ensureStack(host);

    const item = this.ctx.doc.createElement('div');
    item.className = 'h5-video-tip-item';
    item.textContent = msg;
    stack.appendChild(item);

    // Force layout flush in real browsers so the slide-in transition runs,
    // while keeping `.show` applied synchronously for tests.
    void item.offsetHeight;
    item.classList.add('show');

    const entry = { el: item, host, leaving: false, hideTimer: null, removeTimer: null };
    entry.hideTimer = setTimeout(() => this.dismiss(entry), TIP_DURATION);
    entry.hideTimer?.unref?.();
    this.entries.push(entry);

    this.startTracking(host, video, shell, stack);
    const bottom = this.computeBottomOffset(host, video, shell);
    this.applyBottomOffset(stack, bottom);

    // Keep at most MAX_TIP_ITEMS active entries; fade out oldest upward.
    const active = this.entries.filter(e => !e.leaving);
    while (active.length > MAX_TIP_ITEMS) {
      const oldest = active.shift();
      this.dismiss(oldest);
    }
    while (this.entries.length > MAX_TIP_ITEMS + 2) {
      this.removeEntry(this.entries[0]);
    }
  }

  clear() {
    for (const entry of this.entries.slice()) this.removeEntry(entry);
    this.stopTracking();
    this.activeHost = null;
  }
}

TipManager.MAX_ITEMS = MAX_TIP_ITEMS;
