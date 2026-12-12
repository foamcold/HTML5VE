import { doClick } from '../core/dom.js';

export const createSimpleAdapters = ctx => {
  const clickOrHover = (primary, fallback) => {
    const btn = ctx.query(primary);
    if (btn) return doClick(ctx.doc, btn);
    const more = ctx.query('.kui-more-0, more-control');
    if (more) {
      more.dispatchEvent(new MouseEvent('mouseenter'));
      setTimeout(() => doClick(ctx.doc, ctx.query(fallback)), 50);
    }
  };

  const youku = {
    id: 'youku',
    match: () => ctx.domain === 'youku',
    selectors: { shell: '.youku-film-player, #ykPlayer, #youku-player, .yk-player' },
    controls: {
      webFullscreen: () => clickOrHover('.kui-webfullscreen-icon-0, #webfullscreen-icon, .kui-webfullscreen2-icon-0', '.kui-webfullscreen2-icon-0'),
      fullscreen: () => clickOrHover('.kui-fullscreen-icon-0, #fullscreen-icon, .kui-fullscreen2-icon-0', '.kui-fullscreen2-icon-0')
    },
    onVideoChange(session) {
      const sync = () => {
        if (!session.video) return;
        const pct = `${Math.round(session.video.volume * 100)}%`;
        const cur = ctx.query('.kui-volumecontrol-volume-current');
        const thumb = ctx.query('.kui-volumecontrol-input-range-thumb');
        const tip = ctx.query('.kui-volumecontrol-volume-tip, #volume-tip');
        if (cur) cur.style.height = cur.style.width = pct;
        if (thumb) thumb.style.bottom = thumb.style.left = pct;
        if (tip) tip.textContent = pct;
      };
      session.video.addEventListener('volumechange', sync);
      sync();
      return () => session.video.removeEventListener('volumechange', sync);
    }
  };

  const bilibili = {
    id: 'bilibili',
    match: () => ctx.domain === 'bilibili',
    selectors: {
      shell: '#bilibili-player',
      next: '.bpx-player-ctrl-next',
      webFullscreen: '.bpx-player-ctrl-web',
      fullscreen: '.bpx-player-ctrl-full',
      tipHost: '.bpx-player-video-area, .bpx-player-primary-area, #bilibili-player'
    },
    setup() {
      if (ctx.host.startsWith('live.')) ctx.mergeConfig({ isLive: true });
    }
  };

  const douyin = {
    id: 'douyin',
    match: () => ctx.domain === 'douyin',
    setup() { ctx.mergeConfig({ smartVideo: true }); }
  };

  const vod115 = {
    id: '115vod',
    match: () => ctx.domain === '115' || ctx.host.includes('115vod'),
    selectors: ctx.host.includes('115.com')
      ? { shell: '#my-app, .dplayer' }
      : { shell: '#js-video_box', webFullscreen: 'a[rel="web_fullscreen"]' },
    onVideoChange(session) {
      const isLixian = ctx.host.includes('115.com');
      const sync = () => {
        if (!session.video) return;
        const val = Math.round(session.video.volume * 100);
        const pct = `${val}%`;
        if (isLixian) {
          const range = ctx.query('input[type="range"].range');
          if (range) {
            range.value = val;
            range.dispatchEvent(new Event('input', { bubbles: true }));
            range.dispatchEvent(new Event('change', { bubbles: true }));
          } else {
            const dp = session.video.closest?.('.dplayer');
            if (dp) {
              ctx.query('.dplayer-volume-bar-wrap', dp)?.setAttribute('data-balloon', pct);
              const bar = ctx.query('.dplayer-volume-bar-inner', dp);
              if (bar) bar.style.width = pct;
            }
          }
        } else {
          const bar = ctx.query('span[rel="volume_in"]');
          const txt = ctx.query('em[rel="volume_value"]');
          if (bar) bar.style.height = pct;
          if (txt) txt.textContent = pct;
        }
      };
      session.video.addEventListener('volumechange', sync);
      sync();
      return () => session.video.removeEventListener('volumechange', sync);
    }
  };

  const iqiyi = {
    id: 'iqiyi',
    match: () => ctx.domain === 'iqiyi',
    selectors: {
      shell: '.XPlayer_root__eWzab',
      webFullscreen: 'div[class*="playerButtons_videofullBtn"]',
      fullscreen: 'div[class*="playerButtons_fullScreenBtn"], div[data-ai-entity="全屏按钮"]'
    },
    hotkeys: { delete: [38, 40] },
    onVideoChange(session) {
      const sync = () => {
        const el = ctx.query('.playerButtons_txtBtn__3p85H #text, div[class*="playerButtons_txtBtn"] #text');
        if (el) el.textContent = session.video.playbackRate === 1 ? '倍速' : `${session.video.playbackRate.toFixed(1)}X`;
      };
      session.video.addEventListener('ratechange', sync);
      sync();
      return () => session.video.removeEventListener('ratechange', sync);
    }
  };

  return [youku, bilibili, douyin, vod115, iqiyi];
};
