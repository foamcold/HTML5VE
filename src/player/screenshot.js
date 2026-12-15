import { captureViaGmXhr } from './mp4-capture.js';

const BLOB_REVOKE_MS = 15000;
const CORS_PROBE_TIMEOUT_MS = 4000;
const FRAME_RELAY_TIMEOUT_MS = 200;
const activeShots = new WeakSet();

const isSecurityError = err => {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || err || '');
  return name === 'SecurityError' || /tainted|cross[- ]?origin|security/i.test(msg);
};

const isHttpUrl = raw => /^https?:\/\//i.test(String(raw || '').trim());

const resolveMediaSrc = video => {
  const direct = String(video?.currentSrc || video?.src || '').trim();
  if (direct) return direct;
  try {
    const srcEl = video?.querySelector?.('source[src]');
    if (srcEl) return String(srcEl.src || srcEl.getAttribute?.('src') || '').trim();
  } catch {}
  return '';
};

const sanitizeFilenamePart = raw =>
  String(raw || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);

export const buildScreenshotFilename = (doc, video) => {
  const title = sanitizeFilenamePart(doc?.title);
  const sec = Number(video?.currentTime);
  const stamp = Number.isFinite(sec) && sec >= 0
    ? `${Math.floor(sec / 60)}m${String(Math.floor(sec % 60)).padStart(2, '0')}s`
    : Date.now().toString(36);
  const uniq = Date.now().toString(36).slice(-4);
  return `${title || 'h5ve'}_${stamp}_${uniq}.png`;
};

const measureSource = (source, fallbackRect = null) => {
  if (!source) return null;
  const tag = String(source.tagName || '').toUpperCase();
  let w = 0;
  let h = 0;
  if (tag === 'VIDEO') {
    w = Number(source.videoWidth) || 0;
    h = Number(source.videoHeight) || 0;
  } else if (tag === 'CANVAS') {
    w = Number(source.width) || 0;
    h = Number(source.height) || 0;
  } else if (typeof source.width === 'number' && typeof source.height === 'number') {
    w = source.width;
    h = source.height;
  }
  if ((w <= 0 || h <= 0) && fallbackRect) {
    const r = source.getBoundingClientRect?.();
    w = Math.round(Number(source.clientWidth) || Number(r?.width) || 0);
    h = Math.round(Number(source.clientHeight) || Number(r?.height) || 0);
  }
  return w > 0 && h > 0 ? { width: Math.round(w), height: Math.round(h) } : null;
};

const findFallbackCanvas = (shell, video) => {
  if (!shell?.querySelectorAll) return null;
  let best = null;
  let bestArea = 0;
  const vRect = video?.getBoundingClientRect?.();
  for (const el of Array.from(shell.querySelectorAll('canvas'))) {
    const w = Number(el.width) || 0;
    const h = Number(el.height) || 0;
    if (w < 64 || h < 64) continue;
    const r = el.getBoundingClientRect?.();
    const area = (r?.width || w) * (r?.height || h);
    if (vRect && r && r.width > 0 && r.height > 0) {
      const ow = Math.max(0, Math.min(r.right, vRect.right) - Math.max(r.left, vRect.left));
      const oh = Math.max(0, Math.min(r.bottom, vRect.bottom) - Math.max(r.top, vRect.top));
      if (ow * oh <= 0) continue;
    }
    if (area > bestArea) {
      best = el;
      bestArea = area;
    }
  }
  return best;
};

export const drawToCanvas = (doc, source, width, height, angle = 0) => {
  const canvas = doc.createElement('canvas');
  const norm = (((Math.round(Number(angle) / 90) * 90) % 360) + 360) % 360;
  const quarter = norm === 90 || norm === 270;
  canvas.width = quarter ? height : width;
  canvas.height = quarter ? width : height;
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) throw new Error('2D context unavailable');
  if (norm === 0) {
    ctx2d.drawImage(source, 0, 0, width, height);
  } else {
    ctx2d.save();
    ctx2d.translate(canvas.width / 2, canvas.height / 2);
    ctx2d.rotate((norm * Math.PI) / 180);
    ctx2d.drawImage(source, -width / 2, -height / 2, width, height);
    ctx2d.restore();
  }
  return canvas;
};

export const exportCanvas = canvas => new Promise((resolve, reject) => {
  let settled = false;
  const finish = (err, res) => {
    if (settled) return;
    settled = true;
    err ? reject(err) : resolve(res);
  };
  const readDataUrl = () => {
    const dataUrl = canvas.toDataURL?.('image/png');
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) return dataUrl;
    return null;
  };
  const fallbackDataUrl = () => {
    try {
      const dataUrl = readDataUrl();
      if (dataUrl) return finish(null, { blob: null, dataUrl, readDataUrl });
      finish(new Error('Empty canvas export'));
    } catch (err) {
      finish(err);
    }
  };
  if (typeof canvas.toBlob === 'function') {
    try {
      canvas.toBlob(blob => {
        if (blob) return finish(null, { blob, dataUrl: null, readDataUrl });
        fallbackDataUrl();
      }, 'image/png');
    } catch (err) {
      if (isSecurityError(err)) return finish(err);
      fallbackDataUrl();
    }
  } else {
    fallbackDataUrl();
  }
});

