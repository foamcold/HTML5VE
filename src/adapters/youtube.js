import { closest, doClick, polling } from '../core/dom.js';

const YT_CSS = `
.gm-fp-body :is(#masthead-container, ytd-masthead, #secondary, #below, ytd-playlist-panel-renderer, #comments, #panels) {
  display: none !important; opacity: 0 !important; visibility: hidden !important;
}
.gm-fp-body :is(#page-manager, ytd-app, #columns, #primary) { margin: 0 !important; padding: 0 !important; top: 0 !important; }
.gm-fp-body :is(ytd-app, #page-manager, ytd-watch-flexy, #player-theater-container, #full-bleed-container) {
  contain: none !important; transform: none !important; perspective: none !important; filter: none !important; backdrop-filter: none !important;
}
.gm-fp-body ytd-watch-flexy[theater] {
  --ytd-watch-flexy-player-height: 100vh !important; --ytd-watch-flexy-max-player-height: 100vh !important;
  --ytd-watch-flexy-min-player-height: 100vh !important; --ytd-watch-flexy-player-width: 100vw !important;
  --ytd-watch-flexy-space-below-player: 0px !important;
}
.gm-fp-body :is(#player-theater-container, #full-bleed-container) {
  position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important;
  max-height: 100vh !important; min-height: 100vh !important; z-index: 2147483644 !important; background: #000 !important; margin: 0 !important; padding: 0 !important;
}
.gm-fp-body :is(#player-theater-container, #full-bleed-container) :is(#player-container-outer, #player-container-inner, #container, #ytd-player, #player, #movie_player, .html5-video-player, .html5-video-container) {
  width: 100% !important; height: 100% !important; min-height: 100% !important; max-height: 100% !important;
  padding: 0 !important; margin: 0 !important; top: 0 !important; left: 0 !important;
}
.gm-fp-body :is(#player-theater-container, #full-bleed-container) video.html5-main-video {
  width: 100% !important; height: 100% !important; max-width: 100% !important; max-height: 100% !important;
  top: 0 !important; left: 0 !important; object-fit: contain !important;
}
.gm-fp-body :is(.ytp-chrome-bottom, .ytp-chrome-top) { width: calc(100% - 24px) !important; left: 12px !important; }
`;

export const createYoutubeAdapter = ctx => {
  let webFull = false;
  const isShortsPage = () => /^\/shorts(?:\/|$)/.test(ctx.path || ctx.loc?.pathname || '');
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

  return {
    id: 'youtube',
    match: () => ctx.domain === 'youtube',
    selectors: {
      shell: '#shorts-player, #player',
      play: 'button.ytp-play-button',
      next: 'a.ytp-next-button',
      fullscreen: 'button.ytp-fullscreen-button',
      tipHost: '#shorts-player, #movie_player, .html5-video-player, ytd-reel-video-renderer[is-active] #player-container, ytd-reel-video-renderer[is-active]'
    },
    flags: { takeOverLeftHoldOnVideo: true },

    getShell(video) {
      return closest(video, 'ytd-reel-video-renderer, #shorts-player, #miniplayer, #player') || null;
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
        webFull = !webFull;
        ctx.bus.emit('switchWebFullscreen', webFull);
        (ctx.doc.body || ctx.doc.documentElement).classList.toggle('gm-fp-body', webFull);
        ctx.doc.documentElement.classList.toggle('gm-fp-root', webFull);
        ctx.doc.documentElement.style.overflow = webFull ? 'hidden' : '';
        ctx.win.dispatchEvent(new Event('resize'));
        setTimeout(() => ctx.win.dispatchEvent(new Event('resize')), 100);
      }
    },

    setup() {
      const cleanups = [];
      ctx.addStyle(YT_CSS);
      const offSwitch = ctx.bus.on('switchWebFullscreen', entering => {
        const flexy = ctx.query('ytd-watch-flexy');
        const btn = ctx.query('button.ytp-size-button');
        if (flexy && btn && entering && !flexy.hasAttribute('theater')) btn.click();
      });
      // On YouTube Shorts, observe active reel switch so activeVideo switches immediately
      // when scrolling between reels (observe only the Shorts container when present, avoiding whole-document subtree cost).
      const onReelChange = () => {
        ctx.checkUrlChange?.();
        ctx.bus.emit('resolveVideoSession');
      };
      if (ctx.win?.addEventListener) {
        ctx.win.addEventListener('yt-navigate-finish', onReelChange, true);
        cleanups.push(() => ctx.win.removeEventListener('yt-navigate-finish', onReelChange, true));
      }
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
      const offShortsUrl = ctx.bus.on('urlchange', () => { if (isShortsPage()) attachReelObserver(); });
      cleanups.push(offShortsUrl);
      if (isShortsPage()) attachReelObserver();
      const timer = polling(ctx.doc, flexy => {
        const MO = ctx.win.MutationObserver || MutationObserver;
        const obs = new MO(list => {
          if (list.some(m => m.attributeName === 'theater') && !flexy.hasAttribute('theater') && webFull) {
            ctx.currentSession?.toggleWebFullscreen();
          }
        });
        obs.observe(flexy, { attributes: true, attributeFilter: ['theater'] });
        cleanups.push(() => obs.disconnect());
      }, 'ytd-watch-flexy');
      return () => {
        offSwitch();
        clearInterval(timer);
        for (const fn of cleanups.splice(0)) fn();
      };
    }
  };
};
