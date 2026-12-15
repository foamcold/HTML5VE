import { clamp } from '../core/config.js';
import { closest, doClick, nodeMetaText } from '../core/dom.js';
import { isClickableRendered } from '../core/player-detect.js';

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

export const createYoukuAdapter = ctx => {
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
