import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_DIGIT_PERCENTS,
  getDigitPercent,
  getDigitPercents,
  getSetting,
  isDigitPercentCustomized,
  isSettingCustomized,
  normalizeDigitPercents,
  normalizeSetting,
  setDigitPercent,
  setDigitPercents,
  setSetting
} from '../src/core/config.js';
import { RuntimeContext } from '../src/core/context.js';
import {
  getMainDomain,
  isCloudflareChallengeDocument,
  isCloudflareChallengeUrl,
  isInteractiveContext,
  isNativeMediaControlContext,
  isTypingContext
} from '../src/core/dom.js';
import {
  ALT_MASK,
  CTRL_MASK,
  SHIFT_MASK,
  formatKey,
  getKeyCode,
  getKeyLabel,
  getMouseButton,
  isMouseDblKey,
  isMouseKey,
  mouseDblKeyId,
  mouseKeyId,
  normalizeKey
} from '../src/core/keys.js';
import { findBuiltInShell, findSmartPlayerContainer } from '../src/core/player-detect.js';
import { PlayerPopupGuard } from '../src/core/popup-guard.js';
import { VideoRegistry } from '../src/core/video-registry.js';
import { attachFakeShadow, createEnv, createGm } from './helpers/fake-dom.mjs';

test('config: seek, volume step, volume limit, playback rate, and digit percents normalize & persist safely', () => {
  const gm = createGm();
  assert.equal(getSetting(gm, 'seekSeconds'), 5);
  assert.equal(getSetting(gm, 'seekLargeSeconds'), 20);
  assert.equal(getSetting(gm, 'volumeStep'), 10);
  assert.equal(getSetting(gm, 'volumeLimit'), 100);
  assert.equal(getSetting(gm, 'defaultRate'), 1);
  assert.equal(getSetting(gm, 'longPressRate'), 3);
  assert.deepEqual(getDigitPercents(gm), [...DEFAULT_DIGIT_PERCENTS]);
  assert.equal(isSettingCustomized(gm, 'volumeStep'), false);

  assert.equal(normalizeSetting('seekSeconds', '7.556'), 7.56);
  assert.equal(normalizeSetting('seekSeconds', -3), 5);
  assert.equal(normalizeSetting('seekSeconds', 9999), 3600);
  assert.equal(normalizeSetting('volumeStep', '25.4'), 25);
  assert.equal(normalizeSetting('volumeStep', 0.1), 1);
  assert.equal(normalizeSetting('volumeStep', 150), 100);
  assert.equal(normalizeSetting('volumeLimit', 400), 300);
  assert.equal(normalizeSetting('volumeLimit', 20), 100);
  assert.equal(normalizeSetting('volumeLimit', 0), 100);
  assert.equal(normalizeSetting('defaultRate', 'abc'), 1);
  assert.equal(normalizeSetting('defaultRate', 0.01), 0.1);
  assert.equal(normalizeSetting('defaultRate', 99), 16);

  setSetting(gm, 'volumeLimit', 220.6);
  assert.equal(getSetting(gm, 'volumeLimit'), 221);
  assert.equal(isSettingCustomized(gm, 'volumeLimit'), true);

  // Digit percents: 0 is valid, accepts JSON string & object
  assert.deepEqual(normalizeDigitPercents('[-1, 101, "12.345", "", null]'), [0, 100, 12.35, 30, 40, 50, 60, 70, 80, 90]);
  assert.deepEqual(normalizeDigitPercents({ 0: 5, 9: 95 }), [5, 10, 20, 30, 40, 50, 60, 70, 80, 95]);
  assert.equal(setDigitPercent(gm, '9', 98), true);
  assert.equal(getDigitPercent(gm, 9), 98);
  assert.equal(isDigitPercentCustomized(gm, 9), true);
  assert.equal(isDigitPercentCustomized(gm, 2), false);
  setDigitPercents(gm, DEFAULT_DIGIT_PERCENTS);
  assert.equal(isDigitPercentCustomized(gm), false);
});

test('keys: keyboard and mouse encoding, validation, and labels', () => {
  assert.equal(mouseKeyId(0), 65536);
  assert.equal(mouseKeyId(4), 65540);
  assert.equal(mouseKeyId(5), null);
  assert.equal(mouseKeyId(-1), null);
  assert.equal(isMouseKey(65537), true);
  assert.equal(getMouseButton(65537), 1);
  assert.equal(normalizeKey(16), null); // Shift modifier-only rejected
  assert.equal(normalizeKey(229), null); // IME rejected
  assert.equal(getKeyCode({ code: 'ArrowRight' }), 39);
  assert.equal(getKeyCode({ key: 'k' }), 75);
  assert.equal(getKeyLabel(32), 'Space');
  assert.equal(getKeyLabel(112), 'F1');
  assert.equal(getKeyLabel(97), 'Num1');
  assert.equal(formatKey(65 + CTRL_MASK + ALT_MASK + SHIFT_MASK), 'Ctrl + Alt + Shift + A');
  assert.equal(formatKey(mouseKeyId(1), 'zh'), '鼠标中键');
  assert.equal(formatKey(mouseKeyId(1), 'en'), 'Mouse Middle');
  assert.equal(mouseDblKeyId(0), 65568);
  assert.equal(mouseDblKeyId(1), null);
  assert.equal(isMouseDblKey(65568), true);
  assert.equal(normalizeKey(65568), 65568);
  assert.equal(formatKey(mouseDblKeyId(0), 'zh'), '双击鼠标左键');
  assert.equal(formatKey(mouseDblKeyId(0), 'en'), 'Double-Click Left');
});

