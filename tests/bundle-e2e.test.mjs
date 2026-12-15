import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createEnv } from './helpers/fake-dom.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distFile = resolve(root, 'dist/HTML5VE.user.js');
const distMinFile = resolve(root, 'dist/HTML5VE.min.user.js');

const listJsFiles = async dir => {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const p = resolve(dir, e.name);
    if (e.isDirectory()) files.push(...await listJsFiles(p));
    else if (e.name.endsWith('.js')) files.push(p);
  }
  return files;
};

const runBundleInSandbox = (source, env) => {
  const sandbox = {
    window: env.win,
    unsafeWindow: env.win,
    document: env.doc,
    location: env.loc,
    navigator: env.win.navigator,
    MutationObserver: env.win.MutationObserver,
    MouseEvent: env.win.MouseEvent,
    Event: env.win.Event,
    AudioContext: env.win.AudioContext,
    URL,
    console,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; },
    clearTimeout,
    setInterval: (fn, ms) => { const t = setInterval(fn, ms); t.unref?.(); return t; },
    clearInterval,
    GM_addStyle: css => env.gm.addStyle(css),
    GM_getValue: (k, fb) => env.gm.getValue(k, fb),
    GM_setValue: (k, v) => env.gm.setValue(k, v),
    GM_registerMenuCommand: (l, cb) => env.gm.registerMenuCommand(l, cb),
    GM_xmlhttpRequest: d => env.gm.xhr(d),
    GM_info: { script: { name: 'HTML5视频增强' } }
  };
  vm.runInNewContext(source, sandbox, { filename: 'dist/HTML5VE.user.js' });
  return sandbox;
};

test('integrity: zero forbidden monkey-patching or innerHTML in src/ and dist/, metadata valid', async () => {
  const forbidden = [
    'prototype.addEventListener =',
    '.attachShadow =',
    'history.pushState =',
    'history.replaceState =',
    'prototype.play =',
    '.innerHTML ='
  ];
  const srcFiles = await listJsFiles(resolve(root, 'src'));
  for (const file of [...srcFiles, distFile, distMinFile]) {
    const text = await readFile(file, 'utf8');
    for (const pat of forbidden) {
      assert.equal(text.includes(pat), false, `Forbidden pattern "${pat}" found in ${file}`);
    }
  }
  const dist = await readFile(distFile, 'utf8');
  const distMin = await readFile(distMinFile, 'utf8');
  assert.ok(dist.startsWith('// ==UserScript=='));
  assert.ok(distMin.startsWith('// ==UserScript=='));
  assert.match(dist, /@name\s+HTML5视频增强/);
  assert.match(distMin, /@name\s+HTML5视频增强/);
  assert.match(dist, /@name:en\s+HTML5 Video Enhancement/);
  assert.match(dist, /@author\s+foamcold\s*$/m);
  assert.match(dist, /@exclude\s+\*:\/\/challenges\.cloudflare\.com\/\*/);
  assert.match(distMin, /@exclude\s+\*:\/\/challenges\.cloudflare\.com\/\*/);
  assert.match(dist, /@exclude\s+\*:\/\/\*\/cdn-cgi\/challenge-platform\/\*/);
  assert.match(distMin, /@exclude\s+\*:\/\/\*\/cdn-cgi\/challenge-platform\/\*/);
  // Ensure CSS kept descendant combinator before :is(...) and readable bundle includes module index
  assert.ok(dist.includes('.gm-fp-wrapper :is('), 'CSS descendant combinator before :is() must be preserved');
  assert.ok(dist.includes('.gm-fp-body :is('), 'YouTube CSS descendant combinator before :is() must be preserved');
  assert.ok(distMin.includes('.gm-fp-wrapper :is('), 'Minified CSS descendant combinator before :is() must be preserved');
  assert.ok(distMin.includes('.gm-fp-body :is('), 'Minified YouTube CSS descendant combinator before :is() must be preserved');
  assert.ok(dist.includes('// Module index:'), 'Default readable build should include module index');
  assert.ok(dist.includes('// === input/mouse.js ==='), 'Default readable build should include module section headers');
  assert.ok(distMin.length < dist.length * 0.65, 'Extreme minified bundle should be substantially smaller than readable bundle');
});

