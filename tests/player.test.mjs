import assert from 'node:assert/strict';
import test from 'node:test';
import { RuntimeContext } from '../src/core/context.js';
import { PlayerSession } from '../src/player/session.js';
import { createEnv, createFakeAudioContextClass } from './helpers/fake-dom.mjs';

test('player: rate memory, Z recall toggle, hold-speed autoplay on paused (not ended), and live degradation', () => {
  const env = createEnv({ href: 'https://video.example.com/1' });
  env.gm.setValue('defaultRate', 1);
  env.gm.setValue('longPressRate', 2.5);
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const video = env.doc.createElement('video');
  env.doc.body.appendChild(video);
  const session = new PlayerSession(ctx, video, null);

  // Adjust rate persists per site
  session.adjustRate(0.5);
  assert.equal(video.playbackRate, 1.5);
  assert.equal(env.gm.getValue('playbackRate:example'), 1.5);

  // Z toggles between remembered 1.5 and default 1.0
  session.resetOrRestoreRate();
  assert.equal(video.playbackRate, 1);
  session.resetOrRestoreRate();
  assert.equal(video.playbackRate, 1.5);

  // Hold speed on paused video auto-resumes playback & restores original rate on end
  video.paused = true;
  session.beginHoldSpeed();
  assert.equal(session.armHoldSpeed(), true);
  assert.equal(video.playbackRate, 2.5);
  assert.equal(video.paused, false);
  assert.equal(session.endHoldSpeed(), true);
  assert.equal(video.playbackRate, 1.5);

  // Ended video is NOT auto-restarted
  video.paused = true;
  video.ended = true;
  session.beginHoldSpeed();
  session.armHoldSpeed();
  assert.equal(video.paused, true);
  session.endHoldSpeed();

  // Forced live degrades hold-speed to single seekForward (when seekable)
  video.ended = false;
  ctx.config.isLive = true;
  const before = video.currentTime;
  session.beginHoldSpeed();
  session.armHoldSpeed();
  assert.equal(video.currentTime, before); // isLive blocks canSeek()

  session.destroy();
});

test('player: WebAudio volume ceiling 100-300%, CORS guard, deferred activation, graph failure, native drop & mute', () => {
  const env = createEnv({ href: 'https://example.com/watch' });
  env.gm.setValue('volumeLimit', 300);
  env.gm.setValue('volumeStep', 10);
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const video = env.doc.createElement('video');
  video.volume = 1;
  video.src = 'https://example.com/media/clip.mp4';
  video.currentSrc = video.src;
  env.doc.body.appendChild(video);
  const session = new PlayerSession(ctx, video, null);

  // 20 presses walk from 100% to 300%
  for (let i = 0; i < 20; i++) session.adjustVolume(0.1);
  assert.equal(session.getVolumeLevel(), 3);
  assert.equal(video.volume, 1);
  assert.equal(session.volumeBoost.value, 3);
  assert.equal(env.AudioCtx.instances.length, 1);

  // Lowering ceiling clamps active boosted level
  env.gm.setValue('volumeLimit', 150);
  assert.equal(session.applyVolumeLimit(), true);
  assert.equal(session.getVolumeLevel(), 1.5);
  assert.equal(session.volumeBoost.value, 1.5);

  // Native volume drop below 100% drops boost immediately
  session.volumeMemory.ignoreUntil = 0;
  video.volume = 0.5;
  video.dispatchEvent({ type: 'volumechange' });
  assert.equal(session.boostedLevel, null);
  assert.equal(session.volumeBoost.value, 1);

  // Mute toggle
  assert.equal(session.toggleMute(), true);
  assert.equal(video.muted, true);
  assert.equal(session.toggleMute(), true);
  assert.equal(video.muted, false);
  session.destroy();

  // Cross-origin without CORS refuses boost without creating AudioContext
  const env2 = createEnv({ href: 'https://example.com/watch' });
  env2.gm.setValue('volumeLimit', 200);
  const ctx2 = new RuntimeContext({ win: env2.win, doc: env2.doc, loc: env2.loc, GM: env2.gm });
  const v2 = env2.doc.createElement('video');
  v2.src = v2.currentSrc = 'https://cdn.other.test/v.mp4';
  env2.doc.body.appendChild(v2);
  const s2 = new PlayerSession(ctx2, v2, null);
  s2.setVolume(1.5, { persist: true, showTip: true });
  assert.equal(s2.boostedLevel, null);
  assert.equal(env2.AudioCtx.instances.length, 0);
  assert.equal(env2.gm.getValue('volumeLevel:example'), 1);

  // Adding crossorigin attribute allows CORS cross-origin boost
  v2.setAttribute('crossorigin', '');
  s2.setVolume(1.8, { persist: true, showTip: true });
  assert.equal(s2.getVolumeLevel(), 1.8);
  assert.equal(env2.AudioCtx.instances.length, 1);
  s2.destroy();

  // Deferred activation before user interaction starts on first real input
  const env3 = createEnv({ href: 'https://example.com/watch' });
  env3.win.navigator.userActivation.hasBeenActive = false;
  env3.gm.setValue('volumeLimit', 200);
  const ctx3 = new RuntimeContext({ win: env3.win, doc: env3.doc, loc: env3.loc, GM: env3.gm });
  const v3 = env3.doc.createElement('video');
  env3.doc.body.appendChild(v3);
  const s3 = new PlayerSession(ctx3, v3, null);
  s3.setVolume(1.6);
  assert.equal(s3.pendingBoostLevel, 1.6);
  assert.equal(s3.boostedLevel, null);
  env3.win.navigator.userActivation.hasBeenActive = true;
  env3.win.dispatchEvent({ type: 'keydown', keyCode: 38, target: env3.doc.body });
  assert.equal(s3.boostedLevel, 1.6);
  s3.destroy();

  // Graph already owned by page fails cleanly with reason 'graph'
  const env4 = createEnv({ href: 'https://example.com/watch', audioOpts: { throwOnSource: true } });
  env4.gm.setValue('volumeLimit', 200);
  const ctx4 = new RuntimeContext({ win: env4.win, doc: env4.doc, loc: env4.loc, GM: env4.gm });
  const v4 = env4.doc.createElement('video');
  env4.doc.body.appendChild(v4);
  const s4 = new PlayerSession(ctx4, v4, null);
  s4.setVolume(1.5, { showTip: true });
  assert.equal(s4.volumeBoost.reason, 'graph');
  s4.destroy();
});

