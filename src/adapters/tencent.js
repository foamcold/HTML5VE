import { clamp } from '../core/config.js';
import { getStyle } from '../core/dom.js';
import { drawToCanvas, exportCanvas } from '../player/screenshot.js';

const FAKE_MEDIA_RE = /^fake-i?frame-video$/i;
const SHELL_SELS = '#player-component, #main-player, #main_player, .main-player-wrapper, .main_player_wrapper, .mod_player_section, .txp_player';
const TIP_HOST_SELS = '#player-component, #main-player, #main_player, .main-player-wrapper, .main_player_wrapper';
const CAPTURE_TIMEOUT_MS = 1800;
const PIP_FRAME_INTERVAL_MS = 33;

const TENCENT_CSS = `
#magicdanmaku-iframe-wrapper {
  pointer-events: none !important;
  background: transparent !important;
}
#player-component.gm-fp-wrapper,
#main-player.gm-fp-wrapper {
  width: 100vw !important;
  height: 100vh !important;
  overflow: hidden !important;
}
.gm-fp-wrapper .txp_videos_container,
.gm-fp-wrapper fake-iframe-video,
.gm-fp-wrapper fake-frame-video {
  width: 100% !important;
  height: 100% !important;
}
`;

// Tencent GainEffector maps volumeGain in [0, 2] to dB = 10 * volumeGain (multiplier = 10^(volumeGain / 2)):
// 0 => 0 dB (1.0x), 1 => +10 dB (~3.16x), 2 => +20 dB (10.0x).
const linearToTencentGain = linear => {
  const num = Number(linear);
  if (!Number.isFinite(num) || num <= 1.001) return 0;
  return clamp(+(2 * Math.log10(num)).toFixed(3), 0, 2);
};

export const isTencentFakeMedia = video =>
  FAKE_MEDIA_RE.test(String(video?.tagName || ''));

const isThumbplayerFrame = ctx =>
  !!(ctx?.host?.endsWith('.gtimg.cn') && /\/thumbplayer\//.test(ctx.path || ''));

const resolveFakeRateBounds = ctx => {
  const wasm = ctx?.win?.ThumbPlayerKernelWasm;
  const min = Number(wasm?.MIN_PLAYBACK_RATE);
  const max = Number(wasm?.MAX_PLAYBACK_RATE);
  return {
    min: Number.isFinite(min) && min > 0 ? min : 0.5,
    max: Number.isFinite(max) && max >= 1 ? max : 3
  };
};

const extractEpisodeUrl = doc => {
  const cur = doc?.querySelector?.('.episode-item.selected');
  let next = cur?.nextElementSibling;
  while (next && !next.classList?.contains('episode-item')) next = next.nextElementSibling;
  if (!next) return '';

  const href = next.getAttribute?.('href') || next.querySelector?.('a[href]')?.getAttribute?.('href');
  if (href && /^(\/|https?:\/\/v\.qq\.com\/)/i.test(href)) return href;

  const params = new URLSearchParams(next.getAttribute?.('dt-params') || '');
  let cid = params.get('cid') || '';
  let vid = params.get('vid') || '';
  if (!cid || !vid) {
    const m = String(next.id || '').match(/_([a-z0-9]{8,})_([a-z0-9]{8,})_\d+/i);
    if (m) { cid = cid || m[1]; vid = vid || m[2]; }
  }
  if (/^[a-z0-9_-]+$/i.test(cid) && /^[a-z0-9_-]+$/i.test(vid)) {
    return `/x/cover/${cid}/${vid}.html`;
  }
  return '';
};

const getFakeIframeWindow = (video, doc) => {
  try {
    const inner = video?.shadowRoot?.querySelector?.('iframe');
    if (inner?.contentWindow) return inner.contentWindow;
  } catch {}
  try {
    const fallback = doc?.querySelector?.('iframe[src*="fake-video-element-iframe"]');
    if (fallback?.contentWindow) return fallback.contentWindow;
  } catch {}
  return null;
};

const findLargestCanvas = doc => {
  let best = null;
  let bestArea = 0;
  const seen = new Set();
  const scan = root => {
    if (!root || seen.has(root)) return;
    seen.add(root);
    for (const el of root.querySelectorAll?.('*') || []) {
      if (el.tagName === 'CANVAS') {
        const w = Number(el.width) || Number(el.clientWidth) || 0;
        const h = Number(el.height) || Number(el.clientHeight) || 0;
        if (w > 1 && h > 1 && w * h > bestArea) {
          best = el;
          bestArea = w * h;
        }
      }
      if (el.shadowRoot) scan(el.shadowRoot);
    }
  };
  scan(doc);
  return best;
};

const isCanvasTransparent = (doc, srcCanvas) => {
  try {
    const probe = doc.createElement('canvas');
    probe.width = 16;
    probe.height = 16;
    const pCtx = probe.getContext?.('2d');
    if (!pCtx) return false;
    pCtx.drawImage(srcCanvas, 0, 0, 16, 16);
    const data = pCtx.getImageData?.(0, 0, 16, 16)?.data;
    if (!data) return false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) return false;
    }
    return true;
  } catch {
    return false;
  }
};

