const INITIAL_PROBE_BYTES = 65536;
const MAX_MOOV_BYTES = 32 * 1024 * 1024;
const MAX_GOP_BYTES = 24 * 1024 * 1024;
const MAX_SMALL_BLOB_BYTES = 40 * 1024 * 1024;
const MAX_GOP_SAMPLES = 320;
const XHR_TIMEOUT_MS = 12000;
const MAX_INDEX_CACHE = 3;

const mp4IndexCache = new Map();

const hex2 = n => (n & 0xff).toString(16).padStart(2, '0');
const pad2 = n => String(Number(n) || 0).padStart(2, '0');

const readAscii = (bytes, start, len) => {
  let s = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i]);
  return s;
};

const readU64 = (view, pos) => view.getUint32(pos) * 4294967296 + view.getUint32(pos + 4);

const readI64 = (view, pos) => {
  const hi = view.getInt32(pos);
  const lo = view.getUint32(pos + 4);
  return hi * 4294967296 + lo;
};

const parseContentRange = headers => {
  const m = String(headers || '').match(/content-range:\s*bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
  if (!m) return null;
  return {
    start: Number(m[1]),
    end: Number(m[2]),
    total: m[3] === '*' ? null : Number(m[3])
  };
};

const parseContentLength = headers => {
  const m = String(headers || '').match(/content-length:\s*(\d+)/i);
  return m ? Number(m[1]) : null;
};

const isIsoBmffHeader = bytes => {
  if (!bytes || bytes.length < 8) return false;
  const tag = readAscii(bytes, 4, 4);
  return tag === 'ftyp' || tag === 'moov' || tag === 'free' || tag === 'skip' || tag === 'wide' || tag === 'mdat' || tag === 'styp';
};

const cacheIndex = (url, index) => {
  if (!url || !index) return;
  if (mp4IndexCache.has(url)) mp4IndexCache.delete(url);
  mp4IndexCache.set(url, index);
  while (mp4IndexCache.size > MAX_INDEX_CACHE) {
    const oldest = mp4IndexCache.keys().next().value;
    mp4IndexCache.delete(oldest);
  }
};

const doXhrRange = (ctx, url, start, end, timeoutMs, withReferer = false) => new Promise((resolve, reject) => {
  if (typeof ctx?.GM?.xhr !== 'function') return reject(new Error('GM_xmlhttpRequest unavailable'));
  let settled = false;
  const finish = (err, res) => {
    if (settled) return;
    settled = true;
    err ? reject(err) : resolve(res);
  };
  const headers = { Range: `bytes=${start}-${end}` };
  if (withReferer && ctx?.loc?.href) headers.Referer = ctx.loc.href;
  ctx.GM.xhr({
    method: 'GET',
    url,
    headers,
    responseType: 'arraybuffer',
    timeout: timeoutMs,
    onload: async resp => {
      const status = Number(resp?.status) || 0;
      if (status && (status < 200 || status >= 400)) {
        return finish(Object.assign(new Error(`HTTP ${status}`), { status }));
      }
      const raw = resp?.response;
      let rawBuffer = raw;
      if (raw && typeof raw.arrayBuffer === 'function' && !(raw instanceof ArrayBuffer) && !ArrayBuffer.isView(raw)) {
        try { rawBuffer = await raw.arrayBuffer(); }
        catch (err) { return finish(err instanceof Error ? err : new Error('Invalid range response')); }
      }
      let bytes = rawBuffer instanceof ArrayBuffer
        ? new Uint8Array(rawBuffer)
        : (ArrayBuffer.isView(rawBuffer) ? new Uint8Array(rawBuffer.buffer, rawBuffer.byteOffset, rawBuffer.byteLength) : null);
      if (!bytes) return finish(new Error('Empty range response'));
      const cr = parseContentRange(resp?.responseHeaders);
      const contentLength = parseContentLength(resp?.responseHeaders);
      let total = cr?.total ?? (status === 200 ? (contentLength ?? bytes.length) : null);
      let rangeStart = cr?.start ?? 0;
      if (!cr && status === 200 && start > 0) {
        const requestedLength = end - start + 1;
        if (bytes.length >= end + 1) {
          bytes = bytes.subarray(start, end + 1);
          rangeStart = start;
        } else if (bytes.length === requestedLength) {
          // Some fetch/XHR shims return the requested slice with a 200 status
          // and omit Content-Range. Preserve its requested origin.
          rangeStart = start;
          total = contentLength === bytes.length ? null : (total ?? start + bytes.length);
        }
      }
      finish(null, { bytes, total, status, rangeStart });
    },
    onerror: err => finish(err instanceof Error ? err : new Error('XHR range failed')),
    ontimeout: () => finish(new Error('XHR range timeout'))
  });
});

export const xhrRange = async (ctx, url, start, end, timeoutMs = XHR_TIMEOUT_MS) => {
  try {
    return await doXhrRange(ctx, url, start, end, timeoutMs, false);
  } catch (err) {
    if (err?.status === 403 && ctx?.loc?.href) {
      return await doXhrRange(ctx, url, start, end, timeoutMs, true);
    }
    throw err;
  }
};

export const xhrBlob = (ctx, url, timeoutMs = XHR_TIMEOUT_MS) => new Promise((resolve, reject) => {
  if (typeof ctx?.GM?.xhr !== 'function') return reject(new Error('GM_xmlhttpRequest unavailable'));
  let settled = false;
  const finish = (err, res) => {
    if (settled) return;
    settled = true;
    err ? reject(err) : resolve(res);
  };
  ctx.GM.xhr({
    method: 'GET',
    url,
    responseType: 'blob',
    timeout: timeoutMs,
    onload: resp => {
      const status = Number(resp?.status) || 0;
      if (status && (status < 200 || status >= 400)) return finish(new Error(`HTTP ${status}`));
      const blob = resp?.response;
      if (!blob) return finish(new Error('Empty blob response'));
      finish(null, blob);
    },
    onerror: err => finish(err instanceof Error ? err : new Error('XHR blob failed')),
    ontimeout: () => finish(new Error('XHR blob timeout'))
  });
});

const iterBoxes = (bytes, view, start, end) => {
  const out = [];
  let p = start;
  const limit = Math.min(end, bytes.length);
  while (p + 8 <= limit) {
    let sz = view.getUint32(p);
    let hs = 8;
    if (sz === 1) {
      if (p + 16 > limit) break;
      sz = readU64(view, p + 8);
      hs = 16;
    } else if (sz === 0) {
      sz = limit - p;
    }
    if (!Number.isFinite(sz) || sz < hs) break;
    const type = readAscii(bytes, p + 4, 4);
    const boxEnd = p + sz;
    out.push({ type, start: p, bodyStart: p + hs, end: Math.min(limit, boxEnd), fullEnd: boxEnd, size: sz });
    if (boxEnd > limit || boxEnd <= p) break;
    p = boxEnd;
  }
  return out;
};

const findBox = (bytes, view, start, end, type) =>
  iterBoxes(bytes, view, start, end).find(b => b.type === type) || null;

const findAllBoxes = (bytes, view, start, end, type) =>
  iterBoxes(bytes, view, start, end).filter(b => b.type === type);

const readBoxHeaderAt = (bytes, view, pos) => {
  if (pos + 8 > bytes.length) return null;
  let sz = view.getUint32(pos);
  let hs = 8;
  if (sz === 1) {
    if (pos + 16 > bytes.length) return null;
    sz = readU64(view, pos + 8);
    hs = 16;
  }
  if (!Number.isFinite(sz) || sz < 8) return null;
  return { type: readAscii(bytes, pos + 4, 4), size: sz, hs };
};

const locateAndFetchMoov = async (ctx, url) => {
  const head = await xhrRange(ctx, url, 0, INITIAL_PROBE_BYTES - 1);
  const totalSize = head.total;
  const firstBytes = head.bytes;
  if (!isIsoBmffHeader(firstBytes)) {
    return { notMp4: true, totalSize, headBytes: firstBytes };
  }

  let winStart = 0;
  let winBytes = firstBytes;
  let pos = 0;

  for (let hop = 0; hop < 16; hop++) {
    if (pos < winStart || pos + 16 > winStart + winBytes.length) {
      if (totalSize !== null && pos >= totalSize) break;
      const fetchEnd = totalSize !== null ? Math.min(totalSize - 1, pos + INITIAL_PROBE_BYTES - 1) : pos + INITIAL_PROBE_BYTES - 1;
      const chunk = await xhrRange(ctx, url, pos, fetchEnd);
      winStart = pos;
      winBytes = chunk.bytes;
      if (winBytes.length < 8) break;
    }

    const view = new DataView(winBytes.buffer, winBytes.byteOffset, winBytes.byteLength);
    const hdr = readBoxHeaderAt(winBytes, view, pos - winStart);
    if (!hdr) break;

    const boxSize = hdr.size === 0 && totalSize !== null ? totalSize - pos : hdr.size;
    if (hdr.type === 'moov') {
      if (boxSize > MAX_MOOV_BYTES) throw new Error('MP4 moov too large');
      const relStart = pos - winStart;
      if (relStart >= 0 && relStart + boxSize <= winBytes.length) {
        return { moovBytes: winBytes.subarray(relStart, relStart + boxSize), totalSize };
      }
      const moovResp = await xhrRange(ctx, url, pos, pos + boxSize - 1);
      return { moovBytes: moovResp.bytes, totalSize };
    }

    if (!boxSize || boxSize < hdr.hs) break;
    pos += boxSize;
  }

  // Fallback for trailing moov when an earlier mdat had size=0 or unexpected layout
  if (totalSize !== null && totalSize > INITIAL_PROBE_BYTES) {
    const tailStart = Math.max(0, totalSize - Math.min(totalSize, 8 * 1024 * 1024));
    const tail = await xhrRange(ctx, url, tailStart, totalSize - 1);
    const tb = tail.bytes;
    const tv = new DataView(tb.buffer, tb.byteOffset, tb.byteLength);
    for (let i = 0; i + 8 <= tb.length; i++) {
      if (tb[i + 4] === 0x6d && tb[i + 5] === 0x6f && tb[i + 6] === 0x6f && tb[i + 7] === 0x76) {
        const sz = tv.getUint32(i);
        if (sz >= 64 && sz <= MAX_MOOV_BYTES && i + sz <= tb.length) {
          return { moovBytes: tb.subarray(i, i + sz), totalSize };
        }
      }
    }
  }

  return { notMp4: true, totalSize };
};

const parseTkhdRotation = (view, tkhd) => {
  if (!tkhd || tkhd.end - tkhd.bodyStart < 72) return 0;
  const ver = view.getUint8(tkhd.bodyStart);
  const matrixOff = tkhd.bodyStart + (ver === 1 ? 52 : 40);
  if (matrixOff + 36 > tkhd.end) return 0;
  const a = view.getInt32(matrixOff) / 65536;
  const b = view.getInt32(matrixOff + 4) / 65536;
  const c = view.getInt32(matrixOff + 12) / 65536;
  const d = view.getInt32(matrixOff + 16) / 65536;
  if (Math.abs(a) < 0.1 && Math.abs(d) < 0.1) {
    if (b > 0.5 && c < -0.5) return 90;
    if (b < -0.5 && c > 0.5) return 270;
  }
  if (a < -0.5 && d < -0.5) return 180;
  return 0;
};

const parseHevcCodec = (entryType, body) => {
  if (body.length < 23) return null;
  const profileSpace = (body[1] >> 6) & 0x03;
  const tierFlag = (body[1] >> 5) & 0x01;
  const profileIdc = body[1] & 0x1f;
  const compat = ((body[2] << 24) | (body[3] << 16) | (body[4] << 8) | body[5]) >>> 0;
  // Reverse 32 bits of profile_compatibility_flags for RFC 6381 hex representation
  let rev = 0;
  for (let i = 0; i < 32; i++) rev = (rev << 1) | ((compat >>> i) & 1);
  rev = rev >>> 0;
  const levelIdc = body[12];
  const spaceStr = ['', 'A', 'B', 'C'][profileSpace] || '';
  const tierStr = tierFlag ? 'H' : 'L';
  const constraints = [];
  for (let i = 6; i < 12; i++) constraints.push(body[i]);
  while (constraints.length > 1 && constraints[constraints.length - 1] === 0) constraints.pop();
  const cStr = constraints.map(x => x.toString(16).toUpperCase()).join('.');
  return `${entryType}.${spaceStr}${profileIdc}.${rev.toString(16).toUpperCase()}.${tierStr}${levelIdc}.${cStr}`;
};

const parseVisualSampleEntry = (bytes, view, stsd) => {
  if (!stsd || stsd.end - stsd.bodyStart < 16) return null;
  const entryCount = view.getUint32(stsd.bodyStart + 4);
  if (entryCount < 1) return null;
  const entry = iterBoxes(bytes, view, stsd.bodyStart + 8, stsd.end)[0];
  if (!entry || entry.end - entry.bodyStart < 78) return null;

  const codedWidth = view.getUint16(entry.bodyStart + 24);
  const codedHeight = view.getUint16(entry.bodyStart + 26);
  const childStart = entry.bodyStart + 78;

  if (entry.type === 'avc1' || entry.type === 'avc3') {
    const avcC = findBox(bytes, view, childStart, entry.end, 'avcC');
    if (!avcC || avcC.end - avcC.bodyStart < 4) return null;
    const desc = bytes.slice(avcC.bodyStart, avcC.end);
    const codec = `avc1.${hex2(desc[1])}${hex2(desc[2])}${hex2(desc[3])}`;
    return { codec, description: desc, codedWidth, codedHeight };
  }

  if (entry.type === 'hvc1' || entry.type === 'hev1') {
    const hvcC = findBox(bytes, view, childStart, entry.end, 'hvcC');
    if (!hvcC) return null;
    const desc = bytes.slice(hvcC.bodyStart, hvcC.end);
    const codec = parseHevcCodec(entry.type, desc);
    return codec ? { codec, description: desc, codedWidth, codedHeight } : null;
  }

  if (entry.type === 'vp09') {
    const vpcC = findBox(bytes, view, childStart, entry.end, 'vpcC');
    if (!vpcC || vpcC.end - vpcC.bodyStart < 8) return null;
    const profile = bytes[vpcC.bodyStart + 4];
    const level = bytes[vpcC.bodyStart + 5];
    const bitDepth = (bytes[vpcC.bodyStart + 6] >> 4) & 0x0f;
    return { codec: `vp09.${pad2(profile)}.${pad2(level)}.${pad2(bitDepth || 8)}`, codedWidth, codedHeight };
  }

  if (entry.type === 'av01') {
    const av1C = findBox(bytes, view, childStart, entry.end, 'av1C');
    if (!av1C || av1C.end - av1C.bodyStart < 4) return null;
    const b1 = bytes[av1C.bodyStart + 1];
    const b2 = bytes[av1C.bodyStart + 2];
    const seqProfile = (b1 >> 5) & 0x07;
    const seqLevel = b1 & 0x1f;
    const tier = (b2 >> 7) & 1 ? 'H' : 'M';
    const highBit = (b2 >> 6) & 1;
    const twelveBit = (b2 >> 5) & 1;
    const bitDepth = seqProfile === 2 && highBit ? (twelveBit ? 12 : 10) : (highBit ? 10 : 8);
    return {
      codec: `av01.${seqProfile}.${pad2(seqLevel)}${tier}.${pad2(bitDepth)}`,
      description: bytes.slice(av1C.bodyStart, av1C.end),
      codedWidth,
      codedHeight
    };
  }

  return null;
};

export const parseMp4Moov = moovBytes => {
  const view = new DataView(moovBytes.buffer, moovBytes.byteOffset, moovBytes.byteLength);
  const root = iterBoxes(moovBytes, view, 0, moovBytes.length)[0];
  if (!root || root.type !== 'moov') return null;

  const mvhd = findBox(moovBytes, view, root.bodyStart, root.end, 'mvhd');
  let movieTimescale = 1000;
  if (mvhd && mvhd.end - mvhd.bodyStart >= 24) {
    const ver = view.getUint8(mvhd.bodyStart);
    movieTimescale = view.getUint32(mvhd.bodyStart + (ver === 1 ? 20 : 12)) || 1000;
  }

  for (const trak of findAllBoxes(moovBytes, view, root.bodyStart, root.end, 'trak')) {
    const mdia = findBox(moovBytes, view, trak.bodyStart, trak.end, 'mdia');
    const hdlr = mdia && findBox(moovBytes, view, mdia.bodyStart, mdia.end, 'hdlr');
    if (!hdlr || hdlr.end - hdlr.bodyStart < 12) continue;
    if (readAscii(moovBytes, hdlr.bodyStart + 8, 4) !== 'vide') continue;

    const tkhd = findBox(moovBytes, view, trak.bodyStart, trak.end, 'tkhd');
    const trackRotation = parseTkhdRotation(view, tkhd);

    const mdhd = findBox(moovBytes, view, mdia.bodyStart, mdia.end, 'mdhd');
    if (!mdhd || mdhd.end - mdhd.bodyStart < 24) continue;
    const mdVer = view.getUint8(mdhd.bodyStart);
    const timescale = view.getUint32(mdhd.bodyStart + (mdVer === 1 ? 20 : 12)) || 1000;

    let editMediaTime = 0;
    let editDelayTicks = 0;
    const edts = findBox(moovBytes, view, trak.bodyStart, trak.end, 'edts');
    const elst = edts && findBox(moovBytes, view, edts.bodyStart, edts.end, 'elst');
    if (elst && elst.end - elst.bodyStart >= 8) {
      const eVer = view.getUint8(elst.bodyStart);
      const count = view.getUint32(elst.bodyStart + 4);
      let ep = elst.bodyStart + 8;
      const step = eVer === 1 ? 20 : 12;
      for (let i = 0; i < count && ep + step <= elst.end; i++, ep += step) {
        const segDur = eVer === 1 ? readU64(view, ep) : view.getUint32(ep);
        const mediaTime = eVer === 1 ? readI64(view, ep + 8) : view.getInt32(ep + 4);
        if (mediaTime < 0) {
          editDelayTicks += Math.round((segDur / movieTimescale) * timescale);
        } else {
          editMediaTime = mediaTime;
          break;
        }
      }
    }

    const minf = findBox(moovBytes, view, mdia.bodyStart, mdia.end, 'minf');
    const stbl = minf && findBox(moovBytes, view, minf.bodyStart, minf.end, 'stbl');
    if (!stbl) continue;

    const stsd = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stsd');
    const codecInfo = parseVisualSampleEntry(moovBytes, view, stsd);
    if (!codecInfo) continue;

    const sttsBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stts');
    const stszBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stsz');
    const stscBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stsc');
    const stcoBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stco');
    const co64Box = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'co64');
    if (!sttsBox || !stszBox || !stscBox || (!stcoBox && !co64Box)) continue;

    // stts
    const sttsCount = view.getUint32(sttsBox.bodyStart + 4);
    const stts = [];
    for (let i = 0, p = sttsBox.bodyStart + 8; i < sttsCount && p + 8 <= sttsBox.end; i++, p += 8) {
      stts.push({ count: view.getUint32(p), delta: view.getUint32(p + 4) });
    }

    // ctts (optional)
    const cttsBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'ctts');
    const ctts = [];
    if (cttsBox && cttsBox.end - cttsBox.bodyStart >= 8) {
      const cVer = view.getUint8(cttsBox.bodyStart);
      const cCount = view.getUint32(cttsBox.bodyStart + 4);
      for (let i = 0, p = cttsBox.bodyStart + 8; i < cCount && p + 8 <= cttsBox.end; i++, p += 8) {
        ctts.push({
          count: view.getUint32(p),
          offset: cVer === 1 ? view.getInt32(p + 4) : view.getUint32(p + 4)
        });
      }
    }

    // stss (optional; absent means all samples are sync)
    const stssBox = findBox(moovBytes, view, stbl.bodyStart, stbl.end, 'stss');
    let syncSamples = null;
    if (stssBox && stssBox.end - stssBox.bodyStart >= 8) {
      const sCount = view.getUint32(stssBox.bodyStart + 4);
      syncSamples = new Uint32Array(Math.min(sCount, Math.floor((stssBox.end - stssBox.bodyStart - 8) / 4)));
      for (let i = 0, p = stssBox.bodyStart + 8; i < syncSamples.length; i++, p += 4) {
        syncSamples[i] = view.getUint32(p);
      }
    }

    // stsz
    const fixedSize = view.getUint32(stszBox.bodyStart + 4);
    const sampleCount = view.getUint32(stszBox.bodyStart + 8);
    if (!sampleCount) continue;
    let sampleSizes = null;
    if (fixedSize === 0) {
      const avail = Math.min(sampleCount, Math.floor((stszBox.end - stszBox.bodyStart - 12) / 4));
      sampleSizes = new Uint32Array(avail);
      for (let i = 0, p = stszBox.bodyStart + 12; i < avail; i++, p += 4) {
        sampleSizes[i] = view.getUint32(p);
      }
    }

    // stsc
    const scCount = view.getUint32(stscBox.bodyStart + 4);
    const stsc = [];
    for (let i = 0, p = stscBox.bodyStart + 8; i < scCount && p + 12 <= stscBox.end; i++, p += 12) {
      stsc.push({ firstChunk: view.getUint32(p), samplesPerChunk: view.getUint32(p + 4) });
    }
    if (!stsc.length) continue;

    // stco / co64
    let chunkOffsets;
    if (co64Box) {
      const n = Math.min(view.getUint32(co64Box.bodyStart + 4), Math.floor((co64Box.end - co64Box.bodyStart - 8) / 8));
      chunkOffsets = new Float64Array(n);
      for (let i = 0, p = co64Box.bodyStart + 8; i < n; i++, p += 8) chunkOffsets[i] = readU64(view, p);
    } else {
      const n = Math.min(view.getUint32(stcoBox.bodyStart + 4), Math.floor((stcoBox.end - stcoBox.bodyStart - 8) / 4));
      chunkOffsets = new Float64Array(n);
      for (let i = 0, p = stcoBox.bodyStart + 8; i < n; i++, p += 4) chunkOffsets[i] = view.getUint32(p);
    }

    return {
      ...codecInfo,
      trackRotation,
      timescale,
      editMediaTime,
      editDelayTicks,
      sampleCount: sampleSizes ? sampleSizes.length : sampleCount,
      fixedSize,
      sampleSizes,
      stts,
      ctts,
      syncSamples,
      stsc,
      chunkOffsets
    };
  }
  return null;
};