test('player: rotation auto-fits 16:9 inside frame (0.5625), releases & restores overflow verbatim, blocks PiP', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const frame = env.doc.createElement('div');
  frame._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  frame._computed.overflowY = 'hidden';
  frame._computed.position = 'static';
  const video = env.doc.createElement('video');
  video._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  video.style.transform = 'scaleX(-1)';
  frame.appendChild(video);
  env.doc.body.appendChild(frame);
  const session = new PlayerSession(ctx, video, null);

  assert.equal(session.rotateVideo(90), 90);
  assert.equal(video.style.transform, 'scaleX(-1) scale(0.5625) rotate(90deg)');
  assert.equal(frame.style.overflow, 'visible');
  assert.equal(frame.style.position, 'relative');

  assert.equal(session.rotateVideo(90), 180);
  assert.equal(video.style.transform, 'scaleX(-1) rotate(180deg)');

  assert.equal(session.rotateVideo(0, { reset: true }), 0);
  assert.equal(video.style.transform, 'scaleX(-1)');
  assert.equal(frame.style.overflow, '');
  assert.equal(frame.style.position, '');

  // Picture-in-picture refuses rotation
  env.doc.pictureInPictureElement = video;
  assert.equal(session.rotateVideo(90), false);
  env.doc.pictureInPictureElement = null;
  session.destroy();
});

test('player: seekToPercent, pending-seek auto-resume, tips preserveTipHostPosition, and init rollback', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const wrap = env.doc.createElement('div');
  const video = env.doc.createElement('video');
  video.paused = false;
  video.duration = 200;
  wrap.appendChild(video);
  env.doc.body.appendChild(wrap);

  // preserveTipHostPosition leaves static host untouched
  ctx.config.flags.preserveTipHostPosition = true;
  const session = new PlayerSession(ctx, video, null);
  assert.equal(session.seekToPercent(25), true);
  assert.equal(video.currentTime, 50);
  assert.equal(wrap.style.position, '');

  // Simulate site pausing video during seek -> pending-seek resumes on seeked
  video.seeking = true;
  session.seek(10);
  assert.equal(session.hasPendingSeek(), true);
  video.paused = true;
  video.seeking = false;
  video.dispatchEvent({ type: 'seeked' });
  await new Promise(r => setTimeout(r, 15));
  assert.equal(video.paused, false);
  session.destroy();

  // Rollback on bind() failure cleans up listeners and resets ctx.currentSession
  const failingAdapter = { onVideoChange() { throw new Error('boom'); } };
  assert.throws(() => new PlayerSession(ctx, video, failingAdapter), /boom/);
  assert.equal(ctx.currentSession, null);
});

test('player: external pause cancels pending seek resume, AbortError on play never re-clicks trigger, playPause exits cache', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const shell = env.doc.createElement('div');
  shell.className = 'video-js';
  const video = env.doc.createElement('video');
  video.paused = false;
  video.duration = 200;
  const bigPlay = env.doc.createElement('div');
  bigPlay.className = 'vjs-big-play-button';
  shell.appendChild(video);
  shell.appendChild(bigPlay);
  env.doc.body.appendChild(shell);

  const session = new PlayerSession(ctx, video, null);

  // 1. External non-seeking pause cancels pending seek resume so late seeked never resurrects playback
  video.seeking = true;
  session.seek(10);
  assert.equal(session.hasPendingSeek(), true);
  video.seeking = false;
  video.paused = true;
  video.dispatchEvent({ type: 'pause' });
  assert.equal(session.hasPendingSeek(), false);
  video.dispatchEvent({ type: 'seeked' });
  await new Promise(r => setTimeout(r, 15));
  assert.equal(video.paused, true);

  // 2. AbortError from rapid pause/extension interrupting video.play() MUST NOT click big play button
  video.paused = true;
  video.play = () => Promise.reject(Object.assign(new Error('interrupted by pause'), { name: 'AbortError' }));
  session.playPause({ silent: true });
  await new Promise(r => setTimeout(r, 15));
  assert.equal(bigPlay.clicked || 0, 0);

  // 3. playPause exits active cache mode instead of staying stuck paused
  video.play = function () { this.paused = false; return Promise.resolve(); };
  session.cache.cached = true;
  video.paused = true;
  session.playPause({ silent: true });
  assert.equal(session.cache.cached, false);
  assert.equal(video.paused, false);

  session.destroy();
});

const tipBottom = stack => stack?.dataset?.h5TipBottom || stack?.getAttribute?.('data-h5-tip-bottom') || stack?.style?.bottom;

test('tip: stacked bottom-left toast lifts above progress bar and caps at 3 active operations', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const shell = env.doc.createElement('div');
  shell.className = 'video-js';
  shell._rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  const video = env.doc.createElement('video');
  video._rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  shell.appendChild(video);
  env.doc.body.appendChild(shell);

  const session = new PlayerSession(ctx, video, null);

  // Without progress bar: stays near bottom-left (16px) using GPU translate3d
  session.showTip('Op 1');
  const stack = shell.querySelector('.h5-video-tip-stack');
  assert.ok(stack);
  assert.equal(tipBottom(stack), '16px');
  assert.equal(stack.style.transform, 'translate3d(0, 0px, 0)');

  // With visible custom progress bar at bottom 48px: lifts above it (48 + 10 = 58px -> -42px translate3d)
  const bar = env.doc.createElement('div');
  bar.className = 'vjs-control-bar';
  bar._rect = { left: 0, top: 312, right: 640, bottom: 360, width: 640, height: 48 };
  shell.appendChild(bar);
  for (let i = 2; i <= 7; i++) session.showTip(`Op ${i}`);

  assert.equal(tipBottom(stack), '58px');
  assert.equal(stack.style.transform, 'translate3d(0, -42px, 0)');
  const active = session.tip.entries.filter(e => !e.leaving);
  assert.equal(active.length, 3);
  assert.deepEqual(active.map(e => e.el.textContent), ['Op 5', 'Op 6', 'Op 7']);

  // Native <video controls> lifts to at least 64px while paused, drops to 16px when playing & idle
  bar.remove();
  video.controls = true;
  session.showTip('Native');
  assert.equal(tipBottom(stack), '64px');

  video.paused = false;
  video.dispatchEvent({ type: 'play' });
  assert.equal(tipBottom(stack), '16px');

  video.dispatchEvent({ type: 'pointermove' });
  assert.equal(tipBottom(stack), '64px');

  video.dispatchEvent({ type: 'pointerleave' });
  assert.equal(tipBottom(stack), '16px');

  session.tip.clear();
  session.destroy();
});

