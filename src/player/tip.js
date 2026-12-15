import { climbUp, closest, containsDeep, getStyle } from '../core/dom.js';

const MAX_TIP_ITEMS = 3;
const TIP_DURATION = 1500;
const TIP_LEAVE_MS = 300;
const FLIP_SNAP_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const ITEM_ENTER_CURVE = '0.34s cubic-bezier(0.18, 0.88, 0.28, 1)';
const ITEM_ENTER_FADE = '0.34s cubic-bezier(0.2, 0.9, 0.3, 1)';
const ITEM_LEAVE_CURVE = '0.28s cubic-bezier(0.4, 0, 0.8, 0.6)';
const BASE_BOTTOM = 16;
const BASE_LEFT = 16;
const BAR_GAP = 10;
const NATIVE_CONTROLS_BOTTOM = 64;
const NATIVE_CONTROLS_IDLE_MS = 2600;
const TRACK_POLL_MS = 140;
const SYNC_MIN_INTERVAL_MS = 64;
const CANDIDATE_CACHE_TTL_MS = 1200;
const MAX_WRAPPER_SCAN = 80;
const MAX_CANDIDATE_BARS = 24;
const VISUAL_LEAF_TAGS = new Set(['SVG', 'PATH', 'CANVAS', 'IMG', 'INPUT', 'BUTTON', 'PROGRESS', 'METER']);
const CLIP_HIDDEN_RE = /inset\(\s*100%|circle\(\s*0(?:px|%|rem|em)?(?:\s|\))|polygon\(\s*0(?:px|%)?\s+0(?:px|%)?\s*,\s*0(?:px|%)?\s+0(?:px|%)?|rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/i;
const DIRECT_SLIDER_SEL = 'input[type="range"], [role="slider"], media-time-slider, media-time-range';
const TRACK_ATTRS = [
  'class',
  'style',
  'hidden',
  'data-ctrl-hidden',
  'data-controls-hidden',
  'data-autohide',
  'data-inactive',
  'data-idle',
  'data-visible',
  'data-controls',
  'data-state',
  'data-user-active'
];

const TIP_CSS = `
.h5-video-tip-stack {
  position: absolute !important;
  left: ${BASE_LEFT}px !important;
  bottom: ${BASE_BOTTOM}px !important;
  top: auto !important;
  right: auto !important;
  width: auto !important;
  height: auto !important;
  min-width: 0 !important;
  min-height: 0 !important;
  box-sizing: border-box !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  gap: calc(7px * var(--h5-tip-scale, 1)) !important;
  max-width: calc(100% - ${BASE_LEFT * 2}px) !important;
  margin: 0 !important;
  padding: 0 !important;
  z-index: 2147483647 !important;
  pointer-events: none !important;
  visibility: visible !important;
  opacity: 1 !important;
  transform: translate3d(0, 0, 0) !important;
  transition: transform 0.30s ${FLIP_SNAP_EASE} !important;
  will-change: transform !important;
  contain: layout style !important;
}
.h5-video-tip-stack.h5-tip-overlay {
  position: fixed !important;
  transition: transform 0.30s ${FLIP_SNAP_EASE} !important;
  will-change: transform !important;
}
.h5-video-tip-stack.h5-tip-no-anim {
  transition: none !important;
}
.h5-video-tip-item {
  display: inline-block !important;
  box-sizing: border-box !important;
  width: auto !important;
  height: auto !important;
  min-width: 0 !important;
  min-height: 0 !important;
  max-width: 100% !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  white-space: nowrap !important;
  background: rgba(18, 20, 24, 0.88) !important;
  color: #fff !important;
  border: 1px solid rgba(255, 255, 255, 0.14) !important;
  border-radius: calc(8px * var(--h5-tip-scale, 1)) !important;
  padding: calc(6px * var(--h5-tip-scale, 1)) calc(13px * var(--h5-tip-scale, 1)) !important;
  font-size: calc(14px * var(--h5-tip-scale, 1)) !important;
  font-weight: 500 !important;
  line-height: 1.35 !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.34) !important;
  backdrop-filter: blur(8px) !important;
  -webkit-backdrop-filter: blur(8px) !important;
  opacity: 0 !important;
  transform: translate3d(calc(-36px * var(--h5-tip-scale, 1)), 0, 0) !important;
  translate: 0 var(--h5-tip-flip-y, 0px) !important;
  will-change: transform, translate, opacity !important;
  transition: opacity ${ITEM_ENTER_FADE}, transform ${ITEM_ENTER_CURVE}, translate 0.32s ${FLIP_SNAP_EASE} !important;
}
.h5-video-tip-item.h5-tip-flip-prep {
  transition: opacity ${ITEM_ENTER_FADE}, transform ${ITEM_ENTER_CURVE} !important;
}
.h5-video-tip-item.show {
  opacity: 1 !important;
  transform: translate3d(0, 0, 0) !important;
}
.h5-video-tip-item.is-leaving {
  opacity: 0 !important;
  transform: translate3d(calc(-40px * var(--h5-tip-scale, 1)), 0, 0) !important;
  transition: opacity ${ITEM_LEAVE_CURVE}, transform ${ITEM_LEAVE_CURVE}, translate 0.32s ${FLIP_SNAP_EASE} !important;
}
.h5-video-tip-item.is-leaving.h5-tip-flip-prep {
  transition: opacity ${ITEM_LEAVE_CURVE}, transform ${ITEM_LEAVE_CURVE} !important;
}
`;

const PLAYER_LAYER_SELECTOR = '#shorts-player, #movie_player, .html5-video-player, .bpx-player-video-area, .bpx-player-primary-area, .dplayer, .art-video-player, .video-js, .xgplayer, .plyr, .jwplayer, .fp-player, .fluid_video_wrapper, media-player';

const EXACT_HIDDEN_CLASSES = new Set([
  'ytp-autohide',
  'dplayer-hide-controller',
  'plyr--hide-controls',
  'art-control-hide',
  'xgplayer-inactive',
  'xgplayer-controls-hide',
  'jw-flag-user-inactive',
  'txp_none',
  'txp_autohide',
  'bpx-state-no-cursor',
  'fp-inactive',
  'vds-controls-hidden'
]);

const HIDDEN_CLASS_TOKEN_RE = /^(?:(?:[a-z0-9]+[-_])?(?:controls?|ctrl|bar|controller)[-_]?(?:hidden|hide|autohide)|(?:[a-z0-9]+[-_])?(?:hide|hidden)[-_]?(?:controls?|ctrl|bar|controller)|(?:is|has)[-_](?:controls?[-_])?hidden)$/i;

const CONTROL_HIDDEN_ATTRS = ['data-ctrl-hidden', 'data-controls-hidden', 'data-autohide', 'data-inactive', 'data-idle'];

// Fast exact/well-known player control bar selectors (avoid expensive [class*="..." i] substring scans on large DOMs).
const KNOWN_BAR_SELECTOR = [
  '.ytp-chrome-bottom',
  '.ytp-progress-bar-container',
  'yt-progress-bar',
  'yt-progress-bar-line',
  'ytd-shorts-player-controls',
  'desktop-shorts-player-controls',
  '.ytPlayerProgressBarHost',
  '.bpx-player-control-wrap',
  '.bpx-player-control-entity',
  '.bpx-player-control-top',
  '.bpx-player-control-bottom',
  '.bpx-player-progress-wrap',
  '.vjs-control-bar',
  '.vjs-progress-control',
  '.dplayer-controller',
  '.art-bottom',
  '.xgplayer-controls',
  '.xgplayer-progress',
  '.plyr__controls',
  '.jw-controlbar',
  '.fp-controls',
  '.fluid_controls_container',
  '.vds-controls-group',
  '.vds-time-slider',
  'media-control-bar',
  'media-time-slider',
  'media-time-range',
  '.txp_bottom',
  '.txp_progress',
  '.kui-dashboard-dashboard-panel',
  '.kui-dashboard-bar-container',
  '.kui-dashboard-timer-container',
  '[class*="XPlayer_bottom"]',
  '[class*="defaultController_playCtrl"]',
  '[class*="progressBar_playProg"]',
  '[class*="progressEx_container"]',
  '[data-e2e="video-progress-bar"]',
  '[data-testid="scrubber"]',
  '[role="slider"]',
  'input[type="range"]'
].join(', ');

// Secondary fallback selector only queried when KNOWN_BAR_SELECTOR finds nothing (and cached per scope).
const GENERIC_BAR_SELECTOR = [
  '[class*="control-bar" i]',
  '[class*="controlbar" i]',
  '[class*="controls-bar" i]',
  '[class*="control-wrap" i]',
  '[class*="control-bottom" i]',
  '[class*="ctrl-bar" i]',
  '[class*="ctrl_bar" i]',
  '[class*="operate-bar" i]',
  '[class*="video-bar" i]',
  '[class*="bar-bottom" i]',
  '[class*="controller" i]',
  '[class*="toolbar" i]',
  '[class*="footer-bar" i]',
  '[class*="progress-bar" i]',
  '[class*="progress_bar" i]',
  '[class*="progress-wrap" i]',
  '[class*="seekbar" i]',
  '[class*="seek-bar" i]',
  '[class*="scrubber" i]',
  '[class*="bottom-bar" i]',
  '[class*="player-bar" i]',
  '[class*="player-controls" i]',
  '[class*="player-footer" i]',
  '[class*="player-controls-bottom" i]'
].join(', ');

const FLOATING_CONTROL_SELECTOR = 'button, a, [role="button"], [role="slider"], input[type="range"]';

const SHORTS_BOTTOM_SELECTOR =
  'yt-progress-bar, yt-progress-bar-line, .ytPlayerProgressBarHost, ytd-reel-player-overlay-renderer #progress-bar, ytd-reel-player-overlay-renderer .overlay-bottom, reel-player-overlay-renderer #progress-bar, .metapanel-container, yt-reel-metapanel-view-model';

const styledRoots = new WeakSet();

const readRect = (el, cache = null) => {
  if (!el) return null;
  if (cache && cache.has(el)) return cache.get(el);
  let res = null;
  try {
    const r = el.getBoundingClientRect?.();
    if (r && Number.isFinite(r.width) && Number.isFinite(r.height)) {
      const left = Number.isFinite(r.left) ? r.left : 0;
      const top = Number.isFinite(r.top) ? r.top : 0;
      const right = Number.isFinite(r.right) ? r.right : left + r.width;
      const bottom = Number.isFinite(r.bottom) ? r.bottom : top + r.height;
      res = { left, top, right, bottom, width: r.width, height: r.height };
    }
  } catch {}
  if (cache) cache.set(el, res);
  return res;
};

// Single getComputedStyle call per element per sync pass via styleCache.
const getComputedCached = (win, el, styleCache = null) => {
  if (!el) return null;
  if (styleCache && styleCache.has(el)) return styleCache.get(el);
  let cs = null;
  try { cs = win?.getComputedStyle?.(el) || null; } catch {}
  if (styleCache) styleCache.set(el, cs);
  return cs;
};

const readStyle = (win, el, camel, kebab, styleCache = null) => {
  if (!el) return '';
  const cs = getComputedCached(win, el, styleCache);
  if (cs) {
    try {
      const val = cs.getPropertyValue?.(kebab);
      if (val !== undefined && val !== null && val !== '') return String(val);
      const direct = cs[camel];
      if (direct !== undefined && direct !== null && direct !== '') return String(direct);
    } catch {}
  }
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

const isClippedHidden = (win, el, styleCache) => {
  const cp = readStyle(win, el, 'clipPath', 'clip-path', styleCache);
  if (cp && cp !== 'none' && CLIP_HIDDEN_RE.test(cp)) return true;
  const clip = readStyle(win, el, 'clip', 'clip', styleCache);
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

const hasVisibleBorder = (win, el, styleCache) => {
  for (const [sC, sK, wC, wK, cC, cK] of [
    ['borderTopStyle', 'border-top-style', 'borderTopWidth', 'border-top-width', 'borderTopColor', 'border-top-color'],
    ['borderBottomStyle', 'border-bottom-style', 'borderBottomWidth', 'border-bottom-width', 'borderBottomColor', 'border-bottom-color']
  ]) {
    const st = readStyle(win, el, sC, sK, styleCache);
    if (!st || st === 'none' || st === 'hidden') continue;
    const w = parseFloat(readStyle(win, el, wC, wK, styleCache));
    if (Number.isFinite(w) && w > 0 && !isTransparentColor(readStyle(win, el, cC, cK, styleCache))) return true;
  }
  return false;
};

const hasOwnVisualPaint = (win, el, styleCache) => {
  if (!el || el.nodeType !== 1) return false;
  if (VISUAL_LEAF_TAGS.has(String(el.tagName || '').toUpperCase())) return true;
  if (hasDirectText(el)) return true;
  const bgImg = readStyle(win, el, 'backgroundImage', 'background-image', styleCache);
  if (bgImg && bgImg !== 'none') return true;
  const bgColor = readStyle(win, el, 'backgroundColor', 'background-color', styleCache);
  if (!isTransparentColor(bgColor)) return true;
  return hasVisibleBorder(win, el, styleCache);
};

const clipByOverflow = (win, el, box, styleCache, rectCache) => {
  const ov = readStyle(win, el, 'overflow', 'overflow', styleCache);
  const ovX = readStyle(win, el, 'overflowX', 'overflow-x', styleCache);
  const ovY = readStyle(win, el, 'overflowY', 'overflow-y', styleCache);
  const clipX = ov === 'hidden' || ov === 'clip' || ovX === 'hidden' || ovX === 'clip';
  const clipY = ov === 'hidden' || ov === 'clip' || ovY === 'hidden' || ovY === 'clip';
  if (!clipX && !clipY) return box;
  const cr = readRect(el, rectCache);
  if (!cr) return box;
  const left = clipX ? Math.max(box.left, cr.left) : box.left;
  const right = clipX ? Math.min(box.right, cr.right) : box.right;
  const top = clipY ? Math.max(box.top, cr.top) : box.top;
  const bottom = clipY ? Math.min(box.bottom, cr.bottom) : box.bottom;
  if (right - left <= 1 || bottom - top <= 1) return null;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
};

const isControlHiddenByState = el => {
  if (!el || el.nodeType !== 1) return false;
  for (const attr of CONTROL_HIDDEN_ATTRS) {
    const val = el.getAttribute?.(attr);
    if (val === '' || val === 'true' || val === '1') return true;
  }
  const visAttr = el.getAttribute?.('data-visible');
  if (visAttr === 'false' || visAttr === '0') return true;
  const activeAttr = el.getAttribute?.('data-user-active');
  if (activeAttr === 'false' || activeAttr === '0') return true;
  const ctrlAttr = el.getAttribute?.('data-controls');
  if (ctrlAttr === 'false' || ctrlAttr === 'hidden' || ctrlAttr === '0') return true;
  const stateAttr = el.getAttribute?.('data-state');
  if (stateAttr && /^(?:hidden|inactive|idle|autohide|auto-hide|controls-hidden|closed)$/i.test(stateAttr.trim())) return true;
  const cls = typeof el.className === 'string' ? el.className : String(el.getAttribute?.('class') || '');
  if (cls) {
    for (const token of cls.trim().split(/\s+/)) {
      if (!token) continue;
      if (EXACT_HIDDEN_CLASSES.has(token.toLowerCase()) || HIDDEN_CLASS_TOKEN_RE.test(token)) return true;
    }
  }
  return false;
};

const getEffectiveVisibleRect = (win, el, stateStop, doc, styleCache, rectCache) => {
  if (!el || el.nodeType !== 1 || el.isConnected === false || el.hidden) return null;
  const r = readRect(el, rectCache);
  if (!r || r.width <= 1 || r.height <= 1) return null;

  let box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  let effectiveOpacity = 1;
  let insidePlayerStateScope = true;
  const body = doc?.body;
  const docEl = doc?.documentElement;

  for (let cur = el, depth = 0; cur && cur !== body && cur !== docEl && depth < 16; cur = climbUp(cur), depth++) {
    if (cur.nodeType !== 1) continue;
    if (cur.hidden) return null;
    if (insidePlayerStateScope && isControlHiddenByState(cur)) return null;
    const disp = readStyle(win, cur, 'display', 'display', styleCache);
    const vis = readStyle(win, cur, 'visibility', 'visibility', styleCache);
    if (disp === 'none' || vis === 'hidden' || vis === 'collapse') return null;
    effectiveOpacity *= parseOpacity(readStyle(win, cur, 'opacity', 'opacity', styleCache));
    if (effectiveOpacity <= 0.05) return null;
    if (isClippedHidden(win, cur, styleCache)) return null;
    if (cur !== el) {
      box = clipByOverflow(win, cur, box, styleCache, rectCache);
      if (!box) return null;
    }
    if (cur === stateStop) insidePlayerStateScope = false;
  }
  return { box, opacity: effectiveOpacity };
};

const resolveVisibleBarBounds = (win, el, stateStop, areaRect, doc, styleCache, rectCache) => {
  const selfInfo = getEffectiveVisibleRect(win, el, stateStop, doc, styleCache, rectCache);
  if (!selfInfo) return null;
  const selfBox = selfInfo.box;
  // Must stay inside the player's lower band; if pushed downward (e.g. translateY(100%)) it's hidden
  const visibleHeight = Math.min(selfBox.bottom, areaRect.bottom) - Math.max(selfBox.top, areaRect.top);
  if (visibleHeight <= 2 || selfBox.top >= areaRect.bottom - 2 || selfBox.bottom <= areaRect.top) return null;
  if (visibleHeight < selfBox.height * 0.25 && selfBox.bottom > areaRect.bottom + 8) return null;

  const children = getElementChildren(el);
  const bgRaw = readStyle(win, el, 'backgroundColor', 'background-color', styleCache);
  const hasComputedBg = bgRaw !== '';

  if (children.length === 0) {
    if (hasComputedBg && !hasOwnVisualPaint(win, el, styleCache)) {
      let isSlider = false;
      try { isSlider = !!el.matches?.(DIRECT_SLIDER_SEL); } catch {}
      if (!isSlider) return null;
    }
    return selfBox;
  }

  if (hasOwnVisualPaint(win, el, styleCache)) return selfBox;

  // Transparent layout wrapper (e.g. .bpx-player-control-wrap): aggregate actually visible descendants
  // in the lower band so hidden inner controls never leave an invisible shell propping the toast up.
  const bandTop = areaRect.top + areaRect.height * 0.55;
  const rootClip = clipByOverflow(win, el, selfBox, styleCache, rectCache) || selfBox;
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
    if (node.classList?.contains?.('h5-video-tip-stack')) continue;
    if (isControlHiddenByState(node)) continue;

    const disp = readStyle(win, node, 'display', 'display', styleCache);
    const vis = readStyle(win, node, 'visibility', 'visibility', styleCache);
    if (disp === 'none' || vis === 'hidden' || vis === 'collapse') continue;
    const nextOpacity = opacity * parseOpacity(readStyle(win, node, 'opacity', 'opacity', styleCache));
    if (nextOpacity <= 0.05 || isClippedHidden(win, node, styleCache)) continue;

    const nr = readRect(node, rectCache);
    if (!nr || nr.width <= 1 || nr.height <= 1) continue;
    const left = Math.max(nr.left, clip.left);
    const right = Math.min(nr.right, clip.right);
    const top = Math.max(nr.top, clip.top);
    const bottom = Math.min(nr.bottom, clip.bottom);
    if (right - left <= 1 || bottom - top <= 1) continue;

    const nodeChildren = getElementChildren(node);
    const nodeBgRaw = readStyle(win, node, 'backgroundColor', 'background-color', styleCache);
    const nodeTag = String(node.tagName || '').toUpperCase();
    const nodeRole = node.getAttribute?.('role');
    const isInteractiveCtrl = nodeTag === 'A' || nodeRole === 'button' || nodeRole === 'slider' ||
      (nr.width >= 10 && nr.height >= 10 && nr.width <= 160 && nr.height <= 96 &&
        String(readStyle(win, node, 'cursor', 'cursor', styleCache)).toLowerCase() === 'pointer');
    const painted = hasOwnVisualPaint(win, node, styleCache) || isInteractiveCtrl || (nodeChildren.length === 0 && nodeBgRaw === '');

    if (painted && top >= bandTop && top < areaRect.bottom - 2 && bottom <= areaRect.bottom + 14) {
      minLeft = Math.min(minLeft, left);
      minTop = Math.min(minTop, top);
      maxRight = Math.max(maxRight, right);
      maxBottom = Math.max(maxBottom, bottom);
      found = true;
    }

    if (nodeChildren.length && String(node.tagName || '').toUpperCase() !== 'SVG') {
      const nextClip = clipByOverflow(win, node, { left, top, right, bottom, width: right - left, height: bottom - top }, styleCache, rectCache);
      if (!nextClip) continue;
      for (const ch of nodeChildren) queue.push({ node: ch, opacity: nextOpacity, clip: nextClip });
    }
  }

  if (!found) return null;
  return { left: minLeft, top: minTop, right: maxRight, bottom: maxBottom, width: maxRight - minLeft, height: maxBottom - minTop };
};

const getFullscreenElement = doc =>
  doc?.fullscreenElement || doc?.webkitFullscreenElement || doc?.mozFullScreenElement || doc?.msFullscreenElement || null;

const getRootNodeSafe = el => {
  try {
    if (typeof el?.getRootNode === 'function') return el.getRootNode();
  } catch {}
  for (let cur = el; cur; cur = cur.parentNode) {
    if (cur.nodeType === 9 || cur.nodeType === 11) return cur;
  }
  return null;
};

const intersectWithViewport = (win, doc, rect) => {
  const vw = Number(win?.innerWidth) || Number(doc?.documentElement?.clientWidth) || 0;
  const vh = Number(win?.innerHeight) || Number(doc?.documentElement?.clientHeight) || 0;
  if (!vw || !vh) return rect;
  const left = Math.max(0, Math.min(rect.left, vw));
  const right = Math.max(left, Math.min(rect.right, vw));
  const top = Math.max(0, Math.min(rect.top, vh));
  const bottom = Math.max(top, Math.min(rect.bottom, vh));
  if (right - left < 40 || bottom - top < 40) return rect;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
};

const computeTipScale = (rect, win) => {
  if (!rect || rect.width <= 0 || rect.height <= 0) return 1;
  const effW = Math.max(rect.width, rect.height * 1.35);
  const vw = Number(win?.innerWidth) || 0;
  const hiResBoost = vw >= 2200 ? 0.12 : (vw >= 1800 ? 0.06 : 0);
  let scale;
  if (effW <= 480) scale = 0.88 + (effW / 480) * 0.12;
  else if (effW <= 900) scale = 1 + ((effW - 480) / 420) * 0.12;
  else scale = 1.12 + ((effW - 900) / 1660) * 0.43;
  return +Math.max(0.88, Math.min(1.85, scale + hiResBoost)).toFixed(3);
};

export class TipManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.entries = [];
    this.activeHost = null;
    this.activeMount = null;
    this.activeOverlay = false;
    this.activeVideo = null;
    this.activeShell = null;
    this.activeStack = null;
    this.lastBottom = null;
    this.lastPosKey = '';
    this.trackObserver = null;
    this.trackTimer = null;
    this.syncRaf = 0;
    this.syncTimer = 0;
    this.syncPending = false;
    this.lastSyncAt = 0;
    this.barCache = null;
    this.trackCleanups = [];
    this.nativeActivity = new WeakMap();
    this.flipTokens = new WeakMap();
    this.flipSeq = 0;
  }

  invalidateBarCache() {
    this.barCache = null;
  }

  injectStyle(root = this.ctx.doc) {
    if (!root) return;
    if (root.nodeType === 11) {
      if (styledRoots.has(root)) return;
      try {
        const style = this.ctx.doc.createElement('style');
        style.textContent = TIP_CSS;
        root.appendChild(style);
        styledRoots.add(root);
      } catch {}
      return;
    }
    const doc = this.ctx.doc;
    if (doc && styledRoots.has(doc)) return;
    try {
      this.ctx.addStyle(TIP_CSS);
    } catch {
      if (doc) {
        try {
          const style = doc.createElement('style');
          style.textContent = TIP_CSS;
          (doc.head || doc.documentElement)?.appendChild(style);
        } catch {}
      }
    }
    if (doc) styledRoots.add(doc);
  }

  trackNativeControls(video) {
    if (!video?.addEventListener) return () => {};
    const onActive = () => {
      if (!video.controls) return;
      this.nativeActivity.set(video, { inside: true, activeUntil: Date.now() + NATIVE_CONTROLS_IDLE_MS });
      if (this.entries.length && this.activeVideo === video) this.syncPosition();
    };
    const onLeave = () => {
      if (!video.controls) return;
      this.nativeActivity.set(video, { inside: false, activeUntil: 0 });
      if (this.entries.length && this.activeVideo === video) this.syncPosition();
    };
    const onState = () => {
      if (this.entries.length && this.activeVideo === video) this.syncPosition();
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

  isHostUsable(el, video, rectCache = null) {
    if (!el || el.nodeType !== 1 || el.isConnected === false) return false;
    if (String(el.tagName || '').toUpperCase() === 'VIDEO') return false;
    const hr = readRect(el, rectCache);
    if (!hr) return true; // headless/test DOM without layout
    if (hr.width < 20 || hr.height < 20) return false;
    const vr = readRect(video, rectCache);
    if (vr && vr.height >= 40 && hr.height < vr.height * 0.4) return false;
    return true;
  }

  isTightPlayerShell(shell, video, rectCache = null) {
    const body = this.ctx.doc?.body;
    const docEl = this.ctx.doc?.documentElement;
    if (!shell || shell === body || shell === docEl || !this.isHostUsable(shell, video, rectCache)) return false;
    if (video && !containsDeep(shell, video)) return false;
    const sr = readRect(shell, rectCache);
    const vr = readRect(video, rectCache);
    if (!sr || !vr || vr.width < 20 || vr.height < 20) return true;
    return sr.width <= vr.width * 1.25 + 60 && sr.height <= vr.height * 1.35 + 120;
  }

  hasVisualBlockOnHost(host, styleCache = null) {
    const body = this.ctx.doc?.body;
    const docEl = this.ctx.doc?.documentElement;
    for (let cur = host, d = 0; cur && cur !== body && cur !== docEl && d < 8; cur = climbUp(cur), d++) {
      if (cur.nodeType !== 1) continue;
      if (cur.hidden) return true;
      const disp = readStyle(this.ctx.win, cur, 'display', 'display', styleCache);
      const vis = readStyle(this.ctx.win, cur, 'visibility', 'visibility', styleCache);
      if (disp === 'none' || vis === 'hidden' || vis === 'collapse') return true;
      if (parseOpacity(readStyle(this.ctx.win, cur, 'opacity', 'opacity', styleCache)) <= 0.1) return true;
    }
    return false;
  }

  resolveHost(video, shell, rectCache = null) {
    const sel = this.ctx.config.selectors.tipHost;
    if (sel) {
      const near = closest(video, sel);
      if (this.isHostUsable(near, video, rectCache)) return near;
      try { if (shell?.matches?.(sel) && this.isHostUsable(shell, video, rectCache)) return shell; } catch {}
      const scoped = shell?.querySelector?.(sel);
      if (this.isHostUsable(scoped, video, rectCache) && (!video || containsDeep(scoped, video))) return scoped;
      const global = this.ctx.query(sel);
      if (this.isHostUsable(global, video, rectCache) && (!video || containsDeep(global, video))) return global;
    }
    const layer = closest(video, PLAYER_LAYER_SELECTOR);
    if (this.isHostUsable(layer, video, rectCache)) return layer;
    if (this.isTightPlayerShell(shell, video, rectCache)) return shell;
    const parent = climbUp(video);
    if (this.isHostUsable(parent, video, rectCache)) return parent;
    if (this.isHostUsable(shell, video, rectCache)) return shell;
    return parent || shell;
  }

  resolveMount(host, video, shell, styleCache = null, rectCache = null) {
    const doc = this.ctx.doc;
    const fsEl = getFullscreenElement(doc);
    if (fsEl && fsEl.nodeType === 1) {
      if ((fsEl === host || containsDeep(fsEl, host)) && this.isHostUsable(host, video, rectCache) && !this.hasVisualBlockOnHost(host, styleCache) && getRootNodeSafe(host) === doc) {
        return { mount: host, overlay: false };
      }
      if (String(fsEl.tagName || '').toUpperCase() !== 'VIDEO') {
        return { mount: fsEl, overlay: false };
      }
    }

    if (this.isHostUsable(host, video, rectCache) && !this.hasVisualBlockOnHost(host, styleCache)) {
      const root = getRootNodeSafe(host);
      if (root?.nodeType === 11) {
        this.injectStyle(root);
        return { mount: host, overlay: false };
      }
      const shortsCard = closest(host, 'ytd-reel-video-renderer, ytd-shorts');
      if (shortsCard) {
        const overlayRoot = doc?.body || doc?.documentElement || shortsCard;
        return { mount: overlayRoot, overlay: true };
      }
      return { mount: host, overlay: false };
    }

    const overlayRoot = doc?.body || doc?.documentElement || shell || host;
    return { mount: overlayRoot, overlay: true };
  }

  getReferenceRect(host, video, shell, rectCache = null) {
    const hr = readRect(host, rectCache);
    const vr = readRect(video, rectCache);
    const sr = readRect(shell, rectCache);
    if (vr && vr.width >= 20 && vr.height >= 20 && hr && hr.width > vr.width * 1.2) {
      return vr;
    }
    if (hr && hr.width >= 20 && hr.height >= 20) return hr;
    if (vr && vr.width >= 20 && vr.height >= 20) return vr;
    if (sr && sr.width >= 20 && sr.height >= 20) return sr;
    return hr || vr || sr || null;
  }

  collectControlScopes(host, video, shell, rectCache = null) {
    const scopes = [];
    const body = this.ctx.doc?.body;
    const docEl = this.ctx.doc?.documentElement;
    const add = el => {
      if (!el || el === body || el === docEl || scopes.includes(el)) return;
      scopes.push(el);
    };
    add(host);
    add(shell);

    const refRect = this.getReferenceRect(host, video, shell, rectCache);
    if (refRect && refRect.width >= 40 && refRect.height >= 40) {
      let cur = climbUp(host);
      for (let d = 0; cur && cur !== body && cur !== docEl && d < 6; cur = climbUp(cur), d++) {
        if (cur.nodeType !== 1) continue;
        let isShortCard = false;
        try { isShortCard = !!cur.matches?.('ytd-reel-video-renderer, [data-e2e="feed-video"]'); } catch {}
        if (isShortCard) {
          add(cur);
          break;
        }
        const cr = readRect(cur, rectCache);
        if (!cr) break;
        const closeSize = cr.width <= refRect.width * 1.45 + 120 && cr.height <= refRect.height * 1.35 + 120;
        if (!closeSize) break;
        add(cur);
      }
    }
    try {
      const extra = this.ctx.adapter?.getControlScopes?.(video, shell, this.ctx);
      if (Array.isArray(extra)) for (const el of extra) add(el);
    } catch {}
    return scopes;
  }

  getOuterScope(scopes, fallback) {
    let outer = fallback;
    for (const sc of scopes) {
      if (sc && (!outer || containsDeep(sc, outer))) outer = sc;
    }
    return outer;
  }

  queryScopeNodes(scope, selector) {
    const out = [];
    const pushFrom = root => {
      try {
        const list = root?.querySelectorAll?.(selector);
        if (list?.length) out.push(...list);
      } catch {}
    };
    pushFrom(scope);
    if (scope?.shadowRoot) pushFrom(scope.shadowRoot);
    for (const sr of this.ctx.shadowRoots || []) {
      if (sr?.host && (sr.host === scope || containsDeep(scope, sr.host))) pushFrom(sr);
    }
    return out;
  }

  // Discover candidate progress/control bar elements once per DOM structure & cache them
  // so subsequent sync ticks only check bounds/styles of those few nodes instead of re-running
  // heavy wildcard CSS selectors across huge player DOM trees (e.g. danmaku/comments/menus).
  collectCandidateBars(host, video, shell, areaRect, rectCache) {
    const now = Date.now();
    const cached = this.barCache;
    if (cached && cached.host === host && cached.shell === shell && now - cached.ts < CANDIDATE_CACHE_TTL_MS && (cached.nodes.length > 0 || cached.shortsNodes.length > 0)) {
      const alive = cached.nodes.filter(n => n && n.isConnected !== false);
      if (alive.length === cached.nodes.length) {
        return {
          nodes: alive,
          shortsNodes: cached.shortsNodes.filter(n => n && n.isConnected !== false),
          stateStop: cached.stateStop,
          scopes: cached.scopes || this.collectControlScopes(host, video, shell, rectCache)
        };
      }
    }

    const scopes = this.collectControlScopes(host, video, shell, rectCache);
    const stateStop = this.getOuterScope(scopes, host);
    const seen = new Set();
    const nodes = [];
    const addNode = el => {
      if (!el || seen.has(el) || nodes.length >= MAX_CANDIDATE_BARS) return;
      try { if (el.closest?.('.h5-video-tip-stack')) return; } catch {}
      seen.add(el);
      nodes.push(el);
    };
    const minBarWidth = Math.min(120, areaRect.width * 0.25);
    const hasWideCandidate = () => nodes.some(el => {
      const r = readRect(el, rectCache);
      return !r || r.width >= minBarWidth;
    });

    // Pass 1: fast exact player selectors
    for (const scope of scopes) {
      for (const el of this.queryScopeNodes(scope, KNOWN_BAR_SELECTOR)) addNode(el);
    }

    // Pass 2: generic [class*="..."] selectors if Pass 1 found no wide bar (e.g. only a small volume range slider)
    if (!hasWideCandidate()) {
      for (const scope of scopes) {
        for (const el of this.queryScopeNodes(scope, GENERIC_BAR_SELECTOR)) addNode(el);
      }
    }

    // Pass 3: lightweight shallow BFS heuristic bottom bar discovery (obfuscated/hashed class names)
    if (!hasWideCandidate()) {
      this.collectHeuristicBars(scopes, areaRect, seen, rectCache, addNode);
    }

    // Shorts-specific bottom overlay chrome
    const shortsNodes = [];
    if (closest(host, 'ytd-reel-video-renderer, ytd-shorts')) {
      const sSeen = new Set();
      for (const scope of scopes) {
        for (const el of this.queryScopeNodes(scope, SHORTS_BOTTOM_SELECTOR)) {
          if (el && !sSeen.has(el)) {
            sSeen.add(el);
            shortsNodes.push(el);
          }
        }
      }
    }

    this.barCache = { host, shell, stateStop, scopes, nodes, shortsNodes, ts: now };
    return { nodes, shortsNodes, stateStop, scopes };
  }

  // Shallow BFS (depth <= 5) from player scopes so huge subtrees (danmaku/comments/captions) are never traversed.
  collectHeuristicBars(scopes, areaRect, seen, rectCache, addNode) {
    const minW = Math.max(80, areaRect.width * 0.45);
    const maxH = Math.min(130, areaRect.height * 0.36);
    const bandTop = areaRect.top + areaRect.height * 0.62;
    const INTERACTIVE_LEAF = 'button, a, [role="button"], [role="slider"], input[type="range"], svg';
    const queue = [];
    for (const scope of scopes) {
      for (const ch of getElementChildren(scope)) queue.push({ el: ch, depth: 1 });
    }
    let checked = 0;
    while (queue.length && checked < 140) {
      const { el, depth } = queue.shift();
      if (!el || el.nodeType !== 1 || seen.has(el)) continue;
      if (el.classList?.contains?.('h5-video-tip-stack')) continue;
      const tag = String(el.tagName || '').toUpperCase();
      if (tag === 'VIDEO' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'CANVAS') continue;
      checked++;
      const r = readRect(el, rectCache);
      if (r && r.width >= minW && r.height >= 18 && r.height <= maxH &&
          r.top >= bandTop && r.top < areaRect.bottom - 2 &&
          r.bottom <= areaRect.bottom + 14 && r.bottom >= areaRect.bottom - 48) {
        let hasCtrl = false;
        try { hasCtrl = !!el.querySelector?.(INTERACTIVE_LEAF); } catch {}
        if (hasCtrl) {
          addNode(el);
          continue;
        }
      }
      if (depth < 5) {
        const kids = getElementChildren(el);
        if (kids.length > 0 && kids.length <= 40) {
          for (const ch of kids) queue.push({ el: ch, depth: depth + 1 });
        }
      }
    }
  }

  // Returns the bounding band of the currently visible bottom control bar (if any),
  // used to prevent left-clicks on transparent/pointer-events-none control bar gaps from leaking to playPause.
  getVisibleControlBarBand(video, shell, styleCache = null, rectCache = null) {
    if (!video && !shell) return null;
    const sc = styleCache || new Map();
    const rc = rectCache || new Map();
    const host = video ? this.resolveHost(video, shell, rc) : shell;
    if (!host) return null;
    const areaRect = this.getReferenceRect(host, video, shell, rc);
    if (!areaRect || areaRect.height <= 0 || areaRect.width <= 0) return null;

    const { nodes, stateStop, scopes } = this.collectCandidateBars(host, video, shell, areaRect, rc);
    const minBarWidth = Math.min(120, areaRect.width * 0.25);
    const maxBarHeight = Math.min(160, areaRect.height * 0.32);

    let bandTop = Infinity;
    let bandBottom = -Infinity;
    let bandLeft = Infinity;
    let bandRight = -Infinity;
    let found = false;

    for (const el of nodes) {
      const r = resolveVisibleBarBounds(this.ctx.win, el, stateStop, areaRect, this.ctx.doc, sc, rc);
      if (!r || r.width < minBarWidth || r.height <= 0 || r.width < r.height * 1.5) continue;
      const overlapX = Math.min(r.right, areaRect.right) - Math.max(r.left, areaRect.left);
      if (overlapX < minBarWidth * 0.6) continue;
      if (r.top < areaRect.top + areaRect.height * 0.55 || r.top >= areaRect.bottom - 2 || r.bottom > areaRect.bottom + 14 || r.bottom < areaRect.bottom - 72) continue;
      const barHeight = areaRect.bottom - r.top;
      if (barHeight > 0 && barHeight <= maxBarHeight) {
        bandTop = Math.min(bandTop, r.top);
        bandBottom = Math.max(bandBottom, r.bottom, areaRect.bottom);
        bandLeft = Math.min(bandLeft, r.left);
        bandRight = Math.max(bandRight, r.right);
        found = true;
      }
    }

    // Fallback for players with floating bottom buttons/controls and no wide wrapper bar
    if (!found) {
      const floorTop = areaRect.bottom - Math.min(110, areaRect.height * 0.28);
      const seenCtrl = new Set();
      let ctrlCount = 0;
      let minL = Infinity;
      let minT = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      for (const scope of scopes || [host]) {
        for (const el of this.queryScopeNodes(scope, FLOATING_CONTROL_SELECTOR)) {
          if (!el || seenCtrl.has(el) || seenCtrl.size >= 40) continue;
          seenCtrl.add(el);
          const info = getEffectiveVisibleRect(this.ctx.win, el, stateStop, this.ctx.doc, sc, rc);
          const r = info?.box;
          if (!r || r.height <= 1 || r.height > 72 || r.width > areaRect.width * 0.6) continue;
          if (r.top < floorTop || r.top >= areaRect.bottom - 2 || r.bottom > areaRect.bottom + 12) continue;
          ctrlCount++;
          minL = Math.min(minL, r.left);
          minT = Math.min(minT, r.top);
          maxR = Math.max(maxR, r.right);
          maxB = Math.max(maxB, r.bottom);
        }
      }
      if (ctrlCount >= 2 && (maxR - minL) >= Math.min(180, areaRect.width * 0.35)) {
        bandTop = minT;
        bandBottom = Math.max(maxB, areaRect.bottom);
        bandLeft = minL;
        bandRight = maxR;
        found = true;
      }
    }

    if (!found) return null;
    const spanWide = (bandRight - bandLeft) >= areaRect.width * 0.5;
    return {
      top: bandTop,
      bottom: bandBottom,
      left: spanWide ? areaRect.left : Math.max(areaRect.left, bandLeft - 8),
      right: spanWide ? areaRect.right : Math.min(areaRect.right, bandRight + 8)
    };
  }

  computeBottomOffset(host, video, shell, styleCache = null, rectCache = null) {
    let offset = BASE_BOTTOM;
    if (this.isNativeControlsVisible(video)) offset = Math.max(offset, NATIVE_CONTROLS_BOTTOM);

    const sc = styleCache || new Map();
    const rc = rectCache || new Map();
    const areaRect = this.getReferenceRect(host, video, shell, rc);
    if (!areaRect || areaRect.height <= 0 || areaRect.width <= 0) return offset;

    const { nodes, shortsNodes, stateStop } = this.collectCandidateBars(host, video, shell, areaRect, rc);
    const minBarWidth = Math.min(120, areaRect.width * 0.25);
    const maxBarHeight = Math.min(180, areaRect.height * 0.35);

    for (const el of nodes) {
      const r = resolveVisibleBarBounds(this.ctx.win, el, stateStop, areaRect, this.ctx.doc, sc, rc);
      if (!r || r.width < minBarWidth || r.height <= 0 || r.width < r.height * 1.5) continue;
      const overlapX = Math.min(r.right, areaRect.right) - Math.max(r.left, areaRect.left);
      if (overlapX < minBarWidth * 0.6) continue;
      if (r.top < areaRect.top + areaRect.height * 0.55 || r.top >= areaRect.bottom - 2 || r.bottom > areaRect.bottom + 14 || r.bottom < areaRect.bottom - 72) continue;
      const barHeight = areaRect.bottom - r.top;
      if (barHeight > 0 && barHeight <= maxBarHeight) {
        offset = Math.max(offset, Math.round(barHeight + BAR_GAP));
      }
    }

    if (shortsNodes.length) {
      const maxShortsH = Math.min(220, areaRect.height * 0.36);
      for (const el of shortsNodes) {
        const r = resolveVisibleBarBounds(this.ctx.win, el, stateStop, areaRect, this.ctx.doc, sc, rc);
        if (!r || r.height <= 0 || r.top >= areaRect.bottom - 2 || r.bottom > areaRect.bottom + 14) continue;
        const overlapX = Math.min(r.right, areaRect.right) - Math.max(r.left, areaRect.left);
        if (overlapX < Math.min(80, areaRect.width * 0.25)) continue;
        const h = areaRect.bottom - r.top;
        if (h > 0 && h <= maxShortsH) offset = Math.max(offset, Math.round(h + BAR_GAP));
      }
    }

    return Math.min(offset, Math.max(BASE_BOTTOM, Math.round(areaRect.height - 44)));
  }

  applyStackPosition(stack, bottom, rectCache = null) {
    if (!stack) return;
    const lift = Math.max(0, bottom - BASE_BOTTOM);
    const ref = this.getReferenceRect(this.activeHost, this.activeVideo, this.activeShell, rectCache);
    const scale = computeTipScale(ref, this.ctx.win);
    if (this.activeOverlay) {
      const doc = this.ctx.doc;
      const win = this.ctx.win;
      const vh = Number(win?.innerHeight) || Number(doc?.documentElement?.clientHeight) || 0;
      if (ref && vh > 0) {
        const box = intersectWithViewport(win, doc, ref);
        const leftPx = Math.max(BASE_LEFT, Math.round(box.left + BASE_LEFT));
        const baseBottomPx = Math.max(BASE_BOTTOM, Math.round(vh - box.bottom + BASE_BOTTOM));
        const maxW = Math.max(120, Math.round(box.width - BASE_LEFT * 2));
        const anchorKey = `fixed:${leftPx}:${baseBottomPx}:${maxW}`;
        const key = `${anchorKey}:${lift}:${scale}`;
        if (stack === this.activeStack && this.lastPosKey === key) return;
        const anchorChanged = !this.lastPosKey || !this.lastPosKey.startsWith(anchorKey + ':');
        if (anchorChanged) stack.classList?.add?.('h5-tip-no-anim');
        this.setStyleProp(stack, '--h5-tip-scale', String(scale));
        this.setStyleProp(stack, 'left', `${leftPx}px`);
        this.setStyleProp(stack, 'bottom', `${baseBottomPx}px`);
        this.setStyleProp(stack, 'max-width', `${maxW}px`);
        this.setStyleProp(stack, 'transform', `translate3d(0, ${-lift}px, 0)`);
        if (stack.dataset) stack.dataset.h5TipBottom = `${baseBottomPx + lift}px`;
        else stack.setAttribute?.('data-h5-tip-bottom', `${baseBottomPx + lift}px`);
        if (anchorChanged) {
          const raf = this.ctx.win?.requestAnimationFrame;
          if (typeof raf === 'function') raf(() => stack.classList?.remove?.('h5-tip-no-anim'));
          else stack.classList?.remove?.('h5-tip-no-anim');
        }
        this.lastBottom = baseBottomPx + lift;
        this.lastPosKey = key;
        return;
      }
    }
    const key = `abs:${bottom}:${scale}`;
    if (stack === this.activeStack && this.lastPosKey === key) return;
    const isInitial = !this.lastPosKey;
    if (isInitial) stack.classList?.add?.('h5-tip-no-anim');
    this.setStyleProp(stack, '--h5-tip-scale', String(scale));
    this.setStyleProp(stack, 'transform', `translate3d(0, ${-lift}px, 0)`);
    if (stack.dataset) stack.dataset.h5TipBottom = `${bottom}px`;
    else stack.setAttribute?.('data-h5-tip-bottom', `${bottom}px`);
    if (isInitial) {
      const raf = this.ctx.win?.requestAnimationFrame;
      if (typeof raf === 'function') raf(() => stack.classList?.remove?.('h5-tip-no-anim'));
      else stack.classList?.remove?.('h5-tip-no-anim');
    }
    this.lastBottom = bottom;
    this.lastPosKey = key;
  }

  setStyleProp(el, prop, value) {
    if (!el?.style) return;
    if (typeof el.style.setProperty === 'function') {
      el.style.setProperty(prop, value, 'important');
    } else {
      const camel = prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      el.style[camel] = value;
    }
  }

  syncPosition() {
    if (!this.entries.length || !this.activeStack) {
      this.stopTracking();
      return;
    }
    this.lastSyncAt = Date.now();
    const styleCache = new Map();
    const rectCache = new Map();

    // Fast path: only re-resolve host/mount if stack got detached or fullscreen state changed.
    const fsEl = getFullscreenElement(this.ctx.doc);
    const fsMismatch = !!(fsEl && this.activeMount && fsEl !== this.activeMount && !containsDeep(fsEl, this.activeMount));
    if (this.activeStack.isConnected === false || fsMismatch || !this.activeHost || this.activeHost.isConnected === false) {
      const host = this.activeVideo ? this.resolveHost(this.activeVideo, this.activeShell, rectCache) : this.activeShell;
      if (host) {
        const { mount, overlay } = this.resolveMount(host, this.activeVideo, this.activeShell, styleCache, rectCache);
        if (mount && mount.isConnected !== false) {
          this.activeHost = host;
          this.activeMount = mount;
          this.activeOverlay = overlay;
          this.activeStack.classList?.toggle?.('h5-tip-overlay', overlay);
          mount.appendChild(this.activeStack);
          if (!overlay && mount !== this.ctx.doc?.body && mount !== this.ctx.doc?.documentElement) {
            const pos = getStyle(this.ctx.win, mount, 'position');
            if (!this.ctx.config.flags?.preserveTipHostPosition && (!pos || pos === 'static')) {
              mount.style.position = 'relative';
            }
          }
          this.lastPosKey = '';
          this.invalidateBarCache();
        }
      }
    }

    const bottom = this.computeBottomOffset(this.activeHost, this.activeVideo, this.activeShell, styleCache, rectCache);
    this.applyStackPosition(this.activeStack, bottom, rectCache);
  }

  scheduleSync() {
    if (this.syncPending) return;
    const elapsed = Date.now() - this.lastSyncAt;
    const raf = this.ctx.win?.requestAnimationFrame;
    if (typeof raf !== 'function') {
      this.syncPosition();
      return;
    }
    this.syncPending = true;
    const runInRaf = () => {
      this.syncTimer = 0;
      this.syncRaf = raf(() => {
        this.syncPending = false;
        this.syncRaf = 0;
        this.syncPosition();
      });
    };
    if (elapsed < SYNC_MIN_INTERVAL_MS) {
      this.syncTimer = setTimeout(runInRaf, SYNC_MIN_INTERVAL_MS - elapsed);
      this.syncTimer?.unref?.();
    } else {
      runInRaf();
    }
  }

  syncBottomOffset() {
    this.syncPosition();
  }

  startTracking(host, video, shell, stack, mount = host, overlay = false) {
    if (
      this.activeHost === host &&
      this.activeMount === mount &&
      this.activeOverlay === overlay &&
      this.activeVideo === video &&
      this.activeShell === shell &&
      this.activeStack === stack &&
      this.trackTimer
    ) {
      return;
    }
    this.stopTracking();
    this.activeHost = host;
    this.activeMount = mount;
    this.activeOverlay = overlay;
    this.activeVideo = video;
    this.activeShell = shell;
    this.activeStack = stack;

    const body = this.ctx.doc?.body;
    const docEl = this.ctx.doc?.documentElement;
    const scopes = this.collectControlScopes(host, video, shell);
    let observeRoot = (shell && shell !== body && shell !== docEl && containsDeep(shell, host)) ? shell : host;
    for (const sc of scopes) {
      if (sc !== body && sc !== docEl && containsDeep(sc, observeRoot)) observeRoot = sc;
    }
    const MO = this.ctx.win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
    if (MO && observeRoot) {
      try {
        const obs = new MO(records => {
          let structureChanged = false;
          let relevant = !records?.length;
          if (records?.length) {
            for (const m of records) {
              if (m.target === stack || containsDeep(stack, m.target)) continue;
              if (m.type === 'childList') {
                structureChanged = true;
                relevant = true;
              } else {
                relevant = true;
              }
            }
          }
          if (!relevant) return;
          if (structureChanged) this.invalidateBarCache();
          this.scheduleSync();
        });
        obs.observe(observeRoot, { attributes: true, attributeFilter: TRACK_ATTRS, childList: true, subtree: true });
        for (const sc of scopes) {
          if (sc && sc !== body && sc !== docEl && sc !== observeRoot && !containsDeep(observeRoot, sc)) {
            obs.observe(sc, { attributes: true, attributeFilter: TRACK_ATTRS, childList: true, subtree: true });
          }
        }
        this.trackObserver = obs;
      } catch {}
    }

    const onViewportChange = () => this.scheduleSync();
    if (this.ctx.win?.addEventListener) {
      this.ctx.win.addEventListener('resize', onViewportChange, { passive: true });
      this.trackCleanups.push(() => this.ctx.win.removeEventListener('resize', onViewportChange, { passive: true }));
      if (this.activeOverlay) {
        this.ctx.win.addEventListener('scroll', onViewportChange, { passive: true, capture: true });
        this.trackCleanups.push(() => this.ctx.win.removeEventListener('scroll', onViewportChange, { passive: true, capture: true }));
      }
    }
    if (this.ctx.doc?.addEventListener) {
      this.ctx.doc.addEventListener('fullscreenchange', onViewportChange);
      this.trackCleanups.push(() => this.ctx.doc.removeEventListener('fullscreenchange', onViewportChange));
      const onVisibility = () => {
        if (this.ctx.doc?.visibilityState === 'hidden') this.clear();
      };
      this.ctx.doc.addEventListener('visibilitychange', onVisibility);
      this.trackCleanups.push(() => this.ctx.doc.removeEventListener('visibilitychange', onVisibility));
    }

    this.trackTimer = setInterval(() => this.scheduleSync(), TRACK_POLL_MS);
    this.trackTimer?.unref?.();
  }

  stopTracking() {
    try { this.trackObserver?.disconnect?.(); } catch {}
    this.trackObserver = null;
    clearInterval(this.trackTimer);
    this.trackTimer = null;
    clearTimeout(this.syncTimer);
    this.syncTimer = 0;
    if (this.syncRaf && typeof this.ctx.win?.cancelAnimationFrame === 'function') {
      try { this.ctx.win.cancelAnimationFrame(this.syncRaf); } catch {}
    }
    this.syncRaf = 0;
    this.syncPending = false;
    this.invalidateBarCache();
    for (const fn of this.trackCleanups.splice(0)) { try { fn(); } catch {} }
    this.activeVideo = this.activeShell = this.activeStack = null;
    this.activeMount = null;
    this.activeOverlay = false;
    this.lastBottom = null;
    this.lastPosKey = '';
  }

  ensureStack(mount, overlay) {
    let stack = null;
    for (const ch of getElementChildren(mount)) {
      if (ch.classList?.contains?.('h5-video-tip-stack')) { stack = ch; break; }
    }
    if (!stack) {
      stack = this.ctx.doc.createElement('div');
      stack.className = overlay ? 'h5-video-tip-stack h5-tip-overlay' : 'h5-video-tip-stack';
      mount.appendChild(stack);
      if (!overlay && mount !== this.ctx.doc?.body && mount !== this.ctx.doc?.documentElement) {
        const pos = getStyle(this.ctx.win, mount, 'position');
        if (!this.ctx.config.flags?.preserveTipHostPosition && (!pos || pos === 'static')) {
          mount.style.position = 'relative';
        }
      }
    } else {
      stack.classList?.toggle?.('h5-tip-overlay', overlay);
      if (mount.lastChild !== stack) mount.appendChild(stack);
    }
    return stack;
  }

  snapshotItemTops(stack, excludeEl = null) {
    const tops = new Map();
    if (!stack || !this.entries.length) return tops;
    for (const prev of this.entries) {
      const el = prev?.el;
      if (!el || el === excludeEl || el.parentNode !== stack) continue;
      const r = readRect(el);
      if (r && r.height > 0) tops.set(el, r.top);
    }
    return tops;
  }

  prepareVerticalFlip(tops) {
    const flipped = [];
    if (!tops.size) return null;
    const raf = this.ctx.win?.requestAnimationFrame;
    if (typeof raf !== 'function') return null;
    for (const el of tops.keys()) {
      el.classList?.add?.('h5-tip-flip-prep');
      this.setStyleProp(el, '--h5-tip-flip-y', '0px');
    }
    return {
      flipped,
      token: ++this.flipSeq,
      commitMeasure: () => {
        for (const [el, prevTop] of tops.entries()) {
          const after = readRect(el);
          const dy = after ? prevTop - after.top : 0;
          if (Math.abs(dy) >= 0.5) {
            this.setStyleProp(el, '--h5-tip-flip-y', `${dy.toFixed(1)}px`);
            flipped.push(el);
          } else {
            el.classList?.remove?.('h5-tip-flip-prep');
            el.style?.removeProperty?.('--h5-tip-flip-y');
          }
        }
        return flipped;
      }
    };
  }

  runVerticalFlip(flipped, token, onCommit = null) {
    if ((!flipped.length || !token) && !onCommit) return;
    if (flipped.length && token) {
      for (const el of flipped) this.flipTokens.set(el, token);
    }
    const commit = () => {
      if (flipped.length && token) {
        for (const el of flipped) {
          if (this.flipTokens.get(el) !== token || el.isConnected === false) continue;
          el.classList?.remove?.('h5-tip-flip-prep');
          el.style?.removeProperty?.('--h5-tip-flip-y');
        }
      }
      onCommit?.();
    };
    const raf = this.ctx.win?.requestAnimationFrame;
    if (typeof raf === 'function') {
      raf(() => raf(commit));
    } else {
      commit();
    }
  }

  removeEntry(entry) {
    if (!entry) return;
    clearTimeout(entry.hideTimer);
    clearTimeout(entry.removeTimer);
    entry.hideTimer = entry.removeTimer = null;
    const stack = this.activeStack;
    const remainingCount = this.entries.length - 1;
    const tops = stack && remainingCount > 0 ? this.snapshotItemTops(stack, entry.el) : new Map();
    const prep = tops.size ? this.prepareVerticalFlip(tops) : null;
    try { entry.el?.remove?.(); } catch {}
    const idx = this.entries.indexOf(entry);
    if (idx !== -1) this.entries.splice(idx, 1);
    if (prep) {
      const flipped = prep.commitMeasure();
      this.runVerticalFlip(flipped, prep.token);
    }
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
    const styleCache = new Map();
    const rectCache = new Map();
    const host = video ? this.resolveHost(video, shell, rectCache) : shell;
    if (!host) return;
    this.injectStyle(this.ctx.doc);

    const { mount, overlay } = this.resolveMount(host, video, shell, styleCache, rectCache);
    if (!mount) return;

    if ((this.activeMount && this.activeMount !== mount) || (this.activeHost && this.activeHost !== host)) {
      this.clear();
    }
    const stack = this.ensureStack(mount, overlay);

    // Position the stack before inserting item so the first toast opens directly at the target offset.
    this.startTracking(host, video, shell, stack, mount, overlay);
    if (!this.entries.length) this.invalidateBarCache();
    const bottom = this.computeBottomOffset(host, video, shell, styleCache, rectCache);
    this.applyStackPosition(stack, bottom, rectCache);

    const prevTops = this.snapshotItemTops(stack);
    const prep = prevTops.size ? this.prepareVerticalFlip(prevTops) : null;

    const item = this.ctx.doc.createElement('div');
    item.className = 'h5-video-tip-item';
    item.textContent = msg;
    stack.appendChild(item);

    const flipped = prep ? prep.commitMeasure() : [];
    const flipToken = prep ? prep.token : 0;

    const entry = { el: item, host, mount, leaving: false, hideTimer: null, removeTimer: null };
    entry.hideTimer = setTimeout(() => this.dismiss(entry), TIP_DURATION);
    entry.hideTimer?.unref?.();
    this.entries.push(entry);

    // Trigger enter slide-in & FLIP vertical glide together on the same painted frame:
    // double-rAF guarantees both `-36px` initial x and `--h5-tip-flip-y` are committed before transitioning.
    this.runVerticalFlip(flipped, flipToken, () => {
      if (!entry.leaving && item.isConnected !== false) item.classList.add('show');
    });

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
