import { getStyle, isVisibleEnough } from '../core/dom.js';
import { SHIFT_MASK } from '../core/keys.js';
import { FullPage, FullScreen } from '../player/fullscreen.js';
import { TipManager } from '../player/tip.js';

const SHELL_SELS = ['#main-player', '#main_player', '.main-player-wrapper', '.main_player_wrapper', '#player-component', '#fake-video-container', '.mod_player_section', '.txp_player', 'fake-iframe-video', 'fake-frame-video'];
const TARGET_SELS = ['fake-iframe-video', 'fake-frame-video', '#player-component', '#main-player', '#main_player', '#fake-video-container', '.mod_player_section', '.main-player-wrapper', '.main_player_wrapper'];
const WEB_FS_SELS = '.txp_btn_webfullscreen, .txp_btn_web_fullscreen, .txp_btn_pagefullscreen, .txp_btn_theater, .txp_btn_fake, [aria-label*="网页全屏"].txp_btn, [aria-label*="页面全屏"].txp_btn, [aria-label*="影院模式"].txp_btn';
const PLAY_SELS = '.txp_btn_play, [aria-label*="播放"].txp_btn, [aria-label*="暂停"].txp_btn';
const FS_SELS = '.txp_btn_fullscreen, [aria-label*="全屏"].txp_btn';
const NEXT_SELS = '.txp_btn_next:not(.txp_disabled):not(.txp_none), .txp_btn_next_u:not(.txp_disabled):not(.txp_none), [aria-label*="下一个"].txp_btn:not(.txp_disabled):not(.txp_none)';
const RATE_BTN_SELS = ['.txp_btn_playrate', '[aria-label*="倍速"].txp_btn'];
const RATE_OPT_SELS = ['.txp_btn_playrate .txp_menuitem[data-value]', '.txp_btn_playrate .txp_menuitem[data-payload]', '.txp_popup_playrate .txp_menuitem[data-value]', '.txp_popup_playrate .txp_menuitem[data-payload]'];
const FWD_ACTIONS = new Set(['playPause', 'toggleFullscreen', 'toggleWebFullscreen', 'exitFullscreenOrWebFullscreen', 'togglePip', 'playNext', 'adjustRate', 'resetOrRestoreRate']);

class TencentFakeSession {
  constructor(ctx) {
    this.ctx = ctx;
    this._h5veTencentFake = true;
    this.tip = ctx._tip || (ctx._tip = new TipManager(ctx));
    this.video = this.shell = this.fullPage = this.fullScreen = null;
    this.updateShell();
  }

  roots() {
    const list = [];
    const add = r => { if (r && !list.includes(r)) list.push(r); };
    add(this.ctx.doc); add(this.shell); add(this.video);
    for (const r of this.ctx.shadowRoots || []) add(r);
    for (const el of this.ctx.queryAll('fake-frame-video, fake-iframe-video')) add(el.shadowRoot);
    return list;
  }

  findOne(sels) {
    for (const sel of sels) {
      for (const r of this.roots()) {
        try {
          const el = r.matches?.(sel) ? r : r.querySelector?.(sel);
          if (el) return el;
        } catch {}
      }
    }
    return null;
  }

  findAll(sels) {
    const out = new Set();
    for (const sel of sels) {
      for (const r of this.roots()) {
        try {
          if (r.matches?.(sel)) out.add(r);
          for (const el of r.querySelectorAll?.(sel) || []) out.add(el);
        } catch {}
      }
    }
    return Array.from(out);
  }

  updateShell() {
    this.shell = this.findOne(SHELL_SELS);
    this.video = this.findOne(TARGET_SELS) || this.shell;
    if (!this.shell) this.shell = this.video;
    if (!this.shell) return null;
    if (!this.fullPage || this.fullPage.container !== this.shell) {
      this.fullPage?.destroy();
      this.fullPage = new FullPage(this.ctx, this.shell, () => this.video || this.shell);
      this.fullScreen = new FullScreen(this.ctx, this.shell);
    }
    return this.shell;
  }

  showTip(msg) {
    const host = this.updateShell();
    if (host) this.tip.show(null, host, msg);
  }

  isUsable(el) {
    if (!el?.isConnected || el.classList?.contains('txp_none') || el.classList?.contains('txp_disabled') ||
        el.hasAttribute?.('disabled') || el.getAttribute?.('aria-disabled') === 'true') return false;
    if (getStyle(this.ctx.win, el, 'display') === 'none' || getStyle(this.ctx.win, el, 'visibility') === 'hidden') return false;
    const r = el.getBoundingClientRect?.();
    return !r || r.width > 1 || el.offsetWidth > 1;
  }

