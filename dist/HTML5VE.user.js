// ==UserScript==
// @name             HTML5视频增强
// @name:en          HTML5 Video Enhancement
// @namespace        https://greasyfork.org/users/1015451
// @version          5.2.5
// @description      面向全站点的 HTML5 视频增强：截图、画中画、缓存、网页全屏、静音切换、默认播放速度与按站点倍速/音量记忆、每个功能可绑定多个键盘按键或鼠标左右中侧键（含长按/短按两套独立设置）、可自定义快进与音量跨度、可突破 100% 的音量上限（最高 300%）、0-9 数字键跳转、自定义进度比例、快捷键搜索翻页、跨框架扩展，并保留主流视频网站专项适配（含 YouTube / TikTok）。
// @description:en   Global HTML5 video enhancer: screenshots, picture-in-picture, caching, web fullscreen, mute toggle, default playback speed with per-site speed & volume memory, multiple keyboard or mouse shortcuts per action (separate tap and hold bindings), customizable seek/volume intervals and a volume ceiling above 100% (up to 300%), configurable 0-9 digit seeking targets, searchable paginated shortcut settings, cross-iframe support, and site-specific adapters including YouTube and TikTok.
// @author           foamcold
// @license          MIT
// @icon             data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="%236366f1"/><stop offset="100%" stop-color="%23ec4899"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(%23g)"/><polygon points="22,18 22,46 46,32" fill="%23ffffff"/><path d="M48 12 L50 18 L56 20 L50 22 L48 28 L46 22 L40 20 L46 18 Z" fill="%23fde047"/></svg>
// @run-at           document-start
// @grant            GM_addStyle
// @grant            GM_setValue
// @grant            GM_getValue
// @grant            GM_registerMenuCommand
// @grant            GM_xmlhttpRequest
// @grant            unsafeWindow
// @connect          vdn.apps.cntv.cn
// @connect          *
// @match            *://*/*
// @exclude          *://challenges.cloudflare.com/*
// @exclude          *://*.challenges.cloudflare.com/*
// @exclude          *://*/cdn-cgi/challenge-platform/*
// ==/UserScript==

// Built from 36 ES modules.
// Module index:
//   01. core/dom.js
//   02. adapters/baidu.js
//   03. adapters/bilibili.js
//   04. adapters/cctv.js
//   05. core/player-detect.js
//   06. player/fullscreen.js
//   07. adapters/douyin.js
//   08. core/config.js
//   09. adapters/iqiyi.js
//   10. adapters/simple.js
//   11. player/mp4-capture.js
//   12. player/screenshot.js
//   13. adapters/tencent.js
//   14. core/keys.js
//   15. adapters/tiktok.js
//   16. adapters/x-twitter.js
//   17. adapters/youku.js
//   18. adapters/youtube.js
//   19. adapters/index.js
//   20. core/i18n.js
//   21. core/context.js
//   22. core/popup-guard.js
//   23. core/video-registry.js
//   24. input/actions.js
//   25. input/frame-bridge.js
//   26. input/mouse.js
//   27. input/hotkeys.js
//   28. player/audio-boost.js
//   29. player/memory.js
//   30. player/rotation.js
//   31. player/seek.js
//   32. player/tip.js
//   33. player/session.js
//   34. ui/panel.css.js
//   35. ui/settings-panel.js
//   36. main.js

(function () {
'use strict';

// === core/dom.js ===
const mod_core_dom = (() => {
  const MIN_VISIBLE_AREA = 100;

   const EDITABLE_SELECTOR =
    'textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"]';
   const INTERACTIVE_SELECTOR =
    'button, summary, a[href], area[href], [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [aria-haspopup]';
   const LINK_SELECTOR = 'a[href], area[href], [role="link"]';
  const NON_TYPING_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'hidden']);

  // Keep the site preference key at the registrable-label level for common
  // delegated and country-code suffixes. This avoids sharing settings between
  // unrelated sites such as example.co.uk and another.co.uk while retaining the
  // short adapter ids used throughout the project.
  const PUBLIC_SUFFIXES = new Set([
    'com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'biz', 'info', 'name', 'pro', 'mobi', 'me', 'tv', 'cc',
    'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'com.hk', 'com.tw',
    'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'com.nz', 'co.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp',
    'co.kr', 'ne.kr', 'or.kr', 'com.sg', 'com.my', 'com.br', 'com.mx', 'com.tr', 'co.in', 'firm.in', 'net.in',
    'org.in', 'gen.in', 'ind.in', 'co.za', 'co.il', 'com.ru', 'co.id', 'com.ar', 'com.pl', 'com.ua', 'github.io',
    'blogspot.com', 'appspot.com', 'vercel.app', 'pages.dev'
  ]);

   const q = (doc, sel, parent) => (parent || doc)?.querySelector?.(sel) || null;
   const qa = (doc, sel, parent) => Array.from((parent || doc)?.querySelectorAll?.(sel) || []);
   const sleep = ms => new Promise(r => setTimeout(r, ms));
   const r1 = (re, s) => re.exec(s)?.[1] || false;

   const getMainDomain = host => {
    const normalized = String(host || '').trim().toLowerCase().replace(/\.$/, '');
    if (!normalized) return '';
    if (normalized.includes(':') || /^\d+(?:\.\d+){3}$/.test(normalized)) return normalized;
    const parts = normalized.split('.').filter(Boolean);
    if (parts.length < 2) return parts[0] || '';
    let suffixLabels = 1;
    for (let count = Math.min(3, parts.length - 1); count >= 1; count--) {
      if (PUBLIC_SUFFIXES.has(parts.slice(-count).join('.'))) {
        suffixLabels = count;
        break;
      }
    }
    return parts[Math.max(0, parts.length - suffixLabels - 1)];
  };

   const getStyle = (win, el, prop) => {
    if (!el) return '';
    if (el.style?.[prop]) return el.style[prop];
    const view = win || (typeof window !== 'undefined' ? window : null);
    if (!view?.getComputedStyle) return '';
    const cs = view.getComputedStyle(el, '');
    return cs?.getPropertyValue(prop.replace(/([A-Z])/g, '-$1').toLowerCase()) || '';
  };

   const clearChildren = node => {
    while (node?.firstChild) node.removeChild(node.firstChild);
  };

   const appendNodes = (parent, children = []) => {
    for (const child of (Array.isArray(children) ? children : [children]).flat()) {
      if (child === null || child === undefined || child === false) continue;
      parent.appendChild(child.nodeType ? child : parent.ownerDocument.createTextNode(String(child)));
    }
    return parent;
  };

   const h = (doc, tag, attrs = {}, children = []) => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    return appendNodes(el, children);
  };

   const doClick = (doc, target) => {
    const el = typeof target === 'string' ? q(doc, target) : target;
    if (!el) return;
    if (typeof el.click === 'function') el.click();
    else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  };

   const clickDualButton = (doc, win, btn) => {
    if (!btn) return;
    const self = !btn.nextElementSibling || getStyle(win, btn, 'display') !== 'none';
    doClick(doc, self ? btn : btn.nextElementSibling);
  };

   const polling = (doc, cb, cond, stop = true, interval = 300) => {
    const fn = typeof cond === 'string' ? () => q(doc, cond) : cond;
    const timer = setInterval(() => {
      const res = fn();
      if (!res) return;
      if (stop) clearInterval(timer);
      cb(res);
    }, interval);
    timer?.unref?.();
    return timer;
  };

   const climbUp = el => {
    const p = el?.parentNode;
    return p && p.nodeType === 11 && p.host ? p.host : p;
  };

   const containsDeep = (container, child) => {
    if (!container || !child) return false;
    try {
      if (container.contains?.(child)) return true;
    } catch {}
    for (let node = child; node; node = climbUp(node)) {
      if (node === container) return true;
    }
    return false;
  };

   const closest = (node, selector, stopNode) => {
    for (let el = node; el && el !== stopNode; el = climbUp(el)) {
      if (el.nodeType === 1 && el.matches?.(selector)) return el;
    }
    return null;
  };

   const eventPath = event => {
    if (typeof event?.composedPath === 'function') {
      const p = event.composedPath();
      if (p?.length) return p;
    }
    const path = [];
    for (let node = event?.target; node; node = climbUp(node)) path.push(node);
    return path;
  };

   const eventPathHas = (event, selector) =>
    eventPath(event).some(n => n?.nodeType === 1 && n.matches?.(selector));

   const isLinkActivationTarget = event =>
    eventPathHas(event, LINK_SELECTOR) || !!closest(event?.target, LINK_SELECTOR);

   const getDeepActiveElement = doc => {
    let el = doc?.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  };

   const isEditableTarget = el => {
    if (!el || el.nodeType !== 1) return false;
    if (el.matches?.('input')) {
      const type = String(el.type || el.getAttribute?.('type') || 'text').toLowerCase();
      return !NON_TYPING_INPUTS.has(type);
    }
    return !!(el.isContentEditable || el.matches?.(EDITABLE_SELECTOR) || el.closest?.(EDITABLE_SELECTOR));
  };

   const isTypingContext = (doc, event) =>
    doc?.designMode === 'on' ||
    isEditableTarget(getDeepActiveElement(doc)) ||
    isEditableTarget(event?.target) ||
    eventPath(event).some(isEditableTarget);

   const isInteractiveTarget = el =>
    !!(el && el.nodeType === 1 && (el.matches?.(INTERACTIVE_SELECTOR) || el.closest?.(INTERACTIVE_SELECTOR)));

   const isInteractiveContext = (doc, event) =>
    isInteractiveTarget(getDeepActiveElement(doc)) ||
    isInteractiveTarget(event?.target) ||
    eventPath(event).some(isInteractiveTarget);

   const isNativeMediaControlContext = (doc, event, video) => {
    if (!video?.controls) return false;
    const active = getDeepActiveElement(doc);
    return active === video || (event?.target === video && doc?.activeElement === video);
  };

  const KEEP_FOCUS_SEL = 'dialog[open], [role="dialog"], [role="alertdialog"], .h5-enhanced-sidebar';

   const shouldReleaseControlFocus = (doc, el, session) => {
    if (!el || el.nodeType !== 1 || !session?.video) return false;
    const body = doc?.body;
    const docEl = doc?.documentElement;
    if (el === body || el === docEl) return false;
    if (isEditableTarget(el)) return false;
    if (el.getAttribute?.('aria-expanded') === 'true') return false;
    if (closest(el, KEEP_FOCUS_SEL)) return false;
    if (el === session.video) return true;
    const shell = session.shell;
    if (shell && shell !== body && shell !== docEl) {
      return el === shell || containsDeep(shell, el);
    }
    return containsDeep(session.video.parentElement, el);
  };

   const releasePlayerControlFocus = (doc, session) => {
    try {
      const active = getDeepActiveElement(doc);
      if (!shouldReleaseControlFocus(doc, active, session)) return false;
      active.blur?.();
      const topActive = doc?.activeElement;
      if (topActive && topActive !== active && shouldReleaseControlFocus(doc, topActive, session)) {
        topActive.blur?.();
      }
      return true;
    } catch {
      return false;
    }
  };

   const isCloudflareChallengeUrl = loc => {
    const host = String(loc?.hostname || '').toLowerCase();
    const path = String(loc?.pathname || '').toLowerCase();
    const search = String(loc?.search || '');
    return host === 'challenges.cloudflare.com' ||
      host.endsWith('.challenges.cloudflare.com') ||
      path.includes('/cdn-cgi/challenge-platform/') ||
      /(?:^|[?&])__cf_chl_(?:tk|rt_tk)=/i.test(search);
  };

   const isCloudflareChallengeDocument = (doc, loc = doc?.location) => {
    if (isCloudflareChallengeUrl(loc)) return true;
    if (!doc?.querySelector) return false;
    if (doc.querySelector('#challenge-running, #challenge-stage, form#challenge-form, .cf-challenge, [data-testid="challenge-stage"]')) {
      return true;
    }
    return /^(just a moment|attention required!?)/i.test(String(doc.title || '').trim()) &&
      !!doc.querySelector('[class*="cf-"], [id*="cf-"]');
  };

   const viewArea = (win, doc, el) => {
    if (!el || typeof el.getBoundingClientRect !== 'function') return 0;
    const r = el.getBoundingClientRect();
    const vw = win.innerWidth || doc?.documentElement?.clientWidth || 0;
    const vh = win.innerHeight || doc?.documentElement?.clientHeight || 0;
    return Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) *
      Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
  };

   const isVisibleEnough = (win, doc, el) => viewArea(win, doc, el) >= MIN_VISIBLE_AREA;

   const stopEvent = event => {
    if (!event) return;
    try { event.stopImmediatePropagation?.(); } catch {}
    try { event.stopPropagation?.(); } catch {}
    try { if (event.cancelable !== false) event.preventDefault?.(); } catch {}
  };

   const goNextByNumberedUrl = loc => {
    const s = loc.pathname;
    const m = s.match(/(\d+)(\D*)$/);
    if (!m) return false;
    loc.assign(s.slice(0, m.index) + (+m[1] + 1) + m[2]);
    return true;
  };

   const nodeMetaText = el => {
    if (!el || el.nodeType !== 1) return '';
    const cls = typeof el.className === 'string' ? el.className : el.getAttribute?.('class') || '';
    return `${el.tagName || ''} ${el.id || ''} ${cls} ${el.getAttribute?.('aria-label') || ''} ${el.getAttribute?.('title') || ''}`;
  };

  return { MIN_VISIBLE_AREA, INTERACTIVE_SELECTOR, LINK_SELECTOR, q, qa, sleep, r1, getMainDomain, getStyle, clearChildren, appendNodes, h, doClick, clickDualButton, polling, climbUp, containsDeep, closest, eventPath, isLinkActivationTarget, getDeepActiveElement, isEditableTarget, isTypingContext, releasePlayerControlFocus, isCloudflareChallengeDocument, viewArea, isVisibleEnough, stopEvent, goNextByNumberedUrl, nodeMetaText };
})();

// === adapters/baidu.js ===
const mod_adapters_baidu = (() => {
  const { closest } = mod_core_dom;

  const BAIDU_PAN_HOST_RE = /(?:^|\.)(?:pan|yun)\.baidu\.com$/i;
  const BAIDU_AD_CONTAINER_SEL = '.vp-ad-video-container, .vp-video__player--ad-video';
  const BAIDU_AD_SRC_RE = /\/issue\/netdisk\/vip\/video\//i;
  const BAIDU_PAN_CSS = `
  .vp-video .vp-video__player .video-js .vjs-tech[data-h5-angle] {
    top: 0 !important;
    left: 0 !important;
  }
  `;

   const createBaiduAdapter = ctx => ({
    id: 'baidu-pan',
    match: () => ctx.domain === 'baidu' && BAIDU_PAN_HOST_RE.test(ctx.host),
    selectors: {
      shell: '.vp-file-video-container, .vp-video__player--file-video, .video-js',
      fullscreen: '.vp-video__control-bar--button[title="全屏"], .vjs-fullscreen-control',
      play: '.vp-video__control-bar--button.play-toggle, .vjs-play-control',
      next: '.vp-video__control-bar--button[title="下一集"]:not(.is-disabled)',
      tipHost: '.vp-file-video-container, .vp-video__player'
    },
    isIgnoredVideo(video) {
      if (!video) return false;
      if (closest(video, BAIDU_AD_CONTAINER_SEL)) return true;
      const src = String(video.currentSrc || video.src || '');
      return BAIDU_AD_SRC_RE.test(src);
    },
    setup() {
      ctx.addStyle(BAIDU_PAN_CSS);
    }
  });

  return { createBaiduAdapter };
})();

// === adapters/bilibili.js ===
const mod_adapters_bilibili = (() => {
  const { doClick, polling } = mod_core_dom;

  const BILI_AUTO_WEBFS_KEY = 'autoBilibiliWebFullscreen';
   const BILI_SCROLL_WEBFS_KEY = 'bilibiliWebFullscreenScroll';
  const WATCH_PATH_RE = /^\/(?:video|bangumi\/play|list)\//i;

  const BILI_CSS = `
  html.h5ve-bili-webfs,
  html.h5ve-bili-preload {
    overflow-x: hidden !important;
    overflow-y: auto !important;
    height: auto !important;
  }
  body.h5ve-bili-webfs,
  html.h5ve-bili-preload body {
    position: static !important;
    inset: auto !important;
    width: 100% !important;
    height: auto !important;
    overflow: visible !important;
  }
  body.h5ve-bili-webfs #biliMainHeader,
  body.h5ve-bili-webfs .bili-header,
  body.h5ve-bili-webfs .custom-navbar,
  body.h5ve-bili-webfs .fixed-sidenav-storage,
  body.h5ve-bili-webfs #bilibili-player-placeholder,
  body.webscreen-fix .custom-navbar,
  html.h5ve-bili-webfs .custom-navbar,
  html.h5ve-bili-preload #biliMainHeader,
  html.h5ve-bili-preload .bili-header,
  html.h5ve-bili-preload .custom-navbar,
  html.h5ve-bili-preload .be-settings > .sidebar,
  html.h5ve-bili-preload .fixed-sidenav-storage,
  html.h5ve-bili-preload #bilibili-player-placeholder,
  html.h5ve-bili-preload .bpx-player-sending-area,
  body.h5ve-bili-webfs .bpx-player-container:not([data-screen="web"]):not([data-screen="full"]) .bpx-player-sending-area {
    display: none !important;
  }
  body.h5ve-bili-webfs .be-settings > .sidebar,
  body.webscreen-fix .be-settings > .sidebar,
  html.h5ve-bili-webfs .be-settings > .sidebar {
    z-index: 1 !important;
  }
  body.h5ve-bili-webfs.custom-navbar-loading::after,
  body.webscreen-fix.custom-navbar-loading::after,
  html.h5ve-bili-webfs body.custom-navbar-loading::after,
  html.h5ve-bili-preload body.custom-navbar-loading::after {
    display: none !important;
    content: none !important;
  }
  body.h5ve-bili-webfs #app,
  body.h5ve-bili-webfs .app-v1,
  html.h5ve-bili-preload #app,
  html.h5ve-bili-preload .app-v1 {
    width: 100% !important;
    max-width: none !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  body.h5ve-bili-webfs #mirror-vdcon.video-container-v1,
  body.h5ve-bili-webfs .video-container-v1,
  html.h5ve-bili-preload #mirror-vdcon.video-container-v1,
  html.h5ve-bili-preload .video-container-v1 {
    display: grid !important;
    grid-template-columns: minmax(16px, 1fr) minmax(0, 1020px) 360px minmax(16px, 1fr) !important;
    column-gap: 30px !important;
    row-gap: 0 !important;
    width: 100% !important;
    max-width: none !important;
    margin: 0 !important;
    padding: 0 0 48px 0 !important;
  }
  body.h5ve-bili-webfs .left-container,
  html.h5ve-bili-preload .left-container {
    display: contents !important;
  }
  body.h5ve-bili-webfs .left-container > :not(#playerWrap):not(.player-wrap),
  html.h5ve-bili-preload .left-container > :not(#playerWrap):not(.player-wrap) {
    grid-column: 2 !important;
    width: 100% !important;
    max-width: 100% !important;
  }
  body.h5ve-bili-webfs .video-container-v1 #playerWrap,
  body.h5ve-bili-webfs .video-container-v1 .player-wrap,
  html.h5ve-bili-preload .video-container-v1 #playerWrap,
  html.h5ve-bili-preload .video-container-v1 .player-wrap {
    grid-column: 1 / -1 !important;
    grid-row: 1 !important;
    width: 100% !important;
    height: 100vh !important;
    min-height: 100vh !important;
    max-height: 100vh !important;
    margin: 0 !important;
    padding: 0 !important;
    position: relative !important;
    top: 0 !important;
    left: 0 !important;
    z-index: 10 !important;
    background: #000 !important;
  }
  body.h5ve-bili-webfs .video-container-v1 #bilibili-player,
  html.h5ve-bili-preload .video-container-v1 #bilibili-player {
    position: relative !important;
    inset: auto !important;
    width: 100% !important;
    height: 100% !important;
    z-index: 10 !important;
    background: #000 !important;
  }
  body.h5ve-bili-webfs .bpx-player-container:not([data-screen="full"]).bpx-state-no-cursor,
  body.h5ve-bili-webfs .bpx-player-container:not([data-screen="full"]).bpx-state-no-cursor :is(.bpx-player-video-perch, .bpx-player-video-area, .bpx-player-video-wrap, video) {
    cursor: auto !important;
  }
  body.h5ve-bili-webfs .right-container,
  html.h5ve-bili-preload .right-container {
    grid-column: 3 !important;
    grid-row: 2 / span 24 !important;
    width: 100% !important;
    margin: 16px 0 0 0 !important;
    padding: 0 !important;
    position: relative !important;
    top: auto !important;
  }
  body.h5ve-bili-webfs .right-container .right-container-inner,
  html.h5ve-bili-preload .right-container .right-container-inner {
    position: static !important;
    top: auto !important;
  }
  body.h5ve-bili-webfs #viewbox_report,
  html.h5ve-bili-preload #viewbox_report {
    margin-top: 16px !important;
    padding-top: 8px !important;
    height: auto !important;
  }
  @media (max-width: 960px) {
    body.h5ve-bili-webfs #mirror-vdcon.video-container-v1,
    body.h5ve-bili-webfs .video-container-v1,
    html.h5ve-bili-preload #mirror-vdcon.video-container-v1,
    html.h5ve-bili-preload .video-container-v1 {
      grid-template-columns: 16px minmax(0, 1fr) 16px !important;
      column-gap: 0 !important;
    }
    body.h5ve-bili-webfs .left-container > :not(#playerWrap):not(.player-wrap),
    html.h5ve-bili-preload .left-container > :not(#playerWrap):not(.player-wrap) {
      grid-column: 2 !important;
    }
    body.h5ve-bili-webfs .right-container,
    html.h5ve-bili-preload .right-container {
      grid-column: 2 !important;
      grid-row: auto !important;
    }
  }
  `;

   const createBilibiliAdapter = ctx => {
    const isWatchPage = () => {
      if (String(ctx.host || '').startsWith('live.')) return false;
      const p = String(ctx.loc?.pathname || ctx.path || '');
      return WATCH_PATH_RE.test(p);
    };

    // Centralize Bilibili screen-mode detection so wheel blocking, layout classes, auto-enter and
    // isWebFullscreen() all agree. Native fullscreen can leave stale webscreen-fix/mode-webscreen
    // markers behind, so it must win over the web-fullscreen DOM markers.
    const getBiliScreenMode = () => {
      const doc = ctx.doc;
      if (!doc) return 'normal';
      const media = ctx.query?.('.bpx-player-container');
      const nativeFs = !!(
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement ||
        doc.fullscreen || doc.webkitIsFullScreen || doc.mozFullScreen
      );
      if (nativeFs || media?.getAttribute?.('data-screen') === 'full') return 'native';
      if (doc.body?.classList?.contains('webscreen-fix')) return 'web';
      if (doc.getElementById?.('bilibili-player')?.classList?.contains('mode-webscreen')) return 'web';
      if (media?.getAttribute?.('data-screen') === 'web') return 'web';
      return 'normal';
    };

    const isBiliWebFs = () => getBiliScreenMode() === 'web';

    const isScrollEnabled = () => ctx.GM?.getValue?.(BILI_SCROLL_WEBFS_KEY, true) !== false;
    let syncWebFs = () => {};
    let scheduleAutoEnter = () => {};

    return {
      id: 'bilibili',
      match: () => ctx.domain === 'bilibili',
      selectors: {
        shell: '#bilibili-player',
        next: '.bpx-player-ctrl-next',
        webFullscreen: '.bpx-player-ctrl-web',
        fullscreen: '.bpx-player-ctrl-full',
        tipHost: '.bpx-player-video-area, .bpx-player-primary-area, #bilibili-player'
      },

      isWebFullscreen: () => isBiliWebFs(),

      onVideoChange() {
        syncWebFs();
        scheduleAutoEnter(false);
      },

      setup() {
        if (String(ctx.host || '').startsWith('live.')) ctx.mergeConfig({ isLive: true });
        const cleanups = [];
        // Inject synchronously into documentElement before <body> parses so document-start never flashes
        // even when GM_addStyle delegates through async extension IPC (e.g. Tampermonkey MV3).
        try {
          const doc = ctx.doc;
          if (doc?.documentElement && !doc.getElementById?.('h5ve-bili-style')) {
            const st = doc.createElement('style');
            st.id = 'h5ve-bili-style';
            st.textContent = BILI_CSS;
            (doc.head || doc.documentElement).appendChild(st);
            cleanups.push(() => { try { st.remove?.(); } catch {} });
          }
        } catch {}
        ctx.addStyle(BILI_CSS);
        let destroyed = false;
        let autoTimer = null;
        let autoObs = null;
        let triggeredKey = '';
        let observedNodes = new WeakSet();
        let wasWebFs = false;
        let prevScreenMode = 'normal';
        let syncWheelBlockers = () => {};

        const setPreload = on => {
          ctx.doc?.documentElement?.classList?.toggle('h5ve-bili-preload', !!on);
        };

        const stopAutoWatch = () => {
          if (autoTimer) {
            clearTimeout(autoTimer);
            autoTimer = null;
          }
          if (autoObs) {
            try { autoObs.disconnect(); } catch {}
            autoObs = null;
          }
        };

        const attachStateObservers = () => {
          const MO = ctx.win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
          if (!MO || destroyed) return;
          const targets = [
            ctx.doc?.body,
            ctx.doc?.getElementById?.('bilibili-player'),
            ctx.query?.('.bpx-player-container')
          ].filter(Boolean);
          for (const el of targets) {
            if (observedNodes.has(el)) continue;
            observedNodes.add(el);
            const obs = new MO(() => { if (!destroyed) syncWebFs(); });
            try {
              obs.observe(el, { attributes: true, attributeFilter: ['class', 'data-screen'] });
              cleanups.push(() => obs.disconnect());
            } catch {}
          }
        };

        const pageKeyOf = () => `${ctx.loc?.pathname || ''}${ctx.loc?.search || ''}`;

        syncWebFs = () => {
          if (destroyed) return;
          const doc = ctx.doc;
          if (!doc) return;
          attachStateObservers();
          const mode = getBiliScreenMode();
          const webOn = mode === 'web';
          const scrollOn = isScrollEnabled();
          const active = webOn && scrollOn;
          syncWheelBlockers(active);
          if (webOn) {
            triggeredKey = pageKeyOf();
            setPreload(false);
            stopAutoWatch();
          }
          doc.documentElement?.classList?.toggle('h5ve-bili-webfs', active);
          doc.body?.classList?.toggle('h5ve-bili-webfs', active);
          if (active && !wasWebFs) {
            // Returning from native fullscreen must preserve the user's scroll position.
            if (prevScreenMode !== 'native') {
              try { ctx.win?.scrollTo?.(0, 0); } catch {}
            }
            try { ctx.win?.dispatchEvent?.(new ctx.win.Event('resize')); } catch {}
          }
          wasWebFs = active;
          prevScreenMode = mode;
        };

        scheduleAutoEnter = (force = false) => {
          if (destroyed) return;
          if (ctx.GM?.getValue?.(BILI_AUTO_WEBFS_KEY, true) === false || !isWatchPage()) {
            setPreload(false);
            stopAutoWatch();
            return;
          }
          const pageKey = pageKeyOf();
          if (!force && (triggeredKey === pageKey || isBiliWebFs())) {
            syncWebFs();
            return;
          }

          stopAutoWatch();
          if (!isBiliWebFs() && isScrollEnabled()) setPreload(true);

          let clicks = 0;
          let lastClickAt = 0;
          const startAt = Date.now();
          const MAX_WAIT_MS = 4500;
          // Bilibili's requestStatue is an async generator; leave plenty of margin after a click
          // so slow cold-load frames never double-toggle Web -> Normal -> Web.
          const RETRY_GAP_MS = 500;

          const finish = (entered = false) => {
            triggeredKey = pageKey;
            setPreload(false);
            stopAutoWatch();
            if (entered) syncWebFs();
          };

          const attempt = () => {
            if (destroyed || !isWatchPage() || ctx.GM?.getValue?.(BILI_AUTO_WEBFS_KEY, true) === false) {
              setPreload(false);
              stopAutoWatch();
              return false;
            }
            const curKey = `${ctx.loc?.pathname || ''}${ctx.loc?.search || ''}`;
            if (curKey !== pageKey) {
              setPreload(false);
              stopAutoWatch();
              return false;
            }
            const doc = ctx.doc;
            if (getBiliScreenMode() === 'native') {
              finish(false);
              return true;
            }
            if (isBiliWebFs()) {
              finish(true);
              return true;
            }
            const now = Date.now();
            const btn = ctx.query?.('.bpx-player-ctrl-web');
            const hasBox = !!(btn && (btn.offsetWidth > 0 || btn.getBoundingClientRect?.().width > 0));
            if (btn && (hasBox || now - startAt >= 120) && clicks < 4 && now - lastClickAt >= RETRY_GAP_MS) {
              clicks++;
              lastClickAt = now;
              try { doClick(doc, btn); } catch {}
              syncWebFs();
              if (isBiliWebFs()) {
                finish(true);
                return true;
              }
            }
            if (now - startAt >= MAX_WAIT_MS || clicks >= 4) {
              finish(false);
              return true;
            }
            return false;
          };

          const schedulePoll = (delay = 40) => {
            if (autoTimer) clearTimeout(autoTimer);
            autoTimer = setTimeout(() => {
              autoTimer = null;
              if (!attempt()) schedulePoll(clicks > 0 ? 55 : 80);
            }, delay);
            autoTimer?.unref?.();
          };

          const MO = ctx.win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
          if (MO && ctx.doc?.documentElement) {
            try {
              autoObs = new MO(() => { attempt(); });
              autoObs.observe(ctx.doc.documentElement, { childList: true, subtree: true });
            } catch {}
          }

          if (!attempt()) schedulePoll(40);
        };

        syncWebFs();
        scheduleAutoEnter(false);

        // Even when auto web fullscreen is disabled, body/.bpx-player-container may not exist yet at document-start
        // (or may mount after a <bwp-video> / delayed player boot). Keep observing until mounted so manual web fullscreen
        // receives the exact same layout/scroll/wheel optimizations.
        if (ctx.doc?.addEventListener) {
          const onDomReady = () => { if (!destroyed) syncWebFs(); };
          ctx.doc.addEventListener('DOMContentLoaded', onDomReady, { once: true });
          cleanups.push(() => { try { ctx.doc.removeEventListener('DOMContentLoaded', onDomReady); } catch {} });

          const onWebBtnClick = ev => {
            if (destroyed || !ev?.target?.closest?.('.bpx-player-ctrl-web')) return;
            setTimeout(() => { if (!destroyed) syncWebFs(); }, 0);
            setTimeout(() => { if (!destroyed) syncWebFs(); }, 150);
          };
          ctx.doc.addEventListener('click', onWebBtnClick, true);
          cleanups.push(() => { try { ctx.doc.removeEventListener('click', onWebBtnClick, true); } catch {} });

          const onFullscreenChange = () => { if (!destroyed) syncWebFs(); };
          for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
            try {
              ctx.doc.addEventListener(type, onFullscreenChange);
              cleanups.push(() => { try { ctx.doc.removeEventListener(type, onFullscreenChange); } catch {} });
            } catch {}
          }
        }
        const bpxTimer = polling(ctx.doc, () => { if (!destroyed) syncWebFs(); }, '.bpx-player-container');
        cleanups.push(() => clearInterval(bpxTimer));

        const offUrl = ctx.bus?.on?.('urlchange', () => {
          triggeredKey = '';
          syncWebFs();
          scheduleAutoEnter(false);
          setTimeout(() => { if (!destroyed) syncWebFs(); }, 150);
        });
        const offToggle = ctx.bus?.on?.('bilibiliAutoWebFullscreen', () => scheduleAutoEnter(true));
        const offScrollToggle = ctx.bus?.on?.('bilibiliScrollWebFullscreen', () => syncWebFs());
        if (typeof offUrl === 'function') cleanups.push(offUrl);
        if (typeof offToggle === 'function') cleanups.push(offToggle);
        if (typeof offScrollToggle === 'function') cleanups.push(offScrollToggle);

        const onWheelBlock = ev => {
          if (destroyed || !isScrollEnabled() || !isBiliWebFs()) return;
          // Web fullscreen scrolling should never change volume, including while the pointer is over the player.
          ev.stopImmediatePropagation?.();
          ev.stopPropagation?.();
        };
        const wheelOpts = { capture: true, passive: true };
        const wheelBindings = [
          [ctx.win, 'wheel'],
          [ctx.doc, 'mousewheel'],
          [ctx.doc, 'DOMMouseScroll']
        ];
        let wheelBlockersActive = false;
        let attachedWheelBindings = [];
        syncWheelBlockers = active => {
          const shouldBeActive = !!active;
          if (shouldBeActive === wheelBlockersActive) return;
          wheelBlockersActive = shouldBeActive;
          if (shouldBeActive) {
            for (const [target, type] of wheelBindings) {
              if (!target?.addEventListener) continue;
              try {
                target.addEventListener(type, onWheelBlock, wheelOpts);
                attachedWheelBindings.push([target, type]);
              } catch {}
            }
            return;
          }
          for (const [target, type] of attachedWheelBindings) {
            try { target.removeEventListener(type, onWheelBlock, wheelOpts); } catch {}
          }
          attachedWheelBindings = [];
        };
        // The standard wheel listener stays on window. Registering it on document alongside
        // Bilibili's legacy mousewheel listeners suppresses those listeners in Edge.
        syncWebFs();

        return () => {
          destroyed = true;
          syncWheelBlockers(false);
          setPreload(false);
          stopAutoWatch();
          for (const fn of cleanups.splice(0)) {
            try { fn(); } catch {}
          }
          ctx.doc?.documentElement?.classList?.remove('h5ve-bili-webfs');
          ctx.doc?.body?.classList?.remove('h5ve-bili-webfs');
        };
      }
    };
  };

  return { createBilibiliAdapter };
})();

// === adapters/cctv.js ===
const mod_adapters_cctv = (() => {
  const { clearChildren, r1, sleep } = mod_core_dom;

  const SHELL_SEL = '.flash,#myFlash,#myPlayer';
  const NATIVE_SEL = '.video-js, video[data-tm5-video]';

   const createCctvAdapter = ctx => ({
    id: 'cctv',
    match: () => /cntv\.cn|cctv\.com/.test(ctx.host) && !/^\/live\//.test(ctx.path),
    setup() {
      if (ctx.win.vodh5player) return;
      const is1P = /\.c[nc]tv\.c/.test(ctx.host);
      const hasNative = (root = ctx.query(SHELL_SEL)) => {
        try { return !!root && (root.matches?.(NATIVE_SEL) || !!ctx.query(NATIVE_SEL, root)); } catch { return false; }
      };
      const waitNative = (ms = 2500) => new Promise(resolve => {
        if (hasNative()) return resolve(true);
        let done = false;
        const MO = ctx.win.MutationObserver || MutationObserver;
        const finish = ok => { if (!done) { done = true; obs.disconnect(); clearTimeout(t); resolve(ok); } };
        const obs = new MO(() => { if (hasNative()) finish(true); });
        obs.observe(ctx.doc.documentElement || ctx.doc, { childList: true, subtree: true });
        const t = setTimeout(() => finish(hasNative()), ms);
      });

      (async () => {
        if (is1P) ctx.addStyle('.video_left,.jscroll-e,#sc0{height:500px!important}.gm-fp-body .flash,#myFlash,div[data-player],.vo_nr{height:100%!important}.gm-fp-body :is(.flash,#myFlash){width:100%!important}');
        await sleep(600);
        if (is1P && (ctx.win.vodh5player || await waitNative())) return;
        try {
          let vid = '';
          if (is1P) {
            vid = ctx.win.guid ||
              r1(/^https?:\/\/tv\.cntv\.cn\/video\/\w+\/(\w+)/, ctx.loc.href) ||
              r1(/^https?:\/\/xiyou\.cctv\.com\/\w-([\w-]+)\.html/, ctx.loc.href);
            if (!vid) {
              const adv = ctx.queryAll('script').find(el => el.src?.endsWith('Advertise.js'));
              if (adv?.parentNode) vid = r1(/"videoCenterId","(\w+)"/, ctx.queryAll('script', adv.parentNode).map(e => e.textContent).join(''));
            }
          } else {
            vid = r1(/videoCenterId=([^&]+)/, ctx.query('embed[src*="//player.cntv.cn/"]')?.getAttribute('flashvars') || '');
          }
          if (!vid) return;
          const resp = await new Promise((onload, onerror) => ctx.GM.xhr({
            method: 'GET', url: `https://vdn.apps.cntv.cn/api/getHttpVideoInfo.do?pid=${vid}`,
            responseType: 'json', onload, onerror, ontimeout: onerror
          }));
          const src = resp.response?.hls_url;
          const el = src && ctx.query(is1P ? SHELL_SEL : 'embed,object');
          if (!el || (is1P && (ctx.win.vodh5player || hasNative(el)))) return;
          const parent = is1P ? el : el.parentNode;
          if (!parent) return;
          const hi = is1P ? `${parent.clientHeight || 500}px` : '97%';
          clearChildren(parent);
          if (is1P) {
            if (parent.parentNode) parent.parentNode.style.height = hi;
            parent.style.height = hi;
          }
          if (!ctx.win.Clappr) {
            await ctx.loadScript('https://cdn.jsdelivr.net/npm/clappr@latest/dist/clappr.min.js');
            await ctx.loadScript('https://cdn.jsdelivr.net/gh/clappr/clappr-level-selector-plugin@latest/dist/level-selector.min.js');
          }
          if ((is1P && (ctx.win.vodh5player || hasNative(parent))) || !ctx.win.Clappr) return;
          const player = new ctx.win.Clappr.Player({
            source: src, autoPlay: true, width: '100%', height: hi, parent,
            plugins: ctx.win.LevelSelector ? [ctx.win.LevelSelector] : []
          });
          if (is1P) {
            const MO = ctx.win.MutationObserver || MutationObserver;
            const guard = new MO(() => {
              if (!hasNative(parent)) return;
              try { player.destroy(); } catch {}
              guard.disconnect();
            });
            guard.observe(parent, { childList: true, subtree: true });
            setTimeout(() => guard.disconnect(), 10000);
          }
        } catch (err) {
          console.error('CCTV H5 inject failed:', err);
        }
      })();
    }
  });

  return { createCctvAdapter };
})();

// === core/player-detect.js ===
const mod_core_player_detect = (() => {
  const { climbUp, closest, nodeMetaText } = mod_core_dom;

  // Common HTML5 player shell selectors across mainstream open-source & commercial players.
   const BUILTIN_SHELL_SELECTOR = [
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
   const GENERIC_PLAY_SELECTOR = [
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
   const GESTURE_SURFACE_SELECTOR = [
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

   const isElementRendered = (win, el, { ignoreOpacity = false } = {}) => {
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

   const findVideoRenderCanvas = (win, video) => {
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

   const isClickableRendered = (win, el) => {
    if (!isElementRendered(win, el)) return false;
    try {
      if (win?.getComputedStyle?.(el)?.pointerEvents === 'none') return false;
    } catch {}
    return true;
  };

   const isVideoRendered = (win, doc, video) => {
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

   const hasVideoSource = video => {
    if (!video) return false;
    if (video.srcObject || video.srcConfig) return true;
    if (String(video.currentSrc || video.src || video._currentSrc || '').trim()) return true;
    try {
      if (video.querySelector?.('source[src]')) return true;
    } catch {}
    return Number(video.readyState) > 0;
  };

   const isAdNode = node => {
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

   const isAdVideo = (video, doc) => {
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

   const isAdShowing = (win, doc, video, shell) => {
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

   const getDirectActionText = node => {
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

   const isOverlayInteractiveNode = (node, { win, video, shell } = {}) => {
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

   const findBuiltInShell = video => {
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

   const findSmartPlayerContainer = (ctx, video) => {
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

   const findVisiblePlayTrigger = (win, shell, video) => {
    if (!shell || !shell.querySelectorAll) return null;
    try {
      for (const el of shell.querySelectorAll(GENERIC_PLAY_SELECTOR)) {
        if (el !== video && !isAdNode(el) && isElementRendered(win, el)) return el;
      }
    } catch {}
    return null;
  };

   const canTakeOverLeftClick = (ev, session, win, doc) => {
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

  return { BUILTIN_SHELL_SELECTOR, GESTURE_SURFACE_SELECTOR, findVideoRenderCanvas, isClickableRendered, isVideoRendered, hasVideoSource, isAdVideo, isOverlayInteractiveNode, findBuiltInShell, findSmartPlayerContainer, findVisiblePlayTrigger, canTakeOverLeftClick };
})();

// === player/fullscreen.js ===
const mod_player_fullscreen = (() => {
  const { MIN_VISIBLE_AREA, climbUp, containsDeep, getStyle, nodeMetaText } = mod_core_dom;
  const { findSmartPlayerContainer } = mod_core_player_detect;

  const FULLPAGE_CSS = `
  .gm-fp-root, .gm-fp-body { overflow: hidden !important; }
  .gm-fp-body .gm-fp-zTop, .h5ve-fixed-ancestor {
    position: relative !important; z-index: 2147483646 !important;
    transform: none !important; contain: none !important; perspective: none !important;
    filter: none !important; backdrop-filter: none !important;
  }
  .h5ve-fixed-ancestor, .h5ve-fixed-root {
    overflow: visible !important; clip-path: none !important; mask: none !important; isolation: auto !important;
    transform: none !important; contain: none !important; perspective: none !important;
    filter: none !important; backdrop-filter: none !important;
  }
  .h5ve-fixed-ancestor { opacity: 1 !important; }
  .gm-fp-wrapper {
    display: block !important; position: fixed !important;
    top: var(--h5-fp-top, 0px) !important; left: var(--h5-fp-left, 0px) !important;
    right: auto !important; bottom: auto !important;
    width: var(--h5-fp-vw, 100vw) !important; height: var(--h5-fp-vh, 100vh) !important;
    min-width: var(--h5-fp-vw, 100vw) !important; min-height: var(--h5-fp-vh, 100vh) !important;
    max-width: var(--h5-fp-vw, 100vw) !important; max-height: var(--h5-fp-vh, 100vh) !important;
    padding: 0 !important; margin: 0 !important; background: #000 !important;
    z-index: 2147483646 !important; overflow: hidden !important;
    transform: none !important; contain: none !important; aspect-ratio: auto !important;
    box-sizing: border-box !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important;
  }
  .gm-fp-wrapper .gm-fp-innerBox, .gm-fp-wrapper .gm-fp-fillBox {
    width: 100% !important; height: 100% !important;
    min-width: 0 !important; min-height: 0 !important;
    max-width: 100% !important; max-height: 100% !important;
    margin: 0 !important; padding: 0 !important;
    aspect-ratio: auto !important; box-sizing: border-box !important; flex: 1 1 auto !important;
  }
  .gm-fp-wrapper .gm-fp-absCover { position: absolute !important; inset: 0 !important; }
  .gm-fp-wrapper .gm-fp-absCover:not([data-h5-angle]) { transform: none !important; }
  .gm-fp-wrapper :is(video.gm-fp-innerBox, video.gm-fp-fillBox, canvas.gm-fp-fillBox, iframe.gm-fp-fillBox, embed.gm-fp-fillBox, object.gm-fp-fillBox) {
    object-fit: contain !important; background: #000 !important;
  }
  `;

  const FILL_TAGS = /^(VIDEO|CANVAS|IFRAME|EMBED|OBJECT)$/;
  const FILL_NAMES = /video|player|movie|media|screen|stage|poster|canvas|wrapper|container|viewport|render|play|area|box/i;
  const styledDocs = new WeakSet();

   class FullScreen {
    constructor(ctx, target, getVideo = null) {
      this.ctx = ctx;
      this.target = target;
      this.getVideo = getVideo;
    }

    isFull() {
      const d = this.ctx.doc;
      return !!(d.fullscreen || d.webkitIsFullScreen || d.mozFullScreen || d.fullscreenElement || d.webkitFullscreenElement || d.mozFullScreenElement);
    }

    _requestOn(el) {
      const fn = el && (el.requestFullscreen || el.webkitRequestFullScreen || el.mozRequestFullScreen || el.msRequestFullScreen);
      return fn ? fn.call(el) : undefined;
    }

    enter() {
      const video = this.getVideo?.();
      const fallback = () => {
        if (!video || video === this.target) return;
        try {
          const res = this._requestOn(video);
          if (res?.catch) res.catch(() => { try { video.webkitEnterFullscreen?.(); } catch {} });
          else if (res === undefined) video.webkitEnterFullscreen?.();
        } catch {
          try { video.webkitEnterFullscreen?.(); } catch {}
        }
      };
      try {
        const res = this._requestOn(this.target);
        if (res?.catch) return res.catch(() => fallback());
        if (res === undefined) fallback();
        return res;
      } catch {
        fallback();
      }
    }

    exit() {
      const d = this.ctx.doc;
      const fn = d.exitFullscreen || d.webkitExitFullscreen || d.mozCancelFullScreen || d.msExitFullscreen;
      return fn ? fn.call(d) : undefined;
    }

    toggle() {
      return this.isFull() ? this.exit() : this.enter();
    }
  }

   class FullPage {
    constructor(ctx, container, getVideo, options = {}) {
      this.ctx = ctx;
      this.container = container;
      this.getVideo = getVideo;
      this.fixedMode = !!options.fixedMode;
      this.extraRoots = options.extraRoots || [];
      this._isFull = false;
      this._marked = [];
      this._hasEvents = false;
      this._scroll = null;
      this._onResize = () => {
        this.syncViewport();
        if (!this.fixedMode) this.notifyResize(60);
      };
      this.injectStyle();
    }

    injectStyle() {
      const doc = this.ctx.doc;
      if (doc && styledDocs.has(doc)) return;
      this.ctx.addStyle(FULLPAGE_CSS);
      if (doc) styledDocs.add(doc);
    }

    static contains(container, child) {
      return containsDeep(container, child);
    }

    static getPlayerContainer(ctx, video) {
      return findSmartPlayerContainer(ctx, video);
    }

    static isFull(ctx, el) {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return Math.abs(ctx.win.innerWidth - r.width) < 5 && Math.abs(ctx.win.innerHeight - r.height) < 5;
    }

    mark(el, cls) {
      if (!el?.classList) return;
      el.classList.add(cls);
      this._marked.push([el, cls]);
    }

    clearMarks() {
      for (const [el, cls] of this._marked.splice(0)) el?.classList?.remove(cls);
    }

    ensureContainer() {
      const video = this.getVideo?.();
      if (!this.container || (video && !containsDeep(this.container, video))) {
        this.container = FullPage.getPlayerContainer(this.ctx, video);
      }
      return this.container;
    }

    shouldFillNode(el, baseRect, baseArea) {
      if (!el || el.nodeType !== 1) return false;
      const tag = String(el.tagName || '').toUpperCase();
      const st = this.ctx.win.getComputedStyle?.(el);
      if (st && (st.display === 'none' || st.visibility === 'hidden')) return false;
      if (tag === 'IFRAME') {
        if (st?.pointerEvents === 'none' || /magicdanmaku|danmaku|barrage|comment|bullet/i.test(nodeMetaText(el))) {
          return false;
        }
        return true;
      }
      if (FILL_TAGS.test(tag)) return true;
      const r = el.getBoundingClientRect();
      const minArea = Math.max(MIN_VISIBLE_AREA, baseArea * 0.35);
      if (r.width * r.height < minArea || r.width < Math.max(80, baseRect.width * 0.35) || r.height < Math.max(60, baseRect.height * 0.35)) {
        return false;
      }
      return FILL_NAMES.test(nodeMetaText(el));
    }

    applyNodeMarks() {
      const video = this.getVideo?.();
      const body = this.ctx.doc.body || this.ctx.doc.documentElement;
      for (let el = video; el && el !== this.container; el = climbUp(el)) {
        if (el.nodeType === 1) this.mark(el, 'gm-fp-innerBox');
      }
      if (!this.fixedMode && video && this.container?.querySelectorAll) {
        const baseRect = video.getBoundingClientRect();
        const baseArea = Math.max(MIN_VISIBLE_AREA, baseRect.width * baseRect.height);
        let count = 0;
        for (const el of this.container.querySelectorAll('video, canvas, iframe, embed, object, [class], [id]')) {
          if (count > 120) break;
          if (el === this.container || !this.shouldFillNode(el, baseRect, baseArea)) continue;
          this.mark(el, 'gm-fp-fillBox');
          const pos = getStyle(this.ctx.win, el, 'position');
          if (pos === 'absolute' || pos === 'fixed') this.mark(el, 'gm-fp-absCover');
          count++;
        }
      }
      const ancestorCls = this.fixedMode ? 'h5ve-fixed-ancestor' : 'gm-fp-zTop';
      for (let el = climbUp(this.container); el && el !== body; el = climbUp(el)) {
        if (el.nodeType === 1) this.mark(el, ancestorCls);
      }
      if (this.fixedMode) {
        this.mark(this.container, 'h5ve-fixed-root');
        for (const root of this.extraRoots) this.mark(root, 'h5ve-fixed-root');
      }
    }

    syncViewport() {
      if (!this._isFull || !this.container) return;
      const vv = this.ctx.win.visualViewport;
      const vw = Math.round(vv?.width || this.ctx.win.innerWidth || this.ctx.doc.documentElement.clientWidth || 0);
      const vh = Math.round(vv?.height || this.ctx.win.innerHeight || this.ctx.doc.documentElement.clientHeight || 0);
      if (vw) this.container.style.setProperty('--h5-fp-vw', `${vw}px`);
      if (vh) this.container.style.setProperty('--h5-fp-vh', `${vh}px`);
      if (this.fixedMode && this.container.isConnected) {
        this.container.style.setProperty('--h5-fp-left', '0px');
        this.container.style.setProperty('--h5-fp-top', '0px');
        this.ctx.win.requestAnimationFrame?.(() => {
          if (!this._isFull || !this.container?.isConnected) return;
          const r = this.container.getBoundingClientRect?.();
          if (!r) return;
          this.container.style.setProperty('--h5-fp-left', Math.abs(r.left) > 1 ? `${Math.round(-r.left)}px` : '0px');
          this.container.style.setProperty('--h5-fp-top', Math.abs(r.top) > 1 ? `${Math.round(-r.top)}px` : '0px');
        });
      }
    }

    notifyResize(delay = 0) {
      setTimeout(() => this.ctx.win.dispatchEvent(new Event('resize')), delay);
    }

    restoreScroll(delay = 0) {
      const pos = this._scroll;
      if (!pos) return;
      setTimeout(() => { try { this.ctx.win.scrollTo(pos.x, pos.y); } catch {} }, delay);
    }

    setViewportListeners(add) {
      if (this._hasEvents === add) return;
      this._hasEvents = add;
      const op = add ? 'addEventListener' : 'removeEventListener';
      this.ctx.win[op]('resize', this._onResize, true);
      this.ctx.win.visualViewport?.[op]('resize', this._onResize);
    }

    enter() {
      if (!this.ensureContainer()) return;
      const body = this.ctx.doc.body || this.ctx.doc.documentElement;
      if (this.fixedMode && (!body || !this.container?.isConnected)) return;
      this._scroll = {
        x: this.ctx.win.scrollX || this.ctx.win.pageXOffset || this.ctx.doc.documentElement.scrollLeft || 0,
        y: this.ctx.win.scrollY || this.ctx.win.pageYOffset || this.ctx.doc.documentElement.scrollTop || 0
      };
      this.ctx.bus.emit('switchWebFullscreen', true);
      this.clearMarks();
      this.applyNodeMarks();
      this.container.classList.add('gm-fp-wrapper');
      if (!this.fixedMode) {
        body.classList.add('gm-fp-body');
        this.ctx.doc.documentElement.classList.add('gm-fp-root');
      }
      this._isFull = true;
      this.setViewportListeners(true);
      this.syncViewport();
      for (const d of [0, 80, 240]) this.notifyResize(d);
    }

    exit() {
      const body = this.ctx.doc.body || this.ctx.doc.documentElement;
      this.ctx.bus.emit('switchWebFullscreen', false);
      this.setViewportListeners(false);
      this.container?.classList?.remove('gm-fp-wrapper');
      for (const p of ['--h5-fp-vw', '--h5-fp-vh', '--h5-fp-left', '--h5-fp-top']) {
        this.container?.style?.removeProperty(p);
      }
      if (!this.fixedMode) {
        body.classList.remove('gm-fp-body');
        this.ctx.doc.documentElement.classList.remove('gm-fp-root');
      }
      this.clearMarks();
      this._isFull = false;
      for (const d of [0, 80]) this.notifyResize(d);
      for (const d of [0, 80, 240, 600]) this.restoreScroll(d);
    }

    toggle() {
      this._isFull ? this.exit() : this.enter();
    }

    destroy() {
      if (this._isFull) this.exit();
      this.setViewportListeners(false);
    }
  }

  return { FullScreen, FullPage };
})();

// === adapters/douyin.js ===
const mod_adapters_douyin = (() => {
  const { climbUp, closest, doClick, eventPath, isVisibleEnough } = mod_core_dom;
  const { FullPage } = mod_player_fullscreen;

  const IGNORED_SEL = '.__pre_create_player__, .LivePlayer_PreCreatePlayer, [data-e2e="feed-live"], .LivePlayer_Preview';
  const GRID_CARD_SEL = '.discover-video-card-item, .jingxuanVideoCard, .waterfall-videoCardContainer';
  const FEED_STAGE_SEL = '#slidelist, [data-e2e="modal-video-container"], [data-e2e="feed-active-video"]';
  const ACTIVE_SLIDE_SEL = '[data-e2e="feed-active-video"]';
  const SLIDE_SEL = `${ACTIVE_SLIDE_SEL}, [data-e2e="feed-video"], [data-e2e="feed-item"], #sliderVideo`;
  const PLAYER_SHELL_SEL = `.xgplayer, .basePlayerContainer, ${ACTIVE_SLIDE_SEL}, [data-e2e="feed-video"]`;
  const NEXT_SEL = '[data-e2e="video-switch-next-arrow"], .xgplayer-playswitch-next';
  const PLAY_SEL = '.xgplayer-play .xgplayer-icon, .xgplayer-play';
  const FS_SEL = '.xgplayer-fullscreen .xgplayer-icon, .xgplayer-fullscreen';
  const PAGE_FS_HOST_SEL = '[data-e2e="xgplayer-page-full-screen"], .xgplayer-page-full-screen';
  const PAGE_FS_ICON_SEL = '[data-e2e="xgplayer-page-full-screen"] .xgplayer-icon, .xgplayer-page-full-screen .xgplayer-icon';
  const PIP_SEL = '.xgplayer-pip .xgplayer-icon, .xgplayer-pip';
  const RATE_TEXT_SEL = '.xgplayer-setting-playbackRatio';
  const SOUND_GUIDE_SEL = '.xgplayer-sound-guide';
  const MODAL_SEL = '[data-e2e="modal-video-container"]';

  const isCollapsed = el => {
    if (!el) return false;
    try {
      const r = el.getBoundingClientRect?.();
      return !!(r && r.width >= 20 && r.height < 20);
    } catch {
      return false;
    }
  };

  const closestSized = (node, sel) => {
    for (let cur = node; cur; cur = climbUp(cur)) {
      try {
        if (cur.matches?.(sel) && !isCollapsed(cur)) return cur;
      } catch {}
    }
    return null;
  };

  const queryIn = (root, sel) => {
    if (!root || !sel) return null;
    try { return root.matches?.(sel) ? root : (root.querySelector?.(sel) || null); } catch { return null; }
  };

  const queryAllIn = (root, sel) => {
    const out = [];
    if (!root || !sel) return out;
    try {
      if (root.matches?.(sel)) out.push(root);
      if (root.querySelectorAll) out.push(...root.querySelectorAll(sel));
    } catch {}
    return out;
  };

  const isUsable = (win, el) => {
    if (!el || el.isConnected === false || el.hidden || el.disabled) return false;
    if (el.classList?.contains?.('disabled')) return false;
    if (el.getAttribute?.('aria-hidden') === 'true' || el.getAttribute?.('aria-disabled') === 'true') return false;
    try {
      const st = win?.getComputedStyle?.(el);
      if (st?.display === 'none' || st?.visibility === 'hidden') return false;
    } catch {}
    return true;
  };

  const hasUserActivation = (session, ctx) =>
    !!(session?.userActivated || ctx.win?.navigator?.userActivation?.hasBeenActive || ctx.doc?.userActivation?.hasBeenActive);

  const formatRateText = rate => {
    const n = Number(rate);
    if (!Number.isFinite(n) || n <= 0 || Math.abs(n - 1) < 0.005) return '倍速';
    return `${Math.round(n * 100) / 100}x`;
  };

  const getFullscreenElement = doc =>
    doc?.fullscreenElement || doc?.webkitFullscreenElement || doc?.mozFullScreenElement || doc?.msFullscreenElement || null;

  const getReactPropClick = el => {
    if (!el) return null;
    try {
      for (const k of Object.keys(el)) {
        if (k.startsWith('__reactProps') && typeof el[k]?.onClick === 'function') return el[k].onClick;
      }
    } catch {}
    return null;
  };

  const invokeReactClick = el => {
    const targets = [el, ...queryAllIn(el, '.xgplayer-icon, button, [role="button"], span, svg')].filter(Boolean);
    for (const t of targets) {
      const onClick = getReactPropClick(t);
      if (!onClick) continue;
      try {
        onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: { stopImmediatePropagation() {} }, target: t, currentTarget: t });
        return true;
      } catch {}
    }
    return false;
  };

  const isXgPlayerObject = obj =>
    !!(obj && typeof obj === 'object' && 'videoConfig' in obj && 'video' in obj);

   const createDouyinAdapter = ctx => {
    const getRoots = session => {
      const roots = [];
      const add = r => { if (r && !roots.includes(r)) roots.push(r); };
      const v = session?.video;
      add(session?.shell);
      add(closestSized(v, '.basePlayerContainer'));
      add(closestSized(v, '.xgplayer'));
      add(closest(v, SLIDE_SEL));
      add(closest(v, GRID_CARD_SEL));
      add(closest(v, '#slidelist'));
      add(v?.parentNode);
      return roots;
    };

    const findDouyinContext = session => {
      const v = session?.video;
      const seeds = [];
      const addSeed = n => { if (n && !seeds.includes(n)) seeds.push(n); };
      addSeed(closest(v, '.basePlayerContainer'));
      addSeed(closest(v, '.xgplayer'));
      addSeed(session?.shell);
      addSeed(closest(v, SLIDE_SEL));
      addSeed(v);

      let player = null;
      let playNextFunc = null;
      let playPrevFunc = null;
      const visited = new Set();

      for (const seed of seeds) {
        let fk = null;
        try { fk = Object.keys(seed).find(k => k.startsWith('__reactFiber')); } catch {}
        let f = fk ? seed[fk] : null;
        for (let i = 0; f && i < 28 && !visited.has(f); i++, f = f.return) {
          visited.add(f);
          const props = f.memoizedProps;
          if (props && typeof props === 'object') {
            if (!playNextFunc && typeof props.playNextFunc === 'function') playNextFunc = props.playNextFunc;
            if (!playPrevFunc && typeof props.playPrevFunc === 'function') playPrevFunc = props.playPrevFunc;
            if (!player && isXgPlayerObject(props.player)) player = props.player;
          }
          if (!player) {
            let ms = f.memoizedState;
            for (let h = 0; ms && h < 15; h++, ms = ms.next) {
              const val = ms.memoizedState;
              if (isXgPlayerObject(val)) { player = val; break; }
              if (val && typeof val === 'object' && isXgPlayerObject(val.current)) { player = val.current; break; }
            }
          }
          if (player && playNextFunc) break;
        }
        if (player && playNextFunc) break;
      }
      return { player, props: { playNextFunc, playPrevFunc } };
    };

    const findControl = (session, sels, { allowDocument = false } = {}) => {
      const list = Array.isArray(sels) ? sels : [sels];
      for (const sel of list) {
        for (const root of getRoots(session)) {
          const hit = queryAllIn(root, sel).find(el => isUsable(ctx.win, el));
          if (hit) return hit;
        }
        if (allowDocument) {
          const hit = ctx.queryAll(sel).find(el => isUsable(ctx.win, el));
          if (hit) return hit;
        }
      }
      return null;
    };

    const clickNode = el => {
      if (!el) return false;
      try {
        if (typeof el.click === 'function') el.click();
        else doClick(ctx.doc, el);
        return true;
      } catch {
        return false;
      }
    };

    const isDouyinPageFullscreen = session => {
      const v = session?.video;
      if (!v || closest(v, MODAL_SEL)) return false;
      const slidelist = closest(v, '#slidelist') || ctx.query('#slidelist');
      if (slidelist?.classList?.contains?.('isCssFullScreen') || slidelist?.classList?.contains?.('xgplayer-fullscreen-parent')) {
        return true;
      }
      const host = findControl(session, PAGE_FS_HOST_SEL);
      return !!(host && (host.getAttribute?.('data-state') === 'full' || host.classList?.contains?.('isCssFullScreen')));
    };

    const scheduleResolve = (delay = 80) => {
      const t = setTimeout(() => {
        try { ctx.bus?.emit?.('resolveVideoSession'); } catch {}
      }, delay);
      t?.unref?.();
    };

    const syncVolumeUi = (session, { volume, muted } = {}) => {
      const v = session?.video;
      if (!v || v.isConnected === false) return false;
      const { player } = findDouyinContext(session);
      const targetVol = Number.isFinite(volume) ? volume : v.volume;
      const targetMute = typeof muted === 'boolean' ? muted : !!v.muted;
      let synced = false;

      if (player) {
        try {
          if (Number.isFinite(targetVol) && Math.abs((Number(player.volume) || 0) - targetVol) > 0.004) {
            player.volume = targetVol;
          }
          if (typeof player.muted === 'boolean' && player.muted !== targetMute) {
            player.muted = targetMute;
          }
          const volPlugin = player.plugins?.volume;
          volPlugin?.animate?.(targetMute, targetVol);
          volPlugin?.updateVolumeValue?.();
          synced = true;
        } catch {}
      }

      for (const root of getRoots(session)) {
        const drag = queryIn(root, '.xgplayer-volume .xgplayer-drag');
        if (drag?.style) {
          drag.style.height = targetMute || targetVol <= 0 ? '4px' : `${Math.round(targetVol * 100)}%`;
          synced = true;
        }
        const label = queryIn(root, '.xgplayer-volume .xgplayer-value-label');
        if (label) label.textContent = String(targetMute ? 0 : Math.round(targetVol * 100));
        const volIcon = queryIn(root, '.xgplayer-volume');
        if (volIcon?.setAttribute) {
          volIcon.setAttribute('data-state', targetMute || targetVol <= 0 ? 'mute' : (targetVol < 0.5 ? 'small' : 'normal'));
        }
        if (!targetMute && targetVol > 0) {
          const guide = queryIn(root, SOUND_GUIDE_SEL);
          if (guide?.style) guide.style.display = 'none';
        }
      }
      return synced;
    };

    return {
      id: 'douyin',
      match: () => ctx.domain === 'douyin',
      flags: { scopedNextControl: true },
      selectors: {
        shell: PLAYER_SHELL_SEL,
        tipHost: PLAYER_SHELL_SEL,
        play: PLAY_SEL,
        next: NEXT_SEL,
        fullscreen: FS_SEL,
        webFullscreen: PAGE_FS_ICON_SEL,
        pip: PIP_SEL
      },

      isIgnoredVideo: video => !!closest(video, IGNORED_SEL),

      getShell(video) {
        return closestSized(video, '.xgplayer') ||
          closestSized(video, '.basePlayerContainer') ||
          closestSized(video, ACTIVE_SLIDE_SEL) ||
          closestSized(video, '[data-e2e="feed-video"]') ||
          FullPage.getPlayerContainer(ctx, video);
      },

      isFixedShell(shell) {
        if (!shell) return false;
        if (closest(shell, `${MODAL_SEL}, #slidelist.isCssFullScreen`)) return true;
        for (let cur = shell; cur && cur !== ctx.doc?.body && cur !== ctx.doc?.documentElement; cur = climbUp(cur)) {
          try {
            if (ctx.win?.getComputedStyle?.(cur)?.position === 'fixed') return true;
          } catch {}
        }
        return false;
      },

      shouldTakeOverLeftClick(_ev, session) {
        const v = session?.video;
        if (!v) return true;
        if (closest(v, GRID_CARD_SEL) && !closest(v, FEED_STAGE_SEL)) return false;
        return true;
      },

      shouldUnmuteOnRestore: (session, rem) => Number(rem) > 0 && hasUserActivation(session, ctx),

      isMuted(session) {
        const v = session?.video;
        if (v && typeof v.muted === 'boolean') return v.muted;
        const { player } = findDouyinContext(session);
        return typeof player?.muted === 'boolean' ? player.muted : false;
      },

      isWebFullscreen: session => Boolean(session?.fullPage?._isFull || isDouyinPageFullscreen(session)),

      syncRate(session, rate) {
        const target = Number(rate ?? session?.video?.playbackRate);
        if (!Number.isFinite(target) || target <= 0) return false;
        const { player } = findDouyinContext(session);
        let synced = false;
        const psp = player?.plugins?.playbacksettingplugin;
        if (player) {
          try {
            if (player.config) player.config.defaultPlaybackRate = target;
            if (psp?.config) psp.config.playBackRatio = target;
            if (psp && !psp.config?.disable && !psp.config?.loginBlock && typeof psp.onPlayRatioChange === 'function') {
              psp.onPlayRatioChange(target);
            }
            synced = true;
          } catch {}
        }
        const text = formatRateText(target);
        for (const root of getRoots(session)) {
          const el = queryIn(root, RATE_TEXT_SEL);
          if (el) {
            el.textContent = text;
            synced = true;
          }
        }
        return synced;
      },

      syncVolume(session, state = {}) {
        const v = session?.video;
        if (!v || v.isConnected === false) return false;
        const desiredVol = Number.isFinite(state.volume) ? state.volume : v.volume;
        const desiredMute = state.unmute === true && desiredVol > 0 ? false : !!v.muted;
        return syncVolumeUi(session, { volume: desiredVol, muted: desiredMute });
      },

      syncMute(session, muted) {
        const v = session?.video;
        if (!v || v.isConnected === false) return false;
        return syncVolumeUi(session, { volume: v.volume, muted: typeof muted === 'boolean' ? muted : !!v.muted });
      },

      controls: {
        play: session => {
          const { player } = findDouyinContext(session);
          if (player && typeof player.play === 'function' && typeof player.pause === 'function') {
            try {
              player.paused ? player.play() : player.pause();
              return true;
            } catch {}
          }
          const btn = findControl(session, ['.xgplayer-play .xgplayer-icon', '.xgplayer-play']);
          if (btn && clickNode(btn)) return true;
          const v = session?.video;
          if (!v) return false;
          try {
            v.paused ? v.play?.() : v.pause?.();
            return true;
          } catch {
            return false;
          }
        },

        next: session => {
          const { player, props } = findDouyinContext(session);
          if (typeof props?.playNextFunc === 'function') {
            try {
              props.playNextFunc();
              scheduleResolve();
              return true;
            } catch {}
          }
          const btn = findControl(session, NEXT_SEL, { allowDocument: true });
          if (btn && (invokeReactClick(btn) || clickNode(btn))) {
            scheduleResolve();
            return true;
          }
          if (typeof player?.playNext === 'function') {
            try {
              player.playNext();
              scheduleResolve();
              return true;
            } catch {}
          }
          return false;
        },

        fullscreen: (session, _ctx, opts) => {
          const doc = ctx.doc;
          const fsEl = getFullscreenElement(doc);
          if (opts?.exit) {
            if (!fsEl) return false;
            const { player } = findDouyinContext(session);
            if (typeof player?.exitFullscreen === 'function') {
              try { player.exitFullscreen(); return true; } catch {}
            }
            const btn = findControl(session, ['.xgplayer-fullscreen .xgplayer-icon', '.xgplayer-fullscreen']);
            if (btn && clickNode(btn)) return true;
            try { (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc); return true; } catch {}
            return false;
          }
          const btn = findControl(session, ['.xgplayer-fullscreen .xgplayer-icon', '.xgplayer-fullscreen']);
          if (btn && clickNode(btn)) return true;
          const { player } = findDouyinContext(session);
          const fsPlugin = player?.plugins?.fullscreen;
          if (typeof fsPlugin?.changeFullScreen === 'function') {
            try { fsPlugin.changeFullScreen(); return true; } catch {}
          }
          if (fsEl && typeof player?.exitFullscreen === 'function') {
            try { player.exitFullscreen(); return true; } catch {}
          }
          if (!fsEl && typeof player?.getFullscreen === 'function') {
            try { player.getFullscreen(player.config?.fullscreenTarget || session?.shell); return true; } catch {}
          }
          session?.fullScreen?.toggle?.();
          return true;
        },

        webFullscreen: (session, _ctx, opts) => {
          if (!session?.video) return false;
          const activeNative = isDouyinPageFullscreen(session);
          if (opts?.exit) {
            if (session.fullPage?._isFull) {
              session.fullPage.exit();
              return true;
            }
            if (!activeNative) return false;
            const icon = findControl(session, PAGE_FS_ICON_SEL) || findControl(session, PAGE_FS_HOST_SEL);
            if (icon && (invokeReactClick(icon) || clickNode(icon))) return true;
            const { player } = findDouyinContext(session);
            if (typeof player?.exitCssFullscreen === 'function') {
              try { player.exitCssFullscreen(); return true; } catch {}
            }
            return false;
          }
          if (session.fullPage?._isFull) {
            session.fullPage.exit();
            return true;
          }
          const icon = findControl(session, PAGE_FS_ICON_SEL) || findControl(session, PAGE_FS_HOST_SEL);
          if (icon && (invokeReactClick(icon) || clickNode(icon))) return true;
          if (typeof session.fullPage?.toggle === 'function') {
            session.fullPage.toggle();
            return true;
          }
          return false;
        },

        pip: session => {
          const { player } = findDouyinContext(session);
          const pipPlugin = player?.plugins?.pip;
          if (pipPlugin && !pipPlugin.config?.disable && typeof pipPlugin.switchPIP === 'function') {
            try {
              if (pipPlugin.switchPIP() !== false) return true;
            } catch {}
          }
          const btn = findControl(session, ['.xgplayer-pip .xgplayer-icon', '.xgplayer-pip']);
          if (btn && !btn.querySelector?.('.xg-icon-disable') && clickNode(btn)) return true;
          return false;
        }
      },

      setup() {
        ctx.mergeConfig({ smartVideo: true });
        let scrollTimer = 0;
        let mutTimer = 0;

        const activate = ev => {
          const direct = eventPath(ev).find(n => String(n?.tagName || '').toUpperCase() === 'VIDEO');
          const container = closest(ev?.target, `.xgplayer, .basePlayerContainer, ${ACTIVE_SLIDE_SEL}, ${GRID_CARD_SEL}`);
          const v = direct || queryIn(container, 'video');
          if (!v || v.isConnected === false || closest(v, IGNORED_SEL)) return;
          if (ev.type === 'play' && ctx.doc.pictureInPictureElement !== v && !isVisibleEnough(ctx.win, ctx.doc, v)) return;
          if (ctx.currentSession?.video !== v) ctx.bus.emit('activateVideo', v);
        };

        const scheduleResolveDebounced = (delay = 90) => {
          if (scrollTimer) return;
          scrollTimer = setTimeout(() => {
            scrollTimer = 0;
            ctx.bus?.emit?.('resolveVideoSession');
          }, delay);
          scrollTimer?.unref?.();
        };

        const onScroll = () => scheduleResolveDebounced(90);

        let obs = null;
        const MO = ctx.win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
        if (MO && ctx.doc?.body) {
          try {
            obs = new MO(list => {
              for (const m of list) {
                if (m.type === 'attributes' && m.target?.getAttribute?.('data-e2e') === 'feed-active-video') {
                  if (!mutTimer) {
                    mutTimer = setTimeout(() => {
                      mutTimer = 0;
                      ctx.bus?.emit?.('resolveVideoSession');
                    }, 30);
                    mutTimer?.unref?.();
                  }
                  return;
                }
              }
            });
            obs.observe(ctx.doc.body, { subtree: true, attributes: true, attributeFilter: ['data-e2e'] });
          } catch {}
        }

        ctx.doc.addEventListener?.('pointerdown', activate, true);
        ctx.doc.addEventListener?.('play', activate, true);
        ctx.doc.addEventListener?.('scroll', onScroll, { capture: true, passive: true });
        return () => {
          clearTimeout(scrollTimer);
          clearTimeout(mutTimer);
          obs?.disconnect?.();
          ctx.doc.removeEventListener?.('pointerdown', activate, true);
          ctx.doc.removeEventListener?.('play', activate, true);
          ctx.doc.removeEventListener?.('scroll', onScroll, { capture: true, passive: true });
        };
      }
    };
  };

  return { createDouyinAdapter };
})();

// === core/config.js ===
const mod_core_config = (() => {
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  const makeSpec = (key, def, min, max, step, dec, pos = true, posFb = true, fbKey = null) =>
    ({ key, def, min, max, step, dec, pos, posFb, fbKey });

   const SPECS = Object.freeze({
    seekSeconds: makeSpec('seekSeconds', 5, 0.1, 3600, 0.1, 2),
    seekLargeSeconds: makeSpec('seekLargeSeconds', 20, 0.1, 3600, 0.1, 2),
    seekBackSeconds: makeSpec('seekBackSeconds', 5, 0.1, 3600, 0.1, 2, true, true, 'seekSeconds'),
    seekForwardSeconds: makeSpec('seekForwardSeconds', 5, 0.1, 3600, 0.1, 2, true, true, 'seekSeconds'),
    seekBackLargeSeconds: makeSpec('seekBackLargeSeconds', 20, 0.1, 3600, 0.1, 2, true, true, 'seekLargeSeconds'),
    seekForwardLargeSeconds: makeSpec('seekForwardLargeSeconds', 20, 0.1, 3600, 0.1, 2, true, true, 'seekLargeSeconds'),
    volumeStep: makeSpec('volumeStep', 10, 1, 100, 1, 0),
    volumeDownStep: makeSpec('volumeDownStep', 10, 1, 100, 1, 0, true, true, 'volumeStep'),
    volumeUpStep: makeSpec('volumeUpStep', 10, 1, 100, 1, 0, true, true, 'volumeStep'),
    volumeLimit: makeSpec('volumeLimit', 100, 100, 300, 10, 0, true, false),
    defaultRate: makeSpec('defaultRate', 1, 0.1, 16, 0.1, 2),
    longPressRate: makeSpec('longPressRate', 3, 0.5, 16, 0.1, 2),
    digitPercent: makeSpec('digitSeekPercents', 0, 0, 100, 1, 2, false, false)
  });

   const DEFAULT_DIGIT_PERCENTS = Object.freeze(Array.from({ length: 10 }, (_, i) => i * 10));

  const toNumber = value => {
    try {
      if (typeof value === 'number') return value;
      if (typeof value === 'string' && value.trim()) return Number(value);
    } catch {}
    return NaN;
  };

  const roundSpec = (n, spec) => {
    const c = clamp(n, spec.min, spec.max);
    return spec.dec ? +c.toFixed(spec.dec) : Math.round(c);
  };

   const normalizeSetting = (name, value, fallback) => {
    const spec = SPECS[name];
    const fb = toNumber(fallback === undefined ? spec.def : fallback);
    const safeFb = Number.isFinite(fb) && (!spec.posFb || fb > 0) ? roundSpec(fb, spec) : spec.def;
    const num = toNumber(value);
    return Number.isFinite(num) && (!spec.pos || num > 0) ? roundSpec(num, spec) : safeFb;
  };

   const readRaw = (storage, key, fallback = null) => {
    try {
      return storage?.getValue?.(key, fallback);
    } catch {
      return fallback;
    }
  };

   const writeRaw = (storage, key, value) => {
    if (typeof storage?.setValue !== 'function') return false;
    try {
      return storage.setValue(key, value) !== false;
    } catch {
      return false;
    }
  };

   const getSetting = (storage, name) => {
    const spec = SPECS[name];
    const fb = spec.fbKey ? getSetting(storage, spec.fbKey) : spec.def;
    const raw = readRaw(storage, spec.key, null);
    return raw !== null && raw !== undefined && raw !== '' ? normalizeSetting(name, raw, fb) : fb;
  };

   const setSetting = (storage, name, value) => {
    const spec = SPECS[name];
    return writeRaw(storage, spec.key, normalizeSetting(name, value, spec.def));
  };

   const isSettingCustomized = (storage, name) => {
    const spec = SPECS[name];
    const raw = readRaw(storage, spec.key, null);
    return raw !== null && raw !== undefined && raw !== '' && normalizeSetting(name, raw, spec.def) !== spec.def;
  };

   const normalizeDigitIndex = digit => {
    if (typeof digit === 'number' && Number.isInteger(digit) && digit >= 0 && digit <= 9) return digit;
    if (typeof digit === 'string' && /^\d$/.test(digit)) return Number(digit);
    return null;
  };

  const parseCollection = value => {
    if (typeof value !== 'string') return value;
    const text = value.trim();
    if (!text) return null;
    if (!/^[\[{]/.test(text)) return value;
    try {
      return JSON.parse(text);
    } catch {
      return value;
    }
  };

   const normalizeDigitPercents = (value, fallback = DEFAULT_DIGIT_PERCENTS) => {
    const src = parseCollection(value);
    const fbSrc = parseCollection(fallback);
    const pick = (col, i) => (col && typeof col === 'object' ? col[i] : undefined);
    return Array.from({ length: 10 }, (_, i) => {
      const fbVal = normalizeSetting('digitPercent', pick(fbSrc, i), DEFAULT_DIGIT_PERCENTS[i]);
      return normalizeSetting('digitPercent', pick(src, i), fbVal);
    });
  };

   const getDigitPercents = storage =>
    normalizeDigitPercents(readRaw(storage, SPECS.digitPercent.key, null), DEFAULT_DIGIT_PERCENTS);

   const getDigitPercent = (storage, digit) => {
    const idx = normalizeDigitIndex(digit);
    return idx === null ? null : getDigitPercents(storage)[idx];
  };

   const setDigitPercents = (storage, values) =>
    writeRaw(storage, SPECS.digitPercent.key, normalizeDigitPercents(values, DEFAULT_DIGIT_PERCENTS));

   const setDigitPercent = (storage, digit, value) => {
    const idx = normalizeDigitIndex(digit);
    if (idx === null) return false;
    const list = getDigitPercents(storage);
    list[idx] = normalizeSetting('digitPercent', value, list[idx]);
    return setDigitPercents(storage, list);
  };

   const isDigitPercentCustomized = (storage, digit) => {
    const list = getDigitPercents(storage);
    const idx = normalizeDigitIndex(digit);
    if (idx !== null) return list[idx] !== DEFAULT_DIGIT_PERCENTS[idx];
    return list.some((v, i) => v !== DEFAULT_DIGIT_PERCENTS[i]);
  };

  return { clamp, SPECS, normalizeSetting, getSetting, setSetting, isSettingCustomized, getDigitPercents, getDigitPercent, isDigitPercentCustomized };
})();

// === adapters/iqiyi.js ===
const mod_adapters_iqiyi = (() => {
  const { clamp } = mod_core_config;
  const { closest, doClick, eventPath, nodeMetaText } = mod_core_dom;

  const SHELL_SELS = '#areaLeftContainer, .iqp-player[data-player-hook="container"], #outlayer';
  const TIP_HOST_SELS = '#areaLeftContainer, .iqp-player[data-player-hook="container"], #outlayer';
  const XPLAYER_ROOT_SEL = '.XPlayer_root__eWzab, [class*="XPlayer_root"]';
  const XPLAYER_VIDEO_OVERLAY_SEL = '#video, [class*="XPlayer_bottom"], [class*="defaultController_playCtrl"], [class*="progressBar_playProg"], [class*="progressEx_container"], [class*="XPlayer_left"], [class*="XPlayer_right"]';
  const NEXT_SEL = '[data-xplayer-control-key="next"] [class*="playerButtons_playNext"], div[class*="playerButtons_playNext"]';
  const WEBFULL_ENTER_SEL = 'div[class*="playerButtons_videofullBtn"]';
  const WEBFULL_EXIT_SEL = 'div[class*="playerButtons_quitvideofullBtn"]';
  const WEBFULL_SEL = `${WEBFULL_ENTER_SEL}, ${WEBFULL_EXIT_SEL}`;
  const FULLSCREEN_ENTER_SEL = 'div[class*="playerButtons_fullScreenBtn"]';
  const FULLSCREEN_EXIT_SEL = 'div[class*="playerButtons_closeFullBtn"]';
  const FULLSCREEN_SEL = `${FULLSCREEN_ENTER_SEL}, ${FULLSCREEN_EXIT_SEL}, div[data-ai-entity="全屏按钮"]`;
  const SPEED_TEXT_SEL = '[data-xplayer-control-key="speed"] #text, [data-ai-entity="倍速按钮"] #text';

  const LS_VOICE_KEY = 'QiyiPlayerVoice';
  const LS_MUTED_KEY = 'QiyiPlayerMuted';

  const formatRateText = rate => {
    const num = Number(rate);
    if (!Number.isFinite(num) || num <= 0 || Math.abs(num - 1) < 0.005) return '倍速';
    const rounded = Math.round(num * 100) / 100;
    return `${Number.isInteger(rounded) ? rounded.toFixed(1) : rounded}X`;
  };

  const getFullscreenElement = doc =>
    doc?.fullscreenElement || doc?.webkitFullscreenElement || doc?.mozFullScreenElement || doc?.msFullscreenElement || null;

  const hasUserActivation = (session, ctx) =>
    !!(session?.userActivated || ctx.win?.navigator?.userActivation?.hasBeenActive);

  const getFiberRootValue = root => {
    if (!root) return null;
    let key = null;
    try {
      key = Object.keys(root).find(k => k.startsWith('__reactFiber'));
    } catch {}
    let fiber = key ? root[key] : null;
    const seen = new Set();
    for (let i = 0; i < 30 && fiber && !seen.has(fiber); i++, fiber = fiber.return) {
      seen.add(fiber);
      const val = fiber.memoizedProps?.value;
      if (val && typeof val === 'object' && (val.videoCtrl || val.playerCtrl || val.uiCtrl)) {
        return val;
      }
    }
    return null;
  };

  const syncIqiyiStorage = (ctx, vol, muted) => {
    try {
      const ls = ctx.win?.localStorage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!ls) return;
      const safeVol = +clamp(Number(vol) || 0, 0, 1).toFixed(4);
      ls.setItem(LS_VOICE_KEY, String(safeVol));
      if (typeof muted === 'boolean') {
        ls.setItem(LS_MUTED_KEY, muted ? '1' : '0');
      }
    } catch {}
  };

  const isNodeInsideIqiyiVideoChrome = (ctx, node) => {
    if (!node || node.nodeType !== 1) return false;
    const videoOverlay = ctx.query('#video');
    if (videoOverlay && (node === videoOverlay || videoOverlay.contains?.(node))) {
      const xroot = ctx.query(XPLAYER_ROOT_SEL);
      if (!xroot || xroot.contains?.(videoOverlay)) return true;
    }
    const bar = closest(node, XPLAYER_VIDEO_OVERLAY_SEL);
    return !!(bar && !closest(bar, '#tvg'));
  };

   const createIqiyiAdapter = ctx => {
    let syncingVol = false;
    let lastSyncedPct = -1;

    const getXCtx = () => {
      const xroot = ctx.query(XPLAYER_ROOT_SEL);
      return getFiberRootValue(xroot) || getFiberRootValue(ctx.query('#video'));
    };

    const syncRateUi = session => {
      const el = ctx.query(SPEED_TEXT_SEL);
      if (el && session?.video) {
        el.textContent = formatRateText(session.video.playbackRate);
      }
    };

    const syncVolumeUi = (session, { volume, unmute, muted, persist } = {}) => {
      const v = session?.video;
      if (!v || syncingVol) return;
      const explicitAction = !!(persist || unmute || typeof muted === 'boolean');
      const activated = hasUserActivation(session, ctx);
      const targetVol = +clamp(volume !== undefined ? Number(volume) : Number(v.volume), 0, 1).toFixed(4);
      const targetMuted = typeof muted === 'boolean' ? muted : (unmute ? false : !!v.muted);
      syncIqiyiStorage(ctx, targetVol, explicitAction ? targetMuted : undefined);

      // Avoid poking React playerCtrl before user activation or while muted without explicit unmute,
      // because iQIYI's playerCtrl.setVolume(n > 0) internally unmutes the video and triggers Chrome
      // autoplay NotAllowedError (which pauses playback on cold page load).
      if (!explicitAction && !activated) return;

      const xCtx = getXCtx();
      const pc = xCtx?.playerCtrl;
      if (!pc) return;
      syncingVol = true;
      try {
        if (explicitAction && typeof pc.setMute === 'function' && (!targetMuted ? (unmute || activated) : true)) {
          const curMute = typeof pc.mute === 'boolean' ? pc.mute : undefined;
          if (curMute !== targetMuted) pc.setMute(targetMuted);
        }
        if (!targetMuted && !v.muted && typeof pc.setVolume === 'function') {
          const targetPct = Math.round(targetVol * 100);
          const curVolRaw = typeof pc.volume === 'number' ? pc.volume : NaN;
          const curPct = Number.isFinite(curVolRaw) ? (curVolRaw <= 1 && targetPct > 1 ? Math.round(curVolRaw * 100) : Math.round(curVolRaw)) : lastSyncedPct;
          if (curPct !== targetPct) {
            lastSyncedPct = targetPct;
            pc.setVolume(targetPct);
          }
        }
      } catch {
      } finally {
        syncingVol = false;
      }
    };

    const isWebFullscreen = session => {
      if (session?.fullPage?._isFull) return true;
      try {
        if (getXCtx()?.uiCtrl?.isVideoFull?.() === true) return true;
      } catch {}
      if (ctx.query(WEBFULL_EXIT_SEL)) return true;
      const fsEl = getFullscreenElement(ctx.doc);
      if (fsEl) return false;
      const nav = ctx.query('#navHeaderContainer')?.getBoundingClientRect?.();
      const tvg = ctx.query('#tvg')?.getBoundingClientRect?.();
      return !!(nav && nav.height <= 1 && (!tvg || tvg.width <= 1));
    };

    const findNextEpisodeItem = () => {
      const items = ctx.queryAll('[class*="episodes_item"]');
      const idx = items.findIndex(el => /episodes_playingItem|playing|selected|active/i.test(String(el.className || '')));
      return idx >= 0 ? items[idx + 1] || null : null;
    };

    return {
      id: 'iqiyi',
      match: () => ctx.domain === 'iqiyi',
      selectors: {
        shell: SHELL_SELS,
        tipHost: TIP_HOST_SELS,
        next: NEXT_SEL,
        webFullscreen: WEBFULL_SEL,
        fullscreen: FULLSCREEN_SEL
      },
      getShell: video => video?.closest?.(SHELL_SELS) || ctx.query(SHELL_SELS),
      getControlScopes: () => ctx.queryAll(XPLAYER_VIDEO_OVERLAY_SEL),
      isEventInPlayer: ev => eventPath(ev).some(node => isNodeInsideIqiyiVideoChrome(ctx, node)),
      isIgnoredVideo(video) {
        if (!video) return false;
        if (video.classList?.contains?.('player_outer_video')) return true;
        if (video.hasAttribute?.('disabled') && !video.closest?.('#areaLeftContainer, .iqp-player, #outlayer')) return true;
        return /\bad[-_]?video\b/i.test(nodeMetaText(video));
      },
      syncRate: (session, rate) => {
        const el = ctx.query(SPEED_TEXT_SEL);
        if (el) el.textContent = formatRateText(rate ?? session?.video?.playbackRate);
      },
      syncVolume: (session, state = {}) => syncVolumeUi(session, state),
      syncMute: (session, muted) => syncVolumeUi(session, { muted, persist: true }),
      shouldUnmuteOnRestore: (session, rem) => Number(rem) > 0 && hasUserActivation(session, ctx),
      isWebFullscreen: session => isWebFullscreen(session),
      controls: {
        webFullscreen: (session, _ctx, opts) => {
          const xCtx = getXCtx();
          const cur = isWebFullscreen(session);
          if (opts?.exit && !cur) return true;
          const nextState = opts?.exit ? false : !cur;
          if (typeof xCtx?.uiCtrl?.videoFull === 'function') {
            try {
              xCtx.uiCtrl.videoFull(nextState);
              return true;
            } catch {}
          }
          const btn = ctx.query(nextState ? WEBFULL_ENTER_SEL : WEBFULL_EXIT_SEL);
          if (btn) {
            doClick(ctx.doc, btn);
            return true;
          }
          return !!ctx.query(XPLAYER_ROOT_SEL);
        },
        fullscreen: (_session, _ctx, opts) => {
          const doc = ctx.doc;
          const fsEl = getFullscreenElement(doc);
          if (fsEl) {
            const closeBtn = ctx.query(FULLSCREEN_EXIT_SEL);
            if (closeBtn) {
              doClick(doc, closeBtn);
              if (!getFullscreenElement(doc)) return true;
            }
            try { (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc); } catch {}
            return true;
          }
          if (opts?.exit) return true;
          const enterBtn = ctx.query(FULLSCREEN_ENTER_SEL);
          if (enterBtn) {
            doClick(doc, enterBtn);
            return true;
          }
          const target = doc?.body || doc?.documentElement;
          if (target?.requestFullscreen) {
            try { target.requestFullscreen(); } catch {}
            return true;
          }
          return false;
        },
        next: () => {
          const nextBtn = ctx.query(NEXT_SEL);
          if (nextBtn && !/disabled/i.test(String(nextBtn.className || ''))) {
            doClick(ctx.doc, nextBtn);
            return true;
          }
          const xCtx = getXCtx();
          if (typeof xCtx?.videoCtrl?.next === 'function') {
            try {
              xCtx.videoCtrl.next(true);
              return true;
            } catch {}
          }
          const nextItem = findNextEpisodeItem();
          if (nextItem) {
            doClick(ctx.doc, nextItem);
            return true;
          }
          return false;
        }
      },
      onVideoChange(session) {
        const v = session?.video;
        if (!v) return;
        lastSyncedPct = -1;
        const onRate = () => syncRateUi(session);
        const onVol = () => syncVolumeUi(session, {});
        const enforceRememberedVol = () => {
          if (!session.shouldRememberVolume?.()) return;
          const rem = session.getRememberedVolume?.();
          if (rem === null) return;
          if (!v.muted || rem <= 0 || hasUserActivation(session, ctx)) {
            syncIqiyiStorage(ctx, Math.min(rem, 1), rem <= 0);
          } else {
            syncIqiyiStorage(ctx, Math.min(rem, 1));
          }
          session.restoreRememberedVolume?.(2500);
        };
        const enforceRememberedRate = () => {
          if (session.shouldRememberRate?.()) {
            session.restoreRememberedRate?.(1200);
          }
          syncRateUi(session);
        };

        v.addEventListener('ratechange', onRate);
        v.addEventListener('volumechange', onVol);
        for (const evt of ['loadedmetadata', 'canplay', 'playing']) {
          v.addEventListener(evt, enforceRememberedVol);
          v.addEventListener(evt, enforceRememberedRate);
        }

        enforceRememberedVol();
        syncRateUi(session);
        syncVolumeUi(session, {});

        return () => {
          v.removeEventListener('ratechange', onRate);
          v.removeEventListener('volumechange', onVol);
          for (const evt of ['loadedmetadata', 'canplay', 'playing']) {
            v.removeEventListener(evt, enforceRememberedVol);
            v.removeEventListener(evt, enforceRememberedRate);
          }
        };
      },
      setup() {
        if (ctx.GM?.getValue?.('rememberVolume', true) !== false) {
          const key = `volumeLevel:${ctx.domain || ctx.host || 'global'}`;
          const raw = ctx.GM?.getValue?.(key, null);
          const rem = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
          if (Number.isFinite(rem) && rem >= 0) {
            syncIqiyiStorage(ctx, Math.min(rem, 1), rem <= 0);
          }
        }
        const onUrl = () => ctx.bus?.emit?.('resolveVideoSession');
        const offUrl = ctx.bus?.on?.('urlchange', onUrl);
        return () => offUrl?.();
      }
    };
  };

  return { createIqiyiAdapter };
})();

// === adapters/simple.js ===
const mod_adapters_simple = (() => {
  const createSimpleAdapters = ctx => {
    const vod115 = {
      id: '115vod',
      match: () => ctx.domain === '115' || ctx.host.includes('115vod'),
      selectors: ctx.host.includes('115.com')
        ? { shell: '#my-app, .dplayer' }
        : { shell: '#js-video_box', webFullscreen: 'a[rel="web_fullscreen"]' },
      onVideoChange(session) {
        const isLixian = ctx.host.includes('115.com');
        const sync = () => {
          if (!session.video) return;
          const val = Math.round(session.video.volume * 100);
          const pct = `${val}%`;
          if (isLixian) {
            const range = ctx.query('input[type="range"].range');
            if (range) {
              range.value = val;
              range.dispatchEvent(new Event('input', { bubbles: true }));
              range.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
              const dp = session.video.closest?.('.dplayer');
              if (dp) {
                ctx.query('.dplayer-volume-bar-wrap', dp)?.setAttribute('data-balloon', pct);
                const bar = ctx.query('.dplayer-volume-bar-inner', dp);
                if (bar) bar.style.width = pct;
              }
            }
          } else {
            const bar = ctx.query('span[rel="volume_in"]');
            const txt = ctx.query('em[rel="volume_value"]');
            if (bar) bar.style.height = pct;
            if (txt) txt.textContent = pct;
          }
        };
        session.video.addEventListener('volumechange', sync);
        sync();
        return () => session.video.removeEventListener('volumechange', sync);
      }
    };

    return [vod115];
  };

  return { createSimpleAdapters };
})();

// === player/mp4-capture.js ===
const mod_player_mp4_capture = (() => {
  const INITIAL_PROBE_BYTES = 65536;
  const MAX_MOOV_BYTES = 32 * 1024 * 1024;
  const MAX_GOP_BYTES = 24 * 1024 * 1024;
  const MAX_SMALL_BLOB_BYTES = 40 * 1024 * 1024;
  const MAX_GOP_SAMPLES = 320;
  const XHR_TIMEOUT_MS = 12000;
  const MAX_INDEX_CACHE = 3;

  const mp4IndexCache = new Map();

  const hex2 = n => (n & 0xff).toString(16).padStart(2, '0');
  const pad2 = n => String(Number(n) || 0).padStart(2, '0');

  const readAscii = (bytes, start, len) => {
    let s = '';
    const end = Math.min(bytes.length, start + len);
    for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i]);
    return s;
  };

  const readU64 = (view, pos) => view.getUint32(pos) * 4294967296 + view.getUint32(pos + 4);

  const readI64 = (view, pos) => {
    const hi = view.getInt32(pos);
    const lo = view.getUint32(pos + 4);
    return hi * 4294967296 + lo;
  };

  const parseContentRange = headers => {
    const m = String(headers || '').match(/content-range:\s*bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
    if (!m) return null;
    return {
      start: Number(m[1]),
      end: Number(m[2]),
      total: m[3] === '*' ? null : Number(m[3])
    };
  };

  const parseContentLength = headers => {
    const m = String(headers || '').match(/content-length:\s*(\d+)/i);
    return m ? Number(m[1]) : null;
  };

  const isIsoBmffHeader = bytes => {
    if (!bytes || bytes.length < 8) return false;
    const tag = readAscii(bytes, 4, 4);
    return tag === 'ftyp' || tag === 'moov' || tag === 'free' || tag === 'skip' || tag === 'wide' || tag === 'mdat' || tag === 'styp';
  };

  const cacheIndex = (url, index) => {
    if (!url || !index) return;
    if (mp4IndexCache.has(url)) mp4IndexCache.delete(url);
    mp4IndexCache.set(url, index);
    while (mp4IndexCache.size > MAX_INDEX_CACHE) {
      const oldest = mp4IndexCache.keys().next().value;
      mp4IndexCache.delete(oldest);
    }
  };

  const doXhrRange = (ctx, url, start, end, timeoutMs, withReferer = false) => new Promise((resolve, reject) => {
    if (typeof ctx?.GM?.xhr !== 'function') return reject(new Error('GM_xmlhttpRequest unavailable'));
    let settled = false;
    const finish = (err, res) => {
      if (settled) return;
      settled = true;
      err ? reject(err) : resolve(res);
    };
    const headers = { Range: `bytes=${start}-${end}` };
    if (withReferer && ctx?.loc?.href) headers.Referer = ctx.loc.href;
    ctx.GM.xhr({
      method: 'GET',
      url,
      headers,
      responseType: 'arraybuffer',
      timeout: timeoutMs,
      onload: async resp => {
        const status = Number(resp?.status) || 0;
        if (status && (status < 200 || status >= 400)) {
          return finish(Object.assign(new Error(`HTTP ${status}`), { status }));
        }
        const raw = resp?.response;
        let rawBuffer = raw;
        if (raw && typeof raw.arrayBuffer === 'function' && !(raw instanceof ArrayBuffer) && !ArrayBuffer.isView(raw)) {
          try { rawBuffer = await raw.arrayBuffer(); }
          catch (err) { return finish(err instanceof Error ? err : new Error('Invalid range response')); }
        }
        let bytes = rawBuffer instanceof ArrayBuffer
          ? new Uint8Array(rawBuffer)
          : (ArrayBuffer.isView(rawBuffer) ? new Uint8Array(rawBuffer.buffer, rawBuffer.byteOffset, rawBuffer.byteLength) : null);
        if (!bytes) return finish(new Error('Empty range response'));
        const cr = parseContentRange(resp?.responseHeaders);
        const contentLength = parseContentLength(resp?.responseHeaders);
        let total = cr?.total ?? (status === 200 ? (contentLength ?? bytes.length) : null);
        let rangeStart = cr?.start ?? 0;
        if (!cr && status === 200 && start > 0) {
          const requestedLength = end - start + 1;
          if (bytes.length >= end + 1) {
            bytes = bytes.subarray(start, end + 1);
            rangeStart = start;
          } else if (bytes.length === requestedLength) {
            // Some fetch/XHR shims return the requested slice with a 200 status
            // and omit Content-Range. Preserve its requested origin.
            rangeStart = start;
            total = contentLength === bytes.length ? null : (total ?? start + bytes.length);
          }
        }
        finish(null, { bytes, total, status, rangeStart });
      },
      onerror: err => finish(err instanceof Error ? err : new Error('XHR range failed')),
      ontimeout: () => finish(new Error('XHR range timeout'))
    });
  });

   const xhrRange = async (ctx, url, start, end, timeoutMs = XHR_TIMEOUT_MS) => {
    try {
      return await doXhrRange(ctx, url, start, end, timeoutMs, false);
    } catch (err) {
      if (err?.status === 403 && ctx?.loc?.href) {
        return await doXhrRange(ctx, url, start, end, timeoutMs, true);
      }
      throw err;
    }
  };

   const xhrBlob = (ctx, url, timeoutMs = XHR_TIMEOUT_MS) => new Promise((resolve, reject) => {
    if (typeof ctx?.GM?.xhr !== 'function') return reject(new Error('GM_xmlhttpRequest unavailable'));
    let settled = false;
    const finish = (err, res) => {
      if (settled) return;
      settled = true;
      err ? reject(err) : resolve(res);
    };
    ctx.GM.xhr({
      method: 'GET',
      url,
      responseType: 'blob',
      timeout: timeoutMs,
      onload: resp => {
        const status = Number(resp?.status) || 0;
        if (status && (status < 200 || status >= 400)) return finish(new Error(`HTTP ${status}`));
        const blob = resp?.response;
        if (!blob) return finish(new Error('Empty blob response'));
        finish(null, blob);
      },
      onerror: err => finish(err instanceof Error ? err : new Error('XHR blob failed')),
      ontimeout: () => finish(new Error('XHR blob timeout'))
    });
  });

  const iterBoxes = (bytes, view, start, end) => {
    const out = [];
    let p = start;
    const limit = Math.min(end, bytes.length);
    while (p + 8 <= limit) {
      let sz = view.getUint32(p);
      let hs = 8;
      if (sz === 1) {
        if (p + 16 > limit) break;
        sz = readU64(view, p + 8);
        hs = 16;
      } else if (sz === 0) {
        sz = limit - p;
      }
      if (!Number.isFinite(sz) || sz < hs) break;
      const type = readAscii(bytes, p + 4, 4);
      const boxEnd = p + sz;
      out.push({ type, start: p, bodyStart: p + hs, end: Math.min(limit, boxEnd), fullEnd: boxEnd, size: sz });
      if (boxEnd > limit || boxEnd <= p) break;
      p = boxEnd;
    }
    return out;
  };

  const findBox = (bytes, view, start, end, type) =>
    iterBoxes(bytes, view, start, end).find(b => b.type === type) || null;

  const findAllBoxes = (bytes, view, start, end, type) =>
    iterBoxes(bytes, view, start, end).filter(b => b.type === type);

  const readBoxHeaderAt = (bytes, view, pos) => {
    if (pos + 8 > bytes.length) return null;
    let sz = view.getUint32(pos);
    let hs = 8;
    if (sz === 1) {
      if (pos + 16 > bytes.length) return null;
      sz = readU64(view, pos + 8);
      hs = 16;
    }
    if (!Number.isFinite(sz) || sz < 8) return null;
    return { type: readAscii(bytes, pos + 4, 4), size: sz, hs };
  };

  const locateAndFetchMoov = async (ctx, url) => {
    const head = await xhrRange(ctx, url, 0, INITIAL_PROBE_BYTES - 1);
    const totalSize = head.total;
    const firstBytes = head.bytes;
    if (!isIsoBmffHeader(firstBytes)) {
      return { notMp4: true, totalSize, headBytes: firstBytes };
    }

    let winStart = 0;
    let winBytes = firstBytes;
    let pos = 0;

    for (let hop = 0; hop < 16; hop++) {
      if (pos < winStart || pos + 16 > winStart + winBytes.length) {
        if (totalSize !== null && pos >= totalSize) break;
        const fetchEnd = totalSize !== null ? Math.min(totalSize - 1, pos + INITIAL_PROBE_BYTES - 1) : pos + INITIAL_PROBE_BYTES - 1;
        const chunk = await xhrRange(ctx, url, pos, fetchEnd);
        winStart = pos;
        winBytes = chunk.bytes;
        if (winBytes.length < 8) break;
      }

      const view = new DataView(winBytes.buffer, winBytes.byteOffset, winBytes.byteLength);
      const hdr = readBoxHeaderAt(winBytes, view, pos - winStart);
      if (!hdr) break;

      const boxSize = hdr.size === 0 && totalSize !== null ? totalSize - pos : hdr.size;
      if (hdr.type === 'moov') {
        if (boxSize > MAX_MOOV_BYTES) throw new Error('MP4 moov too large');
        const relStart = pos - winStart;
        if (relStart >= 0 && relStart + boxSize <= winBytes.length) {
          return { moovBytes: winBytes.subarray(relStart, relStart + boxSize), totalSize };
        }
        const moovResp = await xhrRange(ctx, url, pos, pos + boxSize - 1);
        return { moovBytes: moovResp.bytes, totalSize };
      }

      if (!boxSize || boxSize < hdr.hs) break;
      pos += boxSize;
    }

    // Fallback for trailing moov when an earlier mdat had size=0 or unexpected layout
    if (totalSize !== null && totalSize > INITIAL_PROBE_BYTES) {
      const tailStart = Math.max(0, totalSize - Math.min(totalSize, 8 * 1024 * 1024));
      const tail = await xhrRange(ctx, url, tailStart, totalSize - 1);
      const tb = tail.bytes;
      const tv = new DataView(tb.buffer, tb.byteOffset, tb.byteLength);
      for (let i = 0; i + 8 <= tb.length; i++) {
        if (tb[i + 4] === 0x6d && tb[i + 5] === 0x6f && tb[i + 6] === 0x6f && tb[i + 7] === 0x76) {
          const sz = tv.getUint32(i);
          if (sz >= 64 && sz <= MAX_MOOV_BYTES && i + sz <= tb.length) {
            return { moovBytes: tb.subarray(i, i + sz), totalSize };
          }
        }
      }
    }

    return { notMp4: true, totalSize };
  };

  const parseTkhdRotation = (view, tkhd) => {
    if (!tkhd || tkhd.end - tkhd.bodyStart < 72) return 0;
    const ver = view.getUint8(tkhd.bodyStart);
    const matrixOff = tkhd.bodyStart + (ver === 1 ? 52 : 40);
    if (matrixOff + 36 > tkhd.end) return 0;
    const a = view.getInt32(matrixOff) / 65536;
    const b = view.getInt32(matrixOff + 4) / 65536;
    const c = view.getInt32(matrixOff + 12) / 65536;
    const d = view.getInt32(matrixOff + 16) / 65536;
    if (Math.abs(a) < 0.1 && Math.abs(d) < 0.1) {
      if (b > 0.5 && c < -0.5) return 90;
      if (b < -0.5 && c > 0.5) return 270;
    }
    if (a < -0.5 && d < -0.5) return 180;
    return 0;
  };

  const parseHevcCodec = (entryType, body) => {
    if (body.length < 23) return null;
    const profileSpace = (body[1] >> 6) & 0x03;
    const tierFlag = (body[1] >> 5) & 0x01;
    const profileIdc = body[1] & 0x1f;
    const compat = ((body[2] << 24) | (body[3] << 16) | (body[4] << 8) | body[5]) >>> 0;
    // Reverse 32 bits of profile_compatibility_flags for RFC 6381 hex representation
    let rev = 0;
    for (let i = 0; i < 32; i++) rev = (rev << 1) | ((compat >>> i) & 1);
    rev = rev >>> 0;
    const levelIdc = body[12];
    const spaceStr = ['', 'A', 'B', 'C'][profileSpace] || '';
    const tierStr = tierFlag ? 'H' : 'L';
    const constraints = [];
    for (let i = 6; i < 12; i++) constraints.push(body[i]);
    while (constraints.length > 1 && constraints[constraints.length - 1] === 0) constraints.pop();
    const cStr = constraints.map(x => x.toString(16).toUpperCase()).join('.');
    return `${entryType}.${spaceStr}${profileIdc}.${rev.toString(16).toUpperCase()}.${tierStr}${levelIdc}.${cStr}`;
  };

  const parseVisualSampleEntry = (bytes, view, stsd) => {
    if (!stsd || stsd.end - stsd.bodyStart < 16) return null;
    const entryCount = view.getUint32(stsd.bodyStart + 4);
    if (entryCount < 1) return null;
    const entry = iterBoxes(bytes, view, stsd.bodyStart + 8, stsd.end)[0];
    if (!entry || entry.end - entry.bodyStart < 78) return null;

    const codedWidth = view.getUint16(entry.bodyStart + 24);
    const codedHeight = view.getUint16(entry.bodyStart + 26);
    const childStart = entry.bodyStart + 78;

    if (entry.type === 'avc1' || entry.type === 'avc3') {
      const avcC = findBox(bytes, view, childStart, entry.end, 'avcC');
      if (!avcC || avcC.end - avcC.bodyStart < 4) return null;
      const desc = bytes.slice(avcC.bodyStart, avcC.end);
      const codec = `avc1.${hex2(desc[1])}${hex2(desc[2])}${hex2(desc[3])}`;
      return { codec, description: desc, codedWidth, codedHeight };
    }

    if (entry.type === 'hvc1' || entry.type === 'hev1') {
      const hvcC = findBox(bytes, view, childStart, entry.end, 'hvcC');
      if (!hvcC) return null;
      const desc = bytes.slice(hvcC.bodyStart, hvcC.end);
      const codec = parseHevcCodec(entry.type, desc);
      return codec ? { codec, description: desc, codedWidth, codedHeight } : null;
    }

    if (entry.type === 'vp09') {
      const vpcC = findBox(bytes, view, childStart, entry.end, 'vpcC');
      if (!vpcC || vpcC.end - vpcC.bodyStart < 8) return null;
      const profile = bytes[vpcC.bodyStart + 4];
      const level = bytes[vpcC.bodyStart + 5];
      const bitDepth = (bytes[vpcC.bodyStart + 6] >> 4) & 0x0f;
      return { codec: `vp09.${pad2(profile)}.${pad2(level)}.${pad2(bitDepth || 8)}`, codedWidth, codedHeight };
    }

    if (entry.type === 'av01') {
      const av1C = findBox(bytes, view, childStart, entry.end, 'av1C');
      if (!av1C || av1C.end - av1C.bodyStart < 4) return null;
      const b1 = bytes[av1C.bodyStart + 1];
      const b2 = bytes[av1C.bodyStart + 2];
      const seqProfile = (b1 >> 5) & 0x07;
      const seqLevel = b1 & 0x1f;
      const tier = (b2 >> 7) & 1 ? 'H' : 'M';
      const highBit = (b2 >> 6) & 1;
      const twelveBit = (b2 >> 5) & 1;
      const bitDepth = seqProfile === 2 && highBit ? (twelveBit ? 12 : 10) : (highBit ? 10 : 8);
      return {
        codec: `av01.${seqProfile}.${pad2(seqLevel)}${tier}.${pad2(bitDepth)}`,
        description: bytes.slice(av1C.bodyStart, av1C.end),
        codedWidth,
        codedHeight
      };
    }

    return null;
  };

   const parseMp4Moov = moovBytes => {
    const view = new DataView(moovBytes.buffer, moovBytes.byteOffset, moovBytes.byteLength);
    const root = iterBoxes(moovBytes, view, 0, moovBytes.length)[0];
    if (!root || root.type !== 'moov') return null;

    const mvhd = findBox(moovBytes, view, root.bodyStart, root.end, 'mvhd');
    let movieTimescale = 1000;
    if (mvhd && mvhd.end - mvhd.bodyStart >= 24) {
      const ver = view.getUint8(mvhd.bodyStart);
      movieTimescale = view.getUint32(mvhd.bodyStart + (ver === 1 ? 20 : 12)) || 1000;
    }

    for (const trak of findAllBoxes(moovBytes, view, root.bodyStart, root.end, 'trak')) {
      const mdia = findBox(moovBytes, view, trak.bodyStart, trak.end, 'mdia');
      const hdlr = mdia && findBox(moovBytes, view, mdia.bodyStart, mdia.end, 'hdlr');
      if (!hdlr || hdlr.end - hdlr.bodyStart < 12) continue;
      if (readAscii(moovBytes, hdlr.bodyStart + 8, 4) !== 'vide') continue;

      const tkhd = findBox(moovBytes, view, trak.bodyStart, trak.end, 'tkhd');
      const trackRotation = parseTkhdRotation(view, tkhd);

      const mdhd = findBox(moovBytes, view, mdia.bodyStart, mdia.end, 'mdhd');
      if (!mdhd || mdhd.end - mdhd.bodyStart < 24) continue;
      const mdVer = view.getUint8(mdhd.bodyStart);
      const timescale = view.getUint32(mdhd.bodyStart + (mdVer === 1 ? 20 : 12)) || 1000;

      let editMediaTime = 0;
      let editDelayTicks = 0;
      const edts = findBox(moovBytes, view, trak.bodyStart, trak.end, 'edts');
      const elst = edts && findBox(moovBytes, view, edts.bodyStart, edts.end, 'elst');
      if (elst && elst.end - elst.bodyStart >= 8) {
        const eVer = view.getUint8(elst.bodyStart);
        const count = view.getUint32(elst.bodyStart + 4);
        let ep = elst.bodyStart + 8;
        const step = eVer === 1 ? 20 : 12;
        for (let i = 0; i < count && ep + step <= elst.end; i++, ep += step) {
          const segDur = eVer === 1 ? readU64(view, ep) : view.getUint32(ep);
          const mediaTime = eVer === 1 ? readI64(view, ep + 8) : view.getInt32(ep + 4);
          if (mediaTime < 0) {
            editDelayTicks += Math.round((segDur / movieTimescale) * timescale);
          } else {
            editMediaTime = mediaTime;
            break;
          }
        }
      }

      const minf = findBox(moovBytes, view, mdia.bodyStart, mdia.end, 'minf');
      const stbl = minf && findBox(moovBytes, view, minf.bodyStart, minf.end, 'stbl');
      if (!stbl) continue;

      const stsd = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stsd');
      const codecInfo = parseVisualSampleEntry(moovBytes, view, stsd);
      if (!codecInfo) continue;

      const sttsBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stts');
      const stszBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stsz');
      const stscBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stsc');
      const stcoBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stco');
      const co64Box = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'co64');
      if (!sttsBox || !stszBox || !stscBox || (!stcoBox && !co64Box)) continue;

      // stts
      const sttsCount = view.getUint32(sttsBox.bodyStart + 4);
      const stts = [];
      for (let i = 0, p = sttsBox.bodyStart + 8; i < sttsCount && p + 8 <= sttsBox.end; i++, p += 8) {
        stts.push({ count: view.getUint32(p), delta: view.getUint32(p + 4) });
      }

      // ctts (optional)
      const cttsBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'ctts');
      const ctts = [];
      if (cttsBox && cttsBox.end - cttsBox.bodyStart >= 8) {
        const cVer = view.getUint8(cttsBox.bodyStart);
        const cCount = view.getUint32(cttsBox.bodyStart + 4);
        for (let i = 0, p = cttsBox.bodyStart + 8; i < cCount && p + 8 <= cttsBox.end; i++, p += 8) {
          ctts.push({
            count: view.getUint32(p),
            offset: cVer === 1 ? view.getInt32(p + 4) : view.getUint32(p + 4)
          });
        }
      }

      // stss (optional; absent means all samples are sync)
      const stssBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stss');
      let syncSamples = null;
      if (stssBox && stssBox.end - stssBox.bodyStart >= 8) {
        const sCount = view.getUint32(stssBox.bodyStart + 4);
        syncSamples = new Uint32Array(Math.min(sCount, Math.floor((stssBox.end - stssBox.bodyStart - 8) / 4)));
        for (let i = 0, p = stssBox.bodyStart + 8; i < syncSamples.length; i++, p += 4) {
          syncSamples[i] = view.getUint32(p);
        }
      }

      // stsz
      const fixedSize = view.getUint32(stszBox.bodyStart + 4);
      const sampleCount = view.getUint32(stszBox.bodyStart + 8);
      if (!sampleCount) continue;
      let sampleSizes = null;
      if (fixedSize === 0) {
        const avail = Math.min(sampleCount, Math.floor((stszBox.end - stszBox.bodyStart - 12) / 4));
        sampleSizes = new Uint32Array(avail);
        for (let i = 0, p = stszBox.bodyStart + 12; i < avail; i++, p += 4) {
          sampleSizes[i] = view.getUint32(p);
        }
      }

      // stsc
      const scCount = view.getUint32(stscBox.bodyStart + 4);
      const stsc = [];
      for (let i = 0, p = stscBox.bodyStart + 8; i < scCount && p + 12 <= stscBox.end; i++, p += 12) {
        stsc.push({ firstChunk: view.getUint32(p), samplesPerChunk: view.getUint32(p + 4) });
      }
      if (!stsc.length) continue;

      // stco / co64
      let chunkOffsets;
      if (co64Box) {
        const n = Math.min(view.getUint32(co64Box.bodyStart + 4), Math.floor((co64Box.end - co64Box.bodyStart - 8) / 8));
        chunkOffsets = new Float64Array(n);
        for (let i = 0, p = co64Box.bodyStart + 8; i < n; i++, p += 8) chunkOffsets[i] = readU64(view, p);
      } else {
        const n = Math.min(view.getUint32(stcoBox.bodyStart + 4), Math.floor((stcoBox.end - stcoBox.bodyStart - 8) / 4));
        chunkOffsets = new Float64Array(n);
        for (let i = 0, p = stcoBox.bodyStart + 8; i < n; i++, p += 4) chunkOffsets[i] = view.getUint32(p);
      }

      return {
        ...codecInfo,
        trackRotation,
        timescale,
        editMediaTime,
        editDelayTicks,
        sampleCount: sampleSizes ? sampleSizes.length : sampleCount,
        fixedSize,
        sampleSizes,
        stts,
        ctts,
        syncSamples,
        stsc,
        chunkOffsets
      };
    }
    return null;
  };

  const getSampleSize = (track, idx) => (track.fixedSize > 0 ? track.fixedSize : (track.sampleSizes[idx] || 0));

  const findSampleAtTick = (track, targetTick) => {
    let sample = 0;
    let dts = 0;
    for (const run of track.stts) {
      const dur = run.count * run.delta;
      if (dts + dur > targetTick && run.delta > 0) {
        const step = Math.floor((targetTick - dts) / run.delta);
        return Math.min(track.sampleCount - 1, sample + Math.max(0, step));
      }
      dts += dur;
      sample += run.count;
    }
    return Math.max(0, track.sampleCount - 1);
  };

  const findPrecedingSyncSample = (track, targetSample) => {
    const ss = track.syncSamples;
    if (!ss) return targetSample;
    if (!ss.length) return 0;
    const targetOneBased = targetSample + 1;
    let lo = 0;
    let hi = ss.length - 1;
    let best = ss[0];
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ss[mid] <= targetOneBased) {
        best = ss[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return Math.max(0, Math.min(targetSample, best - 1));
  };

  const computeSampleTimings = (track, fromIdx, toIdx) => {
    const out = new Array(toIdx - fromIdx + 1);
    // 1. DTS & delta via stts
    let idx = 0;
    let dts = 0;
    for (const run of track.stts) {
      const runEnd = idx + run.count;
      if (runEnd <= fromIdx) {
        dts += run.count * run.delta;
        idx = runEnd;
        continue;
      }
      const startI = Math.max(fromIdx, idx);
      const endI = Math.min(toIdx + 1, runEnd);
      let curDts = dts + (startI - idx) * run.delta;
      for (let s = startI; s < endI; s++) {
        out[s - fromIdx] = { dts: curDts, pts: curDts, delta: run.delta };
        curDts += run.delta;
      }
      dts += run.count * run.delta;
      idx = runEnd;
      if (idx > toIdx) break;
    }
    // 2. CTS offset via ctts
    if (track.ctts.length) {
      let ci = 0;
      for (const run of track.ctts) {
        const runEnd = ci + run.count;
        if (runEnd <= fromIdx) { ci = runEnd; continue; }
        const startI = Math.max(fromIdx, ci);
        const endI = Math.min(toIdx + 1, runEnd);
        for (let s = startI; s < endI; s++) out[s - fromIdx].pts += run.offset;
        ci = runEnd;
        if (ci > toIdx) break;
      }
    }
    return out;
  };

  const locateSampleBytes = (track, fromIdx, toIdx) => {
    const result = [];
    const totalChunks = track.chunkOffsets.length;
    let sampleCursor = 0;

    for (let r = 0; r < track.stsc.length; r++) {
      const firstChunk = track.stsc[r].firstChunk - 1;
      const nextChunk = r + 1 < track.stsc.length ? track.stsc[r + 1].firstChunk - 1 : totalChunks;
      const perChunk = track.stsc[r].samplesPerChunk;
      const runChunks = Math.max(0, nextChunk - firstChunk);
      const runSamples = runChunks * perChunk;

      if (sampleCursor + runSamples <= fromIdx) {
        sampleCursor += runSamples;
        continue;
      }

      const startChunkOffset = Math.floor((Math.max(fromIdx, sampleCursor) - sampleCursor) / perChunk);
      for (let c = firstChunk + startChunkOffset; c < nextChunk && sampleCursor <= toIdx; c++) {
        const chunkStartSample = sampleCursor + (c - firstChunk) * perChunk;
        let byteOff = track.chunkOffsets[c];
        for (let k = 0; k < perChunk; k++) {
          const sIdx = chunkStartSample + k;
          if (sIdx > toIdx) break;
          const size = getSampleSize(track, sIdx);
          if (sIdx >= fromIdx) {
            result.push({ sampleIndex: sIdx, offset: byteOff, size });
          }
          byteOff += size;
        }
        if (chunkStartSample + perChunk > toIdx) return result;
      }
      sampleCursor += runSamples;
      if (sampleCursor > toIdx) break;
    }
    return result;
  };

   const buildSamplePlan = (track, targetSec) => {
    const sec = Math.max(0, Number(targetSec) || 0);
    const movieSec = Math.max(0, sec - track.editDelayTicks / track.timescale);
    const targetTick = Math.round(movieSec * track.timescale) + track.editMediaTime;

    const targetSample = findSampleAtTick(track, targetTick);
    const syncSample = findPrecedingSyncSample(track, targetSample);
    const extraTail = track.ctts.length ? 8 : 0;
    const maxEnd = Math.min(track.sampleCount - 1, syncSample + MAX_GOP_SAMPLES - 1);
    const endSample = Math.min(maxEnd, targetSample + extraTail);

    const locations = locateSampleBytes(track, syncSample, endSample);
    const timings = computeSampleTimings(track, syncSample, endSample);
    return { targetTick, targetSample, syncSample, endSample, locations, timings };
  };

  const fetchLocationsBuffer = async (ctx, url, locations) => {
    if (!locations.length) throw new Error('No video samples located');
    let minByte = Infinity;
    let maxByte = 0;
    for (const loc of locations) {
      if (loc.size <= 0) continue;
      if (loc.offset < minByte) minByte = loc.offset;
      if (loc.offset + loc.size > maxByte) maxByte = loc.offset + loc.size;
    }
    if (!Number.isFinite(minByte) || maxByte <= minByte) throw new Error('Invalid sample byte span');
    if (maxByte - minByte > MAX_GOP_BYTES) throw new Error('GOP byte span exceeds limit');
    const resp = await xhrRange(ctx, url, minByte, maxByte - 1);
    return { baseOffset: minByte, bytes: resp.bytes };
  };

  const decodeTargetFrame = async (win, track, plan, sampleBuf) => {
    const VD = win?.VideoDecoder || (typeof VideoDecoder !== 'undefined' ? VideoDecoder : null);
    const EVC = win?.EncodedVideoChunk || (typeof EncodedVideoChunk !== 'undefined' ? EncodedVideoChunk : null);
    if (typeof VD !== 'function' || typeof EVC !== 'function') {
      throw new Error('WebCodecs VideoDecoder unavailable');
    }

    const config = {
      codec: track.codec,
      ...(track.description ? { description: track.description } : {}),
      ...(track.codedWidth ? { codedWidth: track.codedWidth } : {}),
      ...(track.codedHeight ? { codedHeight: track.codedHeight } : {})
    };
    if (typeof VD.isConfigSupported === 'function') {
      const sup = await VD.isConfigSupported(config);
      if (!sup?.supported) throw new Error(`Unsupported codec ${track.codec}`);
    }

    const targetUs = Math.round((plan.targetTick / track.timescale) * 1e6);
    const frames = [];
    let decodeError = null;
    const decoder = new VD({
      output: frame => frames.push(frame),
      error: err => { decodeError = err || new Error('Decode failed'); }
    });

    try {
      decoder.configure(config);
      for (let i = 0; i < plan.locations.length; i++) {
        const loc = plan.locations[i];
        const timing = plan.timings[i] || { pts: 0, delta: 0 };
        const rel = loc.offset - sampleBuf.baseOffset;
        if (rel < 0 || rel + loc.size > sampleBuf.bytes.length) continue;
        const chunkBytes = sampleBuf.bytes.subarray(rel, rel + loc.size);
        const isKey = i === 0;
        const tsUs = Math.round((timing.pts / track.timescale) * 1e6);
        const durUs = Math.max(0, Math.round((timing.delta / track.timescale) * 1e6));
        decoder.decode(new EVC({ type: isKey ? 'key' : 'delta', timestamp: tsUs, duration: durUs, data: chunkBytes }));
      }
      await decoder.flush();
      if (decodeError) throw decodeError;
      if (!frames.length) throw new Error('No decoded frame');

      let best = frames[0];
      let bestDiff = Math.abs((best.timestamp ?? 0) - targetUs);
      for (let i = 1; i < frames.length; i++) {
        const diff = Math.abs((frames[i].timestamp ?? 0) - targetUs);
        if (diff <= bestDiff) {
          bestDiff = diff;
          best = frames[i];
        }
      }
      for (const f of frames) {
        if (f !== best) { try { f.close?.(); } catch {} }
      }
      return best;
    } catch (err) {
      for (const f of frames) { try { f.close?.(); } catch {} }
      throw err;
    } finally {
      try { decoder.close?.(); } catch {}
    }
  };

  const captureSmallBlobViaXhr = async (ctx, url, targetTime, drawAndExport, userAngle) => {
    const blob = await xhrBlob(ctx, url);
    const urlApi = ctx.win?.URL || (typeof URL !== 'undefined' ? URL : null);
    if (!blob || typeof urlApi?.createObjectURL !== 'function') throw new Error('Blob URL unavailable');
    const objUrl = urlApi.createObjectURL(blob);
    const v = ctx.doc.createElement('video');
    try {
      return await new Promise((resolve, reject) => {
        let settled = false;
        const finish = (err, res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          v.onloadedmetadata = v.onloadeddata = v.onseeked = v.onerror = null;
          err ? reject(err) : resolve(res);
        };
        const timer = setTimeout(() => finish(new Error('Blob video decode timeout')), XHR_TIMEOUT_MS);
        timer?.unref?.();
        v.muted = true;
        v.playsInline = true;
        v.preload = 'auto';
        v.onerror = () => finish(new Error('Blob video load failed'));
        const grab = async () => {
          const w = Number(v.videoWidth) || 0;
          const h = Number(v.videoHeight) || 0;
          if (!w || !h) return finish(new Error('Blob video frame not ready'));
          try { finish(null, await drawAndExport(v, w, h, userAngle)); } catch (err) { finish(err); }
        };
        v.onloadedmetadata = () => {
          if (Number.isFinite(targetTime) && targetTime > 0.05) {
            v.onseeked = () => grab();
            try { v.currentTime = targetTime; } catch { grab(); }
          } else if (v.readyState >= 2) {
            grab();
          } else {
            v.onloadeddata = () => grab();
          }
        };
        v.src = objUrl;
        try { v.load?.(); } catch {}
      });
    } finally {
      try { v.pause?.(); v.removeAttribute?.('src'); v.load?.(); } catch {}
      try { urlApi.revokeObjectURL?.(objUrl); } catch {}
    }
  };

   const captureViaGmXhr = async (ctx, video, src, userAngle, drawAndExport) => {
    if (typeof ctx?.GM?.xhr !== 'function') throw new Error('GM_xmlhttpRequest unavailable');
    const targetTime = Number(video?.currentTime) || 0;

    let track = mp4IndexCache.get(src) || null;
    let totalSize = null;
    let notMp4 = false;

    if (!track) {
      const located = await locateAndFetchMoov(ctx, src);
      totalSize = located.totalSize;
      if (located.notMp4) {
        notMp4 = true;
      } else {
        track = parseMp4Moov(located.moovBytes);
        if (!track) notMp4 = true;
        else cacheIndex(src, track);
      }
    }

    if (track) {
      try {
        const plan = buildSamplePlan(track, targetTime);
        const sampleBuf = await fetchLocationsBuffer(ctx, src, plan.locations);
        const frame = await decodeTargetFrame(ctx.win, track, plan, sampleBuf);
        try {
          const w = Number(frame.displayWidth) || Number(frame.codedWidth) || Number(video?.videoWidth) || track.codedWidth;
          const h = Number(frame.displayHeight) || Number(frame.codedHeight) || Number(video?.videoHeight) || track.codedHeight;
          const totalAngle = ((Number(userAngle) || 0) + (Number(track.trackRotation) || 0)) % 360;
          return await drawAndExport(frame, w, h, totalAngle);
        } finally {
          try { frame.close?.(); } catch {}
        }
      } catch (err) {
        if (totalSize !== null && totalSize <= MAX_SMALL_BLOB_BYTES) {
          return await captureSmallBlobViaXhr(ctx, src, targetTime, drawAndExport, userAngle);
        }
        throw err;
      }
    }

    if (notMp4 && (totalSize === null || totalSize <= MAX_SMALL_BLOB_BYTES)) {
      return await captureSmallBlobViaXhr(ctx, src, targetTime, drawAndExport, userAngle);
    }
    throw Object.assign(new Error('Unsupported cross-origin media stream'), { name: 'SecurityError' });
  };

  return { captureViaGmXhr };
})();

// === player/screenshot.js ===
const mod_player_screenshot = (() => {
  const { captureViaGmXhr } = mod_player_mp4_capture;

  const BLOB_REVOKE_MS = 15000;
  const CORS_PROBE_TIMEOUT_MS = 4000;
  const FRAME_RELAY_TIMEOUT_MS = 200;
  const activeShots = new WeakSet();

  const isSecurityError = err => {
    if (!err) return false;
    const name = String(err.name || '');
    const msg = String(err.message || err || '');
    return name === 'SecurityError' || /tainted|cross[- ]?origin|security/i.test(msg);
  };

  const isHttpUrl = raw => /^https?:\/\//i.test(String(raw || '').trim());

  const resolveMediaSrc = video => {
    const direct = String(video?.currentSrc || video?.src || '').trim();
    if (direct) return direct;
    try {
      const srcEl = video?.querySelector?.('source[src]');
      if (srcEl) return String(srcEl.src || srcEl.getAttribute?.('src') || '').trim();
    } catch {}
    return '';
  };

  const sanitizeFilenamePart = raw =>
    String(raw || '')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
      .replace(/\s+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);

   const buildScreenshotFilename = (doc, video) => {
    const title = sanitizeFilenamePart(doc?.title);
    const sec = Number(video?.currentTime);
    const stamp = Number.isFinite(sec) && sec >= 0
      ? `${Math.floor(sec / 60)}m${String(Math.floor(sec % 60)).padStart(2, '0')}s`
      : Date.now().toString(36);
    const uniq = Date.now().toString(36).slice(-4);
    return `${title || 'h5ve'}_${stamp}_${uniq}.png`;
  };

  const measureSource = (source, fallbackRect = null) => {
    if (!source) return null;
    const tag = String(source.tagName || '').toUpperCase();
    let w = 0;
    let h = 0;
    if (tag === 'VIDEO') {
      w = Number(source.videoWidth) || 0;
      h = Number(source.videoHeight) || 0;
    } else if (tag === 'CANVAS') {
      w = Number(source.width) || 0;
      h = Number(source.height) || 0;
    } else if (typeof source.width === 'number' && typeof source.height === 'number') {
      w = source.width;
      h = source.height;
    }
    if ((w <= 0 || h <= 0) && fallbackRect) {
      const r = source.getBoundingClientRect?.();
      w = Math.round(Number(source.clientWidth) || Number(r?.width) || 0);
      h = Math.round(Number(source.clientHeight) || Number(r?.height) || 0);
    }
    return w > 0 && h > 0 ? { width: Math.round(w), height: Math.round(h) } : null;
  };

  const findFallbackCanvas = (shell, video) => {
    if (!shell?.querySelectorAll) return null;
    let best = null;
    let bestArea = 0;
    const vRect = video?.getBoundingClientRect?.();
    for (const el of Array.from(shell.querySelectorAll('canvas'))) {
      const w = Number(el.width) || 0;
      const h = Number(el.height) || 0;
      if (w < 64 || h < 64) continue;
      const r = el.getBoundingClientRect?.();
      const area = (r?.width || w) * (r?.height || h);
      if (vRect && r && r.width > 0 && r.height > 0) {
        const ow = Math.max(0, Math.min(r.right, vRect.right) - Math.max(r.left, vRect.left));
        const oh = Math.max(0, Math.min(r.bottom, vRect.bottom) - Math.max(r.top, vRect.top));
        if (ow * oh <= 0) continue;
      }
      if (area > bestArea) {
        best = el;
        bestArea = area;
      }
    }
    return best;
  };

   const drawToCanvas = (doc, source, width, height, angle = 0) => {
    const canvas = doc.createElement('canvas');
    const norm = (((Math.round(Number(angle) / 90) * 90) % 360) + 360) % 360;
    const quarter = norm === 90 || norm === 270;
    canvas.width = quarter ? height : width;
    canvas.height = quarter ? width : height;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) throw new Error('2D context unavailable');
    if (norm === 0) {
      ctx2d.drawImage(source, 0, 0, width, height);
    } else {
      ctx2d.save();
      ctx2d.translate(canvas.width / 2, canvas.height / 2);
      ctx2d.rotate((norm * Math.PI) / 180);
      ctx2d.drawImage(source, -width / 2, -height / 2, width, height);
      ctx2d.restore();
    }
    return canvas;
  };

   const exportCanvas = canvas => new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, res) => {
      if (settled) return;
      settled = true;
      err ? reject(err) : resolve(res);
    };
    const readDataUrl = () => {
      const dataUrl = canvas.toDataURL?.('image/png');
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) return dataUrl;
      return null;
    };
    const fallbackDataUrl = () => {
      try {
        const dataUrl = readDataUrl();
        if (dataUrl) return finish(null, { blob: null, dataUrl, readDataUrl });
        finish(new Error('Empty canvas export'));
      } catch (err) {
        finish(err);
      }
    };
    if (typeof canvas.toBlob === 'function') {
      try {
        canvas.toBlob(blob => {
          if (blob) return finish(null, { blob, dataUrl: null, readDataUrl });
          fallbackDataUrl();
        }, 'image/png');
      } catch (err) {
        if (isSecurityError(err)) return finish(err);
        fallbackDataUrl();
      }
    } else {
      fallbackDataUrl();
    }
  });

  const blobToDataUrl = (win, blob) => new Promise((resolve, reject) => {
    const FR = win?.FileReader || (typeof FileReader !== 'undefined' ? FileReader : null);
    if (!FR || !blob) return reject(new Error('FileReader unavailable'));
    const reader = new FR();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });

  const captureViaCorsProbe = (ctx, video, angle) => new Promise((resolve, reject) => {
    const src = resolveMediaSrc(video);
    if (!isHttpUrl(src)) return reject(Object.assign(new Error('Non-HTTP source'), { name: 'SecurityError' }));
    const probe = ctx.doc.createElement('video');
    let done = false;
    const cleanup = () => {
      clearTimeout(timer);
      probe.onloadeddata = probe.onloadedmetadata = probe.onseeked = probe.onerror = null;
      try { probe.pause?.(); } catch {}
      try { probe.removeAttribute?.('src'); probe.load?.(); } catch {}
    };
    const fail = err => {
      if (done) return;
      done = true;
      cleanup();
      reject(err);
    };
    const grab = async () => {
      if (done) return;
      const dims = measureSource(probe, false);
      if (!dims) return fail(new Error('Probe frame not ready'));
      try {
        const canvas = drawToCanvas(ctx.doc, probe, dims.width, dims.height, angle);
        const res = await exportCanvas(canvas);
        done = true;
        cleanup();
        resolve(res);
      } catch (err) {
        fail(err);
      }
    };
    const timer = setTimeout(() => fail(Object.assign(new Error('CORS probe timeout'), { name: 'SecurityError' })), CORS_PROBE_TIMEOUT_MS);
    timer?.unref?.();

    probe.crossOrigin = 'anonymous';
    probe.muted = true;
    probe.playsInline = true;
    probe.preload = 'auto';
    probe.onerror = () => fail(Object.assign(new Error('CORS probe blocked'), { name: 'SecurityError' }));
    const targetTime = Number(video.currentTime);
    probe.onloadedmetadata = () => {
      if (Number.isFinite(targetTime) && targetTime > 0.05) {
        probe.onseeked = () => grab();
        try { probe.currentTime = targetTime; } catch { grab(); }
      } else if (probe.readyState >= 2) {
        grab();
      } else {
        probe.onloadeddata = () => grab();
      }
    };
    probe.src = src;
    try { probe.load?.(); } catch {}
  });

   const triggerAnchorDownload = (doc, win, href, filename, { revoke = false } = {}) => {
    const a = doc.createElement('a');
    a.onclick = ev => ev.stopPropagation();
    a.href = href;
    a.download = filename;
    a.rel = 'noopener';
    if (a.dataset) a.dataset.h5veDownload = '1';
    a.style.display = 'none';
    const parent = doc.body || doc.documentElement;
    parent?.appendChild(a);
    a.click();
    a.remove();
    if (revoke) {
      const urlApi = win?.URL || (typeof URL !== 'undefined' ? URL : null);
      const t = setTimeout(() => { try { urlApi?.revokeObjectURL?.(href); } catch {} }, BLOB_REVOKE_MS);
      t?.unref?.();
    }
    return true;
  };

  const relayDownloadToTop = (ctx, dataUrl, filename) => new Promise(resolve => {
    if (ctx.isTop || !dataUrl || !ctx.win?.top?.postMessage) return resolve(false);
    const reqId = `ss_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ctx.win.removeEventListener('message', onAck, false); } catch {}
      resolve(ok);
    };
    const onAck = ev => {
      if (ev?.data?.id === 'h5ve:download-screenshot-ack' && ev.data.reqId === reqId) finish(true);
    };
    const timer = setTimeout(() => finish(false), FRAME_RELAY_TIMEOUT_MS);
    timer?.unref?.();
    try {
      ctx.win.addEventListener('message', onAck, false);
      ctx.win.top.postMessage({ id: 'h5ve:download-screenshot', dataUrl, filename, reqId }, '*');
    } catch {
      finish(false);
    }
  });

  const deliverScreenshot = async (ctx, exported, filename) => {
    const urlApi = ctx.win?.URL || (typeof URL !== 'undefined' ? URL : null);
    const getDataUrl = async () => {
      if (exported.dataUrl) return exported.dataUrl;
      if (exported.blob) {
        try { return await blobToDataUrl(ctx.win, exported.blob); } catch {}
      }
      try { return exported.readDataUrl?.() || null; } catch { return null; }
    };
    if (!ctx.isTop) {
      const dataUrl = await getDataUrl();
      if (dataUrl && await relayDownloadToTop(ctx, dataUrl, filename)) return true;
    }
    if (exported.blob && typeof urlApi?.createObjectURL === 'function') {
      try {
        const objUrl = urlApi.createObjectURL(exported.blob);
        return triggerAnchorDownload(ctx.doc, ctx.win, objUrl, filename, { revoke: true });
      } catch {}
    }
    const dataUrl = await getDataUrl();
    if (!dataUrl) throw new Error('Unable to create download URL');
    return triggerAnchorDownload(ctx.doc, ctx.win, dataUrl, filename);
  };

  const drawAndExport = async (doc, source, width, height, angle) => {
    const canvas = drawToCanvas(doc, source, width, height, angle);
    return await exportCanvas(canvas);
  };

   const captureVideoScreenshot = async session => {
    const video = session?.video;
    const ctx = session?.ctx;
    if (!video || !ctx) return false;
    if (activeShots.has(video)) return false;
    activeShots.add(video);
    const MSG = ctx.MSG || {};
    const angle = Number(session.getRotation?.()) || 0;

    try {
      if (typeof session.adapter?.captureScreenshot === 'function') {
        const custom = await session.adapter.captureScreenshot(session, {
          drawAndExport,
          deliver: exported => deliverScreenshot(ctx, exported, buildScreenshotFilename(ctx.doc, video))
        });
        if (typeof custom === 'boolean') return custom;
      }

      let source = video;
      let dims = measureSource(video, Number(video.readyState) >= 2);
      if (!dims) {
        const canvasFallback = findFallbackCanvas(session.shell, video);
        if (canvasFallback) {
          source = canvasFallback;
          dims = measureSource(canvasFallback, false);
        }
      }
      if (!dims) {
        session.showTip?.(MSG.screenshotNotReady || MSG.screenshotFailed || 'Screenshot failed');
        return false;
      }

      let exported = null;
      let lastErr = null;

      // Stage 1: Direct 2D canvas draw & export
      try {
        exported = await drawAndExport(ctx.doc, source, dims.width, dims.height, angle);
      } catch (err) {
        lastErr = err;
      }

      // Stage 2: ImageBitmap fallback for non-CORS draw issues (e.g. hardware surface quirks)
      if (!exported && !isSecurityError(lastErr) && typeof ctx.win?.createImageBitmap === 'function') {
        try {
          const bmp = await ctx.win.createImageBitmap(source);
          try {
            exported = await drawAndExport(ctx.doc, bmp, bmp.width || dims.width, bmp.height || dims.height, angle);
          } finally {
            bmp?.close?.();
          }
        } catch (err) {
          lastErr = err;
        }
      }

      // Stage 3: Tainted cross-origin video -> retry via anonymous CORS probe <video>
      if (!exported && source === video && isSecurityError(lastErr)) {
        try {
          exported = await captureViaCorsProbe(ctx, video, angle);
        } catch (err) {
          lastErr = err;
        }
      }

      // Stage 4: Cross-origin media without CORS headers -> bypass CORS via GM_xmlhttpRequest
      // (Range + WebCodecs VideoDecoder for MP4s of any size, or small-blob decode fallback).
      if (!exported && source === video && isSecurityError(lastErr)) {
        const src = resolveMediaSrc(video);
        if (isHttpUrl(src) && typeof ctx.GM?.xhr === 'function') {
          try {
            exported = await captureViaGmXhr(
              ctx,
              video,
              src,
              angle,
              (srcEl, w, h, totalAngle) => drawAndExport(ctx.doc, srcEl, w, h, totalAngle)
            );
          } catch (err) {
            ctx.debug?.('GM_xhr screenshot fallback failed:', err);
            if (!isSecurityError(lastErr)) lastErr = err;
          }
        }
      }

      if (!exported) {
        const drm = !!(video.mediaKeys || session.adapter?.isDrmProtected?.(session));
        const tip = drm
          ? (MSG.screenshotDrm || MSG.screenshotFailed)
          : (isSecurityError(lastErr) ? (MSG.screenshotCors || MSG.screenshotFailed) : (MSG.screenshotFailed || 'Screenshot failed'));
        ctx.debug?.('screenshot failed:', lastErr);
        session.showTip?.(tip);
        return false;
      }

      try {
        const filename = buildScreenshotFilename(ctx.doc, video);
        await deliverScreenshot(ctx, exported, filename);
        session.showTip?.(MSG.screenshot);
        return true;
      } catch (err) {
        ctx.debug?.('screenshot download failed:', err);
        session.showTip?.(MSG.screenshotFailed || 'Screenshot failed');
        return false;
      }
    } finally {
      activeShots.delete(video);
    }
  };

  return { drawToCanvas, exportCanvas, triggerAnchorDownload, captureVideoScreenshot };
})();

// === adapters/tencent.js ===
const mod_adapters_tencent = (() => {
  const { clamp } = mod_core_config;
  const { getStyle } = mod_core_dom;
  const { drawToCanvas, exportCanvas } = mod_player_screenshot;

  const FAKE_MEDIA_RE = /^fake-i?frame-video$/i;
  const SHELL_SELS = '#player-component, #main-player, #main_player, .main-player-wrapper, .main_player_wrapper, .mod_player_section, .txp_player';
  const TIP_HOST_SELS = '#player-component, #main-player, #main_player, .main-player-wrapper, .main_player_wrapper';
  const CAPTURE_TIMEOUT_MS = 1800;
  const PIP_FRAME_INTERVAL_MS = 33;

  const TENCENT_CSS = `
  #magicdanmaku-iframe-wrapper {
    pointer-events: none !important;
    background: transparent !important;
  }
  #player-component.gm-fp-wrapper,
  #main-player.gm-fp-wrapper {
    width: 100vw !important;
    height: 100vh !important;
    overflow: hidden !important;
  }
  .gm-fp-wrapper .txp_videos_container,
  .gm-fp-wrapper fake-iframe-video,
  .gm-fp-wrapper fake-frame-video {
    width: 100% !important;
    height: 100% !important;
  }
  `;

  // Tencent GainEffector maps volumeGain in [0, 2] to dB = 10 * volumeGain (multiplier = 10^(volumeGain / 2)):
  // 0 => 0 dB (1.0x), 1 => +10 dB (~3.16x), 2 => +20 dB (10.0x).
  const linearToTencentGain = linear => {
    const num = Number(linear);
    if (!Number.isFinite(num) || num <= 1.001) return 0;
    return clamp(+(2 * Math.log10(num)).toFixed(3), 0, 2);
  };

   const isTencentFakeMedia = video =>
    FAKE_MEDIA_RE.test(String(video?.tagName || ''));

  const isThumbplayerFrame = ctx =>
    !!(ctx?.host?.endsWith('.gtimg.cn') && /\/thumbplayer\//.test(ctx.path || ''));

  const resolveFakeRateBounds = ctx => {
    const wasm = ctx?.win?.ThumbPlayerKernelWasm;
    const min = Number(wasm?.MIN_PLAYBACK_RATE);
    const max = Number(wasm?.MAX_PLAYBACK_RATE);
    return {
      min: Number.isFinite(min) && min > 0 ? min : 0.5,
      max: Number.isFinite(max) && max >= 1 ? max : 3
    };
  };

  const extractEpisodeUrl = doc => {
    const cur = doc?.querySelector?.('.episode-item.selected');
    let next = cur?.nextElementSibling;
    while (next && !next.classList?.contains('episode-item')) next = next.nextElementSibling;
    if (!next) return '';

    const href = next.getAttribute?.('href') || next.querySelector?.('a[href]')?.getAttribute?.('href');
    if (href && /^(\/|https?:\/\/v\.qq\.com\/)/i.test(href)) return href;

    const params = new URLSearchParams(next.getAttribute?.('dt-params') || '');
    let cid = params.get('cid') || '';
    let vid = params.get('vid') || '';
    if (!cid || !vid) {
      const m = String(next.id || '').match(/_([a-z0-9]{8,})_([a-z0-9]{8,})_\d+/i);
      if (m) { cid = cid || m[1]; vid = vid || m[2]; }
    }
    if (/^[a-z0-9_-]+$/i.test(cid) && /^[a-z0-9_-]+$/i.test(vid)) {
      return `/x/cover/${cid}/${vid}.html`;
    }
    return '';
  };

  const getFakeIframeWindow = (video, doc) => {
    try {
      const inner = video?.shadowRoot?.querySelector?.('iframe');
      if (inner?.contentWindow) return inner.contentWindow;
    } catch {}
    try {
      const fallback = doc?.querySelector?.('iframe[src*="fake-video-element-iframe"]');
      if (fallback?.contentWindow) return fallback.contentWindow;
    } catch {}
    return null;
  };

  const findLargestCanvas = doc => {
    let best = null;
    let bestArea = 0;
    const seen = new Set();
    const scan = root => {
      if (!root || seen.has(root)) return;
      seen.add(root);
      for (const el of root.querySelectorAll?.('*') || []) {
        if (el.tagName === 'CANVAS') {
          const w = Number(el.width) || Number(el.clientWidth) || 0;
          const h = Number(el.height) || Number(el.clientHeight) || 0;
          if (w > 1 && h > 1 && w * h > bestArea) {
            best = el;
            bestArea = w * h;
          }
        }
        if (el.shadowRoot) scan(el.shadowRoot);
      }
    };
    scan(doc);
    return best;
  };

  const isCanvasTransparent = (doc, srcCanvas) => {
    try {
      const probe = doc.createElement('canvas');
      probe.width = 16;
      probe.height = 16;
      const pCtx = probe.getContext?.('2d');
      if (!pCtx) return false;
      pCtx.drawImage(srcCanvas, 0, 0, 16, 16);
      const data = pCtx.getImageData?.(0, 0, 16, 16)?.data;
      if (!data) return false;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  const grabCanvasFrame = async (ctx, canvas, angle = 0) => {
    const { doc, win } = ctx;
    const exportSource = async (src, w, h) => {
      const out = drawToCanvas(doc, src, w, h, angle);
      if (isCanvasTransparent(doc, out)) return null;
      const exp = await exportCanvas(out);
      if (exp.dataUrl) return exp.dataUrl;
      if (exp.blob && typeof (win?.FileReader || globalThis.FileReader) === 'function') {
        const FR = win?.FileReader || globalThis.FileReader;
        return await new Promise((resolve, reject) => {
          const fr = new FR();
          fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : null);
          fr.onerror = reject;
          fr.readAsDataURL(exp.blob);
        });
      }
      return exp.readDataUrl?.() || null;
    };

    const direct = await exportSource(canvas, canvas.width, canvas.height).catch(() => null);
    if (direct) return direct;

    // Fallback for WebGL contexts created with preserveDrawingBuffer: false while playing
    if (typeof canvas.captureStream === 'function') {
      const stream = canvas.captureStream(30);
      const track = stream?.getVideoTracks?.()?.[0];
      if (track) {
        try {
          if (typeof win?.ImageCapture === 'function') {
            const ic = new win.ImageCapture(track);
            const bmp = await Promise.race([
              ic.grabFrame(),
              new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 500))
            ]);
            try {
              return await exportSource(bmp, bmp.width || canvas.width, bmp.height || canvas.height);
            } finally {
              bmp?.close?.();
            }
          }
        } catch {}
        const Mstp = win?.MediaStreamTrackProcessor || globalThis.MediaStreamTrackProcessor;
        if (typeof Mstp === 'function') {
          const reader = new Mstp({ track }).readable?.getReader?.();
          if (reader) {
            try {
              const res = await Promise.race([
                reader.read(),
                new Promise(r => setTimeout(() => r({ done: true }), 500))
              ]);
              if (res?.value) {
                const vf = res.value;
                try {
                  return await exportSource(vf, vf.displayWidth || canvas.width, vf.displayHeight || canvas.height);
                } finally {
                  vf.close?.();
                }
              }
            } catch {}
            finally {
              try { reader.cancel?.()?.catch?.(() => {}); } catch {}
            }
          }
        }
        try { track.stop?.(); } catch {}
      }
    }
    return null;
  };

  const installThumbplayerFrameBridge = ctx => {
    const cleanups = [];
    const win = ctx.win;

    // Ensure Tencent WASM WebGL canvas preserves its frame buffer so screenshots and PiP work even when paused.
    try {
      const proto = win?.HTMLCanvasElement?.prototype;
      const desc = proto && Object.getOwnPropertyDescriptor(proto, 'getContext');
      const origGetContext = desc?.value;
      if (typeof origGetContext === 'function' && desc.configurable) {
        const wrappedGetContext = function h5veGetContext(type, attrs, ...rest) {
          if (/^(?:experimental-)?webgl2?$/i.test(String(type || ''))) {
            const nextAttrs = attrs && typeof attrs === 'object' ? { ...attrs, preserveDrawingBuffer: true } : { preserveDrawingBuffer: true };
            return origGetContext.call(this, type, nextAttrs, ...rest);
          }
          return origGetContext.call(this, type, attrs, ...rest);
        };
        Object.defineProperty(proto, 'getContext', { ...desc, value: wrappedGetContext });
        cleanups.push(() => {
          try {
            if (Object.getOwnPropertyDescriptor(proto, 'getContext')?.value === wrappedGetContext) {
              Object.defineProperty(proto, 'getContext', desc);
            }
          } catch {}
        });
      }
    } catch {}

    let pipTimer = 0;
    let pipBusy = false;
    let pipTarget = null;
    let pipOrigin = '*';
    let pipStopStream = null;

    const stopPipFeed = () => {
      if (pipTimer) clearInterval(pipTimer);
      pipTimer = 0;
      pipBusy = false;
      pipTarget = null;
      try { pipStopStream?.(); } catch {}
      pipStopStream = null;
    };

    const sendPipBitmap = bitmap => {
      if (!pipTarget || !bitmap) { bitmap?.close?.(); return false; }
      pipTarget.postMessage({ id: 'h5ve:tencent-pip-frame', bitmap }, pipOrigin, [bitmap]);
      return true;
    };

    const startStreamPipFeed = canvas => {
      if (typeof canvas.captureStream !== 'function') return false;
      const Mstp = win?.MediaStreamTrackProcessor || globalThis.MediaStreamTrackProcessor;
      if (typeof Mstp !== 'function') return false;
      const stream = canvas.captureStream(30);
      const track = stream?.getVideoTracks?.()?.[0];
      if (!track) return false;
      const reader = new Mstp({ track }).readable?.getReader?.();
      if (!reader) { try { track.stop?.(); } catch {} return false; }

      let alive = true;
      pipStopStream = () => {
        alive = false;
        try { reader.cancel?.()?.catch?.(() => {}); } catch {}
        try { track.stop?.(); } catch {}
      };

      (async () => {
        while (alive && pipTarget) {
          const res = await reader.read();
          if (!alive || res.done || !res.value) break;
          const vf = res.value;
          try {
            const bitmap = await win.createImageBitmap(vf);
            sendPipBitmap(bitmap);
          } catch {
            stopPipFeed();
            break;
          } finally {
            try { vf.close?.(); } catch {}
          }
        }
      })().catch(() => { stopPipFeed(); });
      return true;
    };

    const pumpPipFrame = async () => {
      if (!pipTarget || pipBusy || typeof win?.createImageBitmap !== 'function') return;
      const canvas = findLargestCanvas(ctx.doc);
      if (!canvas) return;
      if (isCanvasTransparent(ctx.doc, canvas) && !pipStopStream) {
        if (startStreamPipFeed(canvas)) {
          if (pipTimer) { clearInterval(pipTimer); pipTimer = 0; }
          return;
        }
      }
      pipBusy = true;
      try {
        const bitmap = await win.createImageBitmap(canvas);
        sendPipBitmap(bitmap);
      } catch {
        stopPipFeed();
      } finally {
        pipBusy = false;
      }
    };

    const onMessage = async ev => {
      const id = ev?.data?.id;
      if (typeof id !== 'string' || !id.startsWith('h5ve:tencent-')) return;
      if (ev.source !== win.parent && ev.source !== win.top) return;
      const replyOrigin = ev.origin && ev.origin !== 'null' ? ev.origin : '*';

      if (id === 'h5ve:tencent-capture') {
        const canvas = findLargestCanvas(ctx.doc);
        const dataUrl = canvas ? await grabCanvasFrame(ctx, canvas, Number(ev.data.angle) || 0) : null;
        try {
          ev.source.postMessage({ id: 'h5ve:tencent-capture-result', reqId: ev.data.reqId || '', ok: !!dataUrl, dataUrl }, replyOrigin);
        } catch {}
        return;
      }

      if (id === 'h5ve:tencent-pip-start') {
        stopPipFeed();
        pipTarget = ev.source;
        pipOrigin = replyOrigin;
        pumpPipFrame();
        pipTimer = setInterval(pumpPipFrame, PIP_FRAME_INTERVAL_MS);
        pipTimer?.unref?.();
        return;
      }

      if (id === 'h5ve:tencent-pip-stop') {
        stopPipFeed();
      }
    };

    win.addEventListener('message', onMessage, false);
    cleanups.push(() => {
      stopPipFeed();
      win.removeEventListener('message', onMessage, false);
    });
    return () => { for (const fn of cleanups.splice(0)) { try { fn(); } catch {} } };
  };

   const createTencentAdapter = ctx => {
    const pipState = new WeakMap();
    let activeDocPip = null;

    const closeActiveDocPip = () => {
      if (!activeDocPip) return;
      const cur = activeDocPip;
      activeDocPip = null;
      cur.cleanup();
      try { if (!cur.win?.closed) cur.win?.close?.(); } catch {}
    };

    const syncTencentStorageVolume = (volume, muted) => {
      try {
        const ls = ctx.win?.localStorage;
        if (!ls) return;
        const vol = clamp(Number(volume) || 0, 0, 1);
        ls.setItem('thumbplayer-h5-volume', String(vol));
        ls.setItem('thumbplayer-h5-volume:muted', muted || vol <= 0 ? 'true' : 'false');
      } catch {}
    };

    const syncVolumeUi = (session, { volume, muted, boost, unmute, persist } = {}) => {
      const root = session?.shell || ctx.doc?.querySelector?.('#player-component, #main-player') || ctx.doc;
      const isMuted = unmute && (volume ?? Number(session?.video?.volume ?? 0)) > 0
        ? false
        : (muted ?? !!session?.video?.muted);
      const rawVol = volume ?? Number(session?.video?.volume ?? 0);
      const vol = clamp(Number.isFinite(rawVol) ? rawVol : 0, 0, 1);
      const pct = isMuted ? 0 : Math.round(vol * 100);

      if (persist || unmute) {
        syncTencentStorageVolume(vol, isMuted);
      }

      if (!root?.querySelector) return;
      const btn = root.querySelector('.txp_btn_volume');
      if (btn?.dataset) btn.dataset.status = isMuted || vol <= 0 ? 'mute' : 'normal';
      const text = root.querySelector('.txp_volume_text');
      if (text) text.textContent = String(pct);
      const curBar = root.querySelector('.txp_volume_range_current');
      if (curBar?.style) curBar.style.height = `${pct}%`;

      const gainVal = boost !== undefined
        ? linearToTencentGain(boost)
        : clamp(Number(session?.video?.volumeGain) || 0, 0, 2);
      const gainCur = root.querySelector('.txp_audio_gain_range_cur');
      if (gainCur?.style && Number.isFinite(gainVal)) {
        const gainPct = Math.round(clamp(gainVal / 2, 0, 1) * 100);
        gainCur.style.width = `${gainPct}%`;
      }
    };

    const syncFullscreenClasses = session => {
      const pc = ctx.query('#player-component') || session?.shell;
      const full = !!session?.fullScreen?.isFull?.();
      pc?.classList?.toggle?.('thumbplayer-fullscreen', full);
      const fsBtn = pc?.querySelector?.('.txp_btn_fullscreen');
      if (fsBtn?.dataset) fsBtn.dataset.status = String(full);
    };

    const syncWebFullscreenUi = session => {
      const pc = ctx.query('#player-component') || session?.shell;
      const full = !!session?.fullPage?._isFull;
      const webBtn = pc?.querySelector?.('.txp_btn_fake');
      if (webBtn?.dataset) webBtn.dataset.status = String(full);
    };

    const requestIframeCapture = (video, angle) => new Promise(resolve => {
      const targetWin = getFakeIframeWindow(video, ctx.doc);
      if (!targetWin?.postMessage) return resolve(null);
      const reqId = `txcap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      let settled = false;
      const finish = url => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { ctx.win.removeEventListener('message', onMsg, false); } catch {}
        resolve(url || null);
      };
      const onMsg = ev => {
        if (ev?.data?.id === 'h5ve:tencent-capture-result' && ev.data.reqId === reqId) {
          finish(ev.data.ok ? ev.data.dataUrl : null);
        }
      };
      const timer = setTimeout(() => finish(null), CAPTURE_TIMEOUT_MS);
      timer?.unref?.();
      try {
        ctx.win.addEventListener('message', onMsg, false);
        targetWin.postMessage({ id: 'h5ve:tencent-capture', reqId, angle }, '*');
      } catch {
        finish(null);
      }
    });

    const openFakeDocPip = (session, v) => {
      const reqWin = ctx.win?.documentPictureInPicture?.requestWindow;
      if (typeof reqWin !== 'function') return false;
      if (activeDocPip) {
        closeActiveDocPip();
        return true;
      }

      const r = v.getBoundingClientRect?.();
      const vw = Number(v.videoWidth) || Number(r?.width) || 16;
      const vh = Number(v.videoHeight) || Number(r?.height) || 9;
      const width = 560;
      const height = Math.round(clamp(width * (vh / Math.max(1, vw)), 220, 480));
      const targetWin = getFakeIframeWindow(v, ctx.doc);

      // Call requestWindow synchronously inside keydown/click handler to keep user activation.
      let winPromise;
      try {
        winPromise = reqWin.call(ctx.win.documentPictureInPicture, { width, height });
      } catch {
        return false;
      }

      Promise.resolve(winPromise).then(pipWin => {
        if (!pipWin) return;
        const doc = pipWin.document;
        if (doc.documentElement) doc.documentElement.style.cssText = 'width:100%;height:100%;margin:0;background:#000;overflow:hidden;';
        if (doc.body) doc.body.style.cssText = 'width:100%;height:100%;margin:0;background:#000;overflow:hidden;display:flex;align-items:center;justify-content:center;';
        const canvas = doc.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;display:block;cursor:pointer;';
        canvas.width = vw > 1 ? vw : 640;
        canvas.height = vh > 1 ? vh : 360;
        doc.body?.appendChild(canvas);
        const canvasCtx = canvas.getContext?.('2d');

        const onFrame = ev => {
          if (ev?.data?.id !== 'h5ve:tencent-pip-frame' || !ev.data.bitmap) return;
          const bmp = ev.data.bitmap;
          try {
            if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
              canvas.width = bmp.width;
              canvas.height = bmp.height;
            }
            canvasCtx?.clearRect(0, 0, canvas.width, canvas.height);
            canvasCtx?.drawImage(bmp, 0, 0);
          } finally {
            try { bmp.close?.(); } catch {}
          }
        };

        const onCanvasClick = () => { session?.playPause?.(); };
        const onPipKeyDown = e => {
          if (!session) return;
          const code = e.keyCode;
          if (code === 32) { e.preventDefault(); session.playPause?.(); }
          else if (code === 39) { e.preventDefault(); session.seekForward?.(); }
          else if (code === 37) { e.preventDefault(); session.seek?.(-session.getSeekSeconds?.(false, -1)); }
          else if (code === 38) { e.preventDefault(); session.adjustVolume?.((session.getVolumeStep?.(1) || 5) / 100); }
          else if (code === 40) { e.preventDefault(); session.adjustVolume?.(-(session.getVolumeStep?.(-1) || 5) / 100); }
          else if (code === 77) { e.preventDefault(); session.toggleMute?.(); }
          else if (code === 73 || code === 27) { e.preventDefault(); closeActiveDocPip(); }
        };

        const cleanup = () => {
          ctx.win.removeEventListener('message', onFrame, false);
          try { targetWin?.postMessage({ id: 'h5ve:tencent-pip-stop' }, '*'); } catch {}
          canvas.removeEventListener('click', onCanvasClick);
          pipWin.removeEventListener?.('keydown', onPipKeyDown);
          pipWin.removeEventListener?.('pagehide', onPageHide);
        };
        const onPageHide = () => {
          if (activeDocPip?.win === pipWin) activeDocPip = null;
          cleanup();
        };

        activeDocPip = { win: pipWin, cleanup };
        ctx.win.addEventListener('message', onFrame, false);
        canvas.addEventListener('click', onCanvasClick);
        pipWin.addEventListener?.('keydown', onPipKeyDown);
        pipWin.addEventListener?.('pagehide', onPageHide);
        try { targetWin?.postMessage({ id: 'h5ve:tencent-pip-start' }, '*'); } catch {}
      }).catch(() => {});

      return true;
    };

    return {
      id: 'tencent',
      match: () => ctx.host === 'v.qq.com' || ctx.host.endsWith('.v.qq.com') || isThumbplayerFrame(ctx),
      selectors: {
        media: 'fake-iframe-video, fake-frame-video',
        shell: SHELL_SELS,
        tipHost: TIP_HOST_SELS
      },
      flags: {
        scopedNextControl: true
      },
      getShell: video => video?.closest?.(SHELL_SELS) || ctx.query(SHELL_SELS),
      normalizeRate: (rate, session) => {
        if (!isTencentFakeMedia(session?.video)) return rate;
        const { min, max } = resolveFakeRateBounds(ctx);
        return Math.round(clamp(rate, min, max) * 100) / 100;
      },
      applyVolumeBoost: (session, gain) => {
        const v = session?.video;
        if (!v || !isTencentFakeMedia(v) || !('volumeGain' in v)) return null;
        const tencentGain = linearToTencentGain(gain);
        try {
          v.volumeGain = tencentGain;
          return { boosted: tencentGain > 0.001, nativeGain: true };
        } catch {
          return { boosted: false, refused: 'unsupported' };
        }
      },
      syncVolume: (session, state = {}) => syncVolumeUi(session, state),
      syncMute: (session, muted) => {
        syncTencentStorageVolume(session?.video?.volume ?? 0, !!muted);
        syncVolumeUi(session, { muted });
      },
      shouldUnmuteOnRestore: (_session, rem) => Number(rem) > 0,
      isWebFullscreen: session => !!(
        session?.fullPage?._isFull ||
        ctx.doc.querySelector?.('.txp_btn_fake')?.dataset?.status === 'true' ||
        ctx.doc.querySelector?.('.plugin_ctrl_txp_mode_fullscreen, .tvplayer-fake-fullscreeen')
      ),
      isDrmProtected: session => {
        const v = session?.video;
        if (!v) return false;
        const drmEl = ctx.query('.drm-recording-notice');
        const noticeVisible = !!(drmEl && getStyle(ctx.win, drmEl, 'display') !== 'none');
        return !!(v.mediaKeys || noticeVisible);
      },
      captureScreenshot: async (session, { drawAndExport, deliver }) => {
        const v = session?.video;
        if (!v || !isTencentFakeMedia(v)) return undefined;
        if (session.adapter?.isDrmProtected?.(session)) {
          session.showTip?.(ctx.MSG?.screenshotDrm || ctx.MSG?.screenshotFailed || 'Screenshot failed');
          return false;
        }

        const angle = Number(session.getRotation?.()) || 0;
        let dataUrl = null;

        // 1. Direct fake-iframe-video capture API when explicitly enabled by the page config
        const capType = v.getAttribute?.('capturetype') || v._config?.captureType;
        if (typeof v.captureVideo === 'function' && (capType === 'dataUrl' || capType === 'imageData')) {
          try {
            const captured = await v.captureVideo(0, 0, 0, 0);
            if (typeof captured === 'string' && captured.startsWith('data:image/')) {
              if (!angle) {
                dataUrl = captured;
              } else {
                const img = new (ctx.win.Image || Image)();
                await new Promise((resolve, reject) => {
                  img.onload = resolve;
                  img.onerror = reject;
                  img.src = captured;
                });
                const exported = await drawAndExport(ctx.doc, img, img.naturalWidth || img.width, img.naturalHeight || img.height, angle);
                await deliver(exported);
                session.showTip?.(ctx.MSG?.screenshot);
                return true;
              }
            }
          } catch {}
        }

        // 2. Capture live frame directly from the thumbplayer WASM iframe canvas
        if (!dataUrl) {
          dataUrl = await requestIframeCapture(v, angle);
        }

        if (dataUrl) {
          await deliver({ blob: null, dataUrl, readDataUrl: () => dataUrl });
          session.showTip?.(ctx.MSG?.screenshot);
          return true;
        }

        session.showTip?.(ctx.MSG?.screenshotFailed || 'Screenshot failed');
        return false;
      },
      controls: {
        fullscreen: session => {
          session?.fullScreen?.toggle?.();
          return true;
        },
        webFullscreen: (session, _ctx, opts) => {
          if (!session?.fullPage) return false;
          if (opts?.exit) {
            if (!session.fullPage._isFull) return true;
            session.fullPage.exit();
          } else {
            session.fullPage.toggle();
          }
          syncWebFullscreenUi(session);
          return true;
        },
        pip: session => {
          if (activeDocPip) {
            closeActiveDocPip();
            return true;
          }
          const nativePipWin = ctx.win?.documentPictureInPicture?.window || null;
          if (nativePipWin && !nativePipWin.closed) {
            const exitBtn = nativePipWin.document?.querySelector?.('.txp_btn_pip, [aria-label="画中画"]');
            if (exitBtn && typeof exitBtn.click === 'function') {
              try { exitBtn.click(); return true; } catch {}
            }
            try { nativePipWin.close?.(); return true; } catch {}
          }
          const nativeBtn = ctx.query?.('.txp_btn_pip, [aria-label="画中画"]');
          if (nativeBtn && !nativeBtn.classList?.contains?.('txp_none') &&
              !nativeBtn.classList?.contains?.('txp_disabled') && typeof nativeBtn.click === 'function') {
            try {
              nativeBtn.click();
              return true;
            } catch {}
          }
          const v = session?.video;
          if (!v || !isTencentFakeMedia(v)) return false;
          if (openFakeDocPip(session, v)) return true;
          if (typeof v.requestPictureInPicture !== 'function') return false;
          const active = !!pipState.get(v);
          if (active && typeof v.exitPictureInPicture === 'function') {
            pipState.set(v, false);
            Promise.resolve(v.exitPictureInPicture()).catch(() => {});
          } else {
            pipState.set(v, true);
            Promise.resolve(v.requestPictureInPicture()).catch(() => { pipState.set(v, false); });
          }
          return true;
        },
        next: () => {
          const url = extractEpisodeUrl(ctx.doc);
          if (!url) return false;
          try { ctx.loc?.assign?.(url); } catch { if (ctx.win?.location) ctx.win.location.href = url; }
          return true;
        }
      },
      onVideoChange(session) {
        const syncFs = () => syncFullscreenClasses(session);
        const syncVol = () => syncVolumeUi(session, {});
        if (isTencentFakeMedia(session.video) && !(session.boostedLevel > 1) && Number(session.video?.volumeGain) > 0) {
          try { session.video.volumeGain = 0; } catch {}
        }
        const enforceRememberedVol = () => {
          if (!session.shouldRememberVolume?.()) return;
          const rem = session.getRememberedVolume?.();
          if (rem === null) return;
          syncTencentStorageVolume(Math.min(rem, 1), rem <= 0);
          session.restoreRememberedVolume?.(2500);
        };
        ctx.doc.addEventListener?.('fullscreenchange', syncFs);
        ctx.doc.addEventListener?.('webkitfullscreenchange', syncFs);
        session.video?.addEventListener?.('volumechange', syncVol);
        for (const evt of ['loadedmetadata', 'canplay', 'playing']) {
          session.video?.addEventListener?.(evt, enforceRememberedVol);
        }
        const offWeb = ctx.bus?.on?.('switchWebFullscreen', () => setTimeout(() => syncWebFullscreenUi(session), 0));
        enforceRememberedVol();
        syncVol();
        return () => {
          closeActiveDocPip();
          ctx.doc.removeEventListener?.('fullscreenchange', syncFs);
          ctx.doc.removeEventListener?.('webkitfullscreenchange', syncFs);
          session.video?.removeEventListener?.('volumechange', syncVol);
          for (const evt of ['loadedmetadata', 'canplay', 'playing']) {
            session.video?.removeEventListener?.(evt, enforceRememberedVol);
          }
          offWeb?.();
        };
      },
      setup() {
        if (isThumbplayerFrame(ctx)) {
          return installThumbplayerFrameBridge(ctx);
        }
        if (ctx.GM?.getValue?.('rememberVolume', true) !== false) {
          const key = `volumeLevel:${ctx.domain || ctx.host || 'global'}`;
          const raw = ctx.GM?.getValue?.(key, null);
          const rem = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
          if (Number.isFinite(rem) && rem >= 0) {
            syncTencentStorageVolume(Math.min(rem, 1), rem <= 0);
          }
        }
        const styleNode = ctx.addStyle(TENCENT_CSS);
        const onUrl = () => ctx.bus?.emit?.('resolveVideoSession');
        const offUrl = ctx.bus?.on?.('urlchange', onUrl);
        return () => {
          closeActiveDocPip();
          styleNode?.remove?.();
          offUrl?.();
        };
      }
    };
  };

  return { createTencentAdapter };
})();

// === core/keys.js ===
const mod_core_keys = (() => {
  const SHIFT_MASK = 1024;
   const CTRL_MASK = 2048;
   const ALT_MASK = 4096;
   const META_MASK = 8192;
   const HOLD_DELAY = 250;
   const MOUSE_OFFSET = 65536;
   const MOUSE_BUTTON_MAX = 4;
   const MOUSE_DBL_OFFSET = 65568;
   const MOUSE_DBL_BUTTON_MAX = 0;
   const MAX_KEY_ID = MOUSE_DBL_OFFSET + MOUSE_DBL_BUTTON_MAX + 1;
   const MAX_KB_KEY_ID = SHIFT_MASK + CTRL_MASK + ALT_MASK + META_MASK + SHIFT_MASK;
   const MODIFIER_CODES = new Set([16, 17, 18, 91, 92, 224]);

  // [keyCode, label, event.key aliases, event.code aliases]
  const KEY_SPECS = [
    [6, 'Help', ['Help'], ['Help']],
    [8, 'Backspace', ['Backspace'], ['Backspace']],
    [9, 'Tab', ['Tab'], ['Tab']],
    [12, 'Clear', ['Clear'], ['Clear']],
    [13, 'Enter', ['Enter'], ['Enter', 'NumpadEnter']],
    [16, '', ['Shift'], ['ShiftLeft', 'ShiftRight']],
    [17, '', ['Control', 'Ctrl'], ['ControlLeft', 'ControlRight']],
    [18, '', ['Alt'], ['AltLeft', 'AltRight']],
    [19, 'Pause', ['Pause'], ['Pause']],
    [20, 'CapsLock', ['CapsLock'], ['CapsLock']],
    [27, 'Esc', ['Escape', 'Esc'], ['Escape']],
    [32, 'Space', ['Space', ' ', 'Spacebar'], ['Space']],
    [33, 'PageUp', ['PageUp'], ['PageUp']],
    [34, 'PageDown', ['PageDown'], ['PageDown']],
    [35, 'End', ['End'], ['End']],
    [36, 'Home', ['Home'], ['Home']],
    [37, '←', ['ArrowLeft', 'Left'], ['ArrowLeft']],
    [38, '↑', ['ArrowUp', 'Up'], ['ArrowUp']],
    [39, '→', ['ArrowRight', 'Right'], ['ArrowRight']],
    [40, '↓', ['ArrowDown', 'Down'], ['ArrowDown']],
    [44, 'PrintScreen', ['PrintScreen'], ['PrintScreen']],
    [45, 'Insert', ['Insert'], ['Insert']],
    [46, 'Delete', ['Delete'], ['Delete']],
    [91, '', ['Meta'], ['MetaLeft', 'OSLeft']],
    [92, '', [], ['MetaRight', 'OSRight']],
    [93, 'ContextMenu', ['ContextMenu'], ['ContextMenu', 'Menu']],
    [106, '*', ['*'], ['NumpadMultiply']],
    [107, '+', [], ['NumpadAdd']],
    [109, '-', [], ['NumpadSubtract']],
    [110, '.', [], ['NumpadDecimal']],
    [111, '/', [], ['NumpadDivide']],
    [144, 'NumLock', ['NumLock'], ['NumLock']],
    [145, 'ScrollLock', ['ScrollLock'], ['ScrollLock']],
    [186, ';', [';', ':'], ['Semicolon']],
    [187, '=', ['=', '+'], ['Equal', 'NumpadEqual']],
    [188, ',', [',', '<'], ['Comma']],
    [189, '-', ['-', '_'], ['Minus']],
    [190, '.', ['.', '>'], ['Period']],
    [191, '/', ['/', '?'], ['Slash']],
    [192, '`', ['`', '~'], ['Backquote']],
    [219, '[', ['[', '{'], ['BracketLeft']],
    [220, '\\', ['\\', '|'], ['Backslash']],
    [221, ']', [']', '}'], ['BracketRight']],
    [222, "'", ["'", '"'], ['Quote']]
  ];

  const keyCodeMap = Object.create(null);
  const codeKeyMap = Object.create(null);
  const keyLabelMap = Object.create(null);

  for (const [code, label, keys, codes] of KEY_SPECS) {
    if (label) keyLabelMap[code] = label;
    for (const k of keys) keyCodeMap[k] = code;
    for (const c of codes) codeKeyMap[c] = code;
  }
  for (let i = 1; i <= 24; i++) {
    const f = `F${i}`;
    keyCodeMap[f] = codeKeyMap[f] = 111 + i;
    keyLabelMap[111 + i] = f;
  }
  for (let i = 0; i <= 9; i++) {
    codeKeyMap[`Digit${i}`] = 48 + i;
    codeKeyMap[`Numpad${i}`] = 96 + i;
  }
  for (let i = 0; i < 26; i++) {
    codeKeyMap[`Key${String.fromCharCode(65 + i)}`] = 65 + i;
  }

  const MOUSE_LABELS = {
    zh: ['鼠标左键', '鼠标中键', '鼠标右键', '鼠标侧键 1', '鼠标侧键 2'],
    en: ['Mouse Left', 'Mouse Middle', 'Mouse Right', 'Mouse Side 1', 'Mouse Side 2']
  };
  const MOUSE_DBL_LABELS = {
    zh: ['双击鼠标左键'],
    en: ['Double-Click Left']
  };

   const normalizeMouseButton = value => {
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 && n <= MOUSE_BUTTON_MAX ? n : null;
  };

   const mouseKeyId = button => {
    const n = normalizeMouseButton(button);
    return n === null ? null : MOUSE_OFFSET + n;
  };

   const mouseDblKeyId = (button = 0) => {
    const n = Number(button);
    return Number.isInteger(n) && n >= 0 && n <= MOUSE_DBL_BUTTON_MAX ? MOUSE_DBL_OFFSET + n : null;
  };

   const isMouseKey = key => {
    const n = Number(key);
    return Number.isInteger(n) && n >= MOUSE_OFFSET && n <= MOUSE_OFFSET + MOUSE_BUTTON_MAX;
  };

   const isMouseDblKey = key => {
    const n = Number(key);
    return Number.isInteger(n) && n >= MOUSE_DBL_OFFSET && n <= MOUSE_DBL_OFFSET + MOUSE_DBL_BUTTON_MAX;
  };

   const getMouseButton = key => (isMouseKey(key) ? Number(key) - MOUSE_OFFSET : null);

   const normalizeKey = key => {
    if (typeof key !== 'number' && typeof key !== 'string') return null;
    const n = Number(key);
    if (!Number.isInteger(n) || n <= 0 || n >= MAX_KEY_ID) return null;
    if (isMouseKey(n) || isMouseDblKey(n)) return n;
    if (n >= MAX_KB_KEY_ID) return null;
    const base = n % SHIFT_MASK;
    if (base <= 0 || base === 229 || MODIFIER_CODES.has(base)) return null;
    return n;
  };

  const posNum = v => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

   const getKeyCode = event => {
    if (!event) return 0;
    const legacy = posNum(event.keyCode) || posNum(event.which) || posNum(event.charCode);
    if (legacy) return legacy;
    if (event.code && (codeKeyMap[event.code] || keyCodeMap[event.code])) {
      return codeKeyMap[event.code] || keyCodeMap[event.code];
    }
    if (event.key && keyCodeMap[event.key]) return keyCodeMap[event.key];
    if (event.key && event.key.length === 1) return event.key.toUpperCase().charCodeAt(0);
    return 0;
  };

   const keyId = event => {
    if (!event) return 0;
    if (event.h5veMouse === true) return mouseKeyId(event.button) || 0;
    if (Number.isInteger(event.h5veKeyId)) return normalizeKey(event.h5veKeyId) || 0;
    const code = getKeyCode(event);
    if (!code) return 0;
    return code +
      (event.shiftKey ? SHIFT_MASK : 0) +
      (event.ctrlKey ? CTRL_MASK : 0) +
      (event.altKey ? ALT_MASK : 0) +
      (event.metaKey ? META_MASK : 0);
  };

   const getKeyLabel = (code, lang = 'zh') => {
    const n = Number(code);
    if (!Number.isInteger(n) || n <= 0) return '';
    if (isMouseDblKey(n)) {
      const btn = n - MOUSE_DBL_OFFSET;
      const table = MOUSE_DBL_LABELS[lang] || MOUSE_DBL_LABELS.zh;
      return table[btn] || (lang === 'en' ? `Double-Click Mouse ${btn}` : `双击鼠标按键 ${btn}`);
    }
    if (isMouseKey(n)) {
      const btn = n - MOUSE_OFFSET;
      const table = MOUSE_LABELS[lang] || MOUSE_LABELS.zh;
      return table[btn] || (lang === 'en' ? `Mouse ${btn}` : `鼠标按键 ${btn}`);
    }
    if (keyLabelMap[n]) return keyLabelMap[n];
    if ((n >= 65 && n <= 90) || (n >= 48 && n <= 57)) return String.fromCharCode(n);
    if (n >= 96 && n <= 105) return `Num${n - 96}`;
    return `Key ${n}`;
  };

   const formatKey = (key, lang = 'zh') => {
    const n = normalizeKey(key);
    if (n === null) return '';
    if (isMouseKey(n) || isMouseDblKey(n)) return getKeyLabel(n, lang);
    const mods = [];
    if (n & CTRL_MASK) mods.push('Ctrl');
    if (n & ALT_MASK) mods.push('Alt');
    if (n & SHIFT_MASK) mods.push('Shift');
    if (n & META_MASK) mods.push('Meta');
    const label = getKeyLabel(n % SHIFT_MASK, lang);
    return mods.length ? `${mods.join(' + ')} + ${label}` : label;
  };

   const getDigitKeyIndex = event => {
    const code = getKeyCode(event);
    if (code >= 48 && code <= 57) return code - 48;
    if (code >= 96 && code <= 105) return code - 96;
    return null;
  };

   const isModifierOnly = (event, code = getKeyCode(event)) =>
    MODIFIER_CODES.has(code) || /^(Shift|Control|Alt|Meta)$/i.test(String(event?.key || ''));

  return { SHIFT_MASK, CTRL_MASK, ALT_MASK, META_MASK, HOLD_DELAY, mouseKeyId, mouseDblKeyId, isMouseDblKey, normalizeKey, getKeyCode, keyId, formatKey, getDigitKeyIndex, isModifierOnly };
})();

// === adapters/tiktok.js ===
const mod_adapters_tiktok = (() => {
  const { climbUp, closest, containsDeep, doClick, eventPath, isVisibleEnough } = mod_core_dom;
  const { getKeyCode } = mod_core_keys;
  const { FullPage } = mod_player_fullscreen;

  const BROWSE_VIDEO_SEL = '[data-e2e="browse-video"]';
  const HERO_PREVIEW_SEL = '[data-e2e="explore-hero-preview"]';
  const EXPLORE_CARD_SEL = `${HERO_PREVIEW_SEL}, [data-hero-cover], [data-e2e="explore-item"], [data-e2e^="explore-hero-card"], [id="explore-hero-section"]`;
  const FEED_COL_SEL = '[data-e2e="anchoring-player-column"]';
  const FEED_SCROLL_LIST_SEL = '#column-list-container';
  const BROWSE_DIALOG_SEL = '[role="dialog"], [class*="DivBrowserModeContainer"]';
  const SIZED_WRAPPER_SEL = `${BROWSE_VIDEO_SEL}, [class*="DivBasicPlayerWrapper"], ${HERO_PREVIEW_SEL}, [data-e2e="feed-video"], [data-cinema-mode-player-root], [data-cinema-mode-overlay-root], .tiktok-web-player`;
  const CARD_SEL = `[data-e2e="feed-video"], ${BROWSE_VIDEO_SEL}, [id^="media-card-"], [data-scroll-index], ${HERO_PREVIEW_SEL}, [data-e2e^="explore-hero-card"], [data-cinema-mode-open="true"], [data-cinema-mode-player-root], [data-cinema-mode-overlay-root]`;
  const PLAYER_SEL = `${SIZED_WRAPPER_SEL}, [data-cinema-mode-player-interaction-layer], [data-cinema-mode-player-scroller], [data-cinema-mode-slot-stage], .xgplayer-container`;
  const ITEM_SEL = '[data-scroll-index], [id^="media-card-"], [data-cinema-mode-open="true"], [data-e2e="browse-video"]';
  const CINEMA_STATE_SEL = '[data-cinema-mode-open="true"], [data-cinema-mode="true"], [data-cinema-open="true"]';
  const CINEMA_ENTRY_SEL = '[data-e2e="cinema-mode-entry"]';
  const PLAY_SEL = '[data-e2e="anchoring-playback-control-play"], .xgplayer-start, .xgplayer-play, .xgplayer-icon-play, .xgplayer-icon-pause, [data-e2e="video-play"], [data-e2e="cinema-playback-control-play"], [data-cinema-playback-control="play"]';
  const FS_SEL = '.xgplayer-fullscreen, .xgplayer-fullscreen-btn, .xgplayer-icon-fullscreen, .xgplayer-fullscreen-enter, .xgplayer-fullscreen-exit, [data-e2e="fullscreen-button"], [data-e2e="full-screen"], [data-e2e="video-fullscreen"], [data-e2e="video-fullscreen-icon"], [data-cinema-playback-control="fullscreen"]';
  const NEXT_SEL = '[data-e2e="feed-navigation-next"], [data-e2e="arrow-right"]';
  const PREV_SEL = '[data-e2e="feed-navigation-prev"], [data-e2e="arrow-left"]';
  const SPEED_CTRL_SEL = '[data-e2e="cinema-playback-control-speed"]';
  const VOL_CTRL_SEL = '[data-e2e="cinema-playback-control-volume"]';
  const BROWSE_SOUND_SEL = '[data-e2e="browse-sound"]';
  const BTN_ARIA_SEL = 'button[aria-label], [role="button"][aria-label]';

  const EXIT_ARIA_RE = /exit|close|退出|关闭/i;
  const NEXT_ARIA_RE = /^(?:next video|下一个视频|观看下一个视频|下一个)$/i;
  const FS_ARIA_RE = /^(?!.*全屏观看).*(?:full\s*screen|全屏)/i;
  const PLAY_ARIA_RE = /^(?:play|pause|播放|暂停)$/i;

  const queryRoot = (root, sel) => {
    if (!root || !sel) return null;
    try { return root.matches?.(sel) ? root : (root.querySelector?.(sel) || null); } catch { return null; }
  };

  const queryAllRoot = (root, sel) => {
    const out = [];
    if (!root || !sel) return out;
    try {
      if (root.matches?.(sel)) out.push(root);
      if (root.querySelectorAll) out.push(...root.querySelectorAll(sel));
    } catch {}
    return out;
  };

  const findCinemaRoot = node => {
    let slot = null;
    for (let cur = node; cur; cur = climbUp(cur)) {
      try {
        if (cur.matches?.('[data-cinema-mode-open="true"]')) return cur;
        if (!slot && cur.matches?.('[data-cinema-mode-open-path-shell]')) slot = cur;
      } catch {}
    }
    return slot;
  };

  const isCardWatchTrigger = el => {
    if (!el) return false;
    const aria = String(el.getAttribute?.('aria-label') || '').trim();
    if (aria === '全屏观看' && !el.closest?.('[data-cinema-playback-control]')) return true;
    try {
      if (el.matches?.('[data-e2e="feed-video"], [data-hero-cover]')) return true;
      if (el.querySelector?.('a[href*="/video/"]')) return true;
    } catch {}
    return false;
  };

  const isCinemaControl = el =>
    !!el && (
      el.getAttribute?.('data-e2e') === 'cinema-mode-entry' ||
      el.dataset?.e2e === 'cinema-mode-entry' ||
      !!closest(el, CINEMA_ENTRY_SEL) ||
      (!!closest(el, '[data-cinema-mode-top-chrome]') && EXIT_ARIA_RE.test(el.getAttribute?.('aria-label') || ''))
    );

  const isCollapsedNode = el => {
    if (!el) return false;
    try {
      const r = el.getBoundingClientRect?.();
      return !!(r && r.width >= 20 && r.height < 20);
    } catch {
      return false;
    }
  };

  const closestSized = (node, sel) => {
    for (let cur = node; cur; cur = climbUp(cur)) {
      try {
        if (cur.matches?.(sel) && !isCollapsedNode(cur)) return cur;
      } catch {}
    }
    return null;
  };

   const createTiktokAdapter = ctx => {
    const cinemaState = new WeakMap();
    const markerSeen = new WeakSet();

    const findCard = v =>
      findCinemaRoot(v) || closest(v, CARD_SEL) || closest(v, 'section[aria-label="全屏观看"], section[aria-label="Watch in full screen"]') ||
      closest(v, '[data-scroll-index]') || closest(v, '[role="button"][tabindex="0"]');

    const findShell = v => {
      const browse = closestSized(v, `${BROWSE_VIDEO_SEL}, ${HERO_PREVIEW_SEL}`);
      if (browse) return browse;
      const sized = closestSized(v, SIZED_WRAPPER_SEL);
      if (sized) return sized;
      const p = closestSized(v, PLAYER_SEL) || closest(v, PLAYER_SEL);
      if (p && !isCollapsedNode(p)) return p;
      const card = findCard(v);
      return queryRoot(card, SIZED_WRAPPER_SEL) || queryRoot(card, PLAYER_SEL) || card || FullPage.getPlayerContainer(ctx, v);
    };

    const markerMatchesCard = (marker, card) =>
      !!(marker && card && (marker === card || containsDeep(card, marker) || containsDeep(marker, card)));

    const getRoots = session => {
      const roots = [];
      const add = r => { if (r && !roots.includes(r)) roots.push(r); };
      const v = session?.video;
      add(findShell(v));
      add(findCard(v));
      add(session?.shell);
      add(v?.parentNode);
      const browseDlg = closest(v, BROWSE_DIALOG_SEL);
      if (browseDlg) add(browseDlg);
      const feedCol = closest(v, FEED_COL_SEL);
      if (feedCol) {
        for (const r of queryAllRoot(feedCol, '[data-e2e="anchoring-chrome-host"], [data-e2e="anchoring-scroll-controls"]')) add(r);
        add(feedCol);
      }
      const cinema = findCinemaRoot(v) || closest(v, '[data-cinema-mode-player-root], [data-cinema-mode-overlay-root]');
      if (cinema) {
        add(cinema);
        for (const r of ctx.queryAll('[data-cinema-mode-overlay-root], [data-cinema-mode-top-chrome]')) add(r);
      }
      for (let anc = findCard(v), d = 0; anc && d < 5; anc = climbUp(anc), d++) add(anc);
      return roots;
    };

    const isUsable = el => {
      if (!el || el.isConnected === false || el.hidden || el.disabled) return false;
      if (el.getAttribute?.('aria-hidden') === 'true' || el.getAttribute?.('aria-disabled') === 'true') return false;
      try {
        const st = ctx.win?.getComputedStyle?.(el);
        if (st?.display === 'none' || st?.visibility === 'hidden') return false;
      } catch {}
      return true;
    };

    const matchInRoot = (root, spec) => {
      const found = [];
      if (spec.sel) found.push(...queryAllRoot(root, spec.sel));
      if (spec.ariaRe) {
        const scopes = spec.ariaScope ? queryAllRoot(root, spec.ariaScope) : [root];
        for (const sc of scopes) {
          for (const el of queryAllRoot(sc, BTN_ARIA_SEL)) {
            if (spec.ariaRe.test(el.getAttribute?.('aria-label') || '') && !found.includes(el)) found.push(el);
          }
        }
      }
      return found;
    };

    const findControl = (session, spec, { excludeCinema = false, allowSingleGlobal = false, skipCardTriggers = false } = {}) => {
      const v = session?.video;
      const card = findCard(v);
      const activeItem = closest(v, ITEM_SEL) || card;
      const usable = el => {
        if (!isUsable(el)) return false;
        if (skipCardTriggers && isCardWatchTrigger(el)) return false;
        if (activeItem) {
          const item = closest(el, ITEM_SEL);
          if (item && item !== activeItem) return false;
        }
        return !excludeCinema || !isCinemaControl(el);
      };

      for (const root of getRoots(session)) {
        const hit = matchInRoot(root, spec).find(usable);
        if (hit) return hit;
      }

      const globals = matchInRoot(ctx.doc, spec);
      const usableGlobals = globals.filter(usable);
      for (const g of usableGlobals) {
        if (!card || containsDeep(card, g)) return g;
      }
      if (allowSingleGlobal && globals.length === 1 && usableGlobals.length === 1) {
        const cand = usableGlobals[0];
        const candCard = findCard(cand);
        if (!candCard || !card || candCard === card || markerMatchesCard(candCard, card)) return cand;
      }
      return null;
    };

    const clickControl = (session, spec, opts) => {
      const EventCtor = ctx.win?.MouseEvent || (typeof MouseEvent !== 'undefined' ? MouseEvent : null);
      if (EventCtor) {
        for (const r of getRoots(session)) {
          for (const t of ['mouseenter', 'mousemove']) {
            try { r.dispatchEvent(new EventCtor(t, { bubbles: true, cancelable: true, view: ctx.win })); } catch {}
          }
        }
      }
      const ctrl = findControl(session, spec, opts);
      if (!ctrl) return false;
      try {
        if (typeof ctrl.click === 'function') ctrl.click();
        else doClick(ctx.doc, ctrl);
        return true;
      } catch { return false; }
    };

    const getMarkers = () => ctx.queryAll(CINEMA_STATE_SEL);

    const isCinemaOpen = session => {
      if (!session || (typeof session !== 'object' && typeof session !== 'function')) return false;
      const card = findCard(session.video);
      if (card?.getAttribute?.('data-cinema-mode-open') === 'true' || queryRoot(card, CINEMA_STATE_SEL)) {
        cinemaState.set(session, true);
        markerSeen.add(session);
        return true;
      }
      if (['data-cinema-mode-open', 'data-cinema-mode', 'data-cinema-open'].some(a => /^(?:false|0)$/i.test(String(card?.getAttribute?.(a) || '')))) {
        cinemaState.delete(session);
        markerSeen.delete(session);
        return false;
      }
      const markers = getMarkers();
      if (markers.length) {
        for (const m of markers) {
          const mc = findCard(m);
          if (!card || !mc || mc === card || markerMatchesCard(m, card)) {
            cinemaState.set(session, true);
            markerSeen.add(session);
            return true;
          }
        }
        cinemaState.delete(session);
        markerSeen.delete(session);
        return false;
      }
      if (markerSeen.has(session)) {
        cinemaState.delete(session);
        markerSeen.delete(session);
        return false;
      }
      return cinemaState.get(session) === true;
    };

    const toPageNode = el => {
      if (!el) return null;
      try {
        const pageEls = ctx.win?.document?.querySelectorAll?.(el.tagName || '*') || [];
        for (const cand of pageEls) {
          if (cand === el || cand.isSameNode?.(el)) return cand.wrappedJSObject || cand;
        }
      } catch {}
      return el.wrappedJSObject || el;
    };

    const walkFiber = (startEl, visitor, { maxDepth = 18, maxFiberLv = 22 } = {}) => {
      const seen = new Set();
      for (let el = toPageNode(startEl), depth = 0; el && depth < maxDepth; depth++, el = climbUp(el)) {
        const node = el.wrappedJSObject || el;
        let key = null;
        try { key = Object.keys(node).find(k => k.startsWith('__reactFiber$')); } catch {}
        for (let fiber = key ? node[key] : null, lv = 0; fiber && lv < maxFiberLv; lv++, fiber = fiber.return) {
          if (seen.has(fiber)) break;
          seen.add(fiber);
          const res = visitor(fiber, depth, lv);
          if (res !== undefined) return res;
        }
      }
      return null;
    };

    const invokeReactOnClick = el => {
      const node = toPageNode(el);
      if (!node) return false;
      let key = null;
      try { key = Object.keys(node).find(k => k.startsWith('__reactProps$')); } catch {}
      const onClick = key ? node[key]?.onClick : null;
      if (typeof onClick !== 'function') return false;
      try {
        onClick({ stopPropagation() {}, preventDefault() {}, currentTarget: node, target: node });
        return true;
      } catch {
        return false;
      }
    };

    const findVolumeController = (video, session) => {
      const dlg = closest(video, BROWSE_DIALOG_SEL);
      const col = closest(video, FEED_COL_SEL);
      const anchors = [
        video,
        ...(dlg ? [queryRoot(dlg, '[aria-label="volume-progress"]'), queryRoot(dlg, '[aria-label="volume-control"]'), queryRoot(dlg, BROWSE_SOUND_SEL)] : []),
        ...(col ? [queryRoot(col, VOL_CTRL_SEL)] : []),
        ...(session ? getRoots(session).map(r => queryRoot(r, '[aria-label="volume-progress"]')) : [])
      ].filter(Boolean);

      const seen = new Set();
      for (const anchor of anchors) {
        if (seen.has(anchor)) continue;
        seen.add(anchor);
        const res = walkFiber(anchor, fiber => {
          let api = null;
          let sliderDispatch = null;
          for (let hook = fiber.memoizedState, idx = 0; hook && idx < 96; idx++, hook = hook.next) {
            const st = hook.memoizedState;
            const cand = Array.isArray(st) ? st[0] : st;
            if (!api && typeof cand?.setVolume === 'function' && typeof cand?.setMute === 'function' &&
                typeof cand?.getStaticBasicPlayerState === 'function') {
              api = cand;
            }
            if (!sliderDispatch && typeof st === 'number' && st >= 0 && st <= 1 && typeof hook.queue?.dispatch === 'function') {
              sliderDispatch = hook.queue.dispatch;
            }
          }
          if (api) return { api, sliderDispatch };
        }, { maxDepth: 18, maxFiberLv: 22 });
        if (res) return res;
      }
      return null;
    };

    const findVolumeApi = (video, session) => findVolumeController(video, session)?.api || null;

    const findChromeProps = session => {
      const v = session?.video;
      const anchors = [
        ...getRoots(session).map(r => queryRoot(r, SPEED_CTRL_SEL)).filter(Boolean),
        ...getRoots(session).map(r => queryRoot(r, VOL_CTRL_SEL)).filter(Boolean),
        v
      ].filter(Boolean);
      for (const el of anchors) {
        const hit = walkFiber(el, fiber => {
          const p = fiber.memoizedProps;
          if (p && typeof p.onPlaybackRateChange === 'function' &&
              (typeof p.onVolumeChange === 'function' || typeof p.onToggleMute === 'function')) {
            return p;
          }
        }, { maxDepth: 6, maxFiberLv: 16 });
        if (hit) return hit;
      }
      return null;
    };

    const findBrowseApi = session => {
      const bv = closest(session?.video, BROWSE_VIDEO_SEL) || queryRoot(findShell(session?.video), BROWSE_VIDEO_SEL);
      if (!bv) return null;
      const props = walkFiber(bv, fiber => {
        const p = fiber.memoizedProps;
        if (p && (typeof p.handleNext === 'function' || typeof p.setPause === 'function')) return p;
      }, { maxDepth: 4, maxFiberLv: 18 });
      const hookApi = walkFiber(bv, fiber => {
        for (let hook = fiber.memoizedState, idx = 0; hook && idx < 80; idx++, hook = hook.next) {
          const st = hook.memoizedState;
          const cand = Array.isArray(st) ? st[0] : st;
          if (cand && (typeof cand.handleNextVideo === 'function' || typeof cand.handlePrevVideo === 'function')) return cand;
        }
      }, { maxDepth: 4, maxFiberLv: 18 });
      return (props || hookApi) ? { props, hookApi } : null;
    };

    const findScrollNavProps = (btn, session) => walkFiber(btn || closest(session?.video, FEED_COL_SEL), fiber => {
      const p = fiber.memoizedProps;
      if (p && (typeof p.onNavigate === 'function' || typeof p.onNextClick === 'function')) return p;
    }, { maxDepth: 5, maxFiberLv: 16 });

    const advanceFeedFallback = (session, clicked = false) => {
      const v = session?.video;
      const item = closest(v, '[data-scroll-index]') || closest(v, 'article');
      const col = closest(v, FEED_SCROLL_LIST_SEL) || ctx.query(FEED_SCROLL_LIST_SEL);
      const prevTop = col?.scrollTop ?? 0;
      const nextItem = item?.nextElementSibling;
      const navBtn = findControl(session, SPECS.next, { allowSingleGlobal: true });
      const navProps = findScrollNavProps(navBtn, session);

      const run = () => {
        if (clicked && col && Math.abs((col.scrollTop || 0) - prevTop) > 20) return false;
        if (navBtn && invokeReactOnClick(navBtn)) return true;
        if (typeof navProps?.onNextClick === 'function') {
          try { navProps.onNextClick(); return true; } catch {}
        }
        if (typeof navProps?.onNavigate === 'function') {
          const curIdx = Number(item?.getAttribute?.('data-scroll-index'));
          if (Number.isFinite(curIdx)) {
            try { navProps.onNavigate(curIdx + 1); return true; } catch {}
          }
        }
        if (!nextItem) return false;
        try {
          if (typeof nextItem.scrollIntoView === 'function') {
            nextItem.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else if (col && Number.isFinite(col.scrollTop)) {
            col.scrollTop += col.clientHeight || 600;
          }
          return true;
        } catch {
          return false;
        }
      };

      if (clicked) {
        const t = setTimeout(run, 60);
        t?.unref?.();
        return false;
      }
      return run();
    };

    const isExploreGridPreview = v =>
      !!v &&
      !closest(v, `${BROWSE_VIDEO_SEL}, [data-e2e="feed-video"], [data-cinema-mode-open="true"], [data-cinema-mode-player-root]`) &&
      !!closest(v, EXPLORE_CARD_SEL);

    const SPECS = {
      play: { sel: PLAY_SEL, ariaRe: PLAY_ARIA_RE },
      next: { sel: NEXT_SEL, ariaScope: '[data-cinema-mode-fixed-scroll-buttons], [data-e2e="anchoring-scroll-controls"], [role="dialog"]', ariaRe: NEXT_ARIA_RE },
      prev: { sel: PREV_SEL },
      fs: { sel: FS_SEL, ariaRe: FS_ARIA_RE },
      cinemaEntry: { sel: CINEMA_ENTRY_SEL },
      cinemaExit: { ariaScope: '[data-cinema-mode-top-chrome]', ariaRe: EXIT_ARIA_RE }
    };

    return {
      id: 'tiktok',
      match: () => {
        const h = String(ctx.host || '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
        return h === 'tiktok.com' || h.endsWith('.tiktok.com') || h === 'tiktok' || (!h && String(ctx.domain || '').toLowerCase() === 'tiktok');
      },
      selectors: {
        shell: `${CARD_SEL}, ${PLAYER_SEL}`,
        play: PLAY_SEL,
        next: NEXT_SEL,
        webFullscreen: CINEMA_ENTRY_SEL,
        fullscreen: FS_SEL,
        tipHost: `${BROWSE_VIDEO_SEL}, [class*="DivBasicPlayerWrapper"], ${HERO_PREVIEW_SEL}, [data-e2e="feed-video"], [data-cinema-mode-player-root], [data-cinema-mode-overlay-root]`
      },
      flags: { middleClickVideoOverridesLink: true, scopedNextControl: true, preserveTipHostPosition: true },
      getShell: findShell,
      isFixedShell: shell => !!closest(shell, BROWSE_DIALOG_SEL),
      isWebFullscreen: isCinemaOpen,

      shouldTakeOverLeftClick(ev, session) {
        const v = session?.video || eventPath(ev).find(n => String(n?.tagName || '').toUpperCase() === 'VIDEO');
        if (isExploreGridPreview(v)) return false;
        return true;
      },

      isEventInPlayer(ev, session) {
        const shell = session?.shell || findShell(session?.video);
        if (!shell) return false;
        return eventPath(ev).some(n => n === shell || (n?.nodeType === 1 && containsDeep(shell, n)));
      },

      syncRate(session, rate) {
        const v = session?.video;
        const next = Number(rate);
        if (!v || v.isConnected === false || !Number.isFinite(next) || next <= 0) return false;
        const cp = findChromeProps(session);
        if (cp?.onPlaybackRateChange) {
          if (!Number.isFinite(cp.playbackRate) || Math.abs(cp.playbackRate - next) > 1e-4) {
            try { cp.onPlaybackRateChange(next); } catch {}
          }
          return true;
        }
        const browse = findBrowseApi(session);
        if (browse?.props && typeof browse.props.onPlaybackRateChange === 'function') {
          try { browse.props.onPlaybackRateChange(next); return true; } catch {}
        }
        for (const btn of ctx.queryAll('[data-e2e="more-menu-popover"] button')) {
          const val = Number(String(btn.textContent || '').trim().replace(/x$/i, ''));
          if (Number.isFinite(val) && Math.abs(val - next) < 1e-4) {
            if (invokeReactOnClick(btn)) return true;
          }
        }
        return false;
      },

      isMuted(session) {
        const v = session?.video;
        if (v && typeof v.muted === 'boolean') return v.muted;
        const st = v ? findVolumeApi(v, session)?.getStaticBasicPlayerState?.() : null;
        return typeof st?.mute === 'boolean' ? st.mute : false;
      },

      syncVolume(session, state = {}) {
        const v = session?.video;
        if (!v || v.isConnected === false || !Number.isFinite(v.volume)) return false;
        const desiredVol = Number.isFinite(state.volume) ? state.volume : v.volume;
        const desiredMute = typeof state.muted === 'boolean' ? state.muted : !!v.muted;
        let synced = false;

        const vc = findVolumeController(v, session);
        const api = vc?.api;
        const st = api?.getStaticBasicPlayerState?.();
        if (st && Number.isFinite(st.volume) && typeof st.mute === 'boolean') {
          if (Math.abs(st.volume - desiredVol) > 1e-6) api.setVolume(desiredVol);
          try { vc.sliderDispatch?.(desiredVol); } catch {}
          if (api.getStaticBasicPlayerState()?.mute !== desiredMute) {
            const dlg = closest(v, BROWSE_DIALOG_SEL);
            const sndBtn = dlg ? queryRoot(dlg, BROWSE_SOUND_SEL) : null;
            if (sndBtn) invokeReactOnClick(sndBtn);
            if (api.getStaticBasicPlayerState()?.mute !== desiredMute) api.setMute(desiredMute);
          }
          synced = true;
        }

        const cp = findChromeProps(session);
        if (cp) {
          if (typeof cp.onVolumeChange === 'function' && (!Number.isFinite(cp.volume) || Math.abs(cp.volume - desiredVol) > 1e-6)) {
            try { cp.onVolumeChange(desiredVol); } catch {}
          }
          if (typeof cp.onToggleMute === 'function' && typeof cp.isMuted === 'boolean' && cp.isMuted !== desiredMute) {
            try { cp.onToggleMute(); } catch {}
          }
          synced = true;
        }
        return synced;
      },

      syncMute(session, muted) {
        const v = session?.video;
        if (!v || v.isConnected === false) return false;
        const desiredMute = typeof muted === 'boolean' ? muted : !!v.muted;
        let synced = false;
        const vc = findVolumeController(v, session);
        const api = vc?.api;
        const cp = findChromeProps(session);
        const dlg = closest(v, BROWSE_DIALOG_SEL);
        const sndBtn = dlg ? queryRoot(dlg, BROWSE_SOUND_SEL) : null;

        if (api) {
          if (api.getStaticBasicPlayerState()?.mute !== desiredMute) {
            if (sndBtn && !cp) invokeReactOnClick(sndBtn);
            if (api.getStaticBasicPlayerState()?.mute !== desiredMute) api.setMute(desiredMute);
          }
          synced = true;
        }
        if (cp && typeof cp.onToggleMute === 'function' && typeof cp.isMuted === 'boolean' && cp.isMuted !== desiredMute) {
          try { cp.onToggleMute(); synced = true; } catch {}
        }
        if (!synced && sndBtn) {
          const pressed = sndBtn.getAttribute?.('aria-pressed');
          if (pressed === 'true' || pressed === 'false') {
            const btnMuted = pressed === 'false';
            if (btnMuted !== desiredMute) {
              try { sndBtn.click(); synced = true; } catch {}
            }
          } else if (invokeReactOnClick(sndBtn)) {
            synced = true;
          }
        }
        return synced;
      },

      controls: {
        play: session => {
          if (clickControl(session, SPECS.play)) return true;
          const cp = findChromeProps(session);
          if (cp?.onTogglePlay) {
            try { cp.onTogglePlay(); return true; } catch {}
          }
          const v = session?.video;
          if (!v) return false;
          try { v.paused ? v.play?.() : v.pause?.(); return true; } catch { return false; }
        },
        webFullscreen: (session, _ctx, arg) => {
          if (!session?.video) return false;
          const wasOpen = isCinemaOpen(session);
          const exitOnly = !!arg?.exit;
          if (exitOnly && session.fullPage?._isFull) {
            session.fullPage.exit();
            return true;
          }
          if (exitOnly && !wasOpen) return false;
          const ok = clickControl(session, wasOpen ? SPECS.cinemaExit : SPECS.cinemaEntry) ||
            (wasOpen && clickControl(session, SPECS.cinemaEntry));
          if (ok) { cinemaState.set(session, !wasOpen); return true; }
          if (typeof session.fullPage?.toggle === 'function') { session.fullPage.toggle(); return true; }
          return false;
        },
        fullscreen: session => {
          if (clickControl(session, SPECS.fs, { excludeCinema: true, skipCardTriggers: true })) return true;
          session?.fullScreen?.toggle?.();
          return true;
        },
        next: session => {
          const hrefBefore = ctx.loc?.href;
          const arrowBtn = findControl(session, SPECS.next, { allowSingleGlobal: true });
          const clicked = clickControl(session, SPECS.next, { allowSingleGlobal: true });
          if (closest(session?.video, FEED_COL_SEL)) {
            const handled = advanceFeedFallback(session, clicked);
            if (clicked || handled) return true;
          }
          if (clicked) {
            if (closest(session?.video, BROWSE_DIALOG_SEL) && arrowBtn) {
              const t = setTimeout(() => {
                if (ctx.loc?.href && hrefBefore && ctx.loc.href !== hrefBefore) return;
                if (invokeReactOnClick(arrowBtn)) return;
                const browse = findBrowseApi(session);
                try { browse?.props?.handleNext?.() || browse?.hookApi?.handleNextVideo?.(); } catch {}
              }, 60);
              t?.unref?.();
            }
            return true;
          }
          const browse = findBrowseApi(session);
          if (typeof browse?.props?.handleNext === 'function') {
            try { browse.props.handleNext(); return true; } catch {}
          }
          if (typeof browse?.hookApi?.handleNextVideo === 'function') {
            try { browse.hookApi.handleNextVideo(); return true; } catch {}
          }
          return false;
        }
      },

      setup() {
        ctx.mergeConfig({ smartVideo: true });
        let scrollTimer = 0;
        const activate = ev => {
          const direct = eventPath(ev).find(n => String(n?.tagName || '').toUpperCase() === 'VIDEO');
          const v = direct || queryRoot(findCard(ev?.target), 'video');
          if (!v || v.isConnected === false || (!findCard(v) && !closest(v, PLAYER_SEL))) return;
          if (ev.type === 'play' && ctx.doc.pictureInPictureElement !== v && !isVisibleEnough(ctx.win, ctx.doc, v)) return;
          if (ctx.currentSession?.video !== v) ctx.bus.emit('activateVideo', v);
        };
        const onScroll = () => {
          if (scrollTimer) return;
          scrollTimer = setTimeout(() => {
            scrollTimer = 0;
            ctx.bus?.emit?.('resolveVideoSession');
          }, 90);
          scrollTimer?.unref?.();
        };
        const onClick = ev => {
          const ctrl = eventPath(ev).find(isCinemaControl);
          const session = ctrl && ctx.currentSession;
          if (!session?.video) return;
          const card = findCard(session.video);
          if (card && !markerMatchesCard(ctrl, card)) return;
          const prev = cinemaState.get(session);
          cinemaState.set(session, typeof prev === 'boolean' ? !prev : true);
        };
        const onKey = ev => {
          if (getKeyCode(ev) !== 27) return;
          const session = ctx.currentSession;
          if (!session || cinemaState.get(session) !== true) return;
          setTimeout(() => {
            const card = findCard(session.video);
            if (!getMarkers().some(m => !card || markerMatchesCard(m, card))) {
              cinemaState.delete(session);
              markerSeen.delete(session);
            }
          }, 0);
        };
        ctx.doc.addEventListener?.('pointerdown', activate, true);
        ctx.doc.addEventListener?.('play', activate, true);
        ctx.doc.addEventListener?.('scroll', onScroll, { capture: true, passive: true });
        ctx.doc.addEventListener?.('click', onClick, true);
        ctx.doc.addEventListener?.('keydown', onKey, true);
        return () => {
          clearTimeout(scrollTimer);
          ctx.doc.removeEventListener?.('pointerdown', activate, true);
          ctx.doc.removeEventListener?.('play', activate, true);
          ctx.doc.removeEventListener?.('scroll', onScroll, { capture: true, passive: true });
          ctx.doc.removeEventListener?.('click', onClick, true);
          ctx.doc.removeEventListener?.('keydown', onKey, true);
        };
      }
    };
  };

  return { createTiktokAdapter };
})();

// === adapters/x-twitter.js ===
const mod_adapters_x_twitter = (() => {
  const { closest, eventPath, stopEvent } = mod_core_dom;
  const { mouseKeyId } = mod_core_keys;
  const { FullPage, FullScreen } = mod_player_fullscreen;

  const SHELL_SEL = '[data-testid="videoPlayer"], [data-testid="videoComponent"], [data-testid="videoPlayerPreview"]';
  const GUARDED = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'auxclick', 'click'];

   const createXAdapter = ctx => {
    const findShell = video => closest(video, SHELL_SEL) || FullPage.getPlayerContainer(ctx, video);

    const toggleWebFullscreen = session => {
      if (!session?.video) return;
      if (session.fullPage?._isFull) {
        if (Date.now() - (session._xEnteredAt || 0) < 700) return;
        session.fullPage.exit();
        return;
      }
      const shell = findShell(session.video) || session.video;
      const comp = closest(session.video, '[data-testid="videoComponent"]');
      session.fullPage = new FullPage(ctx, shell, () => session.video, { fixedMode: true, extraRoots: comp ? [comp] : [] });
      session.fullPage.enter();
      if (!session.fullPage._isFull) return;
      session._xEnteredAt = Date.now();
      session.shell = shell;
      session.fullScreen = new FullScreen(ctx, shell);
    };

    return {
      id: 'x-twitter',
      match: () => ctx.domain === 'x' || ctx.domain === 'twitter',
      flags: { middleClickVideoOverridesLink: true },
      controls: { webFullscreen: toggleWebFullscreen },

      setup() {
        let gesture = null;
        const inVideo = (v, ev) => {
          if (!v?.isConnected || ev.clientX == null || ev.clientY == null) return false;
          const r = v.getBoundingClientRect?.();
          return !!(r && r.width >= 2 && r.height >= 2 && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom);
        };
        const collectVideos = () => {
          const list = Array.from(ctx.doc.getElementsByTagName('video'));
          for (const root of ctx.shadowRoots || []) {
            try { list.push(...root.querySelectorAll('video')); } catch {}
          }
          return Array.from(new Set(list));
        };
        const findVideoAt = ev => {
          const direct = eventPath(ev).find(n => n?.tagName === 'VIDEO');
          if (inVideo(direct, ev)) return direct;
          for (const n of ctx.doc.elementsFromPoint?.(ev.clientX, ev.clientY) || []) {
            if (n.tagName === 'VIDEO' && inVideo(n, ev)) return n;
            const v = n?.querySelector?.('video') || n?.parentElement?.querySelector?.('video');
            if (inVideo(v, ev)) return v;
          }
          return collectVideos().find(v => inVideo(v, ev)) || null;
        };
        const isMidStart = ev =>
          (ev.type === 'pointerdown' && (ev.button === 1 || (ev.buttons & 4))) ||
          ((ev.type === 'mousedown' || ev.type === 'auxclick') && ev.button === 1);

        const onEvent = ev => {
          if (gesture && Date.now() <= gesture.expires &&
              (ev.clientX == null || (Math.abs(ev.clientX - gesture.x) <= 100 && Math.abs(ev.clientY - gesture.y) <= 100))) {
            return stopEvent(ev);
          }
          if (!isMidStart(ev)) return;
          const hit = findVideoAt(ev);
          if (!hit) return;
          if (ctx.currentSession?.video !== hit) ctx.bus.emit('activateVideo', hit);
          const session = ctx.currentSession?.video === hit ? ctx.currentSession : null;
          if (!session) return;
          gesture = { x: ev.clientX, y: ev.clientY, expires: Date.now() + 1800 };
          stopEvent(ev);
          const midKey = mouseKeyId(1);
          if (ctx.hotkeys?.actions?.has(midKey, 'tap')) {
            ctx.hotkeys.actions.handle({ h5veKeyId: midKey, pressType: 'tap', button: 1 }, session);
          } else {
            (session.webFullscreenAction || session.toggleWebFullscreen).call(session);
          }
        };

        for (const t of GUARDED) ctx.win.addEventListener(t, onEvent, true);
        return () => { for (const t of GUARDED) ctx.win.removeEventListener(t, onEvent, true); };
      }
    };
  };

  return { createXAdapter };
})();

// === adapters/youku.js ===
const mod_adapters_youku = (() => {
  const { clamp } = mod_core_config;
  const { closest, doClick, nodeMetaText } = mod_core_dom;
  const { isClickableRendered } = mod_core_player_detect;

  const SHELL_SELS = '.youku-film-player, #ykPlayer, #youku-player, .yk-player';
  const AD_LAYER_SEL = '#youku-advertise, #player-advertise, .advertise-layer, .youku-advertise-layer';
  const SPEED_LABEL_SEL = 'play-rate .control-label, .kui-rate-control-0 .control-label, .kui-playrate-0 .control-label';
  const SPEED_ITEM_SEL = 'play-rate .control-item, .kui-rate-control-0 .control-item, .kui-playrate-0 .control-item';
  const WEBFULL_SEL = '#webfullscreen-icon, .kui-webfullscreen-icon-0, .kui-webfullscreen2-icon-0';
  const FULLSCREEN_SEL = '#fullscreen-icon, .kui-fullscreen-icon-0, .kui-fullscreen2-icon-0';
  const NEXT_SEL = '.kui-end-next-0, .kui-next-icon-0';

  const formatRateText = rate => {
    const num = Number(rate);
    const safe = Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 1;
    return `${Number.isInteger(safe) ? safe.toFixed(1) : safe}X`;
  };

  const getFullscreenElement = doc =>
    doc?.fullscreenElement || doc?.webkitFullscreenElement || doc?.mozFullScreenElement || doc?.msFullscreenElement || null;

  const getVideoPlayer = ctx => {
    const mainDoc = ctx.win?.document;
    const roots = [
      ...(mainDoc?.querySelectorAll ? mainDoc.querySelectorAll(SHELL_SELS) : []),
      ...(ctx.queryAll?.(SHELL_SELS) || [])
    ];
    const seenRoots = new Set();
    for (const root of roots) {
      if (!root || seenRoots.has(root)) continue;
      seenRoots.add(root);
      let key = null;
      try {
        key = Object.keys(root).find(k => k.startsWith('__reactInternalInstance') || k.startsWith('__reactFiber'));
      } catch {}
      let fiber = key ? root[key] : null;
      const seen = new Set();
      for (let i = 0; i < 32 && fiber && !seen.has(fiber); i++, fiber = fiber.return) {
        seen.add(fiber);
        const vp = fiber.memoizedProps?.videoPlayer;
        if (vp && typeof vp === 'object') return vp;
      }
    }
    const globalVp = ctx.win?.videoPlayer;
    return globalVp && typeof globalVp === 'object' ? globalVp : null;
  };

  const getKui = ctx => getVideoPlayer(ctx)?._player?.ui?.ui || null;

  const findKuiCom = (obj, name, seen = new Set()) => {
    const vals = Array.isArray(obj) ? obj : Object.values(obj || {});
    for (const comp of vals) {
      if (!comp || typeof comp !== 'object' || seen.has(comp)) continue;
      seen.add(comp);
      if (comp.name === name) return comp;
      if (comp.childComponents) {
        const found = findKuiCom(comp.childComponents, name, seen);
        if (found) return found;
      }
    }
    return null;
  };

   const createYoukuAdapter = ctx => {
    let syncingVol = false;
    let syncingRate = false;

    const clickOrHover = (primary, fallback) => {
      const btn = ctx.query(primary);
      if (btn && isClickableRendered(ctx.win, btn)) {
        doClick(ctx.doc, btn);
        return true;
      }
      const more = ctx.query('.kui-more-0, more-control');
      if (more) {
        try { more.dispatchEvent(new MouseEvent('mouseenter')); } catch {}
        const t = setTimeout(() => {
          const fb = ctx.query(fallback);
          if (fb) doClick(ctx.doc, fb);
        }, 50);
        t?.unref?.();
        return true;
      }
      if (btn) {
        doClick(ctx.doc, btn);
        return true;
      }
      return false;
    };

    const syncRateUi = (session, rate) => {
      if (syncingRate) return;
      const raw = rate ?? session?.video?.playbackRate;
      const num = Number(raw);
      const safe = Number.isFinite(num) && num > 0 ? Math.round(clamp(num, 0.05, 32) * 100) / 100 : 1;
      const text = formatRateText(safe);

      syncingRate = true;
      try {
        const kui = getKui(ctx);
        if (kui?.concept) {
          try {
            if (Math.abs(Number(kui.concept.media?.rate) - safe) >= 0.005) {
              kui.concept.media = { rate: safe };
            }
          } catch {}
          const rateCom = findKuiCom(kui.components, 'dashboard.rate-control') || findKuiCom(kui.components, 'playrate');
          if (typeof rateCom?.setState === 'function') {
            try {
              const list = kui.concept.media?.rateList;
              const matched = Array.isArray(list) ? list.find(it => Math.abs(Number(it?.rate) - safe) < 0.005) : null;
              rateCom.setState({ currentRate: matched ? { ...matched, name: text } : { label: '', name: text, rate: safe } });
            } catch {}
          }
        }

        for (const label of ctx.queryAll(SPEED_LABEL_SEL)) {
          if (label.textContent !== text) label.textContent = text;
        }
        for (const item of ctx.queryAll(SPEED_ITEM_SEL)) {
          const val = Number(item.dataset?.val ?? item.getAttribute?.('data-val') ?? parseFloat(item.textContent));
          const active = Number.isFinite(val) && Math.abs(val - safe) < 0.005;
          if (item.classList?.contains?.('active') !== active) {
            item.classList?.toggle?.('active', active);
          }
        }
      } finally {
        syncingRate = false;
      }
    };

    const syncVolumeUi = (session, state = {}) => {
      const v = session?.video;
      if (!v || syncingVol) return;
      const targetVol = clamp(state.volume !== undefined ? Number(state.volume) : Number(v.volume ?? 0), 0, 1);
      const val = Math.round(targetVol * 100);
      const muted = typeof state.muted === 'boolean' ? state.muted : (state.unmute ? false : !!v.muted);
      const displayPct = muted ? '0%' : `${val}%`;

      syncingVol = true;
      try {
        const kui = getKui(ctx);
        if (kui?.concept) {
          try { kui.concept.player = { volume: val, muted }; } catch {}
        }
        const slider = ctx.query('.kui-volumecontrol-control-volume-slider, .kui-volumecontrol-input-range-container');
        const sliderRect = slider?.getBoundingClientRect?.();
        for (const cur of ctx.queryAll('.kui-volumecontrol-control-volume-current, .kui-volumecontrol-volume-current')) {
          const curRect = cur.getBoundingClientRect?.();
          const isVertical = cur.classList?.contains?.('kui-volumecontrol-control-volume-current') ||
            (sliderRect && sliderRect.height > sliderRect.width + 4) ||
            (curRect && curRect.width > 0 && curRect.width <= 12);
          cur.style.height = displayPct;
          if (!isVertical) cur.style.width = displayPct;
        }
        for (const thumb of ctx.queryAll('.kui-volumecontrol-input-range-thumb')) {
          thumb.style.bottom = displayPct;
          thumb.style.left = displayPct;
        }
        for (const tip of ctx.queryAll('.kui-volumecontrol-volume-tip, #volume-tip')) {
          tip.textContent = displayPct;
        }
      } finally {
        syncingVol = false;
      }
    };

    const isWebFullscreen = session => {
      if (session?.fullPage?._isFull) return true;
      if (ctx.query('.player-fullscreen-normal')) return true;
      try {
        if (getKui(ctx)?.concept?.player?.webfullscreen === true) return true;
      } catch {}
      const wf = ctx.query('#webfullscreen-icon, .kui-webfullscreen-icon-0');
      const ti = wf?.getAttribute?.('data-trackinfo') || '';
      return ti.includes('"playscreen":"web"') || ti.includes('%22playscreen%22%3A%22web%22');
    };

    return {
      id: 'youku',
      match: () => ctx.domain === 'youku' || /(?:^|\.)youku\.(?:com|tv)$/i.test(ctx.host || ''),
      selectors: {
        shell: SHELL_SELS,
        tipHost: SHELL_SELS,
        next: NEXT_SEL,
        webFullscreen: WEBFULL_SEL,
        fullscreen: FULLSCREEN_SEL
      },
      getShell: video => closest(video, SHELL_SELS) || ctx.query(SHELL_SELS),
      isIgnoredVideo: video => {
        if (!video) return false;
        if (closest(video, AD_LAYER_SEL)) return true;
        return /\bad[-_]?video\b/i.test(nodeMetaText(video));
      },
      shouldTakeOverLeftClick: () => {
        const vp = getVideoPlayer(ctx);
        if (vp?._player?.adPlaying) return false;
        for (const layer of ctx.queryAll(AD_LAYER_SEL)) {
          if (isClickableRendered(ctx.win, layer)) return false;
        }
        return undefined;
      },
      syncRate: (session, rate) => syncRateUi(session, rate),
      syncVolume: (session, state = {}) => syncVolumeUi(session, state),
      syncMute: (session, muted) => syncVolumeUi(session, { muted }),
      shouldUnmuteOnRestore: (_session, rem) => Number(rem) > 0,
      isWebFullscreen: session => isWebFullscreen(session),
      controls: {
        webFullscreen: (session, _ctx, opts) => {
          const cur = isWebFullscreen(session);
          if (opts?.exit && !cur) return true;
          const nextState = opts?.exit ? false : !cur;
          const vp = getVideoPlayer(ctx);
          if (typeof vp?.webFullscreen === 'function') {
            try {
              vp.webFullscreen(nextState);
              return true;
            } catch {}
          }
          return clickOrHover(WEBFULL_SEL, '.kui-webfullscreen2-icon-0');
        },
        fullscreen: (_session, _ctx, opts) => {
          const doc = ctx.doc;
          const vp = getVideoPlayer(ctx);
          if (getFullscreenElement(doc)) {
            if (typeof vp?.exitFullscreen === 'function') {
              try {
                vp.exitFullscreen();
                if (!getFullscreenElement(doc)) return true;
              } catch {}
            }
            try { (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc); return true; } catch {}
            return clickOrHover(FULLSCREEN_SEL, '.kui-fullscreen2-icon-0');
          }
          if (opts?.exit) return true;
          if (typeof vp?.enterFullscreen === 'function') {
            try {
              vp.enterFullscreen();
              return true;
            } catch {}
          }
          return clickOrHover(FULLSCREEN_SEL, '.kui-fullscreen2-icon-0');
        },
        next: () => {
          const btn = ctx.query(NEXT_SEL);
          if (btn && isClickableRendered(ctx.win, btn)) {
            doClick(ctx.doc, btn);
            return true;
          }
          const vp = getVideoPlayer(ctx);
          if (typeof vp?._player?.playNext === 'function') {
            try {
              vp._player.playNext('next');
              return true;
            } catch {}
          }
          if (btn) {
            doClick(ctx.doc, btn);
            return true;
          }
          return false;
        }
      },
      onVideoChange(session) {
        const v = session?.video;
        if (!v) return;
        const syncRate = () => syncRateUi(session);
        const syncRateDeferred = () => {
          const t = setTimeout(() => syncRateUi(session), 0);
          t?.unref?.();
        };
        const syncVol = () => syncVolumeUi(session, {});
        let observer = null;
        const root = session.shell || ctx.query(SHELL_SELS);
        const MO = ctx.win?.MutationObserver || globalThis.MutationObserver;
        if (root && typeof MO === 'function') {
          observer = new MO(() => {
            if (syncingRate || syncingVol) return;
            const expected = formatRateText(v.playbackRate);
            const label = ctx.query(SPEED_LABEL_SEL);
            if (label && label.textContent !== expected) syncRateUi(session);
          });
          try { observer.observe(root, { childList: true, subtree: true, characterData: true }); } catch {}
        }
        v.addEventListener('ratechange', syncRate);
        v.addEventListener('loadedmetadata', syncRate);
        v.addEventListener('playing', syncRate);
        v.addEventListener('volumechange', syncVol);
        ctx.doc?.addEventListener?.('fullscreenchange', syncRateDeferred);
        ctx.doc?.addEventListener?.('webkitfullscreenchange', syncRateDeferred);
        syncRate();
        syncVol();
        return () => {
          observer?.disconnect?.();
          v.removeEventListener('ratechange', syncRate);
          v.removeEventListener('loadedmetadata', syncRate);
          v.removeEventListener('playing', syncRate);
          v.removeEventListener('volumechange', syncVol);
          ctx.doc?.removeEventListener?.('fullscreenchange', syncRateDeferred);
          ctx.doc?.removeEventListener?.('webkitfullscreenchange', syncRateDeferred);
        };
      }
    };
  };

  return { createYoukuAdapter };
})();

// === adapters/youtube.js ===
const mod_adapters_youtube = (() => {
  const { clamp } = mod_core_config;
  const { closest, doClick, polling } = mod_core_dom;

  const YT_AUTO_WEBFS_KEY = 'autoYoutubeWebFullscreen';
   const YT_SCROLL_WEBFS_KEY = 'youtubeWebFullscreenScroll';
  const WATCH_PATH_RE = /^\/(?:watch|live)(?:\/|$)/i;
  const SPEED_MENU_LABEL_RE = /^(?:播放速度|倍速|Playback speed|Speed|再生速度|재생 속도|Velocidad|Vitesse|Geschwindigkeit|Velocità|Скорость)$/i;
  const NORMAL_SPEED_TEXT_RE = /^(?:正常|Normal|通常|일반)$/i;

  const YT_CSS = `
  html.h5ve-yt-scroll,
  html.h5ve-yt-preload {
    overflow-x: clip !important;
    overflow-y: auto !important;
  }
  :is(body.gm-fp-body, html.h5ve-yt-preload) :is(.efyt-control-bar, .efyt-control-bar-tooltip, efyt-backdrop) {
    display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(#frosted-glass, #skip-navigation) {
    display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) ytd-app[player-fullscreen] #masthead-container {
    display: none !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) ytd-app:not([player-fullscreen]) #masthead-container {
    position: absolute !important; top: 100vh !important; left: 0 !important; right: 0 !important;
    width: 100% !important; z-index: 2020 !important; transform: none !important; opacity: 1 !important;
    visibility: visible !important; pointer-events: auto !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(#page-manager, ytd-app) {
    margin-top: 0 !important; padding-top: 0 !important; top: 0 !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(ytd-app, #page-manager, ytd-watch-flexy, ytd-watch-grid, #player-theater-container, #full-bleed-container, #player-full-bleed-container) {
    contain: none !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(ytd-watch-flexy, ytd-watch-grid)[theater] {
    --ytd-watch-flexy-space-below-player: 0px !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(ytd-watch-flexy[theater] :is(#player-theater-container, #full-bleed-container), ytd-watch-grid[theater] #player-full-bleed-container) {
    position: relative !important; top: 0 !important; left: 0 !important; width: 100% !important; height: 100vh !important;
    max-height: 100vh !important; min-height: 100vh !important; z-index: 10 !important; background: #000 !important;
    margin: 0 0 var(--ytd-masthead-height, var(--ytd-toolbar-height, 56px)) 0 !important; padding: 0 !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) ytd-watch-flexy[theater] #full-bleed-container > #player-full-bleed-container {
    width: auto !important; flex: 1 1 0% !important; min-width: 0 !important;
  }
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(#masthead-container, ytd-masthead, #secondary, #below, ytd-playlist-panel-renderer, #comments, #panels) {
    display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;
  }
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(#page-manager, ytd-app, #columns, #primary) { margin: 0 !important; padding: 0 !important; top: 0 !important; }
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(ytd-app, #page-manager, ytd-watch-flexy, ytd-watch-grid, #player-theater-container, #full-bleed-container, #player-full-bleed-container) {
    contain: none !important; transform: none !important; perspective: none !important; filter: none !important; backdrop-filter: none !important;
  }
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(ytd-watch-flexy, ytd-watch-grid)[theater] {
    --ytd-watch-flexy-player-height: 100vh !important; --ytd-watch-flexy-max-player-height: 100vh !important;
    --ytd-watch-flexy-min-player-height: 100vh !important; --ytd-watch-flexy-player-width: 100vw !important;
    --ytd-watch-flexy-space-below-player: 0px !important;
  }
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(#player-theater-container, #full-bleed-container, ytd-watch-grid #player-full-bleed-container) {
    position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important;
    max-height: 100vh !important; min-height: 100vh !important; z-index: 2147483644 !important; background: #000 !important; margin: 0 !important; padding: 0 !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(ytd-watch-flexy[theater] :is(#player-theater-container, #full-bleed-container), ytd-watch-grid[theater] #player-full-bleed-container) :is(#player-full-bleed-container, #player-container-outer, #player-container-inner, #player-container, #container, #ytd-player, #player, #movie_player, .html5-video-player, .html5-video-container),
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(#player-theater-container, #full-bleed-container, ytd-watch-grid #player-full-bleed-container) :is(#player-full-bleed-container, #player-container-outer, #player-container-inner, #player-container, #container, #ytd-player, #player, #movie_player, .html5-video-player, .html5-video-container) {
    width: 100% !important; height: 100% !important; min-height: 100% !important; max-height: 100% !important;
    padding: 0 !important; margin: 0 !important; top: 0 !important; left: 0 !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(ytd-watch-flexy[theater] :is(#player-theater-container, #full-bleed-container), ytd-watch-grid[theater] #player-full-bleed-container) #movie_player :is(video.html5-main-video, .ytp-iv-video-content),
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(#player-theater-container, #full-bleed-container, ytd-watch-grid #player-full-bleed-container) #movie_player :is(video.html5-main-video, .ytp-iv-video-content) {
    width: 100% !important; height: 100% !important; max-width: 100% !important; max-height: 100% !important;
    min-width: 0 !important; min-height: 0 !important;
    top: 0 !important; left: 0 !important; object-fit: contain !important;
  }
  :is(body.gm-fp-body.h5ve-yt-scroll, html.h5ve-yt-preload) :is(ytd-watch-flexy[theater] :is(#player-theater-container, #full-bleed-container), ytd-watch-grid[theater] #player-full-bleed-container) #movie_player video.html5-main-video:not([data-h5-angle]),
  body.gm-fp-body:not(.h5ve-yt-scroll) :is(#player-theater-container, #full-bleed-container, ytd-watch-grid #player-full-bleed-container) #movie_player video.html5-main-video:not([data-h5-angle]) {
    transform: none !important;
  }
  body.gm-fp-body :is(.ytp-chrome-bottom, .ytp-chrome-top) { width: calc(100% - 24px) !important; left: 12px !important; }
  `;

   const createYoutubeAdapter = ctx => {
    let webFull = false;
    let normalSpeedLabel = '';
    let syncingRateUi = false;
    let scheduleAutoEnter = () => {};
    let syncRoute = () => {};

    const normRate = rate => {
      const num = Number(rate);
      return Number.isFinite(num) && num > 0 ? Math.round(clamp(num, 0.05, 32) * 100) / 100 : 1;
    };
    const formatRateText = rate => String(normRate(rate));
    const formatPanelRateText = rate => `${normRate(rate).toFixed(2)}x`;
    const getNativeRateBounds = player => {
      let avail = null;
      try {
        avail = typeof player?.getAvailablePlaybackRates === 'function' ? player.getAvailablePlaybackRates() : null;
      } catch {}
      const nums = Array.isArray(avail) ? avail.map(Number).filter(n => Number.isFinite(n) && n > 0) : [];
      return nums.length ? [Math.min(...nums), Math.max(...nums)] : [0.25, 2];
    };
    const findSpeedMenuItem = root => {
      const items = ctx.queryAll('.ytp-settings-menu .ytp-panel-menu .ytp-menuitem, .ytp-settings-menu .ytp-menuitem[aria-haspopup="true"]', root);
      for (const el of items) {
        const d = ctx.query('svg path', el)?.getAttribute?.('d') || '';
        if (d.startsWith('M12 1c1.44 0')) return el;
        const lbl = String(ctx.query('.ytp-menuitem-label', el)?.textContent || '').trim();
        if (lbl && SPEED_MENU_LABEL_RE.test(lbl) && ctx.query('.ytp-menuitem-content', el)) return el;
      }
      return null;
    };
    const getMenuScope = session => {
      const p = getPlayer(session);
      return (p && ctx.query('.ytp-settings-menu', p)) ? p : (ctx.doc || p);
    };
    const syncRateUi = (session, explicitRate) => {
      if (syncingRateUi) return;
      const raw = explicitRate ?? session?.video?.playbackRate;
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0) return;
      const safeRate = normRate(num);
      const rateText = formatRateText(safeRate);
      const panelText = formatPanelRateText(safeRate);
      const menuScope = getMenuScope(session);
      if (!menuScope || !ctx.query('.ytp-settings-menu', menuScope)) return;

      const p = getPlayer(session);
      syncingRateUi = true;
      try {
        const speedItem = findSpeedMenuItem(menuScope);
        const contentEl = speedItem ? ctx.query('.ytp-menuitem-content', speedItem) : null;
        if (contentEl) {
          const curText = String(contentEl.textContent || '').trim();
          let nativePlayerRate = NaN;
          try { nativePlayerRate = Number(p?.getPlaybackRate?.()); } catch {}
          if (curText && !/^[\d.]+x?$/i.test(curText) && (!Number.isFinite(nativePlayerRate) || Math.abs(nativePlayerRate - 1) < 0.001)) {
            normalSpeedLabel = curText;
          }
          if (Math.abs(safeRate - 1) < 0.001) {
            const wanted = curText && !/^[\d.]+x?$/i.test(curText) ? curText : (normalSpeedLabel || '1');
            if (curText !== wanted) contentEl.textContent = wanted;
          } else if (curText !== rateText) {
            contentEl.textContent = rateText;
          }
        }

        const varPanel = ctx.query('.ytp-variable-speed-panel-content', menuScope);
        if (varPanel) {
          const disp = ctx.query('.ytp-variable-speed-panel-display span', varPanel);
          if (disp && disp.textContent !== panelText) disp.textContent = panelText;
          const sliderText = ctx.query('.ytp-speedslider-text', varPanel);
          if (sliderText && sliderText.textContent !== panelText) sliderText.textContent = panelText;
          const slider = ctx.query('.ytp-varispeed-input-slider, input.ytp-speedslider', varPanel);
          if (slider) {
            const sMin = Number(slider.getAttribute?.('min') ?? slider.min) || 0.25;
            const sMax = Number(slider.getAttribute?.('max') ?? slider.max) || 2;
            const clamped = clamp(safeRate, sMin, sMax);
            const pct = sMax > sMin ? ((clamped - sMin) / (sMax - sMin)) * 100 : 0;
            const valueText = safeRate.toFixed(2);
            if (slider.getAttribute?.('aria-valuetext') !== valueText) {
              try { slider.value = String(clamped); } catch {}
              slider.setAttribute?.('value', String(clamped));
              slider.setAttribute?.('aria-valuenow', String(clamped));
              slider.setAttribute?.('aria-valuetext', valueText);
              try { slider.style?.setProperty?.('--yt-slider-shape-gradient-percent', `${pct}%`); } catch {}
            }
          }
        }

        const radios = ctx.queryAll('.ytp-settings-menu .ytp-menuitem[role="menuitemradio"]', menuScope);
        if (radios.length) {
          const title = String(ctx.query('.ytp-settings-menu .ytp-panel-title', menuScope)?.textContent || '').trim();
          const parseRadioRate = el => {
            const lbl = String(ctx.query('.ytp-menuitem-label', el)?.textContent || el.textContent || '').trim();
            if (NORMAL_SPEED_TEXT_RE.test(lbl)) return 1;
            const m = lbl.match(/^(\d+(?:\.\d+)?)\s*x?$/i);
            return m ? Number(m[1]) : NaN;
          };
          const numericCount = radios.filter(el => Number.isFinite(parseRadioRate(el))).length;
          if (SPEED_MENU_LABEL_RE.test(title) || (numericCount >= 3 && numericCount === radios.length)) {
            for (const el of radios) {
              const val = parseRadioRate(el);
              const active = Number.isFinite(val) && Math.abs(val - safeRate) < 0.005;
              const nextState = active ? 'true' : 'false';
              if (el.getAttribute?.('aria-checked') !== nextState) {
                el.setAttribute?.('aria-checked', nextState);
              }
            }
          }
        }
      } finally {
        syncingRateUi = false;
      }
    };

    const syncPlayerNativeRate = (session, targetRate, { restoreVideo = false, exactOnly = false } = {}) => {
      const p = getPlayer(session);
      if (!p || typeof p.setPlaybackRate !== 'function') return;
      const safeRate = normRate(targetRate);
      const [minRate, maxRate] = getNativeRateBounds(p);
      const clamped = clamp(safeRate, minRate, maxRate);
      const rounded = Math.round(clamped * 20) / 20;
      const isExact = Math.abs(safeRate - rounded) < 0.001;
      let curPlayerRate = NaN;
      try { curPlayerRate = Number(p.getPlaybackRate?.()); } catch {}
      if (isExact) {
        if (!exactOnly || !Number.isFinite(curPlayerRate) || Math.abs(curPlayerRate - rounded) >= 0.001) {
          p.setPlaybackRate(rounded);
        }
        return;
      }
      if (!Number.isFinite(curPlayerRate) || Math.abs(curPlayerRate - rounded) >= 0.001) {
        const v = session?.video;
        p.setPlaybackRate(rounded);
        if (restoreVideo && v && Number.isFinite(v.playbackRate) && Math.abs(v.playbackRate - safeRate) >= 0.001) {
          try { v.playbackRate = safeRate; } catch {}
        }
      }
    };
    const isShortsPage = () => /^\/shorts(?:\/|$)/.test(ctx.path || ctx.loc?.pathname || '');
    const isWatchPage = () => !isShortsPage() && WATCH_PATH_RE.test(String(ctx.loc?.pathname || ctx.path || ''));
    const pageKeyOf = () => {
      const p = String(ctx.loc?.pathname || ctx.path || '');
      const s = String(ctx.loc?.search || '');
      if (p === '/watch' && s) {
        const m = s.match(/[?&]v=([^&#]+)/);
        if (m) return `/watch?v=${m[1]}`;
      }
      return `${p}${s}`;
    };
    const getActiveShortsReel = () => ctx.query('ytd-reel-video-renderer[is-active]') || ctx.query('ytd-reel-video-renderer');
    const getPlayer = session => {
      const v = session?.video;
      const near = v ? closest(v, '#shorts-player, #movie_player, .html5-video-player') : null;
      if (near) return near;
      if (isShortsPage()) {
        const reel = getActiveShortsReel();
        const sp = ctx.query('#shorts-player, .html5-video-player', reel) || ctx.doc?.getElementById?.('shorts-player');
        if (sp) return sp;
      }
      return ctx.doc?.getElementById?.('movie_player') || ctx.query('#shorts-player, #movie_player');
    };

    const isShortsSession = session =>
      !!(isShortsPage() || closest(session?.video, 'ytd-reel-video-renderer, #shorts-player, ytd-shorts'));

    const isScrollEnabled = () => ctx.GM?.getValue?.(YT_SCROLL_WEBFS_KEY, true) !== false;

    const isNativeFullscreen = () => {
      const doc = ctx.doc;
      if (!doc) return false;
      if (
        doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement ||
        doc.fullscreen || doc.webkitIsFullScreen || doc.mozFullScreen
      ) return true;
      return !!ctx.query?.('ytd-app[player-fullscreen]');
    };

    const isWebFullscreenActive = () => webFull && !isNativeFullscreen();

    const setPreload = on => {
      ctx.doc?.documentElement?.classList?.toggle('h5ve-yt-preload', !!on);
    };

    const syncScrollClasses = (active = isWebFullscreenActive()) => {
      const scrollOn = active && isScrollEnabled();
      (ctx.doc?.body || ctx.doc?.documentElement)?.classList?.toggle('h5ve-yt-scroll', scrollOn);
      ctx.doc?.documentElement?.classList?.toggle('h5ve-yt-scroll', scrollOn);
      if (ctx.doc?.documentElement) ctx.doc.documentElement.style.overflow = active && !scrollOn ? 'hidden' : '';
    };

    const syncWebFullscreenView = (active = isWebFullscreenActive()) => {
      (ctx.doc?.body || ctx.doc?.documentElement)?.classList?.toggle('gm-fp-body', active);
      ctx.doc?.documentElement?.classList?.toggle('gm-fp-root', active);
      syncScrollClasses(active);
    };

    const applyWebFullscreen = (on, { scrollTop = false } = {}) => {
      const wasActive = isWebFullscreenActive();
      webFull = !!on;
      const active = isWebFullscreenActive();
      if (active !== wasActive) ctx.bus.emit('switchWebFullscreen', active);
      syncWebFullscreenView(active);
      if (scrollTop && active) {
        try { ctx.win?.scrollTo?.(0, 0); } catch {}
      }
      try { ctx.win?.dispatchEvent?.(new ctx.win.Event('resize')); } catch {}
      try { ctx.win?.dispatchEvent?.(new ctx.win.Event('scroll')); } catch {}
      setTimeout(() => { try { ctx.win?.dispatchEvent?.(new ctx.win.Event('resize')); } catch {} }, 100);
    };

    return {
      id: 'youtube',
      match: () => ctx.domain === 'youtube',
      selectors: {
        shell: '#shorts-player, #player, #full-bleed-container, #player-theater-container, #movie_player',
        play: 'button.ytp-play-button',
        next: 'a.ytp-next-button',
        fullscreen: 'button.ytp-fullscreen-button',
        tipHost: '#shorts-player, #movie_player, .html5-video-player, ytd-reel-video-renderer[is-active] #player-container, ytd-reel-video-renderer[is-active]'
      },
      flags: { takeOverLeftHoldOnVideo: true },

      isWebFullscreen: () => isWebFullscreenActive(),

      onVideoChange(session) {
        syncRoute();
        const v = session?.video;
        if (!v) return;
        let deferredTimer = 0;
        let presetTimer = 0;
        let observedMenu = null;
        let menuObs = null;
        let playerObs = null;

        const clearTimers = () => {
          clearTimeout(deferredTimer);
          clearTimeout(presetTimer);
          deferredTimer = presetTimer = 0;
        };

        const scheduleRateUiSync = () => {
          syncRateUi(session);
          clearTimeout(deferredTimer);
          deferredTimer = setTimeout(() => {
            deferredTimer = 0;
            syncRateUi(session);
          }, 0);
          deferredTimer?.unref?.();
        };

        const attachMenuObserver = () => {
          const player = getPlayer(session);
          const menu = (player && ctx.query('.ytp-settings-menu', player)) || ctx.query('.ytp-settings-menu');
          if (!menu || menu === observedMenu) return !!menu;
          menuObs?.disconnect?.();
          observedMenu = menu;
          const MO = ctx.win?.MutationObserver || globalThis.MutationObserver;
          if (typeof MO === 'function') {
            menuObs = new MO(() => {
              if (!syncingRateUi) syncRateUi(session);
            });
            try {
              menuObs.observe(menu, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'aria-checked'] });
            } catch {}
          }
          syncRateUi(session);
          return true;
        };

        const onReady = () => {
          if (session?.supportsPlaybackRate?.() !== false) {
            session.rateMemory?.ignoreFor?.(80);
            syncPlayerNativeRate(session, v.playbackRate, { restoreVideo: true, exactOnly: true });
          }
          attachMenuObserver();
          syncRateUi(session);
        };

        const player = getPlayer(session);
        const MO = ctx.win?.MutationObserver || globalThis.MutationObserver;
        if (!attachMenuObserver() && player && typeof MO === 'function') {
          playerObs = new MO(() => {
            if (attachMenuObserver()) {
              playerObs?.disconnect?.();
              playerObs = null;
            }
          });
          try { playerObs.observe(player, { childList: true }); } catch {}
        }

        const onMenuClick = ev => {
          const preset = ev.target?.closest?.('.ytp-variable-speed-panel-preset-button, .ytp-settings-menu .ytp-menuitem[role="menuitemradio"]');
          if (!preset || preset.closest?.('.ytp-settings-menu') == null) return;
          if (ctx.query('.ytp-variable-speed-panel-premium-upsell-icon', preset)) return;
          const txt = String(ctx.query('.ytp-menuitem-label, span', preset)?.textContent || preset.textContent || '').trim();
          let wanted = NaN;
          if (NORMAL_SPEED_TEXT_RE.test(txt)) wanted = 1;
          else {
            const m = txt.match(/^(\d+(?:\.\d+)?)\s*x?$/i);
            if (m) wanted = Number(m[1]);
          }
          if (!Number.isFinite(wanted) || wanted <= 0) return;
          const p = getPlayer(session);
          const [minRate, maxRate] = getNativeRateBounds(p);
          if (wanted < minRate - 0.001 || wanted > maxRate + 0.001) return;
          clearTimeout(presetTimer);
          presetTimer = setTimeout(() => {
            presetTimer = 0;
            attachMenuObserver();
            if (Math.abs(Number(v.playbackRate) - wanted) >= 0.005) {
              if (typeof session.setPlaybackRate === 'function') session.setPlaybackRate(wanted, '', { persist: true });
              else {
                v.playbackRate = wanted;
                syncRateUi(session, wanted);
              }
            } else {
              syncRateUi(session);
            }
          }, 0);
          presetTimer?.unref?.();
        };

        v.addEventListener('ratechange', scheduleRateUiSync);
        v.addEventListener('loadedmetadata', onReady);
        v.addEventListener('canplay', onReady);
        v.addEventListener('playing', onReady);
        player?.addEventListener?.('click', onMenuClick, true);
        syncRateUi(session);

        return () => {
          clearTimers();
          menuObs?.disconnect?.();
          playerObs?.disconnect?.();
          v.removeEventListener('ratechange', scheduleRateUiSync);
          v.removeEventListener('loadedmetadata', onReady);
          v.removeEventListener('canplay', onReady);
          v.removeEventListener('playing', onReady);
          player?.removeEventListener?.('click', onMenuClick, true);
        };
      },

      getShell(video) {
        return closest(video, 'ytd-reel-video-renderer, #shorts-player, #miniplayer, #player, #full-bleed-container, #player-theater-container') ||
          closest(video, '#movie_player') || null;
      },

      // YouTube Shorts relies on native left-click / pointerdown on the reel card to toggle pause,
      // reveal the Shorts scrubber/controls, and handle Shorts' own interactions. Intercepting left-down
      // in capture phase breaks Shorts' pause toggle and hides its progress scrubber.
      shouldTakeOverLeftClick(_ev, session) {
        return !isShortsSession(session);
      },

      // On YouTube Shorts, multiple preloaded reels exist in DOM; never bind to inactive reel videos
      // or hidden background #movie_player videos left over from SPA navigation from /watch -> /shorts.
      isIgnoredVideo(video) {
        if (video.closest?.('ytd-video-preview, .ytd-video-preview')) {
          return true;
        }
        if (video.closest?.('#miniplayer') || video.classList?.contains('ytp-miniplayer-video')) {
          const main = ctx.query('#movie_player video');
          if (main && main !== video && main.isConnected && !main.paused) return true;
          if (video.paused && !video.currentSrc && !video.src) return true;
        }
        const reel = video.closest?.('ytd-reel-video-renderer');
        if (reel) {
          const activeReel = ctx.query('ytd-reel-video-renderer[is-active]');
          if (activeReel && reel !== activeReel) return true;
          return false;
        }
        if (isShortsPage() && video.closest?.('#movie_player')) return true;
        return false;
      },

      syncRate(session, rate) {
        const safeRate = normRate(rate ?? session?.video?.playbackRate);
        syncPlayerNativeRate(session, safeRate, { restoreVideo: true });
        syncRateUi(session, safeRate);
      },

      syncVolume(session, { volume, unmute } = {}) {
        const p = getPlayer(session);
        if (!p || typeof p.setVolume !== 'function') return;
        if (unmute && volume > 0 && p.isMuted?.() && typeof p.unMute === 'function') p.unMute();
        p.setVolume(volume * 100);
      },

      isMuted(session) {
        const p = getPlayer(session);
        try { if (typeof p?.isMuted === 'function') return !!p.isMuted(); } catch {}
        return !!session?.video?.muted;
      },

      syncMute(session, muted) {
        const p = getPlayer(session);
        if (!p) return;
        if (muted && typeof p.mute === 'function') p.mute();
        else if (!muted && typeof p.unMute === 'function') p.unMute();
      },

      controls: {
        play: session => {
          const v = session?.video;
          if (isShortsSession(session)) {
            const scope = closest(v, 'ytd-reel-video-renderer') || session?.shell || getActiveShortsReel();
            // On YouTube Shorts, click the real play/pause button in the active reel first so Shorts' own
            // Polymer/UI state (scrubber bar, play overlay icon) stays in sync with video playback.
            const btn = ctx.query(
              '#play-pause-button-shape button, ytd-shorts-player-controls button[aria-label], desktop-shorts-player-controls button[aria-label]',
              scope
            );
            if (btn && (btn.offsetWidth > 1 || btn.getBoundingClientRect?.().width > 1)) {
              const lbl = `${btn.getAttribute?.('aria-label') || ''} ${btn.getAttribute?.('title') || ''}`;
              if (!lbl.trim() || /play|pause|播放|暂停/i.test(lbl)) {
                doClick(ctx.doc, btn);
                return true;
              }
            }
            const p = getPlayer(session);
            if (v?.paused) {
              if (typeof p?.playVideo === 'function') { p.playVideo(); return true; }
              try { v.play?.(); } catch {}
            } else if (v) {
              if (typeof p?.pauseVideo === 'function') { p.pauseVideo(); return true; }
              try { v.pause?.(); } catch {}
            }
            return true;
          }
          const scope = closest(v, '#movie_player, #player') || session?.shell;
          const btn = ctx.query('button.ytp-play-button', scope) || ctx.query('button.ytp-play-button');
          if (btn && (btn.offsetWidth > 1 || btn.getBoundingClientRect?.().width > 1)) {
            doClick(ctx.doc, btn);
            return true;
          }
          return false;
        },
        next: session => {
          if (!isShortsSession(session)) return false;
          const btn = ctx.query('#navigation-button-down button, button[aria-label*="Next video" i], button[aria-label*="下一个"]');
          if (btn && (btn.offsetWidth > 1 || btn.getBoundingClientRect?.().width > 1)) {
            doClick(ctx.doc, btn);
            return true;
          }
          return false;
        },
        webFullscreen: () => {
          const next = !webFull;
          if (isWatchPage()) ctx.bus?.emit?.('youtubeManualWebFullscreen', next);
          applyWebFullscreen(next, { scrollTop: next });
        }
      },

      setup() {
        const cleanups = [];
        let destroyed = false;
        let autoTimer = null;
        let autoObs = null;
        let triggeredKey = '';
        let lastRouteKey = pageKeyOf();
        let observedFlexy = new WeakSet();
        let fullscreenTimers = new Set();
        let theaterClickPending = false;

        const syncFullscreenState = () => {
          if (destroyed) return;
          const native = isNativeFullscreen();
          if (native) theaterClickPending = false;
          syncWebFullscreenView();
          // Restoring web fullscreen after native fullscreen must recover theater mode when
          // webFull was enabled while native fullscreen was active.
          if (!native && webFull) {
            const flexy = ctx.query?.('ytd-watch-flexy, ytd-watch-grid');
            if (flexy?.hasAttribute?.('theater')) {
              theaterClickPending = false;
            } else if (flexy && !theaterClickPending) {
              const btn = ctx.query?.('button.ytp-size-button');
              if (btn) {
                theaterClickPending = true;
                try { btn.click(); } catch {}
              }
            }
          }
          try { ctx.win?.dispatchEvent?.(new ctx.win.Event('resize')); } catch {}
          try { ctx.win?.dispatchEvent?.(new ctx.win.Event('scroll')); } catch {}
        };

        const onFullscreenChange = () => {
          if (destroyed) return;
          syncFullscreenState();
          for (const timer of fullscreenTimers) clearTimeout(timer);
          fullscreenTimers.clear();
          // ytd-app[player-fullscreen] can lag behind fullscreenchange; re-check shortly after too.
          for (const delay of [0, 150]) {
            const timer = setTimeout(() => {
              fullscreenTimers.delete(timer);
              if (!destroyed) syncFullscreenState();
            }, delay);
            timer?.unref?.();
            fullscreenTimers.add(timer);
          }
        };
        cleanups.push(() => {
          for (const timer of fullscreenTimers) {
            try { clearTimeout(timer); } catch {}
          }
          fullscreenTimers.clear();
        });
        for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
          try {
            ctx.doc?.addEventListener?.(type, onFullscreenChange);
            cleanups.push(() => { try { ctx.doc?.removeEventListener?.(type, onFullscreenChange); } catch {} });
          } catch {}
        }

        // Inject synchronously into documentElement before <body> parses so document-start never flashes
        // even when GM_addStyle delegates through async extension IPC.
        try {
          const doc = ctx.doc;
          if (doc?.documentElement && !doc.getElementById?.('h5ve-yt-style')) {
            const st = doc.createElement('style');
            st.id = 'h5ve-yt-style';
            st.textContent = YT_CSS;
            (doc.head || doc.documentElement).appendChild(st);
            cleanups.push(() => { try { st.remove?.(); } catch {} });
          }
        } catch {}
        ctx.addStyle(YT_CSS);

        const stopAutoWatch = () => {
          if (autoTimer) {
            clearTimeout(autoTimer);
            autoTimer = null;
          }
          if (autoObs) {
            try { autoObs.disconnect(); } catch {}
            autoObs = null;
          }
        };

        const attachTheaterObserver = () => {
          const flexy = ctx.query?.('ytd-watch-flexy, ytd-watch-grid');
          if (!flexy || observedFlexy.has(flexy) || destroyed) return;
          observedFlexy.add(flexy);
          const MO = ctx.win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
          if (!MO) return;
          const obs = new MO(list => {
            if (destroyed) return;
            if (list.some(m => m.attributeName === 'theater') && !flexy.hasAttribute('theater') && webFull && !isNativeFullscreen()) {
              if (isWatchPage()) triggeredKey = pageKeyOf();
              setPreload(false);
              stopAutoWatch();
              applyWebFullscreen(false);
            }
          });
          try {
            obs.observe(flexy, { attributes: true, attributeFilter: ['theater'] });
            cleanups.push(() => obs.disconnect());
          } catch {}
        };

        const offManual = ctx.bus.on('youtubeManualWebFullscreen', next => {
          if (isWatchPage()) triggeredKey = pageKeyOf();
          if (!next) {
            setPreload(false);
            stopAutoWatch();
          }
        });
        cleanups.push(offManual);

        const offSwitch = ctx.bus.on('switchWebFullscreen', entering => {
          if (isNativeFullscreen()) return;
          attachTheaterObserver();
          const flexy = ctx.query('ytd-watch-flexy, ytd-watch-grid');
          const btn = ctx.query('button.ytp-size-button');
          if (flexy && btn && entering && !flexy.hasAttribute('theater')) btn.click();
        });

        scheduleAutoEnter = (force = false) => {
          if (destroyed) return;
          if (ctx.GM?.getValue?.(YT_AUTO_WEBFS_KEY, true) === false || !isWatchPage()) {
            setPreload(false);
            stopAutoWatch();
            return;
          }
          attachTheaterObserver();
          const pageKey = pageKeyOf();
          const curFlexy = ctx.query?.('ytd-watch-flexy, ytd-watch-grid');
          if (!force && (triggeredKey === pageKey || (webFull && curFlexy?.hasAttribute?.('theater')))) {
            setPreload(false);
            return;
          }

          stopAutoWatch();
          if (!webFull && isScrollEnabled()) setPreload(true);

          let clicks = 0;
          let lastClickAt = 0;
          const startAt = Date.now();
          const MAX_WAIT_MS = 6000;
          const RETRY_GAP_MS = 600;

          const finish = (entered = false) => {
            triggeredKey = pageKey;
            setPreload(false);
            stopAutoWatch();
            if (entered && !webFull) applyWebFullscreen(true, { scrollTop: true });
          };

          const attempt = () => {
            if (destroyed || !isWatchPage() || ctx.GM?.getValue?.(YT_AUTO_WEBFS_KEY, true) === false) {
              setPreload(false);
              stopAutoWatch();
              return false;
            }
            if (pageKeyOf() !== pageKey) {
              setPreload(false);
              stopAutoWatch();
              return false;
            }
            if (isNativeFullscreen()) {
              finish(false);
              return true;
            }
            attachTheaterObserver();
            const flexy = ctx.query?.('ytd-watch-flexy, ytd-watch-grid');
            if (flexy?.hasAttribute?.('theater')) {
              finish(true);
              return true;
            }
            const now = Date.now();
            const btn = ctx.query?.('button.ytp-size-button');
            const hasBox = !!(btn && (btn.offsetWidth > 0 || btn.getBoundingClientRect?.().width > 0));
            if (flexy && btn && (hasBox || now - startAt >= 150) && clicks < 4 && now - lastClickAt >= RETRY_GAP_MS) {
              clicks++;
              lastClickAt = now;
              try { btn.click(); } catch {}
              if (flexy.hasAttribute('theater')) {
                finish(true);
                return true;
              }
            }
            if (now - startAt >= MAX_WAIT_MS || clicks >= 4) {
              finish(false);
              return true;
            }
            return false;
          };

          const schedulePoll = (delay = 40) => {
            if (autoTimer) clearTimeout(autoTimer);
            autoTimer = setTimeout(() => {
              autoTimer = null;
              if (!attempt()) schedulePoll(clicks > 0 ? 60 : 80);
            }, delay);
            autoTimer?.unref?.();
          };

          const MO = ctx.win?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
          if (MO && ctx.doc?.documentElement) {
            try {
              autoObs = new MO(() => { attempt(); });
              autoObs.observe(ctx.doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['theater'] });
            } catch {}
          }

          if (!attempt()) schedulePoll(40);
        };

        // On YouTube Shorts, observe active reel switch so activeVideo switches immediately
        // when scrolling between reels (observe only the Shorts container when present, avoiding whole-document subtree cost).
        const onReelChange = () => {
          ctx.checkUrlChange?.();
          ctx.bus.emit('resolveVideoSession');
        };
        let reelObs = null;
        let reelTimer = 0;
        const attachReelObserver = () => {
          const target = ctx.query('ytd-shorts, #shorts-inner-container');
          if (!target || reelObs) return false;
          const MO = ctx.win.MutationObserver || MutationObserver;
          reelObs = new MO(list => {
            if (list.some(m => m.attributeName === 'is-active' && String(m.target?.tagName || '').toLowerCase() === 'ytd-reel-video-renderer')) {
              clearTimeout(reelTimer);
              reelTimer = setTimeout(onReelChange, 30);
            }
          });
          reelObs.observe(target, { attributes: true, attributeFilter: ['is-active'], subtree: true });
          cleanups.push(() => { clearTimeout(reelTimer); reelObs?.disconnect?.(); reelObs = null; });
          return true;
        };

        syncRoute = () => {
          if (destroyed) return;
          const curKey = pageKeyOf();
          if (curKey !== lastRouteKey) {
            lastRouteKey = curKey;
            triggeredKey = '';
          }
          if (!isWatchPage()) {
            setPreload(false);
            stopAutoWatch();
            if (webFull) applyWebFullscreen(false);
            if (isShortsPage()) attachReelObserver();
            return;
          }
          scheduleAutoEnter(false);
        };

        if (ctx.win?.addEventListener) {
          const onYtNav = () => {
            onReelChange();
            syncRoute();
          };
          ctx.win.addEventListener('yt-navigate-finish', onYtNav, true);
          cleanups.push(() => ctx.win.removeEventListener('yt-navigate-finish', onYtNav, true));
        }
        const offUrl = ctx.bus.on('urlchange', syncRoute);
        const offToggle = ctx.bus.on('youtubeAutoWebFullscreen', () => scheduleAutoEnter(true));
        const offScrollToggle = ctx.bus.on('youtubeScrollWebFullscreen', () => {
          if (!isScrollEnabled()) setPreload(false);
          if (webFull) {
            syncScrollClasses();
            try { ctx.win?.dispatchEvent?.(new ctx.win.Event('resize')); } catch {}
          }
        });
        cleanups.push(offUrl, offToggle, offScrollToggle);

        if (isShortsPage()) attachReelObserver();
        else scheduleAutoEnter(false);

        const timer = polling(ctx.doc, () => { attachTheaterObserver(); }, 'ytd-watch-flexy, ytd-watch-grid');
        return () => {
          destroyed = true;
          setPreload(false);
          stopAutoWatch();
          offSwitch();
          clearInterval(timer);
          for (const fn of cleanups.splice(0)) {
            try { fn(); } catch {}
          }
          if (webFull) applyWebFullscreen(false);
        };
      }
    };
  };

  return { createYoutubeAdapter };
})();

// === adapters/index.js ===
const mod_adapters_index = (() => {
  const { createBaiduAdapter } = mod_adapters_baidu;
  const { createBilibiliAdapter } = mod_adapters_bilibili;
  const { createCctvAdapter } = mod_adapters_cctv;
  const { createDouyinAdapter } = mod_adapters_douyin;
  const { createIqiyiAdapter } = mod_adapters_iqiyi;
  const { createSimpleAdapters } = mod_adapters_simple;
  const { createTencentAdapter } = mod_adapters_tencent;
  const { createTiktokAdapter } = mod_adapters_tiktok;
  const { createXAdapter } = mod_adapters_x_twitter;
  const { createYoukuAdapter } = mod_adapters_youku;
  const { createYoutubeAdapter } = mod_adapters_youtube;

  class AdapterRegistry {
    constructor(ctx, actions) {
      this.ctx = ctx;
      this.actions = actions;
      this.cleanups = [];
      const [vod115] = createSimpleAdapters(ctx);
      this.adapters = [
        createYoukuAdapter(ctx),
        createYoutubeAdapter(ctx),
        createBilibiliAdapter(ctx),
        createDouyinAdapter(ctx),
        createTiktokAdapter(ctx),
        createXAdapter(ctx),
        createTencentAdapter(ctx),
        vod115,
        createIqiyiAdapter(ctx),
        createBaiduAdapter(ctx),
        createCctvAdapter(ctx)
      ];
    }

    resolve() {
      return this.adapters.find(a => {
        try { return a.match(this.ctx); } catch { return false; }
      }) || null;
    }

    apply() {
      const adapter = this.resolve();
      this.ctx.activeAdapter = adapter;
      if (adapter) {
        this.ctx.debug('site adapter activated:', adapter.id);
        this.ctx.mergeConfig({
          selectors: adapter.selectors || {},
          controls: adapter.controls || {},
          flags: adapter.flags || {}
        });
        this.actions.applyHotkeys(adapter.hotkeys);
        const cleanup = adapter.setup?.(this.ctx, this.actions);
        if (typeof cleanup === 'function') this.cleanups.push(cleanup);
      }
      return adapter;
    }

    destroy() {
      for (const fn of this.cleanups.splice(0)) {
        try { fn(); } catch {}
      }
    }
  }

  return { AdapterRegistry };
})();

// === core/i18n.js ===
const mod_core_i18n = (() => {
  const mapPrefixed = (prefix, obj) => {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = prefix + v;
    return out;
  };

  const buildDigitActions = (labelTpl, descTpl) => {
    const out = {};
    for (let i = 0; i < 10; i++) {
      out[`seekPercent${i}`] = { label: labelTpl.replace('%s', i), desc: descTpl.replace('%s', i) };
    }
    return out;
  };

  const DICT = {
    zh: {
      consoleInit: '%c脚本 [%s] 初始化成功！',
      cacheConfirm: '缓冲模式确认：点击确认将全部缓冲，点击取消不执行操作。缓冲时再按 Shift+M 可取消。',
      cantOpenPIP: '无法进入画中画模式! 错误:\n',
      cantExitPIP: '无法退出画中画模式! 错误:\n',
      speedRate: '播放速度: ',
      settingsTitle: 'HTML5 视频增强高级设置',
      settingsSubtitle: '播放、按键与快捷键都在这里',
      menuSettings: '设置',
      rememberVolume: '自动记忆音量',
      rememberRate: '按站点记忆倍速',
      rememberRateHint: '自动记住每个站点上次使用的播放速度，下次打开该站点视频时自动恢复。',
      autoBilibiliWebFullscreen: '哔哩哔哩自动开启网页全屏',
      autoBilibiliWebFullscreenHint: '打开 B 站视频页时自动开启网页全屏',
      bilibiliWebFullscreenScroll: '哔哩哔哩网页全屏下滑看评论',
      bilibiliWebFullscreenScrollHint: 'B 站网页全屏下将右侧内容移至播放器下方，并支持下滑观看评论区',
      autoYoutubeWebFullscreen: 'YouTube 自动开启网页全屏',
      autoYoutubeWebFullscreenHint: '打开 YouTube 视频页时自动进入网页全屏',
      youtubeWebFullscreenScroll: 'YouTube 网页全屏下滑看评论',
      youtubeWebFullscreenScrollHint: 'YouTube 网页全屏下将顶部栏移至播放器下方，并支持下滑观看评论区',
      defaultRateLabel: '默认播放速度：',
      defaultRateHint: '未记忆倍速的站点从这个速度开始，Z 键也会切回这个速度。',
      settingsPlayback: '播放',
      settingsWebFullscreen: '站点网页全屏',
      settingsSpeedRules: '自定义倍速按键',
      speedRuleAdd: '+ 添加倍速',
      seekRuleAdd: '+ 添加跳转',
      speedRuleLabelPrefix: '倍速',
      seekRuleLabelPrefix: '跳转至',
      speedRuleRateLabel: '目标倍速',
      speedRuleDelete: '删除',
      speedRuleActionLabel: '倍速 (%sx)',
      speedRuleActionDesc: '短按切换 %sx（再按恢复），长按临时 %sx（松开恢复）',
      seekRulePercentLabel: '目标进度 (%)',
      seekRuleActionLabel: '跳转进度 (%s%)',
      seekRuleActionDesc: '跳转到视频进度 %s%',
      settingsControls: '按键与快进',
      settingsDigits: '数字键跳转百分比',
      longPressRateLabel: '长按倍速目标速度：',
      volumeStepLabel: '音量调整跨度（百分比）：',
      volumeLimitLabel: '音量上限：',
      volumeLimitHint: '可设 100%–300%：超过 100% 的部分用 WebAudio 增益放大，默认 100% 与原生行为一致；跨域且未开启 CORS 的视频源无法增强。',
      seekSecondsLabel: '普通快进/快退秒数：',
      seekLargeSecondsLabel: 'Shift 组合快进/快退秒数：',
      longPressSpeedRate: '长按倍速：',
      longPressAutoplay: '（已自动播放）',
      play: '播放',
      pause: '暂停',
      forward: '快进 %ss',
      rewind: '快退 %ss',
      volume: '音量: %s%',
      muted: '已静音',
      unmuted: '已恢复声音',
      ...mapPrefixed('音量: %s%', {
        volumeBoost: '（增强）',
        volumeBoostBlocked: '（该视频源不允许增强）',
        volumeBoostCrossOrigin: '：跨域源未开 CORS，浏览器会静音，不能增强',
        volumeBoostUnsupported: '：当前浏览器不支持 WebAudio 增强',
        volumeBoostGraphFailed: '：播放器已占用音频（如音量平衡），关掉后刷新再试',
        volumeBoostContextFailed: '：本页音频上下文已达浏览器上限，刷新后再试'
      }),
      ...mapPrefixed('当前视频：', {
        volumeBoostDiagNone: '未检测到可增强的视频',
        volumeBoostDiagReady: '可增强（音源允许）',
        volumeBoostDiagActive: '增强中',
        volumeBoostDiagPending: '等待页面交互后开始增强',
        volumeBoostDiagCrossOrigin: '跨域直链且未开 CORS，浏览器会静音，无法增强',
        volumeBoostDiagOwned: '音频已被站点播放器或其它脚本占用',
        volumeBoostDiagContext: '本页音频上下文已达上限，刷新后再试',
        volumeBoostDiagUnsupported: '当前浏览器不支持 WebAudio 增强'
      }),
      seekPercent: '跳转到视频进度：%s%',
      fullscreen: '进入全屏',
      exitFullscreen: '退出全屏',
      webFullscreen: '进入网页全屏',
      exitWebFullscreen: '退出网页全屏',
      prevFrame: '上一帧',
      nextFrame: '下一帧',
      rotateLeft: '向左旋转 %s°',
      rotateRight: '向右旋转 %s°',
      rotateReset: '画面已恢复正向',
      rotateUnavailable: '当前画中画模式下无法旋转画面',
      screenshot: '截图已保存并开始下载',
      screenshotFailed: '截图失败，请稍后重试',
      screenshotNotReady: '截图失败：视频画面尚未就绪',
      screenshotCors: '截图失败：该站点跨域视频未开放画面读取权限',
      screenshotDrm: '截图失败：受 DRM 保护的视频无法截图',
      pipEnter: '进入画中画模式',
      pipExit: '退出画中画模式',
      cacheStart: '开启强制完全缓存...',
      cacheEnd: '已退出完全缓存模式',
      nextMV: '正在跳转下一集...',
      speedReset: '恢复倍速：%sx',
      tabSettings: '功能设置',
      tabHotkeys: '快捷键设置',
      hotkeyEnabled: '启用',
      hotkeyShortcut: '当前快捷键',
      hotkeyAction: '功能',
      hotkeyOperation: '操作',
      hotkeyReset: '恢复默认',
      hotkeyResetAll: '恢复全部默认',
      hotkeyCancel: '取消',
      hotkeyAddShortcut: '添加',
      hotkeyAddShortcutTitle: '支持任意键盘按键或鼠标按键的短按、双击与长按',
      hotkeyRemoveShortcut: '删除该快捷键',
      hotkeyHoldBadge: '长按',
      hotkeyDblBadge: '双击',
      hotkeyTapBadge: '短按',
      hotkeyMouseUnsupported: '该鼠标按键不可用，请换一个。',
      hotkeySearchPlaceholder: '搜索快捷键、功能或按键…',
      hotkeySearchLabel: '搜索快捷键',
      hotkeySearchResult: '匹配 %s 项',
      hotkeySearchEmpty: '没有匹配的快捷键',
      hotkeyPageSize: '每页',
      hotkeyPageSizeLabel: '每页显示数量',
      hotkeyPreviousPage: '上一页',
      hotkeyNextPage: '下一页',
      digitSeekPercentLabel: '数字键 %s 跳转百分比：',
      digitSeekPercentHint: '数字键 0–9 的跳转百分比（默认 0%–90%）：',
      hotkeyHint: '点“+”后短按按键/鼠标可绑定短按，快速连按两次可绑定双击，按住约 0.45 秒不放可绑定长按。同一功能支持多个快捷键，点 × 删除。',
      hotkeyRecording: '请按键/点击：短按、连按两次设双击，或按住约0.45秒设长按…',
      hotkeyRecordingTapOrHold: '%s（松开可短按/双击，按住设长按…）',
      hotkeyRecordingHoldReady: '%s [长按]（松开完成设置）',
      hotkeyRecordingDblWait: '再按一次 %s 绑定双击，稍候则绑定短按…',
      hotkeyRecordingDblReady: '%s [双击]（松开完成设置）',
      hotkeyRecordingDblConflictPending: '%s 短按已被占用，再按一次设双击或按住设长按…',
      hotkeyRecordingLeftAny: '单击、双击，或按住左键设长按…',
      hotkeyHoldPromptOnTapConflict: '%s 短按已被占用，再按一次设双击或继续按住设长按…',
      hotkeyRecordingDoubleClick: '再点左键绑定双击…',
      hotkeyLeftClickPending: '再点左键绑定“双击鼠标左键”，稍候则绑定单击…',
      hotkeyRecordingCancel: '点击取消本行快捷键设置',
      hotkeyRelease: '松开按键完成设置',
      hotkeyCaptureInProgress: '请先完成当前快捷键设置，或点击取消。',
      hotkeyCaptureCancelled: '已取消快捷键设置。',
      hotkeySaved: '快捷键已更新。',
      hotkeyConflict: '快捷键已被其他功能占用，请换一个。',
      hotkeyInvalid: '无法识别该按键，请重新按下。',
      hotkeyDisabled: '已关闭',
      hotkeyUnassigned: '未分配',
      hotkeyActions: {
        resetRate: { label: '重置 / 恢复播放速度', desc: '在当前速度与默认速度间切换' },
        decreaseRate: { label: '降低播放速度', desc: '播放速度减少 0.1x' },
        increaseRate: { label: '提高播放速度', desc: '播放速度增加 0.1x' },
        volumeDown: { label: '降低音量', desc: '按设定跨度降低音量' },
        volumeUp: { label: '提高音量', desc: '按设定跨度提高音量（最高至上限）' },
        mute: { label: '静音 / 恢复声音', desc: '切换视频静音状态' },
        seekBack: { label: '快退', desc: '向后跳转自定义秒数' },
        seekBackLarge: { label: '组合键快退', desc: '向后大幅跳转自定义秒数' },
        seekForward: { label: '快进', desc: '向前跳转自定义秒数' },
        holdSpeed: { label: '长按倍速', desc: '按住临时加速，松开恢复（暂停时自动播放）' },
        seekForwardLarge: { label: '组合键快进', desc: '向前大幅跳转自定义秒数' },
        ...buildDigitActions('数字键 %s 跳转', '跳转到数字键 %s 对应的进度百分比'),
        previousFrame: { label: '上一帧', desc: '后退一帧并暂停' },
        nextFrame: { label: '下一帧', desc: '前进一帧并暂停' },
        rotateLeft: { label: '向左旋转画面', desc: '每次逆时针旋转 90°' },
        rotateRight: { label: '向右旋转画面', desc: '每次顺时针旋转 90°' },
        rotateReset: { label: '恢复画面方向', desc: '将视频画面转回正向' },
        playPause: { label: '播放 / 暂停', desc: '切换视频播放状态' },
        fullscreen: { label: '切换全屏', desc: '进入或退出浏览器全屏' },
        webFullscreen: { label: '切换网页全屏', desc: '进入或退出网页全屏' },
        exitFullscreen: { label: '退出全屏', desc: '退出全屏或网页全屏' },
        pip: { label: '画中画', desc: '进入或退出画中画窗口' },
        screenshot: { label: '截图', desc: '保存当前视频帧为图片' },
        cache: { label: '完全缓存', desc: '开启或退出强制完全缓存' },
        next: { label: '播放下一个', desc: '播放下一集或下一个视频' }
      }
    },
    en: {
      consoleInit: '%cScript [%s] initialized successfully!',
      cacheConfirm: 'Caching mode: OK buffers completely, Cancel does nothing. Press Shift+M again to cancel while caching.',
      cantOpenPIP: 'Cannot enter Picture-in-Picture! Error:\n',
      cantExitPIP: 'Cannot exit Picture-in-Picture! Error:\n',
      speedRate: 'Playback Speed: ',
      settingsTitle: 'HTML5 Video Enhancer Panel',
      settingsSubtitle: 'Playback, keys and shortcuts in one place',
      menuSettings: 'Settings & Shortcuts',
      rememberVolume: 'Remember Volume',
      rememberRate: 'Remember Speed Per Site',
      rememberRateHint: 'Automatically remember the last playback speed for each site and restore it next time.',
      autoBilibiliWebFullscreen: 'Bilibili Auto Web Fullscreen',
      autoBilibiliWebFullscreenHint: 'Automatically enter web fullscreen on Bilibili video pages.',
      bilibiliWebFullscreenScroll: 'Bilibili Web Fullscreen Scrollable Comments',
      bilibiliWebFullscreenScrollHint: 'Move the right sidebar below the player and unlock scrolling for comments in Bilibili web fullscreen.',
      autoYoutubeWebFullscreen: 'YouTube Auto Web Fullscreen',
      autoYoutubeWebFullscreenHint: 'Automatically enter web fullscreen on YouTube watch pages.',
      youtubeWebFullscreenScroll: 'YouTube Web Fullscreen Scrollable Comments',
      youtubeWebFullscreenScrollHint: 'Move the top bar below the player and unlock scrolling for comments in YouTube web fullscreen.',
      defaultRateLabel: 'Default playback speed:',
      defaultRateHint: 'Used when a site has no remembered speed, and the Z shortcut switches back to it.',
      settingsPlayback: 'Playback',
      settingsWebFullscreen: 'Site Web Fullscreen',
      speedRuleAdd: '+ Add Speed',
      seekRuleAdd: '+ Add Seek',
      speedRuleLabelPrefix: 'Speed',
      seekRuleLabelPrefix: 'Seek to',
      speedRuleRateLabel: 'Target speed',
      speedRuleDelete: 'Delete',
      speedRuleActionLabel: 'Speed (%sx)',
      speedRuleActionDesc: 'Tap to toggle %sx (press again to restore); hold for temporary %sx',
      seekRulePercentLabel: 'Target progress (%)',
      seekRuleActionLabel: 'Seek to %s%',
      seekRuleActionDesc: 'Jump to %s% of video duration',
      settingsControls: 'Keys & seeking',
      settingsDigits: 'Digit seek percentages',
      longPressRateLabel: 'Hold-to-speed rate:',
      volumeStepLabel: 'Volume adjustment step (%):',
      volumeLimitLabel: 'Volume ceiling:',
      volumeLimitHint: '100%–300%: anything above 100% is amplified with a WebAudio gain node; the default 100% behaves exactly like the native element. Cross-origin media without CORS cannot be boosted.',
      seekSecondsLabel: 'Normal seek seconds:',
      seekLargeSecondsLabel: 'Shift-combination seek seconds:',
      longPressSpeedRate: 'Long-press Speed: ',
      longPressAutoplay: ' (auto-playing)',
      play: 'Play',
      pause: 'Pause',
      forward: 'Forward %ss',
      rewind: 'Rewind %ss',
      volume: 'Volume: %s%',
      muted: 'Muted',
      unmuted: 'Unmuted',
      ...mapPrefixed('Volume: %s%', {
        volumeBoost: ' (boosted)',
        volumeBoostBlocked: ' (this source cannot be boosted)',
        volumeBoostCrossOrigin: ': cross-origin source without CORS would be silenced',
        volumeBoostUnsupported: ': this browser cannot boost audio',
        volumeBoostGraphFailed: ': the player owns the audio (e.g. loudness leveling), disable it and reload',
        volumeBoostContextFailed: ": this page hit the browser's audio-context limit, reload and try again"
      }),
      ...mapPrefixed('Current video: ', {
        volumeBoostDiagNone: 'none detected',
        volumeBoostDiagReady: 'boostable',
        volumeBoostDiagActive: 'boosted',
        volumeBoostDiagPending: 'waiting for the first interaction',
        volumeBoostDiagCrossOrigin: 'cross-origin direct source without CORS, it would be silenced',
        volumeBoostDiagOwned: 'audio owned by the site player or another extension',
        volumeBoostDiagContext: "this page hit the browser's audio-context limit",
        volumeBoostDiagUnsupported: 'this browser cannot boost audio'
      }),
      seekPercent: 'Seek to %s% of the video',
      fullscreen: 'Full Screen',
      exitFullscreen: 'Exit Full Screen',
      webFullscreen: 'Web Full Screen',
      exitWebFullscreen: 'Exit Web Full Screen',
      prevFrame: 'Previous Frame',
      nextFrame: 'Next Frame',
      rotateLeft: 'Rotate Left %s°',
      rotateRight: 'Rotate Right %s°',
      rotateReset: 'Rotation Reset',
      rotateUnavailable: 'Cannot rotate while in picture-in-picture',
      screenshot: 'Screenshot Saved & Downloading',
      screenshotFailed: 'Screenshot failed',
      screenshotNotReady: 'Screenshot failed: video frame is not ready',
      screenshotCors: 'Screenshot failed: cross-origin video blocks canvas capture',
      screenshotDrm: 'Screenshot failed: DRM-protected video cannot be captured',
      pipEnter: 'Entered Picture-in-Picture',
      pipExit: 'Exited Picture-in-Picture',
      cacheStart: 'Forcing full cache...',
      cacheEnd: 'Exited full cache mode',
      nextMV: 'Loading next episode...',
      speedReset: 'Restore Rate: %sx',
      tabSettings: 'Settings',
      tabHotkeys: 'Shortcuts',
      hotkeyEnabled: 'Enabled',
      hotkeyShortcut: 'Current shortcut',
      hotkeyAction: 'Action',
      hotkeyOperation: 'Actions',
      hotkeyReset: 'Reset',
      hotkeyResetAll: 'Reset all defaults',
      hotkeyCancel: 'Cancel',
      hotkeyAddShortcut: 'Add',
      hotkeyAddShortcutTitle: 'Bind tap, double-press, or hold for any keyboard key or mouse button',
      hotkeyRemoveShortcut: 'Remove this shortcut',
      hotkeyHoldBadge: 'Hold',
      hotkeyDblBadge: 'Double',
      hotkeyTapBadge: 'Tap',
      hotkeyMouseUnsupported: 'That mouse button is unavailable. Try another one.',
      hotkeySearchPlaceholder: 'Search shortcuts, actions, or keys…',
      hotkeySearchLabel: 'Search shortcuts',
      hotkeySearchResult: '%s matching actions',
      hotkeySearchEmpty: 'No matching shortcuts',
      hotkeyPageSize: 'Per page',
      hotkeyPageSizeLabel: 'Rows per page',
      hotkeyPreviousPage: 'Previous',
      hotkeyNextPage: 'Next',
      digitSeekPercentLabel: 'Digit %s seek percentage:',
      digitSeekPercentHint: 'Digit 0–9 seek percentages (0%–90% by default):',
      hotkeyHint: 'Click + then tap for tap, double-press/click for double, or hold ~0.45s for hold on any key or mouse button. Click × to remove.',
      hotkeyRecording: 'Press/click: tap, double-press, or hold ~0.45s…',
      hotkeyRecordingTapOrHold: '%s (release for tap/double, keep holding for hold…)',
      hotkeyRecordingHoldReady: '%s [Hold] (release to save)',
      hotkeyRecordingDblWait: 'Press %s again for double, or wait for tap…',
      hotkeyRecordingDblReady: '%s [Double] (release to save)',
      hotkeyRecordingDblConflictPending: '%s tap is in use; press again for double or hold for hold…',
      hotkeyRecordingLeftAny: 'Click, double-click, or hold left mouse button…',
      hotkeyHoldPromptOnTapConflict: '%s tap is in use; press again for double or hold for hold…',
      hotkeyRecordingDoubleClick: 'Click left again for 2×…',
      hotkeyLeftClickPending: 'Click left again for Double-Click Left, or wait for Single Left…',
      hotkeyRecordingCancel: 'Cancel this shortcut setup',
      hotkeyRelease: 'Release to finish',
      hotkeyCaptureInProgress: 'Finish the current shortcut setup or click Cancel first.',
      hotkeyCaptureCancelled: 'Shortcut setup cancelled.',
      hotkeySaved: 'Shortcut updated.',
      hotkeyConflict: 'That shortcut is already in use. Choose another one.',
      hotkeyInvalid: 'This key cannot be recognized. Press another key.',
      hotkeyDisabled: 'Disabled',
      hotkeyUnassigned: 'Unassigned',
      hotkeyActions: {
        resetRate: { label: 'Reset / restore speed', desc: 'Toggle between current and default speed' },
        decreaseRate: { label: 'Decrease playback speed', desc: 'Decrease speed by 0.1x' },
        increaseRate: { label: 'Increase playback speed', desc: 'Increase speed by 0.1x' },
        volumeDown: { label: 'Decrease volume', desc: 'Decrease volume by configured step' },
        volumeUp: { label: 'Increase volume', desc: 'Increase volume up to the ceiling' },
        mute: { label: 'Mute / unmute', desc: 'Toggle video mute state' },
        seekBack: { label: 'Rewind', desc: 'Jump back by configured seconds' },
        seekBackLarge: { label: 'Large rewind', desc: 'Jump back by large seek seconds' },
        seekForward: { label: 'Forward', desc: 'Jump forward by configured seconds' },
        holdSpeed: { label: 'Hold to speed up', desc: 'Hold to speed up, release to restore' },
        seekForwardLarge: { label: 'Large forward', desc: 'Jump forward by large seek seconds' },
        ...buildDigitActions('Digit %s seek', 'Seek to digit %s custom percentage'),
        previousFrame: { label: 'Previous frame', desc: 'Step back one frame and pause' },
        nextFrame: { label: 'Next frame', desc: 'Step forward one frame and pause' },
        rotateLeft: { label: 'Rotate left', desc: 'Rotate 90° counter-clockwise' },
        rotateRight: { label: 'Rotate right', desc: 'Rotate 90° clockwise' },
        rotateReset: { label: 'Reset rotation', desc: 'Restore upright orientation' },
        playPause: { label: 'Play / pause', desc: 'Toggle video playback' },
        fullscreen: { label: 'Toggle fullscreen', desc: 'Enter or exit browser fullscreen' },
        webFullscreen: { label: 'Toggle web fullscreen', desc: 'Enter or exit web fullscreen' },
        exitFullscreen: { label: 'Exit fullscreen', desc: 'Exit fullscreen or web fullscreen' },
        pip: { label: 'Picture-in-picture', desc: 'Toggle floating video window' },
        screenshot: { label: 'Screenshot', desc: 'Save current video frame' },
        cache: { label: 'Full cache', desc: 'Toggle forced full caching' },
        next: { label: 'Play next', desc: 'Play next episode or video' }
      }
    }
  };

   const detectLanguage = (nav = typeof navigator !== 'undefined' ? navigator : null) =>
    String(nav?.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';

   const getMessages = (lang = detectLanguage()) => DICT[lang] || DICT.en;

  return { detectLanguage, getMessages };
})();

// === core/context.js ===
const mod_core_context = (() => {
  const { getMainDomain, isCloudflareChallengeDocument, q, qa } = mod_core_dom;
  const { detectLanguage, getMessages } = mod_core_i18n;

  class EventBus {
    constructor() {
      this.events = new Map();
    }

    on(event, cb) {
      let set = this.events.get(event);
      if (!set) this.events.set(event, (set = new Set()));
      set.add(cb);
      return () => set.delete(cb);
    }

    off(event, cb) {
      this.events.get(event)?.delete(cb);
    }

    emit(event, ...args) {
      for (const cb of this.events.get(event) || []) {
        try {
          cb(...args);
        } catch (err) {
          console.error('[H5VE] event handler failed:', event, err);
        }
      }
    }
  }

   class RuntimeContext {
    constructor(env = {}) {
      const win = env.win || (typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window);
      this.win = win;
      this.doc = env.doc || document;
      this.loc = env.loc || location;
      this.lang = env.lang || detectLanguage(env.navigator || win?.navigator);
      this.MSG = env.MSG || getMessages(this.lang);
      this.bus = new EventBus();
      this.host = this.loc.hostname || '';
      this.path = this.loc.pathname || '';
      this.domain = getMainDomain(this.host);
      this.isTop = this.win.top === this.win.self;
      this.GM = env.GM || this.createGmApi();
      this.DEBUG = !!this.GM.getValue('debug', false);
      this.config = {
        isLive: false,
        isNumURL: /[_\W]\d+(\/|\.[a-z]{3,8})?$/.test(this.path),
        smartVideo: true,
        selectors: {},
        controls: {},
        flags: {}
      };
      this.activeAdapter = null;
      this.currentSession = null;
      this.hotkeyCaptureActive = false;
      this.shadowRoots = new Set();
      this._pageRotation = null;
      this._lastHref = String(this.loc.href || '');
      this._urlWatching = false;
      this._onUrl = () => this.checkUrlChange();
    }

    createGmApi() {
      const doc = this.doc;
      const win = this.win;
      return {
        addStyle(css) {
          try {
            if (typeof GM_addStyle === 'function') return GM_addStyle(css);
          } catch {}
          const style = doc.createElement('style');
          style.textContent = css;
          (doc.head || doc.documentElement)?.appendChild(style);
          return style;
        },
        getValue(key, fallback) {
          try {
            if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
          } catch {}
          try {
            const storage = win?.localStorage || doc?.defaultView?.localStorage || (typeof localStorage !== 'undefined' ? localStorage : null);
            const raw = storage?.getItem?.(`h5ve:${key}`);
            return raw == null ? fallback : JSON.parse(raw);
          } catch {
            return fallback;
          }
        },
        setValue(key, value) {
          try {
            if (typeof GM_setValue === 'function') return GM_setValue(key, value) !== false;
          } catch {}
          try {
            const storage = win?.localStorage || doc?.defaultView?.localStorage || (typeof localStorage !== 'undefined' ? localStorage : null);
            if (!storage?.setItem) return false;
            const storageKey = `h5ve:${key}`;
            const serialized = JSON.stringify(value);
            storage.setItem(storageKey, serialized);
            if (typeof storage.getItem === 'function' && storage.getItem(storageKey) !== serialized) return false;
            return true;
          } catch {
            return false;
          }
        },
        registerMenuCommand(label, cb) {
          try {
            if (typeof GM_registerMenuCommand === 'function') return GM_registerMenuCommand(label, cb);
          } catch {}
        },
        xhr(details) {
          try {
            if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest(details);
          } catch {}
          const fetchFn = typeof win?.fetch === 'function'
            ? win.fetch
            : (typeof doc?.defaultView?.fetch === 'function'
              ? doc.defaultView.fetch
              : (typeof fetch === 'function' ? fetch : null));
          if (typeof fetchFn !== 'function') {
            const error = new Error('fetch unavailable');
            details.onerror?.(error);
            return null;
          }
          const controller = typeof AbortController === 'function' ? new AbortController() : null;
          let timedOut = false;
          let settled = false;
          const timeout = Number(details.timeout);
          const timer = controller && Number.isFinite(timeout) && timeout > 0
            ? setTimeout(() => { timedOut = true; controller.abort(); }, timeout)
            : null;
          const headers = details.headers && typeof details.headers === 'object' ? details.headers : undefined;
          const request = fetchFn.call(win || doc?.defaultView || globalThis, details.url, {
            method: details.method || 'GET',
            headers,
            body: details.body,
            signal: controller?.signal
          }).then(async res => {
            const responseType = String(details.responseType || '').toLowerCase();
            let body;
            let responseText = '';
            if (responseType === 'json') {
              body = await res.json();
              responseText = JSON.stringify(body);
            } else if (responseType === 'arraybuffer') {
              body = await res.arrayBuffer();
            } else if (responseType === 'blob') {
              body = await res.blob();
            } else {
              body = await res.text();
              responseText = body;
            }
            const responseHeaders = [];
            res.headers?.forEach?.((value, name) => responseHeaders.push(`${name}: ${value}`));
            settled = true;
            details.onload?.({
              status: res.status,
              statusText: res.statusText,
              response: body,
              responseText,
              responseHeaders: responseHeaders.join('\r\n')
            });
            return body;
          }).catch(err => {
            if (settled) return undefined;
            settled = true;
            if (timedOut) details.ontimeout?.();
            else details.onerror?.(err);
            return undefined;
          }).finally(() => {
            if (timer) clearTimeout(timer);
          });
          return request;
        }
      };
    }

    mergeConfig(partial = {}) {
      for (const group of ['selectors', 'controls', 'flags']) {
        if (partial[group]) Object.assign(this.config[group], partial[group]);
      }
      for (const [k, v] of Object.entries(partial)) {
        if (k !== 'selectors' && k !== 'controls' && k !== 'flags') this.config[k] = v;
      }
    }

    debug(...args) {
      if (this.DEBUG) console.log('%c[H5视频增强调试]', 'color:#ff9500; font-weight:bold;', ...args);
    }

    logInit() {
      if (!this.DEBUG) return;
      const name = (typeof GM_info !== 'undefined' && GM_info?.script?.name) || 'HTML5视频增强';
      console.log(this.MSG.consoleInit, 'color:#00bfff; font-weight:bold;', name);
    }

    addStyle(css) {
      return this.GM.addStyle(css);
    }

    loadScript(url) {
      return new Promise((resolve, reject) => {
        this.debug('loadScript:', url);
        const s = this.doc.createElement('script');
        s.src = url;
        s.onload = () => resolve();
        s.onerror = reject;
        (this.doc.head || this.doc.documentElement)?.appendChild(s);
      });
    }

    query(sel, parent) {
      return sel ? q(this.doc, sel, parent) : null;
    }

    queryAll(sel, parent) {
      return sel ? qa(this.doc, sel, parent) : [];
    }

    isVerificationPage() {
      return isCloudflareChallengeDocument(this.doc, this.loc);
    }

    checkUrlChange() {
      const href = String(this.loc.href || '');
      if (!href || href === this._lastHref) return false;
      const previous = this._lastHref;
      this._lastHref = href;
      this._pageRotation = null;
      this.host = this.loc.hostname || '';
      this.path = this.loc.pathname || '';
      this.domain = getMainDomain(this.host);
      this.config.isNumURL = /[_\W]\d+(\/|\.[a-z]{3,8})?$/.test(this.path);
      this.bus.emit('urlchange', { previous, current: href });
      return true;
    }

    startUrlWatcher() {
      if (this._urlWatching) return;
      this._urlWatching = true;
      this.win.addEventListener('popstate', this._onUrl, true);
      this.win.addEventListener('hashchange', this._onUrl, true);
    }

    stopUrlWatcher() {
      if (!this._urlWatching) return;
      this._urlWatching = false;
      this.win.removeEventListener('popstate', this._onUrl, true);
      this.win.removeEventListener('hashchange', this._onUrl, true);
    }
  }

  return { RuntimeContext };
})();

// === core/popup-guard.js ===
const mod_core_popup_guard = (() => {
  const { closest, containsDeep, eventPath, getMainDomain, stopEvent } = mod_core_dom;
  const { BUILTIN_SHELL_SELECTOR, isVideoRendered } = mod_core_player_detect;

  const POPUP_GUARD_WINDOW = 1200;
  const PLAYER_HINT_RE = /(?:^|[\s_-])(player|vidstack|video[-_]?(?:shell|box|wrap|wrapper|container|stage|area)|vjs|jwplayer|plyr|fluid|dplayer|xgplayer|artplayer)(?:$|[\s_-])/i;
  const SAFE_ACTION_TEXT_RE = /download|login|sign\s*in|sign\s*up|register|share|save|bookmark|comment|subscribe|下载|登录|注册|分享|收藏|评论/i;

  const parseUrl = (raw, base) => {
    try { return new URL(String(raw || ''), base); } catch { return null; }
  };

  const isCrossDomainPopup = (rawUrl, ctx) => {
    const s = String(rawUrl || '').trim();
    if (!s || /^about:blank$/i.test(s)) return true;
    if (/^javascript:/i.test(s)) return false;
    const u = parseUrl(s, ctx.loc?.href);
    if (!u || !/^https?:$/i.test(u.protocol)) return false;
    const targetDomain = getMainDomain(u.hostname);
    return !!targetDomain && !!ctx.domain && targetDomain !== ctx.domain;
  };

  const isTransparentHijackLink = (anchor, ctx) => {
    if (!anchor || String(anchor.tagName || '').toUpperCase() !== 'A') return false;
    const href = anchor.getAttribute?.('href') || anchor.href || '';
    if (!href || !isCrossDomainPopup(href, ctx)) return false;
    const target = String(anchor.getAttribute?.('target') || anchor.target || '').toLowerCase();
    if (target && target !== '_blank' && target !== '_top') return false;
    // Never block legitimate visible text links.
    const text = String(anchor.textContent || '').trim();
    if (text.length > 0) return false;
    const ar = anchor.getBoundingClientRect?.();
    if (!ar || ar.width < 120 || ar.height < 80) return false;
    // Check whether this blank cross-domain <a> overlays a video area (>= 50% overlap).
    const videos = Array.from(ctx.doc?.getElementsByTagName?.('video') || []);
    for (const v of videos) {
      const vr = v.getBoundingClientRect?.();
      if (!vr || vr.width < 80 || vr.height < 60) continue;
      const ow = Math.max(0, Math.min(ar.right, vr.right) - Math.max(ar.left, vr.left));
      const oh = Math.max(0, Math.min(ar.bottom, vr.bottom) - Math.max(ar.top, vr.top));
      if (ow * oh >= vr.width * vr.height * 0.5) return true;
    }
    return false;
  };

   class PlayerPopupGuard {
    constructor(ctx) {
      this.ctx = ctx;
      this._guardUntil = 0;
      this._origOpen = null;
      this._wrappedOpen = null;
      this._bound = [];
      this.onInteract = this.onInteract.bind(this);
      this.onClick = this.onClick.bind(this);
    }

    isEnabled() {
      return this.ctx?.config?.flags?.blockPlayerPopups !== false;
    }

    isInPlayerArea(ev) {
      const doc = this.ctx.doc;
      const body = doc?.body;
      const docEl = doc?.documentElement;
      const session = this.ctx.currentSession;
      const path = eventPath(ev).filter(n => n && n.nodeType === 1);

      // Explicit non-hijack navigation links or action buttons (Download/Login/Share) do not arm popup blocking.
      for (const n of path) {
        if (n === body || n === docEl) break;
        const tag = String(n.tagName || '').toUpperCase();
        if (tag === 'A' && !isTransparentHijackLink(n, this.ctx)) return false;
        if (tag === 'BUTTON' || tag === 'INPUT') {
          const txt = `${n.textContent || ''} ${n.getAttribute?.('aria-label') || ''}`.trim();
          if (txt && txt.length <= 40 && SAFE_ACTION_TEXT_RE.test(txt)) return false;
        }
      }

      if (session?.video) {
        try {
          if (session.isEventInPlayer?.(ev) || session.isEventOnVideoSurface?.(ev)) return true;
        } catch {}
      }

      // Also detect pre-boot player shells (e.g. #vidstack-shell wrapping a preload="none" <video>)
      for (const n of path) {
        if (n === body || n === docEl) break;
        const tag = String(n.tagName || '').toUpperCase();
        if (tag === 'VIDEO') return true;
        try { if (n.matches?.(BUILTIN_SHELL_SELECTOR)) return true; } catch {}
        const idCls = `${n.id || ''} ${typeof n.className === 'string' ? n.className : ''}`;
        if (PLAYER_HINT_RE.test(idCls) && n.querySelector?.('video')) return true;
      }

      // Fallback coordinate check against any rendered/pre-boot video rect
      const x = Number(ev?.clientX);
      const y = Number(ev?.clientY);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        for (const v of Array.from(doc?.getElementsByTagName?.('video') || [])) {
          const r = v.getBoundingClientRect?.();
          if (r && r.width >= 100 && r.height >= 60 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
            if (isVideoRendered(this.ctx.win, doc, v) || containsDeep(v.parentElement, ev.target)) return true;
          }
        }
      }
      return false;
    }

    arm(ms = POPUP_GUARD_WINDOW) {
      this._guardUntil = Math.max(this._guardUntil, Date.now() + ms);
    }

    onInteract(ev) {
      if (!this.isEnabled() || !ev) return;
      if (ev.type === 'keydown') {
        const k = ev.key;
        if (k !== ' ' && k !== 'Enter') return;
      }
      if (this.isInPlayerArea(ev)) this.arm();
    }

    onClick(ev) {
      if (!this.isEnabled() || !ev) return;
      const anchor = closest(ev.target, 'a[href]');
      if (anchor && isTransparentHijackLink(anchor, this.ctx)) {
        stopEvent(ev);
        try {
          anchor.style.setProperty('pointer-events', 'none', 'important');
          anchor.style.setProperty('display', 'none', 'important');
        } catch {}
        this.arm();
        this.ctx.debug('blocked transparent player ad-hijack link:', anchor.href || anchor.getAttribute?.('href'));
        return;
      }
      if (this.isInPlayerArea(ev)) this.arm();
    }

    installOpenGuard() {
      const win = this.ctx.win;
      if (!win || typeof win.open !== 'function' || this._origOpen) return;
      const orig = win.open;
      const self = this;
      const guarded = function h5veOpenGuard(url, ...rest) {
        if (self.isEnabled() && Date.now() <= self._guardUntil && isCrossDomainPopup(url, self.ctx)) {
          self.ctx.debug('blocked player ad popup:', url);
          return null;
        }
        return orig.call(this, url, ...rest);
      };
      try {
        Object.defineProperty(win, 'open', { value: guarded, configurable: true, writable: true });
        this._origOpen = orig;
        this._wrappedOpen = guarded;
      } catch {
        try {
          win.open = guarded;
          this._origOpen = orig;
          this._wrappedOpen = guarded;
        } catch {}
      }
    }

    uninstallOpenGuard() {
      const win = this.ctx.win;
      if (!win || !this._origOpen) return;
      try {
        if (win.open === this._wrappedOpen) {
          Object.defineProperty(win, 'open', { value: this._origOpen, configurable: true, writable: true });
        }
      } catch {
        try { if (win.open === this._wrappedOpen) win.open = this._origOpen; } catch {}
      }
      this._origOpen = null;
      this._wrappedOpen = null;
    }

    start() {
      if (this._bound.length) return;
      this.installOpenGuard();
      const bind = (type, fn) => {
        try { this.ctx.win.addEventListener(type, fn, true); this._bound.push([type, fn]); } catch {}
      };
      bind('pointerdown', this.onInteract);
      bind('mousedown', this.onInteract);
      bind('keydown', this.onInteract);
      bind('click', this.onClick);
    }

    stop() {
      for (const [type, fn] of this._bound.splice(0)) {
        try { this.ctx.win.removeEventListener(type, fn, true); } catch {}
      }
      this.uninstallOpenGuard();
      this._guardUntil = 0;
    }
  }

  return { PlayerPopupGuard };
})();

// === core/video-registry.js ===
const mod_core_video_registry = (() => {
  const { MIN_VISIBLE_AREA, LINK_SELECTOR, climbUp, closest, eventPath, isVisibleEnough, nodeMetaText, viewArea } = mod_core_dom;
  const { hasVideoSource, isAdVideo, isVideoRendered } = mod_core_player_detect;

  const MEDIA_READY_EVENTS = ['loadedmetadata', 'loadeddata', 'canplay', 'play', 'playing', 'ended', 'emptied'];
  const PREVIEW_RE = /(^|[\s_-])(preview|thumbnail|thumb|poster|teaser|hover|card|tile|feed|recommend|related|gallery|grid)([\s_-]|$)/i;
  const PLAYER_RE = /(^|[\s_-])(player|dplayer|xgplayer|art-video-player|bpx-player|watch|theater|cinema)([\s_-]|$)/i;

   class VideoRegistry {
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

  return { VideoRegistry };
})();

// === input/actions.js ===
const mod_input_actions = (() => {
  const { getDigitPercents, getSetting, isDigitPercentCustomized, isSettingCustomized, normalizeSetting } = mod_core_config;
  const { SHIFT_MASK, formatKey, isMouseDblKey, keyId, mouseDblKeyId, mouseKeyId, normalizeKey } = mod_core_keys;

  const CONFIG_VERSION = 3;
   const STORAGE_KEY = 'hotkeyConfig';
   const PREPARE_PRESS_TYPE = 'prepare';
   const DEFAULT_HOLD_SPEED_ID = 'holdSpeed';
   const SPEED_RULE_PREFIX = 'speedRule_';
   const SEEK_RULE_PREFIX = 'seekRule_';

   const isSpeedRuleId = id =>
    id === DEFAULT_HOLD_SPEED_ID || String(id || '').startsWith(SPEED_RULE_PREFIX);

   const isSeekRuleId = id =>
    /^seekPercent[0-9]$/.test(String(id || '')) || String(id || '').startsWith(SEEK_RULE_PREFIX);

  const parseDefaultDigitIndex = id => {
    const m = String(id || '').match(/^seekPercent([0-9])$/);
    return m ? Number(m[1]) : null;
  };

  const toPress = v => (v === 'hold' ? 'hold' : (v === 'dbl' ? 'dbl' : 'tap'));
  const slotOf = (key, press) => `${key}|${toPress(press)}`;
  const hasOwn = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
  const normalizeSpeedRate = (rate, fallback = 3) => normalizeSetting('defaultRate', rate, fallback);
  const normalizeSeekPercent = (percent, fallback = 50) => normalizeSetting('digitPercent', percent, fallback);
  const normalizeBindingEntry = (item, fallbackPress = 'tap') => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const n = normalizeKey(item.key);
      if (n === null) return null;
      const p = item.press === 'hold' || item.press === 'dbl' || item.press === 'tap' ? item.press : toPress(fallbackPress);
      return { key: n, press: p };
    }
    const n = normalizeKey(item);
    return n === null ? null : { key: n, press: toPress(fallbackPress) };
  };
  const cloneBindings = list => (Array.isArray(list) ? list.map(b => ({ key: b.key, press: b.press })) : []);

   const DEFAULT_SPEED_RULES = Object.freeze([
    Object.freeze({ id: DEFAULT_HOLD_SPEED_ID, mode: 'hold', rate: 3, defaultKeys: Object.freeze([39, mouseKeyId(0)]) })
  ]);

   const DEFAULT_SEEK_RULES = Object.freeze(
    Array.from({ length: 10 }, (_, d) =>
      Object.freeze({ id: `seekPercent${d}`, percent: d * 10, digitIndex: d, defaultKeys: Object.freeze([48 + d, 96 + d]) })
    )
  );

  const createSpeedRuleDefinition = rule => {
    const mode = toPress(rule.id === DEFAULT_HOLD_SPEED_ID ? (rule.mode || 'hold') : rule.mode);
    const rate = normalizeSpeedRate(rule.rate, rule.id === DEFAULT_HOLD_SPEED_ID ? 3 : 2);
    const defaultKeys = Array.isArray(rule.defaultKeys) ? rule.defaultKeys.slice() : [];
    return {
      id: rule.id,
      pressType: mode,
      speedRule: { mode, rate },
      defaultKeys,
      ...(defaultKeys.length ? { defaultKey: defaultKeys[0] } : {}),
      prepare: (s, ev) => (ev?.pressType === PREPARE_PRESS_TYPE ? s.beginHoldSpeed?.(ev) : false),
      handler: (s, ev) => (ev?.pressType === 'hold' ? s.armHoldSpeed?.(rate, ev) : s.togglePresetRate?.(rate, ev))
    };
  };

  const createSeekRuleDefinition = rule => {
    const digitIndex = Number.isInteger(rule.digitIndex) ? rule.digitIndex : null;
    const percent = normalizeSeekPercent(rule.percent, digitIndex !== null ? digitIndex * 10 : 50);
    const defaultKeys = Array.isArray(rule.defaultKeys) ? rule.defaultKeys.slice() : [];
    return {
      id: rule.id,
      pressType: 'tap',
      seekRule: { percent },
      defaultKeys,
      ...(defaultKeys.length ? { defaultKey: defaultKeys[0] } : {}),
      ...(digitIndex !== null ? { digitIndex } : {}),
      handler: session => {
        if (typeof session?.seekToPercent !== 'function') return false;
        try {
          const ok = typeof session.canSeekToPercent === 'function'
            ? session.canSeekToPercent()
            : !(session.isForcedLive?.() ?? session.ctx?.config?.isLive) &&
              Number.isFinite(Number(session.video?.duration)) && Number(session.video?.duration) > 0;
          if (!ok) return false;
          return session.seekToPercent(percent) !== false;
        } catch {
          return false;
        }
      }
    };
  };

  const getSeekSecs = (session, large = false, dir = 1) => {
    const name = large
      ? (dir < 0 ? 'seekBackLargeSeconds' : 'seekForwardLargeSeconds')
      : (dir < 0 ? 'seekBackSeconds' : 'seekForwardSeconds');
    try {
      const v = session?.getSeekSeconds?.(large, dir);
      if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0) {
        return normalizeSetting(name, v);
      }
    } catch {}
    return getSetting(session?.ctx?.GM || session?.GM, name);
  };

  const getVolStep = (session, dir = 1) => {
    const name = dir < 0 ? 'volumeDownStep' : 'volumeUpStep';
    try {
      const v = session?.getVolumeStep?.(dir);
      if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0) {
        return normalizeSetting(name, v);
      }
    } catch {}
    return getSetting(session?.ctx?.GM || session?.GM, name);
  };

   const ACTION_DEFINITIONS = [
    { id: 'volumeUp', defaultKey: 38, repeatable: true, handler: s => s.adjustVolume(getVolStep(s, 1) / 100) },
    { id: 'volumeDown', defaultKey: 40, repeatable: true, handler: s => s.adjustVolume(-getVolStep(s, -1) / 100) },
    {
      id: 'seekForward',
      defaultKey: 39,
      repeatable: true,
      pressType: 'tap',
      handler: s => (typeof s.seekForward === 'function' ? s.seekForward() : s.seek(getSeekSecs(s, false, 1)))
    },
    { id: 'seekBack', defaultKey: 37, repeatable: true, handler: s => s.seek(-getSeekSecs(s, false, -1)) },
    { id: 'seekForwardLarge', defaultKey: 39 + SHIFT_MASK, repeatable: true, handler: s => s.seek(getSeekSecs(s, true, 1)) },
    { id: 'seekBackLarge', defaultKey: 37 + SHIFT_MASK, repeatable: true, handler: s => s.seek(-getSeekSecs(s, true, -1)) },
    { id: 'resetRate', defaultKey: 90, handler: s => s.resetOrRestoreRate() },
    { id: 'decreaseRate', defaultKey: 88, handler: s => s.adjustRate(-0.1) },
    { id: 'increaseRate', defaultKey: 67, handler: s => s.adjustRate(0.1) },
    { id: 'mute', defaultKey: 77, handler: s => s.toggleMute() },
    { id: 'previousFrame', defaultKey: 68, handler: s => s.previousFrame() },
    { id: 'nextFrame', defaultKey: 70, handler: s => s.nextFrame() },
    { id: 'rotateLeft', defaultKey: 81, handler: s => s.rotateVideo(-90) },
    { id: 'rotateRight', defaultKey: 69, handler: s => s.rotateVideo(90) },
    { id: 'rotateReset', defaultKey: 87, handler: s => s.rotateVideo(0, { reset: true }) },
    { id: 'playPause', defaultKey: 32, handler: s => s.playPause() },
    {
      id: 'fullscreen',
      defaultKeys: [13, mouseDblKeyId(0)],
      handler: (s, ev) => {
        if (typeof s?.fullscreenAction === 'function') return s.fullscreenAction(ev);
        if (typeof s?.toggleFullscreen === 'function') return s.toggleFullscreen();
        return false;
      }
    },
    {
      id: 'webFullscreen',
      defaultKeys: [13 + SHIFT_MASK, mouseKeyId(1)],
      allowOnControls: true,
      handler: (s, ev) => {
        if (typeof s?.webFullscreenAction === 'function') return s.webFullscreenAction(ev);
        if (typeof s?.toggleWebFullscreen === 'function') return s.toggleWebFullscreen();
        return false;
      }
    },
    { id: 'exitFullscreen', defaultKey: 27, handler: s => s.exitFullscreenOrWebFullscreen() },
    { id: 'pip', defaultKey: 73, handler: s => s.togglePip() },
    { id: 'screenshot', defaultKey: 80, handler: s => s.screenshot() },
    { id: 'cache', defaultKey: 77 + SHIFT_MASK, handler: s => s.toggleCache() },
    { id: 'next', defaultKey: 78, handler: s => s.playNext() }
  ];

   class ActionRegistry {
    constructor(ctx = {}) {
      this.ctx = ctx;
      this.actions = new Map();
      this.actionKeys = new Map();
      this.definitions = new Map();
      this.adapterKeys = new Map();
      this.manualActions = new Map();
      this.userBindings = new Map();
      this.userEnabled = new Map();
      this.speedRules = new Map();
      this.seekRules = new Map();
      this._speedRuleSeq = 1;
      this._seekRuleSeq = 1;
      this.conflicts = [];
      this.lastError = null;
      this.registerDefaults();
    }

    _syncDefinitionsOrder() {
      const nextDefs = new Map();
      for (const rule of this.speedRules.values()) {
        nextDefs.set(rule.id, createSpeedRuleDefinition(rule));
      }
      for (const def of ACTION_DEFINITIONS) {
        nextDefs.set(def.id, { ...def, pressType: toPress(def.pressType) });
      }
      for (const rule of this.seekRules.values()) {
        nextDefs.set(rule.id, createSeekRuleDefinition(rule));
      }
      this.definitions = nextDefs;
    }

    _setDefaultSpeedRules() {
      for (const id of Array.from(this.speedRules.keys())) {
        this.adapterKeys.delete(id);
        this.userBindings.delete(id);
        this.userEnabled.delete(id);
      }
      this.speedRules.clear();
      this._speedRuleSeq = 1;
      for (const def of DEFAULT_SPEED_RULES) {
        const rule = { id: def.id, mode: def.mode, rate: def.rate, defaultKeys: [...def.defaultKeys] };
        this.speedRules.set(rule.id, rule);
        this.adapterKeys.set(rule.id, new Set(rule.defaultKeys));
        this.userEnabled.set(rule.id, true);
      }
      this._syncDefinitionsOrder();
    }

    _setDefaultSeekRules() {
      for (const id of Array.from(this.seekRules.keys())) {
        this.adapterKeys.delete(id);
        this.userBindings.delete(id);
        this.userEnabled.delete(id);
      }
      this.seekRules.clear();
      this._seekRuleSeq = 1;
      for (const def of DEFAULT_SEEK_RULES) {
        const rule = { id: def.id, percent: def.percent, digitIndex: def.digitIndex, defaultKeys: [...def.defaultKeys] };
        this.seekRules.set(rule.id, rule);
        this.adapterKeys.set(rule.id, new Set(rule.defaultKeys));
        this.userEnabled.set(rule.id, true);
      }
      this._syncDefinitionsOrder();
    }

    registerDefaults() {
      this.manualActions.clear();
      this.adapterKeys.clear();
      this.userEnabled.clear();
      for (const def of ACTION_DEFINITIONS) {
        const defaults = Array.isArray(def.defaultKeys) ? def.defaultKeys : [def.defaultKey];
        this.adapterKeys.set(def.id, new Set(defaults));
        this.userEnabled.set(def.id, true);
      }
      this._setDefaultSpeedRules();
      this._setDefaultSeekRules();
      this.rebuild();
    }

    normalizeKey(key) { return normalizeKey(key); }
    keyId(event) { return keyId(event); }
    mouseKeyId(button) { return mouseKeyId(button); }
    mouseDblKeyId(button = 0) { return mouseDblKeyId(button); }
    formatKey(key) { return formatKey(key, this.ctx?.lang || 'zh'); }

    getPressType(id) { return this.definitions.get(id)?.pressType || 'tap'; }
    isHoldAction(id) { return this.getPressType(id) === 'hold'; }
    isRepeatable(id) { return !!this.definitions.get(id)?.repeatable; }
    isDigitAction(id) { return Number.isInteger(this.definitions.get(id)?.digitIndex); }
    isSpeedRuleAction(id) { return this.speedRules.has(id); }
    isSeekRuleAction(id) { return this.seekRules.has(id); }

    // ---- Speed rules ----

    getSpeedRule(id) {
      const r = this.speedRules.get(id);
      if (!r) return null;
      return {
        id: r.id,
        mode: r.mode,
        rate: r.rate,
        isDefault: r.id === DEFAULT_HOLD_SPEED_ID,
        enabled: this.isEnabled(r.id),
        keys: this.getConfiguredKeys(r.id),
        bindings: this.getConfiguredBindings(r.id)
      };
    }

    getSpeedRules() {
      return Array.from(this.speedRules.keys(), id => this.getSpeedRule(id)).filter(Boolean);
    }

    _allocateSpeedRuleId() {
      let id = `${SPEED_RULE_PREFIX}${this._speedRuleSeq++}`;
      while (this.speedRules.has(id) || this.definitions.has(id)) {
        id = `${SPEED_RULE_PREFIX}${this._speedRuleSeq++}`;
      }
      return id;
    }

    addSpeedRule({ mode = 'tap', rate, keys = [], enabled = true } = {}) {
      this.lastError = null;
      const normMode = toPress(mode);
      const normRate = normalizeSpeedRate(rate, normMode === 'hold' ? 3 : 2);
      const id = this._allocateSpeedRuleId();
      const rule = { id, mode: normMode, rate: normRate, defaultKeys: [] };

      const keyList = Array.isArray(keys) ? keys : (keys === null || keys === undefined ? [] : [keys]);
      const normalizedBindings = [];
      for (const item of keyList) {
        if (item === null || item === undefined || item === '') continue;
        const entry = normalizeBindingEntry(item, normMode);
        if (!entry || ((entry.press === 'hold' || entry.press === 'dbl') && isMouseDblKey(entry.key))) {
          this.lastError = { type: 'invalid', actionId: id, key: item };
          return null;
        }
        if (!normalizedBindings.some(b => b.key === entry.key && b.press === entry.press)) normalizedBindings.push(entry);
      }

      this.speedRules.set(id, rule);
      this.adapterKeys.set(id, new Set());
      this.userBindings.set(id, normalizedBindings);
      this.userEnabled.set(id, Boolean(enabled));
      this._syncDefinitionsOrder();

      const ok = this.commit(id, () => {
        this.speedRules.delete(id);
        this.adapterKeys.delete(id);
        this.userBindings.delete(id);
        this.userEnabled.delete(id);
        this._syncDefinitionsOrder();
      });
      return ok ? this.getSpeedRule(id) : null;
    }

    updateSpeedRule(id, patch = {}) {
      const prev = this.speedRules.get(id);
      if (!prev || !patch || typeof patch !== 'object') return false;
      this.lastError = null;
      const nextMode = patch.mode !== undefined ? toPress(patch.mode) : prev.mode;
      const nextRate = patch.rate !== undefined ? normalizeSpeedRate(patch.rate, prev.rate) : prev.rate;
      const hadCustom = this.hasCustomBinding(id);
      const prevBindings = hadCustom ? cloneBindings(this.userBindings.get(id)) : null;
      const currentBindings = this.getConfiguredBindings(id);
      if (patch.mode !== undefined) {
        const bad = nextMode === 'hold' ? currentBindings.find(b => isMouseDblKey(b.key)) : null;
        if (bad) {
          this.lastError = { type: 'invalid', actionId: id, key: bad.key };
          return false;
        }
      }
      const prevCopy = { ...prev, defaultKeys: [...prev.defaultKeys] };
      prev.mode = nextMode;
      prev.rate = nextRate;
      if (patch.mode !== undefined && hadCustom) {
        this.userBindings.set(id, currentBindings.map(b => ({ key: b.key, press: nextMode })));
      }
      this._syncDefinitionsOrder();
      return this.commit(id, () => {
        this.speedRules.set(id, prevCopy);
        if (patch.mode !== undefined && hadCustom) this.userBindings.set(id, prevBindings);
        this._syncDefinitionsOrder();
      });
    }

    removeSpeedRule(id) {
      if (!this.speedRules.has(id)) return false;
      this.lastError = null;
      this.speedRules.delete(id);
      this.adapterKeys.delete(id);
      this.userBindings.delete(id);
      this.userEnabled.delete(id);
      this._syncDefinitionsOrder();
      this.rebuild();
      return true;
    }

    resetSpeedRules() {
      this.lastError = null;
      this._setDefaultSpeedRules();
      this.rebuild();
      return true;
    }

    // ---- Seek percent rules ----

    getSeekRule(id) {
      const r = this.seekRules.get(id);
      if (!r) return null;
      return {
        id: r.id,
        percent: r.percent,
        digitIndex: Number.isInteger(r.digitIndex) ? r.digitIndex : null,
        isDefault: Number.isInteger(r.digitIndex),
        enabled: this.isEnabled(r.id),
        keys: this.getConfiguredKeys(r.id),
        bindings: this.getConfiguredBindings(r.id)
      };
    }

    getSeekRules() {
      return Array.from(this.seekRules.keys(), id => this.getSeekRule(id)).filter(Boolean);
    }

    _allocateSeekRuleId() {
      let id = `${SEEK_RULE_PREFIX}${this._seekRuleSeq++}`;
      while (this.seekRules.has(id) || this.definitions.has(id)) {
        id = `${SEEK_RULE_PREFIX}${this._seekRuleSeq++}`;
      }
      return id;
    }

    addSeekRule({ percent = 50, keys = [], enabled = true } = {}) {
      this.lastError = null;
      const normPercent = normalizeSeekPercent(percent, 50);
      const id = this._allocateSeekRuleId();
      const rule = { id, percent: normPercent, digitIndex: null, defaultKeys: [] };

      const keyList = Array.isArray(keys) ? keys : (keys === null || keys === undefined ? [] : [keys]);
      const normalizedBindings = [];
      for (const item of keyList) {
        if (item === null || item === undefined || item === '') continue;
        const entry = normalizeBindingEntry(item, 'tap');
        if (!entry || ((entry.press === 'hold' || entry.press === 'dbl') && isMouseDblKey(entry.key))) {
          this.lastError = { type: 'invalid', actionId: id, key: item };
          return null;
        }
        if (!normalizedBindings.some(b => b.key === entry.key && b.press === entry.press)) normalizedBindings.push(entry);
      }

      this.seekRules.set(id, rule);
      this.adapterKeys.set(id, new Set());
      this.userBindings.set(id, normalizedBindings);
      this.userEnabled.set(id, Boolean(enabled));
      this._syncDefinitionsOrder();

      const ok = this.commit(id, () => {
        this.seekRules.delete(id);
        this.adapterKeys.delete(id);
        this.userBindings.delete(id);
        this.userEnabled.delete(id);
        this._syncDefinitionsOrder();
      });
      return ok ? this.getSeekRule(id) : null;
    }

    updateSeekRule(id, patch = {}) {
      const prev = this.seekRules.get(id);
      if (!prev || !patch || typeof patch !== 'object') return false;
      this.lastError = null;
      const nextPercent = patch.percent !== undefined ? normalizeSeekPercent(patch.percent, prev.percent) : prev.percent;
      prev.percent = nextPercent;
      this._syncDefinitionsOrder();
      this.rebuild();
      return true;
    }

    removeSeekRule(id) {
      if (!this.seekRules.has(id)) return false;
      this.lastError = null;
      this.seekRules.delete(id);
      this.adapterKeys.delete(id);
      this.userBindings.delete(id);
      this.userEnabled.delete(id);
      this._syncDefinitionsOrder();
      this.rebuild();
      return true;
    }

    resetSeekRules() {
      this.lastError = null;
      this._setDefaultSeekRules();
      this.rebuild();
      return true;
    }

    // ---- Digit fallback helpers ----

    getDigitActionIndex(id) {
      const idx = this.definitions.get(id)?.digitIndex;
      return Number.isInteger(idx) && idx >= 0 && idx <= 9 ? idx : null;
    }

    getDigitActionId(digit) {
      const n = Number(digit);
      return Number.isInteger(n) && n >= 0 && n <= 9 ? `seekPercent${n}` : null;
    }

    isDigitFallbackEnabled(digit) {
      const id = this.getDigitActionId(digit);
      return !!id && this.seekRules.has(id) && this.isEnabled(id) && !this.hasCustomBinding(id);
    }

    getDigitFallbackIndexForKey(key) {
      const n = normalizeKey(key);
      if (n === null) return null;
      for (let d = 0; d <= 9; d++) {
        if (this.isDigitFallbackEnabled(d) && this.adapterKeys.get(`seekPercent${d}`)?.has(n)) return d;
      }
      return null;
    }

    getDigitFallbackKeys(digit) {
      return this.isDigitFallbackEnabled(digit) ? Array.from(this.adapterKeys.get(`seekPercent${digit}`) || []) : [];
    }

    getDefinitions() {
      return Array.from(this.definitions.values(), d => ({
        id: d.id,
        defaultKey: d.defaultKey,
        pressType: d.pressType,
        ...(Array.isArray(d.defaultKeys) ? { defaultKeys: [...d.defaultKeys] } : {}),
        ...(Number.isInteger(d.digitIndex) ? { digitIndex: d.digitIndex } : {}),
        ...(d.speedRule ? { speedRule: { ...d.speedRule } } : {}),
        ...(d.seekRule ? { seekRule: { ...d.seekRule } } : {})
      }));
    }

    getDefinition(id) {
      const d = this.definitions.get(id);
      return d ? {
        id: d.id,
        defaultKey: d.defaultKey,
        pressType: d.pressType,
        ...(Array.isArray(d.defaultKeys) ? { defaultKeys: [...d.defaultKeys] } : {}),
        ...(Number.isInteger(d.digitIndex) ? { digitIndex: d.digitIndex } : {}),
        ...(d.speedRule ? { speedRule: { ...d.speedRule } } : {}),
        ...(d.seekRule ? { seekRule: { ...d.seekRule } } : {})
      } : null;
    }

    hasCustomBinding(id) { return this.userBindings.has(id); }
    isEnabled(id) { return this.definitions.has(id) && this.userEnabled.get(id) !== false; }

    getConfiguredBindings(id) {
      if (!this.definitions.has(id)) return [];
      if (this.userBindings.has(id)) return cloneBindings(this.userBindings.get(id));
      const press = this.getPressType(id);
      return Array.from(this.adapterKeys.get(id) || [], key => ({ key, press }));
    }

    getConfiguredKeys(id) {
      return this.getConfiguredBindings(id).map(b => b.key);
    }

    getActiveKeys(id) {
      const out = [];
      for (const [slot, actionId] of this.actionKeys) {
        if (actionId === id) out.push(Number(slot.split('|')[0]));
      }
      return out;
    }

    getKeys(id) { return this.isEnabled(id) ? this.getConfiguredKeys(id) : []; }

    getActionIdForKey(key, pressType = null) {
      const n = normalizeKey(key);
      if (n === null) return null;
      if (pressType) return this.actionKeys.get(slotOf(n, pressType)) || null;
      return this.actionKeys.get(slotOf(n, 'tap')) || this.actionKeys.get(slotOf(n, 'hold')) || this.actionKeys.get(slotOf(n, 'dbl')) || null;
    }

    has(key, pressType = null) {
      const n = normalizeKey(key);
      if (n === null) return false;
      if (pressType) return this.actionKeys.has(slotOf(n, pressType));
      return this.actionKeys.has(slotOf(n, 'tap')) || this.actionKeys.has(slotOf(n, 'hold')) || this.actionKeys.has(slotOf(n, 'dbl'));
    }

    get(key) {
      const n = normalizeKey(key);
      if (n === null) return undefined;
      return this.actions.get(slotOf(n, 'tap')) || this.actions.get(slotOf(n, 'hold')) || this.actions.get(slotOf(n, 'dbl'));
    }

    rebuild() {
      this.actions.clear();
      this.actionKeys.clear();
      this.conflicts = [];
      const list = [];
      let order = 0;

      for (const [id, def] of this.definitions) {
        if (!this.isEnabled(id)) { order++; continue; }
        const custom = this.hasCustomBinding(id);
        if (this.isDigitAction(id) && !custom) { order++; continue; }
        const bindings = this.getConfiguredBindings(id);
        for (const b of bindings) {
          const n = normalizeKey(b.key);
          if (n !== null) list.push({ id, key: n, pressType: toPress(b.press), handler: def.handler, prio: custom ? 2 : 1, order });
        }
        order++;
      }
      for (const [raw, handler] of this.manualActions) {
        const n = normalizeKey(raw);
        if (n !== null && typeof handler === 'function') list.push({ id: null, key: n, pressType: 'tap', handler, prio: 3, order: -1 });
      }

      list.sort((a, b) => b.prio - a.prio || a.order - b.order);
      for (const c of list) {
        const slot = slotOf(c.key, c.pressType);
        if (this.actionKeys.has(slot)) {
          this.conflicts.push({ key: c.key, id: c.id, pressType: c.pressType, winner: this.actionKeys.get(slot) });
          continue;
        }
        this.actions.set(slot, c.handler);
        this.actionKeys.set(slot, c.id);
      }
      return this.conflicts;
    }

    getConflicts() { return this.conflicts.map(c => ({ ...c })); }
    getLastError() { return this.lastError ? { ...this.lastError } : null; }

    set(key, handler) {
      const n = normalizeKey(key);
      if (n === null || typeof handler !== 'function') return false;
      this.manualActions.set(n, handler);
      this.rebuild();
      return true;
    }

    delete(key, rebuild = true, includeUser = true) {
      const n = normalizeKey(key);
      if (n === null) return false;
      let changed = this.manualActions.delete(n);
      if (includeUser) {
        for (const [id, list] of this.userBindings) {
          const next = list.filter(b => b.key !== n);
          if (next.length === list.length) continue;
          this.userBindings.set(id, next);
          changed = true;
        }
      }
      for (const set of this.adapterKeys.values()) changed = set.delete(n) || changed;
      if (rebuild) this.rebuild();
      return changed;
    }

    remap(from, to, keepOriginal = false, rebuild = true, includeUser = true) {
      const f = normalizeKey(from);
      const t = normalizeKey(to);
      if (f === null || t === null) return false;
      if (includeUser && !keepOriginal) {
        let changed = false;
        for (const [id, list] of this.userBindings) {
          if (!list.some(b => b.key === f)) continue;
          const next = [];
          for (const b of list) {
            const item = b.key === f ? { key: t, press: b.press } : { key: b.key, press: b.press };
            if (!next.some(x => x.key === item.key && x.press === item.press)) next.push(item);
          }
          this.userBindings.set(id, next);
          changed = true;
        }
        if (changed) { if (rebuild) this.rebuild(); return true; }
      }
      if (this.manualActions.has(f)) {
        const fn = this.manualActions.get(f);
        if (!keepOriginal) {
          this.manualActions.delete(f);
          for (const set of this.adapterKeys.values()) set.delete(f);
        }
        this.manualActions.set(t, fn);
        if (rebuild) this.rebuild();
        return true;
      }
      for (const [id, set] of this.adapterKeys) {
        if (!set.has(f)) continue;
        if (!keepOriginal) set.delete(f);
        set.add(t);
        if (rebuild) this.rebuild();
        return true;
      }
      return false;
    }

    applyHotkeys(patch = {}) {
      if (!patch || typeof patch !== 'object') return;
      for (const k of Array.isArray(patch.delete) ? patch.delete : []) this.delete(k, false, false);
      for (const r of Array.isArray(patch.remap) ? patch.remap : []) {
        if (r && typeof r === 'object') this.remap(r.from, r.to, r.keepOriginal, false, false);
      }
      this.rebuild();
    }

    handle(event, session) {
      const key = keyId(event);
      if (event?.pressType === PREPARE_PRESS_TYPE) {
        const prepare = this.definitions.get(this.actionKeys.get(slotOf(key, 'hold')) || '')?.prepare;
        return typeof prepare === 'function' && prepare(session, event) !== false;
      }
      const press = event?.pressType;
      const fn = press
        ? this.actions.get(slotOf(key, press))
        : (this.actions.get(slotOf(key, 'tap')) || this.actions.get(slotOf(key, 'hold')));
      return !!fn && fn(session, event) !== false;
    }

    commit(id, restore) {
      const conflicts = this.rebuild();
      const hit = this.isEnabled(id) && conflicts.find(c => c.id === id || c.winner === id);
      if (!hit) return true;
      restore();
      this.rebuild();
      this.lastError = { type: 'conflict', actionId: id, key: hit.key, pressType: hit.pressType, with: hit.winner ?? hit.id ?? null };
      return false;
    }

    setEnabled(id, enabled) {
      if (!this.definitions.has(id)) return false;
      this.lastError = null;
      const prev = this.isEnabled(id);
      this.userEnabled.set(id, Boolean(enabled));
      return this.commit(id, () => this.userEnabled.set(id, prev));
    }

    isKeyAllowedForAction(id, key, press = null) {
      const p = press ? toPress(press) : this.getPressType(id);
      return !((p === 'hold' || p === 'dbl') && isMouseDblKey(key));
    }

    normalizeBindingList(input, id = null, fallbackPress = null) {
      const fallback = fallbackPress ? toPress(fallbackPress) : (id ? this.getPressType(id) : 'tap');
      const out = [];
      for (const item of Array.isArray(input) ? input : [input]) {
        if (item === null || item === undefined || item === '') continue;
        const entry = normalizeBindingEntry(item, fallback);
        if (!entry || (id && !this.isKeyAllowedForAction(id, entry.key, entry.press))) return null;
        if (!out.some(b => b.key === entry.key && b.press === entry.press)) out.push(entry);
      }
      return out;
    }

    setBinding(id, key, press = null) { return this.setBindings(id, key, press); }

    setBindings(id, input, press = null) {
      if (!this.definitions.has(id)) return false;
      this.lastError = null;
      const resetToDefault = input === null || input === undefined;
      const clearAll = Array.isArray(input) && !input.length;
      const next = (resetToDefault || clearAll) ? [] : this.normalizeBindingList(input, id, press);
      if (next === null) {
        this.lastError = { type: 'invalid', actionId: id, key: input };
        return false;
      }
      const hadPrev = this.hasCustomBinding(id);
      const prev = cloneBindings(this.userBindings.get(id));
      if (resetToDefault) this.userBindings.delete(id);
      else this.userBindings.set(id, next);
      return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
    }

    addBinding(id, input, press = null) {
      if (!this.definitions.has(id)) return false;
      this.lastError = null;
      const fallback = press ? toPress(press) : this.getPressType(id);
      const entry = normalizeBindingEntry(input, fallback);
      if (!entry || !this.isKeyAllowedForAction(id, entry.key, entry.press)) {
        this.lastError = { type: 'invalid', actionId: id, key: input };
        return false;
      }
      const hadPrev = this.hasCustomBinding(id);
      const prev = cloneBindings(this.userBindings.get(id));
      const base = hadPrev ? cloneBindings(prev) : this.getConfiguredBindings(id);
      if (!base.some(b => b.key === entry.key && b.press === entry.press)) base.push(entry);
      this.userBindings.set(id, base);
      return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
    }

    removeBinding(id, input, press = null) {
      if (!this.definitions.has(id)) return false;
      this.lastError = null;
      const explicitPress = press
        ? toPress(press)
        : (input && typeof input === 'object' && (input.press === 'hold' || input.press === 'dbl' || input.press === 'tap') ? input.press : null);
      const keyNum = normalizeKey(input && typeof input === 'object' ? input.key : input);
      if (keyNum === null) {
        this.lastError = { type: 'invalid', actionId: id, key: input };
        return false;
      }
      const hadPrev = this.hasCustomBinding(id);
      const prev = cloneBindings(this.userBindings.get(id));
      const current = hadPrev ? prev : this.getConfiguredBindings(id);
      const base = current.filter(b => !(b.key === keyNum && (!explicitPress || b.press === explicitPress)));
      if (base.length === current.length) return false;
      this.userBindings.set(id, base);
      return this.commit(id, () => (hadPrev ? this.userBindings.set(id, prev) : this.userBindings.delete(id)));
    }

    resetAction(id) {
      if (!this.definitions.has(id)) return false;
      this.lastError = null;
      const hadPrev = this.hasCustomBinding(id);
      const prevBind = cloneBindings(this.userBindings.get(id));
      const prevEn = this.isEnabled(id);
      const prevSpeed = this.speedRules.has(id) ? { ...this.speedRules.get(id), defaultKeys: [...this.speedRules.get(id).defaultKeys] } : null;
      const prevSeek = this.seekRules.has(id) ? { ...this.seekRules.get(id), defaultKeys: [...this.seekRules.get(id).defaultKeys] } : null;

      if (id === DEFAULT_HOLD_SPEED_ID && prevSpeed) {
        const def = DEFAULT_SPEED_RULES[0];
        this.speedRules.set(id, { id: def.id, mode: def.mode, rate: def.rate, defaultKeys: [...def.defaultKeys] });
        this._syncDefinitionsOrder();
      }
      const dIdx = parseDefaultDigitIndex(id);
      if (dIdx !== null && prevSeek) {
        const def = DEFAULT_SEEK_RULES[dIdx];
        this.seekRules.set(id, { id: def.id, percent: def.percent, digitIndex: def.digitIndex, defaultKeys: [...def.defaultKeys] });
        this._syncDefinitionsOrder();
      }
      this.userBindings.delete(id);
      this.userEnabled.set(id, true);
      return this.commit(id, () => {
        if (prevSpeed) this.speedRules.set(id, prevSpeed);
        if (prevSeek) this.seekRules.set(id, prevSeek);
        if (prevSpeed || prevSeek) this._syncDefinitionsOrder();
        if (hadPrev) this.userBindings.set(id, prevBind);
        this.userEnabled.set(id, prevEn);
      });
    }

    resetAll() {
      this.manualActions.clear();
      this.userBindings.clear();
      this._setDefaultSpeedRules();
      this._setDefaultSeekRules();
      for (const id of this.definitions.keys()) this.userEnabled.set(id, true);
      this.lastError = null;
      this.rebuild();
      return true;
    }

    loadUserConfig(raw, { legacyHoldRate = null, legacyDigitPercents = null } = {}) {
      this.manualActions.clear();
      this.userBindings.clear();
      this._setDefaultSpeedRules();
      this._setDefaultSeekRules();
      for (const id of this.definitions.keys()) this.userEnabled.set(id, true);
      this.lastError = null;
      if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch { raw = null; }
      }
      const applyLegacy = () => {
        let dirty = false;
        if (legacyHoldRate !== null) {
          const defRule = this.speedRules.get(DEFAULT_HOLD_SPEED_ID);
          if (defRule) {
            defRule.rate = normalizeSpeedRate(legacyHoldRate, defRule.rate);
            dirty = true;
          }
        }
        if (Array.isArray(legacyDigitPercents)) {
          for (let d = 0; d <= 9; d++) {
            const rule = this.seekRules.get(`seekPercent${d}`);
            if (rule && legacyDigitPercents[d] !== undefined) {
              rule.percent = normalizeSeekPercent(legacyDigitPercents[d], rule.percent);
              dirty = true;
            }
          }
        }
        if (dirty) this._syncDefinitionsOrder();
      };

      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        applyLegacy();
        this.rebuild();
        return false;
      }

      if (Array.isArray(raw.speedRules)) {
        for (const id of Array.from(this.speedRules.keys())) {
          this.adapterKeys.delete(id);
          this.userBindings.delete(id);
          this.userEnabled.delete(id);
        }
        this.speedRules.clear();
        let maxSeq = 0;
        for (const item of raw.speedRules) {
          if (!item || typeof item !== 'object') continue;
          const rawId = typeof item.id === 'string' && isSpeedRuleId(item.id) ? item.id : null;
          const id = rawId && !this.speedRules.has(rawId) ? rawId : this._allocateSpeedRuleId();
          const m = id.match(/^speedRule_(\d+)$/);
          if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
          const mode = toPress(item.mode);
          const rate = normalizeSpeedRate(item.rate, mode === 'hold' ? 3 : 2);
          const defaultKeys = id === DEFAULT_HOLD_SPEED_ID ? [...DEFAULT_SPEED_RULES[0].defaultKeys] : [];
          this.speedRules.set(id, { id, mode, rate, defaultKeys });
          this.adapterKeys.set(id, new Set(defaultKeys));
          this.userEnabled.set(id, true);
        }
        this._speedRuleSeq = Math.max(this._speedRuleSeq, maxSeq + 1);
        this._syncDefinitionsOrder();
      } else if (legacyHoldRate !== null) {
        const defRule = this.speedRules.get(DEFAULT_HOLD_SPEED_ID);
        if (defRule) {
          defRule.rate = normalizeSpeedRate(legacyHoldRate, defRule.rate);
          this._syncDefinitionsOrder();
        }
      }

      if (Array.isArray(raw.seekRules)) {
        for (const id of Array.from(this.seekRules.keys())) {
          this.adapterKeys.delete(id);
          this.userBindings.delete(id);
          this.userEnabled.delete(id);
        }
        this.seekRules.clear();
        let maxSeq = 0;
        for (const item of raw.seekRules) {
          if (!item || typeof item !== 'object') continue;
          const rawId = typeof item.id === 'string' && isSeekRuleId(item.id) ? item.id : null;
          const id = rawId && !this.seekRules.has(rawId) ? rawId : this._allocateSeekRuleId();
          const m = id.match(/^seekRule_(\d+)$/);
          if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
          const dIdx = parseDefaultDigitIndex(id);
          const defaultKeys = dIdx !== null ? [...DEFAULT_SEEK_RULES[dIdx].defaultKeys] : [];
          const percent = normalizeSeekPercent(item.percent, dIdx !== null ? dIdx * 10 : 50);
          this.seekRules.set(id, { id, percent, digitIndex: dIdx, defaultKeys });
          this.adapterKeys.set(id, new Set(defaultKeys));
          this.userEnabled.set(id, true);
        }
        this._seekRuleSeq = Math.max(this._seekRuleSeq, maxSeq + 1);
        this._syncDefinitionsOrder();
      } else if (Array.isArray(legacyDigitPercents)) {
        for (let d = 0; d <= 9; d++) {
          const rule = this.seekRules.get(`seekPercent${d}`);
          if (rule && legacyDigitPercents[d] !== undefined) {
            rule.percent = normalizeSeekPercent(legacyDigitPercents[d], rule.percent);
          }
        }
        this._syncDefinitionsOrder();
      }

      const enabled = raw.enabled && typeof raw.enabled === 'object' ? raw.enabled : {};
      const bindings = raw.bindings && typeof raw.bindings === 'object' ? raw.bindings : {};
      for (const id of this.definitions.keys()) {
        if (hasOwn(enabled, id) && enabled[id] === false) this.userEnabled.set(id, false);
        if (!hasOwn(bindings, id)) continue;
        const rawVal = bindings[id];
        if (Array.isArray(rawVal) && rawVal.length === 0) {
          this.userBindings.set(id, []);
          continue;
        }
        const list = Array.isArray(rawVal) ? rawVal : [rawVal];
        const defPress = this.getPressType(id);
        const entries = [];
        for (const item of list) {
          const entry = normalizeBindingEntry(item, defPress);
          if (entry && this.isKeyAllowedForAction(id, entry.key, entry.press) &&
              !entries.some(b => b.key === entry.key && b.press === entry.press)) {
            entries.push(entry);
          }
        }
        if (entries.length) this.userBindings.set(id, entries);
      }
      this.rebuild();
      return true;
    }

    getUserConfig() {
      const enabled = {};
      const bindings = {};
      for (const id of this.definitions.keys()) {
        if (!this.isEnabled(id)) enabled[id] = false;
        if (!this.userBindings.has(id)) continue;
        const defPress = this.getPressType(id);
        const list = this.userBindings.get(id) || [];
        if (!list.length) {
          bindings[id] = [];
        } else {
          const serialized = list.map(b => (b.press === defPress ? b.key : { key: b.key, press: b.press }));
          bindings[id] = serialized.length === 1 ? serialized[0] : serialized;
        }
      }
      const speedRules = Array.from(this.speedRules.values(), r => ({
        id: r.id,
        mode: r.mode,
        rate: r.rate
      }));
      const seekRules = Array.from(this.seekRules.values(), r => ({
        id: r.id,
        percent: r.percent
      }));
      return { version: CONFIG_VERSION, enabled, bindings, speedRules, seekRules };
    }

    loadFromStorage(storage, key = STORAGE_KEY) {
      let raw = null;
      try { raw = storage?.getValue?.(key, null); } catch {}
      const legacyHoldRate = isSettingCustomized(storage, 'longPressRate')
        ? getSetting(storage, 'longPressRate')
        : null;
      const legacyDigitPercents = isDigitPercentCustomized(storage)
        ? getDigitPercents(storage)
        : null;
      return this.loadUserConfig(raw, { legacyHoldRate, legacyDigitPercents });
    }

    saveToStorage(storage, key = STORAGE_KEY) {
      try {
        return typeof storage?.setValue === 'function' && storage.setValue(key, this.getUserConfig()) !== false;
      } catch { return false; }
    }
  }

  return { PREPARE_PRESS_TYPE, isSpeedRuleId, isSeekRuleId, ActionRegistry };
})();

// === input/frame-bridge.js ===
const mod_input_frame_bridge = (() => {
  const { MIN_VISIBLE_AREA, doClick, getDeepActiveElement, goNextByNumberedUrl, viewArea } = mod_core_dom;
  const { ALT_MASK, CTRL_MASK, META_MASK, SHIFT_MASK, getKeyCode } = mod_core_keys;
  const { FullPage } = mod_player_fullscreen;
  const { triggerAnchorDownload } = mod_player_screenshot;
  const { isSeekRuleId, isSpeedRuleId } = mod_input_actions;

  const FORWARDED = new Set([
    'playPause', 'volumeUp', 'volumeDown', 'mute', 'seekBack', 'seekBackLarge',
    'seekForward', 'seekForwardLarge', 'holdSpeed', 'previousFrame', 'nextFrame',
    'rotateLeft', 'rotateRight', 'rotateReset', 'resetRate', 'increaseRate', 'decreaseRate',
    'screenshot'
  ]);
  const isForwarded = id => FORWARDED.has(id) || isSeekRuleId(id) || isSpeedRuleId(id);

   class FrameBridge {
    constructor(ctx) {
      this.ctx = ctx;
      this.iframeFullPage = null;
      this.videoFrameSources = new Set();
      this.videoFrameStates = new Map();
      this._forwardedKeys = new Map();
      this._announced = false;
      this._lastState = '';
      this._offChange = null;
      this._offScan = null;
      this._onState = () => this.announceVideoFrame();
      this.onMessage = this.onMessage.bind(this);
    }

    announceVideoFrame() {
      if (this.ctx.isTop) return;
      const session = this.ctx.currentSession;
      if (!session?.video && !this._announced) return;
      const available = !!this.ctx.hotkeys?.getUsableSession() &&
        (session.isVisible?.() !== false || !!session.fullPage?._isFull || this.ctx.doc.pictureInPictureElement === session.video);
      const state = {
        available,
        playing: available && !session.video.paused && !session.video.ended,
        bindings: available ? this.getForwardableBindings(session) : []
      };
      const serialized = JSON.stringify(state);
      if (serialized === this._lastState) return;
      this.ctx.win.top.postMessage({ id: 'h5ve:init-video-frame', state }, '*');
      this._lastState = serialized;
      this._announced = true;
    }

    createHotkeyEvent(payload) {
      const actions = this.ctx.hotkeys?.actions;
      if (!actions || !payload || !['keydown', 'keypress', 'keyup'].includes(payload.type)) return null;
      const key = actions.normalizeKey(payload.key);
      if (!Number.isInteger(payload.key) || key === null) return null;
      const code = key % SHIFT_MASK;
      return {
        type: payload.type,
        keyCode: code,
        which: code,
        code: typeof payload.code === 'string' && payload.code.length <= 64 ? payload.code : '',
        shiftKey: !!(key & SHIFT_MASK),
        ctrlKey: !!(key & CTRL_MASK),
        altKey: !!(key & ALT_MASK),
        metaKey: !!(key & META_MASK),
        repeat: payload.repeat === true,
        h5veForwarded: true,
        target: getDeepActiveElement(this.ctx.doc) || this.ctx.doc.body,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() {}
      };
    }

    getForwardableBindings(session) {
      const hotkeys = this.ctx.hotkeys;
      if (!hotkeys || !session?.video || this.ctx.hotkeyCaptureActive) return [];
      const actions = hotkeys.actions;
      const out = [];
      for (const def of actions.getDefinitions()) {
        const id = def.id;
        if (!isForwarded(id) || !actions.isEnabled(id)) continue;
        const digit = actions.getDigitActionIndex(id);
        if ((digit !== null || actions.isSeekRuleAction?.(id)) && !hotkeys.canSeekToPercent(session)) continue;
        if ((id.startsWith('seek') || id === 'previousFrame' || id === 'nextFrame') && session.canSeek?.() === false) continue;
        if ((id.endsWith('Rate') || isSpeedRuleId(id)) && session.isForcedLive?.()) continue;
        const keys = new Set([...actions.getActiveKeys(id), ...(digit === null ? [] : actions.getDigitFallbackKeys(digit))]);
        for (const key of keys) {
          const press = actions.getPressType(id);
          const owner = actions.getActionIdForKey(key, press);
          if (owner && owner !== id) continue;
          const ev = this.createHotkeyEvent({ type: 'keydown', key });
          if (ev && !hotkeys.shouldSkip(ev)) out.push({ key, action: id });
        }
      }
      return out;
    }

    findFrameBySource(source) {
      const frames = Array.from(this.ctx.doc.getElementsByTagName('iframe'));
      const direct = frames.find(f => { try { return f.contentWindow === source; } catch { return false; } });
      if (direct) return direct;
      return frames.find(f => {
        try {
          const target = f.contentWindow;
          for (let cur = source, d = 0; cur && d < 20; d++, cur = cur.parent) {
            if (cur === target) return true;
            if (cur === cur.parent) break;
          }
        } catch {}
        return false;
      }) || null;
    }

    findHotkeyTarget(key, action) {
      if (!isForwarded(action)) return null;
      let best = null;
      let bestScore = -1;
      for (const [source, state] of this.videoFrameStates) {
        if (!state.available || !state.bindings.some(b => b.key === key && b.action === action)) continue;
        const frame = this.findFrameBySource(source);
        if (!frame || frame.isConnected === false) continue;
        const cs = this.ctx.win.getComputedStyle?.(frame);
        if (cs && (cs.visibility === 'hidden' || cs.visibility === 'collapse' || cs.opacity === '0')) continue;
        const area = viewArea(this.ctx.win, this.ctx.doc, frame);
        if (area < MIN_VISIBLE_AREA) continue;
        const score = area + (state.playing ? 1e12 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = { source, origin: state.origin };
        }
      }
      return best;
    }

    forwardHotkey(ev, type, action = null) {
      if (!this.ctx.isTop || !['keydown', 'keypress', 'keyup'].includes(type)) return false;
      const token = ev.code || String(getKeyCode(ev));
      const key = this.ctx.hotkeys.actions.keyId(ev);
      const target = this._forwardedKeys.get(token) || (type === 'keydown' && action ? this.findHotkeyTarget(key, action) : null);
      if (!target) return false;
      try {
        target.source.postMessage({ id: 'h5ve:hotkey', event: { type, key, code: ev.code || '', repeat: ev.repeat === true } }, target.origin);
        if (type === 'keydown') this._forwardedKeys.set(token, target);
        if (type === 'keyup') this._forwardedKeys.delete(token);
        return true;
      } catch {
        this._forwardedKeys.delete(token);
        return false;
      }
    }

    resetForwardedHotkeys() {
      const targets = new Map(Array.from(this._forwardedKeys.values(), t => [t.source, t.origin]));
      this._forwardedKeys.clear();
      for (const [src, origin] of targets) {
        try { src.postMessage({ id: 'h5ve:reset-hotkeys' }, origin); } catch {}
      }
    }

    ensureFrameFullPage(source) {
      const frame = this.findFrameBySource(source);
      if (!frame) return null;
      if (!this.iframeFullPage || this.iframeFullPage.container !== frame) {
        this.iframeFullPage = new FullPage(this.ctx, frame, () => frame);
      }
      return this.iframeFullPage;
    }

    onMessage(ev) {
      const id = ev.data?.id;
      if (!ev.source || typeof id !== 'string' || !id.startsWith('h5ve:')) return;

      if (id === 'h5ve:hotkey' || id === 'h5ve:reset-hotkeys') {
        if (this.ctx.isTop || ev.source !== this.ctx.win.top) return;
        if (id === 'h5ve:reset-hotkeys') { this.ctx.hotkeys?.resetTransientState(); return; }
        const syn = this.createHotkeyEvent(ev.data.event);
        if (!syn) return;
        if (syn.type === 'keydown' && !this.getForwardableBindings(this.ctx.currentSession).some(b => b.key === this.ctx.hotkeys.actions.keyId(syn))) return;
        const method = { keydown: 'onKeyDown', keypress: 'onKeyPress', keyup: 'onKeyUp' }[syn.type];
        this.ctx.hotkeys?.[method](syn);
        return;
      }

      if (id === 'h5ve:init-video-frame') {
        if (!this.findFrameBySource(ev.source)) return;
        this.videoFrameSources.add(ev.source);
        const st = ev.data.state;
        this.videoFrameStates.set(ev.source, {
          available: st?.available === true,
          playing: st?.playing === true,
          origin: ev.origin && ev.origin !== 'null' ? ev.origin : '*',
          bindings: Array.isArray(st?.bindings) ? st.bindings.slice(0, 64).filter(b => Number.isInteger(b?.key) && isForwarded(b?.action)) : []
        });
        return;
      }

      if (id === 'h5ve:download-screenshot') {
        if (!this.ctx.isTop) return;
        const dataUrl = ev.data?.dataUrl;
        const filename = String(ev.data?.filename || 'screenshot.png').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 80) || 'screenshot.png';
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return;
        try {
          triggerAnchorDownload(this.ctx.doc, this.ctx.win, dataUrl, filename);
          const origin = ev.origin && ev.origin !== 'null' ? ev.origin : '*';
          ev.source.postMessage({ id: 'h5ve:download-screenshot-ack', reqId: ev.data?.reqId || '' }, origin);
        } catch {}
        return;
      }

      if (!this.videoFrameSources.has(ev.source)) return;
      if (id === 'h5ve:toggle-iframe-web-fullscreen') {
        this.ensureFrameFullPage(ev.source)?.toggle();
      } else if (id === 'h5ve:is-iframe-web-fullscreen') {
        if ((this.ctx.doc.body || this.ctx.doc.documentElement).classList.contains('gm-fp-body')) {
          this.ensureFrameFullPage(ev.source)?.toggle();
        }
      } else if (id === 'h5ve:play-next') {
        if (this.ctx.config.selectors.next) doClick(this.ctx.doc, this.ctx.config.selectors.next);
        else if (this.ctx.config.isNumURL) goNextByNumberedUrl(this.ctx.loc);
      } else if (id === 'h5ve:toggle-fullscreen') {
        this.ctx.currentSession?.toggleFullscreen();
      }
    }

    start() {
      this.ctx.win.addEventListener('message', this.onMessage, false);
      this._offChange = this.ctx.bus.on('videochange', this._onState);
      this._offScan = this.ctx.bus.on('videoscan', this._onState);
      this.ctx.doc.addEventListener?.('focusin', this._onState, true);
      this.ctx.doc.addEventListener?.('focusout', this._onState, true);
      if (this.ctx.currentSession?.video) this.announceVideoFrame();
    }

    stop() {
      this.ctx.win.removeEventListener('message', this.onMessage, false);
      this._offChange?.();
      this._offScan?.();
      this.ctx.doc.removeEventListener?.('focusin', this._onState, true);
      this.ctx.doc.removeEventListener?.('focusout', this._onState, true);
      this._offChange = this._offScan = null;
      this.resetForwardedHotkeys();
      this.videoFrameStates.clear();
      this.videoFrameSources.clear();
    }
  }

  return { FrameBridge };
})();

// === input/mouse.js ===
const mod_input_mouse = (() => {
  const { containsDeep, eventPath, getDeepActiveElement, isEditableTarget, isLinkActivationTarget, releasePlayerControlFocus, stopEvent } = mod_core_dom;
  const { mouseDblKeyId, mouseKeyId } = mod_core_keys;
  const { GESTURE_SURFACE_SELECTOR, canTakeOverLeftClick, isOverlayInteractiveNode } = mod_core_player_detect;

  const SUPPRESS_WINDOW = 150;
  const SINGLE_CLICK_DELAY = 200;
  const DOUBLE_CLICK_WINDOW = 200;
  const CLICK_DRAG_TOLERANCE = 24;
  const STRONG_CONTROL_SEL =
    'input, progress, textarea, select, button, label, summary, option, fieldset, a[href], area[href], [contenteditable]:not([contenteditable="false"]), [aria-haspopup], [aria-valuenow], [aria-valuemin], [aria-expanded], .upvote-button';
  const CONTROL_BAR_SEL = [
    '.ytp-chrome-bottom',
    '.ytp-chrome-top',
    '.ytp-chrome-controls',
    '.ytp-progress-bar-container',
    '.efyt-control-bar',
    '#ytp-efyt-controls',
    '.ytp-efyt-button',
    '.bpx-player-control-wrap',
    '.bpx-player-control-entity',
    '.bpx-player-control-top',
    '.bpx-player-control-bottom',
    '.bpx-player-sending-area',
    '.bpx-player-sending-bar',
    '.vjs-control-bar',
    '.vp-video__control-bar',
    '.dplayer-controller',
    '.dplayer-controller-mask',
    '.art-bottom',
    '.xgplayer-controls',
    '.plyr__controls',
    '.jw-controlbar',
    '.fp-controls',
    '.fluid_controls_container',
    '.txp_bottom',
    '.plugin_ctrl_txp_bottom',
    '.txp_controls',
    '.txp_progress',
    '.txp_progress_bar_container',
    '.txp_popup',
    '.barrage-control-v2',
    '.txp_contextmenu',
    '.kui-dashboard-dashboard-panel',
    '.kui-dashboard-bar-container',
    '.kui-dashboard-timer-container',
    '.kui-dashboard-right-panel',
    '.kui-top-0',
    '.kui-recommend-card-0',
    '.kui-frame-trial-end-card-0',
    '.kui-vip-layer-0',
    '.kui-end-layer-0',
    '.kui-iku-end-layer-0',
    '.kui-message-information-item',
    '[class*="XPlayer_bottom"]',
    '[class*="XPlayer_left"]',
    '[class*="XPlayer_right"]',
    '[class*="defaultController_playCtrl"]',
    '[class*="progressEx_container"]',
    '[class*="progressBar_"]',
    '.iqp-autoplay-sound-prompt',
    '[data-xplayer-control-key]',
    '.bar-bottom',
    '.operate-bar',
    '.video-bar',
    'media-control-bar',
    '.vds-controls-group',
    '[data-e2e="anchoring-playback-chrome"]',
    '[data-e2e="anchoring-progress-bar"]',
    '[data-e2e="anchoring-engagement-vertical"]',
    '[data-e2e="anchoring-scroll-controls"]',
    '[data-e2e="anchoring-description-layer"]',
    '[data-e2e="cinema-playback-control-speed"]',
    '[data-e2e="cinema-playback-control-volume"]',
    '[data-e2e="cinema-playback-control-captions"]',
    '[data-e2e="browse-close"]',
    '[data-e2e="browse-sound"]',
    '[data-e2e="browse-ellipsis"]',
    '[data-e2e="arrow-left"]',
    '[data-e2e="arrow-right"]',
    '[data-e2e="search-comment-container"]',
    'xg-controls',
    '.xgplayer-playswitch',
    '[data-e2e="video-switch-prev-arrow"]',
    '[data-e2e="video-switch-next-arrow"]',
    '[data-e2e="danmaku-container"]',
    '[data-e2e="xgplayer-page-full-screen"]',
    '[data-e2e="video-player-auto-play"]',
    '[data-e2e="video-avatar"]',
    '[data-e2e="live-avatar"]',
    '[data-e2e="web_homepage_hot"]',
    '[data-e2e="feed-follow-icon"]',
    '[data-e2e="video-player-digg"]',
    '[data-e2e="feed-comment-icon"]',
    '[data-e2e="video-player-collect"]',
    '[data-e2e="video-player-share"]',
    '[data-e2e="video-play-more"]',
    '[data-e2e="feed-video-nickname"]',
    '[data-e2e="video-desc"]',
    '[data-e2e="video-side-bar"]',
    '[data-e2e="comment-list"]',
    '#videoSideBar',
    '#videoSideCard',
    '.douyin_login_new_class'
  ].join(', ');
  const SEMANTIC_CONTROL_SEL = `${STRONG_CONTROL_SEL}, [role], [tabindex]`;
  const JS_HANDLER_RE = /^on(?:mouse|pointer|touch|click)/i;
  const DATASET_CTRL_RE = /^(?:btn|button|slider|progress|volume|danmaku|toolbar|tooltip|menu|skipAd|adSkip)|(?:Btn|Button|Slider|ControlBtn)$/i;
  const REACTIVE_STYLE_RE = /visibility|display|opacity|transform|translate|scale|width|height|bottom|top|left|right|-?margin/i;

   const markMouseEvent = event => {
    if (!event || event.h5veMouse === true) return event;
    try { Object.defineProperty(event, 'h5veMouse', { value: true, configurable: true, enumerable: false }); } catch {}
    return event;
  };

  const matches = (node, sel) => {
    try { return !!node?.matches?.(sel); } catch { return false; }
  };

  const isMedia = node => {
    const tag = String(node?.tagName || node?.nodeName || '').toLowerCase();
    return tag === 'video' || tag === 'audio' || tag === 'fake-iframe-video' || tag === 'fake-frame-video';
  };

  const rectOf = (node, requireSize = false) => {
    if (!node) return null;
    try {
      const r = node.getBoundingClientRect?.();
      if (r && Number.isFinite(r.width) && Number.isFinite(r.height)) {
        if (!requireSize || (r.width > 0 && r.height > 0)) {
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        }
      }
    } catch {}
    const w = Number(node.offsetWidth);
    const h = Number(node.offsetHeight);
    return Number.isFinite(w) && Number.isFinite(h) && (w > 0 || h > 0)
      ? { left: 0, top: 0, right: w, bottom: h, width: w, height: h }
      : null;
  };

  const readNodeMarks = node => {
    let style = '';
    let cls = '';
    let state = '';
    try { style = node.getAttribute?.('style') || ''; } catch {}
    try { cls = node.getAttribute?.('class') || ''; } catch {}
    try {
      const ds = node.dataset;
      if (ds && typeof ds === 'object') state = Object.keys(ds).map(k => `${k}=${String(ds[k]).slice(0, 32)}`).join(' ');
    } catch {}
    return { style, cls, state };
  };

   class MouseHotkeyManager {
    constructor(hotkeys) {
      this.hotkeys = hotkeys;
      this.ctx = hotkeys.ctx;
      this.gesture = null;
      this.suppress = null;
      this.pendingClick = null;
      this.pending = null;
      this.mediaRect = null;
      this._controlBlurSession = null;
      this._blurTimers = [];
      this._pointerButtons = 0;
      this._lastTabAt = 0;
      this._dispatching = false;
      this._bound = [];
      this._docBound = [];
      this.onDown = this.onDown.bind(this);
      this.onUp = this.onUp.bind(this);
      this.onMove = this.onMove.bind(this);
      this.onCancel = this.onCancel.bind(this);
      this.onFollowup = this.onFollowup.bind(this);
      this.onFocusIn = this.onFocusIn.bind(this);
      this.onKeyTrack = this.onKeyTrack.bind(this);
      this.onBlur = this.onBlur.bind(this);
    }

    start() {
      if (this._bound.length) return;
      const t = this.ctx.win;
      const bind = (type, fn, cap = true) => {
        try { t.addEventListener(type, fn, cap); this._bound.push([type, fn, cap]); } catch {}
      };
      const bindPassive = (type, fn) => {
        const opts = { capture: true, passive: true };
        try { t.addEventListener(type, fn, opts); this._bound.push([type, fn, opts]); } catch {}
      };
      bind('pointerdown', this.onDown);
      bind('mousedown', this.onDown);
      bindPassive('pointermove', this.onMove);
      bind('pointerup', this.onUp);
      bind('mouseup', this.onUp);
      bindPassive('pointercancel', this.onCancel);
      bindPassive('dragstart', this.onCancel);
      bindPassive('keydown', this.onKeyTrack);
      for (const type of ['click', 'auxclick', 'contextmenu', 'dblclick']) bind(type, this.onFollowup);
      // Non-capture blur so inner element focus changes never cancel gestures/suppression.
      bind('blur', this.onBlur, false);
      const d = this.ctx.doc;
      if (d?.addEventListener) {
        try { d.addEventListener('focusin', this.onFocusIn, true); this._docBound.push(['focusin', this.onFocusIn, true]); } catch {}
      }
    }

    stop() {
      for (const [type, fn, cap] of this._bound.splice(0)) {
        try { this.ctx.win.removeEventListener(type, fn, cap); } catch {}
      }
      for (const [type, fn, cap] of this._docBound.splice(0)) {
        try { this.ctx.doc?.removeEventListener?.(type, fn, cap); } catch {}
      }
      this.reset();
    }

    cancelPendingClick() {
      if (!this.pendingClick) return;
      clearTimeout(this.pendingClick.timer);
      this.pendingClick.cleanup?.();
      this.pendingClick = null;
    }

    clearBlurTimers() {
      for (const t of this._blurTimers.splice(0)) clearTimeout(t);
    }

    scheduleControlBlur(session, delays = [0, 60], retriesLeft = 16) {
      if (!session || this.ctx.hotkeyCaptureActive) return;
      this.clearBlurTimers();
      const run = left => {
        if (this.ctx.hotkeyCaptureActive) return;
        if ((this._pointerButtons & 1) || session.video?.seeking) {
          if (left > 0) {
            const retry = setTimeout(() => run(left - 1), 150);
            retry?.unref?.();
            this._blurTimers.push(retry);
          }
          return;
        }
        releasePlayerControlFocus(this.ctx.doc, session);
      };
      for (const delay of delays) {
        const t = setTimeout(() => run(retriesLeft), delay);
        t?.unref?.();
        this._blurTimers.push(t);
      }
    }

    onKeyTrack(ev) {
      if (ev?.key === 'Tab' || ev?.keyCode === 9) {
        this._lastTabAt = Date.now();
        this.clearBlurTimers();
      }
    }

    onMove(ev) {
      if (typeof ev?.buttons === 'number') {
        const prev = this._pointerButtons;
        this._pointerButtons = ev.buttons;
        // When dragging ends inside native UA shadow controls (where pointerup doesn't bubble),
        // the first pointermove with buttons === 0 cleanly releases sticky focus.
        if ((prev & 1) && !(ev.buttons & 1)) {
          const s = this._controlBlurSession || this.getSession(false);
          if (s) this.scheduleControlBlur(s, [0]);
        }
      }
    }

    onFocusIn(ev) {
      try {
        if (this.ctx.hotkeyCaptureActive || this._dispatching) return;
        // Respect keyboard Tab navigation for accessibility.
        if (Date.now() - this._lastTabAt < 400) return;
        const target = ev?.target;
        if (!target || target.nodeType !== 1 || isEditableTarget(target)) return;
        const session = this.getSession(false);
        if (!session?.video) return;
        const isNativeVideo = target === session.video;
        const inShell = isNativeVideo || (session.shell && session.shell !== this.ctx.doc?.body &&
          session.shell !== this.ctx.doc?.documentElement && (target === session.shell || containsDeep(session.shell, target)));
        if (!inShell) return;
        this._controlBlurSession = session;
        // For native <video controls>, UA Shadow DOM clicks never bubble pointerup/click to window,
        // and leaving focus on <video> lets Chromium C++ swallow Arrow/Space keys before window capture!
        // Blur shortly after focusin (and re-check after 180ms in case of brief seek) without breaking drags.
        this.scheduleControlBlur(session, isNativeVideo ? [60, 180] : [0, 80]);
      } catch {}
    }

    reset() {
      this.cancelPendingClick();
      this.clearBlurTimers();
      this._controlBlurSession = null;
      this._pointerButtons = 0;
      this.gesture = null;
      this.suppress = null;
      this.pending = null;
      this._dispatching = false;
    }

    onBlur(ev) {
      if (ev?.target && ev.target !== this.ctx.win) return;
      this.reset();
    }

    getSession(resolve = false) {
      return this.hotkeys?.getUsableSession?.(resolve) || this.hotkeys?.getSession?.() || this.ctx?.currentSession || null;
    }

    getPath(ev) {
      return eventPath(ev).filter(n => n && n.nodeType === 1);
    }

    isWithinClickDistance(x1, y1, x2, y2) {
      if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return true;
      return Math.hypot(x2 - x1, y2 - y1) <= CLICK_DRAG_TOLERANCE;
    }

    isForeignOverlay(ev, session) {
      if (!ev || !session?.video) return false;
      const rawPath = eventPath(ev);
      const video = session.video;
      if (rawPath.includes(video)) return false;

      // 1. Clicks inside third-party extension Shadow DOM widgets (e.g. Video Speed Controller, download/pip overlays)
      for (const node of rawPath) {
        if (node?.nodeType === 11 && node.host && !containsDeep(node, video)) return true;
        if (node?.nodeType === 1 && node !== video && node !== session.shell && node.shadowRoot && !containsDeep(node.shadowRoot, video)) {
          return true;
        }
      }

      // 2. Detached floating overlays mounted outside a dedicated player shell (e.g. extension panels / popups on body)
      const shell = session.shell;
      const body = this.ctx.doc?.body;
      const docEl = this.ctx.doc?.documentElement;
      if (shell && shell !== body && shell !== docEl) {
        const inShell = rawPath.some(n => n === shell || (n?.nodeType === 1 && containsDeep(shell, n)));
        if (!inShell && session.isEventInPlayer?.(ev) !== true) return true;
      }
      return false;
    }

    isInsidePlayer(ev, resolve = false) {
      const session = this.getSession(resolve);
      if (!session?.video) return false;
      if (this.isForeignOverlay(ev, session)) return false;
      try { if (session.isEventInPlayer?.(ev) || session.isEventOnVideoSurface?.(ev)) return true; } catch {}
      const path = eventPath(ev);
      if (path.includes(session.video)) return true;
      const shell = session.shell;
      if (!shell || shell === this.ctx.doc?.body || shell === this.ctx.doc?.documentElement) return false;
      return path.some(n => n?.nodeType === 1 && (n === shell || containsDeep(shell, n)));
    }

    isLinkTarget(ev) {
      if (!ev) return false;
      if (isLinkActivationTarget(ev)) return true;
      return this.getPath(ev).some(n =>
        matches(n, 'a[href], area[href], [role="link"]') ||
        (String(n.tagName || '').toLowerCase() === 'a' && !!(n.hasAttribute?.('href') || n.hasAttribute?.('xlink:href')))
      );
    }

    shouldOverrideLink(ev) {
      if (Number(ev?.button) !== 1) return false;
      try { return !!this.getSession()?.shouldOverrideMiddleLinkActivation?.(ev); } catch { return false; }
    }

    hasSemanticMarker(node, checkComputedCursor = false) {
      if (matches(node, SEMANTIC_CONTROL_SEL)) return true;
      try {
        for (const k of Object.keys(node)) if (JS_HANDLER_RE.test(k) && typeof node[k] === 'function') return true;
      } catch {}
      if (String(node.style?.cursor || '').toLowerCase() === 'pointer') return true;
      if (checkComputedCursor) {
        try {
          if (String(this.ctx.win?.getComputedStyle?.(node)?.cursor || '').toLowerCase() === 'pointer') return true;
        } catch {}
      }
      const ds = node.dataset;
      if (ds && typeof ds === 'object') {
        for (const k of Object.keys(ds)) if (DATASET_CTRL_RE.test(k)) return true;
      }
      return false;
    }

    isPictureLayer(node, surface) {
      if (!surface || !node) return false;
      const r = rectOf(node);
      if (!r) return false;
      const tol = Math.max(4, Math.min(surface.width, surface.height) * 0.03);
      if (Math.abs(r.left - surface.left) <= tol && Math.abs(r.top - surface.top) <= tol &&
          Math.abs(r.width - surface.width) <= tol && Math.abs(r.height - surface.height) <= tol) return true;
      const encloses = r.left <= surface.left + tol && r.right >= surface.right - tol &&
        r.top <= surface.top + tol && r.bottom >= surface.bottom - tol;
      const area = surface.width * surface.height;
      if (encloses && area > 0 && r.width * r.height <= area * 2.5) return true;
      // Also treat large inner video click areas (>= 75% width & height, e.g. excluding bottom bar) as picture surface.
      const within = r.left >= surface.left - tol && r.right <= surface.right + tol &&
        r.top >= surface.top - tol && r.bottom <= surface.bottom + tol;
      return within && r.width >= surface.width * 0.75 && r.height >= surface.height * 0.75;
    }

    isControlBarLayer(node, surface) {
      if (!surface || !node || this.isPictureLayer(node, surface)) return false;
      const r = rectOf(node);
      if (!r || r.width < surface.width * 0.5) return false;
      if (r.top >= surface.bottom - 1 || r.bottom <= surface.top + 1) return false;
      return r.top >= surface.top + surface.height * 0.55 || r.bottom <= surface.top + surface.height * 0.45;
    }

    isBorderLayer(node, surface) {
      if (!surface) return false;
      const r = rectOf(node);
      if (!r || this.isPictureLayer(node, surface)) return false;
      if (r.width >= surface.width * 0.7 && r.height >= surface.height * 0.7) return false;
      const tolX = Math.max(2, surface.width * 0.02);
      const tolY = Math.max(2, surface.height * 0.02);
      const freeL = r.left - surface.left >= tolX;
      const freeR = surface.right - r.right >= tolX;
      const freeT = r.top - surface.top >= tolY;
      const freeB = surface.bottom - r.bottom >= tolY;
      return freeL || freeR || freeT || freeB ||
        ((!freeB || !freeT) && r.width >= surface.width * 0.5) ||
        ((!freeL || !freeR) && r.height >= surface.height * 0.5);
    }

    isMeasurable(node) {
      const r = rectOf(node);
      return !!r && r.width >= 8 && r.height >= 8;
    }

    getPlayerRect(path) {
      const v = this.getSession()?.video;
      const box = v && rectOf(v, true);
      if (box && box.width > 8 && box.height > 8) return box;
      const media = path.find(n => isMedia(n) && this.isMeasurable(n));
      return (media && rectOf(media, true)) || this.mediaRect || null;
    }

    isOnNativeControls(ev, media) {
      if (!media?.controls && !matches(media, 'audio[controls], video[controls]')) return false;
      if (String(media.tagName || '').toUpperCase() === 'AUDIO') return true;
      const r = rectOf(media, true);
      const y = Number(ev?.clientY);
      if (!r || !Number.isFinite(y)) return true;
      return y >= r.bottom - Math.min(64, r.height * 0.25);
    }

    isInVisibleControlBarZone(ev, session, rect) {
      if (!ev || !session?.video || !rect) return false;
      const x = Number(ev.clientX);
      const y = Number(ev.clientY);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      // Clicks in chrome strips sitting below the <video> surface (e.g. toolbars/danmaku bars inside shell)
      if (y > rect.bottom + 1) return true;
      // Fast path: upper 65% of video surface never overlaps a bottom control bar
      if (y < rect.top + rect.height * 0.65) return false;
      const band = session.tip?.getVisibleControlBarBand?.(session.video, session.shell);
      return !!(band && x >= band.left - 2 && x <= band.right + 2 && y >= band.top - 2 && y <= band.bottom + 4);
    }

    isControlTarget(ev, snapshot, { allowControlBar = false } = {}) {
      if (this.isLinkTarget(ev) && !this.shouldOverrideLink(ev)) return true;
      const path = this.getPath(ev);
      const session = this.getSession();
      const video = session?.video || null;
      const shell = session?.shell || null;
      const body = this.ctx.doc?.body;
      const docEl = this.ctx.doc?.documentElement;
      const rect = this.getPlayerRect(path);
      if (rect) this.mediaRect = rect;
      if (snapshot?.changed) return true;

      // Pass 1: inspect full target->shell path for strong controls, iframes, ad/skip overlays & action text.
      // This prevents leaf <img>/<svg> elements inside buttons or ad overlays from short-circuiting parent checks.
      for (const node of path) {
        if (isMedia(node)) {
          if (this.isOnNativeControls(ev, node)) return true;
          break;
        }
        if (node === shell || node === body || node === docEl) break;
        if (matches(node, STRONG_CONTROL_SEL)) return true;
        if (!allowControlBar && matches(node, CONTROL_BAR_SEL)) return true;
        if (isOverlayInteractiveNode(node, { win: this.ctx.win, video, shell })) return true;
      }

      // Pass 2: geometric & semantic layer checks.
      const inBarZone = () => !allowControlBar && this.isInVisibleControlBarZone(ev, session, rect);
      for (const node of path) {
        if (isMedia(node)) return this.isOnNativeControls(ev, node) || inBarZone();
        if (node === body || node === docEl) break;
        if (matches(node, GESTURE_SURFACE_SELECTOR)) return inBarZone();
        if (String(node.tagName || '').toUpperCase() === 'CANVAS' && this.isPictureLayer(node, rect) && !this.hasSemanticMarker(node, false)) {
          return inBarZone();
        }
        if (this.isPictureLayer(node, rect)) return inBarZone();
        if (this.hasSemanticMarker(node, true)) return true;
        if (!this.isMeasurable(node)) continue;
        if (allowControlBar && this.isControlBarLayer(node, rect)) continue;
        if (this.isBorderLayer(node, rect)) return true;
      }
      return inBarZone();
    }

    takeSnapshot(path) {
      const marks = [];
      for (const node of path) {
        if (isMedia(node) || node === this.ctx.doc?.body || node === this.ctx.doc?.documentElement) break;
        marks.push({ node, ...readNodeMarks(node) });
      }
      return { marks, changed: false };
    }

    resolveSnapshot(snap) {
      if (!snap || snap.changed) return snap;
      for (const m of snap.marks) {
        const cur = readNodeMarks(m.node);
        const styleChanged = cur.style !== m.style && REACTIVE_STYLE_RE.test(`${cur.style} ${m.style}`);
        if (styleChanged || cur.cls !== m.cls || cur.state !== m.state) {
          snap.changed = true;
          break;
        }
      }
      return snap;
    }

    hasLeftDblBinding() {
      const dbl = mouseDblKeyId(0);
      const left = mouseKeyId(0);
      return (dbl !== null && this.hotkeys.actions.has(dbl, 'tap')) ||
        (left !== null && this.hotkeys.actions.has(left, 'dbl'));
    }

    hasDblBinding(button, key) {
      return (key !== null && this.hotkeys.actions.has(key, 'dbl')) || (button === 0 && this.hasLeftDblBinding());
    }

    allowsOnControls(key, button = -1) {
      // Left button drives player controls and uses single-click play/pause takeover;
      // never let it bypass control bar strips even if an allowOnControls action (e.g. webFullscreen)
      // is bound to left-click or double-click left.
      if (button === 0) return false;
      const id = this.hotkeys.actions.getActionIdForKey(key, 'tap') ||
        this.hotkeys.actions.getActionIdForKey(key, 'hold') ||
        this.hotkeys.actions.getActionIdForKey(key, 'dbl');
      return !!(id && this.hotkeys.actions.definitions.get(id)?.allowOnControls);
    }

    shouldTakeOverLeftHold(button, res) {
      return button === 0 && !!res?.hold && !res?.tap && this.ctx.config.flags?.takeOverLeftHoldOnVideo !== false;
    }

    startGesture(ev, key) {
      const button = Number(ev.button);
      const hasTap = this.hotkeys.actions.has(key, 'tap');
      const hasHold = this.hotkeys.actions.has(key, 'hold');
      const hasDbl = this.hasDblBinding(button, key);
      const session = this.getSession(true);
      if (button === 0 && !hasTap) {
        const adapterAllow = this.ctx.activeAdapter?.shouldTakeOverLeftClick?.(ev, session, this.ctx);
        if (adapterAllow === false) return null;
        const allowLeftTakeOver = this.ctx.config.flags?.takeOverLeftHoldOnVideo !== false;
        if (((hasHold && allowLeftTakeOver) || hasDbl) && !canTakeOverLeftClick(ev, session, this.ctx.win, this.ctx.doc)) {
          return null;
        }
      }

      const x = Number(ev.clientX);
      const y = Number(ev.clientY);
      const prev = this.pendingClick?.button === button ? this.pendingClick : null;
      const isDoubleClick = !!(hasDbl && prev && Date.now() - prev.time <= DOUBLE_CLICK_WINDOW &&
        this.isWithinClickDistance(prev.x, prev.y, x, y));
      this.cancelPendingClick();

      const media = this.getPath(ev).find(isMedia);
      const box = media && rectOf(media, true);
      if (box) this.mediaRect = box;

      // 1. Second click of a bound double-click (left or any mouse button): skip hold/tap pressInput so we never flicker or arm holdSpeed.
      if (isDoubleClick) {
        if (!session) return null;
        this.gesture = {
          button, key, token: `mouse:${button}`, tap: false, silent: false, takeOver: true,
          isDoubleClick: true, syntheticOnly: true, deferredTapKey: null, skipDefaultClick: false, session,
          fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y
        };
        this.suppress = null;
        stopEvent(ev);
        return { handled: true, tap: false, hold: false, dbl: true, session };
      }

      // 2. Double-click bound without hold (any mouse button):
      // defer single-click so a double-click executes cleanly with zero flicker.
      if (hasDbl && !hasHold) {
        if (!session) return null;
        this.gesture = {
          button, key, token: `mouse:${button}`, tap: false, silent: false, takeOver: true,
          isDoubleClick: false, syntheticOnly: true, deferredTapKey: hasTap ? key : null,
          skipDefaultClick: button !== 0 && !hasTap, session,
          fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y
        };
        this.suppress = null;
        stopEvent(ev);
        return { handled: true, tap: false, hold: false, dbl: true, session };
      }

      const res = this.hotkeys.pressInput(key, 'mouse', false, markMouseEvent(ev), session, { deferTapForDbl: hasDbl });
      if (res?.silent) {
        this.gesture = { button, key, token: res.token, tap: false, silent: true, takeOver: false, isDoubleClick: false, syntheticOnly: false, deferredTapKey: null, skipDefaultClick: false, fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y };
        this.suppress = null;
        stopEvent(ev);
        return res;
      }
      if (!res?.handled) return null;
      const takeOver = this.shouldTakeOverLeftHold(button, res) || (hasDbl && (button !== 0 || !hasTap));
      this.gesture = {
        button, key, token: res.token, tap: !!res.tap, silent: false, takeOver,
        isDoubleClick: false, syntheticOnly: false,
        deferredTapKey: hasDbl && hasTap ? key : null,
        skipDefaultClick: hasDbl && button !== 0 && !hasTap,
        session: res.session || null, fromPointer: ev.type === 'pointerdown', sawMouse: ev.type === 'mousedown', x, y
      };
      this.suppress = null;
      if (button !== 0 || res.tap || takeOver) stopEvent(ev);
      return res;
    }

    blurNonPlayerFocus(session) {
      try {
        const active = getDeepActiveElement(this.ctx.doc);
        if (active && active !== this.ctx.doc.body && active !== this.ctx.doc.documentElement &&
            active !== session.video && active !== session.shell) active.blur?.();
      } catch {}
    }

    handleTakeOverClick(gesture, ev) {
      const session = gesture.session || this.getSession();
      if (!session) return;
      const x = Number(ev?.clientX);
      const y = Number(ev?.clientY);
      if (!this.isWithinClickDistance(gesture.x, gesture.y, x, y)) {
        this.cancelPendingClick();
        return;
      }
      this.blurNonPlayerFocus(session);

      if (gesture.isDoubleClick) {
        this.cancelPendingClick();
        const leftDblKey = gesture.button === 0 ? mouseDblKeyId(0) : null;
        if (leftDblKey !== null && this.hotkeys.actions.has(leftDblKey, 'tap')) {
          this._dispatching = true;
          try {
            this.hotkeys.actions.handle({ h5veKeyId: leftDblKey, pressType: 'tap' }, session);
          } finally {
            this._dispatching = false;
          }
        } else if (gesture.key !== null && this.hotkeys.actions.has(gesture.key, 'dbl')) {
          this._dispatching = true;
          try {
            this.hotkeys.actions.handle({ h5veKeyId: gesture.key, pressType: 'dbl' }, session);
          } finally {
            this._dispatching = false;
          }
        }
        return;
      }

      this.cancelPendingClick();
      const video = session.video;
      const wasPaused = !!video?.paused;
      let externallyToggled = false;
      const onExternalState = () => {
        externallyToggled = true;
        if (this.pendingClick?.timer === timer) this.cancelPendingClick();
      };
      const cleanup = () => {
        video?.removeEventListener?.('play', onExternalState);
        video?.removeEventListener?.('pause', onExternalState);
      };
      if (!gesture.deferredTapKey && !gesture.skipDefaultClick && gesture.button === 0) {
        video?.addEventListener?.('play', onExternalState, { once: true });
        video?.addEventListener?.('pause', onExternalState, { once: true });
      }

      const timer = setTimeout(() => {
        if (this.pendingClick?.timer !== timer) return;
        this.pendingClick = null;
        cleanup();
        if (gesture.skipDefaultClick) return;
        if (gesture.deferredTapKey) {
          this._dispatching = true;
          try {
            this.hotkeys.actions.handle({ h5veKeyId: gesture.deferredTapKey, pressType: 'tap' }, session);
          } finally {
            this._dispatching = false;
          }
          return;
        }
        if (gesture.button !== 0) return;
        // If another extension/script or the site already toggled play/pause during the delay,
        // do NOT toggle again (which would cause stuck-playing / stuck-paused oscillation!).
        if (externallyToggled || (video && !!video.paused !== wasPaused)) return;
        this._dispatching = true;
        try {
          session.playPause?.();
        } finally {
          this._dispatching = false;
        }
      }, SINGLE_CLICK_DELAY);
      timer?.unref?.();
      this.pendingClick = { button: gesture.button, time: Date.now(), x, y, session, timer, cleanup };
    }

    abortGesture() {
      const g = this.gesture;
      this.gesture = null;
      this.pending = null;
      this.suppress = null;
      if (!g) return;
      this.hotkeys.cancelPendingTap(g.token);
      this.hotkeys.finishHoldInput(g.token);
      this.hotkeys._consumedKeys.delete(g.token);
    }

    onCancel() {
      this.cancelPendingClick();
      if (this.gesture) this.abortGesture();
    }

    onDown(ev) {
      try {
        if (this.ctx.hotkeyCaptureActive || this._dispatching || ev?.isTrusted === false) return;
        const button = Number(ev?.button);
        if (!ev || !Number.isInteger(button)) return;

        if (typeof ev.buttons === 'number') this._pointerButtons = ev.buttons;
        else if (button === 0) this._pointerButtons |= 1;

        // Track clicks/drags starting on non-editable player controls (sliders, volume bars, buttons)
        // so we can cleanly release sticky focus after release/click without breaking dragging or menus.
        if (button === 0) {
          if (isEditableTarget(ev.target) || eventPath(ev).some(isEditableTarget)) {
            this._controlBlurSession = null;
            this.clearBlurTimers();
          } else {
            const s = this.getSession(false);
            this._controlBlurSession = s?.video && this.isInsidePlayer(ev, false) ? s : null;
          }
        }

        if (ev.defaultPrevented) return;

        if (ev.type === 'mousedown' && this.gesture?.button === button && this.gesture.fromPointer && !this.gesture.sawMouse) {
          const pending = this.pending;
          this.pending = null;
          if (pending && this.resolveSnapshot(pending).changed) {
            this.abortGesture();
            return;
          }
          this.gesture.sawMouse = true;
          if (button !== 0 || this.gesture.tap || this.gesture.silent || this.gesture.takeOver) stopEvent(ev);
          return;
        }

        if (this.gesture) this.abortGesture();
        this.suppress = null;

        const key = mouseKeyId(button);
        const hasKeyBinding = key !== null && this.hotkeys.actions.has(key);
        const hasDblBinding = button === 0 && this.hasLeftDblBinding();
        if (key === null || (!hasKeyBinding && !hasDblBinding)) return;
        if (this.isLinkTarget(ev) && !this.shouldOverrideLink(ev)) return;
        if (!this.isInsidePlayer(ev, true)) return;

        const allowControlBar = this.allowsOnControls(key, button);
        if (ev.type === 'pointerdown') {
          const snap = this.takeSnapshot(this.getPath(ev));
          if (this.isControlTarget(ev, snap, { allowControlBar })) return;
          const res = this.startGesture(ev, key);
          this.pending = res?.handled && !this.gesture?.takeOver ? snap : null;
          return;
        }

        this.pending = null;
        if (!this.isControlTarget(ev, null, { allowControlBar })) this.startGesture(ev, key);
      } catch (err) {
        this.ctx.debug('mouse hotkey down failed:', err);
      }
    }

    onUp(ev) {
      try {
        if (this._dispatching || ev?.isTrusted === false) return;
        const button = Number(ev?.button);
        if (typeof ev?.buttons === 'number') this._pointerButtons = ev.buttons;
        else if (button === 0) this._pointerButtons &= ~1;
        if (button === 0 && this._controlBlurSession) {
          this.scheduleControlBlur(this._controlBlurSession);
        }
        const g = this.gesture;
        if (!g || !ev || g.button !== button) {
          if (ev?.type === 'mouseup' && this.suppress?.consumeUp && this.suppress.button === button && Date.now() <= this.suppress.until) {
            this.suppress.consumeUp = false;
            stopEvent(ev);
          }
          return;
        }
        this.gesture = null;
        this.pending = null;
        let res;
        if (g.syntheticOnly) {
          res = { handled: true, armed: false, tap: false, hold: false };
        } else {
          this._dispatching = true;
          try { res = this.hotkeys.releaseInput(g.key, 'mouse', markMouseEvent(ev)); } finally { this._dispatching = false; }
        }

        const shouldSuppress = !!(g.takeOver || res?.tap || res?.armed);
        this.suppress = shouldSuppress ? {
          button: g.button,
          until: Date.now() + SUPPRESS_WINDOW,
          consumeUp: ev.type === 'pointerup',
          consumeClick: true,
          consumeDbl: !!g.takeOver
        } : null;
        if (button !== 0 || shouldSuppress) stopEvent(ev);
        if (g.takeOver) {
          if (res?.armed) this.cancelPendingClick();
          else this.handleTakeOverClick(g, ev);
        }
      } catch (err) {
        this.ctx.debug('mouse hotkey up failed:', err);
      }
    }

    onFollowup(ev) {
      try {
        if (this._dispatching || ev?.isTrusted === false) return;
        if (ev?.type === 'click' && this._controlBlurSession) {
          const blurSession = this._controlBlurSession;
          this._controlBlurSession = null;
          this.scheduleControlBlur(blurSession);
        }
        if (ev?.type === 'contextmenu' && this.gesture?.button === 0) {
          this.abortGesture();
          return;
        }
        if (ev?.type === 'contextmenu' && this.gesture?.button === 2 &&
            (this.gesture.tap || this.gesture.takeOver || this.hotkeys.isHoldArmed?.(this.gesture.token))) {
          stopEvent(ev);
          return;
        }
        const s = this.suppress;
        if (!s) return;
        const now = Date.now();
        if (now > s.until) { this.suppress = null; return; }
        if (ev?.button !== undefined && Number(ev.button) !== s.button) return;
        if (ev?.type === 'dblclick') {
          if (!s.consumeDbl && !s.consumeClick) return;
          this.suppress = null;
          stopEvent(ev);
          return;
        }
        if (!s.consumeClick) return;
        stopEvent(ev);
        if (s.consumeDbl && ev?.type === 'click') {
          s.consumeClick = false;
          s.consumeUp = false;
          s.until = Math.min(s.until, now + 80);
        } else {
          this.suppress = null;
        }
      } catch {}
    }
  }

  return { MouseHotkeyManager };
})();

// === input/hotkeys.js ===
const mod_input_hotkeys = (() => {
  const { getDigitPercent, normalizeSetting } = mod_core_config;
  const { isTypingContext, releasePlayerControlFocus, stopEvent } = mod_core_dom;
  const { HOLD_DELAY, getDigitKeyIndex, getKeyCode } = mod_core_keys;
  const { PREPARE_PRESS_TYPE } = mod_input_actions;
  const { MouseHotkeyManager } = mod_input_mouse;

  const isPlainDigit = ev => !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey;
  const DOUBLE_PRESS_WINDOW = 200;

   const getEventToken = ev => {
    if (!ev) return '';
    if (ev.h5veMouse === true) return `mouse:${ev.button}`;
    if (typeof ev.code === 'string' && ev.code) return ev.code;
    return `key:${getKeyCode(ev)}`;
  };

   class HotkeyManager {
    constructor(ctx, actions, getSession) {
      this.ctx = ctx;
      this.actions = actions;
      this.getSession = getSession;
      this._bound = false;
      this.target = null;
      this._consumedKeys = new Map();
      this._heldKeys = new Map();
      this._pendingTaps = new Map();
      this._pendingDblArms = new Map();
      this._pendingDbls = new Map();
      this.onKeyDown = this.onKeyDown.bind(this);
      this.onKeyPress = this.onKeyPress.bind(this);
      this.onKeyUp = this.onKeyUp.bind(this);
      this.resetTransientState = this.resetTransientState.bind(this);
      this._docPipWins = new Map();
      this._onDocPipEnter = e => this.bindDocPipWindow(e?.window || this.ctx.win?.documentPictureInPicture?.window);
      try {
        this.mouse = new MouseHotkeyManager(this);
      } catch {
        this.mouse = null;
      }
    }

    getActiveDocPipWindow() {
      const pipWin = this.ctx.win?.documentPictureInPicture?.window;
      return pipWin && !pipWin.closed ? pipWin : null;
    }

    bindDocPipWindow(pipWin) {
      if (!pipWin || pipWin.closed || this._docPipWins.has(pipWin)) return;
      const cleanup = () => {
        pipWin.removeEventListener?.('keydown', this.onKeyDown, true);
        pipWin.removeEventListener?.('keypress', this.onKeyPress, true);
        pipWin.removeEventListener?.('keyup', this.onKeyUp, true);
        pipWin.removeEventListener?.('blur', this.resetTransientState);
        pipWin.removeEventListener?.('pagehide', onHide);
        this._docPipWins.delete(pipWin);
      };
      const onHide = () => {
        cleanup();
        this.resetTransientState();
      };
      this._docPipWins.set(pipWin, cleanup);
      pipWin.addEventListener?.('keydown', this.onKeyDown, true);
      pipWin.addEventListener?.('keypress', this.onKeyPress, true);
      pipWin.addEventListener?.('keyup', this.onKeyUp, true);
      pipWin.addEventListener?.('blur', this.resetTransientState);
      pipWin.addEventListener?.('pagehide', onHide);
    }

    isUsableSession(session) {
      if (!session?.video) return null;
      const inDocPip = !!this.getActiveDocPipWindow();
      if (!inDocPip && !session.isConnected?.()) return null;
      const ok = inDocPip ||
        (typeof session.isVisible !== 'function' || session.isVisible()) ||
        this.ctx.doc.pictureInPictureElement === session.video ||
        session.isWebFullscreen?.() ||
        session.fullScreen?.isFull?.();
      return ok ? session : null;
    }

    getUsableSession(resolve = false) {
      let session = this.isUsableSession(this.getSession());
      if (!session && resolve) {
        this.ctx.bus?.emit?.('resolveVideoSession');
        session = this.isUsableSession(this.getSession());
      }
      return session;
    }

    shouldSkip(event) {
      const code = getKeyCode(event);
      const key = this.actions.keyId(event);
      const hasAction = this.actions.has(key);
      const doc = event?.target?.ownerDocument || this.ctx.doc;
      if (!code || event.isComposing || code === 229 || event.defaultPrevented || (event.isTrusted === false && !event.h5veForwarded)) return true;
      if ((event.ctrlKey || event.metaKey || event.altKey) && !hasAction) return true;
      if (isTypingContext(doc, event)) return true;
      if (event.shiftKey && !hasAction && ![13, 37, 39].includes(code)) return true;
      return false;
    }

    getDigitSeekPercent(session, digit) {
      const rule = this.actions.getSeekRule?.(this.actions.getDigitActionId(digit));
      if (rule && Number.isFinite(rule.percent)) return rule.percent;
      try {
        const v = session?.getDigitSeekPercent?.(digit);
        if (v !== undefined && v !== null && v !== '') return normalizeSetting('digitPercent', v, digit * 10);
      } catch {}
      return getDigitPercent(this.ctx.GM || session?.ctx?.GM, digit);
    }

    canSeekToPercent(session) {
      if (typeof session?.seekToPercent !== 'function') return false;
      if (typeof session.canSeekToPercent === 'function') {
        try { return !!session.canSeekToPercent(); } catch { return false; }
      }
      const forced = session.isForcedLive?.() ?? !!session.ctx?.config?.isLive;
      const d = Number(session.video?.duration);
      return !forced && Number.isFinite(d) && d > 0;
    }

    tokenList(ev) {
      if (!ev) return [];
      if (ev.h5veMouse === true) return [`mouse:${ev.button}`];
      const list = [];
      if (typeof ev.code === 'string' && ev.code) list.push(`code:${ev.code}`, ev.code);
      if (typeof ev.key === 'string' && ev.key) list.push(`keyval:${ev.key}`);
      const code = getKeyCode(ev);
      if (code) list.push(`key:${code}`);
      return list;
    }

    consumeEvent(ev, pressType = 'tap') {
      for (const token of this.tokenList(ev)) {
        if (!this._consumedKeys.has(token)) this._consumedKeys.set(token, pressType);
      }
    }

    isOwned(ev) {
      return this.tokenList(ev).some(t => this._consumedKeys.has(t));
    }

    consumeFollowupEvent(ev) {
      if (!this.isOwned(ev)) return false;
      stopEvent(ev);
      return true;
    }

    // ---- Tap & hold scheduling (timer-driven, zero polling) ----

    beginHoldInput(token, key, session) {
      if (!token) return null;
      this.finishHoldInput(token);
      const entry = { token, key, session: session || null, armed: false, isSpeedHold: false, timer: null };
      entry.timer = setTimeout(() => {
        entry.timer = null;
        if (this._heldKeys.get(token) === entry) this.armHoldEntry(entry);
      }, HOLD_DELAY);
      entry.timer?.unref?.();
      this._heldKeys.set(token, entry);
      return entry;
    }

    armHoldEntry(entry) {
      if (!entry || entry.armed) return false;
      clearTimeout(entry.timer);
      entry.timer = null;
      this.cancelPendingTap(entry.token);
      const session = entry.session || this.getUsableSession();
      if (!session) return false;
      entry.armed = true;
      entry.session = session;
      this.cancelPendingDblArm(entry.token);
      this.cancelPendingDbl(entry.key, false);
      try {
        const handled = this.actions.handle({ h5veKeyId: entry.key, pressType: 'hold' }, session);
        if (handled === false && !this.actions.has(entry.key, 'hold')) {
          session.armHoldSpeed?.();
        }
        return true;
      } catch {
        entry.armed = false;
        return false;
      }
    }

    isHoldArmed(token) {
      return !!(token && this._heldKeys.get(token)?.armed);
    }

    finishHoldInput(token) {
      const entry = this._heldKeys.get(token);
      if (!entry) return null;
      clearTimeout(entry.timer);
      this._heldKeys.delete(token);
      if (entry.isSpeedHold || !this.actions.has(entry.key, 'hold')) {
        const session = entry.session || this.getSession();
        try { session?.endHoldSpeed?.(); } catch {}
      }
      return entry;
    }

    armPendingTap(token, tapId, key, session) {
      if (!token) return;
      this.cancelPendingTap(token);
      const entry = { tapId, key, session, timer: null };
      entry.timer = setTimeout(() => {
        if (this._pendingTaps.get(token) === entry) this._pendingTaps.delete(token);
      }, HOLD_DELAY);
      entry.timer?.unref?.();
      this._pendingTaps.set(token, entry);
    }

    cancelPendingTap(token) {
      const entry = token && this._pendingTaps.get(token);
      if (!entry) return false;
      clearTimeout(entry.timer);
      this._pendingTaps.delete(token);
      return true;
    }

    flushPendingTap(token) {
      const entry = token && this._pendingTaps.get(token);
      if (!entry) return null;
      clearTimeout(entry.timer);
      this._pendingTaps.delete(token);
      const session = entry.session || this.getSession();
      if (session) entry.handled = this.actions.handle({ h5veKeyId: entry.key, pressType: 'tap' }, session) !== false;
      return entry;
    }

    cancelPendingDblArm(token) {
      return !!(token && this._pendingDblArms.delete(token));
    }

    cancelPendingDbl(key = null, flushTap = true) {
      if (key != null) {
        const entry = this._pendingDbls.get(key);
        if (!entry) return false;
        clearTimeout(entry.timer);
        this._pendingDbls.delete(key);
        if (flushTap && entry.tapId && entry.session) {
          this.actions.handle({ h5veKeyId: entry.key, pressType: 'tap' }, entry.session);
        }
        return true;
      }
      for (const entry of this._pendingDbls.values()) clearTimeout(entry.timer);
      this._pendingDbls.clear();
      return true;
    }

    armPendingDbl(key, tapId, session) {
      this.cancelPendingDbl(key, false);
      const entry = { key, tapId, session, timer: null };
      entry.timer = setTimeout(() => {
        if (this._pendingDbls.get(key) !== entry) return;
        this._pendingDbls.delete(key);
        if (tapId && session) {
          this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session);
        }
      }, DOUBLE_PRESS_WINDOW);
      entry.timer?.unref?.();
      this._pendingDbls.set(key, entry);
    }

    // ---- Unified physical press / release ----

    pressInput(key, source, repeat = false, event = null, resolved = null, { deferTapForDbl = false } = {}) {
      const tapId = this.actions.getActionIdForKey(key, 'tap');
      const holdId = this.actions.getActionIdForKey(key, 'hold');
      const dblId = this.actions.getActionIdForKey(key, 'dbl');
      if (!tapId && !holdId && !dblId) {
        if (source === 'mouse' && event) {
          this.consumeEvent(event, 'tap');
          return { handled: false, tap: false, hold: false, token: getEventToken(event) || `input:${key}`, silent: true };
        }
        return { handled: false, tap: false, hold: false };
      }
      this.resetSpeed(key);
      for (const otherKey of Array.from(this._pendingDbls.keys())) {
        if (otherKey !== key) this.cancelPendingDbl(otherKey, true);
      }

      const session = resolved || this.getUsableSession(!repeat);
      if (!session) return { handled: false, tap: !!tapId, hold: !!holdId, dbl: !!dblId, missingSession: true };
      const token = getEventToken(event) || `input:${key}`;

      if (repeat) {
        if (holdId) {
          this.cancelPendingTap(token);
          this.cancelPendingDblArm(token);
          const entry = this._heldKeys.get(token);
          if (entry) this.armHoldEntry(entry);
          return { handled: true, tap: false, hold: true, session };
        }
        if (dblId && this._pendingDblArms.has(token)) {
          this.cancelPendingDblArm(token);
          if (!this.actions.isRepeatable(tapId)) {
            if (event) { this.consumeEvent(event, 'tap'); stopEvent(event); }
            return { handled: true, tap: !!tapId, hold: false, repeated: true, session };
          }
          if (event) this.consumeEvent(event, 'tap');
          const handled = this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session) !== false;
          return { handled, tap: true, hold: false, repeated: true, session };
        }
        if (!this.actions.isRepeatable(tapId)) {
          if (event) { this.consumeEvent(event, 'tap'); stopEvent(event); }
          return { handled: true, tap: true, hold: false, repeated: true, session };
        }
        if (event) this.consumeEvent(event, 'tap');
        const handled = this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session) !== false;
        return { handled, tap: true, hold: false, repeated: true, session };
      }

      // Second quick press within DOUBLE_PRESS_WINDOW fires double-press immediately (for keyboard; mouse.js coordinates pointer double-clicks).
      if (source !== 'mouse' && dblId && this._pendingDbls.has(key)) {
        this.cancelPendingDbl(key, false);
        this.cancelPendingDblArm(token);
        if (event) this.consumeEvent(event, 'dbl');
        const dblHandled = this.actions.handle({ h5veKeyId: key, pressType: 'dbl' }, session) !== false;
        if (event) {
          this.ctx.debug('hotkey captured (dbl):', this.actions.formatKey(key));
          stopEvent(event);
        }
        return { handled: true, tap: false, hold: false, dbl: true, dblHandled, session, token };
      }

      if (event) this.consumeEvent(event, holdId && !tapId && !dblId ? 'hold' : 'tap');
      if (holdId) {
        const entry = this.beginHoldInput(token, key, session);
        const prepared = this.actions.handle({ h5veKeyId: key, pressType: PREPARE_PRESS_TYPE }, session);
        if (entry && prepared) entry.isSpeedHold = true;
      }

      let pendingTap = false;
      let tapHandled = false;
      if (source !== 'mouse' && dblId) {
        this._pendingDblArms.set(token, { key, tapId, session });
      } else if (source === 'mouse' && deferTapForDbl) {
        pendingTap = !!tapId;
      } else if (tapId && holdId) {
        this.armPendingTap(token, tapId, key, session);
        pendingTap = true;
      } else if (tapId) {
        tapHandled = this.actions.handle({ h5veKeyId: key, pressType: 'tap' }, session) !== false;
      }

      if (event) {
        this.ctx.debug('hotkey captured:', this.actions.formatKey(key));
        if (source !== 'mouse') stopEvent(event);
      }
      return { handled: true, tap: !!tapId, hold: !!holdId, dbl: !!dblId, pendingTap, tapHandled, session, token };
    }

    releaseInput(key, _source, event = null) {
      const token = getEventToken(event) || `input:${key}`;
      const pending = this.flushPendingTap(token);
      const dblArm = this._pendingDblArms.get(token);
      this._pendingDblArms.delete(token);
      const entry = this.finishHoldInput(token);
      const pressType = this._consumedKeys.get(token) || null;
      for (const t of this.tokenList(event)) this._consumedKeys.delete(t);
      this._consumedKeys.delete(token);
      if (dblArm && !entry?.armed) {
        this.armPendingDbl(dblArm.key, dblArm.tapId, dblArm.session);
        return { handled: true, armed: false, tap: false, dblPending: true, hold: !!entry };
      }
      if (pending) return { handled: true, armed: false, tap: true, tapHandled: pending.handled !== false, hold: !!entry };
      if (entry) return { handled: true, armed: entry.armed, tap: false, hold: true };
      return { handled: pressType !== null, armed: false, tap: pressType === 'tap', hold: false };
    }

    // ---- Keyboard event listeners ----

    onKeyDown(event) {
      try {
        if (this.ctx.hotkeyCaptureActive) return;
        const code = getKeyCode(event);
        const key = this.actions.keyId(event);
        const hasAction = this.actions.has(key);
        const digitKey = getDigitKeyIndex(event);
        const eventDoc = event?.target?.ownerDocument || this.ctx.doc;
        const canResolve = !event.defaultPrevented && !event.isComposing &&
          !isTypingContext(eventDoc, event) &&
          (hasAction || (isPlainDigit(event) && digitKey !== null));
        const session = this.getUsableSession(canResolve);
        const skip = this.shouldSkip(event);
        if (event.repeat) this.consumeFollowupEvent(event);
        if (skip) return;
        this.resetSpeed(key);

        if (this.ctx.frameBridge?.forwardHotkey(event, 'keydown')) {
          this.consumeEvent(event, this.actions.getActionIdForKey(key, 'tap') ? 'tap' : 'hold');
          stopEvent(event);
          return;
        }
        if (!session) {
          const digit = isPlainDigit(event) ? this.actions.getDigitFallbackIndexForKey(code) : null;
          const fwd = this.actions.getActionIdForKey(key, 'tap') || this.actions.getActionIdForKey(key, 'hold') || (digit !== null ? `seekPercent${digit}` : null);
          if (fwd && this.ctx.frameBridge?.forwardHotkey(event, 'keydown', fwd)) {
            this.consumeEvent(event, this.actions.getActionIdForKey(key, 'tap') ? 'tap' : 'hold');
            stopEvent(event);
          }
          return;
        }

        const tapId = this.actions.getActionIdForKey(key, 'tap');
        const isSeekRuleTap = this.actions.getDigitActionIndex(tapId) !== null || !!this.actions.isSeekRuleAction?.(tapId);
        const fallbackDigit = !hasAction && isPlainDigit(event) ? this.actions.getDigitFallbackIndexForKey(code) : null;
        const fallbackPct = fallbackDigit !== null ? this.getDigitSeekPercent(session, fallbackDigit) : null;
        const hasPercentFallback = fallbackDigit !== null && fallbackPct !== null && this.canSeekToPercent(session);

        if (!hasAction && !hasPercentFallback) return;
        this.mouse?.cancelPendingClick?.();
        releasePlayerControlFocus(eventDoc, session);

        if (isSeekRuleTap && !this.actions.getActionIdForKey(key, 'hold') && !this.actions.getActionIdForKey(key, 'dbl')) {
          if (event.repeat) {
            if (this.isOwned(event)) { this.consumeEvent(event, 'tap'); stopEvent(event); }
            return;
          }
          if (!this.canSeekToPercent(session)) return;
          if (this.actions.handle(event, session) === false) return;
          this.consumeEvent(event, 'tap');
          stopEvent(event);
          return;
        }

        if (hasPercentFallback) {
          if (event.repeat) {
            if (this.isOwned(event)) { this.consumeEvent(event, 'tap'); stopEvent(event); }
            return;
          }
          if (session.seekToPercent(fallbackPct) === false) return;
          this.consumeEvent(event, 'tap');
          stopEvent(event);
          return;
        }

        this.pressInput(key, 'keyboard', event.repeat, event, session);
      } catch (err) {
        this.ctx.debug('hotkey keydown failed:', err);
      }
    }

    onKeyPress(event) {
      try {
        if (this.ctx.hotkeyCaptureActive) return;
        this.ctx.frameBridge?.forwardHotkey(event, 'keypress');
        this.consumeFollowupEvent(event);
      } catch {}
    }

    onKeyUp(event) {
      try {
        if (this.ctx.hotkeyCaptureActive) return;
        this.ctx.frameBridge?.forwardHotkey(event, 'keyup');
        const tokens = this.tokenList(event);
        let owned = false;
        for (const token of tokens) {
          if (this._pendingTaps.has(token)) { this.flushPendingTap(token); owned = true; }
          const dblArm = this._pendingDblArms.get(token);
          if (dblArm) {
            this._pendingDblArms.delete(token);
            const entry = this.finishHoldInput(token);
            if (!entry?.armed) this.armPendingDbl(dblArm.key, dblArm.tapId, dblArm.session);
            owned = true;
          } else if (this._heldKeys.has(token)) {
            this.finishHoldInput(token);
            owned = true;
          }
          if (this._consumedKeys.has(token)) owned = true;
        }
        for (const token of tokens) this._consumedKeys.delete(token);
        if (owned) stopEvent(event);
      } catch {}
    }

    resetSpeed(preservedKey = null) {
      if (preservedKey != null && this.actions.getActionIdForKey(preservedKey, 'hold')) return;
      for (const entry of this._pendingTaps.values()) clearTimeout(entry.timer);
      this._pendingTaps.clear();
      this._pendingDblArms.clear();
      if (preservedKey == null) {
        this.cancelPendingDbl(null, false);
      } else {
        for (const k of Array.from(this._pendingDbls.keys())) {
          if (k !== preservedKey) this.cancelPendingDbl(k, true);
        }
      }
      const held = Array.from(this._heldKeys.values());
      this._heldKeys.clear();
      for (const entry of held) {
        clearTimeout(entry.timer);
        if (entry.isSpeedHold || !this.actions.has(entry.key, 'hold')) {
          try { entry.session?.endHoldSpeed?.(); } catch {}
        }
      }
      try { this.getSession()?.resetTemporarySpeed?.(); } catch {}
    }

    resetTransientState() {
      this.ctx.frameBridge?.resetForwardedHotkeys();
      this.mouse?.reset();
      this.resetSpeed();
      this._consumedKeys.clear();
    }

    start() {
      if (this._bound) return;
      this._bound = true;
      this.target = this.ctx.win;
      this.target.addEventListener('keydown', this.onKeyDown, true);
      this.target.addEventListener('keypress', this.onKeyPress, true);
      this.target.addEventListener('keyup', this.onKeyUp, true);
      this.target.addEventListener('blur', this.resetTransientState);
      this.ctx.doc.addEventListener('visibilitychange', this.resetTransientState);
      this.ctx.win?.documentPictureInPicture?.addEventListener?.('enter', this._onDocPipEnter);
      const existingPip = this.getActiveDocPipWindow();
      if (existingPip) this.bindDocPipWindow(existingPip);
      this.mouse?.start();
    }

    stop() {
      if (!this._bound) return;
      this._bound = false;
      this.target?.removeEventListener('keydown', this.onKeyDown, true);
      this.target?.removeEventListener('keypress', this.onKeyPress, true);
      this.target?.removeEventListener('keyup', this.onKeyUp, true);
      this.target?.removeEventListener('blur', this.resetTransientState);
      this.target = null;
      this.ctx.doc.removeEventListener('visibilitychange', this.resetTransientState);
      this.ctx.win?.documentPictureInPicture?.removeEventListener?.('enter', this._onDocPipEnter);
      for (const cleanup of Array.from(this._docPipWins.values())) {
        try { cleanup(); } catch {}
      }
      this._docPipWins.clear();
      this.mouse?.stop();
      this.resetTransientState();
    }
  }

  return { HotkeyManager };
})();

// === player/audio-boost.js ===
const mod_player_audio_boost = (() => {
  const windows = new WeakMap();
  const handles = new WeakMap();
  const MAX_GAIN = 4;

  const resolveCtor = win => {
    const Ctor = win && (win.AudioContext || win.webkitAudioContext);
    return typeof Ctor === 'function' ? Ctor : null;
  };

   const canUseAudioBoost = (win, userActivated) => {
    try {
      const ua = win?.navigator?.userActivation;
      if (ua && typeof ua.hasBeenActive === 'boolean') return ua.hasBeenActive;
    } catch {}
    return !!userActivated;
  };

   const hasKnownMediaSource = video =>
    !!(video && (video.srcObject || video.currentSrc || video.src));

   const canBoostMediaSource = (ctx, video) => {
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

   class VolumeBoost {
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

   const getVolumeBoost = (win, video) => {
    if (!win || !video) return null;
    let handle = handles.get(video);
    if (!handle) handles.set(video, (handle = new VolumeBoost(win, video)));
    return handle;
  };

  return { canUseAudioBoost, hasKnownMediaSource, canBoostMediaSource, getVolumeBoost };
})();

// === player/memory.js ===
const mod_player_memory = (() => {
  const READY_EVENTS = ['loadedmetadata', 'canplay', 'playing'];
  const INPUT_EVENTS = ['pointerdown', 'mousedown', 'keydown'];

  // Shared site-level preference memory & restore-window watcher for playback rate and volume.
   class SiteMemory {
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

  return { SiteMemory };
})();

// === player/rotation.js ===
const mod_player_rotation = (() => {
  const { findVideoRenderCanvas } = mod_core_player_detect;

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

   class VideoRotator {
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

  return { VideoRotator };
})();

// === player/seek.js ===
const mod_player_seek = (() => {
  const { clamp } = mod_core_config;
  const { containsDeep, eventPath } = mod_core_dom;
  const { getKeyCode } = mod_core_keys;

  const PLAY_CTRL_SEL = 'button, summary, a[href], area[href], input, textarea, select, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [contenteditable], [aria-haspopup]';
  const PENDING_SEEK_TTL = 2500;

   class SeekController {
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

  return { SeekController };
})();

// === player/tip.js ===
const mod_player_tip = (() => {
  const { climbUp, closest, containsDeep, getStyle } = mod_core_dom;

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

   class TipManager {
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

  return { TipManager };
})();

// === player/session.js ===
const mod_player_session = (() => {
  const { clamp, getDigitPercent, getSetting, normalizeSetting } = mod_core_config;
  const { INTERACTIVE_SELECTOR, LINK_SELECTOR, clickDualButton, containsDeep, doClick, eventPath, goNextByNumberedUrl, isLinkActivationTarget, isVisibleEnough, nodeMetaText } = mod_core_dom;
  const { getKeyCode } = mod_core_keys;
  const { findBuiltInShell, findVisiblePlayTrigger, hasVideoSource, isVideoRendered } = mod_core_player_detect;
  const { canBoostMediaSource, canUseAudioBoost, getVolumeBoost, hasKnownMediaSource } = mod_player_audio_boost;
  const { FullPage, FullScreen } = mod_player_fullscreen;
  const { SiteMemory } = mod_player_memory;
  const { VideoRotator } = mod_player_rotation;
  const { captureVideoScreenshot } = mod_player_screenshot;
  const { SeekController } = mod_player_seek;
  const { TipManager } = mod_player_tip;

  const RATE_META_RE = /speed|playback[-_]?rate|倍速|播放速度/i;
  const RATE_TEXT_RE = /^(?:\d+(?:\.\d+)?\s*x|0?\.\d+|[1-9](?:\.\d+)?|normal|正常|原速)$/i;
  const VOL_META_RE = /volume|mute|sound|音量|静音/i;
  const sameNum = (a, b, eps = 0.001) => Math.abs(Number(a) - Number(b)) < eps;

   class PlayerSession {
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

  return { PlayerSession };
})();

// === ui/panel.css.js ===
const mod_ui_panel_css = (() => {
  const PANEL_CSS = `
  .h5-enhanced-sidebar {
    --bg: #fff; --sf: #f6f7f9; --sf2: #eceef2; --bd: #e4e7ec; --bd2: #d3d8e0;
    --tx: #14161a; --mt: #6b7280; --ac: #2f6bff; --ac2: rgba(47,107,255,0.1);
    --hd: #b26a00; --hd2: #fff5e6; --dg: #e5484d; --dg2: rgba(229,72,77,0.1);
    position: fixed; top: 0; right: 0; width: min(780px, 100vw); height: 100%;
    background: var(--bg); box-shadow: -8px 0 32px rgba(15,23,42,0.18);
    z-index: 2147483647; display: flex; flex-direction: column;
    transform: translateX(102%); transition: transform 0.3s cubic-bezier(0.25,0.8,0.25,1);
    font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    color: var(--tx); text-align: left; box-sizing: border-box;
  }
  .h5-enhanced-sidebar.active { transform: translateX(0); }
  .h5-enhanced-sidebar :is(*, *::before, *::after) { box-sizing: border-box; }
  .h5-sidebar-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 16px 20px 14px; border-bottom: 1px solid var(--bd); flex: none; }
  .h5-sidebar-title { margin: 0; font-size: 15px; font-weight: 650; }
  .h5-sidebar-subtitle { margin: 2px 0 0; font-size: 11.5px; color: var(--mt); }
  .h5-sidebar-close { flex: none; width: 28px; height: 28px; margin: -2px -4px 0 0; border: 1px solid transparent; border-radius: 8px; background: none; color: var(--mt); font-size: 18px; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.15s, color 0.15s; }
  .h5-sidebar-close:hover { background: var(--dg2); color: var(--dg); }
  .h5-tabs { display: flex; padding: 10px 20px; border-bottom: 1px solid var(--bd); flex: none; }
  .h5-tabs-inner { display: flex; gap: 2px; padding: 3px; width: 100%; background: var(--sf); border-radius: 10px; }
  .h5-tab { flex: 1; height: 28px; padding: 0 12px; border: 0; border-radius: 8px; background: none; color: var(--mt); font: 600 12.5px inherit; cursor: pointer; transition: background 0.15s, color 0.15s; }
  .h5-tab:hover { color: var(--tx); }
  .h5-tab.active { background: var(--bg); color: var(--ac); box-shadow: 0 1px 2px rgba(15,23,42,0.1); }
  .h5-sidebar-body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px 28px; }
  .h5-sidebar-body::-webkit-scrollbar { width: 10px; }
  .h5-sidebar-body::-webkit-scrollbar-thumb { background: var(--bd2); border-radius: 999px; border: 3px solid var(--bg); }
  .h5-card { border: 1px solid var(--bd); border-radius: 12px; background: var(--bg); margin: 0 0 14px; }
  .h5-card-head { padding: 12px 16px 10px; border-bottom: 1px solid var(--bd); }
  .h5-card-title { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--mt); }
  .h5-card-hint { margin: 3px 0 0; font-size: 11.5px; color: var(--mt); }
  .h5-card-body { padding: 2px 16px; }
  .h5-card-body.h5-card-body-flush { padding: 0; }
  .h5-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; }
  .h5-row + .h5-row, .h5-hk-row + .h5-hk-row { border-top: 1px solid var(--bd); }
  .h5-row-text, .h5-hk-main { min-width: 0; }
  .h5-row-label { display: block; font-size: 13px; font-weight: 550; }
  .h5-row-desc { display: block; margin-top: 2px; font-size: 11.5px; color: var(--mt); }
  .h5-row-control { flex: none; display: flex; align-items: center; min-height: 30px; gap: 6px; }
  .h5-unit { flex: none; min-width: 11px; font-size: 11.5px; color: var(--mt); }
  .h5-input { height: 30px; width: 78px; padding: 0 8px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--bg); color: var(--tx); font: 13px inherit; text-align: center; outline: none; transition: border-color 0.15s, box-shadow 0.15s; }
  .h5-input:focus, .h5-select:focus, .h5-search:focus { border-color: var(--ac); box-shadow: 0 0 0 3px var(--ac2); }
  .h5-switch { appearance: none; -webkit-appearance: none; position: relative; flex: none; width: 38px; height: 22px; margin: 0; border: 1px solid var(--bd2); border-radius: 999px; background: var(--sf2); cursor: pointer; outline: none; transition: background 0.18s, border-color 0.18s; }
  .h5-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 999px; background: #fff; box-shadow: 0 1px 2px rgba(15,23,42,0.28); transition: transform 0.18s; }
  .h5-switch:checked { background: var(--ac); border-color: var(--ac); }
  .h5-switch:checked::after { transform: translateX(16px); }
  .h5-switch:focus-visible { box-shadow: 0 0 0 3px var(--ac2); }
  .h5-digit-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; padding: 10px 0; }
  .h5-digit-cell { display: flex; align-items: center; gap: 6px; }
  .h5-digit-key { font-size: 11.5px; font-weight: 600; color: var(--mt); width: 12px; text-align: center; flex: none; }
  .h5-digit-cell .h5-input { width: 100%; min-width: 0; padding: 0 4px; }
  .h5-btn { height: 28px; padding: 0 10px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--bg); color: var(--tx); font: 500 12px inherit; cursor: pointer; white-space: nowrap; transition: background 0.15s, border-color 0.15s, color 0.15s; }
  .h5-btn:hover { background: var(--sf); }
  .h5-btn:disabled { opacity: 0.45; cursor: default; }
  .h5-btn.is-danger { color: var(--dg); border-color: rgba(229,72,77,0.35); background: var(--dg2); }
  .h5-toolbar { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-bottom: 1px solid var(--bd); }
  .h5-search { flex: 1; min-width: 0; height: 30px; padding: 0 10px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--sf); color: var(--tx); font: 12.5px inherit; outline: none; transition: border-color 0.15s, box-shadow 0.15s, background 0.15s; }
  .h5-search:focus { background: var(--bg); }
  .h5-search-count, .h5-page-size-label { flex: none; font-size: 11.5px; color: var(--mt); white-space: nowrap; }
  .h5-hk-nav { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; padding: 8px 16px; border-bottom: 1px solid var(--bd); background: var(--sf); }
  .h5-hk-nav-left, .h5-pager { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .h5-hk-head, .h5-hk-row { display: grid; align-items: center; gap: 10px; grid-template-columns: 42px minmax(185px, 1fr) minmax(220px, 1.35fr) 76px; }
  .h5-hk-head { padding: 7px 16px; border-bottom: 1px solid var(--bd); }
  .h5-hk-head span { font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--mt); }
  .h5-hk-head span:nth-child(1) { text-align: center; }
  .h5-hk-head span:nth-child(4) { text-align: right; }
  .h5-hk-body { padding: 4px 8px 8px; }
  .h5-hk-row { min-height: 76px; padding: 8px 8px; border-radius: 8px; }
  .h5-hk-row:hover { background: var(--sf); }
  .h5-hk-row.is-off :is(.h5-hk-main, .h5-hk-keys) { opacity: 0.5; }
  .h5-hk-toggle { display: flex; align-items: center; justify-content: center; }
  .h5-hk-name { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 550; line-height: 1.3; }
  .h5-hk-name-text, .h5-chip-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .h5-badge { flex: none; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; background: var(--sf2); color: var(--mt); }
  .h5-badge.is-hold { background: var(--hd2); color: var(--hd); }
  .h5-hk-desc { display: block; margin-top: 2px; font-size: 11.5px; color: var(--mt); line-height: 1.35; overflow: hidden; }
  .h5-hk-main .h5-hk-desc { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; min-height: 2.7em; }
  .h5-hk-desc.is-error, .h5-status.is-error { color: var(--dg); }
  .h5-hk-keys { display: flex; flex-wrap: wrap; align-items: center; align-content: center; gap: 5px; min-width: 0; min-height: 60px; }
  .h5-hk-keys .h5-hk-desc { margin-top: 0; white-space: nowrap; text-overflow: ellipsis; }
  .h5-chip { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; min-width: 0; padding: 2px 3px 2px 8px; border: 1px solid var(--bd2); border-radius: 999px; background: var(--bg); font-size: 11.5px; color: var(--tx); }
  .h5-chip.is-hold { border-color: rgba(178,106,0,0.35); background: var(--hd2); color: var(--hd); }
  .h5-chip.is-dbl { border-color: rgba(47,107,255,0.35); background: var(--ac2); color: var(--ac); }
  .h5-chip-tag { flex: none; padding: 0 5px; border-radius: 999px; font-size: 10px; font-weight: 700; line-height: 16px; background: rgba(178,106,0,0.14); color: var(--hd); }
  .h5-chip.is-dbl .h5-chip-tag { background: rgba(47,107,255,0.14); color: var(--ac); }
  .h5-chip-label { font: 11.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  .h5-chip-x { flex: none; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 999px; background: none; color: currentColor; opacity: 0.55; font-size: 12px; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
  .h5-chip-x:hover { opacity: 1; background: var(--dg2); color: var(--dg); }
  .h5-chip.is-recording { padding: 2px 8px; border-style: dashed; border-color: var(--ac); background: var(--ac2); color: var(--ac); font-weight: 600; cursor: pointer; font-family: inherit; animation: h5-pulse 1.4s ease-in-out infinite; }
  @keyframes h5-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
  .h5-hk-empty { padding: 22px 16px; text-align: center; color: var(--mt); font-size: 12px; }
  .h5-page-size { display: inline-flex; align-items: center; gap: 6px; }
  .h5-select { height: 28px; padding: 0 4px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--bg); color: var(--tx); font: 12px inherit; cursor: pointer; outline: none; }
  .h5-pager-info { min-width: 48px; text-align: center; font-size: 11.5px; color: var(--mt); font-variant-numeric: tabular-nums; }
  .h5-panel-toast { position: absolute; left: 50%; bottom: 18px; z-index: 10; max-width: calc(100% - 40px); padding: 7px 14px; border-radius: 999px; background: rgba(20, 22, 26, 0.92); color: #fff; font-size: 12px; font-weight: 500; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.24); border: 1px solid rgba(255, 255, 255, 0.14); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; opacity: 0; transform: translate(-50%, 8px); transition: opacity 0.18s ease, transform 0.18s ease; }
  .h5-panel-toast.is-visible { opacity: 1; transform: translate(-50%, 0); }
  .h5-panel-toast.is-error { background: var(--dg); border-color: rgba(255, 255, 255, 0.22); }
  .h5-enhanced-sidebar.is-capturing { user-select: none; -webkit-user-select: none; }
  .h5-enhanced-sidebar.is-capturing #panel-hotkeys .h5-card { border-color: var(--ac); box-shadow: 0 0 0 3px var(--ac2); cursor: crosshair; }
  .h5-enhanced-sidebar.is-capturing #panel-hotkeys .h5-card :not(.is-danger) { cursor: crosshair; }
  .h5-enhanced-sidebar.is-capturing .h5-hk-row.is-capturing-row { background: var(--ac2); }
  .h5-enhanced-sidebar.is-capturing .h5-btn.is-danger { cursor: pointer; }
  .h5-hk-nav-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .h5-hk-param-wrap { display: inline-flex; align-items: center; gap: 4px; flex: none; }
  .h5-hk-param { height: 24px; width: 54px; padding: 0 4px; font-size: 12px; }
  @media (prefers-color-scheme: dark) {
    .h5-enhanced-sidebar {
      --bg: #17181b; --sf: #1f2126; --sf2: #2a2d33; --bd: #2c2f35; --bd2: #3b3f47;
      --tx: #f2f3f5; --mt: #9aa1ad; --ac: #6c9bff; --ac2: rgba(108,155,255,0.16);
      --hd: #f0b25c; --hd2: rgba(240,178,92,0.14); --dg: #ff6b70; --dg2: rgba(255,107,112,0.14);
      color-scheme: dark; box-shadow: -8px 0 32px rgba(0,0,0,0.55);
    }
    .h5-tab.active { box-shadow: 0 1px 2px rgba(0,0,0,0.45); }
  }
  @media (max-width: 720px) {
    .h5-enhanced-sidebar { width: 100vw; }
    .h5-sidebar-body { padding: 14px 14px 24px; }
    .h5-tabs { padding: 8px 14px; }
    .h5-hk-head, .h5-hk-row { grid-template-columns: 38px minmax(0, 1fr) minmax(0, 1.2fr) 72px; gap: 8px; }
  }
  `;

  return { PANEL_CSS };
})();

// === ui/settings-panel.js ===
const mod_ui_settings_panel = (() => {
  const { SPECS, clamp, getSetting, normalizeSetting, setSetting } = mod_core_config;
  const { appendNodes, clearChildren, containsDeep, h, stopEvent } = mod_core_dom;
  const { getKeyCode, isModifierOnly, isMouseDblKey, mouseDblKeyId, mouseKeyId } = mod_core_keys;
  const { PANEL_CSS } = mod_ui_panel_css;

  const DEFAULT_HOTKEY_PAGE_SIZE = 10;
   const HOTKEY_PAGE_SIZES = [5, 10, 15, 20, 25, 30];

  const GUARD_EVENTS = ['click', 'auxclick', 'contextmenu', 'dblclick'];
  const DOUBLE_CLICK_CAPTURE_WINDOW = 300;
  const DOUBLE_PRESS_CAPTURE_WINDOW = 300;
  const HOLD_CAPTURE_MS = 450;
  const STATUS_TOAST_MS = 2000;
  const STATUS_TOAST_ERROR_MS = 3200;

  const ACTION_PARAM_MAP = {
    volumeDown: { name: 'volumeDownStep', unit: '%', id: 'input-volume-down-step' },
    volumeUp: { name: 'volumeUpStep', unit: '%', id: 'input-volume-up-step' },
    seekBack: { name: 'seekBackSeconds', unit: 's', id: 'input-seek-back-seconds' },
    seekForward: { name: 'seekForwardSeconds', unit: 's', id: 'input-seek-forward-seconds' },
    seekBackLarge: { name: 'seekBackLargeSeconds', unit: 's', id: 'input-seek-back-large-seconds' },
    seekForwardLarge: { name: 'seekForwardLargeSeconds', unit: 's', id: 'input-seek-forward-large-seconds' }
  };

   class SettingsPanel {
    constructor(ctx, actions) {
      this.ctx = ctx;
      this.actions = actions;
      this.sidebar = null;
      this.started = false;
      this.pendingOpen = false;
      this.hotkeyTableBody = null;
      this.hotkeyStatus = null;
      this._statusTimer = null;
      this._statusClearTimer = null;
      this.hotkeyPageSize = DEFAULT_HOTKEY_PAGE_SIZE;
      this.hotkeyPage = 1;
      this.hotkeySearchQuery = '';
      this.hotkeySearchInput = null;
      this.hotkeyPagination = null;
      this.hotkeyPageInfo = null;
      this.hotkeyPrevButton = null;
      this.hotkeyNextButton = null;
      this.hotkeyResultInfo = null;
      this.hotkeyPageSizeSelect = null;
      this.boostDiagnostic = null;

      this.captureActionId = null;
      this.capturePendingKey = 0;
      this.capturePendingCode = 0;
      this.capturePendingPhysical = '';
      this.capturePendingHoldCommitted = false;
      this.capturePendingDblCommitted = false;
      this.captureTapCommitted = false;
      this.captureMouseButton = null;
      this.captureHoldTimer = null;
      this.captureDblTimer = null;
      this.captureDblKey = 0;
      this.captureDblButton = null;
      this.captureDblCommittedTap = false;
      this.captureButton = null;
      this.captureCancelButton = null;
      this.captureAddButton = null;
      this.captureRow = null;
      this.capturePrevious = null;
      this.captureAppend = false;
      this.captureChanged = false;
      this.captureLeftClickTimer = null;
      this._guardFn = null;
      this._guardUntil = 0;
      this._guardTimer = null;

      this.onCaptureKeyDown = this.onCaptureKeyDown.bind(this);
      this.onCaptureKeyPress = this.onCaptureKeyPress.bind(this);
      this.onCaptureKeyUp = this.onCaptureKeyUp.bind(this);
      this.onCaptureMouseDown = this.onCaptureMouseDown.bind(this);
      this.onCaptureMouseUp = this.onCaptureMouseUp.bind(this);
      this.onCaptureContextMenu = this.onCaptureContextMenu.bind(this);
      this.onCaptureSelectStart = this.onCaptureSelectStart.bind(this);
    }

    getActionInfo(id) {
      const MSG = this.ctx.MSG || {};
      const speedRule = this.actions.getSpeedRule?.(id);
      if (speedRule) {
        const rate = String(speedRule.rate);
        return {
          label: (MSG.speedRuleActionLabel || 'Speed (%sx)').replace('%s', rate),
          desc: (MSG.speedRuleActionDesc || '').replace(/%s/g, rate)
        };
      }
      const seekRule = this.actions.getSeekRule?.(id);
      if (seekRule) {
        const pct = String(seekRule.percent);
        return {
          label: (MSG.seekRuleActionLabel || 'Seek to %s%').replace('%s', pct),
          desc: (MSG.seekRuleActionDesc || '').replace('%s', pct)
        };
      }
      return MSG.hotkeyActions?.[id] || {};
    }

    clearHotkeyStatusTimers() {
      clearTimeout(this._statusTimer);
      clearTimeout(this._statusClearTimer);
      this._statusTimer = this._statusClearTimer = null;
    }

    setHotkeyStatus(msg, error = false, { sticky = false } = {}) {
      this.clearHotkeyStatusTimers();
      const el = this.hotkeyStatus;
      if (!el) return;
      if (!msg) {
        el.classList.remove('is-visible', 'is-error');
        el.textContent = '';
        return;
      }
      el.textContent = msg;
      el.classList.toggle('is-error', !!error);
      el.classList.add('is-visible');
      if (!sticky) {
        this._statusTimer = setTimeout(() => {
          this._statusTimer = null;
          el.classList.remove('is-visible');
          this._statusClearTimer = setTimeout(() => {
            this._statusClearTimer = null;
            if (!el.classList.contains('is-visible')) {
              el.classList.remove('is-error');
              el.textContent = '';
            }
          }, 200);
          this._statusClearTimer?.unref?.();
        }, error ? STATUS_TOAST_ERROR_MS : STATUS_TOAST_MS);
        this._statusTimer?.unref?.();
      }
    }

    // ---- Search & pagination ----

    getHotkeyEntries() {
      return this.actions.getDefinitions().map(def => ({ type: 'action', definition: def }));
    }

    getEntrySearchText(entry) {
      const id = entry?.definition?.id || '';
      const info = this.getActionInfo(id);
      const bindings = this.actions.getConfiguredBindings?.(id) ||
        this.actions.getConfiguredKeys(id).map(key => ({ key, press: this.actions.getPressType(id) }));
      const holdLabel = this.ctx.MSG?.hotkeyHoldBadge || 'hold';
      const dblLabel = this.ctx.MSG?.hotkeyDblBadge || 'double';
      const labels = bindings.map(b => {
        const pTag = b.press === 'hold' ? holdLabel : (b.press === 'dbl' ? dblLabel : '');
        return `${this.actions.formatKey(b.key) || b.key} ${pTag}`;
      });
      return [id, info.label, info.desc, ...bindings.map(b => b.key), ...labels].map(v => String(v ?? '')).join(' ').toLocaleLowerCase();
    }

    getFilteredHotkeyEntries(query = this.hotkeySearchQuery) {
      const terms = String(query ?? '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      const entries = this.getHotkeyEntries();
      if (!terms.length) return entries;
      return entries.filter(e => {
        const hay = this.getEntrySearchText(e);
        return terms.every(t => hay.includes(t));
      });
    }

    filterHotkeyEntries(query = this.hotkeySearchQuery) { return this.getFilteredHotkeyEntries(query); }

    normalizeHotkeyPageSize(v) {
      const n = Math.floor(Number(v));
      return HOTKEY_PAGE_SIZES.includes(n) ? n : DEFAULT_HOTKEY_PAGE_SIZE;
    }

    setHotkeyPageSize(size) {
      const next = this.normalizeHotkeyPageSize(size);
      if (next === this.hotkeyPageSize) return false;
      this.hotkeyPageSize = next;
      this.hotkeyPage = 1;
      if (this.hotkeyPageSizeSelect) this.hotkeyPageSizeSelect.value = String(next);
      this.renderHotkeyRows();
      return true;
    }

    getHotkeyPageCount(entries = this.getFilteredHotkeyEntries()) {
      return Math.max(1, Math.ceil(entries.length / Math.max(1, this.hotkeyPageSize)));
    }

    getHotkeyPageEntries(entries = this.getFilteredHotkeyEntries()) {
      const count = this.getHotkeyPageCount(entries);
      this.hotkeyPage = clamp(Math.floor(Number(this.hotkeyPage) || 1), 1, count);
      const start = (this.hotkeyPage - 1) * this.hotkeyPageSize;
      return entries.slice(start, start + this.hotkeyPageSize);
    }

    setHotkeySearch(query) {
      if (this.captureActionId) {
        this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
        return false;
      }
      this.hotkeySearchQuery = String(query ?? '');
      this.hotkeyPage = 1;
      if (this.hotkeySearchInput && this.hotkeySearchInput.value !== this.hotkeySearchQuery) {
        this.hotkeySearchInput.value = this.hotkeySearchQuery;
      }
      this.renderHotkeyRows();
      return true;
    }

    setHotkeyPage(page) {
      if (this.captureActionId) {
        this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
        return false;
      }
      const n = Number(page);
      this.hotkeyPage = Number.isFinite(n) ? clamp(Math.floor(n), 1, this.getHotkeyPageCount()) : 1;
      this.renderHotkeyRows();
      return true;
    }

    // ---- Hotkey row rendering & mutations ----

    buildKeyChip(id, binding) {
      const doc = this.ctx.doc;
      const MSG = this.ctx.MSG;
      const key = binding && typeof binding === 'object' ? binding.key : binding;
      const rawPress = binding && typeof binding === 'object' ? binding.press : 'tap';
      const press = rawPress === 'hold' ? 'hold' : (rawPress === 'dbl' ? 'dbl' : 'tap');
      const dblVisual = press === 'dbl' || isMouseDblKey(key);
      const label = h(doc, 'span', { className: 'h5-chip-label', text: this.actions.formatKey(key) || String(key) });
      const tag = press === 'hold'
        ? h(doc, 'span', { className: 'h5-chip-tag', text: MSG.hotkeyHoldBadge })
        : (press === 'dbl' && !isMouseDblKey(key)
            ? h(doc, 'span', { className: 'h5-chip-tag', text: MSG.hotkeyDblBadge })
            : null);
      const remove = h(doc, 'button', {
        type: 'button',
        className: 'h5-chip-x',
        text: '\u00d7',
        title: MSG.hotkeyRemoveShortcut,
        'aria-label': `${MSG.hotkeyRemoveShortcut}: ${label.textContent}`
      });
      remove.addEventListener('click', ev => { ev.stopPropagation(); this.removeShortcut(id, key, press); });
      const cls = press === 'hold' ? 'h5-chip is-hold' : (dblVisual ? 'h5-chip is-dbl' : 'h5-chip');
      return h(doc, 'span', { className: cls }, [label, tag, remove]);
    }

    buildHotkeyRows(entries = this.getHotkeyPageEntries()) {
      const doc = this.ctx.doc;
      const MSG = this.ctx.MSG;
      const conflicts = this.actions.getConflicts();
      return entries.map(entry => {
        const def = entry?.type === 'action' ? entry.definition : entry;
        if (!def) return null;
        const id = def.id;
        const enabled = this.actions.isEnabled(id);
        const info = this.getActionInfo(id);
        const bindings = this.actions.getConfiguredBindings?.(id) ||
          this.actions.getConfiguredKeys(id).map(key => ({ key, press: this.actions.getPressType(id) }));
        const conflict = conflicts.find(c => c.id === id || c.winner === id);
        const speedRule = this.actions.getSpeedRule?.(id);
        const seekRule = this.actions.getSeekRule?.(id);
        const paramCfg = ACTION_PARAM_MAP[id];

        const toggle = h(doc, 'input', {
          type: 'checkbox', className: 'h5-switch', checked: enabled,
          'aria-label': `${MSG.hotkeyEnabled}: ${info.label || id}`
        });
        toggle.addEventListener('change', () => this.toggleAction(id, toggle));

        let titleNodes;
        if (speedRule) {
          const spec = SPECS.defaultRate;
          const rateInput = h(doc, 'input', {
            type: 'number', className: 'h5-input h5-hk-param', value: speedRule.rate,
            min: String(spec.min), max: String(spec.max), step: String(spec.step),
            'aria-label': MSG.speedRuleRateLabel || 'Rate'
          });
          rateInput.addEventListener('change', () => {
            const nextRate = normalizeSetting('defaultRate', rateInput.value, speedRule.rate);
            rateInput.value = nextRate;
            this.updateSpeedRule(id, { rate: nextRate }, () => { rateInput.value = speedRule.rate; });
          });
          titleNodes = [
            h(doc, 'span', { className: 'h5-hk-name-text', text: MSG.speedRuleLabelPrefix || 'Speed' }),
            h(doc, 'span', { className: 'h5-hk-param-wrap' }, [rateInput, h(doc, 'span', { className: 'h5-unit', text: 'x' })])
          ];
        } else if (seekRule) {
          const spec = SPECS.digitPercent;
          const pctInput = h(doc, 'input', {
            type: 'number', className: 'h5-input h5-hk-param', value: seekRule.percent,
            min: String(spec.min), max: String(spec.max), step: String(spec.step),
            'aria-label': MSG.seekRulePercentLabel || 'Percent'
          });
          pctInput.addEventListener('change', () => {
            const nextPct = normalizeSetting('digitPercent', pctInput.value, seekRule.percent);
            pctInput.value = nextPct;
            this.updateSeekRule(id, { percent: nextPct }, () => { pctInput.value = seekRule.percent; });
          });
          titleNodes = [
            h(doc, 'span', { className: 'h5-hk-name-text', text: MSG.seekRuleLabelPrefix || 'Seek to' }),
            h(doc, 'span', { className: 'h5-hk-param-wrap' }, [pctInput, h(doc, 'span', { className: 'h5-unit', text: '%' })])
          ];
        } else if (paramCfg) {
          const spec = SPECS[paramCfg.name];
          const paramInput = h(doc, 'input', {
            type: 'number', id: paramCfg.id, className: 'h5-input h5-hk-param', value: getSetting(this.ctx.GM, paramCfg.name),
            min: String(spec.min), max: String(spec.max), step: String(spec.step),
            'aria-label': `${info.label || id} (${paramCfg.unit})`
          });
          paramInput.addEventListener('change', () => {
            const val = normalizeSetting(paramCfg.name, paramInput.value, getSetting(this.ctx.GM, paramCfg.name));
            paramInput.value = val;
            setSetting(this.ctx.GM, paramCfg.name, val);
          });
          titleNodes = [
            h(doc, 'span', { className: 'h5-hk-name-text', text: info.label || id, title: info.label || id }),
            h(doc, 'span', { className: 'h5-hk-param-wrap' }, [paramInput, h(doc, 'span', { className: 'h5-unit', text: paramCfg.unit })])
          ];
        } else {
          titleNodes = [
            h(doc, 'span', { className: 'h5-hk-name-text', text: info.label || id, title: info.label || id })
          ];
        }

        const descText = conflict ? `${info.desc || ''}${info.desc ? ' \u00b7 ' : ''}${MSG.hotkeyConflict}` : (info.desc || '');
        const desc = h(doc, 'div', {
          className: conflict ? 'h5-hk-desc is-error' : 'h5-hk-desc',
          text: descText,
          title: descText
        });
        const main = h(doc, 'div', { className: 'h5-hk-main' }, [
          h(doc, 'div', { className: 'h5-hk-name' }, titleNodes),
          desc
        ]);

        const recordBtn = h(doc, 'button', {
          type: 'button', className: 'h5-chip is-recording', text: MSG.hotkeyRecording,
          title: MSG.hotkeyRecording, 'aria-label': `${MSG.hotkeyRecording}: ${info.label || id}`
        });
        recordBtn.style.display = 'none';
        recordBtn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); });

        const cancelBtn = h(doc, 'button', {
          type: 'button', className: 'h5-btn is-danger', text: MSG.hotkeyCancel,
          title: MSG.hotkeyRecordingCancel || MSG.hotkeyCancel
        });
        cancelBtn.style.display = 'none';
        cancelBtn.addEventListener('click', () => this.cancelCapture());

        const keyCell = h(doc, 'div', { className: 'h5-hk-keys' },
          bindings.length
            ? bindings.map(b => this.buildKeyChip(id, b))
            : [h(doc, 'span', { className: 'h5-hk-desc', text: enabled ? MSG.hotkeyUnassigned : MSG.hotkeyDisabled })]
        );
        const addBtn = h(doc, 'button', {
          type: 'button', className: 'h5-btn', text: '+',
          title: MSG.hotkeyAddShortcutTitle, 'aria-label': `${MSG.hotkeyAddShortcut}: ${info.label || id}`
        });
        addBtn.addEventListener('click', () => this.startCapture(id, recordBtn, cancelBtn, { append: true, addButton: addBtn }));
        appendNodes(keyCell, [addBtn, recordBtn, cancelBtn]);

        const customRule = (speedRule && !speedRule.isDefault) ? 'speed' : ((seekRule && !seekRule.isDefault) ? 'seek' : null);
        const opBtn = customRule
          ? h(doc, 'button', {
              type: 'button', className: 'h5-btn is-danger', text: MSG.speedRuleDelete || 'Delete',
              title: `${MSG.speedRuleDelete || 'Delete'}: ${info.label || id}`
            })
          : h(doc, 'button', {
              type: 'button', className: 'h5-btn', text: MSG.hotkeyReset,
              title: `${MSG.hotkeyReset}: ${info.label || id}`
            });
        opBtn.addEventListener('click', () => {
          if (customRule === 'speed') this.removeSpeedRule(id);
          else if (customRule === 'seek') this.removeSeekRule(id);
          else this.resetAction(id);
        });

        return h(doc, 'div', { className: enabled ? 'h5-hk-row' : 'h5-hk-row is-off' }, [
          h(doc, 'div', { className: 'h5-hk-toggle' }, toggle),
          main,
          keyCell,
          h(doc, 'div', { style: 'text-align:right;' }, opBtn)
        ]);
      }).filter(Boolean);
    }

    renderHotkeyRows() {
      if (!this.hotkeyTableBody) return;
      const entries = this.getFilteredHotkeyEntries();
      const pageCount = this.getHotkeyPageCount(entries);
      const rows = this.buildHotkeyRows(this.getHotkeyPageEntries(entries));
      clearChildren(this.hotkeyTableBody);
      appendNodes(this.hotkeyTableBody, rows.length ? rows : [
        h(this.ctx.doc, 'div', { className: 'h5-hk-empty', text: this.ctx.MSG.hotkeySearchEmpty })
      ]);
      if (this.hotkeyPageInfo) this.hotkeyPageInfo.textContent = `${this.hotkeyPage} / ${pageCount}`;
      if (this.hotkeyResultInfo) this.hotkeyResultInfo.textContent = this.ctx.MSG.hotkeySearchResult.replace('%s', entries.length);
      if (this.hotkeyPrevButton) this.hotkeyPrevButton.disabled = this.hotkeyPage <= 1;
      if (this.hotkeyNextButton) this.hotkeyNextButton.disabled = this.hotkeyPage >= pageCount;
    }

    renderAllRuleViews() {
      this.renderHotkeyRows();
    }

    revealActionRow(id) {
      if (!id) return;
      let filtered = this.getFilteredHotkeyEntries();
      let idx = filtered.findIndex(e => e.definition?.id === id);
      if (idx < 0 && this.hotkeySearchQuery) {
        this.hotkeySearchQuery = '';
        if (this.hotkeySearchInput) this.hotkeySearchInput.value = '';
        filtered = this.getFilteredHotkeyEntries();
        idx = filtered.findIndex(e => e.definition?.id === id);
      }
      if (idx >= 0) {
        this.hotkeyPage = Math.floor(idx / Math.max(1, this.hotkeyPageSize)) + 1;
      }
      this.renderAllRuleViews();
    }

    runMutation(fn, onFail) {
      if (this.captureActionId) {
        onFail?.();
        this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
        return;
      }
      if (!fn()) {
        onFail?.();
        const err = this.actions.getLastError();
        this.setHotkeyStatus(err?.type === 'conflict' ? this.ctx.MSG.hotkeyConflict : this.ctx.MSG.hotkeyInvalid, true);
        return;
      }
      this.actions.saveToStorage(this.ctx.GM);
      this.renderAllRuleViews();
      this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
    }

    toggleAction(id, checkbox) {
      this.runMutation(() => this.actions.setEnabled(id, checkbox.checked), () => { checkbox.checked = this.actions.isEnabled(id); });
    }

    addSpeedRule(rateOrMode = 2, maybeRate) {
      const rate = typeof rateOrMode === 'string' ? (maybeRate ?? 2) : rateOrMode;
      let created = null;
      this.runMutation(() => {
        created = this.actions.addSpeedRule?.({ mode: 'tap', rate });
        return !!created;
      });
      if (created) this.revealActionRow(created.id);
      return created;
    }

    updateSpeedRule(id, patch, onFail) {
      this.runMutation(() => this.actions.updateSpeedRule?.(id, patch), onFail);
    }

    removeSpeedRule(id) {
      this.runMutation(() => this.actions.removeSpeedRule?.(id));
    }

    resetSpeedRules() {
      if (this.captureActionId) this.cancelCapture();
      this.actions.resetSpeedRules?.();
      this.actions.saveToStorage(this.ctx.GM);
      this.renderAllRuleViews();
      this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
    }

    addSeekRule(percent = 50) {
      let created = null;
      this.runMutation(() => {
        created = this.actions.addSeekRule?.({ percent });
        return !!created;
      });
      if (created) this.revealActionRow(created.id);
      return created;
    }

    updateSeekRule(id, patch, onFail) {
      this.runMutation(() => this.actions.updateSeekRule?.(id, patch), onFail);
    }

    removeSeekRule(id) {
      this.runMutation(() => this.actions.removeSeekRule?.(id));
    }

    resetSeekRules() {
      if (this.captureActionId) this.cancelCapture();
      this.actions.resetSeekRules?.();
      this.actions.saveToStorage(this.ctx.GM);
      this.renderAllRuleViews();
      this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
    }

    removeShortcut(id, key, press = null) { this.runMutation(() => this.actions.removeBinding(id, key, press)); }
    resetAction(id) { this.runMutation(() => this.actions.resetAction(id)); }

    resetAllHotkeys() {
      if (this.captureActionId) this.cancelCapture();
      this.actions.resetAll();
      this.actions.saveToStorage(this.ctx.GM);
      this.renderAllRuleViews();
      this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
    }

    // ---- Shortcut capture (tap vs hold detected live on key/mouse hold duration) ----

    toggleCaptureListeners(add) {
      const op = add ? 'addEventListener' : 'removeEventListener';
      const w = this.ctx.win;
      w[op]('keydown', this.onCaptureKeyDown, true);
      w[op]('keypress', this.onCaptureKeyPress, true);
      w[op]('keyup', this.onCaptureKeyUp, true);
      w[op]('mousedown', this.onCaptureMouseDown, true);
      w[op]('mouseup', this.onCaptureMouseUp, true);
      w[op]('auxclick', this.onCaptureMouseUp, true);
      w[op]('contextmenu', this.onCaptureContextMenu, true);
      this.ctx.doc?.[op]?.('selectstart', this.onCaptureSelectStart, true);
    }

    startCapture(id, keyBtn, cancelBtn, { append = false, addButton = null } = {}) {
      if (!this.actions.getDefinition(id) || !keyBtn || !cancelBtn) return;
      if (this.captureActionId) {
        this.setHotkeyStatus(this.ctx.MSG.hotkeyCaptureInProgress, true);
        return;
      }
      this.captureAppend = !!append;
      this.captureActionId = id;
      this.capturePendingKey = 0;
      this.capturePendingCode = 0;
      this.capturePendingPhysical = '';
      this.capturePendingHoldCommitted = false;
      this.capturePendingDblCommitted = false;
      this.captureTapCommitted = false;
      this.captureMouseButton = null;
      this.captureDblKey = 0;
      this.captureDblButton = null;
      this.captureDblCommittedTap = false;
      this.captureButton = keyBtn;
      this.captureCancelButton = cancelBtn;
      this.captureAddButton = addButton;
      this.captureRow = keyBtn.closest?.('.h5-hk-row') || null;
      const prevBindings = this.actions.getConfiguredBindings?.(id) ||
        this.actions.getConfiguredKeys(id).map(key => ({ key, press: this.actions.getPressType(id) }));
      this.capturePrevious = { hadCustom: this.actions.hasCustomBinding(id), bindings: prevBindings };
      this.captureChanged = false;
      this.ctx.currentSession?.resetTemporarySpeed?.();
      this.ctx.hotkeyCaptureActive = true;
      this.sidebar?.classList?.add('is-capturing');
      this.captureRow?.classList?.add('is-capturing-row');
      try { this.ctx.win?.getSelection?.()?.removeAllRanges?.(); } catch {}
      this.toggleCaptureListeners(true);
      keyBtn.classList.remove('is-hold', 'is-dbl');
      keyBtn.classList.add('recording');
      keyBtn.textContent = this.ctx.MSG.hotkeyRecording;
      keyBtn.style.display = 'inline-flex';
      cancelBtn.style.display = 'inline-flex';
      try { keyBtn.focus?.({ preventScroll: true }); } catch {}
      if (addButton?.style) addButton.style.display = 'none';
      this.setHotkeyStatus(this.ctx.MSG.hotkeyRecording, false, { sticky: true });
    }

    clearCaptureTimers() {
      if (this.captureHoldTimer) {
        clearTimeout(this.captureHoldTimer);
        this.captureHoldTimer = null;
      }
      if (this.captureDblTimer) {
        clearTimeout(this.captureDblTimer);
        this.captureDblTimer = null;
      }
      if (this.captureLeftClickTimer) {
        clearTimeout(this.captureLeftClickTimer);
        this.captureLeftClickTimer = null;
      }
    }

    clearLeftClickCapture() { this.clearCaptureTimers(); }

    restoreCaptureBindings() {
      if (!this.captureActionId || !this.captureChanged) return;
      const prev = this.capturePrevious;
      this.actions.setBindings(this.captureActionId, prev?.hadCustom ? prev.bindings : null);
      this.actions.saveToStorage(this.ctx.GM);
      this.captureChanged = false;
    }

    finishCapture(message = '') {
      if (!this.captureActionId) return;
      this.clearCaptureTimers();
      this.toggleCaptureListeners(false);
      this.ctx.hotkeyCaptureActive = false;
      this.sidebar?.classList?.remove('is-capturing');
      this.captureRow?.classList?.remove('is-capturing-row');
      this.captureActionId = null;
      this.capturePendingKey = 0;
      this.capturePendingCode = 0;
      this.capturePendingPhysical = '';
      this.capturePendingHoldCommitted = false;
      this.capturePendingDblCommitted = false;
      this.captureTapCommitted = false;
      this.captureMouseButton = null;
      this.captureDblKey = 0;
      this.captureDblButton = null;
      this.captureDblCommittedTap = false;
      this.captureButton = this.captureCancelButton = this.captureAddButton = this.captureRow = this.capturePrevious = null;
      this.captureAppend = this.captureChanged = false;
      if (this.hotkeySearchInput && this.hotkeySearchInput.value !== this.hotkeySearchQuery) {
        this.hotkeySearchInput.value = this.hotkeySearchQuery;
      }
      this.renderAllRuleViews();
      if (message) this.setHotkeyStatus(message);
    }

    cancelCapture() {
      this.restoreCaptureBindings();
      this.finishCapture(this.ctx.MSG.hotkeyCaptureCancelled);
    }

    commitCapturedKey(key, press = 'tap', { silentError = false, replacePrevious = false } = {}) {
      if (!this.captureActionId) return false;
      const id = this.captureActionId;
      const targetPress = press === 'hold' ? 'hold' : (press === 'dbl' ? 'dbl' : 'tap');
      if (replacePrevious && this.capturePrevious) {
        this.actions.setBindings(id, this.capturePrevious.hadCustom ? this.capturePrevious.bindings : null);
      }
      let ok;
      if (this.captureAppend) {
        ok = this.actions.addBinding(id, key, targetPress);
      } else {
        const kept = (this.actions.getConfiguredBindings?.(id) || []).filter(b => {
          if (b.key === key && b.press === targetPress) return false;
          const owner = this.actions.getActionIdForKey(b.key, b.press);
          return !!owner && owner !== id;
        });
        ok = this.actions.setBindings(id, kept.concat({ key, press: targetPress }));
      }
      if (!ok) {
        if (replacePrevious) this.captureChanged = false;
        if (!silentError) {
          const err = this.actions.getLastError();
          this.setHotkeyStatus(err?.type === 'conflict' ? this.ctx.MSG.hotkeyConflict : this.ctx.MSG.hotkeyInvalid, true);
        }
        return false;
      }
      this.captureChanged = true;
      this.actions.saveToStorage(this.ctx.GM);
      if (!silentError) this.setHotkeyStatus(this.ctx.MSG.hotkeySaved);
      return true;
    }

    _captureLabel(tpl, fallback, key) {
      const name = this.actions.formatKey(key) || String(key);
      return (tpl || fallback).replace('%s', name);
    }

    _resetPendingKeyInput() {
      this.capturePendingKey = 0;
      this.capturePendingCode = 0;
      this.capturePendingPhysical = '';
      this.capturePendingHoldCommitted = false;
      this.capturePendingDblCommitted = false;
      this.captureTapCommitted = false;
      this.captureMouseButton = null;
    }

    onCaptureKeyDown(ev) {
      if (!this.captureActionId) return;
      stopEvent(ev);
      if (ev.repeat || this.capturePendingKey || this.capturePendingCode) return;
      const code = getKeyCode(ev);
      if (!code || isModifierOnly(ev, code)) {
        this.setHotkeyStatus(this.ctx.MSG.hotkeyInvalid, true);
        return;
      }
      const key = this.actions.keyId(ev);
      const MSG = this.ctx.MSG;

      // Second quick press of the same keyboard key within DOUBLE_PRESS_CAPTURE_WINDOW binds double-press!
      if (this.captureDblTimer && this.captureDblButton === null && this.captureDblKey === key) {
        clearTimeout(this.captureDblTimer);
        this.captureDblTimer = null;
        const hadTap = this.captureDblCommittedTap;
        this.captureDblKey = 0;
        this.captureDblCommittedTap = false;
        this.capturePendingKey = key;
        this.capturePendingCode = code;
        this.capturePendingPhysical = typeof ev.code === 'string' ? ev.code : '';
        this.capturePendingHoldCommitted = false;
        this.capturePendingDblCommitted = false;
        if (this.commitCapturedKey(key, 'dbl', { silentError: false, replacePrevious: hadTap })) {
          this.capturePendingDblCommitted = true;
          if (this.captureButton) {
            this.captureButton.classList.remove('is-hold');
            this.captureButton.classList.add('is-dbl');
            this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingDblReady, '%s [Double]', key);
          }
        } else {
          this.restoreCaptureBindings();
          this._resetPendingKeyInput();
          if (this.captureButton) {
            this.captureButton.classList.remove('is-hold', 'is-dbl');
            this.captureButton.textContent = MSG.hotkeyRecording;
          }
        }
        return;
      }

      if (this.captureDblTimer) {
        clearTimeout(this.captureDblTimer);
        this.captureDblTimer = null;
        this.captureDblKey = 0;
        this.captureDblButton = null;
        if (this.captureDblCommittedTap) {
          this.restoreCaptureBindings();
          this.captureDblCommittedTap = false;
        }
      }
      this.clearCaptureTimers();

      this.capturePendingKey = key;
      this.capturePendingCode = code;
      this.capturePendingPhysical = typeof ev.code === 'string' ? ev.code : '';
      this.capturePendingHoldCommitted = false;
      this.capturePendingDblCommitted = false;
      this.captureTapCommitted = this.commitCapturedKey(key, 'tap', { silentError: true });

      const tapErr = !this.captureTapCommitted ? this.actions.getLastError() : null;
      if (!this.captureTapCommitted && tapErr?.type !== 'conflict') {
        this.setHotkeyStatus(MSG.hotkeyInvalid, true);
        this._resetPendingKeyInput();
        return;
      }

      if (this.captureButton) {
        this.captureButton.classList.remove('is-hold', 'is-dbl');
        this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingTapOrHold, '%s', key);
      }
      if (!this.captureTapCommitted && tapErr?.type === 'conflict') {
        this.setHotkeyStatus(this._captureLabel(MSG.hotkeyHoldPromptOnTapConflict, '%s', key), false, { sticky: true });
      }

      this.captureHoldTimer = setTimeout(() => {
        this.captureHoldTimer = null;
        if (!this.captureActionId || this.capturePendingKey !== key) return;
        const ok = this.commitCapturedKey(key, 'hold', { silentError: false, replacePrevious: this.captureTapCommitted });
        if (ok) {
          this.capturePendingHoldCommitted = true;
          if (this.captureButton) {
            this.captureButton.classList.remove('is-dbl');
            this.captureButton.classList.add('is-hold');
            this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingHoldReady, '%s [Hold]', key);
          }
        } else {
          this.restoreCaptureBindings();
          this.captureTapCommitted = false;
          if (this.captureButton) {
            this.captureButton.classList.remove('is-hold', 'is-dbl');
            this.captureButton.textContent = MSG.hotkeyRecording;
          }
        }
      }, HOLD_CAPTURE_MS);
      this.captureHoldTimer?.unref?.();
    }

    onCaptureKeyPress(ev) { if (this.captureActionId) stopEvent(ev); }

    onCaptureKeyUp(ev) {
      if (!this.captureActionId) return;
      stopEvent(ev);
      const match = (this.capturePendingCode && getKeyCode(ev) === this.capturePendingCode) ||
        (this.capturePendingPhysical && ev.code === this.capturePendingPhysical);
      if (!match) return;
      if (this.captureHoldTimer) {
        clearTimeout(this.captureHoldTimer);
        this.captureHoldTimer = null;
      }
      const MSG = this.ctx.MSG;
      if (this.capturePendingHoldCommitted || this.capturePendingDblCommitted) {
        this._resetPendingKeyInput();
        this.finishCapture(MSG.hotkeySaved);
        return;
      }
      const key = this.capturePendingKey;
      const tapCommitted = this.captureTapCommitted;
      this._resetPendingKeyInput();
      this.captureDblKey = key;
      this.captureDblButton = null;
      this.captureDblCommittedTap = tapCommitted;
      if (this.captureButton) {
        this.captureButton.classList.remove('is-hold', 'is-dbl');
        this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingDblWait, '%s', key);
      }
      this.setHotkeyStatus(
        this._captureLabel(tapCommitted ? MSG.hotkeyRecordingDblWait : MSG.hotkeyRecordingDblConflictPending, '%s', key),
        false,
        { sticky: true }
      );
      this.captureDblTimer = setTimeout(() => {
        this.captureDblTimer = null;
        this.captureDblKey = 0;
        const hadTap = this.captureDblCommittedTap;
        this.captureDblCommittedTap = false;
        if (!this.captureActionId) return;
        if (hadTap) {
          this.finishCapture(MSG.hotkeySaved);
        } else {
          if (this.captureButton) {
            this.captureButton.classList.remove('is-hold', 'is-dbl');
            this.captureButton.textContent = MSG.hotkeyRecording;
          }
          this.setHotkeyStatus(MSG.hotkeyConflict, true);
        }
      }, DOUBLE_PRESS_CAPTURE_WINDOW);
      this.captureDblTimer?.unref?.();
    }

    isCaptureEscapeControl(target) {
      if (!target) return false;
      if (this.captureCancelButton && containsDeep(this.captureCancelButton, target)) return true;
      if (!containsDeep(this.sidebar, target)) return false;
      try { return !!target.closest?.('.h5-sidebar-close, .h5-tab'); } catch { return false; }
    }

    isCaptureControl(target) {
      if (this.captureActionId) return this.isCaptureEscapeControl(target);
      if (!target || !containsDeep(this.sidebar, target)) return false;
      if (this.captureButton && containsDeep(this.captureButton, target)) return false;
      try { return !!target.closest?.('button, input, select, textarea, a, label'); } catch { return false; }
    }

    onCaptureSelectStart(ev) {
      if (this.captureActionId) stopEvent(ev);
    }

    onCaptureMouseDown(ev) {
      if (!this.captureActionId) return;
      const t = ev.target || null;
      // Allow cancelling or closing/switching tabs during capture; treat the entire rest of the surface as capture area.
      if (this.isCaptureEscapeControl(t)) return;
      stopEvent(ev);
      try { this.ctx.win?.getSelection?.()?.removeAllRanges?.(); } catch {}
      const button = Number(ev.button);
      const key = mouseKeyId(button);
      if (key === null) {
        this.setHotkeyStatus(this.ctx.MSG.hotkeyMouseUnsupported || this.ctx.MSG.hotkeyInvalid, true);
        return;
      }

      this.guardCaptureClick();
      const MSG = this.ctx.MSG;
      // Second click of the SAME mouse button within double-click window captures double-click!
      const waitingDbl = (button === 0 && this.captureLeftClickTimer) ||
        (this.captureDblTimer && this.captureDblButton === button);
      if (waitingDbl) {
        this.clearCaptureTimers();
        this.captureDblKey = 0;
        this.captureDblButton = null;
        this.captureDblCommittedTap = false;
        this._resetPendingKeyInput();
        const ok = button === 0
          ? this.commitCapturedKey(mouseDblKeyId(0), 'tap')
          : this.commitCapturedKey(key, 'dbl');
        if (ok) {
          this.finishCapture(MSG.hotkeySaved);
        } else if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecording;
        }
        return;
      }

      if (this.captureDblTimer) {
        clearTimeout(this.captureDblTimer);
        this.captureDblTimer = null;
        this.captureDblKey = 0;
        this.captureDblButton = null;
        if (this.captureDblCommittedTap) {
          this.restoreCaptureBindings();
          this.captureDblCommittedTap = false;
        }
      }

      if (this.captureMouseButton !== null) return;
      this.clearCaptureTimers();
      this.captureMouseButton = button;
      this.capturePendingKey = key;
      this.capturePendingHoldCommitted = false;
      this.capturePendingDblCommitted = false;

      if (this.captureButton) {
        this.captureButton.classList.remove('is-hold', 'is-dbl');
        this.captureButton.textContent = button === 0
          ? (MSG.hotkeyRecordingLeftAny || MSG.hotkeyRecording)
          : this._captureLabel(MSG.hotkeyRecordingTapOrHold, '%s', key);
      }

      this.captureHoldTimer = setTimeout(() => {
        this.captureHoldTimer = null;
        if (!this.captureActionId || this.captureMouseButton !== button) return;
        if (this.commitCapturedKey(key, 'hold')) {
          this.capturePendingHoldCommitted = true;
          if (this.captureButton) {
            this.captureButton.classList.remove('is-dbl');
            this.captureButton.classList.add('is-hold');
            this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingHoldReady, '%s [Hold]', key);
          }
        } else {
          this._resetPendingKeyInput();
          if (this.captureButton) {
            this.captureButton.classList.remove('is-hold', 'is-dbl');
            this.captureButton.textContent = MSG.hotkeyRecording;
          }
        }
      }, HOLD_CAPTURE_MS);
      this.captureHoldTimer?.unref?.();
    }

    guardCaptureClick() {
      this._guardUntil = Date.now() + 450;
      if (this._guardFn) return;
      this._guardFn = ev => {
        if (this.captureActionId && this.isCaptureEscapeControl(ev.target)) return;
        if (Date.now() > this._guardUntil) return this.releaseCaptureClickGuard();
        stopEvent(ev);
      };
      for (const type of GUARD_EVENTS) this.ctx.win.addEventListener(type, this._guardFn, true);
      this._guardTimer = setTimeout(() => this.releaseCaptureClickGuard(), 500);
      this._guardTimer?.unref?.();
    }

    releaseCaptureClickGuard() {
      clearTimeout(this._guardTimer);
      if (this._guardFn) {
        for (const type of GUARD_EVENTS) this.ctx.win.removeEventListener(type, this._guardFn, true);
      }
      this._guardFn = this._guardTimer = null;
    }

    onCaptureMouseUp(ev) {
      if (!this.captureActionId || this.isCaptureEscapeControl(ev?.target)) return;
      stopEvent(ev);
      const button = Number(ev?.button);
      if (this.captureMouseButton === null || button !== this.captureMouseButton) return;
      const key = this.capturePendingKey;
      const holdCommitted = this.capturePendingHoldCommitted;
      if (this.captureHoldTimer) {
        clearTimeout(this.captureHoldTimer);
        this.captureHoldTimer = null;
      }
      this._resetPendingKeyInput();
      if (holdCommitted) {
        this.finishCapture(this.ctx.MSG.hotkeySaved);
        return;
      }
      const MSG = this.ctx.MSG;
      if (button === 0) {
        if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecordingDoubleClick || MSG.hotkeyRecording;
        }
        this.setHotkeyStatus(MSG.hotkeyLeftClickPending || MSG.hotkeyRecording, false, { sticky: true });
        this.captureLeftClickTimer = setTimeout(() => {
          this.captureLeftClickTimer = null;
          if (!this.captureActionId) return;
          if (this.commitCapturedKey(key, 'tap')) {
            this.finishCapture(MSG.hotkeySaved);
          } else if (this.captureButton) {
            this.captureButton.classList.remove('is-hold', 'is-dbl');
            this.captureButton.textContent = MSG.hotkeyRecording;
          }
        }, DOUBLE_CLICK_CAPTURE_WINDOW);
        this.captureLeftClickTimer?.unref?.();
        return;
      }
      this.captureDblKey = key;
      this.captureDblButton = button;
      this.captureDblCommittedTap = false;
      if (this.captureButton) {
        this.captureButton.classList.remove('is-hold', 'is-dbl');
        this.captureButton.textContent = this._captureLabel(MSG.hotkeyRecordingDblWait, '%s', key);
      }
      this.setHotkeyStatus(this._captureLabel(MSG.hotkeyRecordingDblWait, '%s', key), false, { sticky: true });
      this.captureDblTimer = setTimeout(() => {
        this.captureDblTimer = null;
        this.captureDblKey = 0;
        this.captureDblButton = null;
        this.captureDblCommittedTap = false;
        if (!this.captureActionId) return;
        if (this.commitCapturedKey(key, 'tap')) {
          this.finishCapture(MSG.hotkeySaved);
        } else if (this.captureButton) {
          this.captureButton.classList.remove('is-hold', 'is-dbl');
          this.captureButton.textContent = MSG.hotkeyRecording;
        }
      }, DOUBLE_PRESS_CAPTURE_WINDOW);
      this.captureDblTimer?.unref?.();
    }
    onCaptureContextMenu(ev) {
      if (this.captureActionId && !this.isCaptureEscapeControl(ev?.target)) stopEvent(ev);
    }
    onCaptureBlur() { return false; }

    // ---- Boost diagnostic ----

    describeVolumeBoost() {
      const MSG = this.ctx.MSG;
      const session = this.ctx.currentSession;
      if (!session?.video) return MSG.volumeBoostDiagNone;
      const b = session.volumeBoost;
      if (b?.isUnavailable) {
        if (b.reason === 'graph') return MSG.volumeBoostDiagOwned;
        if (b.reason === 'context') return MSG.volumeBoostDiagContext;
        return MSG.volumeBoostDiagUnsupported;
      }
      if (session.boostedLevel > 1) return MSG.volumeBoostDiagActive;
      try { if (session.canBoostMediaSource?.() === false) return MSG.volumeBoostDiagCrossOrigin; } catch {}
      if (session.pendingBoostLevel > 1) return MSG.volumeBoostDiagPending;
      return MSG.volumeBoostDiagReady;
    }

    refreshVolumeBoostDiagnostic() {
      if (!this.boostDiagnostic) return;
      const msg = this.describeVolumeBoost() || '';
      this.boostDiagnostic.textContent = msg;
      this.boostDiagnostic.style.display = msg ? 'block' : 'none';
    }

    // ---- DOM construction ----

    init() {
      if (this.sidebar || !this.ctx.doc.body) return;
      this.ctx.addStyle(PANEL_CSS);
      const doc = this.ctx.doc;
      const MSG = this.ctx.MSG;
      const GM = this.ctx.GM;

      const text = (tag, className, content) => h(doc, tag, { className, text: content });
      const row = (label, desc, controls, cls = '', extraDesc = null) => h(doc, 'div', { className: cls ? `h5-row ${cls}` : 'h5-row' }, [
        h(doc, 'div', { className: 'h5-row-text' }, [
          text('span', 'h5-row-label', label),
          desc ? text('span', 'h5-row-desc', desc) : null,
          extraDesc
        ]),
        h(doc, 'div', { className: 'h5-row-control' }, controls)
      ]);
      const card = (title, hint, children, bodyCls = 'h5-card-body') => h(doc, 'section', { className: 'h5-card' }, [
        h(doc, 'div', { className: 'h5-card-head' }, [
          text('h4', 'h5-card-title', title),
          hint ? text('p', 'h5-card-hint', hint) : null
        ]),
        h(doc, 'div', { className: bodyCls }, children)
      ]);
      const numRow = (id, specName, label, desc, unitText, onCommit, extraDesc = null) => {
        const spec = SPECS[specName];
        const input = h(doc, 'input', {
          type: 'number', id, className: 'h5-input', value: getSetting(GM, specName),
          min: String(spec.min), max: String(spec.max), step: String(spec.step), 'aria-label': label
        });
        input.addEventListener('change', () => {
          const val = normalizeSetting(specName, input.value);
          input.value = val;
          setSetting(GM, specName, val);
          onCommit?.(val);
        });
        return row(label, desc, [input, text('span', 'h5-unit', unitText)], '', extraDesc);
      };
      const switchRow = (id, key, label, desc, onCommit) => {
        const box = h(doc, 'input', {
          type: 'checkbox', id, className: 'h5-switch',
          checked: GM.getValue(key, true) !== false, 'aria-label': label
        });
        box.addEventListener('change', () => {
          GM.setValue(key, box.checked);
          onCommit?.(box.checked);
        });
        return row(label, desc, [box, text('span', 'h5-unit', '')], 'h5-row-switch');
      };

      this.boostDiagnostic = text('p', 'h5-row-desc', '');
      const playbackCard = card(MSG.settingsPlayback, null, [
        numRow('input-default-rate', 'defaultRate', MSG.defaultRateLabel, MSG.defaultRateHint, 'x', () => this.ctx.currentSession?.applyDefaultRate?.()),
        switchRow('checkbox-remember-rate', 'rememberRate', MSG.rememberRate, MSG.rememberRateHint, on => { if (on) this.ctx.currentSession?.restoreRememberedRate?.(0); }),
        numRow('input-volume-limit', 'volumeLimit', MSG.volumeLimitLabel, MSG.volumeLimitHint, '%', () => this.ctx.currentSession?.applyVolumeLimit?.(), this.boostDiagnostic),
        switchRow('checkbox-remember-volume', 'rememberVolume', MSG.rememberVolume, null, on => { if (on) this.ctx.currentSession?.restoreRememberedVolume?.(0); })
      ]);

      const webFullscreenCard = card(MSG.settingsWebFullscreen, null, [
        switchRow('checkbox-bili-auto-webfs', 'autoBilibiliWebFullscreen', MSG.autoBilibiliWebFullscreen, MSG.autoBilibiliWebFullscreenHint, on => { if (on) this.ctx.bus.emit('bilibiliAutoWebFullscreen'); }),
        switchRow('checkbox-bili-scroll-webfs', 'bilibiliWebFullscreenScroll', MSG.bilibiliWebFullscreenScroll, MSG.bilibiliWebFullscreenScrollHint, on => { this.ctx.bus.emit('bilibiliScrollWebFullscreen', on); }),
        switchRow('checkbox-yt-auto-webfs', 'autoYoutubeWebFullscreen', MSG.autoYoutubeWebFullscreen, MSG.autoYoutubeWebFullscreenHint, on => { if (on) this.ctx.bus.emit('youtubeAutoWebFullscreen'); }),
        switchRow('checkbox-yt-scroll-webfs', 'youtubeWebFullscreenScroll', MSG.youtubeWebFullscreenScroll, MSG.youtubeWebFullscreenScrollHint, on => { this.ctx.bus.emit('youtubeScrollWebFullscreen', on); })
      ]);

      const panelSettings = h(doc, 'div', { id: 'panel-settings' }, [playbackCard, webFullscreenCard]);

      this.hotkeyStatus = h(doc, 'div', { className: 'h5-panel-toast', role: 'status', 'aria-live': 'polite' });
      this.hotkeySearchInput = h(doc, 'input', {
        type: 'search', id: 'input-hotkey-search', className: 'h5-search',
        placeholder: MSG.hotkeySearchPlaceholder, 'aria-label': MSG.hotkeySearchLabel
      });
      this.hotkeyResultInfo = h(doc, 'span', { className: 'h5-search-count', 'aria-live': 'polite' });
      this.hotkeyTableBody = h(doc, 'div', { className: 'h5-hk-body', role: 'group' });
      this.hotkeyPrevButton = h(doc, 'button', { type: 'button', id: 'button-hotkey-previous', className: 'h5-btn', text: MSG.hotkeyPreviousPage, disabled: true });
      this.hotkeyPageInfo = h(doc, 'span', { id: 'hotkey-page-info', className: 'h5-pager-info', 'aria-live': 'polite', text: '1 / 1' });
      this.hotkeyNextButton = h(doc, 'button', { type: 'button', id: 'button-hotkey-next', className: 'h5-btn', text: MSG.hotkeyNextPage, disabled: true });
      this.hotkeyPagination = h(doc, 'div', { className: 'h5-pager' }, [this.hotkeyPrevButton, this.hotkeyPageInfo, this.hotkeyNextButton]);
      this.hotkeyPageSizeSelect = h(doc, 'select', {
        id: 'select-hotkey-page-size', className: 'h5-select', 'aria-label': MSG.hotkeyPageSizeLabel
      }, HOTKEY_PAGE_SIZES.map(s => {
        const opt = h(doc, 'option', { value: String(s), text: String(s) });
        if (s === this.hotkeyPageSize) opt.selected = true;
        return opt;
      }));
      this.hotkeyPageSizeSelect.value = String(this.hotkeyPageSize);
      this.hotkeyPageSizeSelect.addEventListener('change', () => this.setHotkeyPageSize(this.hotkeyPageSizeSelect.value));
      this.hotkeySearchInput.addEventListener('input', () => this.setHotkeySearch(this.hotkeySearchInput.value));
      this.hotkeyPrevButton.addEventListener('click', () => this.setHotkeyPage(this.hotkeyPage - 1));
      this.hotkeyNextButton.addEventListener('click', () => this.setHotkeyPage(this.hotkeyPage + 1));

      const addSpeedRuleBtn = h(doc, 'button', { type: 'button', id: 'button-speed-rule-add', className: 'h5-btn', text: MSG.speedRuleAdd });
      const addSeekRuleBtn = h(doc, 'button', { type: 'button', id: 'button-seek-rule-add', className: 'h5-btn', text: MSG.seekRuleAdd });
      const resetAllBtn = h(doc, 'button', { type: 'button', className: 'h5-btn is-danger', text: MSG.hotkeyResetAll });
      addSpeedRuleBtn.addEventListener('click', () => this.addSpeedRule(2));
      addSeekRuleBtn.addEventListener('click', () => this.addSeekRule(50));
      resetAllBtn.addEventListener('click', () => this.resetAllHotkeys());

      const hotkeyCard = card(MSG.tabHotkeys, MSG.hotkeyHint, [
        h(doc, 'div', { className: 'h5-toolbar' }, [this.hotkeySearchInput, this.hotkeyResultInfo]),
        h(doc, 'div', { className: 'h5-hk-nav' }, [
          h(doc, 'div', { className: 'h5-hk-nav-left' }, [
            this.hotkeyPagination,
            h(doc, 'label', { className: 'h5-page-size' }, [text('span', 'h5-page-size-label', MSG.hotkeyPageSize), this.hotkeyPageSizeSelect])
          ]),
          h(doc, 'div', { className: 'h5-hk-nav-right' }, [addSpeedRuleBtn, addSeekRuleBtn, resetAllBtn])
        ]),
        h(doc, 'div', { className: 'h5-hk-head' }, [
          text('span', '', MSG.hotkeyEnabled),
          text('span', '', MSG.hotkeyAction),
          text('span', '', MSG.hotkeyShortcut),
          text('span', '', MSG.hotkeyOperation)
        ]),
        this.hotkeyTableBody
      ], 'h5-card-body h5-card-body-flush');
      const panelHotkeys = h(doc, 'div', { id: 'panel-hotkeys', style: 'display:none;' }, [hotkeyCard]);

      const closeBtn = h(doc, 'button', { type: 'button', className: 'h5-sidebar-close', text: '\u00d7', 'aria-label': 'Close' });
      const tabSettings = h(doc, 'button', { type: 'button', className: 'h5-tab active', text: MSG.tabSettings });
      const tabHotkeys = h(doc, 'button', { type: 'button', className: 'h5-tab', text: MSG.tabHotkeys });
      const switchTab = showHotkeys => {
        if (this.captureActionId) this.cancelCapture();
        tabHotkeys.classList.toggle('active', showHotkeys);
        tabSettings.classList.toggle('active', !showHotkeys);
        panelHotkeys.style.display = showHotkeys ? 'block' : 'none';
        panelSettings.style.display = showHotkeys ? 'none' : 'block';
      };
      closeBtn.addEventListener('click', () => {
        if (this.captureActionId) this.cancelCapture();
        this.setHotkeyStatus('');
        this.sidebar.classList.remove('active');
      });
      tabSettings.addEventListener('click', () => switchTab(false));
      tabHotkeys.addEventListener('click', () => switchTab(true));

      this.sidebar = h(doc, 'div', { className: 'h5-enhanced-sidebar' }, [
        h(doc, 'div', { className: 'h5-sidebar-header' }, [
          h(doc, 'div', {}, [text('h3', 'h5-sidebar-title', MSG.settingsTitle), text('p', 'h5-sidebar-subtitle', MSG.settingsSubtitle)]),
          closeBtn
        ]),
        h(doc, 'div', { className: 'h5-tabs' }, [h(doc, 'div', { className: 'h5-tabs-inner' }, [tabSettings, tabHotkeys])]),
        h(doc, 'div', { className: 'h5-sidebar-body' }, [panelSettings, panelHotkeys]),
        this.hotkeyStatus
      ]);
      doc.body.appendChild(this.sidebar);
      switchTab(false);
      this.renderAllRuleViews();
    }

    open() {
      if (!this.ctx.doc.body) {
        if (!this.pendingOpen) {
          this.pendingOpen = true;
          this.ctx.doc.addEventListener('DOMContentLoaded', () => { this.pendingOpen = false; this.open(); }, { once: true });
        }
        return;
      }
      this.init();
      this.sidebar?.classList.add('active');
      this.refreshVolumeBoostDiagnostic();
    }

    start() {
      if (this.started || !this.ctx.isTop) return;
      this.started = true;
      this.ctx.bus.on('openSettingsPanel', () => this.open());
      this.ctx.GM.registerMenuCommand(this.ctx.MSG.menuSettings, () => this.ctx.bus.emit('openSettingsPanel'));
    }
  }

  SettingsPanel.DEFAULT_HOTKEY_PAGE_SIZE = DEFAULT_HOTKEY_PAGE_SIZE;
  SettingsPanel.HOTKEY_PAGE_SIZES = HOTKEY_PAGE_SIZES;

  return { SettingsPanel };
})();

// ============================================================================
// Entry: main.js
// ============================================================================
const { AdapterRegistry } = mod_adapters_index;
const { RuntimeContext } = mod_core_context;
const { PlayerPopupGuard } = mod_core_popup_guard;
const { VideoRegistry } = mod_core_video_registry;
const { ActionRegistry } = mod_input_actions;
const { FrameBridge } = mod_input_frame_bridge;
const { HotkeyManager } = mod_input_hotkeys;
const { PlayerSession } = mod_player_session;
const { SettingsPanel } = mod_ui_settings_panel;

const bootstrap = (ctx = new RuntimeContext()) => {
  let started = false;

  const start = () => {
    if (started || ctx.isVerificationPage()) return;
    started = true;
    ctx.startUrlWatcher();

    const actions = new ActionRegistry(ctx);
    const adapters = new AdapterRegistry(ctx, actions);
    const activeAdapter = adapters.apply();
    actions.loadFromStorage(ctx.GM);

    const frameBridge = new FrameBridge(ctx);
    ctx.frameBridge = frameBridge;
    frameBridge.start();

    const popupGuard = new PlayerPopupGuard(ctx);
    ctx.popupGuard = popupGuard;
    popupGuard.start();

    const hotkeys = new HotkeyManager(ctx, actions, () => ctx.currentSession);
    ctx.hotkeys = hotkeys;
    hotkeys.start();

    const settingsPanel = new SettingsPanel(ctx, actions);
    settingsPanel.start();

    const registry = new VideoRegistry(ctx);
    const activateVideo = video => {
      if (ctx.currentSession?.video === video) {
        registry.activeVideo = video;
        return true;
      }
      registry.activeVideo = null;
      try {
        ctx.currentSession?.destroy();
        ctx.currentSession = null;
        ctx.currentSession = new PlayerSession(ctx, video, activeAdapter);
        registry.activeVideo = video;
        return true;
      } catch (err) {
        ctx.currentSession = null;
        ctx.debug('player session init failed; will retry:', err);
        return false;
      }
    };

    ctx.bus.on('activateVideo', activateVideo);
    ctx.bus.on('resolveVideoSession', () => registry.scan());
    registry.start(activateVideo);
    ctx.logInit();
  };

  if (ctx.isVerificationPage()) return ctx;
  if (ctx.doc.documentElement) {
    start();
  } else {
    const MO = ctx.win.MutationObserver || MutationObserver;
    const obs = new MO(() => {
      if (!ctx.doc.documentElement) return;
      obs.disconnect();
      start();
    });
    obs.observe(ctx.doc, { childList: true });
  }
  return ctx;
};

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  bootstrap();
}
})();
