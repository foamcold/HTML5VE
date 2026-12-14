// Lightweight, zero-dependency DOM/Window/Video/AudioContext/GM mock for unit & bundle tests.

export const createClassList = el => {
  const set = new Set();
  const sync = () => { el._class = Array.from(set).join(' '); };
  return {
    add(...names) { for (const n of names) if (n) set.add(n); sync(); },
    remove(...names) { for (const n of names) set.delete(n); sync(); },
    toggle(name, force) {
      const on = force === undefined ? !set.has(name) : !!force;
      on ? set.add(name) : set.delete(name);
      sync();
      return on;
    },
    contains(name) { return set.has(name); },
    _setFromString(str) {
      set.clear();
      for (const p of String(str || '').split(/\s+/).filter(Boolean)) set.add(p);
      sync();
    }
  };
};

export const createEventTarget = () => {
  const listeners = new Map();
  return {
    _listeners: listeners,
    addEventListener(type, fn, opts) {
      const cap = typeof opts === 'boolean' ? opts : !!opts?.capture;
      const once = typeof opts === 'object' && !!opts?.once;
      let list = listeners.get(type);
      if (!list) listeners.set(type, (list = []));
      if (!list.some(l => l.fn === fn && l.cap === cap)) list.push({ fn, cap, once });
    },
    removeEventListener(type, fn, opts) {
      const cap = typeof opts === 'boolean' ? opts : !!opts?.capture;
      const list = listeners.get(type);
      if (!list) return;
      listeners.set(type, list.filter(l => !(l.fn === fn && l.cap === cap)));
    },
    dispatchEvent(ev) {
      if (!ev.target) { try { ev.target = this; } catch {} }
      if (ev.cancelable === undefined) { try { ev.cancelable = true; } catch {} }
      if (ev.defaultPrevented === undefined) { try { ev.defaultPrevented = false; } catch {} }
      try { ev.preventDefault = ev.preventDefault || function () { if (this.cancelable !== false) this.defaultPrevented = true; }; } catch {}
      let stopped = false;
      let stoppedImm = false;
      try { ev.stopPropagation = ev.stopPropagation || (() => { stopped = true; }); } catch {}
      try { ev.stopImmediatePropagation = ev.stopImmediatePropagation || (() => { stopped = stoppedImm = true; }); } catch {}

      // Build bubbling/capture chain
      const chain = [];
      for (let cur = this; cur; cur = cur.parentNode || (cur.nodeType === 11 ? cur.host : null)) {
        chain.push(cur);
      }
      if (this.ownerDocument && !chain.includes(this.ownerDocument)) chain.push(this.ownerDocument);
      const win = this.ownerDocument?.defaultView || (this.document ? this : null);
      if (win && !chain.includes(win)) chain.push(win);
      if (!ev.composedPath) ev.composedPath = () => chain.slice();

      const invoke = (node, cap) => {
        const list = (node._listeners?.get(ev.type) || []).slice();
        for (const item of list) {
          if (item.cap !== cap) continue;
          if (item.once) node.removeEventListener(ev.type, item.fn, item.cap);
          item.fn.call(node, ev);
          if (stoppedImm) return;
        }
      };

      // Capture phase (outer -> target)
      for (let i = chain.length - 1; i >= 0 && !stopped; i--) {
        if (chain[i] === this && !ev.bubbles) {
          invoke(chain[i], true);
          invoke(chain[i], false);
          return !ev.defaultPrevented;
        }
        invoke(chain[i], true);
      }
      // Bubble phase (target -> outer)
      for (let i = 0; i < chain.length && !stopped; i++) {
        if (i > 0 && ev.bubbles === false) break;
        invoke(chain[i], false);
      }
      return !ev.defaultPrevented;
    }
  };
};

