import { clamp } from '../core/config.js';
import { closest, doClick, eventPath, nodeMetaText } from '../core/dom.js';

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

export const createIqiyiAdapter = ctx => {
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