const getSampleSize = (track, idx) => (track.fixedSize > 0 ? track.fixedSize : (track.sampleSizes[idx] || 0));

const findSampleAtTick = (track, targetTick) => {
  let sample = 0;
  let dts = 0;
  for (const run of track.stts) {
    const dur = run.count * run.delta;
    if (dts + dur > targetTick && run.delta > 0) {
      const step = Math.floor((targetTick - dts) / run.delta);
      return Math.min(track.sampleCount - 1, sample + Math.max(0, step));
    }
    dts += dur;
    sample += run.count;
  }
  return Math.max(0, track.sampleCount - 1);
};

const findPrecedingSyncSample = (track, targetSample) => {
  const ss = track.syncSamples;
  if (!ss) return targetSample;
  if (!ss.length) return 0;
  const targetOneBased = targetSample + 1;
  let lo = 0;
  let hi = ss.length - 1;
  let best = ss[0];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ss[mid] <= targetOneBased) {
      best = ss[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, Math.min(targetSample, best - 1));
};

const computeSampleTimings = (track, fromIdx, toIdx) => {
  const out = new Array(toIdx - fromIdx + 1);
  // 1. DTS & delta via stts
  let idx = 0;
  let dts = 0;
  for (const run of track.stts) {
    const runEnd = idx + run.count;
    if (runEnd <= fromIdx) {
      dts += run.count * run.delta;
      idx = runEnd;
      continue;
    }
    const startI = Math.max(fromIdx, idx);
    const endI = Math.min(toIdx + 1, runEnd);
    let curDts = dts + (startI - idx) * run.delta;
    for (let s = startI; s < endI; s++) {
      out[s - fromIdx] = { dts: curDts, pts: curDts, delta: run.delta };
      curDts += run.delta;
    }
    dts += run.count * run.delta;
    idx = runEnd;
    if (idx > toIdx) break;
  }
  // 2. CTS offset via ctts
  if (track.ctts.length) {
    let ci = 0;
    for (const run of track.ctts) {
      const runEnd = ci + run.count;
      if (runEnd <= fromIdx) { ci = runEnd; continue; }
      const startI = Math.max(fromIdx, ci);
      const endI = Math.min(toIdx + 1, runEnd);
      for (let s = startI; s < endI; s++) out[s - fromIdx].pts += run.offset;
      ci = runEnd;
      if (ci > toIdx) break;
    }
  }
  return out;
};

