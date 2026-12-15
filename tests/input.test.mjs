import assert from 'node:assert/strict';
import test from 'node:test';
import { RuntimeContext } from '../src/core/context.js';
import { CTRL_MASK, SHIFT_MASK, mouseDblKeyId, mouseKeyId } from '../src/core/keys.js';
import { ActionRegistry } from '../src/input/actions.js';
import { FrameBridge } from '../src/input/frame-bridge.js';
import { HotkeyManager } from '../src/input/hotkeys.js';
import { TipManager } from '../src/player/tip.js';
import { attachFakeShadow, createEnv } from './helpers/fake-dom.mjs';

const makeKeyEv = (type, init = {}) => ({
  type,
  keyCode: init.keyCode || 0,
  code: init.code || '',
  key: init.key || '',
  shiftKey: !!init.shiftKey,
  ctrlKey: !!init.ctrlKey,
  altKey: !!init.altKey,
  metaKey: !!init.metaKey,
  repeat: !!init.repeat,
  target: init.target || null,
  defaultPrevented: false,
  cancelable: true,
  preventDefault() { this.defaultPrevented = true; },
  stopPropagation() { this.stopped = true; },
  stopImmediatePropagation() { this.stoppedImm = true; }
});

test('actions: multi-binding, tap/hold slots, virtual digit fallback, conflict rollback, v1/v2 persistence', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);

  // Tap + hold share ArrowRight (39); default speed rule binds both ArrowRight (39) and Mouse Left
  assert.equal(actions.getActionIdForKey(39, 'tap'), 'seekForward');
  assert.equal(actions.getActionIdForKey(39, 'hold'), 'holdSpeed');
  assert.equal(actions.getActionIdForKey(mouseKeyId(0), 'hold'), 'holdSpeed');
  assert.equal(actions.getActionIdForKey(mouseKeyId(1), 'tap'), 'webFullscreen');
  assert.equal(actions.getActionIdForKey(mouseDblKeyId(0), 'tap'), 'fullscreen');
  // Hold actions reject double-click mouse binding
  assert.equal(actions.addBinding('holdSpeed', mouseDblKeyId(0)), false);
  assert.equal(actions.getLastError()?.type, 'invalid');

  // Built-in digit defaults remain virtual fallbacks (do not block ordinary actions)
  assert.equal(actions.getActionIdForKey(53), null); // '5'
  assert.equal(actions.isDigitFallbackEnabled(5), true);
  assert.equal(actions.setBinding('mute', 53), true);
  assert.equal(actions.getActionIdForKey(53, 'tap'), 'mute');
  assert.equal(actions.resetAction('mute'), true);

  // Customizing a digit suppresses its virtual fallback & binds custom key
  assert.equal(actions.setBinding('seekPercent3', 75 + CTRL_MASK), true);
  assert.equal(actions.isDigitFallbackEnabled(3), false);
  assert.equal(actions.getActionIdForKey(75 + CTRL_MASK, 'tap'), 'seekPercent3');

  // Disabling suppresses both custom and fallback
  assert.equal(actions.setEnabled('seekPercent3', false), true);
  assert.equal(actions.getActionIdForKey(75 + CTRL_MASK, 'tap'), null);
  assert.equal(actions.setEnabled('seekPercent3', true), true);
  assert.equal(actions.getActionIdForKey(75 + CTRL_MASK, 'tap'), 'seekPercent3');

  // Conflict rejected atomically
  assert.equal(actions.setBinding('screenshot', 32), false);
  assert.equal(actions.getLastError()?.type, 'conflict');
  assert.equal(actions.getActionIdForKey(80, 'tap'), 'screenshot');

  // Multi-binding add/remove + storage round-trip + v1 migration
  assert.equal(actions.addBinding('pip', mouseKeyId(3)), true);
  assert.deepEqual(actions.getConfiguredKeys('pip'), [73, mouseKeyId(3)]);
  assert.equal(actions.saveToStorage(env.gm), true);

  const actions2 = new ActionRegistry(ctx);
  actions2.loadFromStorage(env.gm);
  assert.deepEqual(actions2.getConfiguredKeys('pip'), [73, mouseKeyId(3)]);
  assert.equal(actions2.removeBinding('pip', mouseKeyId(3)), true);
  assert.deepEqual(actions2.getConfiguredKeys('pip'), [73]);

  // Legacy v1 single-key config loads cleanly
  actions2.loadUserConfig({ version: 1, enabled: { next: false }, bindings: { screenshot: 85 } });
  assert.equal(actions2.isEnabled('next'), false);
  assert.equal(actions2.getActionIdForKey(85, 'tap'), 'screenshot');

  // Removing the last shortcut leaves the action cleanly unassigned (no snap-back, no false conflict
  // even when another action has taken over its original default key), and persists across reload!
  const actions3 = new ActionRegistry(ctx);
  // Move mute (default M=77) to K=75, then assign M=77 to screenshot (default P=80)
  assert.equal(actions3.setBinding('mute', 75), true);
  assert.equal(actions3.addBinding('screenshot', 77), true);
  // Now remove mute's last shortcut (K=75): must NOT snap back to M=77 and falsely fail with conflict
  assert.equal(actions3.removeBinding('mute', 75), true);
  assert.deepEqual(actions3.getConfiguredKeys('mute'), []);
  assert.equal(actions3.getActionIdForKey(75, 'tap'), null);
  assert.equal(actions3.getActionIdForKey(77, 'tap'), 'screenshot');
  // Removing all default shortcuts on a digit action (53 = '5' and 101 = Numpad5) disables its virtual fallback too
  assert.equal(actions3.removeBinding('seekPercent5', 53), true);
  assert.equal(actions3.removeBinding('seekPercent5', 101), true);
  assert.deepEqual(actions3.getConfiguredKeys('seekPercent5'), []);
  assert.equal(actions3.isDigitFallbackEnabled(5), false);
  // Persists empty bindings cleanly across save/load
  assert.equal(actions3.saveToStorage(env.gm), true);
  const actions4 = new ActionRegistry(ctx);
  actions4.loadFromStorage(env.gm);
  assert.deepEqual(actions4.getConfiguredKeys('mute'), []);
  assert.deepEqual(actions4.getConfiguredKeys('seekPercent5'), []);
  assert.equal(actions4.isDigitFallbackEnabled(5), false);
  // Resetting restores default when default is free
  assert.equal(actions4.resetAction('seekPercent5'), true);
  assert.deepEqual(actions4.getConfiguredKeys('seekPercent5'), [53, 101]);
  assert.equal(actions4.isDigitFallbackEnabled(5), true);
});