  queryControl(sels) {
    this.updateShell();
    for (const raw of (Array.isArray(sels) ? sels : String(sels).split(','))) {
      const sel = raw.trim();
      if (!sel) continue;
      for (const r of this.roots()) {
        try {
          const el = r.matches?.(sel) ? r : r.querySelector?.(sel);
          if (this.isUsable(el)) return el;
        } catch {}
      }
    }
    return null;
  }

  wakeControls() {
    const root = this.updateShell();
    if (!root) return;
    for (const t of ['mouseenter', 'mousemove']) {
      root.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: this.ctx.win }));
    }
  }

  pressControl(btn) {
    const r = btn.getBoundingClientRect?.();
    const init = { bubbles: true, cancelable: true, view: this.ctx.win, button: 0, buttons: 1, clientX: r ? r.left + r.width / 2 : 0, clientY: r ? r.top + r.height / 2 : 0 };
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      const Ctor = t.startsWith('pointer') && this.ctx.win.PointerEvent ? this.ctx.win.PointerEvent : MouseEvent;
      btn.dispatchEvent(new Ctor(t, init));
    }
  }

  clickControl(sels) {
    this.wakeControls();
    const btn = this.queryControl(sels);
    if (!btn) return false;
    this.pressControl(btn);
    return true;
  }

  fwd(action, payload = {}) {
    if (this.ctx.isTop) return false;
    try { this.ctx.win.top.postMessage({ id: 'h5ve:tencent-action', action, ...payload }, '*'); return true; } catch { return false; }
  }

  playPause() {
    if (this.fwd('playPause') || !this.clickControl(PLAY_SELS)) return;
    setTimeout(() => {
      const btn = this.queryControl(PLAY_SELS);
      const lbl = btn ? `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${btn.textContent || ''}` : '';
      this.showTip(/暂停/.test(lbl) ? this.ctx.MSG.play : this.ctx.MSG.pause);
    }, 80);
  }

  toggleFullscreen() {
    if (this.fwd('toggleFullscreen')) return;
    if (!this.clickControl(FS_SELS)) this.fullScreen?.toggle();
    setTimeout(() => this.showTip(this.fullScreen?.isFull() ? this.ctx.MSG.fullscreen : this.ctx.MSG.exitFullscreen), 150);
  }

  isWebFullscreen() {
    const body = this.ctx.doc.body || this.ctx.doc.documentElement;
    const shell = this.updateShell();
    return !!(body.classList.contains('gm-fp-body') || (shell && !this.fullScreen?.isFull() && FullPage.isFull(this.ctx, shell)));
  }

  toggleWebFullscreen() {
    if (this.fwd('toggleWebFullscreen')) return;
    if (!this.clickControl(WEB_FS_SELS)) this.fullPage?.toggle();
    setTimeout(() => this.showTip(this.isWebFullscreen() ? this.ctx.MSG.webFullscreen : this.ctx.MSG.exitWebFullscreen), 150);
  }

  exitFullscreenOrWebFullscreen() {
    if (this.fwd('exitFullscreenOrWebFullscreen')) return;
    if (this.fullScreen?.isFull()) {
      if (!this.clickControl(FS_SELS)) this.fullScreen.exit();
      this.showTip(this.ctx.MSG.exitFullscreen);
    } else if (this.isWebFullscreen()) {
      if (!this.clickControl(WEB_FS_SELS)) this.fullPage?.exit();
      this.showTip(this.ctx.MSG.exitWebFullscreen);
    }
  }

  togglePip() {
    if (!this.fwd('togglePip') && this.clickControl('.txp_btn_pip, [aria-label*="画中画"].txp_btn')) this.showTip(this.ctx.MSG.pipEnter);
  }

  playNext() {
    if (this.fwd('playNext')) return;
    this.showTip(this.ctx.MSG.nextMV);
    this.clickControl(NEXT_SELS);
  }

  getRateOptions() {
    const parse = s => { const m = String(s || '').match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; };
    const seen = new Set();
    const opts = [];
    for (const el of this.findAll(RATE_OPT_SELS)) {
      if (!el?.isConnected) continue;
      const rate = parse(el.getAttribute('data-value') || el.getAttribute('data-payload') || el.getAttribute('data-label') || el.textContent);
      if (!rate || seen.has(rate)) continue;
      seen.add(rate);
      opts.push({ el, rate, label: el.getAttribute('data-label') || `${rate}X`, current: el.classList?.contains('txp_current') });
    }
    return opts.sort((a, b) => a.rate - b.rate);
  }

  applyRateOption(opt) {
    if (!opt?.el) return;
    this.wakeControls();
    const btn = this.queryControl(RATE_BTN_SELS) || this.findOne(RATE_BTN_SELS);
    if (btn) for (const t of ['mouseenter', 'mouseover', 'mousemove']) btn.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: this.ctx.win }));
    this.pressControl(opt.el);
    this.showTip(this.ctx.MSG.speedRate + opt.label);
  }

  adjustRate(delta) {
    if (this.fwd('adjustRate', { delta })) return;
    const opts = this.getRateOptions();
    if (!opts.length) return;
    const curOpt = opts.find(o => o.current);
    const cur = curOpt ? curOpt.rate : (Number(String(this.findOne(RATE_BTN_SELS)?.textContent || '').match(/(\d+(?:\.\d+)?)/)?.[1]) || 1);
    const next = delta > 0
      ? opts.find(o => o.rate > cur + 0.001) || opts[opts.length - 1]
      : [...opts].reverse().find(o => o.rate < cur - 0.001) || opts[0];
    this.applyRateOption(next);
  }

  resetOrRestoreRate() {
    if (this.fwd('resetOrRestoreRate')) return;
    const opts = this.getRateOptions();
    const target = opts.find(o => Math.abs(o.rate - 1) < 0.001) || opts.reduce((a, b) => (!a || Math.abs(b.rate - 1) < Math.abs(a.rate - 1) ? b : a), null);
    this.applyRateOption(target);
  }

  isConnected() {
    const t = this.updateShell();
    return !!(t?.isConnected && isVisibleEnough(this.ctx.win, this.ctx.doc, t));
  }

  destroy() {
    this.tip.clear();
    this.fullPage?.destroy();
  }
}

