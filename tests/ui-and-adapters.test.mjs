import assert from 'node:assert/strict';
import test from 'node:test';
import { AdapterRegistry } from '../src/adapters/index.js';
import { RuntimeContext } from '../src/core/context.js';
import { VideoRegistry } from '../src/core/video-registry.js';
import { SHIFT_MASK, mouseDblKeyId, mouseKeyId } from '../src/core/keys.js';
import { ActionRegistry } from '../src/input/actions.js';
import { HotkeyManager } from '../src/input/hotkeys.js';
import { MouseHotkeyManager } from '../src/input/mouse.js';
import { captureVideoScreenshot } from '../src/player/screenshot.js';
import { PlayerSession } from '../src/player/session.js';
import { SettingsPanel } from '../src/ui/settings-panel.js';
import { createEnv } from './helpers/fake-dom.mjs';

test('settings-panel: search, pagination, page size, shortcut append/cancel/mouse capture, blur & boost diagnostics', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const panel = new SettingsPanel(ctx, actions);
  panel.start();
  assert.equal(env.gm.menus.length, 1);

  // Open via menu command
  env.gm.menus[0].cb();
  assert.ok(panel.sidebar.classList.contains('active'));
  assert.equal(panel.boostDiagnostic.textContent, ctx.MSG.volumeBoostDiagNone);

  // Pagination bar (.h5-hk-nav) sits between search bar (.h5-toolbar) and table header (.h5-hk-head)
  const hotkeyCardBody = panel.hotkeyTableBody.parentNode;
  const kids = hotkeyCardBody.children || hotkeyCardBody.childNodes || [];
  const toolbarIdx = kids.findIndex(el => el.classList?.contains('h5-toolbar'));
  const navIdx = kids.findIndex(el => el.classList?.contains('h5-hk-nav'));
  const headIdx = kids.findIndex(el => el.classList?.contains('h5-hk-head'));
  assert.ok(toolbarIdx >= 0 && navIdx > toolbarIdx && headIdx > navIdx);

  // Page size & search
  assert.equal(panel.hotkeyPageSize, 10);
  assert.deepEqual(SettingsPanel.HOTKEY_PAGE_SIZES, [5, 10, 15, 20, 25, 30]);
  assert.deepEqual(panel.hotkeyPageSizeSelect.querySelectorAll('option').map(o => o.textContent), ['5', '10', '15', '20', '25', '30']);
  assert.equal(panel.setHotkeyPageSize(25), true);
  assert.equal(panel.setHotkeyPageSize(30), true);
  assert.equal(panel.setHotkeyPageSize(5), true);
  assert.equal(panel.getHotkeyPageEntries().length, 5);
  assert.equal(panel.setHotkeySearch('mute'), true);
  assert.equal(panel.getFilteredHotkeyEntries().length, 1);
  assert.equal(panel.setHotkeySearch('nonexistent_xyz'), true);
  assert.equal(panel.getFilteredHotkeyEntries().length, 0);
  panel.setHotkeySearch('');

  // Append capture + cancel restores previous list
  const recBtn = env.doc.createElement('button');
  const cancelBtn = env.doc.createElement('button');
  const addBtn = env.doc.createElement('button');
  panel.sidebar.appendChild(recBtn);
  panel.sidebar.appendChild(cancelBtn);
  panel.startCapture('pip', recBtn, cancelBtn, { append: true, addButton: addBtn });
  assert.equal(ctx.hotkeyCaptureActive, true);
  assert.equal(panel.onCaptureBlur(), false); // Blur never cancels
  assert.equal(ctx.hotkeyCaptureActive, true);

  panel.onCaptureKeyDown({ keyCode: 75, code: 'KeyK', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.deepEqual(actions.getConfiguredKeys('pip'), [73, 75]);
  panel.cancelCapture();
  assert.deepEqual(actions.getConfiguredKeys('pip'), [73]);

  // Mouse button quick click waits briefly for double-click window and commits tap (side button)
  panel.startCapture('screenshot', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureMouseDown({ button: 3, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  panel.onCaptureMouseUp({ button: 3, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  await new Promise(r => setTimeout(r, 360));
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.deepEqual(actions.getConfiguredBindings('screenshot'), [
    { key: 80, press: 'tap' },
    { key: mouseKeyId(3), press: 'tap' }
  ]);
  panel.releaseCaptureClickGuard();

  // Double-press ANY keyboard key (e.g. twice pressing P even though P|tap is taken by screenshot!) binds 'dbl' cleanly
  panel.startCapture('pip', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureKeyDown({ keyCode: 80, code: 'KeyP', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  panel.onCaptureKeyUp({ keyCode: 80, code: 'KeyP', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  panel.onCaptureKeyDown({ keyCode: 80, code: 'KeyP', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  panel.onCaptureKeyUp({ keyCode: 80, code: 'KeyP', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.equal(actions.getActionIdForKey(80, 'tap'), 'screenshot');
  assert.equal(actions.getActionIdForKey(80, 'dbl'), 'pip');
  actions.removeBinding('pip', 80, 'dbl');

  // Double-click non-left mouse button (Right button = 2) binds mouse button 'dbl' cleanly
  panel.startCapture('pip', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureMouseDown({ button: 2, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  panel.onCaptureMouseUp({ button: 2, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  panel.onCaptureMouseDown({ button: 2, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  panel.onCaptureMouseUp({ button: 2, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.equal(actions.getActionIdForKey(mouseKeyId(2), 'dbl'), 'pip');
  actions.removeBinding('pip', mouseKeyId(2), 'dbl');
  panel.releaseCaptureClickGuard();

  // Hold ANY keyboard key >=450ms during capture binds it as 'hold' (even when tap slot on ArrowRight is already taken once holdSpeed frees 39|hold!)
  actions.removeBinding('holdSpeed', 39, 'hold');
  panel.startCapture('pip', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureKeyDown({ keyCode: 39, code: 'ArrowRight', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  await new Promise(r => setTimeout(r, 480));
  panel.onCaptureKeyUp({ keyCode: 39, code: 'ArrowRight', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.equal(actions.getActionIdForKey(39, 'tap'), 'seekForward');
  assert.equal(actions.getActionIdForKey(39, 'hold'), 'pip');
  actions.removeBinding('pip', 39, 'hold');
  actions.addBinding('holdSpeed', 39, 'hold');

  // Hold mouse button >=450ms during capture binds mouse button as 'hold'
  panel.startCapture('mute', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureMouseDown({ button: 2, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  await new Promise(r => setTimeout(r, 480));
  panel.onCaptureMouseUp({ button: 2, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.equal(actions.getActionIdForKey(mouseKeyId(2), 'hold'), 'mute');
  actions.removeBinding('mute', mouseKeyId(2), 'hold');
  panel.releaseCaptureClickGuard();

  // Double-click left capture anywhere in the panel (e.g., on description text, not just the tiny recording chip)
  actions.removeBinding('fullscreen', mouseDblKeyId(0));
  const anyPanelText = env.doc.createElement('div');
  anyPanelText.className = 'h5-hk-desc';
  panel.sidebar.appendChild(anyPanelText);
  panel.startCapture('pip', recBtn, cancelBtn, { append: true, addButton: addBtn });
  assert.equal(panel.sidebar.classList.contains('is-capturing'), true);
  // Clicking cancel button is NOT captured as a left click
  const cancelDown = { button: 0, target: cancelBtn, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {} };
  panel.onCaptureMouseDown(cancelDown);
  assert.equal(cancelDown.defaultPrevented, undefined);
  assert.equal(ctx.hotkeyCaptureActive, true);
  // Rapid double-click on arbitrary panel text captures Double-Click Left cleanly (click -> release -> click -> release)
  panel.onCaptureMouseDown({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  panel.onCaptureMouseUp({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  panel.onCaptureMouseDown({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  panel.onCaptureMouseUp({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.equal(panel.sidebar.classList.contains('is-capturing'), false);
  assert.deepEqual(actions.getConfiguredKeys('pip'), [73, mouseDblKeyId(0)]);
  panel.releaseCaptureClickGuard();

  // Single left click capture anywhere in panel waits briefly and commits mouseKeyId(0)
  panel.startCapture('mute', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureMouseDown({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  panel.onCaptureMouseUp({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  await new Promise(r => setTimeout(r, 400));
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.deepEqual(actions.getConfiguredKeys('mute'), [77, mouseKeyId(0)]);
  panel.releaseCaptureClickGuard();

  // Boost diagnostics states
  const video = env.doc.createElement('video');
  video.src = video.currentSrc = 'https://cdn.other.test/v.mp4';
  env.doc.body.appendChild(video);
  ctx.currentSession = new PlayerSession(ctx, video, null);
  assert.equal(panel.describeVolumeBoost(), ctx.MSG.volumeBoostDiagCrossOrigin);
  video.src = video.currentSrc = 'https://example.com/v.mp4';
  assert.equal(panel.describeVolumeBoost(), ctx.MSG.volumeBoostDiagReady);
  ctx.currentSession.destroy();
});

test('adapters: YouTube, Bilibili, TikTok (scoped cards, cinema, React fiber volume), X/Twitter & Tencent', async () => {
  // 1. Bilibili keeps Space active and marks live.* as isLive
  {
    const env = createEnv({ href: 'https://live.bilibili.com/123' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'bilibili');
    assert.equal(ctx.config.isLive, true);
    assert.equal(actions.getActionIdForKey(32, 'tap'), 'playPause');
    reg.destroy();
  }

  // 2. YouTube enables left-hold takeover, ignores preview videos, clicks only visible play button, syncs #movie_player
  {
    const env = createEnv({ href: 'https://www.youtube.com/watch?v=abc' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'youtube');
    assert.equal(ctx.config.flags.takeOverLeftHoldOnVideo, true);

    // 2. YouTube Shorts / embed / watch: real YouTube watch page has #movie_player with zero-height .html5-video-container
    const mp = env.doc.createElement('div');
    mp.id = 'movie_player';
    mp.className = 'html5-video-player playing-mode';
    mp._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
    let ytVol = 50;
    let ytRate = 1;
    let ytMuted = false;
    mp.setVolume = v => { ytVol = v; };
    mp.isMuted = () => ytMuted;
    mp.mute = () => { ytMuted = true; };
    mp.unMute = () => { ytMuted = false; };
    mp.getAvailablePlaybackRates = () => [0.5, 1, 1.5, 2];
    mp.setPlaybackRate = r => { ytRate = r; };
    const playBtn = env.doc.createElement('button');
    playBtn.className = 'ytp-play-button';
    playBtn._rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; // Hidden
    const vc = env.doc.createElement('div');
    vc.className = 'html5-video-container';
    vc._rect = { left: 0, top: 0, right: 800, bottom: 0, width: 800, height: 0 };
    const video = env.doc.createElement('video');
    video._rect = { left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450 };
    vc.appendChild(video);
    mp.appendChild(playBtn);
    mp.appendChild(vc);
    env.doc.body.appendChild(mp);

    const session = new PlayerSession(ctx, video, ad);
    session.showTip('YT Tip');
    assert.equal(vc.querySelector('.h5-video-tip-stack'), null);
    assert.ok(mp.querySelector('.h5-video-tip-stack'));
    assert.equal(ad.controls.play(session), false); // Hidden button skipped
    playBtn._rect.width = 40;
    assert.equal(ad.controls.play(session), true);
    assert.equal(playBtn.clicked, 1);

    session.setPlaybackRate(1.5);
    assert.equal(ytRate, 1.5);
    session.setVolume(0.8);
    assert.equal(ytVol, 80);
    session.toggleMute();
    assert.equal(ytMuted, true);

    const preview = env.doc.createElement('ytd-video-preview');
    const pv = env.doc.createElement('video');
    preview.appendChild(pv);
    assert.equal(ad.isIgnoredVideo(pv), true);

    // Enhancer for YouTube compatibility: hides .efyt-control-bar in .gm-fp-body, expands #player-full-bleed-container / #player-container,
    // overrides .efyt-wide-player video height/width/left via higher-specificity #movie_player selector, and resolves theater shell.
    assert.ok(env.gm.styles.some(s => s.includes('.efyt-control-bar') && s.includes('#player-full-bleed-container') && s.includes('#player-container') && s.includes('#movie_player :is(video.html5-main-video')));
    const fb = env.doc.createElement('div');
    fb.id = 'full-bleed-container';
    const mpTheater = env.doc.createElement('div');
    mpTheater.id = 'movie_player';
    const tv = env.doc.createElement('video');
    mpTheater.appendChild(tv);
    fb.appendChild(mpTheater);
    env.doc.body.appendChild(fb);
    assert.equal(ad.getShell(tv)?.id, 'full-bleed-container');

    session.destroy();
    reg.destroy();
  }

  // 2b. YouTube Shorts: never hijack left-click, never click leftover hidden #movie_player play button,
  // ignore inactive reels & leftover #movie_player video, and pause/play via Shorts controls cleanly.
  {
    const env = createEnv({ href: 'https://www.youtube.com/shorts/shortId1' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'youtube');

    // Leftover hidden #movie_player from SPA nav with a .ytp-play-button still in DOM
    const staleMp = env.doc.createElement('div');
    staleMp.id = 'movie_player';
    const staleBtn = env.doc.createElement('button');
    staleBtn.className = 'ytp-play-button';
    staleBtn._rect = { left: 0, top: 0, right: 40, bottom: 40, width: 40, height: 40 };
    const staleVideo = env.doc.createElement('video');
    staleMp.appendChild(staleBtn);
    staleMp.appendChild(staleVideo);
    env.doc.body.appendChild(staleMp);

    // Inactive preloaded reel + active reel
    const inactiveReel = env.doc.createElement('ytd-reel-video-renderer');
    const inactiveVideo = env.doc.createElement('video');
    inactiveReel.appendChild(inactiveVideo);
    env.doc.body.appendChild(inactiveReel);

    const activeReel = env.doc.createElement('ytd-reel-video-renderer');
    activeReel.setAttribute('is-active', '');
    const shortsPlayer = env.doc.createElement('div');
    shortsPlayer.id = 'shorts-player';
    shortsPlayer.className = 'html5-video-player playing-mode';
    shortsPlayer._rect = { left: 400, top: 40, right: 760, bottom: 680, width: 360, height: 640 };
    const shortsVideo = env.doc.createElement('video');
    shortsVideo._rect = { left: 400, top: 40, right: 760, bottom: 680, width: 360, height: 640 };
    shortsVideo.paused = false;
    shortsPlayer.appendChild(shortsVideo);

    const playWrap = env.doc.createElement('div');
    playWrap.id = 'play-pause-button-shape';
    const shortsPlayBtn = env.doc.createElement('button');
    shortsPlayBtn.setAttribute('aria-label', 'Pause');
    shortsPlayBtn._rect = { left: 416, top: 56, right: 456, bottom: 96, width: 40, height: 40 };
    shortsPlayBtn.click = function () { this.clicked = (this.clicked || 0) + 1; shortsVideo.paused = !shortsVideo.paused; };
    playWrap.appendChild(shortsPlayBtn);

    activeReel.appendChild(shortsPlayer);
    activeReel.appendChild(playWrap);
    env.doc.body.appendChild(activeReel);

    // Must ignore stale #movie_player video and inactive preloaded reel video
    assert.equal(ad.isIgnoredVideo(staleVideo), true);
    assert.equal(ad.isIgnoredVideo(inactiveVideo), true);
    assert.equal(ad.isIgnoredVideo(shortsVideo), false);

    const session = new PlayerSession(ctx, shortsVideo, ad);
    // Must NOT hijack left-click on Shorts (preserves native Shorts pause & scrubber reveal)
    assert.equal(ad.shouldTakeOverLeftClick({}, session), false);

    // Space/playPause must toggle Shorts play button, NEVER stale #movie_player's .ytp-play-button
    session.playPause({ silent: true });
    assert.equal(staleBtn.clicked || 0, 0);
    assert.equal(shortsPlayBtn.clicked, 1);
    assert.equal(shortsVideo.paused, true);

    // Without a Shorts button, falls back to #shorts-player.pauseVideo / playVideo (still never touches staleBtn)
    playWrap.remove();
    let apiPlays = 0;
    shortsPlayer.playVideo = () => { apiPlays++; shortsVideo.paused = false; };
    session.playPause({ silent: true });
    assert.equal(staleBtn.clicked || 0, 0);
    assert.equal(apiPlays, 1);
    assert.equal(shortsVideo.paused, false);

    session.destroy();
    reg.destroy();
  }

  // 3. TikTok strict host matching, scoped cinema/next, React fiber volume sync (cyclic-safe)
  {
    const bad = createEnv({ href: 'https://tiktokcdn.com/v.mp4' });
    const badCtx = new RuntimeContext({ win: bad.win, doc: bad.doc, loc: bad.loc, GM: bad.gm });
    assert.equal(new AdapterRegistry(badCtx, new ActionRegistry(badCtx)).resolve(), null);

    const env = createEnv({ href: 'https://www.tiktok.com/@u/video/1' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const reg = new AdapterRegistry(ctx, new ActionRegistry(ctx));
    const ad = reg.apply();
    assert.equal(ad.id, 'tiktok');
    assert.equal(ctx.config.flags.preserveTipHostPosition, true);
    assert.equal(ctx.config.flags.scopedNextControl, true);

    const card1 = env.doc.createElement('div');
    card1.setAttribute('data-scroll-index', '0');
    const v1 = env.doc.createElement('video');
    const c1Btn = env.doc.createElement('button');
    c1Btn.setAttribute('data-e2e', 'cinema-mode-entry');
    card1.appendChild(v1);
    card1.appendChild(c1Btn);

    const card2 = env.doc.createElement('div');
    card2.setAttribute('data-scroll-index', '1');
    const v2 = env.doc.createElement('video');
    const c2Btn = env.doc.createElement('button');
    c2Btn.setAttribute('data-e2e', 'cinema-mode-entry');
    card2.appendChild(v2);
    card2.appendChild(c2Btn);
    env.doc.body.appendChild(card1);
    env.doc.body.appendChild(card2);

    // Attach cyclic React fiber with TikTok volume API on v2
    const state = { volume: 0.5, mute: false };
    const api = {
      getStaticBasicPlayerState: () => ({ ...state }),
      setVolume: v => { state.volume = v; },
      setMute: m => { state.mute = m; }
    };
    const fiberA = { memoizedState: { memoizedState: [api], next: null } };
    fiberA.return = fiberA; // Cyclic!
    v2.__reactFiber$test = fiberA;

    const session2 = new PlayerSession(ctx, v2, ad);
    assert.equal(ad.controls.webFullscreen(session2), true);
    assert.equal(c1Btn.clicked || 0, 0); // Never clicks card1
    assert.equal(c2Btn.clicked, 1);

    session2.setVolume(0.75);
    assert.equal(state.volume, 0.75);
    session2.toggleMute();
    assert.equal(state.mute, true);

    session2.destroy();
    reg.destroy();
  }

  // 4. Tencent supports full PlayerSession on fake-iframe-video (no deleted hotkeys, WASM rate clamp, volumeGain, webFullscreen, next, pip, DRM screenshot)
  {
    const env = createEnv({ href: 'https://v.qq.com/x/cover/mzc00200aaogpgh/r0047gdjpw6.html' });
    env.win.ThumbPlayerKernelWasm = { MIN_PLAYBACK_RATE: 0.5, MAX_PLAYBACK_RATE: 3 };
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const pc = env.doc.createElement('div');
    pc.id = 'player-component';
    const vc = env.doc.createElement('div');
    vc.className = 'txp_videos_container';
    const fakePlayer = env.doc.createElement('fake-iframe-video');
    fakePlayer.readyState = 4;
    fakePlayer.playbackRate = 1;
    fakePlayer.volume = 0.5;
    fakePlayer.muted = false;
    fakePlayer.volumeGain = 1;
    fakePlayer.duration = 1200;
    fakePlayer.currentTime = 45;
    fakePlayer._rect = { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
    fakePlayer.setAttribute('capturetype', 'none');
    let pipCalls = [];
    fakePlayer.requestPictureInPicture = async () => { pipCalls.push('enter'); };
    fakePlayer.exitPictureInPicture = async () => { pipCalls.push('exit'); };
    fakePlayer.captureVideo = async () => { throw new Error('captureType must be set'); };

    const volBtn = env.doc.createElement('div');
    volBtn.className = 'txp_btn_volume';
    const volText = env.doc.createElement('span');
    volText.className = 'txp_volume_text';
    const volBar = env.doc.createElement('div');
    volBar.className = 'txp_volume_range_current';
    const gainCur = env.doc.createElement('div');
    gainCur.className = 'txp_audio_gain_range_cur';
    const webBtn = env.doc.createElement('div');
    webBtn.className = 'txp_btn_fake';
    const dmIframe = env.doc.createElement('iframe');
    dmIframe.id = 'magicdanmaku-iframe-wrapper';
    dmIframe._rect = { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
    const innerMsgs = [];
    const innerWin = {
      postMessage(msg) {
        innerMsgs.push(msg);
        if (msg?.id === 'h5ve:tencent-capture') {
          env.win.dispatchEvent({
            type: 'message',
            data: { id: 'h5ve:tencent-capture-result', reqId: msg.reqId, ok: true, dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }
          });
        }
      }
    };
    const wasmIframe = env.doc.createElement('iframe');
    wasmIframe.setAttribute('src', 'https://vm.gtimg.cn/thumbplayer/txv/wasm/1.0.56/fake-video-element-iframe.html');
    wasmIframe.contentWindow = innerWin;
    vc.appendChild(fakePlayer);
    pc.appendChild(vc);
    pc.appendChild(dmIframe);
    pc.appendChild(wasmIframe);
    pc.appendChild(volBtn);
    pc.appendChild(volText);
    pc.appendChild(volBar);
    pc.appendChild(gainCur);
    pc.appendChild(webBtn);
    env.doc.body.appendChild(pc);

    // Episode list for next episode lookup
    const ep1 = env.doc.createElement('div');
    ep1.className = 'episode-item selected normal-font';
    ep1.setAttribute('dt-params', 'cid=mzc00200aaogpgh&vid=r0047gdjpw6');
    const ep2 = env.doc.createElement('div');
    ep2.className = 'episode-item normal-font';
    ep2.setAttribute('dt-params', 'cid=mzc00200aaogpgh&vid=l0047g4rd5u');
    env.doc.body.appendChild(ep1);
    env.doc.body.appendChild(ep2);

    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'tencent');
    assert.ok(env.gm.styles.some(s => s.includes('#magicdanmaku-iframe-wrapper')));
    // No core hotkeys deleted
    for (const k of [37, 38, 39, 40, 32, 68, 70, 77, 80]) assert.equal(actions.has(k), true);

    const vreg = new VideoRegistry(ctx);
    assert.equal(vreg.findActiveVideo(), fakePlayer);

    const session = new PlayerSession(ctx, fakePlayer, ad);
    assert.equal(session.shell, pc);

    // Playback rate clamping to WASM [0.5, 3]
    session.setPlaybackRate(4);
    assert.equal(fakePlayer.playbackRate, 3);
    session.setPlaybackRate(0.2);
    assert.equal(fakePlayer.playbackRate, 0.5);
    session.armHoldSpeed(5);
    assert.equal(fakePlayer.playbackRate, 3);
    session.endHoldSpeed();

    // Native volumeGain boost (Tencent dB scale [0, 2]: 0 = 1.0x/0dB, 2*log10(gain) for >100%) + UI sync
    ctx.GM.setValue('volumeLimit', 300);
    session.setVolume(2.0, { unmute: true, showTip: true });
    assert.equal(fakePlayer.volume, 1);
    assert.equal(fakePlayer.volumeGain, 0.602);
    assert.equal(session.boostedLevel, 2);
    assert.equal(volText.textContent, '100');
    assert.equal(volBar.style.height, '100%');
    assert.equal(gainCur.style.width, '30%');
    session.setVolume(0.1);
    assert.equal(fakePlayer.volumeGain, 0);
    assert.equal(volText.textContent, '10');
    assert.equal(gainCur.style.width, '0%');

    // Web fullscreen toggle + Esc exit (danmaku iframe stays transparent and NOT marked gm-fp-fillBox)
    assert.ok(env.gm.styles.some(s => s.includes('#magicdanmaku-iframe-wrapper') && s.includes('background: transparent !important')));
    session.toggleWebFullscreen();
    assert.equal(session.fullPage._isFull, true);
    assert.equal(dmIframe.classList.contains('gm-fp-fillBox'), false);
    assert.equal(webBtn.dataset.status, 'true');
    session.exitFullscreenOrWebFullscreen();
    assert.equal(session.fullPage._isFull, false);

    // Document Picture-in-Picture fallback when documentPictureInPicture exists, plus legacy toggle fallback
    let docPipClosed = false;
    // Tencent native .txp_btn_pip (inside auto-hidden bar, inside doc-pip window & when main video detaches) works via I key on both windows
    const nativeBtn = env.doc.createElement('div');
    nativeBtn.className = 'txp_btn txp_btn_pip';
    let nativePipClicks = 0;
    const pipDocEnv = createEnv({ href: 'about:blank' });
    const nativePipDoc = pipDocEnv.doc;
    const nativeExitBtn = nativePipDoc.createElement('div');
    nativeExitBtn.className = 'txp_btn txp_btn_pip';
    nativePipDoc.body.appendChild(nativeExitBtn);
    const nativePipWin = Object.assign(pipDocEnv.win, { closed: false, close() { nativePipWin.closed = true; } });
    const docPipListeners = new Map();
    env.win.documentPictureInPicture = {
      window: null,
      addEventListener(type, fn) { docPipListeners.set(type, fn); },
      removeEventListener(type, fn) { if (docPipListeners.get(type) === fn) docPipListeners.delete(type); }
    };
    nativeBtn.click = () => {
      nativePipClicks++;
      env.win.documentPictureInPicture.window = nativePipWin;
      nativePipWin.closed = false;
      pc.removeChild(fakePlayer);
      docPipListeners.get('enter')?.({ window: nativePipWin });
    };
    nativeExitBtn.click = () => {
      nativePipClicks++;
      env.win.documentPictureInPicture.window = null;
      nativePipWin.closed = true;
      pc.appendChild(fakePlayer);
    };
    pc.appendChild(nativeBtn);
    ctx.currentSession = session;
    const hk = new HotkeyManager(ctx, actions, () => ctx.currentSession);
    hk.start();
    const fireKeyI = targetWin => {
      const ev = { keyCode: 73, key: 'i', code: 'KeyI', isTrusted: true, target: targetWin.document.body, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
      targetWin.dispatchEvent({ ...ev, type: 'keydown' });
      targetWin.dispatchEvent({ ...ev, type: 'keyup' });
    };
    // Press I on main window -> enters native doc-pip, then press I inside doc-pip window -> exits!
    fireKeyI(env.win);
    assert.equal(nativePipClicks, 1);
    fireKeyI(nativePipWin);
    assert.equal(nativePipClicks, 2);
    // Enter again -> press I on main window while fakePlayer is detached -> still exits!
    fireKeyI(env.win);
    assert.equal(nativePipClicks, 3);
    fireKeyI(env.win);
    assert.equal(nativePipClicks, 4);
    hk.stop();
    nativeBtn.classList.add('txp_disabled');

    const pipDoc = createEnv({ href: 'about:blank' }).doc;
    const pipWin = {
      document: pipDoc,
      closed: false,
      addEventListener() {},
      removeEventListener() {},
      close() { docPipClosed = true; pipWin.closed = true; }
    };
    env.win.documentPictureInPicture = { requestWindow: async () => pipWin };
    session.togglePip();
    await new Promise(r => setTimeout(r, 15));
    assert.ok(innerMsgs.some(m => m?.id === 'h5ve:tencent-pip-start'));
    session.togglePip();
    assert.equal(docPipClosed, true);
    assert.ok(innerMsgs.some(m => m?.id === 'h5ve:tencent-pip-stop'));

    delete env.win.documentPictureInPicture;
    session.togglePip();
    session.togglePip();
    assert.deepEqual(pipCalls, ['enter', 'exit']);

    // Next episode extraction
    let navTarget = null;
    ctx.loc.assign = u => { navTarget = u; };
    session.playNext();
    assert.equal(navTarget, '/x/cover/mzc00200aaogpgh/l0047g4rd5u.html');

    // Cross-iframe WASM canvas screenshot capture succeeds cleanly; visible DRM notice blocks capture cleanly
    const shotOk = await captureVideoScreenshot(session);
    assert.equal(shotOk, true);
    assert.ok(innerMsgs.some(m => m?.id === 'h5ve:tencent-capture'));

    const drmNotice = env.doc.createElement('div');
    drmNotice.className = 'drm-recording-notice';
    drmNotice.style.display = 'block';
    pc.appendChild(drmNotice);
    const drmShot = await captureVideoScreenshot(session);
    assert.equal(drmShot, false);

    session.destroy();
    reg.destroy();
    assert.equal(ctx.currentSession, null);
  }

  // 4b. Tencent thumbplayer WASM iframe sets preserveDrawingBuffer on WebGL, finds Shadow DOM canvas & transfers PiP/capture frames
  {
    const env = createEnv({ href: 'https://vm.gtimg.cn/thumbplayer/txv/wasm/1.0.56/fake-video-element-iframe.html' });
    let seenAttrs = null;
    function FakeCanvas() {}
    FakeCanvas.prototype.getContext = function origGetContext(type, attrs) {
      seenAttrs = { type, attrs };
      return {};
    };
    env.win.HTMLCanvasElement = FakeCanvas;
    const parentMsgs = [];
    const parentWin = { postMessage(msg, _origin, transfer) { parentMsgs.push({ msg, transfer }); } };
    env.win.parent = env.win.top = parentWin;
    env.win.createImageBitmap = async c => ({ width: c.width, height: c.height, close() {} });

    // Mount WASM canvas inside custom element shadowRoot just like FakeVideoElement.createShadowRoot()
    const container = env.doc.createElement('div');
    container.id = 'fake-video-container';
    const fakeCustom = env.doc.createElement('fake-video-element');
    const shadow = env.doc.createElement('div');
    shadow.nodeType = 11;
    shadow.host = fakeCustom;
    fakeCustom.shadowRoot = shadow;
    const wasmCanvas = env.doc.createElement('canvas');
    wasmCanvas.width = 864;
    wasmCanvas.height = 368;
    shadow.appendChild(wasmCanvas);
    container.appendChild(fakeCustom);
    env.doc.body.appendChild(container);

    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'tencent');
    new FakeCanvas().getContext('webgl', { preserveDrawingBuffer: false, antialias: false });
    assert.equal(seenAttrs.attrs.preserveDrawingBuffer, true);
    assert.equal(seenAttrs.attrs.antialias, false);

    // Trigger PiP start from parent -> should find Shadow DOM canvas and post ImageBitmap back
    env.win.dispatchEvent({ type: 'message', source: parentWin, origin: 'https://v.qq.com', data: { id: 'h5ve:tencent-pip-start' } });
    await new Promise(r => setTimeout(r, 20));
    assert.ok(parentMsgs.some(p => p.msg?.id === 'h5ve:tencent-pip-frame' && p.msg?.bitmap?.width === 864));
    env.win.dispatchEvent({ type: 'message', source: parentWin, origin: 'https://v.qq.com', data: { id: 'h5ve:tencent-pip-stop' } });

    reg.destroy();
    FakeCanvas.prototype.getContext('webgl', { preserveDrawingBuffer: false });
    assert.equal(seenAttrs.attrs.preserveDrawingBuffer, false);
  }

  // 4c. Tencent volume memory syncs native localStorage keys and defends non-zero volume against site 0-volume/mute restore on refresh
  {
    const env = createEnv({ href: 'https://v.qq.com/x/cover/mzc00200aaogpgh/r0047gdjpw6.html' });
    const store = new Map([['thumbplayer-h5-volume', '0'], ['thumbplayer-h5-volume:muted', 'true']]);
    env.win.localStorage = {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); }
    };
    env.gm.setValue('volumeLevel:qq', 0.1);
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const fakePlayer = env.doc.createElement('fake-iframe-video');
    fakePlayer.volume = 0;
    fakePlayer.muted = true;
    fakePlayer.readyState = 4;
    env.doc.body.appendChild(fakePlayer);

    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    // setup() pre-syncs localStorage before SuperPlayer reads cache
    assert.equal(store.get('thumbplayer-h5-volume'), '0.1');
    assert.equal(store.get('thumbplayer-h5-volume:muted'), 'false');

    const session = new PlayerSession(ctx, fakePlayer, ad);
    assert.equal(fakePlayer.volume, 0.1);
    assert.equal(fakePlayer.muted, false);

    // Late site cache reset back to 0 + muted on playing triggers immediate restore + unmute
    session.volumeMemory.ignoreUntil = 0;
    fakePlayer.volume = 0;
    fakePlayer.muted = true;
    fakePlayer.dispatchEvent({ type: 'volumechange' });
    await new Promise(r => setTimeout(r, 15));
    assert.equal(fakePlayer.volume, 0.1);
    assert.equal(fakePlayer.muted, false);

    // Explicit script volume change updates both GM and localStorage
    session.setVolume(0.25, { persist: true, unmute: true });
    assert.equal(env.gm.getValue('volumeLevel:qq'), 0.25);
    assert.equal(store.get('thumbplayer-h5-volume'), '0.25');
    assert.equal(store.get('thumbplayer-h5-volume:muted'), 'false');

    session.destroy();
    reg.destroy();
  }

  // 5. Baidu Pan prioritizes file player shell, ignores VIP ad promo video, and injects rotation centering CSS
  {
    const env = createEnv({ href: 'https://pan.baidu.com/pfile/video?path=%2Ftest.mp4' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'baidu-pan');
    assert.ok(env.gm.styles.some(s => s.includes('.vjs-tech[data-h5-angle]') && s.includes('top: 0 !important')));

    const adWrap = env.doc.createElement('div');
    adWrap.className = 'video-js vp-ad-video-container vp-video__player--ad-video';
    const adVideo = env.doc.createElement('video');
    adVideo.src = 'https://issuepcdn.baidupcs.com/issue/netdisk/vip/video/web/01/vp.m3u8';
    adWrap.appendChild(adVideo);
    const fileWrap = env.doc.createElement('div');
    fileWrap.className = 'video-js vp-file-video-container is-h5';
    const fileVideo = env.doc.createElement('video');
    fileVideo.className = 'vjs-tech';
    fileWrap.appendChild(fileVideo);
    env.doc.body.appendChild(adWrap);
    env.doc.body.appendChild(fileWrap);

    assert.equal(ad.isIgnoredVideo(adVideo), true);
    assert.equal(ad.isIgnoredVideo(fileVideo), false);
    const session = new PlayerSession(ctx, fileVideo, ad);
    assert.equal(session.shell, fileWrap);
    session.destroy();
    reg.destroy();
  }
});


test('settings-panel: unified Shortcuts tab merges custom speed & seek rules with inline editing, hold chips & floating toast', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const panel = new SettingsPanel(ctx, actions);
  panel.open();

  // Separate speed/seek/control cards no longer clutter #panel-settings; buttons & inline params live inside #panel-hotkeys
  const panelSettings = panel.sidebar.querySelector('#panel-settings');
  assert.equal(panelSettings.querySelectorAll('.h5-sr-row').length, 0);
  const settingsCards = panelSettings.querySelectorAll('.h5-card');
  assert.equal(settingsCards.length, 2);
  assert.ok(settingsCards[1].querySelector('#checkbox-bili-auto-webfs'));
  assert.ok(settingsCards[1].querySelector('#checkbox-bili-scroll-webfs'));
  assert.ok(settingsCards[1].querySelector('#checkbox-yt-auto-webfs'));
  assert.ok(settingsCards[1].querySelector('#checkbox-yt-scroll-webfs'));

  // Speed rules, volume up/down, seek forward/back, and Shift large-seek forward/back lead Page 1 in order
  assert.deepEqual(
    panel.getHotkeyEntries().slice(0, 7).map(e => e.definition.id),
    ['holdSpeed', 'volumeUp', 'volumeDown', 'seekForward', 'seekBack', 'seekForwardLarge', 'seekBackLarge']
  );

  // Volume step, seek seconds, and Shift large-seek seconds live inline inside their respective hotkey rows on Page 1
  const volDownInput = panel.hotkeyTableBody.querySelector('#input-volume-down-step');
  const volUpInput = panel.hotkeyTableBody.querySelector('#input-volume-up-step');
  const seekBackInput = panel.hotkeyTableBody.querySelector('#input-seek-back-seconds');
  const seekFwdInput = panel.hotkeyTableBody.querySelector('#input-seek-forward-seconds');
  const seekBackLgInput = panel.hotkeyTableBody.querySelector('#input-seek-back-large-seconds');
  const seekFwdLgInput = panel.hotkeyTableBody.querySelector('#input-seek-forward-large-seconds');
  assert.ok(volDownInput && volUpInput && seekBackInput && seekFwdInput && seekBackLgInput && seekFwdLgInput);
  seekBackInput.value = '3';
  seekBackInput.dispatchEvent({ type: 'change' });
  seekFwdInput.value = '9';
  seekFwdInput.dispatchEvent({ type: 'change' });
  seekBackLgInput.value = '15';
  seekBackLgInput.dispatchEvent({ type: 'change' });
  seekFwdLgInput.value = '45';
  seekFwdLgInput.dispatchEvent({ type: 'change' });
  volDownInput.value = '5';
  volDownInput.dispatchEvent({ type: 'change' });
  volUpInput.value = '15';
  volUpInput.dispatchEvent({ type: 'change' });

  const testVideo = env.doc.createElement('video');
  testVideo.currentTime = 50;
  testVideo.duration = 200;
  testVideo.volume = 0.5;
  env.doc.body.appendChild(testVideo);
  const sess = new PlayerSession(ctx, testVideo, actions);
  assert.equal(sess.getSeekSeconds(false, -1), 3);
  assert.equal(sess.getSeekSeconds(false, 1), 9);
  assert.equal(sess.getSeekSeconds(true, -1), 15);
  assert.equal(sess.getSeekSeconds(true, 1), 45);
  assert.equal(sess.getVolumeStep(-1), 5);
  assert.equal(sess.getVolumeStep(1), 15);
  actions.handle({ h5veKeyId: 39, pressType: 'tap' }, sess);
  assert.equal(testVideo.currentTime, 59);
  actions.handle({ h5veKeyId: 37, pressType: 'tap' }, sess);
  assert.equal(testVideo.currentTime, 56);
  actions.handle({ h5veKeyId: 38, pressType: 'tap' }, sess);
  assert.ok(Math.abs(testVideo.volume - 0.65) < 0.001);
  actions.handle({ h5veKeyId: 40, pressType: 'tap' }, sess);
  assert.ok(Math.abs(testVideo.volume - 0.60) < 0.001);
  sess.destroy();
  const addSpeedBtn = panel.sidebar.querySelector('#button-speed-rule-add');
  const addSeekBtn = panel.sidebar.querySelector('#button-seek-rule-add');
  assert.ok(addSpeedBtn && addSeekBtn);

  // Default holdSpeed chips carry .h5-chip.is-hold with hold tag
  assert.ok(panel.hotkeyTableBody.querySelector('.h5-chip.is-hold .h5-chip-tag'));

  // Clicking "+ Add Speed" adds a speed rule and reveals its page inside Shortcuts tab
  addSpeedBtn.click();
  assert.equal(actions.getSpeedRules().length, 2);
  const newSpeedRule = actions.getSpeedRules()[1];
  panel.updateSpeedRule(newSpeedRule.id, { rate: 1.5 });
  assert.equal(actions.getSpeedRule(newSpeedRule.id).rate, 1.5);
  assert.equal(panel.getActionInfo(newSpeedRule.id).label.includes('1.5x'), true);
  assert.equal(panel.setHotkeySearch('1.5x'), true);
  assert.equal(panel.getFilteredHotkeyEntries().some(e => e.definition.id === newSpeedRule.id), true);
  panel.setHotkeySearch('');
  panel.removeSpeedRule(newSpeedRule.id);
  assert.equal(actions.getSpeedRules().length, 1);

  // Clicking "+ Add Seek" adds a seek rule inside Shortcuts tab & shows floating toast
  addSeekBtn.click();
  assert.equal(actions.getSeekRules().length, 11);
  assert.equal(panel.hotkeyStatus.classList.contains('h5-panel-toast'), true);
  assert.equal(panel.hotkeyStatus.classList.contains('is-visible'), true);
  assert.equal(panel.hotkeyStatus.textContent, ctx.MSG.hotkeySaved);

  const createdSeek = actions.getSeekRules().at(-1);
  panel.updateSeekRule(createdSeek.id, { percent: 77 });
  assert.equal(panel.getActionInfo(createdSeek.id).label.includes('77%'), true);
  assert.equal(panel.setHotkeySearch('77%'), true);
  assert.equal(panel.getFilteredHotkeyEntries().some(e => e.definition.id === createdSeek.id), true);
  assert.ok(panel.hotkeyTableBody.querySelector('.h5-hk-param'));
  panel.removeSeekRule(createdSeek.id);
  assert.equal(actions.getSeekRules().length, 10);

  // Closing sidebar clears the floating toast immediately
  const closeBtn = panel.sidebar.querySelector('.h5-sidebar-close');
  closeBtn.click();
  assert.equal(panel.hotkeyStatus.classList.contains('is-visible'), false);
  assert.equal(panel.hotkeyStatus.textContent, '');
});

test('bilibili: auto-enters web fullscreen by default (toggleable), unlocks scrolling & moves right sidebar below video', async () => {
  const env = createEnv({ href: 'https://www.bilibili.com/video/BV1Vxk1z3Es7/' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);

  const bp = env.doc.createElement('div');
  bp.id = 'bilibili-player';
  const bpx = env.doc.createElement('div');
  bpx.className = 'bpx-player-container';
  bpx.setAttribute('data-screen', 'normal');
  const video = env.doc.createElement('video');
  const webBtn = env.doc.createElement('div');
  webBtn.className = 'bpx-player-ctrl-web';
  webBtn._rect = { left: 0, top: 0, right: 36, bottom: 22, width: 36, height: 22 };
  let webClicks = 0;
  webBtn.click = () => {
    webClicks++;
    const next = bpx.getAttribute('data-screen') !== 'web';
    bpx.setAttribute('data-screen', next ? 'web' : 'normal');
    bp.classList.toggle('mode-webscreen', next);
    env.doc.body.classList.toggle('webscreen-fix', next);
  };
  bpx.appendChild(video);
  bpx.appendChild(webBtn);
  bp.appendChild(bpx);
  env.doc.body.appendChild(bp);

  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad.id, 'bilibili');
  assert.ok(env.doc.getElementById('h5ve-bili-style'));

  // CSS unlocks page scroll and places .right-container below #playerWrap (100vh)
  assert.ok(env.gm.styles.some(s =>
    s.includes('body.h5ve-bili-webfs') &&
    s.includes('position: static !important') &&
    s.includes('body.h5ve-bili-webfs .right-container') &&
    s.includes('grid-row: 2 / span 24 !important')
  ));

  // Default switch ON -> auto-clicks .bpx-player-ctrl-web immediately once rendered (preload cleared cleanly)
  assert.equal(bpx.getAttribute('data-screen'), 'web');
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-bili-preload'), false);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-bili-webfs'), true);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), true);

  // CSS hides .bpx-player-sending-area during preload and keeps cursor visible in web fullscreen
  assert.ok(env.gm.styles.some(s =>
    s.includes('html.h5ve-bili-preload .bpx-player-sending-area') &&
    s.includes('.bpx-state-no-cursor') &&
    s.includes('cursor: auto !important')
  ));

  // Wheel scrolling over player OR latched from below comments in web fullscreen blocks document-level mousewheel volume handler without preventDefault
  let docWheelCalls = 0;
  env.doc.addEventListener('mousewheel', () => { docWheelCalls++; });
  const mwEv = { type: 'mousewheel', bubbles: true, cancelable: true, deltaY: 120 };
  video.dispatchEvent(mwEv);
  assert.equal(docWheelCalls, 0);
  assert.equal(mwEv.defaultPrevented, false);
  const outsideEl = env.doc.createElement('div');
  env.doc.body.appendChild(outsideEl);
  outsideEl.dispatchEvent({ type: 'mousewheel', bubbles: true, cancelable: true, deltaY: -120 });
  assert.equal(docWheelCalls, 0);

  // Native fullscreen keeps mousewheel volume handler working normally
  env.doc.fullscreenElement = bp;
  video.dispatchEvent({ type: 'mousewheel', bubbles: true, cancelable: true, deltaY: 120 });
  assert.equal(docWheelCalls, 1);
  env.doc.fullscreenElement = null;

  // User manual exit on same URL clears h5ve-bili-webfs and never fights user back into web fullscreen
  webBtn.click();
  for (const obs of env.observers) obs.trigger([]);
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), false);
  await new Promise(r => setTimeout(r, 160));
  assert.equal(ad.isWebFullscreen(), false);

  // SPA navigation to next video triggers auto web fullscreen again
  env.loc.pathname = '/video/BV2next/';
  env.loc.href = 'https://www.bilibili.com/video/BV2next/';
  ctx.bus.emit('urlchange', env.loc.href);
  await new Promise(r => setTimeout(r, 120));
  assert.equal(ad.isWebFullscreen(), true);

  // SettingsPanel switch defaults to ON, persists OFF, and prevents auto web fullscreen when disabled;
  // boostDiagnostic stays directly inside the volumeLimit row (above Bilibili switch).
  const panel = new SettingsPanel(ctx, actions);
  panel.open();
  const volRow = panel.sidebar.querySelector('#input-volume-limit')?.closest('.h5-row');
  assert.ok(volRow && volRow.contains(panel.boostDiagnostic));
  const sw = panel.sidebar.querySelector('#checkbox-bili-auto-webfs');
  assert.ok(sw);
  assert.equal(sw.checked, true);
  sw.checked = false;
  sw.dispatchEvent({ type: 'change', target: sw });
  assert.equal(env.gm.getValue('autoBilibiliWebFullscreen', true), false);

  webBtn.click(); // exit manually
  env.loc.pathname = '/video/BV3third/';
  env.loc.href = 'https://www.bilibili.com/video/BV3third/';
  ctx.bus.emit('urlchange', env.loc.href);
  await new Promise(r => setTimeout(r, 120));
  assert.equal(ad.isWebFullscreen(), false);

  // Async requestStatue-style webBtn toggle (~90ms) must NEVER be clicked a second time
  env.gm.setValue('autoBilibiliWebFullscreen', true);
  const origSyncClick = webBtn.click;
  webClicks = 0;
  webBtn.click = () => {
    setTimeout(() => { origSyncClick(); for (const obs of env.observers) obs.trigger([]); }, 90);
  };
  env.loc.pathname = '/video/BVasync/';
  env.loc.href = 'https://www.bilibili.com/video/BVasync/';
  ctx.bus.emit('urlchange', env.loc.href);
  await new Promise(r => setTimeout(r, 180));
  assert.equal(webClicks, 1);
  assert.equal(ad.isWebFullscreen(), true);
  webBtn.click = origSyncClick;

  const biliStyle = env.doc.getElementById('h5ve-bili-style')?.textContent || '';
  assert.equal(biliStyle.includes('.custom-navbar'), true);
  assert.equal(biliStyle.includes('body.h5ve-bili-webfs .be-settings > .sidebar'), true);
  assert.equal(biliStyle.includes('z-index: 1 !important;'), true);
  assert.equal(biliStyle.includes('custom-navbar-loading::after'), true);

  reg.destroy();
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), false);
});


test('bilibili: manual web fullscreen keeps full scroll/wheel optimizations synced even when auto toggle is disabled', async () => {
  const env = createEnv({ href: 'https://www.bilibili.com/video/BVmanualOnly/' });
  env.gm.setValue('autoBilibiliWebFullscreen', false);
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const reg = new AdapterRegistry(ctx, new ActionRegistry(ctx));
  const ad = reg.apply();

  // Player DOM mounts dynamically after initial setup (without waiting on onVideoChange)
  const bp = env.doc.createElement('div');
  bp.id = 'bilibili-player';
  const bpx = env.doc.createElement('div');
  bpx.className = 'bpx-player-container';
  bpx.setAttribute('data-screen', 'normal');
  const video = env.doc.createElement('video');
  const webBtn = env.doc.createElement('div');
  webBtn.className = 'bpx-player-ctrl-web';
  webBtn.addEventListener('click', () => {
    setTimeout(() => {
      const next = bpx.getAttribute('data-screen') !== 'web';
      bpx.setAttribute('data-screen', next ? 'web' : 'normal');
      bp.classList.toggle('mode-webscreen', next);
      env.doc.body.classList.toggle('webscreen-fix', next);
    }, 30);
  });
  bpx.appendChild(video);
  bpx.appendChild(webBtn);
  bp.appendChild(bpx);
  env.doc.body.appendChild(bp);

  // User clicks manual web fullscreen -> must sync h5ve-bili-webfs cleanly even with auto OFF
  webBtn.click();
  await new Promise(r => setTimeout(r, 190));
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), true);

  // Blocks wheel, mousewheel & DOMMouseScroll handlers on document & window in manual web fullscreen
  let docWheelHits = 0;
  for (const type of ['wheel', 'mousewheel', 'DOMMouseScroll']) {
    env.doc.addEventListener(type, () => { docWheelHits++; });
    const ev = { type, bubbles: true, cancelable: true, deltaY: -120 };
    video.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, false);
  }
  assert.equal(docWheelHits, 0);

  // Never blocks scrolling inside H5VE SettingsSidebar
  const sidebar = env.doc.createElement('div');
  sidebar.className = 'h5-enhanced-sidebar';
  const sideInner = env.doc.createElement('div');
  sidebar.appendChild(sideInner);
  env.doc.body.appendChild(sidebar);
  sideInner.dispatchEvent({ type: 'wheel', bubbles: true, cancelable: true, deltaY: 120 });
  assert.equal(docWheelHits, 1);

  // Separate scroll-comment setting (#checkbox-bili-scroll-webfs) toggles scrollable layout & wheel block independently
  const panel = new SettingsPanel(ctx, new ActionRegistry(ctx));
  panel.open();
  const scrollSw = panel.sidebar.querySelector('#checkbox-bili-scroll-webfs');
  assert.ok(scrollSw);
  assert.equal(scrollSw.checked, true);
  scrollSw.checked = false;
  scrollSw.dispatchEvent({ type: 'change', target: scrollSw });
  assert.equal(env.gm.getValue('bilibiliWebFullscreenScroll', true), false);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), false);
  video.dispatchEvent({ type: 'mousewheel', bubbles: true, cancelable: true, deltaY: -120 });
  assert.equal(docWheelHits, 2);

  scrollSw.checked = true;
  scrollSw.dispatchEvent({ type: 'change', target: scrollSw });
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), true);

  const biliStyle = env.doc.getElementById('h5ve-bili-style')?.textContent || '';
  assert.equal(biliStyle.includes('.custom-navbar'), true);
  assert.equal(biliStyle.includes('body.h5ve-bili-webfs .be-settings > .sidebar'), true);
  assert.equal(biliStyle.includes('z-index: 1 !important;'), true);
  assert.equal(biliStyle.includes('custom-navbar-loading::after'), true);

  reg.destroy();
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), false);
});


test('bilibili: native fullscreen overrides stale web-fullscreen markers, then restores web fullscreen scroll/wheel sync', async () => {
  const env = createEnv({ href: 'https://www.bilibili.com/video/BVnativefs/' });
  env.gm.setValue('autoBilibiliWebFullscreen', false);
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const reg = new AdapterRegistry(ctx, new ActionRegistry(ctx));
  const ad = reg.apply();

  const bp = env.doc.createElement('div');
  bp.id = 'bilibili-player';
  const bpx = env.doc.createElement('div');
  bpx.className = 'bpx-player-container';
  bpx.setAttribute('data-screen', 'normal');
  const video = env.doc.createElement('video');
  const webBtn = env.doc.createElement('div');
  webBtn.className = 'bpx-player-ctrl-web';
  webBtn.addEventListener('click', () => {
    const next = bpx.getAttribute('data-screen') !== 'web';
    bpx.setAttribute('data-screen', next ? 'web' : 'normal');
    bp.classList.toggle('mode-webscreen', next);
    env.doc.body.classList.toggle('webscreen-fix', next);
  });
  bpx.appendChild(video);
  bpx.appendChild(webBtn);
  bp.appendChild(bpx);
  env.doc.body.appendChild(bp);

  webBtn.click();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), true);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-bili-webfs'), true);
  assert.deepEqual(env.win.scrolledTo, [[0, 0]]);

  let wheelHits = 0;
  env.doc.addEventListener('mousewheel', () => { wheelHits++; });
  const webEv = { type: 'mousewheel', bubbles: true, cancelable: true, deltaY: 120 };
  video.dispatchEvent(webEv);
  assert.equal(wheelHits, 0);
  assert.equal(webEv.defaultPrevented, false);

  // Enter native fullscreen while stale webscreen-fix/mode-webscreen markers remain and data-screen is "full"
  env.win.scrollY = 640;
  env.win.scrolledTo.length = 0;
  env.doc.fullscreenElement = bp;
  bpx.setAttribute('data-screen', 'full');
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), false);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-bili-webfs'), false);
  const nativeEv = { type: 'mousewheel', bubbles: true, cancelable: true, deltaY: 120 };
  video.dispatchEvent(nativeEv);
  assert.equal(wheelHits, 1);
  assert.equal(nativeEv.defaultPrevented, false);

  // Exiting native fullscreen back to web fullscreen restores layout class and wheel blocking
  env.doc.fullscreenElement = null;
  bpx.setAttribute('data-screen', 'web');
  env.doc.dispatchEvent({ type: 'webkitfullscreenchange' });
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), true);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-bili-webfs'), true);
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 640);
  const restoredEv = { type: 'mousewheel', bubbles: true, cancelable: true, deltaY: -120 };
  video.dispatchEvent(restoredEv);
  assert.equal(wheelHits, 1);
  assert.equal(restoredEv.defaultPrevented, false);

  // Vendor-prefixed fullscreenElement variants also count as native fullscreen over web markers
  for (const prop of ['webkitFullscreenElement', 'mozFullScreenElement', 'msFullscreenElement']) {
    env.doc[prop] = bp;
    env.doc.dispatchEvent({ type: 'fullscreenchange' });
    assert.equal(ad.isWebFullscreen(), false, prop);
    assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), false, prop);
    const ev = { type: 'mousewheel', bubbles: true, cancelable: true, deltaY: 120 };
    video.dispatchEvent(ev);
    assert.equal(wheelHits, prop === 'webkitFullscreenElement' ? 2 : prop === 'mozFullScreenElement' ? 3 : 4);
    assert.equal(ev.defaultPrevented, false, prop);
    env.doc[prop] = null;
    env.doc.dispatchEvent({ type: 'fullscreenchange' });
    assert.equal(ad.isWebFullscreen(), true, prop);
    assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), true, prop);
  }

  reg.destroy();
  assert.equal((env.doc._listeners.get('fullscreenchange') || []).length, 0);
  assert.equal((env.doc._listeners.get('webkitfullscreenchange') || []).length, 0);
  assert.equal(env.doc.body.classList.contains('h5ve-bili-webfs'), false);
});


test('youtube: auto-enters web fullscreen by default (toggleable), places masthead below 100vh player & keeps comments scrollable', async () => {
  const env = createEnv({ href: 'https://www.youtube.com/watch?v=wkGAx1vsUho' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);

  const flexy = env.doc.createElement('ytd-watch-flexy');
  const sizeBtn = env.doc.createElement('button');
  sizeBtn.className = 'ytp-size-button';
  sizeBtn._rect = { left: 0, top: 0, right: 48, bottom: 40, width: 48, height: 40 };
  let sizeClicks = 0;
  sizeBtn.click = () => {
    sizeClicks++;
    if (flexy.hasAttribute('theater')) flexy.removeAttribute('theater');
    else flexy.setAttribute('theater', '');
  };
  flexy.appendChild(sizeBtn);
  env.doc.body.appendChild(flexy);

  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad.id, 'youtube');
  assert.ok(env.doc.getElementById('h5ve-yt-style'));

  // CSS moves masthead below 100vh player & keeps comments visible in scroll mode, hiding #below/#comments only when .h5ve-yt-scroll is off
  const ytCss = env.gm.styles.find(s => s.includes('#masthead-container'));
  assert.ok(ytCss);
  assert.equal(ytCss.includes('top: 100vh !important'), true);
  assert.equal(ytCss.includes('#skip-navigation'), true);
  assert.equal(ytCss.includes('overflow-y: auto !important'), true);
  assert.equal(ytCss.includes('body.gm-fp-body:not(.h5ve-yt-scroll) :is(#masthead-container, ytd-masthead, #secondary, #below'), true);

  // Default switch ON -> clicks ytp-size-button once, sets gm-fp-body/root/h5ve-yt-scroll without locking overflow, clears preload
  assert.equal(sizeClicks, 1);
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-yt-preload'), false);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), true);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-yt-scroll'), true);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), true);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), true);
  assert.equal(env.doc.documentElement.style.overflow, '');

  // Manual toggle exit on same video keeps web fullscreen off and does not fight back on urlchange/timer
  ad.controls.webFullscreen();
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
  ctx.bus.emit('urlchange', env.loc.href);
  await new Promise(r => setTimeout(r, 120));
  assert.equal(ad.isWebFullscreen(), false);

  // Exiting theater mode via YouTube button/hotkey while webFull is active also exits webFullscreen cleanly
  ad.controls.webFullscreen();
  assert.equal(ad.isWebFullscreen(), true);
  sizeBtn.click();
  for (const obs of env.observers) obs.trigger([{ attributeName: 'theater' }]);
  assert.equal(ad.isWebFullscreen(), false);

  // Navigating to non-watch route (e.g. / or /shorts/...) exits webFull cleanly; navigating to another /watch triggers auto-enter again
  ad.controls.webFullscreen();
  assert.equal(ad.isWebFullscreen(), true);
  env.loc.pathname = '/';
  env.loc.search = '';
  env.loc.href = 'https://www.youtube.com/';
  ctx.bus.emit('urlchange', env.loc.href);
  assert.equal(ad.isWebFullscreen(), false);

  env.loc.pathname = '/watch';
  env.loc.search = '?v=nextVideo123';
  env.loc.href = 'https://www.youtube.com/watch?v=nextVideo123';
  ctx.bus.emit('urlchange', env.loc.href);
  await new Promise(r => setTimeout(r, 100));
  assert.equal(ad.isWebFullscreen(), true);

  // SettingsPanel toggle #checkbox-yt-auto-webfs defaults to ON and disables auto-enter when switched OFF
  const panel = new SettingsPanel(ctx, actions);
  panel.open();
  const sw = panel.sidebar.querySelector('#checkbox-yt-auto-webfs');
  assert.ok(sw);
  assert.equal(sw.checked, true);
  sw.checked = false;
  sw.dispatchEvent({ type: 'change', target: sw });
  assert.equal(env.gm.getValue('autoYoutubeWebFullscreen', true), false);

  ad.controls.webFullscreen(); // exit manually
  env.loc.pathname = '/watch';
  env.loc.search = '?v=thirdVideo456';
  env.loc.href = 'https://www.youtube.com/watch?v=thirdVideo456';
  ctx.bus.emit('urlchange', env.loc.href);
  await new Promise(r => setTimeout(r, 100));
  assert.equal(ad.isWebFullscreen(), false);

  // Async theater transition (~80ms) must NEVER click ytp-size-button a second time
  env.gm.setValue('autoYoutubeWebFullscreen', true);
  flexy.removeAttribute('theater');
  const origClick = sizeBtn.click;
  sizeClicks = 0;
  sizeBtn.click = () => {
    sizeClicks++;
    setTimeout(() => { flexy.setAttribute('theater', ''); for (const obs of env.observers) obs.trigger([{ attributeName: 'theater' }]); }, 80);
  };
  env.loc.search = '?v=asyncVideo789';
  env.loc.href = 'https://www.youtube.com/watch?v=asyncVideo789';
  ctx.bus.emit('urlchange', env.loc.href);
  await new Promise(r => setTimeout(r, 160));
  assert.equal(sizeClicks, 1);
  assert.equal(ad.isWebFullscreen(), true);
  sizeBtn.click = origClick;

  // SettingsPanel toggle #checkbox-yt-scroll-webfs toggles scrollable mode independently (live without reload)
  const scrollSw = panel.sidebar.querySelector('#checkbox-yt-scroll-webfs');
  assert.ok(scrollSw);
  assert.equal(scrollSw.checked, true);
  scrollSw.checked = false;
  scrollSw.dispatchEvent({ type: 'change', target: scrollSw });
  assert.equal(env.gm.getValue('youtubeWebFullscreenScroll', true), false);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), false);
  assert.equal(env.doc.documentElement.style.overflow, 'hidden');
  scrollSw.checked = true;
  scrollSw.dispatchEvent({ type: 'change', target: scrollSw });
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), true);
  assert.equal(env.doc.documentElement.style.overflow, '');

  reg.destroy();
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
});

test('youtube: native fullscreen pauses web-fullscreen state without touching theater, restores scroll position & syncs fullscreen variants', async () => {
  const env = createEnv({ href: 'https://www.youtube.com/watch?v=nativeFsVid' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);

  const flexy = env.doc.createElement('ytd-watch-flexy');
  const sizeBtn = env.doc.createElement('button');
  sizeBtn.className = 'ytp-size-button';
  sizeBtn._rect = { left: 0, top: 0, right: 48, bottom: 40, width: 48, height: 40 };
  let sizeClicks = 0;
  sizeBtn.click = () => {
    sizeClicks++;
    if (flexy.hasAttribute('theater')) flexy.removeAttribute('theater');
    else flexy.setAttribute('theater', '');
  };
  flexy.appendChild(sizeBtn);
  env.doc.body.appendChild(flexy);

  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(sizeClicks, 1);
  assert.deepEqual(env.win.scrolledTo, [[0, 0]]);

  const assertWebActive = () => {
    assert.equal(ad.isWebFullscreen(), true);
    assert.equal(env.doc.body.classList.contains('gm-fp-body'), true);
    assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), true);
    assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), true);
    assert.equal(env.doc.documentElement.classList.contains('h5ve-yt-scroll'), true);
    assert.equal(env.doc.documentElement.style.overflow, '');
  };
  const assertWebPaused = () => {
    assert.equal(ad.isWebFullscreen(), false);
    assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
    assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), false);
    assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), false);
    assert.equal(env.doc.documentElement.classList.contains('h5ve-yt-scroll'), false);
    assert.equal(env.doc.documentElement.style.overflow, '');
    assert.equal(flexy.hasAttribute('theater'), true);
    assert.equal(sizeClicks, 1);
  };

  env.win.scrollY = 480;
  env.win.scrolledTo.length = 0;
  env.doc.fullscreenElement = flexy;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assertWebPaused();

  // Exit native fullscreen back to web fullscreen: restore layout but preserve scroll position
  env.doc.fullscreenElement = null;
  env.doc.dispatchEvent({ type: 'webkitfullscreenchange' });
  assertWebActive();
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(sizeClicks, 1);
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 480);

  // Vendor-prefixed fullscreen elements/boolean fallbacks and ytd-app[player-fullscreen] all count as native fullscreen
  for (const prop of ['webkitFullscreenElement', 'mozFullScreenElement', 'msFullscreenElement', 'webkitIsFullScreen', 'mozFullScreen']) {
    const val = prop.endsWith('Element') ? flexy : true;
    env.doc[prop] = val;
    env.doc.dispatchEvent({ type: 'fullscreenchange' });
    assertWebPaused();
    env.doc[prop] = prop.endsWith('Element') ? null : false;
    env.doc.dispatchEvent({ type: 'fullscreenchange' });
    assertWebActive();
  }
  const ytdApp = env.doc.createElement('ytd-app');
  env.doc.body.appendChild(ytdApp);
  ytdApp.setAttribute('player-fullscreen', '');
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assertWebPaused();
  ytdApp.removeAttribute('player-fullscreen');
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assertWebActive();
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 480);

  // Scroll toggle during native fullscreen applies on restore (including overflow hidden when scroll is off)
  env.doc.fullscreenElement = flexy;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assertWebPaused();
  env.gm.setValue('youtubeWebFullscreenScroll', false);
  ctx.bus.emit('youtubeScrollWebFullscreen', false);
  assertWebPaused();
  env.doc.fullscreenElement = null;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), true);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), true);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), false);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-yt-scroll'), false);
  assert.equal(env.doc.documentElement.style.overflow, 'hidden');
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(sizeClicks, 1);
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 480);

  env.gm.setValue('youtubeWebFullscreenScroll', true);
  ctx.bus.emit('youtubeScrollWebFullscreen', true);
  assertWebActive();

  // Manual web-fullscreen toggle during native fullscreen updates intent cleanly without affecting current native state
  env.doc.fullscreenElement = flexy;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assertWebPaused();
  ad.controls.webFullscreen();
  assertWebPaused();
  env.doc.fullscreenElement = null;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), false);

  env.doc.fullscreenElement = flexy;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  ad.controls.webFullscreen();
  assertWebPaused();
  env.doc.fullscreenElement = null;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assertWebActive();
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(sizeClicks, 1);
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 480);

  // Destroy during native fullscreen cleans listeners and layout classes
  env.doc.fullscreenElement = flexy;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assertWebPaused();
  reg.destroy();
  assert.equal((env.doc._listeners.get('fullscreenchange') || []).length, 0);
  assert.equal((env.doc._listeners.get('webkitfullscreenchange') || []).length, 0);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), false);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), false);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-yt-scroll'), false);
  assert.equal(env.doc.documentElement.style.overflow, '');
});