test('hotkeys: tap vs hold on shared key, repeat arming, resetSpeed timer cleanup on M, typing guard', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const calls = [];
  const video = env.doc.createElement('video');
  env.doc.body.appendChild(video);
  const session = {
    video,
    isConnected: () => true,
    isVisible: () => true,
    canSeekToPercent: () => true,
    seekForward() { calls.push('seekForward'); },
    beginHoldSpeed() { calls.push('beginHold'); },
    armHoldSpeed() { calls.push('armHold'); },
    endHoldSpeed() { calls.push('endHold'); },
    resetTemporarySpeed() { calls.push('resetTemp'); },
    toggleMute() { calls.push('mute'); },
    seekToPercent(p) { calls.push(`pct:${p}`); return true; }
  };
  const hotkeys = new HotkeyManager(ctx, actions, () => session);
  hotkeys.start();

  // 1. Quick tap on ArrowRight -> only seekForward on keyup (no armHold)
  const d1 = makeKeyEv('keydown', { keyCode: 39, code: 'ArrowRight' });
  hotkeys.onKeyDown(d1);
  assert.equal(d1.defaultPrevented, true);
  assert.deepEqual(calls, ['beginHold']);
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 39, code: 'ArrowRight' }));
  assert.deepEqual(calls, ['beginHold', 'seekForward', 'endHold']);

  // 2. Hold ArrowRight + repeat -> arms hold immediately, keyup does NOT seekForward
  calls.length = 0;
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 39, code: 'ArrowRight' }));
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 39, code: 'ArrowRight', repeat: true }));
  assert.ok(calls.includes('armHold'));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 39, code: 'ArrowRight' }));
  assert.ok(!calls.includes('seekForward'));
  assert.ok(calls.includes('endHold'));

  // 3. Pressing M while ArrowRight timer is pending MUST clear hold timers so speed never re-arms
  calls.length = 0;
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 39, code: 'ArrowRight' }));
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 77, code: 'KeyM' }));
  assert.equal(hotkeys._heldKeys.size, 0);
  assert.ok(calls.includes('mute'));
  await new Promise(r => setTimeout(r, 290));
  assert.ok(!calls.includes('armHold'));

  // 4. Plain digit 5 seeks to 50%; typing in input ignores all shortcuts
  calls.length = 0;
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 53, code: 'Digit5' }));
  assert.deepEqual(calls, ['resetTemp', 'pct:50']);

  // 5. Double-press ('dbl') on any keyboard key (sharing key 77 'M' with tap 'mute') fires dbl cleanly with zero tap flicker!
  assert.equal(actions.addBinding('fullscreen', 77, 'dbl'), true);
  session.toggleFullscreen = () => calls.push('fullscreen');
  calls.length = 0;
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 77, code: 'KeyM' }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 77, code: 'KeyM' }));
  assert.equal(calls.includes('mute'), false); // Waits briefly for 2nd tap
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 77, code: 'KeyM' }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 77, code: 'KeyM' }));
  assert.deepEqual(calls.filter(c => c !== 'resetTemp'), ['fullscreen']);

  // Single tap on 77 waits 260ms then fires mute (not fullscreen)
  calls.length = 0;
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 77, code: 'KeyM' }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 77, code: 'KeyM' }));
  await new Promise(r => setTimeout(r, 290));
  assert.deepEqual(calls.filter(c => c !== 'resetTemp'), ['mute']);

  calls.length = 0;
  const input = env.doc.createElement('input');
  env.doc.body.appendChild(input);
  input.focus();
  const typingEv = makeKeyEv('keydown', { keyCode: 32, code: 'Space', target: input });
  hotkeys.onKeyDown(typingEv);
  assert.equal(typingEv.defaultPrevented, false);

  hotkeys.stop();
});

test('mouse-hotkeys: deferred single-click, zero-flicker double-click fullscreen, ad/skip-ad/overlay passthrough & link safety', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const calls = [];
  const shell = env.doc.createElement('div');
  const video = env.doc.createElement('video');
  video.setAttribute('aria-hidden', 'true'); // Exact Vidstack behavior on <media-provider> load()
  video.paused = false;
  const btn = env.doc.createElement('button');
  btn._rect = { left: 10, top: 320, right: 50, bottom: 350, width: 40, height: 30 };
  const btnIcon = env.doc.createElement('img');
  btnIcon._rect = { left: 12, top: 322, right: 48, bottom: 348, width: 36, height: 26 };
  btn.appendChild(btnIcon);
  const link = env.doc.createElement('a');
  link.setAttribute('href', 'https://example.com/other');
  link._rect = { left: 20, top: 20, right: 120, bottom: 50, width: 100, height: 30 };
  shell.appendChild(video);
  shell.appendChild(btn);
  shell.appendChild(link);
  env.doc.body.appendChild(shell);

  const session = {
    video,
    shell,
    isConnected: () => true,
    isVisible: () => true,
    beginHoldSpeed() { calls.push('beginHold'); },
    armHoldSpeed() { calls.push('armHold'); },
    endHoldSpeed() { calls.push('endHold'); },
    resetTemporarySpeed() {},
    playPause(opts) { calls.push(opts?.silent ? 'playPause:silent' : 'playPause'); },
    toggleFullscreen() { calls.push('fullscreen'); },
    fullscreenAction() { calls.push('fullscreen'); return true; },
    webFullscreenAction() { calls.push('webFullscreen'); return true; },
    screenshot() { calls.push('screenshot'); }
  };
  const hotkeys = new HotkeyManager(ctx, actions, () => session);
  hotkeys.start();

  // Click on button (or nested <img> inside button) is NOT intercepted
  const btnDown = { type: 'pointerdown', button: 0, clientX: 25, clientY: 335, target: btnIcon };
  btnIcon.dispatchEvent(btnDown);
  assert.equal(btnDown.defaultPrevented, false);

  // Middle click on link is NOT intercepted
  const linkMid = { type: 'pointerdown', button: 1, clientX: 50, clientY: 30, target: link };
  link.dispatchEvent(linkMid);
  assert.equal(linkMid.defaultPrevented, false);

  // 1. Double-click on playing video surface -> ONLY fullscreen (default), ZERO playPause calls (no pause-then-play flicker!)
  calls.length = 0;
  const vDown1 = { type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video };
  video.dispatchEvent(vDown1);
  assert.equal(vDown1.defaultPrevented, true);
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, target: video });
  assert.equal(calls.includes('playPause'), false); // Deferred while waiting for potential 2nd click

  video.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 202, clientY: 181, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 202, clientY: 181, target: video });
  await new Promise(r => setTimeout(r, 260));
  assert.deepEqual(calls.filter(c => c.startsWith('playPause') || c === 'webFullscreen' || c === 'fullscreen'), ['fullscreen']);

  // 2. Standalone single click -> triggers playPause once after delay
  calls.length = 0;
  video.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, target: video });
  assert.equal(calls.includes('playPause'), false);
  await new Promise(r => setTimeout(r, 260));
  assert.deepEqual(calls.filter(c => c.startsWith('playPause') || c === 'webFullscreen' || c === 'fullscreen'), ['playPause']);

  // 3. Middle click on video surface triggers webFullscreen immediately
  calls.length = 0;
  const midDown = { type: 'pointerdown', button: 1, clientX: 200, clientY: 180, target: video };
  video.dispatchEvent(midDown);
  assert.equal(midDown.defaultPrevented, true);
  assert.ok(calls.includes('webFullscreen'));

  // 3b. Customizing double-click left to another action triggers custom action cleanly
  assert.equal(actions.removeBinding('fullscreen', mouseDblKeyId(0)), true);
  assert.equal(actions.addBinding('screenshot', mouseDblKeyId(0)), true);
  calls.length = 0;
  video.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 210, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 210, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 210, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 210, clientY: 180, target: video });
  await new Promise(r => setTimeout(r, 260));
  assert.deepEqual(calls, ['beginHold', 'endHold', 'screenshot']);
  actions.resetAll();

  // 3c. Customizing Right Mouse double-click ({ key: mouseKeyId(2), press: 'dbl' }) executes cleanly with zero flicker
  assert.equal(actions.addBinding('screenshot', mouseKeyId(2), 'dbl'), true);
  calls.length = 0;
  const right1 = { type: 'pointerdown', button: 2, clientX: 220, clientY: 180, target: video };
  video.dispatchEvent(right1);
  assert.equal(right1.defaultPrevented, true);
  video.dispatchEvent({ type: 'pointerup', button: 2, clientX: 220, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerdown', button: 2, clientX: 220, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 2, clientX: 220, clientY: 180, target: video });
  await new Promise(r => setTimeout(r, 260));
  assert.deepEqual(calls, ['screenshot']);
  actions.resetAll();

  // 4. Full-size ad blocker overlay (e.g. VAST / xmorex pre-roll) passes through to site
  const adBlocker = env.doc.createElement('div');
  adBlocker.className = 'vast-blocker';
  adBlocker._rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  shell.appendChild(adBlocker);
  const adDown = { type: 'pointerdown', button: 0, clientX: 300, clientY: 180, target: adBlocker };
  adBlocker.dispatchEvent(adDown);
  assert.equal(adDown.defaultPrevented, false);
  adBlocker.remove();

  // 5. Obfuscated-class "Skip Ad" <div> button passes through to site (text + computed cursor)
  const skipDiv = env.doc.createElement('div');
  skipDiv.className = 'x9k2m';
  skipDiv._rect = { left: 500, top: 280, right: 620, bottom: 320, width: 120, height: 40 };
  skipDiv._computed.cursor = 'pointer';
  skipDiv.textContent = '跳过广告';
  shell.appendChild(skipDiv);
  const skipDown = { type: 'pointerdown', button: 0, clientX: 550, clientY: 300, target: skipDiv };
  skipDiv.dispatchEvent(skipDown);
  assert.equal(skipDown.defaultPrevented, false);
  skipDiv.remove();

  // 6. When player is in ad-showing state (or visible .skip_button exists), even clicks on video pass through
  const skipBadge = env.doc.createElement('div');
  skipBadge.className = 'skip_button';
  skipBadge._rect = { left: 520, top: 280, right: 620, bottom: 320, width: 100, height: 40 };
  shell.appendChild(skipBadge);
  const duringAd = { type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video };
  video.dispatchEvent(duringAd);
  assert.equal(duringAd.defaultPrevented, false);
  skipBadge.remove();

  // 7. Unplayed video covered by an opaque/obfuscated start overlay passes first click through;
  //    once playing, takeover resumes automatically.
  video.paused = true;
  video.currentTime = 0;
  video.played = { length: 0 };
  const cover = env.doc.createElement('div');
  cover.className = 'c1a2b3';
  cover._rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  shell.appendChild(cover);
  const prePlayEv = { type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: cover };
  cover.dispatchEvent(prePlayEv);
  assert.equal(prePlayEv.defaultPrevented, false);

  video.paused = false;
  const playingEv = { type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: cover };
  cover.dispatchEvent(playingEv);
  assert.equal(playingEv.defaultPrevented, true);
  cover.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, target: cover });
  hotkeys.mouse.cancelPendingClick();
  cover.remove();

  // 8. Video with no source yet (readyState=0, empty src) passes click through for lazy player init
  video.readyState = 0;
  video.src = '';
  video.currentSrc = '';
  const noSrcEv = { type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video };
  video.dispatchEvent(noSrcEv);
  assert.equal(noSrcEv.defaultPrevented, false);

  hotkeys.stop();
});