// Minimal CSS selector matcher supporting tag, #id, .cls, [attr], [attr="v"], [attr^="v"], [attr*="v"], :not(...), descendant & child combinators, comma lists.
export const matchesSimple = (el, sel) => {
  if (!el || el.nodeType !== 1) return false;
  sel = sel.trim();
  if (!sel || sel === '*') return true;
  if (sel.includes(',')) return sel.split(',').some(p => matchesSelector(el, p));
  // Handle :not(...)
  const notRe = /:not\(([^()]+)\)/g;
  let m;
  while ((m = notRe.exec(sel))) {
    if (matchesSimple(el, m[1])) return false;
  }
  const rest = sel.replace(notRe, '');
  // Extract attribute selectors
  const attrRe = /\[([^\]=*^$]+)(?:([*^$]?)=["']?([^\]"']*)["']?)?\]/g;
  while ((m = attrRe.exec(rest))) {
    const [, name, op, val] = m;
    const actual = el.getAttribute?.(name);
    if (!op && val === undefined) {
      if (actual === null || actual === undefined) return false;
    } else if (op === '') {
      if (actual !== val) return false;
    } else if (op === '^') {
      if (!actual || !actual.startsWith(val)) return false;
    } else if (op === '*') {
      if (!actual || !actual.includes(val)) return false;
    } else if (op === '$') {
      if (!actual || !actual.endsWith(val)) return false;
    }
  }
  const core = rest.replace(attrRe, '');
  const parts = core.match(/(?:^[A-Za-z0-9_-]+)|(?:#[A-Za-z0-9_-]+)|(?:\.[A-Za-z0-9_-]+)/g) || [];
  for (const p of parts) {
    if (p.startsWith('#')) {
      if (el.id !== p.slice(1)) return false;
    } else if (p.startsWith('.')) {
      if (!el.classList?.contains(p.slice(1))) return false;
    } else {
      if (el.tagName?.toLowerCase() !== p.toLowerCase()) return false;
    }
  }
  return true;
};

export const matchesSelector = (el, selector) => {
  if (!el || el.nodeType !== 1 || !selector) return false;
  for (const branch of selector.split(',')) {
    const tokens = branch.trim().split(/\s+/);
    let cur = el;
    let ok = true;
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (tokens[i] === '>') {
        i--;
        cur = cur?.parentNode;
        if (!cur || !matchesSimple(cur, tokens[i])) { ok = false; break; }
      } else if (i === tokens.length - 1) {
        if (!matchesSimple(cur, tokens[i])) { ok = false; break; }
      } else {
        let p = cur?.parentNode;
        let found = false;
        while (p && p.nodeType === 1) {
          if (matchesSimple(p, tokens[i])) { cur = p; found = true; break; }
          p = p.parentNode;
        }
        if (!found) { ok = false; break; }
      }
    }
    if (ok) return true;
  }
  return false;
};

const walkTree = (root, out = []) => {
  for (const child of root.childNodes || []) {
    if (child.nodeType === 1) {
      out.push(child);
      walkTree(child, out);
    }
  }
  return out;
};

