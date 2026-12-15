import { climbUp, closest, doClick, eventPath, isVisibleEnough } from '../core/dom.js';
import { FullPage } from '../player/fullscreen.js';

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

export const createDouyinAdapter = ctx => {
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