test('mouse-hotkeys: Vidstack gesture/blocker layers, data-playing attrs, disabled ad overlay & native video[controls] zone', async () => {
  const env = createEnv({ href: 'https://xmorex.com/video/abc' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const calls = [];

  const outerShell = env.doc.createElement('div');
  outerShell.id = 'vidstack-shell';
  outerShell._computed.cursor = 'pointer';
  const player = env.doc.createElement('media-player');
  player.dataset = { canPlay: '', playing: '', controls: '' };
  const provider = env.doc.createElement('media-provider');
  const video = env.doc.createElement('video');
  video.setAttribute('aria-hidden', 'true'); // Exact Vidstack behavior on <media-provider> load()
  video.paused = false;
  provider.appendChild(video);

  const layout = env.doc.createElement('media-video-layout');
  const gestures = env.doc.createElement('div');
  gestures.className = 'vds-gestures';
  const leftSeekGesture = env.doc.createElement('media-gesture');
  leftSeekGesture.className = 'vds-gesture';
  leftSeekGesture.setAttribute('action', 'seek:-10');
  leftSeekGesture._rect = { left: 0, top: 0, right: 128, bottom: 360, width: 128, height: 360 }; // 20% width
  leftSeekGesture._computed.cursor = 'pointer';
  const blocker = env.doc.createElement('div');
  blocker.className = 'vds-blocker';
  blocker._computed.cursor = 'pointer';
  gestures.appendChild(leftSeekGesture);
  gestures.appendChild(blocker);

  // Controls wrapper contains a button with "Skip" text -> must NOT poison layout wrapper
  const controls = env.doc.createElement('div');
  controls.className = 'vds-controls';
  const skipCtrlBtn = env.doc.createElement('button');
  skipCtrlBtn.textContent = 'Skip +10s';
  skipCtrlBtn._rect = { left: 20, top: 320, right: 90, bottom: 350, width: 70, height: 30 };
  controls.appendChild(skipCtrlBtn);

  // Disabled leftover ad layer (pointer-events: none) must NOT keep ad-showing stuck
  const deadAd = env.doc.createElement('div');
  deadAd.className = 'vast-blocker';
  deadAd._computed.pointerEvents = 'none';

  layout.appendChild(gestures);
  layout.appendChild(controls);
  player.appendChild(provider);
  player.appendChild(layout);
  player.appendChild(deadAd);
  outerShell.appendChild(player);
  env.doc.body.appendChild(outerShell);

  const session = {
    video,
    shell: player,
    isConnected: () => true,
    isVisible: () => true,
    beginHoldSpeed() {},
    armHoldSpeed() {},
    endHoldSpeed() {},
    resetTemporarySpeed() {},
    playPause() { calls.push('playPause'); },
    toggleFullscreen() { calls.push('fullscreen'); },
    webFullscreenAction() { calls.push('webFullscreen'); return true; }
  };
  const hotkeys = new HotkeyManager(ctx, actions, () => session);
  hotkeys.start();

  // Double-click on left 20% <media-gesture> -> taken over, zero playPause, triggers fullscreen (default)
  const gDown1 = { type: 'pointerdown', button: 0, clientX: 60, clientY: 180, target: leftSeekGesture };
  leftSeekGesture.dispatchEvent(gDown1);
  assert.equal(gDown1.defaultPrevented, true);
  leftSeekGesture.dispatchEvent({ type: 'pointerup', button: 0, clientX: 60, clientY: 180, target: leftSeekGesture });
  leftSeekGesture.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 60, clientY: 180, target: leftSeekGesture });
  leftSeekGesture.dispatchEvent({ type: 'pointerup', button: 0, clientX: 60, clientY: 180, target: leftSeekGesture });
  await new Promise(r => setTimeout(r, 250));
  assert.deepEqual(calls, ['fullscreen']);

  // Click on .vds-blocker -> taken over
  calls.length = 0;
  const bDown = { type: 'pointerdown', button: 0, clientX: 300, clientY: 180, target: blocker };
  blocker.dispatchEvent(bDown);
  assert.equal(bDown.defaultPrevented, true);
  blocker.dispatchEvent({ type: 'pointerup', button: 0, clientX: 300, clientY: 180, target: blocker });
  hotkeys.mouse.cancelPendingClick();

  // Click on real control button inside .vds-controls -> passes through
  const btnEv = { type: 'pointerdown', button: 0, clientX: 50, clientY: 335, target: skipCtrlBtn };
  skipCtrlBtn.dispatchEvent(btnEv);
  assert.equal(btnEv.defaultPrevented, false);

  // Native <video controls>: top/middle surface taken over, bottom control bar passes through
  video.controls = true;
  const upperEv = { type: 'pointerdown', button: 0, clientX: 300, clientY: 150, target: video };
  video.dispatchEvent(upperEv);
  assert.equal(upperEv.defaultPrevented, true);
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 300, clientY: 150, target: video });
  hotkeys.mouse.cancelPendingClick();

  const bottomBarEv = { type: 'pointerdown', button: 0, clientX: 300, clientY: 340, target: video };
  video.dispatchEvent(bottomBarEv);
  assert.equal(bottomBarEv.defaultPrevented, false);

  hotkeys.stop();
});

