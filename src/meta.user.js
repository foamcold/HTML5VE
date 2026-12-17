// ==UserScript==
// @name             HTML5视频增强
// @name:en          HTML5 Video Enhancement
// @namespace        https://greasyfork.org/users/1015451
// @version          5.2.4
// @description      面向全站点的 HTML5 视频增强：截图、画中画、缓存、网页全屏、静音切换、默认播放速度与按站点倍速/音量记忆、每个功能可绑定多个键盘按键或鼠标左右中侧键（含长按/短按两套独立设置）、可自定义快进与音量跨度、可突破 100% 的音量上限（最高 300%）、0-9 数字键跳转、自定义进度比例、快捷键搜索翻页、跨框架扩展，并保留主流视频网站专项适配（含 YouTube / TikTok）。
// @description:en   Global HTML5 video enhancer: screenshots, picture-in-picture, caching, web fullscreen, mute toggle, default playback speed with per-site speed & volume memory, multiple keyboard or mouse shortcuts per action (separate tap and hold bindings), customizable seek/volume intervals and a volume ceiling above 100% (up to 300%), configurable 0-9 digit seeking targets, searchable paginated shortcut settings, cross-iframe support, and site-specific adapters including YouTube and TikTok.
// @author           foamcold
// @license          MIT
// @icon             data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="%236366f1"/><stop offset="100%" stop-color="%23ec4899"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(%23g)"/><polygon points="22,18 22,46 46,32" fill="%23ffffff"/><path d="M48 12 L50 18 L56 20 L50 22 L48 28 L46 22 L40 20 L46 18 Z" fill="%23fde047"/></svg>
// @run-at           document-start
// @grant            GM_addStyle
// @grant            GM_setValue
// @grant            GM_getValue
// @grant            GM_registerMenuCommand
// @grant            GM_xmlhttpRequest
// @grant            unsafeWindow
// @connect          vdn.apps.cntv.cn
// @connect          *
// @match            *://*/*
// @exclude          *://challenges.cloudflare.com/*
// @exclude          *://*.challenges.cloudflare.com/*
// @exclude          *://*/cdn-cgi/challenge-platform/*
// ==/UserScript==
