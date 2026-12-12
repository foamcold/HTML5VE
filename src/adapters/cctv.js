import { clearChildren, r1, sleep } from '../core/dom.js';

const SHELL_SEL = '.flash,#myFlash,#myPlayer';
const NATIVE_SEL = '.video-js, video[data-tm5-video]';

export const createCctvAdapter = ctx => ({
  id: 'cctv',
  match: () => /cntv\.cn|cctv\.com/.test(ctx.host) && !/^\/live\//.test(ctx.path),
  setup() {
    if (ctx.win.vodh5player) return;
    const is1P = /\.c[nc]tv\.c/.test(ctx.host);
    const hasNative = (root = ctx.query(SHELL_SEL)) => {
      try { return !!root && (root.matches?.(NATIVE_SEL) || !!ctx.query(NATIVE_SEL, root)); } catch { return false; }
    };
    const waitNative = (ms = 2500) => new Promise(resolve => {
      if (hasNative()) return resolve(true);
      let done = false;
      const MO = ctx.win.MutationObserver || MutationObserver;
      const finish = ok => { if (!done) { done = true; obs.disconnect(); clearTimeout(t); resolve(ok); } };
      const obs = new MO(() => { if (hasNative()) finish(true); });
      obs.observe(ctx.doc.documentElement || ctx.doc, { childList: true, subtree: true });
      const t = setTimeout(() => finish(hasNative()), ms);
    });

    (async () => {
      if (is1P) ctx.addStyle('.video_left,.jscroll-e,#sc0{height:500px!important}.gm-fp-body .flash,#myFlash,div[data-player],.vo_nr{height:100%!important}.gm-fp-body :is(.flash,#myFlash){width:100%!important}');
      await sleep(600);
      if (is1P && (ctx.win.vodh5player || await waitNative())) return;
      try {
        let vid = '';
        if (is1P) {
          vid = ctx.win.guid ||
            r1(/^https?:\/\/tv\.cntv\.cn\/video\/\w+\/(\w+)/, ctx.loc.href) ||
            r1(/^https?:\/\/xiyou\.cctv\.com\/\w-([\w-]+)\.html/, ctx.loc.href);
          if (!vid) {
            const adv = ctx.queryAll('script').find(el => el.src?.endsWith('Advertise.js'));
            if (adv?.parentNode) vid = r1(/"videoCenterId","(\w+)"/, ctx.queryAll('script', adv.parentNode).map(e => e.textContent).join(''));
          }
        } else {
          vid = r1(/videoCenterId=([^&]+)/, ctx.query('embed[src*="//player.cntv.cn/"]')?.getAttribute('flashvars') || '');
        }
        if (!vid) return;
        const resp = await new Promise((onload, onerror) => ctx.GM.xhr({
          method: 'GET', url: `https://vdn.apps.cntv.cn/api/getHttpVideoInfo.do?pid=${vid}`,
          responseType: 'json', onload, onerror, ontimeout: onerror
        }));
        const src = resp.response?.hls_url;
        const el = src && ctx.query(is1P ? SHELL_SEL : 'embed,object');
        if (!el || (is1P && (ctx.win.vodh5player || hasNative(el)))) return;
        const parent = is1P ? el : el.parentNode;
        if (!parent) return;
        const hi = is1P ? `${parent.clientHeight || 500}px` : '97%';
        clearChildren(parent);
        if (is1P) {
          if (parent.parentNode) parent.parentNode.style.height = hi;
          parent.style.height = hi;
        }
        if (!ctx.win.Clappr) {
          await ctx.loadScript('https://cdn.jsdelivr.net/npm/clappr@latest/dist/clappr.min.js');
          await ctx.loadScript('https://cdn.jsdelivr.net/gh/clappr/clappr-level-selector-plugin@latest/dist/level-selector.min.js');
        }
        if ((is1P && (ctx.win.vodh5player || hasNative(parent))) || !ctx.win.Clappr) return;
        const player = new ctx.win.Clappr.Player({
          source: src, autoPlay: true, width: '100%', height: hi, parent,
          plugins: ctx.win.LevelSelector ? [ctx.win.LevelSelector] : []
        });
        if (is1P) {
          const MO = ctx.win.MutationObserver || MutationObserver;
          const guard = new MO(() => {
            if (!hasNative(parent)) return;
            try { player.destroy(); } catch {}
            guard.disconnect();
          });
          guard.observe(parent, { childList: true, subtree: true });
          setTimeout(() => guard.disconnect(), 10000);
        }
      } catch (err) {
        console.error('CCTV H5 inject failed:', err);
      }
    })();
  }
});
