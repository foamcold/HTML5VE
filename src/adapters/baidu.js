import { closest } from '../core/dom.js';

const BAIDU_PAN_HOST_RE = /(?:^|\.)(?:pan|yun)\.baidu\.com$/i;
const BAIDU_AD_CONTAINER_SEL = '.vp-ad-video-container, .vp-video__player--ad-video';
const BAIDU_AD_SRC_RE = /\/issue\/netdisk\/vip\/video\//i;
const BAIDU_PAN_CSS = `
.vp-video .vp-video__player .video-js .vjs-tech[data-h5-angle] {
  top: 0 !important;
  left: 0 !important;
}
`;

export const createBaiduAdapter = ctx => ({
  id: 'baidu-pan',
  match: () => ctx.domain === 'baidu' && BAIDU_PAN_HOST_RE.test(ctx.host),
  selectors: {
    shell: '.vp-file-video-container, .vp-video__player--file-video, .video-js',
    fullscreen: '.vp-video__control-bar--button[title="全屏"], .vjs-fullscreen-control',
    play: '.vp-video__control-bar--button.play-toggle, .vjs-play-control',
    next: '.vp-video__control-bar--button[title="下一集"]:not(.is-disabled)',
    tipHost: '.vp-file-video-container, .vp-video__player'
  },
  isIgnoredVideo(video) {
    if (!video) return false;
    if (closest(video, BAIDU_AD_CONTAINER_SEL)) return true;
    const src = String(video.currentSrc || video.src || '');
    return BAIDU_AD_SRC_RE.test(src);
  },
  setup() {
    ctx.addStyle(BAIDU_PAN_CSS);
  }
});
