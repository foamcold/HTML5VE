import assert from 'node:assert/strict';
import test from 'node:test';
import { AdapterRegistry } from '../src/adapters/index.js';
import { RuntimeContext } from '../src/core/context.js';
import { SHIFT_MASK, mouseDblKeyId, mouseKeyId } from '../src/core/keys.js';
import { ActionRegistry } from '../src/input/actions.js';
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

test('adapters: YouTube, Bilibili, TikTok (scoped cards, cinema, React fiber volume), X/Twitter & Tencent', () => {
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

  // 4. Tencent deletes conflicting keys & activates fake session
  {
    const env = createEnv({ href: 'https://v.qq.com/x/cover/123.html' });
    const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
    const actions = new ActionRegistry(ctx);
    const fakePlayer = env.doc.createElement('fake-iframe-video');
    env.doc.body.appendChild(fakePlayer);
    const reg = new AdapterRegistry(ctx, actions);
    const ad = reg.apply();
    assert.equal(ad.id, 'tencent');
    assert.equal(actions.has(37), false); // Left arrow removed
    assert.equal(actions.has(32), true);  // Space kept
    assert.equal(ctx.currentSession?._h5veTencentFake, true);
    reg.destroy();
    assert.equal(ctx.currentSession, null);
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
