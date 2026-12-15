import { createBaiduAdapter } from './baidu.js';
import { createBilibiliAdapter } from './bilibili.js';
import { createCctvAdapter } from './cctv.js';
import { createDouyinAdapter } from './douyin.js';
import { createIqiyiAdapter } from './iqiyi.js';
import { createSimpleAdapters } from './simple.js';
import { createTencentAdapter } from './tencent.js';
import { createTiktokAdapter } from './tiktok.js';
import { createXAdapter } from './x-twitter.js';
import { createYoukuAdapter } from './youku.js';
import { createYoutubeAdapter } from './youtube.js';

export class AdapterRegistry {
  constructor(ctx, actions) {
    this.ctx = ctx;
    this.actions = actions;
    this.cleanups = [];
    const [vod115] = createSimpleAdapters(ctx);
    this.adapters = [
      createYoukuAdapter(ctx),
      createYoutubeAdapter(ctx),
      createBilibiliAdapter(ctx),
      createDouyinAdapter(ctx),
      createTiktokAdapter(ctx),
      createXAdapter(ctx),
      createTencentAdapter(ctx),
      vod115,
      createIqiyiAdapter(ctx),
      createBaiduAdapter(ctx),
      createCctvAdapter(ctx)
    ];
  }

  resolve() {
    return this.adapters.find(a => {
      try { return a.match(this.ctx); } catch { return false; }
    }) || null;
  }

  apply() {
    const adapter = this.resolve();
    this.ctx.activeAdapter = adapter;
    if (adapter) {
      this.ctx.debug('site adapter activated:', adapter.id);
      this.ctx.mergeConfig({
        selectors: adapter.selectors || {},
        controls: adapter.controls || {},
        flags: adapter.flags || {}
      });
      this.actions.applyHotkeys(adapter.hotkeys);
      const cleanup = adapter.setup?.(this.ctx, this.actions);
      if (typeof cleanup === 'function') this.cleanups.push(cleanup);
    }
    return adapter;
  }

  destroy() {
    for (const fn of this.cleanups.splice(0)) {
      try { fn(); } catch {}
    }
  }
}
