// ==UserScript==
// @name             HTML5视频增强
// @name:en          HTML5 Video Enhancement
// @namespace        https://greasyfork.org/users/1015451
// @version          5.0.0
// @description      面向全站点的 HTML5 视频增强：截图、画中画、缓存、网页全屏、静音切换、默认播放速度与按站点倍速/音量记忆、每个功能可绑定多个键盘按键或鼠标左右中侧键（含长按/短按两套独立设置）、可自定义快进与音量跨度、可突破 100% 的音量上限（最高 300%）、0-9 数字键跳转、自定义进度比例、快捷键搜索翻页、跨框架扩展，并保留主流视频网站专项适配（含 YouTube / TikTok）。
// @description:en   Global HTML5 video enhancer: screenshots, picture-in-picture, caching, web fullscreen, mute toggle, default playback speed with per-site speed & volume memory, multiple keyboard or mouse shortcuts per action (separate tap and hold bindings), customizable seek/volume intervals and a volume ceiling above 100% (up to 300%), configurable 0-9 digit seeking targets, searchable paginated shortcut settings, cross-iframe support, and site-specific adapters including YouTube and TikTok.
// @author           foamcold
// @license          MIT
// @run-at           document-start
// @grant            GM_addStyle
// @grant            GM_setValue
// @grant            GM_getValue
// @grant            GM_registerMenuCommand
// @grant            GM_xmlhttpRequest
// @grant            unsafeWindow
// @connect          vdn.apps.cntv.cn
// @match            *://*/*
// @exclude          *://challenges.cloudflare.com/*
// @exclude          *://*.challenges.cloudflare.com/*
// @exclude          *://*/cdn-cgi/challenge-platform/*
// ==/UserScript==
