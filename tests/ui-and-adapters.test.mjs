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

  // Mouse button capture on recording chip (side button commits immediately)
  panel.startCapture('screenshot', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureMouseDown({ button: 3, target: recBtn, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.deepEqual(actions.getConfiguredKeys('screenshot'), [80, mouseKeyId(3)]);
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
  // Rapid double-click on arbitrary panel text captures Double-Click Left cleanly
  panel.onCaptureMouseDown({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, true);
  panel.onCaptureMouseDown({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(ctx.hotkeyCaptureActive, false);
  assert.equal(panel.sidebar.classList.contains('is-capturing'), false);
  assert.deepEqual(actions.getConfiguredKeys('pip'), [73, mouseDblKeyId(0)]);
  panel.releaseCaptureClickGuard();

  // Single left click capture anywhere in panel waits briefly and commits mouseKeyId(0)
  panel.startCapture('mute', recBtn, cancelBtn, { append: true, addButton: addBtn });
  panel.onCaptureMouseDown({ button: 0, target: anyPanelText, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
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
});


test('settings-panel: custom speed rules card adds/updates/deletes rules and stays synced with Shortcuts tab', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const panel = new SettingsPanel(ctx, actions);
  panel.open();

  // Initial card renders only the default 3x hold rule (ArrowRight)
  assert.equal(panel.speedRuleList.querySelectorAll('.h5-sr-row').length, 1);

  // Click "+ Tap Speed" adds a tap 2x rule and syncs to both views
  const addTapBtn = panel.sidebar.querySelector('#button-speed-rule-add-tap');
  assert.ok(addTapBtn);
  addTapBtn.click();
  assert.equal(actions.getSpeedRules().length, 2);
  assert.equal(panel.speedRuleList.querySelectorAll('.h5-sr-row').length, 2);

  // Update the new rule's rate to 1.5x and bind digit '2' (50)
  const newRule = actions.getSpeedRules()[1];
  panel.updateSpeedRule(newRule.id, { rate: 1.5 });
  assert.equal(actions.getSpeedRule(newRule.id).rate, 1.5);
  assert.equal(panel.getActionInfo(newRule.id).label.includes('1.5x'), true);

  // Searchable in Shortcuts tab by target rate
  assert.equal(panel.setHotkeySearch('1.5x'), true);
  assert.equal(panel.getFilteredHotkeyEntries().some(e => e.definition.id === newRule.id), true);

  // Delete custom rule removes it cleanly from both views
  panel.removeSpeedRule(newRule.id);
  assert.equal(actions.getSpeedRules().length, 1);
  assert.equal(panel.speedRuleList.querySelectorAll('.h5-sr-row').length, 1);
});


test('settings-panel: custom seek rules card & auto-dismissing floating notification toast', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const actions = new ActionRegistry(ctx);
  const panel = new SettingsPanel(ctx, actions);
  panel.open();

  // Initial seek rules card renders 10 default digit rules (0%-90%)
  assert.equal(panel.seekRuleList.querySelectorAll('.h5-seek-row').length, 10);

  // Add a custom seek rule via button -> triggers floating toast
  const addSeekBtn = panel.sidebar.querySelector('#button-seek-rule-add');
  assert.ok(addSeekBtn);
  addSeekBtn.click();
  assert.equal(actions.getSeekRules().length, 11);
  assert.equal(panel.seekRuleList.querySelectorAll('.h5-seek-row').length, 11);
  assert.equal(panel.hotkeyStatus.classList.contains('h5-panel-toast'), true);
  assert.equal(panel.hotkeyStatus.classList.contains('is-visible'), true);
  assert.equal(panel.hotkeyStatus.textContent, ctx.MSG.hotkeySaved);

  // Update & search custom seek rule in Shortcuts tab
  const created = actions.getSeekRules().at(-1);
  panel.updateSeekRule(created.id, { percent: 77 });
  assert.equal(panel.getActionInfo(created.id).label.includes('77%'), true);
  assert.equal(panel.setHotkeySearch('77%'), true);
  assert.equal(panel.getFilteredHotkeyEntries().some(e => e.definition.id === created.id), true);

  // Delete custom seek rule
  panel.removeSeekRule(created.id);
  assert.equal(actions.getSeekRules().length, 10);

  // Closing sidebar clears the floating toast immediately (never permanently stuck)
  const closeBtn = panel.sidebar.querySelector('.h5-sidebar-close');
  closeBtn.click();
  assert.equal(panel.hotkeyStatus.classList.contains('is-visible'), false);
  assert.equal(panel.hotkeyStatus.textContent, '');
});