test('dom: Cloudflare challenge detection, main domain, and typing vs non-typing focus contexts', () => {
  assert.equal(getMainDomain('www.bilibili.com'), 'bilibili');
  assert.equal(getMainDomain('v.qq.com.cn'), 'qq');
  assert.equal(isCloudflareChallengeUrl({ hostname: 'challenges.cloudflare.com', pathname: '/', search: '' }), true);
  assert.equal(isCloudflareChallengeUrl({ hostname: 'site.test', pathname: '/cdn-cgi/challenge-platform/x', search: '' }), true);
  assert.equal(isCloudflareChallengeUrl({ hostname: 'site.test', pathname: '/', search: '?__cf_chl_tk=abc' }), true);
  assert.equal(isCloudflareChallengeUrl({ hostname: 'example.com', pathname: '/watch', search: '' }), false);

  const env = createEnv();
  const cf = env.doc.createElement('div');
  cf.id = 'challenge-stage';
  env.doc.body.appendChild(cf);
  assert.equal(isCloudflareChallengeDocument(env.doc, env.loc), true);
  cf.remove();
  assert.equal(isCloudflareChallengeDocument(env.doc, env.loc), false);

  // Typing protection excludes range/checkbox sliders while protecting text/search/textarea/shadow inputs
  const range = env.doc.createElement('input');
  range.type = 'range';
  env.doc.body.appendChild(range);
  range.focus();
  assert.equal(isTypingContext(env.doc, { target: range }), false);

  const text = env.doc.createElement('input');
  text.type = 'search';
  env.doc.body.appendChild(text);
  text.focus();
  assert.equal(isTypingContext(env.doc, { target: text }), true);

  const host = env.doc.createElement('div');
  env.doc.body.appendChild(host);
  const shadow = attachFakeShadow(host);
  const shadowInput = env.doc.createElement('input');
  shadowInput.type = 'text';
  shadow.appendChild(shadowInput);
  shadowInput.focus();
  assert.equal(isTypingContext(env.doc, { target: host }), true);

  const btn = env.doc.createElement('button');
  env.doc.body.appendChild(btn);
  btn.focus();
  assert.equal(isTypingContext(env.doc, { target: btn }), false);
  assert.equal(isInteractiveContext(env.doc, { target: btn }), true);

  const video = env.doc.createElement('video');
  video.controls = true;
  env.doc.body.appendChild(video);
  video.focus();
  assert.equal(isNativeMediaControlContext(env.doc, { target: video }, video), true);
});

test('video-registry: discovers open Shadow DOM videos, retries failed activation, honors pinning & anti-starvation', async () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const registry = new VideoRegistry(ctx);

  const host = env.doc.createElement('div');
  env.doc.body.appendChild(host);
  const shadow = attachFakeShadow(host);
  const v = env.doc.createElement('video');
  shadow.appendChild(v);

  let attempts = 0;
  registry.start(video => {
    attempts++;
    if (attempts === 1) return false; // Fail first time
    ctx.currentSession = { video, isConnected: () => video.isConnected, isVisible: () => true, isWebFullscreen: () => true, hasPendingSeek: () => false };
    return true;
  });

  // First scan retries on next scan because activation returned false
  assert.equal(registry.scan(), null);
  assert.equal(registry.activeVideo, null);
  assert.equal(registry.scan(), v);
  assert.equal(registry.activeVideo, v);
  assert.equal(attempts, 2);

  // Detached shadow video is ignored when unpinned
  ctx.currentSession.isWebFullscreen = () => false;
  v.remove();
  assert.equal(registry.scan(), null);

  registry.stop();
});

