import { climbUp, closest, containsDeep, doClick, eventPath, isVisibleEnough } from '../core/dom.js';
import { getKeyCode } from '../core/keys.js';
import { FullPage } from '../player/fullscreen.js';

const CARD_SEL = '[data-e2e="feed-video"], [id^="media-card-"], [data-scroll-index], [data-cinema-mode-open="true"], [data-cinema-mode-player-root], [data-cinema-mode-overlay-root]';
const PLAYER_SEL = '.tiktok-web-player, .xgplayer-container, [data-cinema-mode-player-root], [data-cinema-mode-overlay-root], [data-cinema-mode-player-interaction-layer], [data-cinema-mode-player-scroller], [data-cinema-mode-slot-stage]';
const ITEM_SEL = '[data-scroll-index], [id^="media-card-"], [data-cinema-mode-open="true"]';
const CINEMA_STATE_SEL = '[data-cinema-mode-open="true"], [data-cinema-mode="true"], [data-cinema-open="true"]';
const CINEMA_ENTRY_SEL = '[data-e2e="cinema-mode-entry"]';
const PLAY_SEL = '.xgplayer-start, .xgplayer-play, .xgplayer-icon-play, .xgplayer-icon-pause, [data-e2e="video-play"], [data-e2e="cinema-playback-control-play"], [data-cinema-playback-control="play"]';
const FS_SEL = '.xgplayer-fullscreen, .xgplayer-fullscreen-btn, .xgplayer-icon-fullscreen, .xgplayer-fullscreen-enter, .xgplayer-fullscreen-exit, [data-e2e="fullscreen-button"], [data-e2e="full-screen"], [data-e2e="video-fullscreen"], [data-e2e="video-fullscreen-icon"], [data-cinema-playback-control="fullscreen"]';
const NEXT_SEL = '[data-e2e="feed-navigation-next"]';
const BTN_ARIA_SEL = 'button[aria-label], [role="button"][aria-label]';

const EXIT_ARIA_RE = /exit|close|退出|关闭/i;
const NEXT_ARIA_RE = /^(?:next video|下一个视频|下一个)$/i;
const FS_ARIA_RE = /full\s*screen|全屏/i;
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

const isCinemaControl = el =>
  !!el && (
    el.getAttribute?.('data-e2e') === 'cinema-mode-entry' ||
    el.dataset?.e2e === 'cinema-mode-entry' ||
    !!closest(el, CINEMA_ENTRY_SEL) ||
    (!!closest(el, '[data-cinema-mode-top-chrome]') && EXIT_ARIA_RE.test(el.getAttribute?.('aria-label') || ''))
  );