test('youtube: delayed fullscreen sync restores web fullscreen when player-fullscreen attribute lags behind fullscreenchange', async () => {
  const env = createEnv({ href: 'https://www.youtube.com/watch?v=lagAttrVid' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);

  const flexy = env.doc.createElement('ytd-watch-flexy');
  const sizeBtn = env.doc.createElement('button');
  sizeBtn.className = 'ytp-size-button';
  sizeBtn._rect = { left: 0, top: 0, right: 48, bottom: 40, width: 48, height: 40 };
  let sizeClicks = 0;
  sizeBtn.click = () => {
    sizeClicks++;
    if (flexy.hasAttribute('theater')) flexy.removeAttribute('theater');
    else flexy.setAttribute('theater', '');
  };
  flexy.appendChild(sizeBtn);
  env.doc.body.appendChild(flexy);

  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(sizeClicks, 1);

  const ytdApp = env.doc.createElement('ytd-app');
  env.doc.body.appendChild(ytdApp);
  env.win.scrollY = 360;
  env.win.scrolledTo.length = 0;

  // Enter native fullscreen with both fullscreenElement and lagging player-fullscreen attribute
  env.doc.fullscreenElement = flexy;
  ytdApp.setAttribute('player-fullscreen', '');
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), false);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), false);

  // fullscreenElement clears first, but the stale attribute still keeps native fullscreen active
  env.doc.fullscreenElement = null;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);

  // Remove the attribute without another event; delayed fullscreen sync must restore web fullscreen
  ytdApp.removeAttribute('player-fullscreen');
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
  await new Promise(r => setTimeout(r, 180));
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), true);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), true);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), true);
  assert.equal(env.doc.documentElement.classList.contains('h5ve-yt-scroll'), true);
  assert.equal(env.doc.documentElement.style.overflow, '');
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(sizeClicks, 1);
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 360);

  reg.destroy();
});


