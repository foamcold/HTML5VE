export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const makeSpec = (key, def, min, max, step, dec, pos = true, posFb = true, fbKey = null) =>
  ({ key, def, min, max, step, dec, pos, posFb, fbKey });

export const SPECS = Object.freeze({
  seekSeconds: makeSpec('seekSeconds', 5, 0.1, 3600, 0.1, 2),
  seekLargeSeconds: makeSpec('seekLargeSeconds', 20, 0.1, 3600, 0.1, 2),
  seekBackSeconds: makeSpec('seekBackSeconds', 5, 0.1, 3600, 0.1, 2, true, true, 'seekSeconds'),
  seekForwardSeconds: makeSpec('seekForwardSeconds', 5, 0.1, 3600, 0.1, 2, true, true, 'seekSeconds'),
  seekBackLargeSeconds: makeSpec('seekBackLargeSeconds', 20, 0.1, 3600, 0.1, 2, true, true, 'seekLargeSeconds'),
  seekForwardLargeSeconds: makeSpec('seekForwardLargeSeconds', 20, 0.1, 3600, 0.1, 2, true, true, 'seekLargeSeconds'),
  volumeStep: makeSpec('volumeStep', 10, 1, 100, 1, 0),
  volumeDownStep: makeSpec('volumeDownStep', 10, 1, 100, 1, 0, true, true, 'volumeStep'),
  volumeUpStep: makeSpec('volumeUpStep', 10, 1, 100, 1, 0, true, true, 'volumeStep'),
  volumeLimit: makeSpec('volumeLimit', 100, 100, 300, 10, 0, true, false),
  defaultRate: makeSpec('defaultRate', 1, 0.1, 16, 0.1, 2),
  longPressRate: makeSpec('longPressRate', 3, 0.5, 16, 0.1, 2),
  digitPercent: makeSpec('digitSeekPercents', 0, 0, 100, 1, 2, false, false)
});

export const DEFAULT_DIGIT_PERCENTS = Object.freeze(Array.from({ length: 10 }, (_, i) => i * 10));

const toNumber = value => {
  try {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim()) return Number(value);
  } catch {}
  return NaN;
};

const roundSpec = (n, spec) => {
  const c = clamp(n, spec.min, spec.max);
  return spec.dec ? +c.toFixed(spec.dec) : Math.round(c);
};

export const normalizeSetting = (name, value, fallback) => {
  const spec = SPECS[name];
  const fb = toNumber(fallback === undefined ? spec.def : fallback);
  const safeFb = Number.isFinite(fb) && (!spec.posFb || fb > 0) ? roundSpec(fb, spec) : spec.def;
  const num = toNumber(value);
  return Number.isFinite(num) && (!spec.pos || num > 0) ? roundSpec(num, spec) : safeFb;
};

export const readRaw = (storage, key, fallback = null) => {
  try {
    return storage?.getValue?.(key, fallback);
  } catch {
    return fallback;
  }
};

export const writeRaw = (storage, key, value) => {
  if (typeof storage?.setValue !== 'function') return false;
  try {
    return storage.setValue(key, value) !== false;
  } catch {
    return false;
  }
};

export const getSetting = (storage, name) => {
  const spec = SPECS[name];
  const fb = spec.fbKey ? getSetting(storage, spec.fbKey) : spec.def;
  const raw = readRaw(storage, spec.key, null);
  return raw !== null && raw !== undefined && raw !== '' ? normalizeSetting(name, raw, fb) : fb;
};

export const setSetting = (storage, name, value) => {
  const spec = SPECS[name];
  return writeRaw(storage, spec.key, normalizeSetting(name, value, spec.def));
};

export const isSettingCustomized = (storage, name) => {
  const spec = SPECS[name];
  const raw = readRaw(storage, spec.key, null);
  return raw !== null && raw !== undefined && raw !== '' && normalizeSetting(name, raw, spec.def) !== spec.def;
};

export const normalizeDigitIndex = digit => {
  if (typeof digit === 'number' && Number.isInteger(digit) && digit >= 0 && digit <= 9) return digit;
  if (typeof digit === 'string' && /^\d$/.test(digit)) return Number(digit);
  return null;
};

const parseCollection = value => {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (!text) return null;
  if (!/^[\[{]/.test(text)) return value;
  try {
    return JSON.parse(text);
  } catch {
    return value;
  }
};

export const normalizeDigitPercents = (value, fallback = DEFAULT_DIGIT_PERCENTS) => {
  const src = parseCollection(value);
  const fbSrc = parseCollection(fallback);
  const pick = (col, i) => (col && typeof col === 'object' ? col[i] : undefined);
  return Array.from({ length: 10 }, (_, i) => {
    const fbVal = normalizeSetting('digitPercent', pick(fbSrc, i), DEFAULT_DIGIT_PERCENTS[i]);
    return normalizeSetting('digitPercent', pick(src, i), fbVal);
  });
};

export const getDigitPercents = storage =>
  normalizeDigitPercents(readRaw(storage, SPECS.digitPercent.key, null), DEFAULT_DIGIT_PERCENTS);

export const getDigitPercent = (storage, digit) => {
  const idx = normalizeDigitIndex(digit);
  return idx === null ? null : getDigitPercents(storage)[idx];
};

export const setDigitPercents = (storage, values) =>
  writeRaw(storage, SPECS.digitPercent.key, normalizeDigitPercents(values, DEFAULT_DIGIT_PERCENTS));

export const setDigitPercent = (storage, digit, value) => {
  const idx = normalizeDigitIndex(digit);
  if (idx === null) return false;
  const list = getDigitPercents(storage);
  list[idx] = normalizeSetting('digitPercent', value, list[idx]);
  return setDigitPercents(storage, list);
};

export const isDigitPercentCustomized = (storage, digit) => {
  const list = getDigitPercents(storage);
  const idx = normalizeDigitIndex(digit);
  if (idx !== null) return list[idx] !== DEFAULT_DIGIT_PERCENTS[idx];
  return list.some((v, i) => v !== DEFAULT_DIGIT_PERCENTS[i]);
};