export const createElement = (doc, tagName) => {
  const attrs = new Map();
  const styleProps = Object.create(null);
  const style = new Proxy(styleProps, {
    set(t, k, v) {
      if (k === 'cssText') {
        for (const pair of String(v).split(';')) {
          const idx = pair.indexOf(':');
          if (idx > 0) t[pair.slice(0, idx).trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = pair.slice(idx + 1).trim();
        }
        t.cssText = String(v);
        return true;
      }
      t[k] = v;
      return true;
    },
    get(t, k) {
      if (k === 'setProperty') return (p, v) => { t[p] = v; };
      if (k === 'removeProperty') return p => { delete t[p]; };
      if (k === 'getPropertyValue') return p => t[p] || '';
      return t[k] ?? '';
    }
  });

  const el = {
    ...createEventTarget(),
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    nodeName: tagName.toUpperCase(),
    ownerDocument: doc,
    parentNode: null,
    get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; },
    childNodes: [],
    get firstChild() { return this.childNodes[0] || null; },
    get nextElementSibling() {
      const siblings = this.parentNode?.childNodes || [];
      const idx = siblings.indexOf(this);
      for (let i = idx + 1; i < siblings.length; i++) if (siblings[i].nodeType === 1) return siblings[i];
      return null;
    },
    style,
    dataset: {},
    _class: '',
    _rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
    _computed: { display: 'block', visibility: 'visible', opacity: '1', position: 'static', overflow: 'visible', overflowY: 'visible', objectFit: 'contain' },
    get offsetWidth() { return this._rect.width; },
    get offsetHeight() { return this._rect.height; },
    get clientWidth() { return this._rect.width; },
    get clientHeight() { return this._rect.height; },
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc || cur === doc.documentElement) return true;
        cur = cur.parentNode || (cur.nodeType === 11 ? cur.host : null);
      }
      return false;
    },
    getRootNode() {
      let cur = this;
      while (cur.parentNode) cur = cur.parentNode;
      return cur;
    },
    get className() { return this._class; },
    set className(v) { this.classList._setFromString(v); },
    get id() { return attrs.get('id') || ''; },
    set id(v) { attrs.set('id', String(v)); },
    get textContent() {
      if (this._text !== undefined && !this.childNodes.length) return this._text;
      return this.childNodes.map(c => (c.nodeType === 3 ? c.data : c.textContent)).join('');
    },
    set textContent(v) {
      this.childNodes = [];
      this._text = String(v ?? '');
    },
    getAttribute(name) {
      if (name === 'class') return this._class || null;
      if (name === 'style') return styleProps.cssText || null;
      return attrs.has(name) ? attrs.get(name) : null;
    },
    setAttribute(name, val) {
      if (name === 'class') this.classList._setFromString(val);
      else if (name === 'style') style.cssText = val;
      else attrs.set(name, String(val));
    },
    removeAttribute(name) { attrs.delete(name); },
    hasAttribute(name) { return attrs.has(name); },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) { this.childNodes.splice(idx, 1); child.parentNode = null; }
      return child;
    },
    remove() { this.parentNode?.removeChild(this); },
    contains(other) {
      for (let cur = other; cur; cur = cur.parentNode) if (cur === this) return true;
      return false;
    },
    isSameNode(other) { return other === this; },
    matches(sel) { return matchesSelector(this, sel); },
    closest(sel) {
      for (let cur = this; cur && cur.nodeType === 1; cur = cur.parentNode) if (matchesSelector(cur, sel)) return cur;
      return null;
    },
    querySelector(sel) { return walkTree(this).find(n => matchesSelector(n, sel)) || null; },
    querySelectorAll(sel) { return walkTree(this).filter(n => matchesSelector(n, sel)); },
    getElementsByTagName(tag) {
      const t = tag.toUpperCase();
      return walkTree(this).filter(n => t === '*' || n.tagName === t);
    },
    getBoundingClientRect() { return { ...this._rect }; },
    click() {
      this.clicked = (this.clicked || 0) + 1;
      this.dispatchEvent({ type: 'click', bubbles: true, cancelable: true, button: 0, isTrusted: false });
    },
    focus() {
      const root = this.getRootNode();
      if (root.nodeType === 11) { root.activeElement = this; doc.activeElement = root.host; }
      else doc.activeElement = this;
    },
    blur() {
      this.blurred = (this.blurred || 0) + 1;
      if (doc.activeElement === this) doc.activeElement = doc.body;
    }
  };
  el.classList = createClassList(el);

  if (tagName.toLowerCase() === 'video') {
    Object.assign(el, {
      paused: true,
      ended: false,
      muted: false,
      volume: 1,
      playbackRate: 1,
      currentTime: 10,
      duration: 100,
      readyState: 4,
      seeking: false,
      controls: false,
      videoWidth: 1280,
      videoHeight: 720,
      src: 'https://example.com/video.mp4',
      currentSrc: 'https://example.com/video.mp4',
      buffered: { length: 1, start: () => 0, end: () => 30 },
      seekable: { length: 1, start: () => 0, end: () => 100 },
      play() { this.paused = false; this.playCalls = (this.playCalls || 0) + 1; return Promise.resolve(); },
      pause() { this.paused = true; this.pauseCalls = (this.pauseCalls || 0) + 1; },
      requestPictureInPicture() { doc.pictureInPictureElement = this; return Promise.resolve(); },
      requestFullscreen() { doc.fullscreenElement = this; return Promise.resolve(); }
    });
  }
  if (tagName.toLowerCase() === 'input') {
    el.type = 'text';
    el.value = '';
    el.checked = false;
  }
  if (tagName.toLowerCase() === 'canvas') {
    el.getContext = () => ({
      save() {},
      translate() {},
      rotate() {},
      restore() {},
      drawImage() {}
    });
    el.toBlob = cb => cb(typeof Blob === 'function' ? new Blob(['png'], { type: 'image/png' }) : { size: 10, type: 'image/png' });
    el.toDataURL = () => 'data:image/png;base64,iVBORw0KGgo=';
  }
  return el;
};

export const attachFakeShadow = host => {
  const root = {
    ...createEventTarget(),
    nodeType: 11,
    host,
    childNodes: [],
    activeElement: null,
    ownerDocument: host.ownerDocument,
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) { this.childNodes.splice(idx, 1); child.parentNode = null; }
      return child;
    },
    querySelector(sel) { return walkTree(this).find(n => matchesSelector(n, sel)) || null; },
    querySelectorAll(sel) { return walkTree(this).filter(n => matchesSelector(n, sel)); }
  };
  host.shadowRoot = root;
  return root;
};

export const createFakeAudioContextClass = ({ throwOnCreate = false, throwOnSource = false } = {}) => {
  const instances = [];
  class FakeAudioContext {
    constructor() {
      if (throwOnCreate) throw new Error('AudioContext limit');
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = { kind: 'dest' };
      this.sources = new Set();
      this.gains = [];
      instances.push(this);
    }
    createMediaElementSource(video) {
      if (throwOnSource || this.sources.has(video)) throw new Error('InvalidStateError');
      this.sources.add(video);
      return { connect(dest) { this.dest = dest; } };
    }
    createGain() {
      const g = {
        gain: {
          value: 1,
          setTargetAtTime(v) { this.value = v; }
        },
        connect(dest) { this.dest = dest; }
      };
      this.gains.push(g);
      return g;
    }
    resume() { this.state = 'running'; return Promise.resolve(); }
  }
  FakeAudioContext.instances = instances;
  return FakeAudioContext;
};

