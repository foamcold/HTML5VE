export const createSimpleAdapters = ctx => {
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

  return [vod115];
};