test('tip: drops to bottom-left when ancestor hides bar, transparent wrapper has no visible controls, overflow clips it, or bar hides dynamically', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const shell = env.doc.createElement('div');
  shell.id = 'movie_player';
  shell.className = 'html5-video-player';
  shell._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  const video = env.doc.createElement('video');
  video._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  video.paused = false;
  shell.appendChild(video);

  // 1. YouTube-style: parent .ytp-chrome-bottom fades to opacity 0 while nested .ytp-progress-bar-container keeps opacity 1
  const chromeBottom = env.doc.createElement('div');
  chromeBottom.className = 'ytp-chrome-bottom';
  chromeBottom._rect = { left: 12, top: 398, right: 788, bottom: 450, width: 776, height: 52 };
  chromeBottom._computed.backgroundColor = 'rgba(0, 0, 0, 0)';
  const progressWrap = env.doc.createElement('div');
  progressWrap.className = 'ytp-progress-bar-container';
  progressWrap.setAttribute('role', 'slider');
  progressWrap._rect = { left: 12, top: 398, right: 788, bottom: 406, width: 776, height: 8 };
  progressWrap._computed.backgroundColor = 'rgb(255, 0, 0)';
  chromeBottom.appendChild(progressWrap);
  shell.appendChild(chromeBottom);
  env.doc.body.appendChild(shell);

  const session = new PlayerSession(ctx, video, null);
  session.showTip('Visible YT bar');
  const stack = shell.querySelector('.h5-video-tip-stack');
  assert.equal(tipBottom(stack), '62px'); // 52 + 10

  // Hide parent via opacity 0 -> nested slider stays opacity 1 but tip must drop to 16px dynamically
  chromeBottom._computed.opacity = '0';
  const tipObserver = env.observers[env.observers.length - 1];
  tipObserver.trigger([{ target: chromeBottom }]);
  assert.equal(tipBottom(stack), '16px');

  // Re-show bar -> tip smoothly lifts back up dynamically without needing a new showTip call
  chromeBottom._computed.opacity = '1';
  tipObserver.trigger([{ target: chromeBottom }]);
  assert.equal(tipBottom(stack), '62px');

  // 2. Bilibili-style transparent outer wrapper stays opacity 1 while inner controls hide
  chromeBottom.remove();
  const bpxWrap = env.doc.createElement('div');
  bpxWrap.className = 'bpx-player-control-wrap';
  bpxWrap._rect = { left: 0, top: 380, right: 800, bottom: 450, width: 800, height: 70 };
  bpxWrap._computed.backgroundColor = 'rgba(0, 0, 0, 0)';
  const bpxEntity = env.doc.createElement('div');
  bpxEntity.className = 'bpx-player-control-entity';
  bpxEntity._rect = { left: 0, top: 390, right: 800, bottom: 450, width: 800, height: 60 };
  bpxEntity._computed.backgroundColor = 'rgba(0, 0, 0, 0)';
  const bpxBottom = env.doc.createElement('div');
  bpxBottom.className = 'bpx-player-control-bottom';
  bpxBottom._rect = { left: 0, top: 400, right: 800, bottom: 450, width: 800, height: 50 };
  bpxBottom._computed.backgroundColor = 'rgba(0, 0, 0, 0.5)';
  bpxEntity.appendChild(bpxBottom);
  bpxWrap.appendChild(bpxEntity);
  shell.appendChild(bpxWrap);

  session.showTip('Visible Bpx');
  assert.equal(tipBottom(stack), '60px'); // 50 + 10 (ignores transparent 20px overhead above visible bottom bar)

  // Entity fades out while outer .bpx-player-control-wrap remains opacity 1 -> drops to 16px
  bpxEntity._computed.opacity = '0';
  await new Promise(r => setTimeout(r, 150)); // also verifies timer-based CSS transition sync
  assert.equal(tipBottom(stack), '16px');

  // 3. Ancestor overflow:hidden collapsing height to 0 clips inner bar -> stays at 16px
  bpxWrap.remove();
  const clipParent = env.doc.createElement('div');
  clipParent._rect = { left: 0, top: 450, right: 800, bottom: 450, width: 800, height: 0 };
  clipParent._computed.overflow = 'hidden';
  const clippedBar = env.doc.createElement('div');
  clippedBar.className = 'vjs-control-bar';
  clippedBar._rect = { left: 0, top: 402, right: 800, bottom: 450, width: 800, height: 48 };
  clippedBar._computed.backgroundColor = 'rgba(0, 0, 0, 0.7)';
  clipParent.appendChild(clippedBar);
  shell.appendChild(clipParent);

  session.showTip('Clipped bar');
  assert.equal(tipBottom(stack), '16px');

  session.tip.clear();
  assert.equal(tipObserver.disconnected, true);
  session.destroy();
});

test('tip: skips zero-height YouTube .html5-video-container and drops when scope has autohide class', () => {
  const env = createEnv({ href: 'https://www.youtube.com/watch?v=test123' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });

  const moviePlayer = env.doc.createElement('div');
  moviePlayer.id = 'movie_player';
  moviePlayer.className = 'html5-video-player playing-mode';
  moviePlayer._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };

  // YouTube's .html5-video-container often has height: 0
  const videoContainer = env.doc.createElement('div');
  videoContainer.className = 'html5-video-container';
  videoContainer._rect = { left: 0, top: 0, right: 800, bottom: 0, width: 800, height: 0 };

  const video = env.doc.createElement('video');
  video.className = 'video-stream html5-main-video';
  video._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  video.paused = false;
  videoContainer.appendChild(video);
  moviePlayer.appendChild(videoContainer);

  const chromeBottom = env.doc.createElement('div');
  chromeBottom.className = 'ytp-chrome-bottom';
  chromeBottom._rect = { left: 12, top: 398, right: 788, bottom: 450, width: 776, height: 52 };
  chromeBottom._computed.backgroundColor = 'rgba(0, 0, 0, 0.5)';
  moviePlayer.appendChild(chromeBottom);
  env.doc.body.appendChild(moviePlayer);

  const session = new PlayerSession(ctx, video, null);
  session.showTip('YT Visible');

  // Must mount on #movie_player, NOT on zero-height .html5-video-container
  assert.equal(videoContainer.querySelector('.h5-video-tip-stack'), null);
  const stack = moviePlayer.querySelector('.h5-video-tip-stack');
  assert.ok(stack);
  assert.equal(stack.parentNode, moviePlayer);
  assert.equal(tipBottom(stack), '62px');

  // When YouTube adds ytp-autohide on #movie_player, tip drops immediately even before CSS opacity finishes
  moviePlayer.className = 'html5-video-player playing-mode ytp-autohide';
  const tipObserver = env.observers[env.observers.length - 1];
  tipObserver.trigger([{ target: moviePlayer }]);
  assert.equal(tipBottom(stack), '16px');

  // When ytp-autohide is removed, tip lifts back above chrome-bottom
  moviePlayer.className = 'html5-video-player playing-mode';
  tipObserver.trigger([{ target: moviePlayer }]);
  assert.equal(tipBottom(stack), '62px');

  session.tip.clear();
  session.destroy();
});