const grabCanvasFrame = async (ctx, canvas, angle = 0) => {
  const { doc, win } = ctx;
  const exportSource = async (src, w, h) => {
    const out = drawToCanvas(doc, src, w, h, angle);
    if (isCanvasTransparent(doc, out)) return null;
    const exp = await exportCanvas(out);
    if (exp.dataUrl) return exp.dataUrl;
    if (exp.blob && typeof (win?.FileReader || globalThis.FileReader) === 'function') {
      const FR = win?.FileReader || globalThis.FileReader;
      return await new Promise((resolve, reject) => {
        const fr = new FR();
        fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : null);
        fr.onerror = reject;
        fr.readAsDataURL(exp.blob);
      });
    }
    return exp.readDataUrl?.() || null;
  };

  const direct = await exportSource(canvas, canvas.width, canvas.height).catch(() => null);
  if (direct) return direct;

  // Fallback for WebGL contexts created with preserveDrawingBuffer: false while playing
  if (typeof canvas.captureStream === 'function') {
    const stream = canvas.captureStream(30);
    const track = stream?.getVideoTracks?.()?.[0];
    if (track) {
      try {
        if (typeof win?.ImageCapture === 'function') {
          const ic = new win.ImageCapture(track);
          const bmp = await Promise.race([
            ic.grabFrame(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 500))
          ]);
          try {
            return await exportSource(bmp, bmp.width || canvas.width, bmp.height || canvas.height);
          } finally {
            bmp?.close?.();
          }
        }
      } catch {}
      const Mstp = win?.MediaStreamTrackProcessor || globalThis.MediaStreamTrackProcessor;
      if (typeof Mstp === 'function') {
        const reader = new Mstp({ track }).readable?.getReader?.();
        if (reader) {
          try {
            const res = await Promise.race([
              reader.read(),
              new Promise(r => setTimeout(() => r({ done: true }), 500))
            ]);
            if (res?.value) {
              const vf = res.value;
              try {
                return await exportSource(vf, vf.displayWidth || canvas.width, vf.displayHeight || canvas.height);
              } finally {
                vf.close?.();
              }
            }
          } catch {}
          finally {
            try { reader.cancel?.()?.catch?.(() => {}); } catch {}
          }
        }
      }
      try { track.stop?.(); } catch {}
    }
  }
  return null;
};

