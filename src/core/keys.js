export const SHIFT_MASK = 1024;
export const CTRL_MASK = 2048;
export const ALT_MASK = 4096;
export const META_MASK = 8192;
export const HOLD_DELAY = 250;
export const MOUSE_OFFSET = 65536;
export const MOUSE_BUTTON_MAX = 4;
export const MOUSE_DBL_OFFSET = 65568;
export const MOUSE_DBL_BUTTON_MAX = 0;
export const MAX_KEY_ID = MOUSE_DBL_OFFSET + MOUSE_DBL_BUTTON_MAX + 1;
export const MAX_KB_KEY_ID = SHIFT_MASK + CTRL_MASK + ALT_MASK + META_MASK + SHIFT_MASK;
export const MODIFIER_CODES = new Set([16, 17, 18, 91, 92, 224]);

// [keyCode, label, event.key aliases, event.code aliases]
const KEY_SPECS = [
  [6, 'Help', ['Help'], ['Help']],
  [8, 'Backspace', ['Backspace'], ['Backspace']],
  [9, 'Tab', ['Tab'], ['Tab']],
  [12, 'Clear', ['Clear'], ['Clear']],
  [13, 'Enter', ['Enter'], ['Enter', 'NumpadEnter']],
  [16, '', ['Shift'], ['ShiftLeft', 'ShiftRight']],
  [17, '', ['Control', 'Ctrl'], ['ControlLeft', 'ControlRight']],
  [18, '', ['Alt'], ['AltLeft', 'AltRight']],
  [19, 'Pause', ['Pause'], ['Pause']],
  [20, 'CapsLock', ['CapsLock'], ['CapsLock']],
  [27, 'Esc', ['Escape', 'Esc'], ['Escape']],
  [32, 'Space', ['Space', ' ', 'Spacebar'], ['Space']],
  [33, 'PageUp', ['PageUp'], ['PageUp']],
  [34, 'PageDown', ['PageDown'], ['PageDown']],
  [35, 'End', ['End'], ['End']],
  [36, 'Home', ['Home'], ['Home']],
  [37, '←', ['ArrowLeft', 'Left'], ['ArrowLeft']],
  [38, '↑', ['ArrowUp', 'Up'], ['ArrowUp']],
  [39, '→', ['ArrowRight', 'Right'], ['ArrowRight']],
  [40, '↓', ['ArrowDown', 'Down'], ['ArrowDown']],
  [44, 'PrintScreen', ['PrintScreen'], ['PrintScreen']],
  [45, 'Insert', ['Insert'], ['Insert']],
  [46, 'Delete', ['Delete'], ['Delete']],
  [91, '', ['Meta'], ['MetaLeft', 'OSLeft']],
  [92, '', [], ['MetaRight', 'OSRight']],
  [93, 'ContextMenu', ['ContextMenu'], ['ContextMenu', 'Menu']],
  [106, '*', ['*'], ['NumpadMultiply']],
  [107, '+', [], ['NumpadAdd']],
  [109, '-', [], ['NumpadSubtract']],
  [110, '.', [], ['NumpadDecimal']],
  [111, '/', [], ['NumpadDivide']],
  [144, 'NumLock', ['NumLock'], ['NumLock']],
  [145, 'ScrollLock', ['ScrollLock'], ['ScrollLock']],
  [186, ';', [';', ':'], ['Semicolon']],
  [187, '=', ['=', '+'], ['Equal', 'NumpadEqual']],
  [188, ',', [',', '<'], ['Comma']],
  [189, '-', ['-', '_'], ['Minus']],
  [190, '.', ['.', '>'], ['Period']],
  [191, '/', ['/', '?'], ['Slash']],
  [192, '`', ['`', '~'], ['Backquote']],
  [219, '[', ['[', '{'], ['BracketLeft']],
  [220, '\\', ['\\', '|'], ['Backslash']],
  [221, ']', [']', '}'], ['BracketRight']],
  [222, "'", ["'", '"'], ['Quote']]
];

const keyCodeMap = Object.create(null);
const codeKeyMap = Object.create(null);
const keyLabelMap = Object.create(null);

for (const [code, label, keys, codes] of KEY_SPECS) {
  if (label) keyLabelMap[code] = label;
  for (const k of keys) keyCodeMap[k] = code;
  for (const c of codes) codeKeyMap[c] = code;
}
for (let i = 1; i <= 24; i++) {
  const f = `F${i}`;
  keyCodeMap[f] = codeKeyMap[f] = 111 + i;
  keyLabelMap[111 + i] = f;
}
for (let i = 0; i <= 9; i++) {
  codeKeyMap[`Digit${i}`] = 48 + i;
  codeKeyMap[`Numpad${i}`] = 96 + i;
}
for (let i = 0; i < 26; i++) {
  codeKeyMap[`Key${String.fromCharCode(65 + i)}`] = 65 + i;
}