const locateSampleBytes = (track, fromIdx, toIdx) => {
  const result = [];
  const totalChunks = track.chunkOffsets.length;
  let sampleCursor = 0;

  for (let r = 0; r < track.stsc.length; r++) {
    const firstChunk = track.stsc[r].firstChunk - 1;
    const nextChunk = r + 1 < track.stsc.length ? track.stsc[r + 1].firstChunk - 1 : totalChunks;
    const perChunk = track.stsc[r].samplesPerChunk;
    const runChunks = Math.max(0, nextChunk - firstChunk);
    const runSamples = runChunks * perChunk;

    if (sampleCursor + runSamples <= fromIdx) {
      sampleCursor += runSamples;
      continue;
    }

    const startChunkOffset = Math.floor((Math.max(fromIdx, sampleCursor) - sampleCursor) / perChunk);
    for (let c = firstChunk + startChunkOffset; c < nextChunk && sampleCursor <= toIdx; c++) {
      const chunkStartSample = sampleCursor + (c - firstChunk) * perChunk;
      let byteOff = track.chunkOffsets[c];
      for (let k = 0; k < perChunk; k++) {
        const sIdx = chunkStartSample + k;
        if (sIdx > toIdx) break;
        const size = getSampleSize(track, sIdx);
        if (sIdx >= fromIdx) {
          result.push({ sampleIndex: sIdx, offset: byteOff, size });
        }
        byteOff += size;
      }
      if (chunkStartSample + perChunk > toIdx) return result;
    }
    sampleCursor += runSamples;
    if (sampleCursor > toIdx) break;
  }
  return result;
};

