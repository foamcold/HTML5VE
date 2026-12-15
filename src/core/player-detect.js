import { climbUp, closest, nodeMetaText } from './dom.js';

// Common HTML5 player shell selectors across mainstream open-source & commercial players.
export const BUILTIN_SHELL_SELECTOR = [
  '.dplayer',
  '.art-video-player',
  '.video-js',
  '.fluid_video_wrapper',
  '.jwplayer',
  '.plyr',
  '.xgplayer',
  '.xgplayer-container',
  '.flowplayer',
  '.shaka-video-container',
  '.bitmovinplayer-container',
  '.mejs__container',
  '.prism-player',
  '.tcp-skin',
  '.fp-player',
  '.kt-player',
  'media-player',
  '[data-player]'
].join(', ');

// Generic visible big-play / start-play controls (excluding ad controls).
export const GENERIC_PLAY_SELECTOR = [
  '.vjs-big-play-button',
  '.plyr__control--overlaid',
  '.fluid_initial_play',
  '.fluid_initial_play_button',
  '.jw-display-icon-display',
  '.dplayer-play-icon',
  '.art-state',
  '.xgplayer-start',
  '.fp-play',
  '.fp-ui'
].join(', ');

// Explicit ad-playing state classes / containers on mainstream players & ad SDKs.
const AD_STATE_SEL = [
  '.ad-showing',
  '.ad-interrupting',
  '.vjs-ad-playing',
  '.vjs-ad-loading',
  '.jw-flag-ads',
  '.fluid_ad_playing',
  '.ima-ad-container',
  '.vast-blocker',
  '.vast-player',
  '[data-ad-playing="true"]'
].join(', ');

const SKIP_AD_SEL = [
  '.ytp-skip-ad-button',
  '.ytp-ad-skip-button',
  '.ytp-ad-skip-button-modern',
  '.skip_button',
  '.vast_skip_button',
  '.vjs-skip-ad',
  '.jw-skip',
  '[class*="skip-ad"]',
  '[class*="skip_ad"]',
  '[class*="ad-skip"]',
  '[class*="ad_skip"]',
  '[id*="skip-ad"]',
  '[id*="skip_ad"]'
].join(', ');

// Video-surface gesture / blank click layers used by modern players (e.g. Vidstack, Youku).
export const GESTURE_SURFACE_SELECTOR = [
  '[data-h5ve-surface]',
  'media-gesture',
  '.vds-gesture',
  '.vds-gestures',
  '.vds-blocker',
  '.vds-controls-spacer',
  '#playerMouseWheel',
  '.kui-dashboard-display-panel',
  '.kui-message-layer-0',
  '.kui-message-information',
  '.kui-watermark-0',
  '.kui-aiinfo-layer-0',
  '[class*="DivMediaCardOverlay"]',
  '[class*="DivBasicPlayerWrapper"]',
  '[data-e2e="browse-video"]',
  '[data-cinema-mode-player-interaction-layer]',
  '.xg-video-container'
].join(', ');

// Token-bounded matching to avoid false positives on words like "header", "shadow", "ready", "load", "pad", "vds-blocker", "vds-poster".
const AD_TOKEN_RE = /(?:^|[\s_:/-])(ads?|adv|advert(?:ising|isement)?|preroll|midroll|postroll|vast|vpaid|ima|exoclick|juicyads|trafficjunky|popunder|promo|sponsor(?:ed)?|commercial|dismiss|consent|agegate|paywall|captcha|verify|unmute|popup|modal|dialog)(?:$|[\s_:/-])/i;
const AD_COMPOUND_RE = /(?:skip[-_]?ad|ad[-_]?skip|vast[-_]?skip|vast[-_]?blocker|ad[-_]?overlay|ad[-_]?container|ad[-_]?blocker|ad[-_]?click|ad[-_]?wrap|ad[-_]?layer|ad[-_]?banner|banner[-_]?ad|big[-_]?play|start[-_]?play|click[-_]?to[-_]?play|play[-_]?overlay|age[-_]?gate|close[-_]?ad)/i;
// Strict matcher for ad <video> containers so page-level decorative classes (e.g. "has-promo") never demote real videos.
const AD_VIDEO_RE = /(?:^|[\s_:/-])(preroll|midroll|postroll|vast|vpaid|ima|ad[-_]?video|video[-_]?ad|ad[-_]?player|ad[-_]?container|ad[-_]?slot|commercial)(?:$|[\s_:/-])/i;
const OVERLAY_ACTION_TEXT_RE = /skip|跳过|关闭广告|close\s*ad|continue|继续播放|点击播放|click\s*to\s*play|unmute|取消静音|进入播放|watch\s*now|广告|\bads?\b/i;
const SHELL_NAME_RE = /(?:^|[\s_-])(player|video[-_]?box|video[-_]?wrap|video[-_]?wrapper|video[-_]?container|media[-_]?player|movie[-_]?player|embed[-_]?player|vjs|jwplayer|plyr|fluid|dplayer|xgplayer|artplayer|flowplayer|clappr)(?:$|[\s_-])/i;
const PAGE_CONTAINER_SEL = 'body, html, main, article, section, header, footer, nav, aside';

