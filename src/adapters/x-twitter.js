import { closest, eventPath, stopEvent } from '../core/dom.js';
import { mouseKeyId } from '../core/keys.js';
import { FullPage, FullScreen } from '../player/fullscreen.js';

const SHELL_SEL = '[data-testid="videoPlayer"], [data-testid="videoComponent"], [data-testid="videoPlayerPreview"]';
const GUARDED = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'auxclick', 'click'];

export const createXAdapter = ctx => {
  const findShell = video => closest(video, SHELL_SEL) || FullPage.getPlayerContainer(ctx, video);

  const toggleWebFullscreen = session => {
    if (!session?.video) return;
    if (session.fullPage?._isFull) {
      if (Date.now() - (session._xEnteredAt || 0) < 700) return;
      session.fullPage.exit();
      return;
    }
    const shell = findShell(session.video) || session.video;
    const comp = closest(session.video, '[data-testid="videoComponent"]');
    session.fullPage = new FullPage(ctx, shell, () => session.video, { fixedMode: true, extraRoots: comp ? [comp] : [] });
    session.fullPage.enter();
    if (!session.fullPage._isFull) return;
    session._xEnteredAt = Date.now();
    session.shell = shell;
    session.fullScreen = new FullScreen(ctx, shell);
  };

  return {
    id: 'x-twitter',
    match: () => ctx.domain === 'x' || ctx.domain === 'twitter',
    flags: { middleClickVideoOverridesLink: true },
    controls: { webFullscreen: toggleWebFullscreen },

    setup() {
      let gesture = null;
      const inVideo = (v, ev) => {
        if (!v?.isConnected || ev.clientX == null || ev.clientY == null) return false;
        const r = v.getBoundingClientRect?.();
        return !!(r && r.width >= 2 && r.height >= 2 && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom);
      };
      const collectVideos = () => {
        const list = Array.from(ctx.doc.getElementsByTagName('video'));
        for (const root of ctx.shadowRoots || []) {
          try { list.push(...root.querySelectorAll('video')); } catch {}
        }
        return Array.from(new Set(list));
      };
      const findVideoAt = ev => {
        const direct = eventPath(ev).find(n => n?.tagName === 'VIDEO');
        if (inVideo(direct, ev)) return direct;
        for (const n of ctx.doc.elementsFromPoint?.(ev.clientX, ev.clientY) || []) {
          if (n.tagName === 'VIDEO' && inVideo(n, ev)) return n;
          const v = n?.querySelector?.('video') || n?.parentElement?.querySelector?.('video');
          if (inVideo(v, ev)) return v;
        }
        return collectVideos().find(v => inVideo(v, ev)) || null;
      };
      const isMidStart = ev =>
        (ev.type === 'pointerdown' && (ev.button === 1 || (ev.buttons & 4))) ||
        ((ev.type === 'mousedown' || ev.type === 'auxclick') && ev.button === 1);

      const onEvent = ev => {
        if (gesture && Date.now() <= gesture.expires &&
            (ev.clientX == null || (Math.abs(ev.clientX - gesture.x) <= 100 && Math.abs(ev.clientY - gesture.y) <= 100))) {
          return stopEvent(ev);
        }
        if (!isMidStart(ev)) return;
        const hit = findVideoAt(ev);
        if (!hit) return;
        if (ctx.currentSession?.video !== hit) ctx.bus.emit('activateVideo', hit);
        const session = ctx.currentSession?.video === hit ? ctx.currentSession : null;
        if (!session) return;
        gesture = { x: ev.clientX, y: ev.clientY, expires: Date.now() + 1800 };
        stopEvent(ev);
        const midKey = mouseKeyId(1);
        if (ctx.hotkeys?.actions?.has(midKey, 'tap')) {
          ctx.hotkeys.actions.handle({ h5veKeyId: midKey, pressType: 'tap', button: 1 }, session);
        } else {
          (session.webFullscreenAction || session.toggleWebFullscreen).call(session);
        }
      };

      for (const t of GUARDED) ctx.win.addEventListener(t, onEvent, true);
      return () => { for (const t of GUARDED) ctx.win.removeEventListener(t, onEvent, true); };
    }
  };
};