export const buildSamplePlan = (track, targetSec) => {
  const sec = Math.max(0, Number(targetSec) || 0);
  const movieSec = Math.max(0, sec - track.editDelayTicks / track.timescale);
  const targetTick = Math.round(movieSec * track.timescale) + track.editMediaTime;

  const targetSample = findSampleAtTick(track, targetTick);
  const syncSample = findPrecedingSyncSample(track, targetSample);
  const extraTail = track.ctts.length ? 8 : 0;
  const maxEnd = Math.min(track.sampleCount - 1, syncSample + MAX_GOP_SAMPLES - 1);
  const endSample = Math.min(maxEnd, targetSample + extraTail);

  const locations = locateSampleBytes(track, syncSample, endSample);
  const timings = computeSampleTimings(track, syncSample, endSample);
  return { targetTick, targetSample, syncSample, endSample, locations, timings };
};

const fetchLocationsBuffer = async (ctx, url, locations) => {
  if (!locations.length) throw new Error('No video samples located');
  let minByte = Infinity;
  let maxByte = 0;
  for (const loc of locations) {
    if (loc.size <= 0) continue;
    if (loc.offset < minByte) minByte = loc.offset;
    if (loc.offset + loc.size > maxByte) maxByte = loc.offset + loc.size;
  }
  if (!Number.isFinite(minByte) || maxByte <= minByte) throw new Error('Invalid sample byte span');
  if (maxByte - minByte > MAX_GOP_BYTES) throw new Error('GOP byte span exceeds limit');
  const resp = await xhrRange(ctx, url, minByte, maxByte - 1);
  return { baseOffset: minByte, bytes: resp.bytes };
};

