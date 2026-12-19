import { doClick, polling } from '../core/dom.js';

export const BILI_AUTO_WEBFS_KEY = 'autoBilibiliWebFullscreen';
export const BILI_SCROLL_WEBFS_KEY = 'bilibiliWebFullscreenScroll';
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

export const createBilibiliAdapter = ctx => {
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