const installThumbplayerFrameBridge = ctx => {
  const cleanups = [];
  const win = ctx.win;

  // Ensure Tencent WASM WebGL canvas preserves its frame buffer so screenshots and PiP work even when paused.
  try {
    const proto = win?.HTMLCanvasElement?.prototype;
    const desc = proto && Object.getOwnPropertyDescriptor(proto, 'getContext');
    const origGetContext = desc?.value;
    if (typeof origGetContext === 'function' && desc.configurable) {
      const wrappedGetContext = function h5veGetContext(type, attrs, ...rest) {
        if (/^(?:experimental-)?webgl2?$/i.test(String(type || ''))) {
          const nextAttrs = attrs && typeof attrs === 'object' ? { ...attrs, preserveDrawingBuffer: true } : { preserveDrawingBuffer: true };
          return origGetContext.call(this, type, nextAttrs, ...rest);
        }
        return origGetContext.call(this, type, attrs, ...rest);
      };
      Object.defineProperty(proto, 'getContext', { ...desc, value: wrappedGetContext });
      cleanups.push(() => {
        try {
          if (Object.getOwnPropertyDescriptor(proto, 'getContext')?.value === wrappedGetContext) {
            Object.defineProperty(proto, 'getContext', desc);
          }
        } catch {}
      });
    }
  } catch {}

  let pipTimer = 0;
  let pipBusy = false;
  let pipTarget = null;
  let pipOrigin = '*';
  let pipStopStream = null;

  const stopPipFeed = () => {
    if (pipTimer) clearInterval(pipTimer);
    pipTimer = 0;
    pipBusy = false;
    pipTarget = null;
    try { pipStopStream?.(); } catch {}
    pipStopStream = null;
  };

  const sendPipBitmap = bitmap => {
    if (!pipTarget || !bitmap) { bitmap?.close?.(); return false; }
    pipTarget.postMessage({ id: 'h5ve:tencent-pip-frame', bitmap }, pipOrigin, [bitmap]);
    return true;
  };

  const startStreamPipFeed = canvas => {
    if (typeof canvas.captureStream !== 'function') return false;
    const Mstp = win?.MediaStreamTrackProcessor || globalThis.MediaStreamTrackProcessor;
    if (typeof Mstp !== 'function') return false;
    const stream = canvas.captureStream(30);
    const track = stream?.getVideoTracks?.()?.[0];
    if (!track) return false;
    const reader = new Mstp({ track }).readable?.getReader?.();
    if (!reader) { try { track.stop?.(); } catch {} return false; }

    let alive = true;
    pipStopStream = () => {
      alive = false;
      try { reader.cancel?.()?.catch?.(() => {}); } catch {}
      try { track.stop?.(); } catch {}
    };

    (async () => {
      while (alive && pipTarget) {
        const res = await reader.read();
        if (!alive || res.done || !res.value) break;
        const vf = res.value;
        try {
          const bitmap = await win.createImageBitmap(vf);
          sendPipBitmap(bitmap);
        } catch {
          stopPipFeed();
          break;
        } finally {
          try { vf.close?.(); } catch {}
        }
      }
    })().catch(() => { stopPipFeed(); });
    return true;
  };

  const pumpPipFrame = async () => {
    if (!pipTarget || pipBusy || typeof win?.createImageBitmap !== 'function') return;
    const canvas = findLargestCanvas(ctx.doc);
    if (!canvas) return;
    if (isCanvasTransparent(ctx.doc, canvas) && !pipStopStream) {
      if (startStreamPipFeed(canvas)) {
        if (pipTimer) { clearInterval(pipTimer); pipTimer = 0; }
        return;
      }
    }
    pipBusy = true;
    try {
      const bitmap = await win.createImageBitmap(canvas);
      sendPipBitmap(bitmap);
    } catch {
      stopPipFeed();
    } finally {
      pipBusy = false;
    }
  };

  const onMessage = async ev => {
    const id = ev?.data?.id;
    if (typeof id !== 'string' || !id.startsWith('h5ve:tencent-')) return;
    if (ev.source !== win.parent && ev.source !== win.top) return;
    const replyOrigin = ev.origin && ev.origin !== 'null' ? ev.origin : '*';

    if (id === 'h5ve:tencent-capture') {
      const canvas = findLargestCanvas(ctx.doc);
      const dataUrl = canvas ? await grabCanvasFrame(ctx, canvas, Number(ev.data.angle) || 0) : null;
      try {
        ev.source.postMessage({ id: 'h5ve:tencent-capture-result', reqId: ev.data.reqId || '', ok: !!dataUrl, dataUrl }, replyOrigin);
      } catch {}
      return;
    }

    if (id === 'h5ve:tencent-pip-start') {
      stopPipFeed();
      pipTarget = ev.source;
      pipOrigin = replyOrigin;
      pumpPipFrame();
      pipTimer = setInterval(pumpPipFrame, PIP_FRAME_INTERVAL_MS);
      pipTimer?.unref?.();
      return;
    }

    if (id === 'h5ve:tencent-pip-stop') {
      stopPipFeed();
    }
  };

  win.addEventListener('message', onMessage, false);
  cleanups.push(() => {
    stopPipFeed();
    win.removeEventListener('message', onMessage, false);
  });
  return () => { for (const fn of cleanups.splice(0)) { try { fn(); } catch {} } };
};

