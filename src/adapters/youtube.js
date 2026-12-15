import { closest, doClick, polling } from '../core/dom.js';

export const YT_AUTO_WEBFS_KEY = 'autoYoutubeWebFullscreen';
export const YT_SCROLL_WEBFS_KEY = 'youtubeWebFullscreenScroll';
const WATCH_PATH_RE = /^\/(?:watch|live)(?:\/|$)/i;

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
  let scheduleAutoEnter = () => {};
  let syncRoute = () => {};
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

  const setPreload = on => {
    ctx.doc?.documentElement?.classList?.toggle('h5ve-yt-preload', !!on);
  };

  const syncScrollClasses = () => {
    const scrollOn = webFull && isScrollEnabled();
    (ctx.doc?.body || ctx.doc?.documentElement)?.classList?.toggle('h5ve-yt-scroll', scrollOn);
    ctx.doc?.documentElement?.classList?.toggle('h5ve-yt-scroll', scrollOn);
    if (ctx.doc?.documentElement) ctx.doc.documentElement.style.overflow = webFull && !scrollOn ? 'hidden' : '';
  };

  const applyWebFullscreen = (on, { scrollTop = false } = {}) => {
    webFull = !!on;
    ctx.bus.emit('switchWebFullscreen', webFull);
    (ctx.doc?.body || ctx.doc?.documentElement)?.classList?.toggle('gm-fp-body', webFull);
    ctx.doc?.documentElement?.classList?.toggle('gm-fp-root', webFull);
    syncScrollClasses();
    if (scrollTop) {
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

    isWebFullscreen: () => webFull,

    onVideoChange() {
      syncRoute();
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
      const p = getPlayer(session);
      if (!p || typeof p.setPlaybackRate !== 'function') return;
      const avail = typeof p.getAvailablePlaybackRates === 'function' ? p.getAvailablePlaybackRates() : null;
      const ok = Array.isArray(avail) && avail.length
        ? avail.some(r => Math.abs(Number(r) - rate) < 0.001)
        : (rate >= 0.25 && rate <= 2);
      if (ok) p.setPlaybackRate(rate);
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
          if (list.some(m => m.attributeName === 'theater') && !flexy.hasAttribute('theater') && webFull) {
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
          const doc = ctx.doc;
          if (doc?.fullscreenElement || doc?.webkitFullscreenElement) {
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