test('compatibility: avoids play/pause oscillation with isolated extensions, ignores synthetic/prevented events & foreign overlays', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const calls = [];
  const shell = env.doc.createElement('div');
  const video = env.doc.createElement('video');
  video.paused = false;
  shell.appendChild(video);
  env.doc.body.appendChild(shell);

  const session = {
    video,
    shell,
    isConnected: () => true,
    isVisible: () => true,
    beginHoldSpeed() {},
    armHoldSpeed() {},
    endHoldSpeed() {},
    resetTemporarySpeed() {},
    playPause() { calls.push('playPause'); video.paused = !video.paused; },
    toggleFullscreen() { calls.push('fullscreen'); }
  };
  const hotkeys = new HotkeyManager(ctx, actions, () => session);
  hotkeys.start();

  // 1. Isolated Chrome extension toggles video.pause() during 220ms deferred click window -> script MUST NOT toggle back to play!
  video.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, target: video });
  // Simulate another extension pausing the video 30ms later
  await new Promise(r => setTimeout(r, 30));
  video.paused = true;
  video.dispatchEvent({ type: 'pause' });
  await new Promise(r => setTimeout(r, 250));
  assert.deepEqual(calls, []);
  assert.equal(video.paused, true);

  // 2. Synthetic mouse/keyboard events (isTrusted: false) and already-defaultPrevented events are ignored
  video.paused = false;
  const synMouse = { type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video, isTrusted: false };
  video.dispatchEvent(synMouse);
  assert.equal(synMouse.defaultPrevented, false);

  const prePrevented = { type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video, defaultPrevented: true };
  video.dispatchEvent(prePrevented);
  assert.equal(hotkeys.mouse.gesture, null);

  const synKey = makeKeyEv('keydown', { keyCode: 32, code: 'Space' });
  synKey.isTrusted = false;
  hotkeys.onKeyDown(synKey);
  assert.equal(synKey.defaultPrevented, false);
  assert.deepEqual(calls, []);

  // 3. Third-party extension Shadow DOM widget (e.g. Video Speed Controller) mounted over video is NOT intercepted
  const vscHost = env.doc.createElement('div');
  vscHost.className = 'vsc-controller';
  vscHost._rect = { left: 10, top: 10, right: 120, bottom: 40, width: 110, height: 30 };
  const vscShadow = attachFakeShadow(vscHost);
  const vscBtn = env.doc.createElement('span');
  vscBtn._rect = { left: 12, top: 12, right: 40, bottom: 38, width: 28, height: 26 };
  vscShadow.appendChild(vscBtn);
  shell.appendChild(vscHost);
  const vscDown = { type: 'pointerdown', button: 0, clientX: 20, clientY: 20, target: vscBtn };
  vscBtn.dispatchEvent(vscDown);
  assert.equal(vscDown.defaultPrevented, false);

  // 4. Detached extension popup mounted on document.body floating over video coordinates is NOT intercepted
  const extFloat = env.doc.createElement('div');
  extFloat._rect = { left: 100, top: 100, right: 300, bottom: 200, width: 200, height: 100 };
  env.doc.body.appendChild(extFloat);
  const floatDown = { type: 'pointerdown', button: 0, clientX: 150, clientY: 150, target: extFloat };
  extFloat.dispatchEvent(floatDown);
  assert.equal(floatDown.defaultPrevented, false);

  hotkeys.stop();
});

test('focus-release: blurs progress slider, volume slider, and player buttons after click while preserving danmaku inputs & open menus', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const calls = [];
  const shell = env.doc.createElement('div');
  const video = env.doc.createElement('video');
  video.paused = false;

  const progressSlider = env.doc.createElement('input');
  progressSlider.type = 'range';
  progressSlider._rect = { left: 10, top: 320, right: 500, bottom: 336, width: 490, height: 16 };

  const volumeBtn = env.doc.createElement('button');
  volumeBtn._rect = { left: 510, top: 320, right: 550, bottom: 350, width: 40, height: 30 };

  const menuBtn = env.doc.createElement('button');
  menuBtn.setAttribute('aria-haspopup', 'menu');
  menuBtn.setAttribute('aria-expanded', 'true');
  menuBtn._rect = { left: 560, top: 320, right: 600, bottom: 350, width: 40, height: 30 };

  const dmInput = env.doc.createElement('input');
  dmInput.type = 'text';
  dmInput._rect = { left: 100, top: 320, right: 300, bottom: 350, width: 200, height: 30 };

  shell.appendChild(video);
  shell.appendChild(progressSlider);
  shell.appendChild(volumeBtn);
  shell.appendChild(menuBtn);
  shell.appendChild(dmInput);
  env.doc.body.appendChild(shell);

  const session = {
    video,
    shell,
    isConnected: () => true,
    isVisible: () => true,
    resetTemporarySpeed() {},
    adjustVolume(d) { calls.push(`vol:${d}`); }
  };
  const hotkeys = new HotkeyManager(ctx, actions, () => session);
  hotkeys.start();

  // 1. Clicking progress slider focuses it during drag, then blurs cleanly after pointerup/click
  progressSlider.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 328, target: progressSlider });
  progressSlider.focus();
  assert.equal(env.doc.activeElement, progressSlider);
  progressSlider.dispatchEvent({ type: 'pointerup', button: 0, clientX: 250, clientY: 328, target: progressSlider });
  progressSlider.dispatchEvent({ type: 'click', button: 0, clientX: 250, clientY: 328, target: progressSlider });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(env.doc.activeElement, env.doc.body);

  // Pressing ArrowUp now adjusts volume cleanly
  const up = makeKeyEv('keydown', { keyCode: 38, code: 'ArrowUp' });
  hotkeys.onKeyDown(up);
  assert.equal(up.defaultPrevented, true);
  assert.deepEqual(calls, ['vol:0.1']);

  // 2. Clicking a normal player button releases sticky focus after click
  volumeBtn.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 520, clientY: 335, target: volumeBtn });
  volumeBtn.focus();
  volumeBtn.dispatchEvent({ type: 'pointerup', button: 0, clientX: 520, clientY: 335, target: volumeBtn });
  volumeBtn.dispatchEvent({ type: 'click', button: 0, clientX: 520, clientY: 335, target: volumeBtn });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(env.doc.activeElement, env.doc.body);

  // 3. Expanded menu trigger (aria-expanded="true") keeps focus so menu doesn't collapse prematurely
  menuBtn.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 580, clientY: 335, target: menuBtn });
  menuBtn.focus();
  menuBtn.dispatchEvent({ type: 'pointerup', button: 0, clientX: 580, clientY: 335, target: menuBtn });
  menuBtn.dispatchEvent({ type: 'click', button: 0, clientX: 580, clientY: 335, target: menuBtn });
  await new Promise(r => setTimeout(r, 80));
  assert.equal(env.doc.activeElement, menuBtn);

  // 4. Danmaku text input inside player keeps focus for typing
  dmInput.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 150, clientY: 335, target: dmInput });
  dmInput.focus();
  dmInput.dispatchEvent({ type: 'pointerup', button: 0, clientX: 150, clientY: 335, target: dmInput });
  dmInput.dispatchEvent({ type: 'click', button: 0, clientX: 150, clientY: 335, target: dmInput });
  await new Promise(r => setTimeout(r, 80));
  assert.equal(env.doc.activeElement, dmInput);

  // 5. Fallback defense: even if site re-focuses slider asynchronously, pressing ArrowUp immediately blurs slider
  progressSlider.focus();
  assert.equal(env.doc.activeElement, progressSlider);
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 38, code: 'ArrowUp' }));
  assert.equal(env.doc.activeElement, env.doc.body);

  // 6. Native <video controls> UA Shadow DOM focusin (no pointerup/click bubbled) auto-blurs so Chromium won't swallow keys
  video.controls = true;
  video.focus();
  env.doc.dispatchEvent({ type: 'focusin', target: video });
  await new Promise(r => setTimeout(r, 90));
  assert.equal(env.doc.activeElement, env.doc.body);

  // 7. Keyboard Tab navigation preserves focus for accessibility
  env.win.dispatchEvent({ type: 'keydown', key: 'Tab', keyCode: 9 });
  volumeBtn.focus();
  env.doc.dispatchEvent({ type: 'focusin', target: volumeBtn });
  await new Promise(r => setTimeout(r, 90));
  assert.equal(env.doc.activeElement, volumeBtn);

  hotkeys.stop();
});

