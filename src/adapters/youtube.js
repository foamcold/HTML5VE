import { doClick, polling } from '../core/dom.js';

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
  const getPlayer = () => ctx.doc?.getElementById?.('movie_player') || ctx.query('#movie_player');

  return {
    id: 'youtube',
    match: () => ctx.domain === 'youtube',
    selectors: {
      shell: '#player',
      play: 'button.ytp-play-button',
      next: 'a.ytp-next-button',
      fullscreen: 'button.ytp-fullscreen-button',
      tipHost: '#movie_player, .html5-video-player, .html5-video-container'
    },
    flags: { takeOverLeftHoldOnVideo: true },

    isIgnoredVideo(video) {
      return !!(video.closest?.('ytd-video-preview, .ytd-video-preview, #miniplayer') ||
        video.classList?.contains('ytp-miniplayer-video'));
    },

    syncRate(_session, rate) {
      const p = getPlayer();
      if (!p || typeof p.setPlaybackRate !== 'function') return;
      const avail = typeof p.getAvailablePlaybackRates === 'function' ? p.getAvailablePlaybackRates() : null;
      const ok = Array.isArray(avail) && avail.length
        ? avail.some(r => Math.abs(Number(r) - rate) < 0.001)
        : (rate >= 0.25 && rate <= 2);
      if (ok) p.setPlaybackRate(rate);
    },

    syncVolume(_session, { volume, unmute } = {}) {
      const p = getPlayer();
      if (!p || typeof p.setVolume !== 'function') return;
      if (unmute && volume > 0 && p.isMuted?.() && typeof p.unMute === 'function') p.unMute();
      p.setVolume(volume * 100);
    },

    isMuted(session) {
      const p = getPlayer();
      try { if (typeof p?.isMuted === 'function') return !!p.isMuted(); } catch {}
      return !!session?.video?.muted;
    },

    syncMute(_session, muted) {
      const p = getPlayer();
      if (!p) return;
      if (muted && typeof p.mute === 'function') p.mute();
      else if (!muted && typeof p.unMute === 'function') p.unMute();
    },

    controls: {
      play: session => {
        const btn = ctx.query('button.ytp-play-button', session?.shell) || ctx.query('button.ytp-play-button');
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
