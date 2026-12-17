import { clamp } from '../core/config.js';
import { closest, doClick, polling } from '../core/dom.js';

export const YT_AUTO_WEBFS_KEY = 'autoYoutubeWebFullscreen';
export const YT_SCROLL_WEBFS_KEY = 'youtubeWebFullscreenScroll';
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

export const createYoutubeAdapter = ctx => {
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