test('generic player detection & video-registry: hidden/ad video demotion, main-video handoff, mainstream player shells', () => {
  const env = createEnv();
  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const registry = new VideoRegistry(ctx);

  // Mainstream player shells (Fluid Player + control-bar wrapper)
  const fluid = env.doc.createElement('div');
  fluid.className = 'fluid_video_wrapper';
  const mainVideo = env.doc.createElement('video');
  mainVideo.paused = true;
  fluid.appendChild(mainVideo);
  env.doc.body.appendChild(fluid);
  assert.equal(findBuiltInShell(mainVideo), fluid);

  const customWrap = env.doc.createElement('div');
  customWrap.className = 'my-video-player';
  customWrap._rect = { left: 0, top: 0, right: 640, bottom: 408, width: 640, height: 408 }; // +48px control bar
  const customVideo = env.doc.createElement('video');
  customWrap.appendChild(customVideo);
  assert.equal(findSmartPlayerContainer(ctx, customVideo), customWrap);

  // Ad video playing inside .vast-player vs hidden main video -> switches to main video once ad hides and main plays
  const adBox = env.doc.createElement('div');
  adBox.className = 'vast-player';
  const adVideo = env.doc.createElement('video');
  adVideo.paused = false;
  adBox.appendChild(adVideo);
  env.doc.body.appendChild(adBox);

  // Main video hidden via opacity:0 while ad plays -> ad video is picked, hidden main video is skipped
  mainVideo._computed.opacity = '0';
  assert.equal(registry.findActiveVideo(), adVideo);

  // Skip ad: ad video hides / pauses, main video becomes visible and starts playing
  adVideo.paused = true;
  adBox._computed.display = 'none';
  mainVideo._computed.opacity = '1';
  mainVideo.paused = false;
  // Vidstack / Plyr set aria-hidden="true" on the visually active <video> for screen readers; must still be detected!
  mainVideo.setAttribute('aria-hidden', 'true');
  assert.equal(registry.findActiveVideo(), mainVideo);

  // Page decorative class like "has-promo" (e.g. avjb.com) must NOT demote an injected real <video> as an ad video
  const promoHolder = env.doc.createElement('div');
  promoHolder.className = 'video-holder has-promo';
  const injectedVideo = env.doc.createElement('video');
  injectedVideo.paused = false;
  promoHolder.appendChild(injectedVideo);
  env.doc.body.appendChild(promoHolder);
  mainVideo.paused = true;
  assert.equal(registry.findActiveVideo(), injectedVideo);
});

test('popup-guard: blocks cross-domain ad popups during player click, allows normal popups & blocks transparent hijack links', () => {
  const env = createEnv({ href: 'https://xmorex.com/video/123' });
  const opened = [];
  env.win.open = url => { opened.push(url); return { closed: false }; };

  const ctx = new RuntimeContext({ win: env.win, doc: env.doc, loc: env.loc, GM: env.gm });
  const guard = new PlayerPopupGuard(ctx);
  guard.start();

  // Normal page button outside player can still open cross-domain popups
  const normalBtn = env.doc.createElement('button');
  normalBtn.textContent = 'Share';
  env.doc.body.appendChild(normalBtn);
  normalBtn.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 10, clientY: 10, target: normalBtn });
  assert.ok(env.win.open('https://oauth.other.test/login', '_blank'));
  assert.equal(opened.length, 1);

  // Clicking pre-boot #vidstack-shell arms popup guard and blocks cross-domain direct ad popup
  const shell = env.doc.createElement('div');
  shell.id = 'vidstack-shell';
  const preVideo = env.doc.createElement('video');
  preVideo.readyState = 0;
  const posterImg = env.doc.createElement('img');
  shell.appendChild(preVideo);
  shell.appendChild(posterImg);
  env.doc.body.appendChild(shell);

  posterImg.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: posterImg });
  // Cross-domain ad popup blocked -> returns null (so xmorex skips waiting and plays immediately)
  assert.equal(env.win.open('https://lihitulagawenu.com/api/v1/direct/ad?sub=1', '_blank'), null);
  assert.equal(opened.length, 1);
  // Same-domain window.open is still allowed
  assert.ok(env.win.open('https://xmorex.com/help', '_blank'));
  assert.equal(opened.length, 2);

  // Transparent full-size cross-domain hijack <a> over video is blocked & hidden
  const hijackLink = env.doc.createElement('a');
  hijackLink.setAttribute('href', 'https://adnetwork.test/click');
  hijackLink.setAttribute('target', '_blank');
  hijackLink._rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  shell.appendChild(hijackLink);
  const hijackEv = { type: 'click', button: 0, clientX: 200, clientY: 180, target: hijackLink };
  hijackLink.dispatchEvent(hijackEv);
  assert.equal(hijackEv.defaultPrevented, true);
  assert.equal(hijackLink.style.display, 'none');

  // Normal visible text link is NOT blocked
  const textLink = env.doc.createElement('a');
  textLink.setAttribute('href', 'https://partner.test/info');
  textLink.setAttribute('target', '_blank');
  textLink.textContent = 'Visit partner';
  textLink._rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  env.doc.body.appendChild(textLink);
  const textLinkEv = { type: 'click', button: 0, clientX: 200, clientY: 180, target: textLink };
  textLink.dispatchEvent(textLinkEv);
  assert.equal(textLinkEv.defaultPrevented, false);

  guard.stop();
});