test('bundle e2e: skips Cloudflare challenge pages without side effects', async () => {
  for (const target of [distFile, distMinFile]) {
    const dist = await readFile(target, 'utf8');
    const env = createEnv({ href: 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b' });
    runBundleInSandbox(dist, env);
    assert.equal(env.gm.menus.length, 0);
    assert.equal(env.gm.styles.length, 0);
    assert.equal(env.observers.length, 0);
  }
});

test('bundle e2e: readable & extreme-minified userscripts run full playback, boost, rotation, mouse & settings panel flows', async () => {
  for (const target of [distFile, distMinFile]) {
  const dist = await readFile(target, 'utf8');
  const env = createEnv({ href: 'https://example.com/video/1', lang: 'zh-CN' });
  env.gm.setValue('volumeLimit', 200);
  const video = env.doc.createElement('video');
  video.currentTime = 20;
  video.duration = 100;
  video.volume = 1;
  video.paused = true;
  env.doc.body.appendChild(video);

  runBundleInSandbox(dist, env);
  // Let initial scheduleScan(0) run
  await new Promise(r => setTimeout(r, 25));

  const pressKey = (keyCode, code, extra = {}) => {
    const d = { type: 'keydown', keyCode, code, ...extra };
    env.win.dispatchEvent(d);
    const u = { type: 'keyup', keyCode, code, ...extra };
    env.win.dispatchEvent(u);
    return d;
  };

  // Space -> play
  const sp = pressKey(32, 'Space');
  assert.equal(sp.defaultPrevented, true);
  assert.equal(video.paused, false);

  // ArrowRight tap -> seek +5s
  pressKey(39, 'ArrowRight');
  assert.equal(video.currentTime, 25);

  // ArrowRight hold (repeat) -> temporary 3x speed, keyup restores 1x without seeking
  env.win.dispatchEvent({ type: 'keydown', keyCode: 39, code: 'ArrowRight' });
  env.win.dispatchEvent({ type: 'keydown', keyCode: 39, code: 'ArrowRight', repeat: true });
  assert.equal(video.playbackRate, 3);
  env.win.dispatchEvent({ type: 'keyup', keyCode: 39, code: 'ArrowRight' });
  assert.equal(video.playbackRate, 1);
  assert.equal(video.currentTime, 25);

  // Mouse middle click on video -> web fullscreen toggle
  video.dispatchEvent({ type: 'pointerdown', button: 1, clientX: 200, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 1, clientX: 200, clientY: 180, target: video });
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), true);
  pressKey(27, 'Escape');
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);

  // Double-click left on video -> fullscreen toggle (zero play/pause flicker)
  const pausedBeforeDbl = video.paused;
  video.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 180, target: video });
  video.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, target: video });
  assert.ok(env.doc.fullscreenElement);
  assert.equal(video.paused, pausedBeforeDbl);
  pressKey(27, 'Escape');
  assert.equal(env.doc.fullscreenElement, null);

  // Digit 5 -> seek 50% (50s)
  pressKey(53, 'Digit5');
  assert.equal(video.currentTime, 50);

  // ArrowUp -> WebAudio boost to 110%
  pressKey(38, 'ArrowUp');
  assert.equal(env.AudioCtx.instances.length, 1);
  assert.ok(Math.abs(env.AudioCtx.instances[0].gains[0].gain.value - 1.1) < 0.01);

  // M -> mute
  pressKey(77, 'KeyM');
  assert.equal(video.muted, true);

  // E -> rotate right 90 deg, W -> reset
  pressKey(69, 'KeyE');
  assert.ok(video.style.transform.includes('rotate(90deg)'));
  pressKey(87, 'KeyW');
  assert.equal(video.style.transform, '');

  // C -> +0.1x rate, Z -> toggle default 1.0x and back
  pressKey(67, 'KeyC');
  assert.equal(video.playbackRate, 1.1);
  pressKey(90, 'KeyZ');
  assert.equal(video.playbackRate, 1);
  pressKey(90, 'KeyZ');
  assert.equal(video.playbackRate, 1.1);

  // Shift+Enter -> toggle web fullscreen
  pressKey(13, 'Enter', { shiftKey: true });
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), true);
  pressKey(27, 'Escape');
  assert.equal(env.doc.body.classList.contains('gm-fp-body'), false);

  // Settings panel opens via GM menu command and updates settings
  assert.equal(env.gm.menus.length, 1);
  env.gm.menus[0].cb();
  const sidebar = env.doc.querySelector('.h5-enhanced-sidebar');
  assert.ok(sidebar?.classList.contains('active'));
  const seekInput = env.doc.querySelector('#input-seek-forward-seconds');
  assert.equal(String(seekInput.value), '5');
  seekInput.value = '12';
  seekInput.dispatchEvent({ type: 'change' });
  assert.equal(env.gm.getValue('seekForwardSeconds'), 12);
  const beforeSeek = video.currentTime;
  pressKey(39, 'ArrowRight');
  assert.equal(video.currentTime, beforeSeek + 12);

  // Wait for any pending short timers and clean up intervals via a fresh GC-safe exit
  await new Promise(r => setTimeout(r, 20));
  }
});