const decodeTargetFrame = async (win, track, plan, sampleBuf) => {
  const VD = win?.VideoDecoder || (typeof VideoDecoder !== 'undefined' ? VideoDecoder : null);
  const EVC = win?.EncodedVideoChunk || (typeof EncodedVideoChunk !== 'undefined' ? EncodedVideoChunk : null);
  if (typeof VD !== 'function' || typeof EVC !== 'function') {
    throw new Error('WebCodecs VideoDecoder unavailable');
  }

  const config = {
    codec: track.codec,
    ...(track.description ? { description: track.description } : {}),
    ...(track.codedWidth ? { codedWidth: track.codedWidth } : {}),
    ...(track.codedHeight ? { codedHeight: track.codedHeight } : {})
  };
  if (typeof VD.isConfigSupported === 'function') {
    const sup = await VD.isConfigSupported(config);
    if (!sup?.supported) throw new Error(`Unsupported codec ${track.codec}`);
  }

  const targetUs = Math.round((plan.targetTick / track.timescale) * 1e6);
  const frames = [];
  let decodeError = null;
  const decoder = new VD({
    output: frame => frames.push(frame),
    error: err => { decodeError = err || new Error('Decode failed'); }
  });

  try {
    decoder.configure(config);
    for (let i = 0; i < plan.locations.length; i++) {
      const loc = plan.locations[i];
      const timing = plan.timings[i] || { pts: 0, delta: 0 };
      const rel = loc.offset - sampleBuf.baseOffset;
      if (rel < 0 || rel + loc.size > sampleBuf.bytes.length) continue;
      const chunkBytes = sampleBuf.bytes.subarray(rel, rel + loc.size);
      const isKey = i === 0;
      const tsUs = Math.round((timing.pts / track.timescale) * 1e6);
      const durUs = Math.max(0, Math.round((timing.delta / track.timescale) * 1e6));
      decoder.decode(new EVC({ type: isKey ? 'key' : 'delta', timestamp: tsUs, duration: durUs, data: chunkBytes }));
    }
    await decoder.flush();
    if (decodeError) throw decodeError;
    if (!frames.length) throw new Error('No decoded frame');

    let best = frames[0];
    let bestDiff = Math.abs((best.timestamp ?? 0) - targetUs);
    for (let i = 1; i < frames.length; i++) {
      const diff = Math.abs((frames[i].timestamp ?? 0) - targetUs);
      if (diff <= bestDiff) {
        bestDiff = diff;
        best = frames[i];
      }
    }
    for (const f of frames) {
      if (f !== best) { try { f.close?.(); } catch {} }
    }
    return best;
  } catch (err) {
    for (const f of frames) { try { f.close?.(); } catch {} }
    throw err;
  } finally {
    try { decoder.close?.(); } catch {}
  }
};