const splitCamel = s => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2');

const matchesSafe = (el, sel) => {
  try { return !!(el && el.nodeType === 1 && el.matches?.(sel)); } catch { return false; }
};

export const isElementRendered = (win, el, { ignoreOpacity = false } = {}) => {
  if (!el || el.nodeType !== 1 || el.isConnected === false || el.hidden) return false;
  try {
    const st = win?.getComputedStyle?.(el);
    if (st) {
      if (st.display === 'none' || st.visibility === 'hidden' || st.visibility === 'collapse') return false;
      if (!ignoreOpacity) {
        const op = parseFloat(st.opacity);
        if (Number.isFinite(op) && op <= 0.01) return false;
      }
    }
  } catch {}
  try {
    const r = el.getBoundingClientRect?.();
    if (r && Number.isFinite(r.width) && Number.isFinite(r.height)) return r.width > 1 && r.height > 1;
  } catch {}
  return (Number(el.offsetWidth) || 0) > 1 && (Number(el.offsetHeight) || 0) > 1;
};

export const findVideoRenderCanvas = (win, video) => {
  if (!video || video.nodeType !== 1) return null;
  const check = node => {
    if (!node || !isElementRendered(win, node)) return null;
    if (String(node.tagName || '').toUpperCase() === 'CANVAS') return node;
    try {
      for (const c of node.querySelectorAll?.('canvas') || []) {
        if (isElementRendered(win, c)) return c;
      }
    } catch {}
    return null;
  };
  for (let p = climbUp(video), d = 0; p && d < 2; p = climbUp(p), d++) {
    try {
      for (const sr of p.querySelectorAll?.('tt-vod-sr-wrap') || []) {
        const c = check(sr);
        if (c) return c;
      }
    } catch {}
  }
  return null;
};

export const isClickableRendered = (win, el) => {
  if (!isElementRendered(win, el)) return false;
  try {
    if (win?.getComputedStyle?.(el)?.pointerEvents === 'none') return false;
  } catch {}
  return true;
};

export const isVideoRendered = (win, doc, video) => {
  if (!video || video.isConnected === false) return false;
  if (doc?.pictureInPictureElement === video) return true;
  if (!isElementRendered(win, video)) {
    if (!(isElementRendered(win, video, { ignoreOpacity: true }) && findVideoRenderCanvas(win, video))) {
      return false;
    }
  }
  // Also guard against hidden ancestor container (e.g. hidden ad/inactive wrapper)
  const stop = doc?.body || doc?.documentElement;
  for (let p = climbUp(video), d = 0; p && p !== stop && d < 5; p = climbUp(p), d++) {
    if (p.nodeType !== 1) continue;
    try {
      const st = win?.getComputedStyle?.(p);
      if (st && (st.display === 'none' || st.visibility === 'hidden')) return false;
    } catch {}
  }
  return true;
};

export const hasVideoSource = video => {
  if (!video) return false;
  if (video.srcObject || video.srcConfig) return true;
  if (String(video.currentSrc || video.src || video._currentSrc || '').trim()) return true;
  try {
    if (video.querySelector?.('source[src]')) return true;
  } catch {}
  return Number(video.readyState) > 0;
};

export const isAdNode = node => {
  if (!node || node.nodeType !== 1) return false;
  if (matchesSafe(node, AD_STATE_SEL) || matchesSafe(node, SKIP_AD_SEL)) return true;
  const meta = splitCamel(nodeMetaText(node));
  if (AD_COMPOUND_RE.test(meta) || AD_TOKEN_RE.test(meta)) return true;
  const ds = node.dataset;
  if (ds && typeof ds === 'object') {
    for (const [k, v] of Object.entries(ds)) {
      const pair = splitCamel(`${k} ${String(v).slice(0, 32)}`);
      if (AD_COMPOUND_RE.test(pair) || AD_TOKEN_RE.test(pair)) return true;
    }
  }
  return false;
};

export const isAdVideo = (video, doc) => {
  if (!video) return false;
  const stop = doc?.body || doc?.documentElement;
  for (let n = video, d = 0; n && n !== stop && d < 5; n = climbUp(n), d++) {
    if (n.nodeType !== 1) continue;
    if (matchesSafe(n, AD_STATE_SEL)) return true;
    const meta = splitCamel(nodeMetaText(n));
    if (AD_VIDEO_RE.test(meta)) return true;
  }
  return false;
};