test('frame-bridge: announces only after session exists and forwards allowed hotkeys to visible iframe', () => {
  const parentEnv = createEnv({ href: 'https://parent.test/', isTop: true });
  const childEnv = createEnv({ href: 'https://embed.test/player', isTop: false });

  // Wire child -> parent and parent -> child postMessage
  const iframe = parentEnv.doc.createElement('iframe');
  iframe.contentWindow = childEnv.win;
  parentEnv.doc.body.appendChild(iframe);
  childEnv.win.top = {
    postMessage(data) {
      parentEnv.win.dispatchEvent({ type: 'message', source: childEnv.win, origin: 'https://embed.test', data });
    }
  };
  childEnv.win.postMessage = data => {
    childEnv.win.dispatchEvent({ type: 'message', source: childEnv.win.top, origin: 'https://parent.test', data });
  };

  const pCtx = new RuntimeContext({ win: parentEnv.win, doc: parentEnv.doc, loc: parentEnv.loc, GM: parentEnv.gm });
  const pActions = new ActionRegistry(pCtx);
  const pBridge = new FrameBridge(pCtx);
  pCtx.frameBridge = pBridge;
  const pHotkeys = new HotkeyManager(pCtx, pActions, () => pCtx.currentSession);
  pCtx.hotkeys = pHotkeys;
  pBridge.start();
  pHotkeys.start();

  const cCtx = new RuntimeContext({ win: childEnv.win, doc: childEnv.doc, loc: childEnv.loc, GM: childEnv.gm });
  const cActions = new ActionRegistry(cCtx);
  const cBridge = new FrameBridge(cCtx);
  cCtx.frameBridge = cBridge;
  const cHotkeys = new HotkeyManager(cCtx, cActions, () => cCtx.currentSession);
  cCtx.hotkeys = cHotkeys;
  cBridge.start();
  cHotkeys.start();

  // Before child has a video, parent knows no video frame
  assert.equal(pBridge.videoFrameSources.size, 0);

  const video = childEnv.doc.createElement('video');
  childEnv.doc.body.appendChild(video);
  const calls = [];
  cCtx.currentSession = {
    video,
    isConnected: () => true,
    isVisible: () => true,
    canSeek: () => true,
    canSeekToPercent: () => true,
    isForcedLive: () => false,
    adjustVolume(d) { calls.push(`vol:${d}`); },
    screenshot() { calls.push('screenshot'); },
    togglePresetRate(r) { calls.push(`preset:${r}`); },
    togglePip() { calls.push('pip'); },
    resetTemporarySpeed() {}
  };
  const tap2 = cActions.addSpeedRule({ mode: 'tap', rate: 2, keys: [50] });
  pActions.addSpeedRule({ mode: 'tap', rate: 2, keys: [50] });
  assert.ok(tap2);
  cCtx.bus.emit('videochange', cCtx.currentSession);
  assert.equal(pBridge.videoFrameSources.size, 1);

  // Parent ArrowUp forwards to child (and keyup releases forwarded key ownership)
  const up = makeKeyEv('keydown', { keyCode: 38, code: 'ArrowUp' });
  pHotkeys.onKeyDown(up);
  pHotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 38, code: 'ArrowUp' }));
  assert.equal(up.defaultPrevented, true);
  assert.deepEqual(calls, ['vol:0.1']);

  // Screenshot ('P' = 80) and custom speed rule ('2' = 50) forward to child iframe
  calls.length = 0;
  const pKey = makeKeyEv('keydown', { keyCode: 80, code: 'KeyP' });
  pHotkeys.onKeyDown(pKey);
  pHotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 80, code: 'KeyP' }));
  assert.equal(pKey.defaultPrevented, true);
  const twoKey = makeKeyEv('keydown', { keyCode: 50, code: 'Digit2' });
  pHotkeys.onKeyDown(twoKey);
  pHotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 50, code: 'Digit2' }));
  assert.equal(twoKey.defaultPrevented, true);
  assert.deepEqual(calls, ['screenshot', 'preset:2']);

  // Child screenshot download relay triggers anchor download on top window & sends ack
  const downloads = [];
  const origCreate = parentEnv.doc.createElement.bind(parentEnv.doc);
  parentEnv.doc.createElement = tag => {
    const el = origCreate(tag);
    if (tag === 'a') {
      const origClick = el.click.bind(el);
      el.click = () => { downloads.push({ href: el.href, download: el.download }); origClick(); };
    }
    return el;
  };
  let acked = null;
  childEnv.win.addEventListener('message', ev => {
    if (ev.data?.id === 'h5ve:download-screenshot-ack') acked = ev.data.reqId;
  });
  childEnv.win.top.postMessage({
    id: 'h5ve:download-screenshot',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    filename: 'clip.png',
    reqId: 'req_1'
  }, '*');
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].download, 'clip.png');
  assert.equal(acked, 'req_1');

  // Privileged PiP ('I' = 73) is NOT forwarded
  calls.length = 0;
  const pip = makeKeyEv('keydown', { keyCode: 73, code: 'KeyI' });
  pHotkeys.onKeyDown(pip);
  assert.equal(pip.defaultPrevented, false);
  assert.deepEqual(calls, []);

  // CSS-hidden iframe is skipped
  iframe._computed.visibility = 'hidden';
  const up2 = makeKeyEv('keydown', { keyCode: 38, code: 'ArrowUp' });
  pHotkeys.onKeyDown(up2);
  assert.equal(up2.defaultPrevented, false);

  pBridge.stop(); pHotkeys.stop();
  cBridge.stop(); cHotkeys.stop();
});