const captureSmallBlobViaXhr = async (ctx, url, targetTime, drawAndExport, userAngle) => {
  const blob = await xhrBlob(ctx, url);
  const urlApi = ctx.win?.URL || (typeof URL !== 'undefined' ? URL : null);
  if (!blob || typeof urlApi?.createObjectURL !== 'function') throw new Error('Blob URL unavailable');
  const objUrl = urlApi.createObjectURL(blob);
  const v = ctx.doc.createElement('video');
  try {
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err, res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        v.onloadedmetadata = v.onloadeddata = v.onseeked = v.onerror = null;
        err ? reject(err) : resolve(res);
      };
      const timer = setTimeout(() => finish(new Error('Blob video decode timeout')), XHR_TIMEOUT_MS);
      timer?.unref?.();
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.onerror = () => finish(new Error('Blob video load failed'));
      const grab = async () => {
        const w = Number(v.videoWidth) || 0;
        const h = Number(v.videoHeight) || 0;
        if (!w || !h) return finish(new Error('Blob video frame not ready'));
        try { finish(null, await drawAndExport(v, w, h, userAngle)); } catch (err) { finish(err); }
      };
      v.onloadedmetadata = () => {
        if (Number.isFinite(targetTime) && targetTime > 0.05) {
          v.onseeked = () => grab();
          try { v.currentTime = targetTime; } catch { grab(); }
        } else if (v.readyState >= 2) {
          grab();
        } else {
          v.onloadeddata = () => grab();
        }
      };
      v.src = objUrl;
      try { v.load?.(); } catch {}
    });
  } finally {
    try { v.pause?.(); v.removeAttribute?.('src'); v.load?.(); } catch {}
    try { urlApi.revokeObjectURL?.(objUrl); } catch {}
  }
};

