export const PANEL_CSS = `
.h5-enhanced-sidebar {
  --bg: #fff; --sf: #f6f7f9; --sf2: #eceef2; --bd: #e4e7ec; --bd2: #d3d8e0;
  --tx: #14161a; --mt: #6b7280; --ac: #2f6bff; --ac2: rgba(47,107,255,0.1);
  --hd: #b26a00; --hd2: #fff5e6; --dg: #e5484d; --dg2: rgba(229,72,77,0.1);
  position: fixed; top: 0; right: 0; width: min(680px, 100vw); height: 100%;
  background: var(--bg); box-shadow: -8px 0 32px rgba(15,23,42,0.18);
  z-index: 2147483647; display: flex; flex-direction: column;
  transform: translateX(102%); transition: transform 0.3s cubic-bezier(0.25,0.8,0.25,1);
  font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
  color: var(--tx); text-align: left; box-sizing: border-box;
}
.h5-enhanced-sidebar.active { transform: translateX(0); }
.h5-enhanced-sidebar :is(*, *::before, *::after) { box-sizing: border-box; }
.h5-sidebar-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 16px 20px 14px; border-bottom: 1px solid var(--bd); flex: none; }
.h5-sidebar-title { margin: 0; font-size: 15px; font-weight: 650; }
.h5-sidebar-subtitle { margin: 2px 0 0; font-size: 11.5px; color: var(--mt); }
.h5-sidebar-close { flex: none; width: 28px; height: 28px; margin: -2px -4px 0 0; border: 1px solid transparent; border-radius: 8px; background: none; color: var(--mt); font-size: 18px; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.15s, color 0.15s; }
.h5-sidebar-close:hover { background: var(--dg2); color: var(--dg); }
.h5-tabs { display: flex; padding: 10px 20px; border-bottom: 1px solid var(--bd); flex: none; }
.h5-tabs-inner { display: flex; gap: 2px; padding: 3px; width: 100%; background: var(--sf); border-radius: 10px; }
.h5-tab { flex: 1; height: 28px; padding: 0 12px; border: 0; border-radius: 8px; background: none; color: var(--mt); font: 600 12.5px inherit; cursor: pointer; transition: background 0.15s, color 0.15s; }
.h5-tab:hover { color: var(--tx); }
.h5-tab.active { background: var(--bg); color: var(--ac); box-shadow: 0 1px 2px rgba(15,23,42,0.1); }
.h5-sidebar-body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px 28px; }
.h5-sidebar-body::-webkit-scrollbar { width: 10px; }
.h5-sidebar-body::-webkit-scrollbar-thumb { background: var(--bd2); border-radius: 999px; border: 3px solid var(--bg); }
.h5-card { border: 1px solid var(--bd); border-radius: 12px; background: var(--bg); margin: 0 0 14px; }
.h5-card-head { padding: 12px 16px 10px; border-bottom: 1px solid var(--bd); }
.h5-card-title { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--mt); }
.h5-card-hint { margin: 3px 0 0; font-size: 11.5px; color: var(--mt); }
.h5-card-body { padding: 2px 16px; }
.h5-card-body.h5-card-body-flush { padding: 0; }
.h5-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; }
.h5-row + .h5-row, .h5-hk-row + .h5-hk-row { border-top: 1px solid var(--bd); }
.h5-row-text, .h5-hk-main { min-width: 0; }
.h5-row-label { display: block; font-size: 13px; font-weight: 550; }
.h5-row-desc { display: block; margin-top: 2px; font-size: 11.5px; color: var(--mt); }
.h5-row-control { flex: none; display: flex; align-items: center; min-height: 30px; gap: 6px; }
.h5-unit { flex: none; min-width: 11px; font-size: 11.5px; color: var(--mt); }
.h5-input { height: 30px; width: 78px; padding: 0 8px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--bg); color: var(--tx); font: 13px inherit; text-align: center; outline: none; transition: border-color 0.15s, box-shadow 0.15s; }
.h5-input:focus, .h5-select:focus, .h5-search:focus { border-color: var(--ac); box-shadow: 0 0 0 3px var(--ac2); }
.h5-switch { appearance: none; -webkit-appearance: none; position: relative; flex: none; width: 38px; height: 22px; margin: 0; border: 1px solid var(--bd2); border-radius: 999px; background: var(--sf2); cursor: pointer; outline: none; transition: background 0.18s, border-color 0.18s; }
.h5-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 999px; background: #fff; box-shadow: 0 1px 2px rgba(15,23,42,0.28); transition: transform 0.18s; }
.h5-switch:checked { background: var(--ac); border-color: var(--ac); }
.h5-switch:checked::after { transform: translateX(16px); }
.h5-switch:focus-visible { box-shadow: 0 0 0 3px var(--ac2); }
.h5-digit-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; padding: 10px 0; }
.h5-digit-cell { display: flex; align-items: center; gap: 6px; }
.h5-digit-key { font-size: 11.5px; font-weight: 600; color: var(--mt); width: 12px; text-align: center; flex: none; }
.h5-digit-cell .h5-input { width: 100%; min-width: 0; padding: 0 4px; }
.h5-btn { height: 28px; padding: 0 10px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--bg); color: var(--tx); font: 500 12px inherit; cursor: pointer; white-space: nowrap; transition: background 0.15s, border-color 0.15s, color 0.15s; }
.h5-btn:hover { background: var(--sf); }
.h5-btn:disabled { opacity: 0.45; cursor: default; }
.h5-btn.is-danger { color: var(--dg); border-color: rgba(229,72,77,0.35); background: var(--dg2); }
.h5-toolbar { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-bottom: 1px solid var(--bd); }
.h5-search { flex: 1; min-width: 0; height: 30px; padding: 0 10px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--sf); color: var(--tx); font: 12.5px inherit; outline: none; transition: border-color 0.15s, box-shadow 0.15s, background 0.15s; }
.h5-search:focus { background: var(--bg); }
.h5-search-count, .h5-page-size-label { flex: none; font-size: 11.5px; color: var(--mt); white-space: nowrap; }
.h5-hk-nav { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; padding: 8px 16px; border-bottom: 1px solid var(--bd); background: var(--sf); }
.h5-hk-nav-left, .h5-pager { display: flex; align-items: center; gap: 8px; min-width: 0; }
.h5-hk-head, .h5-hk-row { display: grid; align-items: center; gap: 10px; grid-template-columns: 42px minmax(200px, 1.3fr) minmax(145px, 1.05fr) 76px; }
.h5-hk-head { padding: 7px 16px; border-bottom: 1px solid var(--bd); }
.h5-hk-head span { font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--mt); }
.h5-hk-head span:nth-child(1) { text-align: center; }
.h5-hk-head span:nth-child(4) { text-align: right; }
.h5-hk-body { padding: 4px 8px 8px; }
.h5-hk-row { padding: 8px 8px; border-radius: 8px; }
.h5-hk-row:hover { background: var(--sf); }
.h5-hk-row.is-off :is(.h5-hk-main, .h5-hk-keys) { opacity: 0.5; }
.h5-hk-toggle { display: flex; align-items: center; justify-content: center; }
.h5-hk-name { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 550; line-height: 1.3; }
.h5-hk-name-text, .h5-chip-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.h5-badge { flex: none; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; background: var(--sf2); color: var(--mt); }
.h5-badge.is-hold { background: var(--hd2); color: var(--hd); }
.h5-hk-desc { display: block; margin-top: 2px; font-size: 11.5px; color: var(--mt); line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.h5-hk-desc.is-error, .h5-status.is-error { color: var(--dg); }
.h5-hk-keys { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; }
.h5-chip { display: inline-flex; align-items: center; gap: 2px; max-width: 100%; min-width: 0; padding: 2px 3px 2px 8px; border: 1px solid var(--bd2); border-radius: 999px; background: var(--bg); font-size: 11.5px; color: var(--tx); }
.h5-chip.is-hold { border-color: rgba(178,106,0,0.35); background: var(--hd2); color: var(--hd); }
.h5-chip-label { font: 11.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.h5-chip-x { flex: none; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 999px; background: none; color: currentColor; opacity: 0.55; font-size: 12px; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.h5-chip-x:hover { opacity: 1; background: var(--dg2); color: var(--dg); }
.h5-chip.is-recording { padding: 2px 8px; border-style: dashed; border-color: var(--ac); background: var(--ac2); color: var(--ac); font-weight: 600; cursor: pointer; font-family: inherit; animation: h5-pulse 1.4s ease-in-out infinite; }
@keyframes h5-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
.h5-hk-empty { padding: 22px 16px; text-align: center; color: var(--mt); font-size: 12px; }
.h5-page-size { display: inline-flex; align-items: center; gap: 6px; }
.h5-select { height: 28px; padding: 0 4px; border: 1px solid var(--bd2); border-radius: 8px; background: var(--bg); color: var(--tx); font: 12px inherit; cursor: pointer; outline: none; }
.h5-pager-info { min-width: 48px; text-align: center; font-size: 11.5px; color: var(--mt); font-variant-numeric: tabular-nums; }
.h5-panel-toast { position: absolute; left: 50%; bottom: 18px; z-index: 10; max-width: calc(100% - 40px); padding: 7px 14px; border-radius: 999px; background: rgba(20, 22, 26, 0.92); color: #fff; font-size: 12px; font-weight: 500; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.24); border: 1px solid rgba(255, 255, 255, 0.14); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; opacity: 0; transform: translate(-50%, 8px); transition: opacity 0.18s ease, transform 0.18s ease; }
.h5-panel-toast.is-visible { opacity: 1; transform: translate(-50%, 0); }
.h5-panel-toast.is-error { background: var(--dg); border-color: rgba(255, 255, 255, 0.22); }
.h5-enhanced-sidebar.is-capturing { user-select: none; -webkit-user-select: none; }
.h5-enhanced-sidebar.is-capturing :is(#panel-hotkeys .h5-card, .h5-card-speed-rules, .h5-card-seek-rules) { border-color: var(--ac); box-shadow: 0 0 0 3px var(--ac2); cursor: crosshair; }
.h5-enhanced-sidebar.is-capturing :is(#panel-hotkeys .h5-card, .h5-card-speed-rules, .h5-card-seek-rules) :not(.is-danger) { cursor: crosshair; }
.h5-enhanced-sidebar.is-capturing :is(.h5-hk-row, .h5-sr-row).is-capturing-row { background: var(--ac2); }
.h5-enhanced-sidebar.is-capturing .h5-btn.is-danger { cursor: pointer; }
.h5-sr-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 10px 16px; border-bottom: 1px solid var(--bd); background: var(--sf); }
.h5-sr-toolbar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.h5-sr-body { padding: 4px 8px 8px; }
.h5-sr-row { display: grid; align-items: center; gap: 8px; grid-template-columns: 42px 66px 78px minmax(110px, 1fr) 56px; padding: 8px; border-radius: 8px; }
.h5-sr-row.h5-seek-row { grid-template-columns: 42px 86px minmax(120px, 1fr) 56px; }
.h5-sr-row + .h5-sr-row { border-top: 1px solid var(--bd); }
.h5-sr-row:hover { background: var(--sf); }
.h5-sr-row.is-off > :not(.h5-hk-toggle):not(.h5-sr-ops) { opacity: 0.5; }
.h5-sr-mode { width: 100%; }
.h5-sr-mode.is-hold { border-color: rgba(178,106,0,0.35); background: var(--hd2); color: var(--hd); font-weight: 600; }
.h5-sr-rate-wrap { display: flex; align-items: center; gap: 4px; }
.h5-sr-rate { width: 58px; padding: 0 4px; }
.h5-sr-percent { width: 64px; padding: 0 4px; }
.h5-sr-ops { text-align: right; }
@media (prefers-color-scheme: dark) {
  .h5-enhanced-sidebar {
    --bg: #17181b; --sf: #1f2126; --sf2: #2a2d33; --bd: #2c2f35; --bd2: #3b3f47;
    --tx: #f2f3f5; --mt: #9aa1ad; --ac: #6c9bff; --ac2: rgba(108,155,255,0.16);
    --hd: #f0b25c; --hd2: rgba(240,178,92,0.14); --dg: #ff6b70; --dg2: rgba(255,107,112,0.14);
    color-scheme: dark; box-shadow: -8px 0 32px rgba(0,0,0,0.55);
  }
  .h5-tab.active { box-shadow: 0 1px 2px rgba(0,0,0,0.45); }
}
@media (max-width: 720px) {
  .h5-enhanced-sidebar { width: 100vw; }
  .h5-sidebar-body { padding: 14px 14px 24px; }
  .h5-tabs { padding: 8px 14px; }
  .h5-hk-head, .h5-hk-row { grid-template-columns: 38px minmax(0, 1.15fr) minmax(0, 1fr) 72px; gap: 8px; }
  .h5-sr-row { grid-template-columns: 38px 60px 70px minmax(0, 1fr) 52px; gap: 6px; }
  .h5-sr-row.h5-seek-row { grid-template-columns: 38px 78px minmax(0, 1fr) 52px; }
}
`;