test('mouse-hotkeys: left-click on YouTube/Bilibili control bar background never leaks to playPause even when webFullscreen is bound to double-click left', async () => {
  // 1. YouTube player with webFullscreen rebound to Double-Click Left
  const ytEnv = createEnv({ href: 'https://www.youtube.com/watch?v=test123' });
  const ytCtx = new RuntimeContext({ win: ytEnv.win, doc: ytEnv.doc, loc: ytEnv.loc, GM: ytEnv.gm });
  const ytActions = new ActionRegistry(ytCtx);
  ytActions.removeBinding('fullscreen', mouseDblKeyId(0));
  assert.equal(ytActions.addBinding('webFullscreen', mouseDblKeyId(0)), true);

  const ytCalls = [];
  const moviePlayer = ytEnv.doc.createElement('div');
  moviePlayer.id = 'movie_player';
  moviePlayer.className = 'html5-video-player';
  moviePlayer._rect = { left: 16, top: 68, right: 889, bottom: 559, width: 873, height: 491 };
  const ytVideo = ytEnv.doc.createElement('video');
  ytVideo._rect = { left: 16, top: 68, right: 889, bottom: 559, width: 873, height: 491 };
  ytVideo.paused = false;

  const chromeBottom = ytEnv.doc.createElement('div');
  chromeBottom.className = 'ytp-chrome-bottom';
  chromeBottom._rect = { left: 28, top: 500, right: 877, bottom: 559, width: 849, height: 59 };
  const chromeControls = ytEnv.doc.createElement('div');
  chromeControls.className = 'ytp-chrome-controls';
  chromeControls._rect = { left: 28, top: 503, right: 877, bottom: 559, width: 849, height: 56 };
  const leftControls = ytEnv.doc.createElement('div');
  leftControls.className = 'ytp-left-controls';
  leftControls._rect = { left: 28, top: 503, right: 629, bottom: 559, width: 601, height: 56 };
  chromeControls.appendChild(leftControls);
  chromeBottom.appendChild(chromeControls);
  moviePlayer.appendChild(ytVideo);
  moviePlayer.appendChild(chromeBottom);
  ytEnv.doc.body.appendChild(moviePlayer);

  const ytSession = {
    video: ytVideo,
    shell: moviePlayer,
    isConnected: () => true,
    isVisible: () => true,
    beginHoldSpeed() {},
    armHoldSpeed() { ytCalls.push('holdSpeed'); },
    endHoldSpeed() {},
    resetTemporarySpeed() {},
    playPause() { ytCalls.push('playPause'); },
    webFullscreenAction() { ytCalls.push('webFullscreen'); return true; }
  };
  const ytHotkeys = new HotkeyManager(ytCtx, ytActions, () => ytSession);
  ytHotkeys.start();

  // Clicking empty strip in .ytp-left-controls, .ytp-chrome-controls & Enhancer for YouTube .efyt-control-bar must NOT pause video
  const efytBar = ytEnv.doc.createElement('div');
  efytBar.className = 'efyt-control-bar centered';
  efytBar._rect = { left: 300, top: 580, right: 700, bottom: 616, width: 400, height: 36 };
  moviePlayer.appendChild(efytBar);
  for (const [target, cx, cy] of [
    [leftControls, 450, 552],
    [chromeControls, 450, 552],
    [chromeBottom, 450, 552],
    [efytBar, 450, 598]
  ]) {
    const down = { type: 'pointerdown', button: 0, clientX: cx, clientY: cy, target };
    target.dispatchEvent(down);
    assert.equal(down.defaultPrevented, false);
    target.dispatchEvent({ type: 'pointerup', button: 0, clientX: cx, clientY: cy, target });
  }
  await new Promise(r => setTimeout(r, 260));
  assert.deepEqual(ytCalls, []);

  // Middle click on overlay control bar still triggers webFullscreen
  const midEv = { type: 'pointerdown', button: 1, clientX: 450, clientY: 552, target: chromeControls };
  chromeControls.dispatchEvent(midEv);
  assert.equal(midEv.defaultPrevented, true);
  assert.deepEqual(ytCalls, ['webFullscreen']);

  // Double-click left on actual video surface still triggers webFullscreen cleanly (zero playPause)
  ytCalls.length = 0;
  ytVideo.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 400, clientY: 250, target: ytVideo });
  ytVideo.dispatchEvent({ type: 'pointerup', button: 0, clientX: 400, clientY: 250, target: ytVideo });
  ytVideo.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 400, clientY: 250, target: ytVideo });
  ytVideo.dispatchEvent({ type: 'pointerup', button: 0, clientX: 400, clientY: 250, target: ytVideo });
  await new Promise(r => setTimeout(r, 260));
  assert.deepEqual(ytCalls, ['webFullscreen']);
  ytHotkeys.stop();

  // 2. Bilibili player with control-wrap, control-bottom, wide center & below-video sending-bar
  const biliEnv = createEnv({ href: 'https://www.bilibili.com/video/BV1test' });
  const biliCtx = new RuntimeContext({ win: biliEnv.win, doc: biliEnv.doc, loc: biliEnv.loc, GM: biliEnv.gm });
  const biliActions = new ActionRegistry(biliCtx);
  biliActions.removeBinding('fullscreen', mouseDblKeyId(0));
  biliActions.addBinding('webFullscreen', mouseDblKeyId(0));

  const biliCalls = [];
  const biliPlayer = biliEnv.doc.createElement('div');
  biliPlayer.id = 'bilibili-player';
  biliPlayer._rect = { left: 40, top: 100, right: 1320, bottom: 866, width: 1280, height: 766 };
  const videoArea = biliEnv.doc.createElement('div');
  videoArea.className = 'bpx-player-video-area';
  videoArea._rect = { left: 40, top: 100, right: 1320, bottom: 820, width: 1280, height: 720 };
  const biliVideo = biliEnv.doc.createElement('video');
  biliVideo._rect = { left: 40, top: 100, right: 1320, bottom: 820, width: 1280, height: 720 };
  biliVideo.paused = false;

  const ctrlWrap = biliEnv.doc.createElement('div');
  ctrlWrap.className = 'bpx-player-control-wrap';
  ctrlWrap._rect = { left: 40, top: 765, right: 1320, bottom: 820, width: 1280, height: 55 };
  const ctrlEntity = biliEnv.doc.createElement('div');
  ctrlEntity.className = 'bpx-player-control-entity';
  ctrlEntity._rect = { left: 40, top: 785, right: 1320, bottom: 820, width: 1280, height: 35 };
  const ctrlBottom = biliEnv.doc.createElement('div');
  ctrlBottom.className = 'bpx-player-control-bottom';
  ctrlBottom._rect = { left: 40, top: 785, right: 1320, bottom: 820, width: 1280, height: 35 };
  const ctrlCenter = biliEnv.doc.createElement('div');
  ctrlCenter.className = 'bpx-player-control-bottom-center';
  ctrlCenter._rect = { left: 200, top: 785, right: 960, bottom: 820, width: 760, height: 35 };
  ctrlBottom.appendChild(ctrlCenter);
  ctrlEntity.appendChild(ctrlBottom);
  ctrlWrap.appendChild(ctrlEntity);
  videoArea.appendChild(biliVideo);
  videoArea.appendChild(ctrlWrap);

  const sendingBar = biliEnv.doc.createElement('div');
  sendingBar.className = 'bpx-player-sending-bar';
  sendingBar._rect = { left: 40, top: 820, right: 1320, bottom: 866, width: 1280, height: 46 };
  biliPlayer.appendChild(videoArea);
  biliPlayer.appendChild(sendingBar);
  biliEnv.doc.body.appendChild(biliPlayer);

  const biliSession = {
    video: biliVideo,
    shell: biliPlayer,
    isConnected: () => true,
    isVisible: () => true,
    beginHoldSpeed() {},
    armHoldSpeed() { biliCalls.push('holdSpeed'); },
    endHoldSpeed() {},
    resetTemporarySpeed() {},
    playPause() { biliCalls.push('playPause'); },
    webFullscreenAction() { biliCalls.push('webFullscreen'); return true; }
  };
  const biliHotkeys = new HotkeyManager(biliCtx, biliActions, () => biliSession);
  biliHotkeys.start();

  for (const target of [ctrlWrap, ctrlBottom, ctrlCenter, sendingBar]) {
    const down = { type: 'pointerdown', button: 0, clientX: 600, clientY: 800, target };
    target.dispatchEvent(down);
    assert.equal(down.defaultPrevented, false);
    target.dispatchEvent({ type: 'pointerup', button: 0, clientX: 600, clientY: 800, target });
  }
  await new Promise(r => setTimeout(r, 260));
  assert.deepEqual(biliCalls, []);

  // Middle click on below-video sending bar (outside video rect) must NOT trigger webFullscreen
  const midSending = { type: 'pointerdown', button: 1, clientX: 600, clientY: 840, target: sendingBar };
  sendingBar.dispatchEvent(midSending);
  assert.equal(midSending.defaultPrevented, false);
  assert.deepEqual(biliCalls, []);

  biliHotkeys.stop();
});