const blobToDataUrl = (win, blob) => new Promise((resolve, reject) => {
  const FR = win?.FileReader || (typeof FileReader !== 'undefined' ? FileReader : null);
  if (!FR || !blob) return reject(new Error('FileReader unavailable'));
  const reader = new FR();
  reader.onload = () => resolve(String(reader.result || ''));
  reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
  reader.readAsDataURL(blob);
});

const captureViaCorsProbe = (ctx, video, angle) => new Promise((resolve, reject) => {
  const src = resolveMediaSrc(video);
  if (!isHttpUrl(src)) return reject(Object.assign(new Error('Non-HTTP source'), { name: 'SecurityError' }));
  const probe = ctx.doc.createElement('video');
  let done = false;
  const cleanup = () => {
    clearTimeout(timer);
    probe.onloadeddata = probe.onloadedmetadata = probe.onseeked = probe.onerror = null;
    try { probe.pause?.(); } catch {}
    try { probe.removeAttribute?.('src'); probe.load?.(); } catch {}
  };
  const fail = err => {
    if (done) return;
    done = true;
    cleanup();
    reject(err);
  };
  const grab = async () => {
    if (done) return;
    const dims = measureSource(probe, false);
    if (!dims) return fail(new Error('Probe frame not ready'));
    try {
      const canvas = drawToCanvas(ctx.doc, probe, dims.width, dims.height, angle);
      const res = await exportCanvas(canvas);
      done = true;
      cleanup();
      resolve(res);
    } catch (err) {
      fail(err);
    }
  };
  const timer = setTimeout(() => fail(Object.assign(new Error('CORS probe timeout'), { name: 'SecurityError' })), CORS_PROBE_TIMEOUT_MS);
  timer?.unref?.();

  probe.crossOrigin = 'anonymous';
  probe.muted = true;
  probe.playsInline = true;
  probe.preload = 'auto';
  probe.onerror = () => fail(Object.assign(new Error('CORS probe blocked'), { name: 'SecurityError' }));
  const targetTime = Number(video.currentTime);
  probe.onloadedmetadata = () => {
    if (Number.isFinite(targetTime) && targetTime > 0.05) {
      probe.onseeked = () => grab();
      try { probe.currentTime = targetTime; } catch { grab(); }
    } else if (probe.readyState >= 2) {
      grab();
    } else {
      probe.onloadeddata = () => grab();
    }
  };
  probe.src = src;
  try { probe.load?.(); } catch {}
});

export const triggerAnchorDownload = (doc, win, href, filename, { revoke = false } = {}) => {
  const a = doc.createElement('a');
  a.onclick = ev => ev.stopPropagation();
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  if (a.dataset) a.dataset.h5veDownload = '1';
  a.style.display = 'none';
  const parent = doc.body || doc.documentElement;
  parent?.appendChild(a);
  a.click();
  a.remove();
  if (revoke) {
    const urlApi = win?.URL || (typeof URL !== 'undefined' ? URL : null);
    const t = setTimeout(() => { try { urlApi?.revokeObjectURL?.(href); } catch {} }, BLOB_REVOKE_MS);
    t?.unref?.();
  }
  return true;
};