test('tip: handles sibling control bars, translateY slide-out, obfuscated bars, and fullscreen/overlay fallback', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });

  // 1. Sibling controls outside video wrapper + hashed/obfuscated class name
  const outerPlayer = env.doc.createElement('div');
  outerPlayer.className = 'x9f619';
  outerPlayer._rect = { left: 100, top: 50, right: 900, bottom: 500, width: 800, height: 450 };

  const videoWrap = env.doc.createElement('div');
  videoWrap.className = 'x1ey2m1c';
  videoWrap._rect = { left: 100, top: 50, right: 900, bottom: 500, width: 800, height: 450 };
  const video = env.doc.createElement('video');
  video._rect = { left: 100, top: 50, right: 900, bottom: 500, width: 800, height: 450 };
  video.paused = false;
  videoWrap.appendChild(video);

  const hashedBar = env.doc.createElement('div');
  hashedBar.className = 'x_a1b2c3';
  hashedBar._rect = { left: 100, top: 452, right: 900, bottom: 500, width: 800, height: 48 };
  hashedBar._computed.backgroundColor = 'rgba(0, 0, 0, 0.6)';
  const playBtn = env.doc.createElement('button');
  playBtn._rect = { left: 112, top: 460, right: 144, bottom: 492, width: 32, height: 32 };
  hashedBar.appendChild(playBtn);

  outerPlayer.appendChild(videoWrap);
  outerPlayer.appendChild(hashedBar);
  env.doc.body.appendChild(outerPlayer);

  const session = new PlayerSession(ctx, video, null);
  session.showTip('Sibling hashed bar');
  const stack = outerPlayer.querySelector('.h5-video-tip-stack');
  assert.ok(stack);
  assert.equal(stack.parentNode, outerPlayer);
  assert.equal(tipBottom(stack), '58px'); // 48 + 10

  // Bar slides down out of bottom edge (translateY(100%)) -> drops to 16px
  hashedBar._rect = { left: 100, top: 502, right: 900, bottom: 550, width: 800, height: 48 };
  session.tip.syncPosition();
  assert.equal(tipBottom(stack), '16px');

  // Bar slides back up -> lifts back to 58px
  hashedBar._rect = { left: 100, top: 452, right: 900, bottom: 500, width: 800, height: 48 };
  session.tip.syncPosition();
  assert.equal(tipBottom(stack), '58px');

  // 2. Detached stack (e.g. framework re-render) auto-remounts cleanly
  stack.remove();
  assert.equal(stack.isConnected, false);
  session.tip.syncPosition();
  assert.equal(stack.isConnected, true);

  // 3. Fullscreen element is an outer wrapper -> tip stays visible inside fullscreen element
  const fsBox = env.doc.createElement('div');
  fsBox._rect = { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
  env.doc.body.appendChild(fsBox);
  env.doc.fullscreenElement = fsBox;
  session.tip.syncPosition();
  assert.equal(stack.parentNode, fsBox);
  env.doc.fullscreenElement = null;

  // 4. Unusable host (zero-height wrapper without player layer) falls back to fixed body overlay
  session.tip.clear();
  const collapsed = env.doc.createElement('div');
  collapsed._rect = { left: 100, top: 50, right: 900, bottom: 50, width: 800, height: 0 };
  const v2 = env.doc.createElement('video');
  v2._rect = { left: 100, top: 50, right: 900, bottom: 500, width: 800, height: 450 };
  v2.paused = false;
  collapsed.appendChild(v2);
  env.doc.body.appendChild(collapsed);

  session.tip.show(v2, collapsed, 'Overlay fallback');
  const overlayStack = env.doc.body.querySelector('.h5-video-tip-stack.h5-tip-overlay');
  assert.ok(overlayStack);
  assert.equal(overlayStack.parentNode, env.doc.body);
  // vh=720, v2.bottom=500 -> vh - 500 + 16 = 236px; left = 100 + 16 = 116px
  assert.equal(tipBottom(overlayStack), '236px');
  assert.equal(overlayStack.style.left, '116px');

  session.tip.clear();
  session.destroy();
});

test('tip: aria-hidden on visible bar does not suppress detection, while opacity 0 still drops it', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });

  const shell = env.doc.createElement('div');
  shell.className = 'video-js';
  shell._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  const video = env.doc.createElement('video');
  video._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  video.paused = false;
  shell.appendChild(video);

  // Visible bar with aria-hidden="true" must still lift tip
  const bar = env.doc.createElement('div');
  bar.className = 'vjs-control-bar';
  bar.setAttribute('aria-hidden', 'true');
  bar._rect = { left: 0, top: 402, right: 800, bottom: 450, width: 800, height: 48 };
  bar._computed.backgroundColor = 'rgba(0, 0, 0, 0.7)';
  shell.appendChild(bar);
  env.doc.body.appendChild(shell);

  const session = new PlayerSession(ctx, video, null);
  session.showTip('Aria hidden bar');
  const stack = shell.querySelector('.h5-video-tip-stack');
  assert.equal(tipBottom(stack), '58px');

  bar._computed.opacity = '0';
  session.tip.syncPosition();
  assert.equal(tipBottom(stack), '16px');

  session.tip.clear();
  session.destroy();
});