const MOUSE_LABELS = {
  zh: ['鼠标左键', '鼠标中键', '鼠标右键', '鼠标侧键 1', '鼠标侧键 2'],
  en: ['Mouse Left', 'Mouse Middle', 'Mouse Right', 'Mouse Side 1', 'Mouse Side 2']
};
const MOUSE_DBL_LABELS = {
  zh: ['双击鼠标左键'],
  en: ['Double-Click Left']
};

export const normalizeMouseButton = value => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= MOUSE_BUTTON_MAX ? n : null;
};

export const mouseKeyId = button => {
  const n = normalizeMouseButton(button);
  return n === null ? null : MOUSE_OFFSET + n;
};

export const mouseDblKeyId = (button = 0) => {
  const n = Number(button);
  return Number.isInteger(n) && n >= 0 && n <= MOUSE_DBL_BUTTON_MAX ? MOUSE_DBL_OFFSET + n : null;
};

export const isMouseKey = key => {
  const n = Number(key);
  return Number.isInteger(n) && n >= MOUSE_OFFSET && n <= MOUSE_OFFSET + MOUSE_BUTTON_MAX;
};

export const isMouseDblKey = key => {
  const n = Number(key);
  return Number.isInteger(n) && n >= MOUSE_DBL_OFFSET && n <= MOUSE_DBL_OFFSET + MOUSE_DBL_BUTTON_MAX;
};

export const getMouseButton = key => (isMouseKey(key) ? Number(key) - MOUSE_OFFSET : null);

export const normalizeKey = key => {
  if (typeof key !== 'number' && typeof key !== 'string') return null;
  const n = Number(key);
  if (!Number.isInteger(n) || n <= 0 || n >= MAX_KEY_ID) return null;
  if (isMouseKey(n) || isMouseDblKey(n)) return n;
  if (n >= MAX_KB_KEY_ID) return null;
  const base = n % SHIFT_MASK;
  if (base <= 0 || base === 229 || MODIFIER_CODES.has(base)) return null;
  return n;
};

const posNum = v => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const getKeyCode = event => {
  if (!event) return 0;
  const legacy = posNum(event.keyCode) || posNum(event.which) || posNum(event.charCode);
  if (legacy) return legacy;
  if (event.code && (codeKeyMap[event.code] || keyCodeMap[event.code])) {
    return codeKeyMap[event.code] || keyCodeMap[event.code];
  }
  if (event.key && keyCodeMap[event.key]) return keyCodeMap[event.key];
  if (event.key && event.key.length === 1) return event.key.toUpperCase().charCodeAt(0);
  return 0;
};

export const keyId = event => {
  if (!event) return 0;
  if (event.h5veMouse === true) return mouseKeyId(event.button) || 0;
  if (Number.isInteger(event.h5veKeyId)) return normalizeKey(event.h5veKeyId) || 0;
  const code = getKeyCode(event);
  if (!code) return 0;
  return code +
    (event.shiftKey ? SHIFT_MASK : 0) +
    (event.ctrlKey ? CTRL_MASK : 0) +
    (event.altKey ? ALT_MASK : 0) +
    (event.metaKey ? META_MASK : 0);
};

export const getKeyLabel = (code, lang = 'zh') => {
  const n = Number(code);
  if (!Number.isInteger(n) || n <= 0) return '';
  if (isMouseDblKey(n)) {
    const btn = n - MOUSE_DBL_OFFSET;
    const table = MOUSE_DBL_LABELS[lang] || MOUSE_DBL_LABELS.zh;
    return table[btn] || (lang === 'en' ? `Double-Click Mouse ${btn}` : `双击鼠标按键 ${btn}`);
  }
  if (isMouseKey(n)) {
    const btn = n - MOUSE_OFFSET;
    const table = MOUSE_LABELS[lang] || MOUSE_LABELS.zh;
    return table[btn] || (lang === 'en' ? `Mouse ${btn}` : `鼠标按键 ${btn}`);
  }
  if (keyLabelMap[n]) return keyLabelMap[n];
  if ((n >= 65 && n <= 90) || (n >= 48 && n <= 57)) return String.fromCharCode(n);
  if (n >= 96 && n <= 105) return `Num${n - 96}`;
  return `Key ${n}`;
};

export const formatKey = (key, lang = 'zh') => {
  const n = normalizeKey(key);
  if (n === null) return '';
  if (isMouseKey(n) || isMouseDblKey(n)) return getKeyLabel(n, lang);
  const mods = [];
  if (n & CTRL_MASK) mods.push('Ctrl');
  if (n & ALT_MASK) mods.push('Alt');
  if (n & SHIFT_MASK) mods.push('Shift');
  if (n & META_MASK) mods.push('Meta');
  const label = getKeyLabel(n % SHIFT_MASK, lang);
  return mods.length ? `${mods.join(' + ')} + ${label}` : label;
};

export const getDigitKeyIndex = event => {
  const code = getKeyCode(event);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 96 && code <= 105) return code - 96;
  return null;
};

export const isModifierOnly = (event, code = getKeyCode(event)) =>
  MODIFIER_CODES.has(code) || /^(Shift|Control|Alt|Meta)$/i.test(String(event?.key || ''));
