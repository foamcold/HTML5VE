export const MIN_VISIBLE_AREA = 100;

export const EDITABLE_SELECTOR =
  'textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"]';
export const INTERACTIVE_SELECTOR =
  'button, summary, a[href], area[href], [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [aria-haspopup]';
export const LINK_SELECTOR = 'a[href], area[href], [role="link"]';
const NON_TYPING_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'hidden']);

// Keep the site preference key at the registrable-label level for common
// delegated and country-code suffixes. This avoids sharing settings between
// unrelated sites such as example.co.uk and another.co.uk while retaining the
// short adapter ids used throughout the project.
const PUBLIC_SUFFIXES = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'biz', 'info', 'name', 'pro', 'mobi', 'me', 'tv', 'cc',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'com.hk', 'com.tw',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'com.nz', 'co.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp',
  'co.kr', 'ne.kr', 'or.kr', 'com.sg', 'com.my', 'com.br', 'com.mx', 'com.tr', 'co.in', 'firm.in', 'net.in',
  'org.in', 'gen.in', 'ind.in', 'co.za', 'co.il', 'com.ru', 'co.id', 'com.ar', 'com.pl', 'com.ua', 'github.io',
  'blogspot.com', 'appspot.com', 'vercel.app', 'pages.dev'
]);

export const q = (doc, sel, parent) => (parent || doc)?.querySelector?.(sel) || null;
export const qa = (doc, sel, parent) => Array.from((parent || doc)?.querySelectorAll?.(sel) || []);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const r1 = (re, s) => re.exec(s)?.[1] || false;

export const getMainDomain = host => {
  const normalized = String(host || '').trim().toLowerCase().replace(/\.$/, '');
  if (!normalized) return '';
  if (normalized.includes(':') || /^\d+(?:\.\d+){3}$/.test(normalized)) return normalized;
  const parts = normalized.split('.').filter(Boolean);
  if (parts.length < 2) return parts[0] || '';
  let suffixLabels = 1;
  for (let count = Math.min(3, parts.length - 1); count >= 1; count--) {
    if (PUBLIC_SUFFIXES.has(parts.slice(-count).join('.'))) {
      suffixLabels = count;
      break;
    }
  }
  return parts[Math.max(0, parts.length - suffixLabels - 1)];
};

export const getStyle = (win, el, prop) => {
  if (!el) return '';
  if (el.style?.[prop]) return el.style[prop];
  const view = win || (typeof window !== 'undefined' ? window : null);
  if (!view?.getComputedStyle) return '';
  const cs = view.getComputedStyle(el, '');
  return cs?.getPropertyValue(prop.replace(/([A-Z])/g, '-$1').toLowerCase()) || '';
};

export const clearChildren = node => {
  while (node?.firstChild) node.removeChild(node.firstChild);
};

export const appendNodes = (parent, children = []) => {
  for (const child of (Array.isArray(children) ? children : [children]).flat()) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(child.nodeType ? child : parent.ownerDocument.createTextNode(String(child)));
  }
  return parent;
};

export const h = (doc, tag, attrs = {}, children = []) => {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  return appendNodes(el, children);
};

export const doClick = (doc, target) => {
  const el = typeof target === 'string' ? q(doc, target) : target;
  if (!el) return;
  if (typeof el.click === 'function') el.click();
  else el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
};

export const clickDualButton = (doc, win, btn) => {
  if (!btn) return;
  const self = !btn.nextElementSibling || getStyle(win, btn, 'display') !== 'none';
  doClick(doc, self ? btn : btn.nextElementSibling);
};

export const polling = (doc, cb, cond, stop = true, interval = 300) => {
  const fn = typeof cond === 'string' ? () => q(doc, cond) : cond;
  const timer = setInterval(() => {
    const res = fn();
    if (!res) return;
    if (stop) clearInterval(timer);
    cb(res);
  }, interval);
  timer?.unref?.();
  return timer;
};

export const climbUp = el => {
  const p = el?.parentNode;
  return p && p.nodeType === 11 && p.host ? p.host : p;
};

export const containsDeep = (container, child) => {
  if (!container || !child) return false;
  try {
    if (container.contains?.(child)) return true;
  } catch {}
  for (let node = child; node; node = climbUp(node)) {
    if (node === container) return true;
  }
  return false;
};

export const closest = (node, selector, stopNode) => {
  for (let el = node; el && el !== stopNode; el = climbUp(el)) {
    if (el.nodeType === 1 && el.matches?.(selector)) return el;
  }
  return null;
};

export const eventPath = event => {
  if (typeof event?.composedPath === 'function') {
    const p = event.composedPath();
    if (p?.length) return p;
  }
  const path = [];
  for (let node = event?.target; node; node = climbUp(node)) path.push(node);
  return path;
};

export const eventPathHas = (event, selector) =>
  eventPath(event).some(n => n?.nodeType === 1 && n.matches?.(selector));

export const isLinkActivationTarget = event =>
  eventPathHas(event, LINK_SELECTOR) || !!closest(event?.target, LINK_SELECTOR);