export const captureViaGmXhr = async (ctx, video, src, userAngle, drawAndExport) => {
  if (typeof ctx?.GM?.xhr !== 'function') throw new Error('GM_xmlhttpRequest unavailable');
  const targetTime = Number(video?.currentTime) || 0;

  let track = mp4IndexCache.get(src) || null;
  let totalSize = null;
  let notMp4 = false;

  if (!track) {
    const located = await locateAndFetchMoov(ctx, src);
    totalSize = located.totalSize;
    if (located.notMp4) {
      notMp4 = true;
    } else {
      track = parseMp4Moov(located.moovBytes);
      if (!track) notMp4 = true;
      else cacheIndex(src, track);
    }
  }

  if (track) {
    try {
      const plan = buildSamplePlan(track, targetTime);
      const sampleBuf = await fetchLocationsBuffer(ctx, src, plan.locations);
      const frame = await decodeTargetFrame(ctx.win, track, plan, sampleBuf);
      try {
        const w = Number(frame.displayWidth) || Number(frame.codedWidth) || Number(video?.videoWidth) || track.codedWidth;
        const h = Number(frame.displayHeight) || Number(frame.codedHeight) || Number(video?.videoHeight) || track.codedHeight;
        const totalAngle = ((Number(userAngle) || 0) + (Number(track.trackRotation) || 0)) % 360;
        return await drawAndExport(frame, w, h, totalAngle);
      } finally {
        try { frame.close?.(); } catch {}
      }
    } catch (err) {
      if (totalSize !== null && totalSize <= MAX_SMALL_BLOB_BYTES) {
        return await captureSmallBlobViaXhr(ctx, src, targetTime, drawAndExport, userAngle);
      }
      throw err;
    }
  }

  if (notMp4 && (totalSize === null || totalSize <= MAX_SMALL_BLOB_BYTES)) {
    return await captureSmallBlobViaXhr(ctx, src, targetTime, drawAndExport, userAngle);
  }
  throw Object.assign(new Error('Unsupported cross-origin media stream'), { name: 'SecurityError' });
};