test('mouse-hotkeys: generic & 115-style players block click-through in pointer-events-none control bar gaps, floating buttons & below-video bars', async () => {
  // 1. 115-style player: small volume <input type="range"> + obfuscated custom bottom bar with <a> buttons;
  //    clicking a pointer-events:none gap (target=<video>) inside the visible bar band must NOT pause video.
  const env = createEnv({ href: 'https://115vod.com/?pickcode=abc' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const calls = [];

  const shell = env.doc.createElement('div');
  shell.id = 'js-video_box';
  shell._rect = { left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 };
  const video = env.doc.createElement('video');
  video._rect = { left: 0, top: 0, right: 1000, bottom: 560, width: 1000, height: 560 };
  video.paused = false;

  const customBar = env.doc.createElement('div');
  customBar.className = 'x115_bottom_chrome';
  customBar._rect = { left: 0, top: 500, right: 1000, bottom: 560, width: 1000, height: 60 };
  customBar._computed.backgroundColor = 'rgba(0, 0, 0, 0)';
  const playLink = env.doc.createElement('a');
  playLink.setAttribute('rel', 'play');
  playLink._rect = { left: 16, top: 516, right: 48, bottom: 548, width: 32, height: 32 };
  playLink._computed.backgroundColor = 'rgba(0, 0, 0, 0)';
  const volRange = env.doc.createElement('input');
  volRange.type = 'range';
  volRange._rect = { left: 80, top: 526, right: 140, bottom: 538, width: 60, height: 12 };
  const fullLink = env.doc.createElement('a');
  fullLink.setAttribute('rel', 'web_fullscreen');
  fullLink._rect = { left: 940, top: 516, right: 980, bottom: 548, width: 40, height: 32 };
  fullLink._computed.backgroundColor = 'rgba(0, 0, 0, 0)';
  customBar.appendChild(playLink);
  customBar.appendChild(volRange);
  customBar.appendChild(fullLink);

  shell.appendChild(video);
  shell.appendChild(customBar);
  env.doc.body.appendChild(shell);

  const tip = new TipManager(ctx);
  const session = {
    video,
    shell,
    tip,
    isConnected: () => true,
    isVisible: () => true,
    beginHoldSpeed() {},
    armHoldSpeed() { calls.push('holdSpeed'); },
    endHoldSpeed() {},
    resetTemporarySpeed() {},
    playPause() { calls.push('playPause'); },
    fullscreenAction() { calls.push('fullscreen'); return true; },
    webFullscreenAction() { calls.push('webFullscreen'); return true; }
  };
  const hotkeys = new HotkeyManager(ctx, actions, () => session);
  hotkeys.start();

  // Click lands on <video> through a pointer-events:none gap between volume & fullscreen buttons (y=535)
  // AND in the 12px strip below buttons (y=554) -> must NOT be intercepted!
  for (const y of [535, 554]) {
    const gapDown = { type: 'pointerdown', button: 0, clientX: 500, clientY: y, target: video };
    video.dispatchEvent(gapDown);
    assert.equal(gapDown.defaultPrevented, false);
    video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 500, clientY: y, target: video });
  }
  // Click in below-video chrome strip inside shell (y=580 > video.bottom=560) -> must NOT be intercepted!
  const belowDown = { type: 'pointerdown', button: 0, clientX: 500, clientY: 580, target: shell };
  shell.dispatchEvent(belowDown);
  assert.equal(belowDown.defaultPrevented, false);
  shell.dispatchEvent({ type: 'pointerup', button: 0, clientX: 500, clientY: 580, target: shell });
  await new Promise(r => setTimeout(r, 250));
  assert.deepEqual(calls, []);

  // Once control bar auto-hides (opacity: 0), clicking y=535 on video works normally again
  customBar._computed.opacity = '0';
  tip.invalidateBarCache();
  const hiddenDown = { type: 'pointerdown', button: 0, clientX: 500, clientY: 535, target: video };
  video.dispatchEvent(hiddenDown);
  assert.equal(hiddenDown.defaultPrevented, true);
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 500, clientY: 535, target: video });
  await new Promise(r => setTimeout(r, 250));
  assert.deepEqual(calls, ['playPause']);

  // Upper/center video surface still pauses normally while bar is visible
  calls.length = 0;
  customBar._computed.opacity = '1';
  tip.invalidateBarCache();
  const centerDown = { type: 'pointerdown', button: 0, clientX: 500, clientY: 240, target: video };
  video.dispatchEvent(centerDown);
  assert.equal(centerDown.defaultPrevented, true);
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 500, clientY: 240, target: video });
  await new Promise(r => setTimeout(r, 250));
  assert.deepEqual(calls, ['playPause']);
  hotkeys.stop();

  // 2. Site with NO bar wrapper at all (only floating left/right buttons directly inside full-size overlay)
  const env2 = createEnv({ href: 'https://custom-site.example/watch' });
  const ctx2 = new RuntimeContext({ win: env2.win, doc: env2.doc, loc: env2.loc, GM: env2.gm });
  const actions2 = new ActionRegistry(ctx2);
  const calls2 = [];

  const player2 = env2.doc.createElement('div');
  player2.className = 'custom-stage';
  player2._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  const video2 = env2.doc.createElement('video');
  video2._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  video2.paused = false;
  const fullOverlay = env2.doc.createElement('div');
  fullOverlay.className = 'full-ui-layer';
  fullOverlay._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  const leftBtn = env2.doc.createElement('button');
  leftBtn._rect = { left: 16, top: 404, right: 52, bottom: 438, width: 36, height: 34 };
  const rightBtn = env2.doc.createElement('button');
  rightBtn._rect = { left: 748, top: 404, right: 784, bottom: 438, width: 36, height: 34 };
  fullOverlay.appendChild(leftBtn);
  fullOverlay.appendChild(rightBtn);
  player2.appendChild(video2);
  player2.appendChild(fullOverlay);
  env2.doc.body.appendChild(player2);

  const tip2 = new TipManager(ctx2);
  const session2 = {
    video: video2,
    shell: player2,
    tip: tip2,
    isConnected: () => true,
    isVisible: () => true,
    beginHoldSpeed() {},
    armHoldSpeed() {},
    endHoldSpeed() {},
    resetTemporarySpeed() {},
    playPause() { calls2.push('playPause'); }
  };
  const hotkeys2 = new HotkeyManager(ctx2, actions2, () => session2);
  hotkeys2.start();

  // Clicking empty middle gap between floating left & right buttons (target=fullOverlay, y=422) must NOT pause!
  const floatGap = { type: 'pointerdown', button: 0, clientX: 400, clientY: 422, target: fullOverlay };
  fullOverlay.dispatchEvent(floatGap);
  assert.equal(floatGap.defaultPrevented, false);
  fullOverlay.dispatchEvent({ type: 'pointerup', button: 0, clientX: 400, clientY: 422, target: fullOverlay });
  await new Promise(r => setTimeout(r, 250));
  assert.deepEqual(calls2, []);

  // Clicking middle of overlay (y=200) still pauses normally
  const midOverlay = { type: 'pointerdown', button: 0, clientX: 400, clientY: 200, target: fullOverlay };
  fullOverlay.dispatchEvent(midOverlay);
  assert.equal(midOverlay.defaultPrevented, true);
  fullOverlay.dispatchEvent({ type: 'pointerup', button: 0, clientX: 400, clientY: 200, target: fullOverlay });
  await new Promise(r => setTimeout(r, 250));
  assert.deepEqual(calls2, ['playPause']);
  hotkeys2.stop();
});