export const createGm = (initial = {}) => {
  const store = new Map(Object.entries(initial));
  const styles = [];
  const menus = [];
  return {
    store,
    styles,
    menus,
    addStyle(css) { styles.push(css); return css; },
    getValue(k, fb) { return store.has(k) ? store.get(k) : fb; },
    setValue(k, v) { store.set(k, v); },
    registerMenuCommand(label, cb) { menus.push({ label, cb }); },
    xhr(details) { details.onload?.({ response: {} }); }
  };
};

export const createEnv = ({ href = 'https://example.com/watch/1', lang = 'zh-CN', isTop = true, withBody = true, audioOpts = null } = {}) => {
  const url = new URL(href);
  const loc = {
    href: url.href,
    hostname: url.hostname,
    pathname: url.pathname,
    search: url.search,
    assigned: [],
    assign(next) { this.assigned.push(next); }
  };

  const doc = {
    ...createEventTarget(),
    nodeType: 9,
    title: 'Test Page',
    designMode: 'off',
    location: loc,
    activeElement: null,
    fullscreenElement: null,
    pictureInPictureElement: null,
    documentElement: null,
    head: null,
    body: null,
    createElement(tag) { return createElement(doc, tag); },
    createTextNode(data) { return { nodeType: 3, data: String(data), parentNode: null }; },
    getElementById(id) { return walkTree(doc.documentElement || { childNodes: [] }).find(n => n.id === id) || null; },
    querySelector(sel) { return doc.documentElement ? walkTree(doc.documentElement).find(n => matchesSelector(n, sel)) || null : null; },
    querySelectorAll(sel) { return doc.documentElement ? walkTree(doc.documentElement).filter(n => matchesSelector(n, sel)) : []; },
    getElementsByTagName(tag) {
      const t = tag.toUpperCase();
      return doc.documentElement ? walkTree(doc.documentElement).filter(n => t === '*' || n.tagName === t) : [];
    },
    exitFullscreen() { doc.fullscreenElement = null; return Promise.resolve(); },
    exitPictureInPicture() { doc.pictureInPictureElement = null; return Promise.resolve(); }
  };

  if (withBody) {
    doc.documentElement = createElement(doc, 'html');
    doc.documentElement.parentNode = doc;
    doc.head = createElement(doc, 'head');
    doc.body = createElement(doc, 'body');
    doc.documentElement.appendChild(doc.head);
    doc.documentElement.appendChild(doc.body);
    doc.activeElement = doc.body;
  }

  const observers = [];
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; this.disconnected = false; this.targets = []; observers.push(this); }
    observe(target, opts) { this.target = target; this.targets.push(target); this.opts = opts; }
    disconnect() { this.disconnected = true; }
    trigger(records = []) { if (!this.disconnected) this.cb(records); }
  }

  const AudioCtx = audioOpts ? createFakeAudioContextClass(audioOpts) : createFakeAudioContextClass();

  const win = {
    ...createEventTarget(),
    document: doc,
    location: loc,
    innerWidth: 1280,
    innerHeight: 720,
    scrollX: 0,
    scrollY: 0,
    scrolledTo: [],
    scrollTo(x, y) { this.scrolledTo.push([x, y]); this.scrollX = x; this.scrollY = y; },
    navigator: { language: lang, userActivation: { hasBeenActive: true } },
    MutationObserver: FakeMutationObserver,
    AudioContext: AudioCtx,
    MouseEvent: class FakeMouseEvent {
      constructor(type, init = {}) { Object.assign(this, { type, bubbles: true, cancelable: true }, init); }
    },
    Event: class FakeEvent {
      constructor(type, init = {}) { Object.assign(this, { type, bubbles: false, cancelable: false }, init); }
    },
    getComputedStyle(el) {
      return {
        ...el._computed,
        ...el.style,
        getPropertyValue(p) {
          const camel = p.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          return el.style[camel] || el._computed[camel] || '';
        }
      };
    },
    posted: [],
    postMessage(data, origin) { this.posted.push({ data, origin }); }
  };
  win.self = win;
  win.top = isTop ? win : { posted: [], postMessage(data, origin) { this.posted.push({ data, origin }); } };
  doc.defaultView = win;

  const gm = createGm();
  return { win, doc, loc, gm, observers, AudioCtx };
};