test('tip: YouTube Shorts vertical player floats above sibling overlay & clears bottom metadata/scrubber', () => {
  const env = createEnv({ href: 'https://www.youtube.com/shorts/xyz987' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  ctx.mergeConfig({
    selectors: {
      shell: '#shorts-player, #player',
      tipHost: '#shorts-player, #movie_player, .html5-video-player, ytd-reel-video-renderer[is-active] #player-container, ytd-reel-video-renderer[is-active]'
    }
  });

  // Desktop YouTube Shorts layout: wide reel card with vertical #shorts-player + sibling overlay
  const reel = env.doc.createElement('ytd-reel-video-renderer');
  reel.setAttribute('is-active', '');
  reel._rect = { left: 320, top: 40, right: 920, bottom: 680, width: 600, height: 640 };

  const playerContainer = env.doc.createElement('div');
  playerContainer.id = 'player-container';
  playerContainer._rect = { left: 420, top: 40, right: 780, bottom: 680, width: 360, height: 640 };

  const shortsPlayer = env.doc.createElement('div');
  shortsPlayer.id = 'shorts-player';
  shortsPlayer.className = 'html5-video-player playing-mode';
  shortsPlayer._rect = { left: 420, top: 40, right: 780, bottom: 680, width: 360, height: 640 };

  const vc = env.doc.createElement('div');
  vc.className = 'html5-video-container';
  vc._rect = { left: 420, top: 40, right: 780, bottom: 40, width: 360, height: 0 };

  const video = env.doc.createElement('video');
  video._rect = { left: 420, top: 40, right: 780, bottom: 680, width: 360, height: 640 };
  video.paused = false;
  vc.appendChild(video);
  shortsPlayer.appendChild(vc);
  playerContainer.appendChild(shortsPlayer);

  // Sibling Shorts overlay with metapanel & scrubber at bottom of vertical player
  const overlay = env.doc.createElement('div');
  overlay.className = 'overlay';
  overlay._rect = { left: 420, top: 40, right: 780, bottom: 680, width: 360, height: 640 };
  const metapanel = env.doc.createElement('div');
  metapanel.className = 'metapanel-container';
  metapanel._rect = { left: 432, top: 580, right: 760, bottom: 670, width: 328, height: 90 };
  metapanel._computed.backgroundColor = 'rgba(0, 0, 0, 0.35)';
  overlay.appendChild(metapanel);

  reel.appendChild(playerContainer);
  reel.appendChild(overlay);
  env.doc.body.appendChild(reel);

  const session = new PlayerSession(ctx, video, null);
  session.showTip('Shorts 1.5x');

  // Must render as fixed overlay on body anchored to vertical #shorts-player (left=420+16=436px),
  // painting above sibling `.overlay`, and lifted above metapanel (680-580+10 = 110px above player bottom -> 40+110=150px from viewport bottom)
  const stack = env.doc.body.querySelector('.h5-video-tip-stack.h5-tip-overlay');
  assert.ok(stack);
  assert.equal(stack.parentNode, env.doc.body);
  assert.equal(stack.style.left, '436px');
  assert.equal(stack.style.bottom, '56px'); // base anchor: vh(720) - box.bottom(680) + 16 = 56px
  assert.equal(stack.style.transform, 'translate3d(0, -94px, 0)'); // lift = 110 - 16 = 94px
  assert.equal(tipBottom(stack), '150px');

  // When metapanel hides (e.g. clean view), drops smoothly via translate3d to 0px lift
  metapanel._computed.opacity = '0';
  session.tip.syncPosition();
  assert.equal(stack.style.transform, 'translate3d(0, 0px, 0)');
  assert.equal(tipBottom(stack), '56px');

  session.tip.clear();
  session.destroy();
});


test('player: rotation persists across YouTube-style mini-window style reset, reparenting, and same-URL session swap', () => {
  const env = createEnv({ href: 'https://www.youtube.com/watch?v=rot123' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const mainFrame = env.doc.createElement('div');
  mainFrame.id = 'movie_player';
  mainFrame._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  mainFrame._computed.overflowY = 'hidden';
  mainFrame._computed.position = 'static';
  const video = env.doc.createElement('video');
  video._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  mainFrame.appendChild(video);
  env.doc.body.appendChild(mainFrame);

  const session = new PlayerSession(ctx, video, null);
  assert.equal(session.rotateVideo(90), 90);
  assert.equal(video.style.transform, 'scale(0.5625) rotate(90deg)');
  assert.equal(mainFrame.style.overflow, 'visible');

  // 1. Site shrinks video into floating mini-window & wipes inline transform via cssText/transform=''
  const miniFrame = env.doc.createElement('div');
  miniFrame.id = 'miniplayer';
  miniFrame._rect = { left: 900, top: 500, right: 1220, bottom: 680, width: 320, height: 180 };
  miniFrame._computed.overflowY = 'hidden';
  miniFrame._computed.position = 'fixed';
  env.doc.body.appendChild(miniFrame);
  miniFrame.appendChild(video);
  video._rect = { left: 900, top: 500, right: 1220, bottom: 680, width: 320, height: 180 };
  video.style.transform = '';

  // Trigger MutationObserver watching video attributes
  const videoObs = env.observers.find(o => o.targets?.includes(video));
  assert.ok(videoObs, 'VideoRotator should observe rotated video');
  videoObs.trigger([{ type: 'attributes', target: video, attributeName: 'style' }]);

  assert.equal(session.getRotation(), 90);
  assert.equal(video.style.transform, 'scale(0.5625) rotate(90deg)');
  assert.equal(miniFrame.style.overflow, 'visible');
  assert.equal(mainFrame.style.overflow, ''); // Old frame cleanly restored

  // 2. Same-URL session swap (e.g. mini-window uses a second <video>) preserves rotation automatically
  session.destroy();
  const miniVideo = env.doc.createElement('video');
  miniVideo._rect = { left: 900, top: 500, right: 1220, bottom: 680, width: 320, height: 180 };
  miniFrame.appendChild(miniVideo);
  const session2 = new PlayerSession(ctx, miniVideo, null);
  assert.equal(session2.getRotation(), 90);
  assert.equal(miniVideo.style.transform, 'scale(0.5625) rotate(90deg)');

  // 3. Navigating to a new video URL clears page rotation memory
  env.loc.href = 'https://www.youtube.com/watch?v=next456';
  ctx.checkUrlChange();
  assert.equal(ctx._pageRotation, null);
  session2.destroy();
});

test('player: universal screenshot handles rotation, toDataURL fallback, CORS probe recovery, canvas renderer & clear error tips', async () => {
  const env = createEnv({ href: 'https://example.com/watch/shot' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const shell = env.doc.createElement('div');
  const video = env.doc.createElement('video');
  video.videoWidth = 1280;
  video.videoHeight = 720;
  video.currentTime = 75;
  shell.appendChild(video);
  env.doc.body.appendChild(shell);

  const downloads = [];
  const createdCanvases = [];
  const origCreate = env.doc.createElement.bind(env.doc);
  let canvasBehavior = 'normal';
  let probeShouldSucceed = true;

  env.doc.createElement = tag => {
    const el = origCreate(tag);
    if (tag === 'a') {
      const origClick = el.click.bind(el);
      el.click = () => { downloads.push({ href: el.href, download: el.download }); origClick(); };
    } else if (tag === 'canvas') {
      createdCanvases.push(el);
      if (canvasBehavior === 'nullBlob') {
        el.toBlob = cb => cb(null);
      } else if (canvasBehavior === 'taintedPrimary') {
        const idx = createdCanvases.length;
        el.toBlob = cb => {
          if (idx === 1) throw Object.assign(new Error('Tainted canvases may not be exported'), { name: 'SecurityError' });
          cb({ size: 20, type: 'image/png' });
        };
      } else if (canvasBehavior === 'taintedAlways') {
        el.toBlob = () => { throw Object.assign(new Error('Tainted canvases may not be exported'), { name: 'SecurityError' }); };
        el.toDataURL = () => { throw Object.assign(new Error('Tainted canvases may not be exported'), { name: 'SecurityError' }); };
      }
    } else if (tag === 'video') {
      el.load = () => {
        setTimeout(() => {
          if (!probeShouldSucceed) { el.onerror?.(new Error('CORS blocked')); return; }
          el.videoWidth = 1280;
          el.videoHeight = 720;
          el.readyState = 4;
          el.onloadedmetadata?.();
          el.onseeked?.();
        }, 5);
      };
    }
    return el;
  };

  const tips = [];
  const session = new PlayerSession(ctx, video, null);
  session.showTip = msg => tips.push(msg);

  // 1. Rotated 90° video swaps screenshot canvas dimensions (720x1280), marks data-h5-angle, and downloads PNG
  session.rotateVideo(90);
  assert.equal(video.getAttribute('data-h5-angle'), '90');
  assert.equal(await session.screenshot(), true);
  assert.equal(createdCanvases[0].width, 720);
  assert.equal(createdCanvases[0].height, 1280);
  assert.equal(downloads.length, 1);
  assert.match(downloads[0].download, /\.png$/);
  assert.equal(tips.at(-1), ctx.MSG.screenshot);
  session.rotateVideo(0, { reset: true });
  assert.equal(video.getAttribute('data-h5-angle'), null);
  assert.ok(env.gm.styles.some(s => s.includes('.gm-fp-absCover:not([data-h5-angle]) { transform: none !important; }')));

  // 2. toBlob returning null falls back cleanly to toDataURL
  canvasBehavior = 'nullBlob';
  assert.equal(await session.screenshot(), true);
  assert.equal(downloads.length, 2);
  assert.ok(downloads[1].href.startsWith('data:image/png'));

  // 3. Tainted cross-origin canvas recovers via anonymous CORS probe <video>
  createdCanvases.length = 0;
  canvasBehavior = 'taintedPrimary';
  probeShouldSucceed = true;
  assert.equal(await session.screenshot(), true);
  assert.equal(downloads.length, 3);
  assert.equal(tips.at(-1), ctx.MSG.screenshot);

  // 4. Hard CORS failure & DRM show clear diagnostic tips instead of silent failure
  canvasBehavior = 'taintedAlways';
  probeShouldSucceed = false;
  assert.equal(await session.screenshot(), false);
  assert.equal(tips.at(-1), ctx.MSG.screenshotCors);

  video.mediaKeys = {};
  assert.equal(await session.screenshot(), false);
  assert.equal(tips.at(-1), ctx.MSG.screenshotDrm);
  video.mediaKeys = null;

  // 5. Fallback visible <canvas> inside shell when <video> has 0x0 frame, and not-ready tip when none exists
  canvasBehavior = 'normal';
  video.videoWidth = 0;
  video.videoHeight = 0;
  video.readyState = 0;
  assert.equal(await session.screenshot(), false);
  assert.equal(tips.at(-1), ctx.MSG.screenshotNotReady);

  const rendererCanvas = origCreate('canvas');
  rendererCanvas.width = 640;
  rendererCanvas.height = 360;
  rendererCanvas._rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  shell.appendChild(rendererCanvas);
  assert.equal(await session.screenshot(), true);
  assert.equal(downloads.length, 4);

  session.destroy();
});

test('player: tap speed presets toggle previous rate and stay fully synced with Z/X/C and multiple hold speeds', () => {
  const env = createEnv({ href: 'https://video.example.com/speed' });
  env.gm.setValue('defaultRate', 1);
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const video = env.doc.createElement('video');
  env.doc.body.appendChild(video);
  const session = new PlayerSession(ctx, video, null);

  // 1. Tap preset 2x -> 2x, tap 2x again -> restores 1x
  session.togglePresetRate(2);
  assert.equal(video.playbackRate, 2);
  session.togglePresetRate(2);
  assert.equal(video.playbackRate, 1);

  // 2. Tap 2x -> tap 3x -> tap 3x again restores 2x
  session.togglePresetRate(2);
  assert.equal(video.playbackRate, 2);
  session.togglePresetRate(3);
  assert.equal(video.playbackRate, 3);
  session.togglePresetRate(3);
  assert.equal(video.playbackRate, 2);

  // 3. Linkage with Z: at 2x, press Z -> 1x, press Z again -> 2x
  session.resetOrRestoreRate();
  assert.equal(video.playbackRate, 1);
  session.resetOrRestoreRate();
  assert.equal(video.playbackRate, 2);

  // 4. Linkage with C/X: adjust to 1.5x -> tap 3x -> tap 3x restores 1.5x
  session.resetOrRestoreRate(); // back to 1.0
  session.adjustRate(0.5);      // 1.5
  assert.equal(video.playbackRate, 1.5);
  session.togglePresetRate(3);  // 3.0 (saves lastRate=1.5)
  assert.equal(video.playbackRate, 3);
  session.togglePresetRate(3);  // restores 1.5
  assert.equal(video.playbackRate, 1.5);

  // 5. Tap preset 1x while at 1.5x -> 1x; BOTH Z and tapping 1x again restore 1.5x
  session.togglePresetRate(1);
  assert.equal(video.playbackRate, 1);
  session.resetOrRestoreRate();
  assert.equal(video.playbackRate, 1.5);
  session.togglePresetRate(1);
  assert.equal(video.playbackRate, 1);
  session.togglePresetRate(1);
  assert.equal(video.playbackRate, 1.5);

  // 6. Per-rule hold speeds apply custom target rate and restore active rate on release
  session.beginHoldSpeed();
  session.armHoldSpeed(4);
  assert.equal(video.playbackRate, 4);
  session.endHoldSpeed();
  assert.equal(video.playbackRate, 1.5);

  session.destroy();
});


test('player: visually obvious actions stay silent while rate/volume/seek/error tips remain active', async () => {
  const env = createEnv({ href: 'https://video.example.com/quiet-tips' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const video = env.doc.createElement('video');
  video.duration = 120;
  env.doc.body.appendChild(video);
  const session = new PlayerSession(ctx, video, null);
  const tips = [];
  session.showTip = msg => tips.push(msg);

  // Visually obvious actions: play/pause, fullscreen, web fullscreen, PiP, rotate, next -> NO toast
  session.playPause();
  session.toggleFullscreen();
  session.exitFullscreenOrWebFullscreen();
  session.toggleWebFullscreen();
  session.exitFullscreenOrWebFullscreen();
  session.togglePip();
  session.togglePip(); // exit PiP so subsequent rotateVideo succeeds
  session.rotateVideo(90);
  session.rotateVideo(0, { reset: true });
  session.playNext();
  await new Promise(r => setTimeout(r, 170));
  assert.deepEqual(tips, []);

  // Non-obvious / numeric / error actions -> DO show tips
  session.adjustRate(0.5);
  session.adjustVolume(-0.1);
  session.toggleMute();
  session.seek(5);
  session.seekToPercent(50);
  env.doc.pictureInPictureElement = video;
  session.rotateVideo(90); // Blocked by PiP -> error tip
  env.doc.pictureInPictureElement = null;
  assert.equal(tips.length, 6);

  session.destroy();
});


test('tip: scales cleanly across mini-window, 2K watch/fullscreen, and 4K viewports', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const shell = env.doc.createElement('div');
  shell.className = 'video-js';
  const video = env.doc.createElement('video');
  shell.appendChild(video);
  env.doc.body.appendChild(shell);
  const session = new PlayerSession(ctx, video, null);

  // Mini-window (320x180 on 1280px viewport) -> compact scale < 1
  env.win.innerWidth = 1280;
  shell._rect = video._rect = { left: 0, top: 0, right: 320, bottom: 180, width: 320, height: 180 };
  session.showTip('Mini');
  const stack = shell.querySelector('.h5-video-tip-stack');
  const miniScale = Number(stack.style.getPropertyValue('--h5-tip-scale'));
  assert.ok(miniScale >= 0.88 && miniScale <= 1);

  // 2K fullscreen (2560x1440) -> noticeably larger scale (~1.67)
  env.win.innerWidth = 2560;
  env.win.innerHeight = 1440;
  shell._rect = video._rect = { left: 0, top: 0, right: 2560, bottom: 1440, width: 2560, height: 1440 };
  session.tip.syncPosition();
  const qhdScale = Number(stack.style.getPropertyValue('--h5-tip-scale'));
  assert.ok(qhdScale >= 1.55 && qhdScale <= 1.75);

  // 4K fullscreen (3840x2160) -> capped at 1.85
  env.win.innerWidth = 3840;
  env.win.innerHeight = 2160;
  shell._rect = video._rect = { left: 0, top: 0, right: 3840, bottom: 2160, width: 3840, height: 2160 };
  session.tip.syncPosition();
  const uhdScale = Number(stack.style.getPropertyValue('--h5-tip-scale'));
  assert.ok(uhdScale > qhdScale && uhdScale <= 1.85);

  session.destroy();
});

test('tip: stacked toasts apply vertical FLIP offset and release together on double-rAF without stalling', () => {
  const env = createEnv();
  const rafQueue = [];
  env.win.requestAnimationFrame = fn => {
    rafQueue.push(fn);
    return rafQueue.length;
  };
  const flushRaf = () => {
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const fn of batch) fn(16);
  };

  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const shell = env.doc.createElement('div');
  shell.className = 'video-js';
  shell._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  const video = env.doc.createElement('video');
  video._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
  shell.appendChild(video);
  env.doc.body.appendChild(shell);

  const session = new PlayerSession(ctx, video, null);
  session.showTip('Tip 1');
  const stack = shell.querySelector('.h5-video-tip-stack');
  const item1 = session.tip.entries[0].el;
  item1.getBoundingClientRect = () => {
    const idx = stack.childNodes.indexOf(item1);
    const itemsBelow = stack.childNodes.length - 1 - idx;
    const flipY = parseFloat(item1.style.getPropertyValue('--h5-tip-flip-y')) || 0;
    const top = 400 - itemsBelow * 40 + flipY;
    return { left: 16, top, right: 120, bottom: top + 33, width: 104, height: 33 };
  };
  flushRaf();
  flushRaf();
  assert.equal(item1.classList.contains('show'), true);

  session.showTip('Tip 2');
  const item2 = session.tip.entries[1].el;
  item2.getBoundingClientRect = () => {
    const idx = stack.childNodes.indexOf(item2);
    const itemsBelow = stack.childNodes.length - 1 - idx;
    const flipY = parseFloat(item2.style.getPropertyValue('--h5-tip-flip-y')) || 0;
    const top = 400 - itemsBelow * 40 + flipY;
    return { left: 16, top, right: 120, bottom: top + 33, width: 104, height: 33 };
  };
  assert.equal(item1.classList.contains('h5-tip-flip-prep'), true);
  assert.equal(item1.style.getPropertyValue('--h5-tip-flip-y'), '40.0px');
  assert.equal(item2.classList.contains('show'), false);

  session.showTip('Tip 3');
  assert.equal(item1.classList.contains('h5-tip-flip-prep'), true);
  assert.equal(item1.style.getPropertyValue('--h5-tip-flip-y'), '80.0px');
  assert.equal(item2.classList.contains('h5-tip-flip-prep'), true);
  assert.equal(item2.style.getPropertyValue('--h5-tip-flip-y'), '40.0px');

  flushRaf();
  flushRaf();
  assert.equal(item1.classList.contains('h5-tip-flip-prep'), false);
  assert.equal(item1.style.getPropertyValue('--h5-tip-flip-y'), '');
  assert.equal(item2.classList.contains('h5-tip-flip-prep'), false);
  assert.equal(item2.classList.contains('show'), true);
  assert.equal(session.tip.entries[2].el.classList.contains('show'), true);

  const tipCss = env.gm.styles.find(s => s.includes('.h5-video-tip-item'));
  assert.ok(tipCss.includes('translate 0.32s'));
  assert.ok(tipCss.includes('transform 0.34s'));
  assert.ok(tipCss.includes('transition: transform 0.30s'));

  session.tip.clear();
  session.destroy();
});


const mp4Box = (type, ...parts) => {
  const bodyLen = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(8 + bodyLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, 8 + bodyLen);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  let off = 8;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
};

const mp4FullBox = (type, ver, flags, ...parts) => {
  const hdr = new Uint8Array(4);
  hdr[0] = ver;
  hdr[1] = (flags >> 16) & 0xff;
  hdr[2] = (flags >> 8) & 0xff;
  hdr[3] = flags & 0xff;
  return mp4Box(type, hdr, ...parts);
};

const u32 = (...nums) => {
  const b = new Uint8Array(nums.length * 4);
  const v = new DataView(b.buffer);
  nums.forEach((n, i) => v.setUint32(i * 4, n));
  return b;
};

test('player: cross-origin MP4 without CORS recovers via GM_xmlhttpRequest Range + WebCodecs VideoDecoder', async () => {
  // Build a real ISO BMFF MP4 with avc1/avcC, stts, ctts, stss, stsc, stsz, co64 (64-bit offsets), and trailing moov
  const sample0 = new Uint8Array([0, 0, 0, 2, 0x65, 0x88]); // Keyframe 1
  const sample1 = new Uint8Array([0, 0, 0, 2, 0x41, 0x9a]); // Delta
  const sample2 = new Uint8Array([0, 0, 0, 2, 0x65, 0x99]); // Keyframe 2
  const sample3 = new Uint8Array([0, 0, 0, 2, 0x41, 0xaa]); // Delta
  const ftyp = mp4Box('ftyp', new TextEncoder().encode('isom\x00\x00\x02\x00isommp41'));
  const mdatPayload = new Uint8Array([...sample0, ...sample1, ...sample2, ...sample3]);
  const mdat = mp4Box('mdat', mdatPayload);
  const mdatDataStart = ftyp.length + 8;

  const avcC = mp4Box('avcC', new Uint8Array([1, 0x4d, 0x40, 0x28, 0xff, 0xe1, 0, 0, 0]));
  const avc1Body = new Uint8Array(78);
  const avc1View = new DataView(avc1Body.buffer);
  avc1View.setUint16(24, 1920);
  avc1View.setUint16(26, 1080);
  const avc1 = mp4Box('avc1', avc1Body, avcC);
  const stsd = mp4FullBox('stsd', 0, 0, u32(1), avc1);
  const stts = mp4FullBox('stts', 0, 0, u32(4, 1000)); // 4 samples @ 1000 ticks (timescale=1000 -> 1s each)
  const ctts = mp4FullBox('ctts', 0, 0, u32(4, 0));
  const stss = mp4FullBox('stss', 0, 0, u32(2, 1, 3)); // keyframes at sample 1 and sample 3 (1-based)
  const stsc = mp4FullBox('stsc', 0, 0, u32(1, 1, 2, 1)); // chunk 1 has 2 samples, chunk 2 has 2 samples
  const stsz = mp4FullBox('stsz', 0, 0, u32(0, 4, 6, 6, 6, 6));
  const co64Buf = new Uint8Array(20);
  const co64View = new DataView(co64Buf.buffer);
  co64View.setUint32(0, 2);
  co64View.setUint32(8, mdatDataStart);
  co64View.setUint32(16, mdatDataStart + 12);
  const co64 = mp4FullBox('co64', 0, 0, co64Buf);

  const stbl = mp4Box('stbl', stsd, stts, ctts, stss, stsc, stsz, co64);
  const minf = mp4Box('minf', stbl);
  const mdhd = mp4FullBox('mdhd', 0, 0, u32(0, 0, 1000, 4000, 0));
  const hdlr = mp4FullBox('hdlr', 0, 0, u32(0), new TextEncoder().encode('vide'), new Uint8Array(12));
  const mdia = mp4Box('mdia', mdhd, hdlr, minf);
  const tkhd = mp4FullBox('tkhd', 0, 3, new Uint8Array(80));
  const mvhd = mp4FullBox('mvhd', 0, 0, u32(0, 0, 1000, 4000));
  const trak = mp4Box('trak', tkhd, mdia);
  const moov = mp4Box('moov', mvhd, trak);

  const mp4File = new Uint8Array(ftyp.length + mdat.length + moov.length);
  mp4File.set(ftyp, 0);
  mp4File.set(mdat, ftyp.length);
  mp4File.set(moov, ftyp.length + mdat.length);

  const env = createEnv({ href: 'https://list.example.test/watch' });
  const rangeRequests = [];
  env.gm.xhr = details => {
    const m = String(details.headers?.Range || '').match(/bytes=(\d+)-(\d+)/);
    const start = m ? Number(m[1]) : 0;
    const end = m ? Math.min(mp4File.length - 1, Number(m[2])) : mp4File.length - 1;
    rangeRequests.push([start, end]);
    const slice = mp4File.slice(start, end + 1);
    details.onload({
      status: 206,
      response: slice.buffer,
      responseHeaders: `Content-Range: bytes ${start}-${end}/${mp4File.length}\r\n`
    });
  };

  const decodedChunks = [];
  let configuredCodec = null;
  env.win.EncodedVideoChunk = class FakeChunk {
    constructor(init) { Object.assign(this, init); }
  };
  env.win.VideoDecoder = class FakeDecoder {
    static async isConfigSupported(cfg) { return { supported: cfg.codec === 'avc1.4d4028' }; }
    constructor({ output }) { this.output = output; }
    configure(cfg) { configuredCodec = cfg.codec; }
    decode(chunk) {
      decodedChunks.push({ type: chunk.type, ts: chunk.timestamp, byte0: chunk.data[4] });
      this.output({ timestamp: chunk.timestamp, displayWidth: 1920, displayHeight: 1080, close() {} });
    }
    async flush() {}
    close() {}
  };

  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const video = env.doc.createElement('video');
  video.src = video.currentSrc = 'https://cdn.other.test/movie.mp4';
  video.videoWidth = 1920;
  video.videoHeight = 1080;
  video.currentTime = 3.1; // Targets sample 3 -> precedes to keyframe sample 2 (0-based)!
  env.doc.body.appendChild(video);

  const origCreate = env.doc.createElement.bind(env.doc);
  const downloads = [];
  let primaryTainted = true;
  env.doc.createElement = tag => {
    const el = origCreate(tag);
    if (tag === 'canvas') {
      el.toBlob = cb => {
        if (primaryTainted) {
          primaryTainted = false;
          throw Object.assign(new Error('Tainted canvases may not be exported'), { name: 'SecurityError' });
        }
        cb(new Blob(['png'], { type: 'image/png' }));
      };
    } else if (tag === 'a') {
      const origClick = el.click.bind(el);
      el.click = () => { downloads.push(el.download); origClick(); };
    } else if (tag === 'video') {
      el.load = () => setTimeout(() => el.onerror?.(new Error('CORS blocked')), 2);
    }
    return el;
  };

  const tips = [];
  const session = new PlayerSession(ctx, video, null);
  session.showTip = msg => tips.push(msg);

  // First screenshot locates trailing moov & decodes only keyframe 2 + delta 3
  assert.equal(await session.screenshot(), true);
  assert.equal(configuredCodec, 'avc1.4d4028');
  assert.deepEqual(decodedChunks.map(c => c.type), ['key', 'delta']);
  assert.equal(downloads.length, 1);
  assert.equal(tips.at(-1), ctx.MSG.screenshot);

  // Second screenshot on same src reuses cached MP4 index (only 1 Range request for GOP!)
  const reqsBefore = rangeRequests.length;
  primaryTainted = true;
  video.currentTime = 0.2;
  assert.equal(await session.screenshot(), true);
  assert.equal(rangeRequests.length - reqsBefore, 1);
  assert.equal(downloads.length, 2);

  session.destroy();
});
