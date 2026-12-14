import { getMainDomain, isCloudflareChallengeDocument, q, qa } from './dom.js';
import { detectLanguage, getMessages } from './i18n.js';

export class EventBus {
  constructor() {
    this.events = new Map();
  }

  on(event, cb) {
    let set = this.events.get(event);
    if (!set) this.events.set(event, (set = new Set()));
    set.add(cb);
    return () => set.delete(cb);
  }

  off(event, cb) {
    this.events.get(event)?.delete(cb);
  }

  emit(event, ...args) {
    for (const cb of this.events.get(event) || []) {
      try {
        cb(...args);
      } catch (err) {
        console.error('[H5VE] event handler failed:', event, err);
      }
    }
  }
}

export class RuntimeContext {
  constructor(env = {}) {
    const win = env.win || (typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window);
    this.win = win;
    this.doc = env.doc || document;
    this.loc = env.loc || location;
    this.lang = env.lang || detectLanguage(env.navigator || win?.navigator);
    this.MSG = env.MSG || getMessages(this.lang);
    this.bus = new EventBus();
    this.host = this.loc.hostname || '';
    this.path = this.loc.pathname || '';
    this.domain = getMainDomain(this.host);
    this.isTop = this.win.top === this.win.self;
    this.GM = env.GM || this.createGmApi();
    this.DEBUG = !!this.GM.getValue('debug', false);
    this.config = {
      isLive: false,
      isNumURL: /[_\W]\d+(\/|\.[a-z]{3,8})?$/.test(this.path),
      smartVideo: true,
      selectors: {},
      controls: {},
      flags: {}
    };
    this.activeAdapter = null;
    this.currentSession = null;
    this.hotkeyCaptureActive = false;
    this.shadowRoots = new Set();
    this._pageRotation = null;
    this._lastHref = String(this.loc.href || '');
    this._urlWatching = false;
    this._onUrl = () => this.checkUrlChange();
  }

  createGmApi() {
    const doc = this.doc;
    return {
      addStyle(css) {
        try {
          if (typeof GM_addStyle === 'function') return GM_addStyle(css);
        } catch {}
        const style = doc.createElement('style');
        style.textContent = css;
        (doc.head || doc.documentElement)?.appendChild(style);
        return style;
      },
      getValue(key, fallback) {
        try {
          if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
        } catch {}
        try {
          const raw = localStorage.getItem(`h5ve:${key}`);
          return raw == null ? fallback : JSON.parse(raw);
        } catch {
          return fallback;
        }
      },
      setValue(key, value) {
        try {
          if (typeof GM_setValue === 'function') return GM_setValue(key, value);
        } catch {}
        try {
          localStorage.setItem(`h5ve:${key}`, JSON.stringify(value));
        } catch {}
      },
      registerMenuCommand(label, cb) {
        try {
          if (typeof GM_registerMenuCommand === 'function') return GM_registerMenuCommand(label, cb);
        } catch {}
      },
      xhr(details) {
        try {
          if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest(details);
        } catch {}
        return fetch(details.url, { method: details.method || 'GET' })
          .then(async res => {
            const body = details.responseType === 'json' ? await res.json() : await res.text();
            details.onload?.({ response: body, responseText: typeof body === 'string' ? body : JSON.stringify(body) });
          })
          .catch(err => details.onerror?.(err));
      }
    };
  }

  mergeConfig(partial = {}) {
    for (const group of ['selectors', 'controls', 'flags']) {
      if (partial[group]) Object.assign(this.config[group], partial[group]);
    }
    for (const [k, v] of Object.entries(partial)) {
      if (k !== 'selectors' && k !== 'controls' && k !== 'flags') this.config[k] = v;
    }
  }

  debug(...args) {
    if (this.DEBUG) console.log('%c[H5视频增强调试]', 'color:#ff9500; font-weight:bold;', ...args);
  }

  logInit() {
    if (!this.DEBUG) return;
    const name = (typeof GM_info !== 'undefined' && GM_info?.script?.name) || 'HTML5视频增强';
    console.log(this.MSG.consoleInit, 'color:#00bfff; font-weight:bold;', name);
  }

  addStyle(css) {
    return this.GM.addStyle(css);
  }

  loadScript(url) {
    return new Promise((resolve, reject) => {
      this.debug('loadScript:', url);
      const s = this.doc.createElement('script');
      s.src = url;
      s.onload = () => resolve();
      s.onerror = reject;
      (this.doc.head || this.doc.documentElement)?.appendChild(s);
    });
  }

  query(sel, parent) {
    return sel ? q(this.doc, sel, parent) : null;
  }

  queryAll(sel, parent) {
    return sel ? qa(this.doc, sel, parent) : [];
  }

  isVerificationPage() {
    return isCloudflareChallengeDocument(this.doc, this.loc);
  }

  checkUrlChange() {
    const href = String(this.loc.href || '');
    if (!href || href === this._lastHref) return false;
    const previous = this._lastHref;
    this._lastHref = href;
    this._pageRotation = null;
    this.host = this.loc.hostname || '';
    this.path = this.loc.pathname || '';
    this.domain = getMainDomain(this.host);
    this.config.isNumURL = /[_\W]\d+(\/|\.[a-z]{3,8})?$/.test(this.path);
    this.bus.emit('urlchange', { previous, current: href });
    return true;
  }

  startUrlWatcher() {
    if (this._urlWatching) return;
    this._urlWatching = true;
    this.win.addEventListener('popstate', this._onUrl, true);
    this.win.addEventListener('hashchange', this._onUrl, true);
  }

  stopUrlWatcher() {
    if (!this._urlWatching) return;
    this._urlWatching = false;
    this.win.removeEventListener('popstate', this._onUrl, true);
    this.win.removeEventListener('hashchange', this._onUrl, true);
  }
}