const relayDownloadToTop = (ctx, dataUrl, filename) => new Promise(resolve => {
  if (ctx.isTop || !dataUrl || !ctx.win?.top?.postMessage) return resolve(false);
  const reqId = `ss_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  let settled = false;
  const finish = ok => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    try { ctx.win.removeEventListener('message', onAck, false); } catch {}
    resolve(ok);
  };
  const onAck = ev => {
    if (ev?.data?.id === 'h5ve:download-screenshot-ack' && ev.data.reqId === reqId) finish(true);
  };
  const timer = setTimeout(() => finish(false), FRAME_RELAY_TIMEOUT_MS);
  timer?.unref?.();
  try {
    ctx.win.addEventListener('message', onAck, false);
    ctx.win.top.postMessage({ id: 'h5ve:download-screenshot', dataUrl, filename, reqId }, '*');
  } catch {
    finish(false);
  }
});

const deliverScreenshot = async (ctx, exported, filename) => {
  const urlApi = ctx.win?.URL || (typeof URL !== 'undefined' ? URL : null);
  const getDataUrl = async () => {
    if (exported.dataUrl) return exported.dataUrl;
    if (exported.blob) {
      try { return await blobToDataUrl(ctx.win, exported.blob); } catch {}
    }
    try { return exported.readDataUrl?.() || null; } catch { return null; }
  };
  if (!ctx.isTop) {
    const dataUrl = await getDataUrl();
    if (dataUrl && await relayDownloadToTop(ctx, dataUrl, filename)) return true;
  }
  if (exported.blob && typeof urlApi?.createObjectURL === 'function') {
    try {
      const objUrl = urlApi.createObjectURL(exported.blob);
      return triggerAnchorDownload(ctx.doc, ctx.win, objUrl, filename, { revoke: true });
    } catch {}
  }
  const dataUrl = await getDataUrl();
  if (!dataUrl) throw new Error('Unable to create download URL');
  return triggerAnchorDownload(ctx.doc, ctx.win, dataUrl, filename);
};

const drawAndExport = async (doc, source, width, height, angle) => {
  const canvas = drawToCanvas(doc, source, width, height, angle);
  return await exportCanvas(canvas);
};

export const captureVideoScreenshot = async session => {
  const video = session?.video;
  const ctx = session?.ctx;
  if (!video || !ctx) return false;
  if (activeShots.has(video)) return false;
  activeShots.add(video);
  const MSG = ctx.MSG || {};
  const angle = Number(session.getRotation?.()) || 0;

  try {
    if (typeof session.adapter?.captureScreenshot === 'function') {
      const custom = await session.adapter.captureScreenshot(session, {
        drawAndExport,
        deliver: exported => deliverScreenshot(ctx, exported, buildScreenshotFilename(ctx.doc, video))
      });
      if (typeof custom === 'boolean') return custom;
    }

    let source = video;
    let dims = measureSource(video, Number(video.readyState) >= 2);
    if (!dims) {
      const canvasFallback = findFallbackCanvas(session.shell, video);
      if (canvasFallback) {
        source = canvasFallback;
        dims = measureSource(canvasFallback, false);
      }
    }
    if (!dims) {
      session.showTip?.(MSG.screenshotNotReady || MSG.screenshotFailed || 'Screenshot failed');
      return false;
    }

    let exported = null;
    let lastErr = null;

    // Stage 1: Direct 2D canvas draw & export
    try {
      exported = await drawAndExport(ctx.doc, source, dims.width, dims.height, angle);
    } catch (err) {
      lastErr = err;
    }

    // Stage 2: ImageBitmap fallback for non-CORS draw issues (e.g. hardware surface quirks)
    if (!exported && !isSecurityError(lastErr) && typeof ctx.win?.createImageBitmap === 'function') {
      try {
        const bmp = await ctx.win.createImageBitmap(source);
        try {
          exported = await drawAndExport(ctx.doc, bmp, bmp.width || dims.width, bmp.height || dims.height, angle);
        } finally {
          bmp?.close?.();
        }
      } catch (err) {
        lastErr = err;
      }
    }

    // Stage 3: Tainted cross-origin video -> retry via anonymous CORS probe <video>
    if (!exported && source === video && isSecurityError(lastErr)) {
      try {
        exported = await captureViaCorsProbe(ctx, video, angle);
      } catch (err) {
        lastErr = err;
      }
    }

    // Stage 4: Cross-origin media without CORS headers -> bypass CORS via GM_xmlhttpRequest
    // (Range + WebCodecs VideoDecoder for MP4s of any size, or small-blob decode fallback).
    if (!exported && source === video && isSecurityError(lastErr)) {
      const src = resolveMediaSrc(video);
      if (isHttpUrl(src) && typeof ctx.GM?.xhr === 'function') {
        try {
          exported = await captureViaGmXhr(
            ctx,
            video,
            src,
            angle,
            (srcEl, w, h, totalAngle) => drawAndExport(ctx.doc, srcEl, w, h, totalAngle)
          );
        } catch (err) {
          ctx.debug?.('GM_xhr screenshot fallback failed:', err);
          if (!isSecurityError(lastErr)) lastErr = err;
        }
      }
    }

    if (!exported) {
      const drm = !!(video.mediaKeys || session.adapter?.isDrmProtected?.(session));
      const tip = drm
        ? (MSG.screenshotDrm || MSG.screenshotFailed)
        : (isSecurityError(lastErr) ? (MSG.screenshotCors || MSG.screenshotFailed) : (MSG.screenshotFailed || 'Screenshot failed'));
      ctx.debug?.('screenshot failed:', lastErr);
      session.showTip?.(tip);
      return false;
    }

    try {
      const filename = buildScreenshotFilename(ctx.doc, video);
      await deliverScreenshot(ctx, exported, filename);
      session.showTip?.(MSG.screenshot);
      return true;
    } catch (err) {
      ctx.debug?.('screenshot download failed:', err);
      session.showTip?.(MSG.screenshotFailed || 'Screenshot failed');
      return false;
    }
  } finally {
    activeShots.delete(video);
  }
};