test('youtube: enabling web fullscreen intent during native fullscreen enters theater once after exit', async () => {
  const env = createEnv({ href: 'https://www.youtube.com/watch?v=toggleNativeVid' });
  env.gm.setValue('autoYoutubeWebFullscreen', false);
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);

  const flexy = env.doc.createElement('ytd-watch-flexy');
  const sizeBtn = env.doc.createElement('button');
  sizeBtn.className = 'ytp-size-button';
  sizeBtn._rect = { left: 0, top: 0, right: 48, bottom: 40, width: 48, height: 40 };
  let sizeClicks = 0;
  sizeBtn.click = () => {
    sizeClicks++;
    if (flexy.hasAttribute('theater')) flexy.removeAttribute('theater');
    else flexy.setAttribute('theater', '');
  };
  flexy.appendChild(sizeBtn);
  env.doc.body.appendChild(flexy);

  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(flexy.hasAttribute('theater'), false);
  assert.equal(sizeClicks, 0);

  env.win.scrollY = 320;
  env.win.scrolledTo.length = 0;
  env.doc.fullscreenElement = flexy;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(sizeClicks, 0);

  // Enable web fullscreen intent while native fullscreen is active: no layout, no theater click yet
  ad.controls.webFullscreen();
  assert.equal(ad.isWebFullscreen(), false);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), false);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), false);
  assert.equal(env.doc.documentElement.style.overflow, '');
  assert.equal(flexy.hasAttribute('theater'), false);
  assert.equal(sizeClicks, 0);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(flexy.hasAttribute('theater'), false);
  assert.equal(sizeClicks, 0);

  // Exiting native fullscreen restores web layout and enters theater exactly once
  env.doc.fullscreenElement = null;
  env.doc.dispatchEvent({ type: 'fullscreenchange' });
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), true);
  assert.equal(env.doc.documentElement.classList.contains('gm-fp-root'), true);
  assert.equal(env.doc.body.classList.contains('h5ve-yt-scroll'), true);
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(sizeClicks, 1);
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 320);
  await new Promise(r => setTimeout(r, 180));
  assert.equal(ad.isWebFullscreen(), true);
  assert.equal(flexy.hasAttribute('theater'), true);
  assert.equal(sizeClicks, 1);
  assert.deepEqual(env.win.scrolledTo, []);
  assert.equal(env.win.scrollY, 320);

  reg.destroy();
});