test('speed-rules: custom hold & tap rules CRUD, conflict rollback, digit override, multi-rate hold dispatch & persistence', () => {
  const env = createEnv();
  env.gm.setValue('longPressRate', 2.5); // Legacy setting should migrate when no v3 speedRules exist
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  actions.loadFromStorage(env.gm);

  // Default: ONLY one rule (hold ArrowRight & Mouse Left -> migrated 2.5x; default without legacy is 3x)
  const initialRules = actions.getSpeedRules();
  assert.equal(initialRules.length, 1);
  assert.equal(initialRules[0].id, 'holdSpeed');
  assert.equal(initialRules[0].mode, 'hold');
  assert.equal(initialRules[0].rate, 2.5);
  assert.deepEqual(initialRules[0].keys, [39, mouseKeyId(0)]);

  // Resetting restores pure default 3x hold ArrowRight
  actions.resetSpeedRules();
  assert.equal(actions.getSpeedRule('holdSpeed').rate, 3);

  // Same speed rule supports BOTH tap and hold bindings per shortcut; slot conflicts roll back cleanly
  assert.equal(actions.addBinding('holdSpeed', 39, 'tap'), false); // 39|tap belongs to seekForward
  assert.equal(actions.getLastError()?.type, 'conflict');
  assert.equal(actions.addBinding('holdSpeed', 51, 'tap'), true); // '3' tap on holdSpeed toggles 3x!
  // Hold slots on ANY normal action (e.g. screenshot) also persist cleanly alongside tap slots
  assert.equal(actions.addBinding('screenshot', 75, 'hold'), true);
  assert.deepEqual(actions.getConfiguredBindings('screenshot'), [
    { key: 80, press: 'tap' },
    { key: 75, press: 'hold' }
  ]);
  assert.equal(actions.removeBinding('holdSpeed', 51, 'tap'), true);

  // Add custom speed presets for top-row digits 1=1x, 2=2x, 3=3x + hold V=2x & Side1
  assert.equal(actions.removeBinding('seekPercent1', 49), true);
  assert.equal(actions.removeBinding('seekPercent2', 50), true);
  assert.equal(actions.removeBinding('seekPercent3', 51), true);
  const r1 = actions.addSpeedRule({ mode: 'tap', rate: 1, keys: [49] });
  const r2 = actions.addSpeedRule({ mode: 'tap', rate: 2, keys: [50] });
  const r3 = actions.addSpeedRule({ mode: 'tap', rate: 3, keys: [51] });
  const rh = actions.addSpeedRule({ mode: 'hold', rate: 2, keys: [86, mouseKeyId(3)] });
  assert.ok(r1 && r2 && r3 && rh);

  // Save & reload v3 config preserves per-binding press types & all speed rules
  assert.equal(actions.saveToStorage(env.gm), true);
  const actions2 = new ActionRegistry(ctx);
  actions2.loadFromStorage(env.gm);
  assert.equal(actions2.getSpeedRules().length, 5);
  assert.equal(actions2.getSpeedRule(r2.id).rate, 2);
  assert.equal(actions2.getActionIdForKey(75, 'hold'), 'screenshot');
  assert.deepEqual(actions2.getConfiguredKeys(rh.id), [86, mouseKeyId(3)]);

  // End-to-end HotkeyManager dispatch passes each rule's own rate and executes held normal actions on repeat/hold!
  const calls = [];
  const video = env.doc.createElement('video');
  env.doc.body.appendChild(video);
  const session = {
    video,
    isConnected: () => true,
    isVisible: () => true,
    canSeekToPercent: () => true,
    beginHoldSpeed() { calls.push('beginHold'); },
    armHoldSpeed(rate) { calls.push(`hold:${rate}`); },
    endHoldSpeed() { calls.push('endHold'); },
    togglePresetRate(rate) { calls.push(`tap:${rate}`); },
    screenshot() { calls.push('screenshot'); },
    resetTemporarySpeed() {}
  };
  const hotkeys = new HotkeyManager(ctx, actions2, () => session);
  hotkeys.start();

  // Press '2' -> tap:2 (NOT seekPercent2!)
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 50, code: 'Digit2' }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 50, code: 'Digit2' }));
  // Quick tap on 'K' (bound as hold screenshot) does NOT trigger screenshot; holding triggers it once!
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 75, code: 'KeyK' }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 75, code: 'KeyK' }));
  assert.equal(calls.includes('screenshot'), false);
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 75, code: 'KeyK' }));
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 75, code: 'KeyK', repeat: true }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 75, code: 'KeyK' }));
  // Hold 'V' (86) -> hold:2
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 86, code: 'KeyV' }));
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 86, code: 'KeyV', repeat: true }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 86, code: 'KeyV' }));
  // Hold ArrowRight (39) -> hold:3
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 39, code: 'ArrowRight' }));
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 39, code: 'ArrowRight', repeat: true }));
  hotkeys.onKeyUp(makeKeyEv('keyup', { keyCode: 39, code: 'ArrowRight' }));

  assert.deepEqual(calls, ['tap:2', 'screenshot', 'beginHold', 'hold:2', 'endHold', 'beginHold', 'hold:3', 'endHold']);
  hotkeys.stop();
});


test('seek-rules: custom progress jump rules CRUD, legacy digit migration, deletion disables fallback & dispatches cleanly', () => {
  const env = createEnv();
  env.gm.setValue('digitSeekPercents', [5, 15, 20, 30, 40, 50, 60, 70, 80, 95]);
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  actions.loadFromStorage(env.gm);

  // Legacy digitSeekPercents migrated into seekPercent0..9
  assert.equal(actions.getSeekRules().length, 10);
  assert.equal(actions.getSeekRule('seekPercent0').percent, 5);
  assert.equal(actions.getSeekRule('seekPercent9').percent, 95);

  // Deleting seekPercent1 immediately disables digit-1 virtual fallback
  assert.equal(actions.isDigitFallbackEnabled(1), true);
  assert.equal(actions.removeSeekRule('seekPercent1'), true);
  assert.equal(actions.isDigitFallbackEnabled(1), false);
  assert.equal(actions.getSeekRules().length, 9);

  // Add a custom seek rule (e.g., G=71 -> 88%) and update an existing rule
  const custom = actions.addSeekRule({ percent: 88, keys: [71] });
  assert.ok(custom);
  assert.equal(custom.percent, 88);
  assert.equal(actions.getActionIdForKey(71, 'tap'), custom.id);
  assert.equal(actions.updateSeekRule('seekPercent5', { percent: 55 }), true);

  // Save & reload v3 config preserves seekRules + bindings
  assert.equal(actions.saveToStorage(env.gm), true);
  const actions2 = new ActionRegistry(ctx);
  actions2.loadFromStorage(env.gm);
  assert.equal(actions2.getSeekRules().length, 10);
  assert.equal(actions2.getSeekRule('seekPercent1'), null);
  assert.equal(actions2.getSeekRule('seekPercent5').percent, 55);
  assert.equal(actions2.getSeekRule(custom.id).percent, 88);
  assert.deepEqual(actions2.getConfiguredKeys(custom.id), [71]);

  // Dispatch via HotkeyManager
  const seeks = [];
  const video = env.doc.createElement('video');
  env.doc.body.appendChild(video);
  const session = {
    video,
    isConnected: () => true,
    isVisible: () => true,
    canSeekToPercent: () => true,
    seekToPercent(p) { seeks.push(p); return true; },
    resetTemporarySpeed() {}
  };
  const hotkeys = new HotkeyManager(ctx, actions2, () => session);
  hotkeys.start();

  // Digit 5 uses updated 55%; Digit 1 was deleted so ignored; 'G' triggers custom 88%
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 53, code: 'Digit5' }));
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 49, code: 'Digit1' }));
  hotkeys.onKeyDown(makeKeyEv('keydown', { keyCode: 71, code: 'KeyG' }));
  assert.deepEqual(seeks, [55, 88]);

  // Resetting seek rules restores all 10 defaults (0%-90%)
  actions2.resetSeekRules();
  assert.equal(actions2.getSeekRules().length, 10);
  assert.equal(actions2.getSeekRule('seekPercent1').percent, 10);
  assert.equal(actions2.getSeekRule('seekPercent5').percent, 50);
  hotkeys.stop();
});