export const createTiktokAdapter = ctx => {
  const cinemaState = new WeakMap();
  const markerSeen = new WeakSet();

  const findCard = v =>
    findCinemaRoot(v) || closest(v, CARD_SEL) || closest(v, 'section[aria-label="Watch in full screen"]') ||
    closest(v, '[data-scroll-index]') || closest(v, '[role="button"][tabindex="0"]');

  const findShell = v => {
    const p = closest(v, PLAYER_SEL);
    if (p) return p;
    const card = findCard(v);
    return queryRoot(card, PLAYER_SEL) || card || FullPage.getPlayerContainer(ctx, v);
  };

  const markerMatchesCard = (marker, card) =>
    !!(marker && card && (marker === card || containsDeep(card, marker) || containsDeep(marker, card)));

  const getRoots = session => {
    const roots = [];
    const add = r => { if (r && !roots.includes(r)) roots.push(r); };
    const v = session?.video;
    add(closest(v, PLAYER_SEL));
    add(findCard(v));
    add(session?.shell);
    add(v?.parentNode);
    const cinema = findCinemaRoot(v) || closest(v, '[data-cinema-mode-player-root], [data-cinema-mode-overlay-root]');
    if (cinema) {
      add(cinema);
      for (const r of ctx.queryAll('[data-cinema-mode-overlay-root], [data-cinema-mode-top-chrome]')) add(r);
    }
    for (let anc = findCard(v), d = 0; anc && d < 3; anc = climbUp(anc), d++) add(anc);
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

  const findControl = (session, spec, { excludeCinema = false, allowSingleGlobal = false } = {}) => {
    const v = session?.video;
    const card = findCard(v);
    const activeItem = closest(v, ITEM_SEL) || card;
    const usable = el => {
      if (!isUsable(el)) return false;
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

  const findVolumeApi = video => {
    let el = video;
    try {
      const pageVideos = Array.from(ctx.win?.document?.querySelectorAll?.('video') || []);
      el = pageVideos.find(c => c === video || c.isSameNode?.(video)) || video;
    } catch {}
    const seen = new Set();
    for (let depth = 0; el && depth < 10; depth++, el = climbUp(el)) {
      const node = el.wrappedJSObject || el;
      const key = Object.keys(node).find(k => k.startsWith('__reactFiber$'));
      for (let fiber = key ? node[key] : null, lv = 0; fiber && lv < 16; lv++, fiber = fiber.return) {
        if (seen.has(fiber)) break;
        seen.add(fiber);
        for (let hook = fiber.memoizedState, idx = 0; hook && idx < 96; idx++, hook = hook.next) {
          const st = hook.memoizedState;
          const cand = Array.isArray(st) ? st[0] : st;
          if (typeof cand?.setVolume === 'function' && typeof cand?.setMute === 'function' &&
              typeof cand?.getStaticBasicPlayerState === 'function') return cand;
        }
      }
    }
    return null;
  };

  const SPECS = {
    play: { sel: PLAY_SEL, ariaRe: PLAY_ARIA_RE },
    next: { sel: NEXT_SEL, ariaScope: '[data-cinema-mode-fixed-scroll-buttons]', ariaRe: NEXT_ARIA_RE },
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
      tipHost: `${PLAYER_SEL}, [data-e2e="feed-video"]`
    },
    flags: { middleClickVideoOverridesLink: true, scopedNextControl: true, preserveTipHostPosition: true },
    getShell: findShell,
    isWebFullscreen: isCinemaOpen,

    syncVolume(session) {
      const v = session?.video;
      if (!v || v.isConnected === false || !Number.isFinite(v.volume)) return false;
      const api = findVolumeApi(v);
      const st = api?.getStaticBasicPlayerState?.();
      if (!st || !Number.isFinite(st.volume) || typeof st.mute !== 'boolean') return false;
      if (Math.abs(st.volume - v.volume) > 1e-6) api.setVolume(v.volume);
      if (api.getStaticBasicPlayerState()?.mute !== !!v.muted) api.setMute(!!v.muted);
      return true;
    },

    controls: {
      play: session => {
        if (clickControl(session, SPECS.play)) return true;
        const v = session?.video;
        if (!v) return false;
        try { v.paused ? v.play?.() : v.pause?.(); return true; } catch { return false; }
      },
      webFullscreen: session => {
        if (!session?.video) return false;
        const wasOpen = isCinemaOpen(session);
        const ok = clickControl(session, wasOpen ? SPECS.cinemaExit : SPECS.cinemaEntry) ||
          (wasOpen && clickControl(session, SPECS.cinemaEntry));
        if (ok) { cinemaState.set(session, !wasOpen); return true; }
        if (typeof session.fullPage?.toggle === 'function') { session.fullPage.toggle(); return true; }
        return false;
      },
      fullscreen: session => {
        if (clickControl(session, SPECS.fs, { excludeCinema: true })) return true;
        session?.fullScreen?.toggle?.();
        return true;
      },
      next: session => clickControl(session, SPECS.next, { allowSingleGlobal: true })
    },

    setup() {
      ctx.mergeConfig({ smartVideo: true });
      const activate = ev => {
        const direct = eventPath(ev).find(n => String(n?.tagName || '').toUpperCase() === 'VIDEO');
        const v = direct || queryRoot(findCard(ev?.target), 'video');
        if (!v || v.isConnected === false || (!findCard(v) && !closest(v, PLAYER_SEL))) return;
        if (ev.type === 'play' && ctx.doc.pictureInPictureElement !== v && !isVisibleEnough(ctx.win, ctx.doc, v)) return;
        if (ctx.currentSession?.video !== v) ctx.bus.emit('activateVideo', v);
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
      ctx.doc.addEventListener?.('click', onClick, true);
      ctx.doc.addEventListener?.('keydown', onKey, true);
      return () => {
        ctx.doc.removeEventListener?.('pointerdown', activate, true);
        ctx.doc.removeEventListener?.('play', activate, true);
        ctx.doc.removeEventListener?.('click', onClick, true);
        ctx.doc.removeEventListener?.('keydown', onKey, true);
      };
    }
  };
};