test('youtube: syncRate syncs non-preset speeds (1.3x), over-max speeds (3x), variable-speed & settings menu UI', async () => {
  const env = createEnv({ href: 'https://www.youtube.com/watch?v=rateSyncTest' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);

  const player = env.doc.createElement('div');
  player.id = 'movie_player';
  player.className = 'html5-video-player';
  let playerRate = 1;
  let menuSpeedContent = null;
  player.getAvailablePlaybackRates = () => [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  player.getPlaybackRate = () => playerRate;
  player.setPlaybackRate = r => {
    playerRate = Math.min(2, Math.max(0.25, Math.round(Number(r) * 20) / 20));
    video.playbackRate = playerRate;
    if (menuSpeedContent) menuSpeedContent.textContent = playerRate === 1 ? '正常' : String(playerRate);
  };

  const video = env.doc.createElement('video');
  video.playbackRate = 1;
  player.appendChild(video);
  env.doc.body.appendChild(player);

  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad.id, 'youtube');
  const session = {
    video,
    shell: player,
    supportsPlaybackRate: () => true,
    setPlaybackRate: (rate) => {
      ad.syncRate(session, rate);
      video.playbackRate = rate;
      video.dispatchEvent({ type: 'ratechange' });
    }
  };
  const cleanup = ad.onVideoChange(session);
  try {

  // Build YouTube settings menu lazily (simulating user opening settings later)
  const settingsMenu = env.doc.createElement('div');
  settingsMenu.className = 'ytp-settings-menu';
  const panelMenu = env.doc.createElement('div');
  panelMenu.className = 'ytp-panel-menu';
  const speedItem = env.doc.createElement('div');
  speedItem.className = 'ytp-menuitem';
  speedItem.setAttribute('role', 'menuitem');
  speedItem.setAttribute('aria-haspopup', 'true');
  const speedIcon = env.doc.createElement('svg');
  const speedPath = env.doc.createElement('path');
  speedPath.setAttribute('d', 'M12 1c1.44 0 2.87.28');
  speedIcon.appendChild(speedPath);
  const speedLbl = env.doc.createElement('div');
  speedLbl.className = 'ytp-menuitem-label';
  speedLbl.textContent = '播放速度';
  menuSpeedContent = env.doc.createElement('div');
  menuSpeedContent.className = 'ytp-menuitem-content';
  menuSpeedContent.textContent = '正常';
  speedItem.appendChild(speedIcon);
  speedItem.appendChild(speedLbl);
  speedItem.appendChild(menuSpeedContent);
  panelMenu.appendChild(speedItem);
  settingsMenu.appendChild(panelMenu);

  const varPanel = env.doc.createElement('div');
  varPanel.className = 'ytp-variable-speed-panel-content';
  const dispWrap = env.doc.createElement('div');
  dispWrap.className = 'ytp-variable-speed-panel-display';
  const dispSpan = env.doc.createElement('span');
  dispSpan.textContent = '1.00x';
  dispWrap.appendChild(dispSpan);
  const sliderTxt = env.doc.createElement('p');
  sliderTxt.className = 'ytp-speedslider-text';
  sliderTxt.textContent = '1.00x';
  const slider = env.doc.createElement('input');
  slider.className = 'ytp-input-slider ytp-speedslider ytp-varispeed-input-slider';
  slider.setAttribute('min', '0.25');
  slider.setAttribute('max', '2');
  const chip2 = env.doc.createElement('button');
  chip2.className = 'ytp-button ytp-variable-speed-panel-preset-button ytp-variable-speed-panel-button';
  chip2.textContent = '2.0';
  const chip3Upsell = env.doc.createElement('button');
  chip3Upsell.className = 'ytp-button ytp-variable-speed-panel-preset-button ytp-variable-speed-panel-button';
  const upsellIcon = env.doc.createElement('div');
  upsellIcon.className = 'ytp-variable-speed-panel-premium-upsell-icon';
  const upsellSpan = env.doc.createElement('span');
  upsellSpan.textContent = '3.0';
  chip3Upsell.appendChild(upsellIcon);
  chip3Upsell.appendChild(upsellSpan);
  varPanel.appendChild(dispWrap);
  varPanel.appendChild(sliderTxt);
  varPanel.appendChild(slider);
  varPanel.appendChild(chip2);
  varPanel.appendChild(chip3Upsell);
  settingsMenu.appendChild(varPanel);

  // First set 3x BEFORE settings menu is attached; then attach settings menu lazily
  session.setPlaybackRate(3);
  assert.equal(playerRate, 2);
  assert.equal(video.playbackRate, 3);
  player.appendChild(settingsMenu);
  for (const obs of env.observers) obs.trigger([{ target: player, type: 'childList' }]);
  assert.equal(menuSpeedContent.textContent, '3');
  assert.equal(dispSpan.textContent, '3.00x');
  assert.equal(sliderTxt.textContent, '3.00x');
  assert.equal(slider.getAttribute('aria-valuetext'), '3.00');

  // Non-preset rate (1.3x) syncs through YouTube player.setPlaybackRate AND settings UI
  session.setPlaybackRate(1.3);
  assert.equal(playerRate, 1.3);
  assert.equal(video.playbackRate, 1.3);
  assert.equal(menuSpeedContent.textContent, '1.3');
  assert.equal(dispSpan.textContent, '1.30x');

  // At 3.0x (where playerRate is clamped at 2), clicking 2.0 preset lowers rate back to 2.0
  session.setPlaybackRate(3);
  assert.equal(video.playbackRate, 3);
  chip2.dispatchEvent({ type: 'click', target: chip2, bubbles: true });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(video.playbackRate, 2);
  assert.equal(menuSpeedContent.textContent, '2');

  // Restoring to 1.0x preserves localized '正常' label
  session.setPlaybackRate(1);
  assert.equal(playerRate, 1);
  assert.equal(menuSpeedContent.textContent, '正常');
  assert.equal(dispSpan.textContent, '1.00x');
  } finally {
    cleanup?.();
    reg.destroy();
  }
});

test('iqiyi adapter: split DOM shell, rate button selector, volume UI/storage sync, webFullscreen/fullscreen/next', () => {
  const lsStore = new Map([['QiyiPlayerVoice', '0'], ['QiyiPlayerMuted', '1']]);
  const env = createEnv({
    href: 'https://www.iqiyi.com/v_o5999g9dp0.html'
  });
  env.win.navigator.userActivation.hasBeenActive = false;
  env.gm.setValue('volumeLevel:iqiyi', 0.35);
  env.win.localStorage = {
    getItem: k => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => { lsStore.set(k, String(v)); },
    removeItem: k => { lsStore.delete(k); }
  };

  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad.id, 'iqiyi');
  assert.equal(actions.getActionIdForKey(38, 'tap'), 'volumeUp');
  assert.equal(actions.getActionIdForKey(40, 'tap'), 'volumeDown');
  // setup() pre-syncs iQIYI localStorage from remembered volume
  assert.equal(lsStore.get('QiyiPlayerVoice'), '0.35');
  assert.equal(lsStore.get('QiyiPlayerMuted'), '0');

  // Skeleton player tree holding real video
  const areaLeft = env.doc.createElement('div');
  areaLeft.id = 'areaLeftContainer';
  const video = env.doc.createElement('video');
  video.className = 'inner-video';
  video.muted = true;
  video.volume = 0;
  areaLeft.appendChild(video);
  env.doc.body.appendChild(areaLeft);

  // Disabled outer video placeholder
  const outerVideo = env.doc.createElement('video');
  outerVideo.className = 'player_outer_video';
  outerVideo.setAttribute('disabled', '');
  env.doc.body.appendChild(outerVideo);
  assert.equal(ad.isIgnoredVideo(outerVideo), true);
  assert.equal(ad.isIgnoredVideo(video), false);

  // Sibling #root > XPlayer_root with #video overlay chrome & #tvg sidebar
  const xroot = env.doc.createElement('div');
  xroot.className = 'XPlayer_root__eWzab';
  const xState = { volume: 0, mute: true, webFull: false, nextCalled: 0 };
  const xCtx = {
    playerCtrl: {
      get volume() { return xState.volume; },
      get mute() { return xState.mute; },
      setVolume(v) {
        xState.volume = v;
        if (v > 0) { xState.mute = false; video.muted = false; } // Mirrors real iQIYI setVolume() side effect
      },
      setMute(m) { xState.mute = m; }
    },
    uiCtrl: {
      isVideoFull: () => xState.webFull,
      videoFull: next => { xState.webFull = !!next; }
    },
    videoCtrl: {
      next: () => { xState.nextCalled++; }
    }
  };
  xroot.__reactFiber$test = { memoizedProps: { value: xCtx } };

  const xVideoOverlay = env.doc.createElement('div');
  xVideoOverlay.id = 'video';
  const bottomBar = env.doc.createElement('div');
  bottomBar.className = 'XPlayer_bottom__xzRnb';
  const danmu = env.doc.createElement('div');
  danmu.className = 'danmaku-item';

  // Subtitle button comes BEFORE speed button in DOM order
  const subBtn = env.doc.createElement('div');
  subBtn.className = 'playerButtons_txtBtn__3p85H';
  subBtn.setAttribute('data-ai-entity', '字幕按钮');
  const subText = env.doc.createElement('span');
  subText.id = 'text';
  subText.textContent = '字幕';
  subBtn.appendChild(subText);

  const speedWrap = env.doc.createElement('div');
  speedWrap.setAttribute('data-xplayer-control-key', 'speed');
  const speedBtn = env.doc.createElement('div');
  speedBtn.className = 'playerButtons_txtBtn__3p85H';
  speedBtn.setAttribute('data-ai-entity', '倍速按钮');
  const speedText = env.doc.createElement('span');
  speedText.id = 'text';
  speedText.textContent = '倍速';
  speedBtn.appendChild(speedText);
  speedWrap.appendChild(speedBtn);

  const nextWrap = env.doc.createElement('div');
  nextWrap.setAttribute('data-xplayer-control-key', 'next');
  const nextBtn = env.doc.createElement('div');
  nextBtn.className = 'playerButtons_playNext__-yjDA';
  nextBtn.click = () => { xState.nextCalled++; };
  nextWrap.appendChild(nextBtn);

  const tvg = env.doc.createElement('div');
  tvg.id = 'tvg';
  const tvgItem = env.doc.createElement('div');
  tvg.appendChild(tvgItem);

  bottomBar.appendChild(subBtn);
  bottomBar.appendChild(speedWrap);
  bottomBar.appendChild(nextWrap);
  xVideoOverlay.appendChild(danmu);
  xVideoOverlay.appendChild(bottomBar);
  xroot.appendChild(xVideoOverlay);
  xroot.appendChild(tvg);
  env.doc.body.appendChild(xroot);

  const session = new PlayerSession(ctx, video, ad);
  assert.equal(session.shell.id, 'areaLeftContainer');
  assert.ok(ad.getControlScopes().some(el => el.id === 'video'));
  assert.equal(session.isEventInPlayer({ target: danmu }), true);
  assert.equal(session.isEventInPlayer({ target: tvgItem }), false);

  // Cold-load muted autoplay without user activation preserves muted=true (never triggers Chrome autoplay pause)
  // while restoring volume level; after user activation, unmutes and syncs playerCtrl (0..100) + localStorage
  session.applyRememberedVolume();
  assert.equal(video.muted, true);
  assert.equal(video.volume, 0.35);

  session.userActivated = true;
  session.applyRememberedVolume();
  assert.equal(video.muted, false);
  assert.equal(video.volume, 0.35);
  assert.equal(xState.volume, 35);
  assert.equal(xState.mute, false);
  assert.equal(lsStore.get('QiyiPlayerVoice'), '0.35');
  assert.equal(lsStore.get('QiyiPlayerMuted'), '0');

  session.setVolume(0.6, { persist: true, showTip: false });
  assert.equal(xState.volume, 60);
  assert.equal(lsStore.get('QiyiPlayerVoice'), '0.6');
  session.toggleMute();
  assert.equal(xState.mute, true);
  assert.equal(lsStore.get('QiyiPlayerMuted'), '1');

  // Rate updates only 倍速按钮, never 字幕按钮
  session.setPlaybackRate(1.5, '', { persist: false });
  assert.equal(speedText.textContent, '1.5X');
  assert.equal(subText.textContent, '字幕');
  session.setPlaybackRate(1, '', { persist: false });
  assert.equal(speedText.textContent, '倍速');
  assert.equal(subText.textContent, '字幕');

  // Web fullscreen toggle + exit via uiCtrl
  assert.equal(session.isWebFullscreen(), false);
  session.toggleWebFullscreen();
  assert.equal(xState.webFull, true);
  assert.equal(session.isWebFullscreen(), true);
  session.exitFullscreenOrWebFullscreen();
  assert.equal(xState.webFull, false);
  assert.equal(session.isWebFullscreen(), false);

  // Fullscreen fallback fullscreens document.body (keeping #root controls visible) & exits cleanly
  let fsRequestedOn = null;
  let fsExited = 0;
  env.doc.body.requestFullscreen = () => { fsRequestedOn = env.doc.body; env.doc.fullscreenElement = env.doc.body; };
  env.doc.exitFullscreen = () => { fsExited++; env.doc.fullscreenElement = null; };
  session.toggleFullscreen();
  assert.equal(fsRequestedOn, env.doc.body);
  session.exitFullscreenOrWebFullscreen();
  assert.equal(fsExited, 1);

  // Next episode triggers playNext control
  session.playNext();
  assert.equal(xState.nextCalled, 1);

  session.destroy();
  reg.destroy();
});