export const isAdShowing = (win, doc, video, shell) => {
  if (!video) return false;
  const stop = doc?.body || doc?.documentElement;
  for (let n = video, d = 0; n && n !== stop && d < 6; n = climbUp(n), d++) {
    if (matchesSafe(n, AD_STATE_SEL)) return true;
  }
  const root = shell && shell !== stop ? shell : video.parentElement;
  if (!root || root === stop || !root.querySelectorAll) return false;
  if (matchesSafe(root, AD_STATE_SEL)) return true;
  try {
    for (const el of root.querySelectorAll(`${AD_STATE_SEL}, ${SKIP_AD_SEL}`)) {
      if (el !== video && isClickableRendered(win, el)) return true;
    }
  } catch {}
  return false;
};

const INLINE_TEXT_TAGS = /^(?:SPAN|B|STRONG|EM|I|SMALL|FONT|LABEL|P)$/;

export const getDirectActionText = node => {
  if (!node || node.nodeType !== 1) return '';
  // Only inspect leaf / inline-text nodes; never aggregate text from layout wrappers (e.g. media-video-layout).
  let text = '';
  for (const child of node.childNodes || []) {
    if (child.nodeType === 3) {
      text += child.data || '';
    } else if (child.nodeType === 1) {
      if (!INLINE_TEXT_TAGS.test(String(child.tagName || '').toUpperCase())) return '';
      if (child.querySelector?.('div, button, input, video, iframe')) return '';
      text += child.textContent || '';
    }
  }
  if (!text && !node.childNodes?.length && typeof node.textContent === 'string') text = node.textContent;
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= 48 ? trimmed : '';
};

export const isOverlayInteractiveNode = (node, { win, video, shell } = {}) => {
  if (!node || node.nodeType !== 1) return false;
  if (node === video || node === shell) return false;
  if (matchesSafe(node, GESTURE_SURFACE_SELECTOR)) return false;
  const tag = String(node.tagName || '').toUpperCase();
  if (tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') return true;
  if (isAdNode(node)) return true;
  const txt = getDirectActionText(node);
  if (txt && OVERLAY_ACTION_TEXT_RE.test(txt)) return true;
  return false;
};

export const findBuiltInShell = video => {
  if (!video) return null;
  if (matchesSafe(video, '.dplayer-video')) {
    const dp = closest(video, '.dplayer');
    dp?.closest?.('body > *')?.classList?.add('gm-dp-zTop');
    return dp;
  }
  if (matchesSafe(video, '.art-video') && matchesSafe(video.parentNode, '.art-video-player')) {
    const art = video.parentNode;
    art.closest?.('body > *')?.classList?.add('gm-dp-zTop');
    return art;
  }
  return closest(video, BUILTIN_SHELL_SELECTOR);
};

export const findSmartPlayerContainer = (ctx, video) => {
  const body = ctx.doc.body || ctx.doc.documentElement;
  if (!video) return body;
  const builtIn = findBuiltInShell(video);
  if (builtIn) return builtIn;

  let el = video;
  let p = climbUp(el);
  const w = Number(video.clientWidth) || Number(video.offsetWidth) || 0;
  const h = Number(video.clientHeight) || Number(video.offsetHeight) || 0;
  const baseArea = Math.max(1, w * h);

  while (p && p !== body && p !== ctx.doc.documentElement) {
    if (p.nodeType !== 1) { p = climbUp(p); continue; }
    const pw = Number(p.clientWidth) || Number(p.offsetWidth) || 0;
    const ph = Number(p.clientHeight) || Number(p.offsetHeight) || 0;
    const tightFit = pw - w < 8 && ph - h < 8;
    // Allow player wrapper that includes a standard bottom/top control bar (<= 96px extra) and carries player semantics.
    const namedWrapper = !matchesSafe(p, PAGE_CONTAINER_SEL) &&
      SHELL_NAME_RE.test(nodeMetaText(p)) &&
      pw <= w * 1.25 + 24 && ph <= h + 96 &&
      pw * ph <= baseArea * 2.2 &&
      (p.getElementsByTagName?.('video')?.length || 1) === 1;
    if (!tightFit && !namedWrapper) break;
    el = p;
    p = climbUp(el);
  }
  return el || video;
};

export const findVisiblePlayTrigger = (win, shell, video) => {
  if (!shell || !shell.querySelectorAll) return null;
  try {
    for (const el of shell.querySelectorAll(GENERIC_PLAY_SELECTOR)) {
      if (el !== video && !isAdNode(el) && isElementRendered(win, el)) return el;
    }
  } catch {}
  return null;
};

export const canTakeOverLeftClick = (ev, session, win, doc) => {
  const video = session?.video;
  if (!video) return false;
  // Never hijack clicks while an ad / skip-ad layer is active.
  if (isAdShowing(win, doc, video, session.shell)) return false;
  // If the video has no media source yet, the site likely initializes it on user click.
  if (!hasVideoSource(video)) return false;
  // If the video has never started playing yet and the user clicked an overlay above it
  // (e.g. poster, big play overlay, click-to-play / pre-roll blocker), pass through to site.
  const neverPlayed = video.paused && Number(video.currentTime || 0) === 0 && !(video.played && video.played.length > 0);
  if (neverPlayed && ev?.target && ev.target !== video) return false;
  return true;
};