export const getDeepActiveElement = doc => {
  let el = doc?.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
};

export const isEditableTarget = el => {
  if (!el || el.nodeType !== 1) return false;
  if (el.matches?.('input')) {
    const type = String(el.type || el.getAttribute?.('type') || 'text').toLowerCase();
    return !NON_TYPING_INPUTS.has(type);
  }
  return !!(el.isContentEditable || el.matches?.(EDITABLE_SELECTOR) || el.closest?.(EDITABLE_SELECTOR));
};

export const isTypingContext = (doc, event) =>
  doc?.designMode === 'on' ||
  isEditableTarget(getDeepActiveElement(doc)) ||
  isEditableTarget(event?.target) ||
  eventPath(event).some(isEditableTarget);

export const isInteractiveTarget = el =>
  !!(el && el.nodeType === 1 && (el.matches?.(INTERACTIVE_SELECTOR) || el.closest?.(INTERACTIVE_SELECTOR)));

export const isInteractiveContext = (doc, event) =>
  isInteractiveTarget(getDeepActiveElement(doc)) ||
  isInteractiveTarget(event?.target) ||
  eventPath(event).some(isInteractiveTarget);

export const isNativeMediaControlContext = (doc, event, video) => {
  if (!video?.controls) return false;
  const active = getDeepActiveElement(doc);
  return active === video || (event?.target === video && doc?.activeElement === video);
};

const KEEP_FOCUS_SEL = 'dialog[open], [role="dialog"], [role="alertdialog"], .h5-enhanced-sidebar';

export const shouldReleaseControlFocus = (doc, el, session) => {
  if (!el || el.nodeType !== 1 || !session?.video) return false;
  const body = doc?.body;
  const docEl = doc?.documentElement;
  if (el === body || el === docEl) return false;
  if (isEditableTarget(el)) return false;
  if (el.getAttribute?.('aria-expanded') === 'true') return false;
  if (closest(el, KEEP_FOCUS_SEL)) return false;
  if (el === session.video) return true;
  const shell = session.shell;
  if (shell && shell !== body && shell !== docEl) {
    return el === shell || containsDeep(shell, el);
  }
  return containsDeep(session.video.parentElement, el);
};

export const releasePlayerControlFocus = (doc, session) => {
  try {
    const active = getDeepActiveElement(doc);
    if (!shouldReleaseControlFocus(doc, active, session)) return false;
    active.blur?.();
    const topActive = doc?.activeElement;
    if (topActive && topActive !== active && shouldReleaseControlFocus(doc, topActive, session)) {
      topActive.blur?.();
    }
    return true;
  } catch {
    return false;
  }
};

export const isCloudflareChallengeUrl = loc => {
  const host = String(loc?.hostname || '').toLowerCase();
  const path = String(loc?.pathname || '').toLowerCase();
  const search = String(loc?.search || '');
  return host === 'challenges.cloudflare.com' ||
    host.endsWith('.challenges.cloudflare.com') ||
    path.includes('/cdn-cgi/challenge-platform/') ||
    /(?:^|[?&])__cf_chl_(?:tk|rt_tk)=/i.test(search);
};

export const isCloudflareChallengeDocument = (doc, loc = doc?.location) => {
  if (isCloudflareChallengeUrl(loc)) return true;
  if (!doc?.querySelector) return false;
  if (doc.querySelector('#challenge-running, #challenge-stage, form#challenge-form, .cf-challenge, [data-testid="challenge-stage"]')) {
    return true;
  }
  return /^(just a moment|attention required!?)/i.test(String(doc.title || '').trim()) &&
    !!doc.querySelector('[class*="cf-"], [id*="cf-"]');
};

export const viewArea = (win, doc, el) => {
  if (!el || typeof el.getBoundingClientRect !== 'function') return 0;
  const r = el.getBoundingClientRect();
  const vw = win.innerWidth || doc?.documentElement?.clientWidth || 0;
  const vh = win.innerHeight || doc?.documentElement?.clientHeight || 0;
  return Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) *
    Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
};

export const isVisibleEnough = (win, doc, el) => viewArea(win, doc, el) >= MIN_VISIBLE_AREA;

export const stopEvent = event => {
  if (!event) return;
  try { event.stopImmediatePropagation?.(); } catch {}
  try { event.stopPropagation?.(); } catch {}
  try { if (event.cancelable !== false) event.preventDefault?.(); } catch {}
};

export const goNextByNumberedUrl = loc => {
  const s = loc.pathname;
  const m = s.match(/(\d+)(\D*)$/);
  if (!m) return false;
  loc.assign(s.slice(0, m.index) + (+m[1] + 1) + m[2]);
  return true;
};

export const nodeMetaText = el => {
  if (!el || el.nodeType !== 1) return '';
  const cls = typeof el.className === 'string' ? el.className : el.getAttribute?.('class') || '';
  return `${el.tagName || ''} ${el.id || ''} ${cls} ${el.getAttribute?.('aria-label') || ''} ${el.getAttribute?.('title') || ''}`;
};