export const createTencentAdapter = ctx => ({
  id: 'tencent',
  match: () => ctx.host === 'v.qq.com' || ctx.host.endsWith('.v.qq.com') || (ctx.host.endsWith('.gtimg.cn') && /\/thumbplayer\//.test(ctx.path)),
  selectors: {
    shell: '#main-player, #main_player, .main-player-wrapper, .main_player_wrapper, #player-component, fake-iframe-video, fake-frame-video',
    tipHost: '#main-player, #main_player, .main-player-wrapper, .main_player_wrapper, #player-component'
  },
  hotkeys: { delete: [37, 38, 39, 40, 37 + SHIFT_MASK, 39 + SHIFT_MASK, 77 + SHIFT_MASK, 68, 70, 77, 80] },
  setup() {
    let scanTimer = 0;
    const onMessage = ev => {
      if (ev.data?.id === 'h5ve:tencent-action' && FWD_ACTIONS.has(ev.data.action) && ctx.currentSession?._h5veTencentFake) {
        ctx.currentSession[ev.data.action]?.(ev.data.delta);
      }
    };
    const ensure = () => {
      if (ctx.currentSession && !ctx.currentSession._h5veTencentFake) return;
      if (ctx.currentSession?._h5veTencentFake && ctx.currentSession.isConnected()) return;
      const target = TARGET_SELS.map(s => ctx.query(s)).find(Boolean);
      if (!target || !isVisibleEnough(ctx.win, ctx.doc, target)) return;
      if (ctx.currentSession?._h5veTencentFake && ctx.currentSession.video === target) return;
      ctx.currentSession?.destroy?.();
      ctx.currentSession = new TencentFakeSession(ctx);
      ctx.bus.emit('videochange', ctx.currentSession);
    };
    const MO = ctx.win.MutationObserver || MutationObserver;
    const obs = new MO(() => { clearTimeout(scanTimer); scanTimer = setTimeout(ensure, 80); });
    obs.observe(ctx.doc.documentElement || ctx.doc, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    const timer = setInterval(ensure, 900);
    ctx.win.addEventListener('message', onMessage, false);
    const offUrl = ctx.bus.on('urlchange', ensure);
    ensure();
    return () => {
      obs.disconnect();
      clearInterval(timer);
      clearTimeout(scanTimer);
      ctx.win.removeEventListener('message', onMessage, false);
      offUrl();
      if (ctx.currentSession?._h5veTencentFake) {
        ctx.currentSession.destroy();
        ctx.currentSession = null;
      }
    };
  }
});