export const createTencentAdapter = ctx => {
  const pipState = new WeakMap();
  let activeDocPip = null;

  const closeActiveDocPip = () => {
    if (!activeDocPip) return;
    const cur = activeDocPip;
    activeDocPip = null;
    cur.cleanup();
    try { if (!cur.win?.closed) cur.win?.close?.(); } catch {}
  };

  const syncTencentStorageVolume = (volume, muted) => {
    try {
      const ls = ctx.win?.localStorage;
      if (!ls) return;
      const vol = clamp(Number(volume) || 0, 0, 1);
      ls.setItem('thumbplayer-h5-volume', String(vol));
      ls.setItem('thumbplayer-h5-volume:muted', muted || vol <= 0 ? 'true' : 'false');
    } catch {}
  };

  const syncVolumeUi = (session, { volume, muted, boost, unmute, persist } = {}) => {
    const root = session?.shell || ctx.doc?.querySelector?.('#player-component, #main-player') || ctx.doc;
    const isMuted = unmute && (volume ?? Number(session?.video?.volume ?? 0)) > 0
      ? false
      : (muted ?? !!session?.video?.muted);
    const rawVol = volume ?? Number(session?.video?.volume ?? 0);
    const vol = clamp(Number.isFinite(rawVol) ? rawVol : 0, 0, 1);
    const pct = isMuted ? 0 : Math.round(vol * 100);

    if (persist || unmute) {
      syncTencentStorageVolume(vol, isMuted);
    }

    if (!root?.querySelector) return;
    const btn = root.querySelector('.txp_btn_volume');
    if (btn?.dataset) btn.dataset.status = isMuted || vol <= 0 ? 'mute' : 'normal';
    const text = root.querySelector('.txp_volume_text');
    if (text) text.textContent = String(pct);
    const curBar = root.querySelector('.txp_volume_range_current');
    if (curBar?.style) curBar.style.height = `${pct}%`;

    const gainVal = boost !== undefined
      ? linearToTencentGain(boost)
      : clamp(Number(session?.video?.volumeGain) || 0, 0, 2);
    const gainCur = root.querySelector('.txp_audio_gain_range_cur');
    if (gainCur?.style && Number.isFinite(gainVal)) {
      const gainPct = Math.round(clamp(gainVal / 2, 0, 1) * 100);
      gainCur.style.width = `${gainPct}%`;
    }
  };

  const syncFullscreenClasses = session => {
    const pc = ctx.query('#player-component') || session?.shell;
    const full = !!session?.fullScreen?.isFull?.();
    pc?.classList?.toggle?.('thumbplayer-fullscreen', full);
    const fsBtn = pc?.querySelector?.('.txp_btn_fullscreen');
    if (fsBtn?.dataset) fsBtn.dataset.status = String(full);
  };

  const syncWebFullscreenUi = session => {
    const pc = ctx.query('#player-component') || session?.shell;
    const full = !!session?.fullPage?._isFull;
    const webBtn = pc?.querySelector?.('.txp_btn_fake');
    if (webBtn?.dataset) webBtn.dataset.status = String(full);
  };

  const requestIframeCapture = (video, angle) => new Promise(resolve => {
    const targetWin = getFakeIframeWindow(video, ctx.doc);
    if (!targetWin?.postMessage) return resolve(null);
    const reqId = `txcap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    let settled = false;
    const finish = url => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ctx.win.removeEventListener('message', onMsg, false); } catch {}
      resolve(url || null);
    };
    const onMsg = ev => {
      if (ev?.data?.id === 'h5ve:tencent-capture-result' && ev.data.reqId === reqId) {
        finish(ev.data.ok ? ev.data.dataUrl : null);
      }
    };
    const timer = setTimeout(() => finish(null), CAPTURE_TIMEOUT_MS);
    timer?.unref?.();
    try {
      ctx.win.addEventListener('message', onMsg, false);
      targetWin.postMessage({ id: 'h5ve:tencent-capture', reqId, angle }, '*');
    } catch {
      finish(null);
    }
  });

  const openFakeDocPip = (session, v) => {
    const reqWin = ctx.win?.documentPictureInPicture?.requestWindow;
    if (typeof reqWin !== 'function') return false;
    if (activeDocPip) {
      closeActiveDocPip();
      return true;
    }

    const r = v.getBoundingClientRect?.();
    const vw = Number(v.videoWidth) || Number(r?.width) || 16;
    const vh = Number(v.videoHeight) || Number(r?.height) || 9;
    const width = 560;
    const height = Math.round(clamp(width * (vh / Math.max(1, vw)), 220, 480));
    const targetWin = getFakeIframeWindow(v, ctx.doc);

    // Call requestWindow synchronously inside keydown/click handler to keep user activation.
    let winPromise;
    try {
      winPromise = reqWin.call(ctx.win.documentPictureInPicture, { width, height });
    } catch {
      return false;
    }

    Promise.resolve(winPromise).then(pipWin => {
      if (!pipWin) return;
      const doc = pipWin.document;
      if (doc.documentElement) doc.documentElement.style.cssText = 'width:100%;height:100%;margin:0;background:#000;overflow:hidden;';
      if (doc.body) doc.body.style.cssText = 'width:100%;height:100%;margin:0;background:#000;overflow:hidden;display:flex;align-items:center;justify-content:center;';
      const canvas = doc.createElement('canvas');
      canvas.style.cssText = 'width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;display:block;cursor:pointer;';
      canvas.width = vw > 1 ? vw : 640;
      canvas.height = vh > 1 ? vh : 360;
      doc.body?.appendChild(canvas);
      const canvasCtx = canvas.getContext?.('2d');

      const onFrame = ev => {
        if (ev?.data?.id !== 'h5ve:tencent-pip-frame' || !ev.data.bitmap) return;
        const bmp = ev.data.bitmap;
        try {
          if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
            canvas.width = bmp.width;
            canvas.height = bmp.height;
          }
          canvasCtx?.clearRect(0, 0, canvas.width, canvas.height);
          canvasCtx?.drawImage(bmp, 0, 0);
        } finally {
          try { bmp.close?.(); } catch {}
        }
      };

      const onCanvasClick = () => { session?.playPause?.(); };
      const onPipKeyDown = e => {
        if (!session) return;
        const code = e.keyCode;
        if (code === 32) { e.preventDefault(); session.playPause?.(); }
        else if (code === 39) { e.preventDefault(); session.seekForward?.(); }
        else if (code === 37) { e.preventDefault(); session.seek?.(-session.getSeekSeconds?.(false, -1)); }
        else if (code === 38) { e.preventDefault(); session.adjustVolume?.((session.getVolumeStep?.(1) || 5) / 100); }
        else if (code === 40) { e.preventDefault(); session.adjustVolume?.(-(session.getVolumeStep?.(-1) || 5) / 100); }
        else if (code === 77) { e.preventDefault(); session.toggleMute?.(); }
        else if (code === 73 || code === 27) { e.preventDefault(); closeActiveDocPip(); }
      };

      const cleanup = () => {
        ctx.win.removeEventListener('message', onFrame, false);
        try { targetWin?.postMessage({ id: 'h5ve:tencent-pip-stop' }, '*'); } catch {}
        canvas.removeEventListener('click', onCanvasClick);
        pipWin.removeEventListener?.('keydown', onPipKeyDown);
        pipWin.removeEventListener?.('pagehide', onPageHide);
      };
      const onPageHide = () => {
        if (activeDocPip?.win === pipWin) activeDocPip = null;
        cleanup();
      };

      activeDocPip = { win: pipWin, cleanup };
      ctx.win.addEventListener('message', onFrame, false);
      canvas.addEventListener('click', onCanvasClick);
      pipWin.addEventListener?.('keydown', onPipKeyDown);
      pipWin.addEventListener?.('pagehide', onPageHide);
      try { targetWin?.postMessage({ id: 'h5ve:tencent-pip-start' }, '*'); } catch {}
    }).catch(() => {});

    return true;
  };

  return {
    id: 'tencent',
    match: () => ctx.host === 'v.qq.com' || ctx.host.endsWith('.v.qq.com') || isThumbplayerFrame(ctx),
    selectors: {
      media: 'fake-iframe-video, fake-frame-video',
      shell: SHELL_SELS,
      tipHost: TIP_HOST_SELS
    },
    flags: {
      scopedNextControl: true
    },
    getShell: video => video?.closest?.(SHELL_SELS) || ctx.query(SHELL_SELS),
    normalizeRate: (rate, session) => {
      if (!isTencentFakeMedia(session?.video)) return rate;
      const { min, max } = resolveFakeRateBounds(ctx);
      return Math.round(clamp(rate, min, max) * 100) / 100;
    },
    applyVolumeBoost: (session, gain) => {
      const v = session?.video;
      if (!v || !isTencentFakeMedia(v) || !('volumeGain' in v)) return null;
      const tencentGain = linearToTencentGain(gain);
      try {
        v.volumeGain = tencentGain;
        return { boosted: tencentGain > 0.001, nativeGain: true };
      } catch {
        return { boosted: false, refused: 'unsupported' };
      }
    },
    syncVolume: (session, state = {}) => syncVolumeUi(session, state),
    syncMute: (session, muted) => {
      syncTencentStorageVolume(session?.video?.volume ?? 0, !!muted);
      syncVolumeUi(session, { muted });
    },
    shouldUnmuteOnRestore: (_session, rem) => Number(rem) > 0,
    isWebFullscreen: session => !!(
      session?.fullPage?._isFull ||
      ctx.doc.querySelector?.('.txp_btn_fake')?.dataset?.status === 'true' ||
      ctx.doc.querySelector?.('.plugin_ctrl_txp_mode_fullscreen, .tvplayer-fake-fullscreeen')
    ),
    isDrmProtected: session => {
      const v = session?.video;
      if (!v) return false;
      const drmEl = ctx.query('.drm-recording-notice');
      const noticeVisible = !!(drmEl && getStyle(ctx.win, drmEl, 'display') !== 'none');
      return !!(v.mediaKeys || noticeVisible);
    },
    captureScreenshot: async (session, { drawAndExport, deliver }) => {
      const v = session?.video;
      if (!v || !isTencentFakeMedia(v)) return undefined;
      if (session.adapter?.isDrmProtected?.(session)) {
        session.showTip?.(ctx.MSG?.screenshotDrm || ctx.MSG?.screenshotFailed || 'Screenshot failed');
        return false;
      }

      const angle = Number(session.getRotation?.()) || 0;
      let dataUrl = null;

      // 1. Direct fake-iframe-video capture API when explicitly enabled by the page config
      const capType = v.getAttribute?.('capturetype') || v._config?.captureType;
      if (typeof v.captureVideo === 'function' && (capType === 'dataUrl' || capType === 'imageData')) {
        try {
          const captured = await v.captureVideo(0, 0, 0, 0);
          if (typeof captured === 'string' && captured.startsWith('data:image/')) {
            if (!angle) {
              dataUrl = captured;
            } else {
              const img = new (ctx.win.Image || Image)();
              await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
                img.src = captured;
              });
              const exported = await drawAndExport(ctx.doc, img, img.naturalWidth || img.width, img.naturalHeight || img.height, angle);
              await deliver(exported);
              session.showTip?.(ctx.MSG?.screenshot);
              return true;
            }
          }
        } catch {}
      }

      // 2. Capture live frame directly from the thumbplayer WASM iframe canvas
      if (!dataUrl) {
        dataUrl = await requestIframeCapture(v, angle);
      }

      if (dataUrl) {
        await deliver({ blob: null, dataUrl, readDataUrl: () => dataUrl });
        session.showTip?.(ctx.MSG?.screenshot);
        return true;
      }

      session.showTip?.(ctx.MSG?.screenshotFailed || 'Screenshot failed');
      return false;
    },
    controls: {
      fullscreen: session => {
        session?.fullScreen?.toggle?.();
        return true;
      },
      webFullscreen: (session, _ctx, opts) => {
        if (!session?.fullPage) return false;
        if (opts?.exit) {
          if (!session.fullPage._isFull) return true;
          session.fullPage.exit();
        } else {
          session.fullPage.toggle();
        }
        syncWebFullscreenUi(session);
        return true;
      },
      pip: session => {
        if (activeDocPip) {
          closeActiveDocPip();
          return true;
        }
        const nativePipWin = ctx.win?.documentPictureInPicture?.window || null;
        if (nativePipWin && !nativePipWin.closed) {
          const exitBtn = nativePipWin.document?.querySelector?.('.txp_btn_pip, [aria-label="画中画"]');
          if (exitBtn && typeof exitBtn.click === 'function') {
            try { exitBtn.click(); return true; } catch {}
          }
          try { nativePipWin.close?.(); return true; } catch {}
        }
        const nativeBtn = ctx.query?.('.txp_btn_pip, [aria-label="画中画"]');
        if (nativeBtn && !nativeBtn.classList?.contains?.('txp_none') &&
            !nativeBtn.classList?.contains?.('txp_disabled') && typeof nativeBtn.click === 'function') {
          try {
            nativeBtn.click();
            return true;
          } catch {}
        }
        const v = session?.video;
        if (!v || !isTencentFakeMedia(v)) return false;
        if (openFakeDocPip(session, v)) return true;
        if (typeof v.requestPictureInPicture !== 'function') return false;
        const active = !!pipState.get(v);
        if (active && typeof v.exitPictureInPicture === 'function') {
          pipState.set(v, false);
          Promise.resolve(v.exitPictureInPicture()).catch(() => {});
        } else {
          pipState.set(v, true);
          Promise.resolve(v.requestPictureInPicture()).catch(() => { pipState.set(v, false); });
        }
        return true;
      },
      next: () => {
        const url = extractEpisodeUrl(ctx.doc);
        if (!url) return false;
        try { ctx.loc?.assign?.(url); } catch { if (ctx.win?.location) ctx.win.location.href = url; }
        return true;
      }
    },
    onVideoChange(session) {
      const syncFs = () => syncFullscreenClasses(session);
      const syncVol = () => syncVolumeUi(session, {});
      if (isTencentFakeMedia(session.video) && !(session.boostedLevel > 1) && Number(session.video?.volumeGain) > 0) {
        try { session.video.volumeGain = 0; } catch {}
      }
      const enforceRememberedVol = () => {
        if (!session.shouldRememberVolume?.()) return;
        const rem = session.getRememberedVolume?.();
        if (rem === null) return;
        syncTencentStorageVolume(Math.min(rem, 1), rem <= 0);
        session.restoreRememberedVolume?.(2500);
      };
      ctx.doc.addEventListener?.('fullscreenchange', syncFs);
      ctx.doc.addEventListener?.('webkitfullscreenchange', syncFs);
      session.video?.addEventListener?.('volumechange', syncVol);
      for (const evt of ['loadedmetadata', 'canplay', 'playing']) {
        session.video?.addEventListener?.(evt, enforceRememberedVol);
      }
      const offWeb = ctx.bus?.on?.('switchWebFullscreen', () => setTimeout(() => syncWebFullscreenUi(session), 0));
      enforceRememberedVol();
      syncVol();
      return () => {
        closeActiveDocPip();
        ctx.doc.removeEventListener?.('fullscreenchange', syncFs);
        ctx.doc.removeEventListener?.('webkitfullscreenchange', syncFs);
        session.video?.removeEventListener?.('volumechange', syncVol);
        for (const evt of ['loadedmetadata', 'canplay', 'playing']) {
          session.video?.removeEventListener?.(evt, enforceRememberedVol);
        }
        offWeb?.();
      };
    },
    setup() {
      if (isThumbplayerFrame(ctx)) {
        return installThumbplayerFrameBridge(ctx);
      }
      if (ctx.GM?.getValue?.('rememberVolume', true) !== false) {
        const key = `volumeLevel:${ctx.domain || ctx.host || 'global'}`;
        const raw = ctx.GM?.getValue?.(key, null);
        const rem = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
        if (Number.isFinite(rem) && rem >= 0) {
          syncTencentStorageVolume(Math.min(rem, 1), rem <= 0);
        }
      }
      const styleNode = ctx.addStyle(TENCENT_CSS);
      const onUrl = () => ctx.bus?.emit?.('resolveVideoSession');
      const offUrl = ctx.bus?.on?.('urlchange', onUrl);
      return () => {
        closeActiveDocPip();
        styleNode?.remove?.();
        offUrl?.();
      };
    }
  };
};
