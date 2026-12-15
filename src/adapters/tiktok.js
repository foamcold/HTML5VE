import { climbUp, closest, containsDeep, doClick, eventPath, isVisibleEnough } from '../core/dom.js';
import { getKeyCode } from '../core/keys.js';
import { FullPage } from '../player/fullscreen.js';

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

export const createTiktokAdapter = ctx => {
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
