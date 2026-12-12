import { AdapterRegistry } from './adapters/index.js';
import { RuntimeContext } from './core/context.js';
import { PlayerPopupGuard } from './core/popup-guard.js';
import { VideoRegistry } from './core/video-registry.js';
import { ActionRegistry } from './input/actions.js';
import { FrameBridge } from './input/frame-bridge.js';
import { HotkeyManager } from './input/hotkeys.js';
import { PlayerSession } from './player/session.js';
import { SettingsPanel } from './ui/settings-panel.js';

export const bootstrap = (ctx = new RuntimeContext()) => {
  let started = false;

  const start = () => {
    if (started || ctx.isVerificationPage()) return;
    started = true;
    ctx.startUrlWatcher();

    const actions = new ActionRegistry(ctx);
    const adapters = new AdapterRegistry(ctx, actions);
    const activeAdapter = adapters.apply();
    actions.loadFromStorage(ctx.GM);

    const frameBridge = new FrameBridge(ctx);
    ctx.frameBridge = frameBridge;
    frameBridge.start();

    const popupGuard = new PlayerPopupGuard(ctx);
    ctx.popupGuard = popupGuard;
    popupGuard.start();

    const hotkeys = new HotkeyManager(ctx, actions, () => ctx.currentSession);
    ctx.hotkeys = hotkeys;
    hotkeys.start();

    const settingsPanel = new SettingsPanel(ctx, actions);
    settingsPanel.start();

    const registry = new VideoRegistry(ctx);
    const activateVideo = video => {
      if (ctx.currentSession?.video === video) {
        registry.activeVideo = video;
        return true;
      }
      registry.activeVideo = null;
      try {
        ctx.currentSession?.destroy();
        ctx.currentSession = null;
        ctx.currentSession = new PlayerSession(ctx, video, activeAdapter);
        registry.activeVideo = video;
        return true;
      } catch (err) {
        ctx.currentSession = null;
        ctx.debug('player session init failed; will retry:', err);
        return false;
      }
    };

    ctx.bus.on('activateVideo', activateVideo);
    ctx.bus.on('resolveVideoSession', () => registry.scan());
    registry.start(activateVideo);
    ctx.logInit();
  };

  if (ctx.isVerificationPage()) return ctx;
  if (ctx.doc.documentElement) {
    start();
  } else {
    const MO = ctx.win.MutationObserver || MutationObserver;
    const obs = new MO(() => {
      if (!ctx.doc.documentElement) return;
      obs.disconnect();
      start();
    });
    obs.observe(ctx.doc, { childList: true });
  }
  return ctx;
};

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  bootstrap();
}