test('youku adapter: left-hold speed on playerMouseWheel/message-layer, custom/preset rate UI, vertical volume & mute sync, fullscreen/webFullscreen/next & ad guard', () => {
  const env = createEnv({ href: 'https://v.youku.com/v_show/id_XNTk3MzA5NzgzMg==.html' });
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const reg = new AdapterRegistry(ctx, actions);
  const ad = reg.apply();
  assert.equal(ad?.id, 'youku');

  const yk = env.doc.createElement('div');
  yk.id = 'ykPlayer';
  yk.className = 'youku-player';
  yk._rect = { left: 40, top: 76, width: 960, height: 540, right: 1000, bottom: 616 };

  const videoLayer = env.doc.createElement('div');
  videoLayer.className = 'video-layer';
  videoLayer._rect = { left: 40, top: 76, width: 960, height: 540, right: 1000, bottom: 616 };
  const video = env.doc.createElement('video');
  video.src = 'blob:https://v.youku.com/main-stream';
  video.playbackRate = 1;
  video.volume = 0.2;
  video.muted = false;
  video._rect = { left: 40, top: 76, width: 960, height: 540, right: 1000, bottom: 616 };
  videoLayer.appendChild(video);

  const dash = env.doc.createElement('dashboard');
  dash.id = 'youku-dashboard';
  dash.className = 'kui-dashboard-0';
  dash._rect = { left: 40, top: 76, width: 960, height: 540, right: 1000, bottom: 616 };

  const wheel = env.doc.createElement('div');
  wheel.id = 'playerMouseWheel';
  wheel.className = 'kui-dashboard-display-panel';
  wheel._rect = { left: 40, top: 76, width: 960, height: 480, right: 1000, bottom: 556 };

  const msgLayer = env.doc.createElement('message-layer');
  msgLayer.className = 'kui-message-layer-0';
  msgLayer._rect = { left: 40, top: 120, width: 320, height: 420, right: 360, bottom: 540 };
  const msgInfo = env.doc.createElement('div');
  msgInfo.className = 'kui-message-information';
  msgInfo._rect = { left: 64, top: 120, width: 296, height: 420, right: 360, bottom: 540 };
  const msgItem = env.doc.createElement('div');
  msgItem.className = 'kui-message-information-item';
  msgItem._rect = { left: 64, top: 120, width: 260, height: 32, right: 324, bottom: 152 };
  msgInfo.appendChild(msgItem);
  msgLayer.appendChild(msgInfo);

  const panel = env.doc.createElement('div');
  panel.className = 'kui-dashboard-dashboard-panel';
  panel._rect = { left: 40, top: 556, width: 960, height: 60, right: 1000, bottom: 616 };

  const playRate = env.doc.createElement('play-rate');
  playRate.className = 'dashboard-control kui-rate-control-0';
  const rateLabel = env.doc.createElement('span');
  rateLabel.className = 'control-label';
  rateLabel.textContent = '1.0X';
  const item1 = env.doc.createElement('div');
  item1.className = 'control-item active';
  item1.setAttribute('data-val', '1');
  item1.dataset.val = '1';
  item1.textContent = '1.0X';
  const item15 = env.doc.createElement('div');
  item15.className = 'control-item';
  item15.setAttribute('data-val', '1.5');
  item15.dataset.val = '1.5';
  item15.textContent = '1.5X';
  playRate.appendChild(rateLabel);
  playRate.appendChild(item1);
  playRate.appendChild(item15);

  const volCtrl = env.doc.createElement('volume-control');
  volCtrl.className = 'kui-volume-control-0';
  const volSlider = env.doc.createElement('div');
  volSlider.className = 'kui-volumecontrol-control-volume-slider';
  volSlider._rect = { left: 1100, top: 520, width: 4, height: 136, right: 1104, bottom: 656 };
  const volCur = env.doc.createElement('div');
  volCur.className = 'kui-volumecontrol-control-volume-current';
  volCur._rect = { left: 1100, top: 600, width: 4, height: 27, right: 1104, bottom: 627 };
  const volThumb = env.doc.createElement('div');
  volThumb.className = 'kui-volumecontrol-input-range-thumb';
  const volTip = env.doc.createElement('div');
  volTip.id = 'volume-tip';
  volTip.className = 'kui-volumecontrol-volume-tip';
  volSlider.appendChild(volCur);
  volSlider.appendChild(volThumb);
  volCtrl.appendChild(volSlider);
  volCtrl.appendChild(volTip);

  panel.appendChild(playRate);
  panel.appendChild(volCtrl);
  dash.appendChild(wheel);
  dash.appendChild(msgLayer);
  dash.appendChild(panel);
  yk.appendChild(videoLayer);
  yk.appendChild(dash);

  const adLayer = env.doc.createElement('div');
  adLayer.id = 'youku-advertise';
  adLayer.className = 'youku-advertise-layer';
  adLayer._rect = { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  const adVideo = env.doc.createElement('video');
  adLayer.appendChild(adVideo);
  yk.appendChild(adLayer);
  env.doc.body.appendChild(yk);

  const kuiState = {
    mediaRate: 1,
    rateList: [{ name: '1.5X', rate: 1.5 }, { name: '1.0X', rate: 1 }],
    currentRate: null,
    player: { volume: 20, muted: false, webfullscreen: false },
    webFullCalls: [],
    fsEnter: 0,
    fsExit: 0,
    nextCalled: 0,
    adPlaying: false
  };
  const rateCom = {
    name: 'dashboard.rate-control',
    setState: next => { if (next?.currentRate) kuiState.currentRate = next.currentRate; }
  };
  yk.__reactFiber$yk = {
    memoizedProps: {
      videoPlayer: {
        webFullscreen: val => { kuiState.webFullCalls.push(!!val); kuiState.player.webfullscreen = !!val; },
        enterFullscreen: () => { kuiState.fsEnter++; env.doc.fullscreenElement = yk; },
        exitFullscreen: () => { kuiState.fsExit++; env.doc.fullscreenElement = null; },
        _player: {
          get adPlaying() { return kuiState.adPlaying; },
          playNext: () => { kuiState.nextCalled++; },
          ui: {
            ui: {
              components: { 0: { childComponents: { 0: rateCom } } },
              concept: {
                get media() { return { rate: kuiState.mediaRate, rateList: kuiState.rateList }; },
                set media(v) { if (v && v.rate !== undefined) kuiState.mediaRate = v.rate; },
                get player() { return kuiState.player; },
                set player(v) { Object.assign(kuiState.player, v || {}); }
              }
            }
          }
        }
      }
    }
  };

  assert.equal(ad.isIgnoredVideo(adVideo), true);
  assert.equal(ad.isIgnoredVideo(video), false);

  const session = new PlayerSession(ctx, video, ad);
  ctx.currentSession = session;
  const hotkeys = new HotkeyManager(ctx, actions, () => session);
  const mouse = new MouseHotkeyManager(hotkeys);

  // Gesture surfaces inside #youku-dashboard (#playerMouseWheel & empty .kui-message-information) allow left hold/click;
  // bottom bar (.kui-dashboard-dashboard-panel) and toast items (.kui-message-information-item) remain controls.
  assert.equal(mouse.isControlTarget({ target: wheel, clientX: 600, clientY: 300 }), false);
  assert.equal(mouse.isControlTarget({ target: msgInfo, clientX: 120, clientY: 300 }), false);
  assert.equal(mouse.isControlTarget({ target: msgItem, clientX: 120, clientY: 75 }), true);
  assert.equal(mouse.isControlTarget({ target: playRate, clientX: 900, clientY: 690 }), true);

  // When an ad is playing, left-click takeover is disabled
  kuiState.adPlaying = true;
  assert.equal(mouse.startGesture({ type: 'pointerdown', button: 0, clientX: 600, clientY: 300, target: wheel, isTrusted: true }), null);
  kuiState.adPlaying = false;

  // Custom & preset playback rate syncs play-rate label, active item, and KUI state
  session.setPlaybackRate(1.1, '', { persist: false });
  assert.equal(rateLabel.textContent, '1.1X');
  assert.equal(kuiState.mediaRate, 1.1);
  assert.equal(kuiState.currentRate?.name, '1.1X');
  assert.equal(item1.classList.contains('active'), false);
  assert.equal(item15.classList.contains('active'), false);

  session.setPlaybackRate(1.5, '', { persist: false });
  assert.equal(rateLabel.textContent, '1.5X');
  assert.equal(item15.classList.contains('active'), true);

  session.setPlaybackRate(1, '', { persist: false });
  assert.equal(rateLabel.textContent, '1.0X');
  assert.equal(item1.classList.contains('active'), true);

  // Volume updates vertical height without clobbering 4px width, plus thumb, tip & KUI mute state
  session.setVolume(0.45, { persist: false, showTip: false });
  assert.equal(volCur.style.height, '45%');
  assert.equal(volCur.style.width || '', '');
  assert.equal(volThumb.style.bottom, '45%');
  assert.equal(volTip.textContent, '45%');
  assert.equal(kuiState.player.volume, 45);
  assert.equal(kuiState.player.muted, false);

  session.toggleMute();
  assert.equal(kuiState.player.muted, true);
  assert.equal(volCur.style.height, '0%');
  assert.equal(volTip.textContent, '0%');

  session.toggleMute();
  assert.equal(kuiState.player.muted, false);
  assert.equal(volCur.style.height, '45%');
  assert.equal(volTip.textContent, '45%');

  // Web fullscreen, fullscreen & next controls delegate to Youku player APIs cleanly
  assert.equal(session.isWebFullscreen(), false);
  session.toggleWebFullscreen();
  assert.deepEqual(kuiState.webFullCalls, [true]);
  assert.equal(session.isWebFullscreen(), true);
  session.exitFullscreenOrWebFullscreen();
  assert.deepEqual(kuiState.webFullCalls, [true, false]);
  assert.equal(session.isWebFullscreen(), false);

  session.toggleFullscreen();
  assert.equal(kuiState.fsEnter, 1);
  session.exitFullscreenOrWebFullscreen();
  assert.equal(kuiState.fsExit, 1);

  session.playNext();
  assert.equal(kuiState.nextCalled, 1);

  session.destroy();
  reg.destroy();
});

test('tiktok: full For You feed and Explore modal/grid support plus CSS transform rotation preservation', () => {
  // A. For You feed with anchored chrome host, collapsed xgplayer-container, DivMediaCardOverlay & CSS transform centering
  {
    const env = createEnv({ href: 'https://www.tiktok.com/foryou' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'tiktok');

    const col = env.doc.createElement('div');
    col.setAttribute('data-e2e', 'anchoring-player-column');
    const colList = env.doc.createElement('div');
    colList.id = 'column-list-container';
    const article = env.doc.createElement('article');
    article.setAttribute('data-scroll-index', '0');
    const sec = env.doc.createElement('section');
    sec.setAttribute('data-e2e', 'feed-video');
    sec.setAttribute('aria-label', '全屏观看');
    sec._rect = { left: 0, top: 0, width: 1280, height: 900, right: 1280, bottom: 900 };

    const wrapper = env.doc.createElement('div');
    wrapper.setAttribute('class', 'css-wrapper--DivBasicPlayerWrapper');
    wrapper._rect = { left: 0, top: 0, width: 1280, height: 900, right: 1280, bottom: 900 };
    const xg = env.doc.createElement('div');
    xg.setAttribute('class', 'xgplayer-container tiktok-web-player');
    xg._rect = { left: 0, top: 450, width: 1280, height: 0, right: 1280, bottom: 450 }; // Collapsed 0px!
    const vHost = env.doc.createElement('div');
    vHost._rect = { left: 0, top: 450, width: 1280, height: 0, right: 1280, bottom: 450 };

    const srWrap = env.doc.createElement('tt-vod-sr-wrap');
    srWrap._rect = { left: 0, top: 0, width: 1280, height: 900, right: 1280, bottom: 900 };
    const srCanvas = env.doc.createElement('canvas');
    srCanvas._rect = { left: 390, top: 0, width: 500, height: 900, right: 890, bottom: 900 };
    srCanvas._computed = { transform: 'matrix(1, 0, 0, 1, -250, -450)' };
    srWrap.appendChild(srCanvas);

    const video = env.doc.createElement('video');
    video.readyState = 4;
    video.src = 'blob:https://www.tiktok.com/feed0';
    video.currentTime = 1;
    video.volume = 0.2;
    video.muted = true;
    video.paused = false;
    video.playbackRate = 1;
    video._rect = { left: 390, top: 0, width: 500, height: 900, right: 890, bottom: 900 };
    video._computed = { opacity: '0', transform: 'matrix(1, 0, 0, 1, -250, -450)' };

    // Preloaded offscreen next card with opacity: 1 should NOT steal active session from SR active video 0
    const nextArticle = env.doc.createElement('article');
    nextArticle.setAttribute('data-scroll-index', '1');
    const nextVideo = env.doc.createElement('video');
    nextVideo.readyState = 4;
    nextVideo.src = 'blob:https://www.tiktok.com/feed1';
    nextVideo.paused = true;
    nextVideo._rect = { left: 0, top: 880, width: 1280, height: 20, right: 1280, bottom: 900 };
    nextVideo._computed = { opacity: '1' };
    nextArticle.appendChild(nextVideo);

    const cardOverlay = env.doc.createElement('div');
    cardOverlay.setAttribute('class', 'css-overlay--DivMediaCardOverlay');
    cardOverlay._rect = { left: 0, top: 0, width: 1280, height: 900, right: 1280, bottom: 900 };
    cardOverlay._computed = { cursor: 'pointer' };

    vHost.appendChild(video);
    vHost.appendChild(srWrap);
    xg.appendChild(vHost);
    wrapper.appendChild(xg);
    wrapper.appendChild(cardOverlay);
    sec.appendChild(wrapper);
    article.appendChild(sec);
    colList.appendChild(article);
    colList.appendChild(nextArticle);

    // Sibling chrome host + scroll controls under anchoring-player-column
    const chromeHost = env.doc.createElement('div');
    chromeHost.setAttribute('data-e2e', 'anchoring-chrome-host');
    const playbackChrome = env.doc.createElement('div');
    playbackChrome.setAttribute('data-e2e', 'anchoring-playback-chrome');
    const playBtn = env.doc.createElement('button');
    playBtn.setAttribute('data-e2e', 'anchoring-playback-control-play');
    const speedWrap = env.doc.createElement('div');
    speedWrap.setAttribute('data-e2e', 'cinema-playback-control-speed');
    const speedBtn = env.doc.createElement('button');
    speedWrap.appendChild(speedBtn);
    const volWrap = env.doc.createElement('div');
    volWrap.setAttribute('data-e2e', 'cinema-playback-control-volume');
    const volBtn = env.doc.createElement('button');
    volWrap.appendChild(volBtn);

    const scrollCtrls = env.doc.createElement('div');
    scrollCtrls.setAttribute('data-e2e', 'anchoring-scroll-controls');
    const nextBtn = env.doc.createElement('button');
    nextBtn.setAttribute('data-e2e', 'feed-navigation-next');

    playbackChrome.appendChild(playBtn);
    playbackChrome.appendChild(speedWrap);
    playbackChrome.appendChild(volWrap);
    chromeHost.appendChild(playbackChrome);
    scrollCtrls.appendChild(nextBtn);
    col.appendChild(colList);
    col.appendChild(chromeHost);
    col.appendChild(scrollCtrls);
    env.doc.body.appendChild(col);

    // Attach deep (>10 levels from video) basic player state & chrome callbacks
    const playerState = { volume: 0.2, mute: true };
    const chromeCalls = { rates: [], volumes: [], muteToggles: 0 };
    const basicApi = {
      getStaticBasicPlayerState: () => ({ ...playerState }),
      setVolume: v => { playerState.volume = v; },
      setMute: m => { playerState.mute = m; }
    };
    col.__reactFiber$t = { memoizedState: { memoizedState: [basicApi], next: null }, return: null };
    const chromeProps = {
      playbackRate: 1,
      volume: 0.2,
      isMuted: true,
      onPlaybackRateChange: r => { chromeProps.playbackRate = r; chromeCalls.rates.push(r); },
      onVolumeChange: v => { chromeProps.volume = v; chromeCalls.volumes.push(v); },
      onToggleMute: () => { chromeProps.isMuted = !chromeProps.isMuted; chromeCalls.muteToggles++; },
      onTogglePlay: () => {}
    };
    speedWrap.__reactFiber$t = { return: { memoizedProps: chromeProps, return: null } };

    const vreg = new VideoRegistry(ctx);
    assert.ok(vreg.findActiveVideo() === video);

    const session = new PlayerSession(ctx, video, ad);
    try {
      assert.ok(session.shell === wrapper); // Skips 0px-high xgplayer-container

      // Controls: play & next use sibling chrome controls inside anchoring-player-column
      assert.equal(ad.controls.play(session), true);
      assert.equal(playBtn.clicked, 1);
      assert.equal(ad.controls.next(session), true);
      assert.equal(nextBtn.clicked, 1);

      // Speed & hold-speed syncs TikTok React playbackRate UI cleanly
      session.setPlaybackRate(1.3, '', { persist: false });
      assert.equal(chromeProps.playbackRate, 1.3);
      assert.equal(video.playbackRate, 1.3);

      // Volume & mute syncs BOTH deep column API and chrome controls
      session.setVolume(0.55, { unmute: true, persist: false });
      assert.equal(playerState.volume, 0.55);
      assert.equal(playerState.mute, false);
      assert.equal(chromeProps.volume, 0.55);
      assert.equal(chromeProps.isMuted, false);
      session.toggleMute();
      assert.equal(playerState.mute, true);
      assert.equal(chromeProps.isMuted, true);

      // Fullscreen skips <section aria-label="全屏观看"> and calls native session.fullScreen
      let fsReq = 0;
      wrapper.requestFullscreen = async () => { fsReq++; };
      assert.equal(ad.controls.fullscreen(session), true);
      assert.equal(fsReq, 1);

      // Mouse gestures recognize DivMediaCardOverlay as clickable surface, ignoring chrome bars
      const hk = new HotkeyManager(ctx, actions, () => session);
      const mouse = hk.mouse;
      assert.equal(mouse.isControlTarget({ target: cardOverlay, clientX: 640, clientY: 450, button: 0, composedPath: () => [cardOverlay, wrapper, sec] }), false);
      assert.equal(mouse.isControlTarget({ target: speedBtn, clientX: 900, clientY: 880, button: 0, composedPath: () => [speedBtn, speedWrap, playbackChrome] }), true);

      // Rotation preserves stylesheet computed transform matrix AND mirrors rotation to tt-vod-sr-wrap canvas
      session.rotateVideo(90);
      assert.ok(video.style.transform.startsWith('matrix(1, 0, 0, 1, -250, -450) '));
      assert.ok(video.style.transform.includes('rotate(90deg)'));
      assert.ok(srCanvas.style.transform.startsWith('matrix(1, 0, 0, 1, -250, -450) '));
      assert.ok(srCanvas.style.transform.includes('rotate(90deg)'));
      assert.equal(srWrap.style.overflow, 'visible');
      session.rotateVideo(270);
      assert.equal(video.style.transform, '');
      assert.equal(srCanvas.style.transform, '');
    } finally {
      session.destroy();
      reg.destroy();
    }
  }

  // B. Explore hero preview preserves card-open click; Explore modal ([data-e2e="browse-video"]) gets full controls
  {
    const env = createEnv({ href: 'https://www.tiktok.com/explore' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();

    const heroPreview = env.doc.createElement('div');
    heroPreview.setAttribute('data-e2e', 'explore-hero-preview');
    const heroVideo = env.doc.createElement('video');
    heroVideo.src = 'blob:https://www.tiktok.com/hero0';
    heroVideo.readyState = 4;
    heroPreview.appendChild(heroVideo);
    env.doc.body.appendChild(heroPreview);
    const heroSession = new PlayerSession(ctx, heroVideo, ad);
    assert.ok(heroSession.shell === heroPreview);
    assert.equal(ad.shouldTakeOverLeftClick({ target: heroVideo }, heroSession), false);
    heroSession.destroy();

    const dlg = env.doc.createElement('div');
    dlg.setAttribute('role', 'dialog');
    const bv = env.doc.createElement('div');
    bv.setAttribute('data-e2e', 'browse-video');
    bv._rect = { left: 0, top: 0, width: 1000, height: 800, right: 1000, bottom: 800 };
    const xg = env.doc.createElement('div');
    xg.setAttribute('class', 'xgplayer-container tiktok-web-player');
    xg._rect = { left: 0, top: 400, width: 1000, height: 0, right: 1000, bottom: 400 };
    const bvVideo = env.doc.createElement('video');
    bvVideo.src = 'blob:https://www.tiktok.com/browse0';
    bvVideo.readyState = 4;
    bvVideo.muted = false;
    bvVideo._rect = { left: 0, top: 0, width: 1000, height: 800, right: 1000, bottom: 800 };
    const arrowNext = env.doc.createElement('button');
    arrowNext.setAttribute('data-e2e', 'arrow-right');
    const soundBtn = env.doc.createElement('button');
    soundBtn.setAttribute('data-e2e', 'browse-sound');
    const exploreState = { volume: 0.1, mute: true, sliderVal: 0.1, sndClicks: 0 };
    const volSlider = env.doc.createElement('div');
    volSlider.setAttribute('role', 'slider');
    volSlider.setAttribute('aria-label', 'volume-progress');
    const modalVolApi = {
      getStaticBasicPlayerState: () => ({ volume: exploreState.volume, mute: exploreState.mute }),
      setVolume: val => { exploreState.volume = val; },
      setMute: m => { exploreState.mute = m; }
    };
    volSlider.__reactFiber$m = {
      return: {
        memoizedState: {
          memoizedState: [modalVolApi],
          next: { memoizedState: 0.1, queue: { dispatch: val => { exploreState.sliderVal = val; } }, next: null }
        },
        return: null
      }
    };
    soundBtn.__reactProps$m = {
      onClick: () => {
        exploreState.sndClicks++;
        exploreState.mute = !exploreState.mute;
      }
    };

    xg.appendChild(bvVideo);
    bv.appendChild(xg);
    dlg.appendChild(bv);
    dlg.appendChild(arrowNext);
    dlg.appendChild(volSlider);
    dlg.appendChild(soundBtn);
    env.doc.body.appendChild(dlg);

    const bvSession = new PlayerSession(ctx, bvVideo, ad);
    try {
      assert.ok(bvSession.shell === bv);
      assert.equal(ad.shouldTakeOverLeftClick({ target: bvVideo }, bvSession), true);
      assert.equal(ad.controls.next(bvSession), true);
      assert.equal(arrowNext.clicked, 1);

      bvSession.setVolume(0.72, { unmute: true, persist: false });
      assert.equal(exploreState.volume, 0.72);
      assert.equal(exploreState.sliderVal, 0.72);
      assert.equal(exploreState.mute, false);
      assert.equal(exploreState.sndClicks, 1);

      bvSession.toggleMute();
      assert.equal(exploreState.mute, true);
      assert.equal(exploreState.sndClicks, 2);

      // Web fullscreen expands browse-video via FullPage fixedMode without turning dialog into relative zTop
      assert.equal(ad.controls.webFullscreen(bvSession, ctx), true);
      assert.equal(bvSession.isWebFullscreen(), true);
      assert.equal(dlg.classList.contains('h5ve-fixed-ancestor'), true);
      assert.equal(dlg.classList.contains('gm-fp-zTop'), false);
      bvSession.exitFullscreenOrWebFullscreen();
      assert.equal(bvSession.isWebFullscreen(), false);
    } finally {
      bvSession.destroy();
      reg.destroy();
    }
  }
});

test('douyin adapter: handles Recommend, Jingxuan grid/modal, Series modal, XGPlayer React/fiber APIs, and portrait rotation', () => {
  // A. Recommend feed (?recommend=1): ignored previews, basePlayerContainer wrapper, XGPlayer sync & controls
  {
    const env = createEnv({ href: 'https://www.douyin.com/?recommend=1' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    reg.apply();
    const vids = new VideoRegistry(ctx);

    const routeWrap = env.doc.createElement('div');
    routeWrap.setAttribute('class', 'parent-route-container');
    routeWrap._rect = { left: 0, top: 0, width: 1280, height: 800, right: 1280, bottom: 800 };

    const slidelist = env.doc.createElement('div');
    slidelist.id = 'slidelist';
    slidelist.setAttribute('class', 'slidelist recommend-slidelist');
    slidelist._rect = { left: 160, top: 56, width: 1120, height: 744, right: 1280, bottom: 800 };

    const activeSlide = env.doc.createElement('div');
    activeSlide.id = 'sliderVideo';
    activeSlide.setAttribute('data-e2e', 'feed-active-video');
    activeSlide._rect = { left: 160, top: 56, width: 1120, height: 744, right: 1280, bottom: 800 };

    const basePlayer = env.doc.createElement('div');
    basePlayer.setAttribute('class', 'basePlayerContainer');
    basePlayer._rect = { left: 160, top: 56, width: 1120, height: 744, right: 1280, bottom: 800 };

    const xgEl = env.doc.createElement('div');
    xgEl.setAttribute('class', 'xgplayer xgplayer-pc xgplayer-playing');
    xgEl._rect = { left: 160, top: 56, width: 1120, height: 744, right: 1280, bottom: 800 };

    const xgVideoContainer = env.doc.createElement('xg-video-container');
    xgVideoContainer._rect = { left: 160, top: 56, width: 1120, height: 700, right: 1280, bottom: 756 };

    const video = env.doc.createElement('video');
    video.readyState = 4;
    video.src = 'blob:https://www.douyin.com/rec0';
    video.paused = false;
    video.volume = 0.1;
    video.muted = true;
    video._rect = { left: 160, top: 56, width: 1120, height: 700, right: 1280, bottom: 756 };

    // Controls inside xgEl
    const controlsBar = env.doc.createElement('xg-controls');
    controlsBar.setAttribute('class', 'xgplayer-controls');
    controlsBar._rect = { left: 160, top: 756, width: 1120, height: 44, right: 1280, bottom: 800 };

    const rateLabel = env.doc.createElement('div');
    rateLabel.setAttribute('class', 'xgplayer-setting-playbackRatio');
    rateLabel.textContent = '倍速';

    const volWrap = env.doc.createElement('xg-icon');
    volWrap.setAttribute('class', 'xgplayer-volume');
    volWrap.setAttribute('data-state', 'mute');
    const volDrag = env.doc.createElement('xg-drag');
    volDrag.setAttribute('class', 'xgplayer-drag');
    const volText = env.doc.createElement('div');
    volText.setAttribute('class', 'xgplayer-value-label');
    volText.textContent = '0';
    volWrap.appendChild(volDrag);
    volWrap.appendChild(volText);

    const soundGuide = env.doc.createElement('xg-icon');
    soundGuide.setAttribute('class', 'xgplayer-sound-guide');

    let pageFsClicks = 0;
    const pageFsHost = env.doc.createElement('xg-icon');
    pageFsHost.setAttribute('data-e2e', 'xgplayer-page-full-screen');
    pageFsHost.setAttribute('class', 'xgplayer-page-full-screen');
    pageFsHost.setAttribute('data-state', 'normal');
    const pageFsIcon = env.doc.createElement('div');
    pageFsIcon.setAttribute('class', 'xgplayer-icon');
    pageFsIcon.__reactProps$dy = {
      onClick: () => {
        pageFsClicks += 1;
        const next = pageFsHost.getAttribute('data-state') !== 'full';
        pageFsHost.setAttribute('data-state', next ? 'full' : 'normal');
        if (next) slidelist.setAttribute('class', 'slidelist recommend-slidelist isCssFullScreen');
        else slidelist.setAttribute('class', 'slidelist recommend-slidelist');
      }
    };
    pageFsHost.appendChild(pageFsIcon);

    let fsClicks = 0;
    const fsHost = env.doc.createElement('xg-icon');
    fsHost.setAttribute('class', 'xgplayer-fullscreen');
    const fsIcon = env.doc.createElement('div');
    fsIcon.setAttribute('class', 'xgplayer-icon');
    fsIcon.click = () => { fsClicks += 1; };
    fsHost.appendChild(fsIcon);

    controlsBar.appendChild(rateLabel);
    controlsBar.appendChild(volWrap);
    controlsBar.appendChild(soundGuide);
    controlsBar.appendChild(pageFsHost);
    controlsBar.appendChild(fsHost);

    // Interactive right-side chrome inside activeSlide
    const diggBtn = env.doc.createElement('div');
    diggBtn.setAttribute('data-e2e', 'video-player-digg');
    diggBtn._rect = { left: 1200, top: 400, width: 60, height: 80, right: 1260, bottom: 480 };

    // Out-of-slide Recommend Next button
    const outNext = env.doc.createElement('div');
    outNext.setAttribute('data-e2e', 'video-switch-next-arrow');
    outNext.setAttribute('class', 'xgplayer-playswitch-next');

    // Ignored live preview & pre-create dummy videos
    const liveWrap = env.doc.createElement('div');
    liveWrap.setAttribute('data-e2e', 'feed-live');
    liveWrap.setAttribute('class', 'LivePlayer_Preview');
    const liveVideo = env.doc.createElement('video');
    liveVideo.readyState = 4;
    liveVideo._rect = { left: 1000, top: 100, width: 200, height: 300, right: 1200, bottom: 400 };
    liveWrap.appendChild(liveVideo);

    const preWrap = env.doc.createElement('div');
    preWrap.setAttribute('class', '__pre_create_player__');
    const preVideo = env.doc.createElement('video');
    preVideo.readyState = 4;
    preWrap.appendChild(preVideo);

    let pipSwitched = 0;
    let nextFuncCalls = 0;
    const fakePlayer = {
      videoConfig: {},
      video,
      paused: false,
      volume: 0.1,
      muted: true,
      config: { defaultPlaybackRate: 1 },
      play: () => { fakePlayer.paused = false; video.paused = false; },
      pause: () => { fakePlayer.paused = true; video.paused = true; },
      plugins: {
        playbacksettingplugin: { config: { disable: false, loginBlock: true, playBackRatio: 1 } },
        volume: {},
        pip: { config: { disable: false }, switchPIP: () => { pipSwitched += 1; return true; } }
      }
    };
    basePlayer.__reactFiber$dy = {
      memoizedProps: {},
      memoizedState: null,
      return: {
        memoizedProps: { playNextFunc: () => { nextFuncCalls += 1; } },
        memoizedState: { memoizedState: fakePlayer, next: null },
        return: null
      }
    };

    xgVideoContainer.appendChild(video);
    xgEl.appendChild(xgVideoContainer);
    xgEl.appendChild(controlsBar);
    basePlayer.appendChild(xgEl);
    activeSlide.appendChild(basePlayer);
    activeSlide.appendChild(diggBtn);
    slidelist.appendChild(activeSlide);
    routeWrap.appendChild(slidelist);
    routeWrap.appendChild(outNext);
    env.doc.body.appendChild(liveWrap);
    env.doc.body.appendChild(preWrap);
    env.doc.body.appendChild(routeWrap);

    assert.equal(vids.isIgnored(liveVideo), true);
    assert.equal(vids.isIgnored(preVideo), true);
    assert.equal(vids.isIgnored(video), false);
    assert.ok(vids.findActiveVideo() === video);

    const session = new PlayerSession(ctx, video, ctx.activeAdapter);
    ctx.currentSession = session;
    assert.ok(session.shell === xgEl);
    assert.equal(ctx.activeAdapter.isFixedShell(session.shell, video, ctx), false);

    // Rate sync works even when loginBlock === true
    session.userActivated = true;
    session.setPlaybackRate(2, '', { persist: false });
    assert.equal(video.playbackRate, 2);
    assert.equal(fakePlayer.config.defaultPlaybackRate, 2);
    assert.equal(fakePlayer.plugins.playbacksettingplugin.config.playBackRatio, 2);
    assert.equal(rateLabel.textContent, '2x');
    session.setPlaybackRate(1, '', { persist: false });
    assert.equal(rateLabel.textContent, '倍速');

    // Volume & mute sync updates XGPlayer UI & clears sound-guide
    session.setVolume(0.65, { unmute: true });
    assert.equal(video.muted, false);
    assert.equal(fakePlayer.volume, 0.65);
    assert.equal(fakePlayer.muted, false);
    assert.equal(volDrag.style.height, '65%');
    assert.equal(volText.textContent, '65');
    assert.equal(volWrap.getAttribute('data-state'), 'normal');
    assert.equal(soundGuide.style.display, 'none');
    session.toggleMute();
    assert.equal(video.muted, true);
    assert.equal(fakePlayer.muted, true);
    assert.equal(volWrap.getAttribute('data-state'), 'mute');

    // WebFullscreen uses native page-full-screen React icon & exits cleanly on Esc
    session.webFullscreenAction();
    assert.equal(pageFsClicks, 1);
    assert.equal(ctx.activeAdapter.isWebFullscreen(session), true);
    session.exitFullscreenOrWebFullscreen();
    assert.equal(pageFsClicks, 2);
    assert.equal(ctx.activeAdapter.isWebFullscreen(session), false);

    // Fullscreen, PiP, Play, Next delegate to Douyin XGPlayer / fiber
    session.fullscreenAction();
    assert.equal(fsClicks, 1);
    session.togglePip();
    assert.equal(pipSwitched, 1);
    session.playPause();
    assert.equal(video.paused, true);
    session.playNext();
    assert.equal(nextFuncCalls, 1);

    // Control targets (like/comment/controls) pass through mouse gestures
    const hotkeys = new HotkeyManager(ctx, actions, () => session);
    const mouse = hotkeys.mouse;
    assert.equal(mouse.isControlTarget({ target: diggBtn, clientX: 1230, clientY: 440, button: 0, composedPath: () => [diggBtn, activeSlide, env.doc.body] }, null), true);
    assert.equal(mouse.isControlTarget({ target: controlsBar, clientX: 500, clientY: 775, button: 0, composedPath: () => [controlsBar, xgEl, env.doc.body] }, null), true);

    session.destroy();
    reg.destroy();
  }

  // B. Jingxuan grid card left-click preservation vs Modal + Portrait Rotation clarity
  {
    const env = createEnv({ href: 'https://www.douyin.com/jingxuan' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const reg = new AdapterRegistry(ctx, actions);
    reg.apply();

    const gridCard = env.doc.createElement('div');
    gridCard.setAttribute('class', 'jingxuanVideoCard discover-video-card-item');
    gridCard._rect = { left: 180, top: 100, width: 1280, height: 670, right: 1460, bottom: 770 };
    const cardXg = env.doc.createElement('div');
    cardXg.setAttribute('class', 'xgplayer xgplayer-pc');
    cardXg._rect = { left: 180, top: 100, width: 1280, height: 670, right: 1460, bottom: 770 };
    const gridVideo = env.doc.createElement('video');
    gridVideo.readyState = 4;
    gridVideo._rect = { left: 180, top: 100, width: 1280, height: 670, right: 1460, bottom: 770 };
    cardXg.appendChild(gridVideo);
    gridCard.appendChild(cardXg);
    env.doc.body.appendChild(gridCard);

    const gridSession = new PlayerSession(ctx, gridVideo, ctx.activeAdapter);
    assert.equal(ctx.activeAdapter.shouldTakeOverLeftClick({ target: gridVideo }, gridSession, ctx), false);
    gridSession.destroy();

    // Now test Series / Jingxuan Modal fixed shell + 9:16 portrait rotation inside 16:9 container
    env.loc.href = 'https://www.douyin.com/series?modal_id=7702018481172057395';
    const modal = env.doc.createElement('div');
    modal.setAttribute('data-e2e', 'modal-video-container');
    modal._computed.position = 'fixed';
    const slidelist = env.doc.createElement('div');
    slidelist.id = 'slidelist';
    slidelist.setAttribute('class', 'slidelist isCssFullScreen');
    slidelist._computed.position = 'fixed';
    const modalXg = env.doc.createElement('div');
    modalXg.setAttribute('class', 'basePlayerContainer xgplayer');
    modalXg._rect = { left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900 };
    const vc = env.doc.createElement('xg-video-container');
    vc._rect = { left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900 };
    vc._computed.overflowY = 'hidden';
    const pv = env.doc.createElement('video');
    pv.videoWidth = 1080;
    pv.videoHeight = 1920;
    pv._computed.objectFit = 'contain';
    pv._rect = { left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900 };

    vc.appendChild(pv);
    modalXg.appendChild(vc);
    slidelist.appendChild(modalXg);
    modal.appendChild(slidelist);
    env.doc.body.appendChild(modal);

    const modalSession = new PlayerSession(ctx, pv, ctx.activeAdapter);
    assert.equal(ctx.activeAdapter.isFixedShell(modalSession.shell, pv, ctx), true);
    assert.equal(ctx.activeAdapter.isWebFullscreen(modalSession, ctx), false);
    modalSession.webFullscreenAction();
    assert.equal(modalSession.fullPage._isFull, true);
    assert.equal(ctx.activeAdapter.isWebFullscreen(modalSession, ctx), true);
    modalSession.exitFullscreenOrWebFullscreen();
    assert.equal(modalSession.fullPage._isFull, false);

    // 9:16 portrait video contained inside 1600x900 box rotates 90 deg at scale 1 (not tiny 0.5625)
    assert.equal(modalSession.rotateVideo(90), 90);
    assert.equal(pv.style.transform, 'rotate(90deg)');
    modalSession.rotateVideo(0, { reset: true });
    modalSession.destroy();
    reg.destroy();
  }
});
