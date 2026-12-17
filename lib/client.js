window.__ModuleLoader__.load({
  id: "dsh-scribe",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect, useCallback, useMemo, useRef } = React;

    const STYLE_ID = "dsh-scribe-style";
    const API_BASE = "/dsh-captions/api";

    let authoritativeLocale = "";
    const localeListeners = new Set();

    function extractLocaleCode(snapshot) {
      if (!snapshot) return "";
      if (typeof snapshot === "string") return snapshot.trim();
      const candidate =
        snapshot.active ||
        snapshot.locale ||
        snapshot.language ||
        snapshot.lang ||
        "";
      return typeof candidate === "string" ? candidate.trim() : "";
    }

    function notifyLocaleListeners() {
      for (const fn of localeListeners) {
        try {
          fn();
        } catch {
          // ignore listener errors
        }
      }
    }

    function setAuthoritativeLocale(next) {
      const code = extractLocaleCode(next);
      if (!code || code === authoritativeLocale) return;
      authoritativeLocale = code;
      notifyLocaleListeners();
    }

    function isZhLocale() {
      const docLang =
        typeof document !== "undefined" && document.documentElement
          ? document.documentElement.lang
          : "";
      const navLang =
        typeof navigator !== "undefined" ? navigator.language : "";
      const lang = (authoritativeLocale || docLang || navLang || "zh").toLowerCase();
      return lang.startsWith("zh");
    }

    let lastSyncedThemeMode = null;

    function detectDshThemePreference() {
      if (typeof document !== "undefined") {
        const src =
          document.documentElement &&
          document.documentElement.dataset &&
          document.documentElement.dataset.dsThemeSource;
        if (src === "system" || src === "dark" || src === "light") return src;
      }
      return null;
    }

    function detectDshDark() {
      if (typeof document === "undefined" || !document.body) return true;
      if (document.body.hasAttribute("data-ds-dark-theme")) {
        const val = document.body.getAttribute("data-ds-dark-theme");
        return val !== "false" && val !== "0";
      }
      if (document.documentElement.classList.contains("dark")) return true;
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    }

    function syncDshThemeToHost(modeOverride) {
      let mode = null;
      if (modeOverride === "dark" || modeOverride === "light" || modeOverride === "system") {
        mode = modeOverride;
      } else {
        mode = detectDshThemePreference();
      }
      const payload = mode ? { mode } : { resolvedDark: detectDshDark() };
      const cacheKey = mode || (payload.resolvedDark ? "resolved:dark" : "resolved:light");
      if (cacheKey === lastSyncedThemeMode) return;
      lastSyncedThemeMode = cacheKey;

      fetch(API_BASE + "/theme", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(() => {
        lastSyncedThemeMode = null;
      });
    }

    function syncFromThemeSnapshot(snapshot) {
      if (!snapshot) return;
      if (snapshot.preference === "system") {
        syncDshThemeToHost("system");
        return;
      }
      const scheme = snapshot.active && snapshot.active.colorScheme;
      if (scheme === "dark" || scheme === "light") {
        syncDshThemeToHost(scheme);
      } else if (snapshot.preference === "dark" || snapshot.preference === "light") {
        syncDshThemeToHost(snapshot.preference);
      }
    }

    function ensureStyles() {
      if (typeof document === "undefined" || !document.head) return;
      if (document.getElementById(STYLE_ID)) return;
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
.dcap-wrap {
  color-scheme: light;
  --paper: #fff;
  --effort-text: #075fb7;
  --effort-track: #e9e9e9;
  --field: #f8f8f8;
  --hover: #ededed;
  --rule: #ebebeb;
  --edge: #dedede;
  --track: #c3c3c3;
  --muted: #646464;
  --secondary: #474747;
  --ink: #161616;
  --inverse: #fff;
  --press: #343434;
  container: scribe / inline-size;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 760px;
  min-width: 0;
  gap: 12px;
  padding: 2px 0 24px;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  accent-color: var(--ink);
  caret-color: var(--ink);
}
html.dark body:not([data-ds-dark-theme]) .dcap-wrap,
body[data-ds-dark-theme]:not([data-ds-dark-theme="false"]):not([data-ds-dark-theme="0"]) .dcap-wrap {
  color-scheme: dark;
  --paper: #181818;
  --effort-text: #82c1ff;
  --effort-track: #444;
  --field: #232323;
  --hover: #333;
  --rule: #2e2e2e;
  --edge: #3d3d3d;
  --track: #525252;
  --muted: #aaa;
  --secondary: #cbcbcb;
  --ink: #f7f7f7;
  --inverse: #111;
  --press: #dbdbdb;
}
.dcap-wrap *, .dcap-wrap *::before, .dcap-wrap *::after { box-sizing: border-box; }
.dcap-wrap * { scrollbar-width: thin; scrollbar-color: var(--track) transparent; }
.dcap-wrap ::selection { color: var(--inverse); background: var(--ink); }
.dcap-wrap :is(button,select,input,textarea,summary):focus-visible {
  outline: 1.5px solid var(--ink);
  outline-offset: 2px;
}
/* Let transparent native controls inside the model selector stay transparent. */
.dcap-wrap :is(button,select,input,textarea):disabled { cursor: not-allowed; }
.dcap-wrap :where(button,select,input,textarea):where(:disabled) { opacity: .48; }
.dcap-wrap :is(input,textarea)::placeholder { color: var(--muted); opacity: .86; }
.dcap-banner, .dcap-status-left, .dcap-actions, .dcap-row, .dcap-group-head, .dcap-test-bar, .dcap-record, .dcap-notice {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.dcap-banner, .dcap-row, .dcap-group-head { justify-content: space-between; }
.dcap-actions, .dcap-group-head, .dcap-record, .dcap-banner, .dcap-test-bar { flex-wrap: wrap; }
.dcap-banner { padding: 3px 1px; gap: 10px; }
.dcap-status-left { flex: 1 1 220px; gap: 11px; }
.dcap-status-left > div { min-width: 0; }
.dcap-mark { display: flex; flex: none; }
.dcap-dot { display: inline-block; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--ink); }
.dcap-status-title .dcap-dot { width: 5px; height: 5px; margin-inline-start: 7px; vertical-align: middle; }
.dcap-dot-off { background: var(--paper); border: 1.5px solid var(--muted); }
.dcap-dot-warn { border-radius: 1px; transform: rotate(45deg); }
.dcap-dot-err { border-radius: 2px; }
.dcap-status-title, .dcap-tool-title, .dcap-group-label { font-size: 13px; font-weight: 600; }
.dcap-status-sub, .dcap-subtitle, .dcap-row-desc { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.5; }
.dcap-status-sub { margin-top: 1px; font-variant-numeric: tabular-nums; }
.dcap-actions { gap: 6px; }
.dcap-actions > * { max-width: 100%; min-width: 0; }
.dcap-btn, .dcap-item-copy, .dcap-notice-close, .dcap-cite {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 29px;
  padding: 4px 10px;
  background: var(--paper);
  color: var(--ink);
  border: 1px solid var(--edge);
  border-radius: 7px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  text-align: center;
  cursor: pointer;
  transition: background .12s, border-color .12s, color .12s;
}
.dcap-wrap :is(.dcap-btn,.dcap-item-copy,.dcap-notice-close,.dcap-cite):hover:enabled { background: var(--hover); }
.dcap-wrap .dcap-btn-primary, .dcap-wrap .dcap-btn-warn, .dcap-btn-danger:hover:enabled {
  color: var(--inverse);
  border-color: var(--ink);
  background: var(--ink);
}
.dcap-wrap :is(.dcap-btn-primary,.dcap-btn-warn,.dcap-btn-danger):hover:enabled {
  background: var(--press); color: var(--inverse); border-color: var(--press);
}
.dcap-btn-danger { border-color: var(--muted); }
.dcap-btn-danger::before { content: ""; width: 6px; height: 6px; background: currentColor; border-radius: 1px; }
.dcap-nav, .dcap-scenes { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); }
.dcap-nav { gap: 2px; border-bottom: 1px solid var(--edge); }
.dcap-nav .dcap-btn {
  position: relative; gap: 6px; padding: 7px 3px 9px;
  border: 0; border-radius: 6px 6px 0 0; background: transparent; color: var(--muted);
}
.dcap-nav .dcap-btn svg { flex: none; }
.dcap-nav .dcap-btn[aria-pressed=true] { color: var(--ink); font-weight: 600; }
.dcap-nav .dcap-btn[aria-pressed=true]::after {
  content: ""; position: absolute; inset: auto 12% -1px; height: 2px; background: currentColor; border-radius: 2px;
}
.dcap-scenes { gap: 5px; grid-template-columns: repeat(6,minmax(0,1fr)); }
.dcap-scenes .dcap-btn { padding-inline: 4px; }
.dcap-group, .dcap-card, .dcap-tool, .dcap-row-col, .dcap-row-info, .dcap-item, .dcap-stream-box {
  display: flex; flex-direction: column; min-width: 0;
}
.dcap-tool { gap: 12px; }
.dcap-group { gap: 7px; }
.dcap-group-head { padding: 0 1px; }
.dcap-group-head .dcap-btn, .dcap-jump-btn { min-height: 25px; padding: 3px 8px; }
.dcap-card, .dcap-record {
  border: 1px solid var(--edge);
  border-radius: 11px;
  background: var(--paper);
}
.dcap-card { overflow: hidden; }
.dcap-row, .dcap-row-col, .dcap-record { padding: 10px 13px; gap: 10px; }
.dcap-row { gap: 16px; }
.dcap-card > :is(.dcap-row,.dcap-row-col,.dcap-advanced) + :is(.dcap-row,.dcap-row-col,.dcap-advanced),
.dcap-advanced > .dcap-row, .dcap-advanced > .dcap-row-col { border-top: 1px solid var(--rule); }
.dcap-tool .dcap-row-col > .dcap-row { padding: 6px 0; }
.dcap-tool .dcap-row-col > .dcap-row + .dcap-row { margin-top: -10px; border-top: 1px solid var(--rule); }
.dcap-row-info { gap: 2px; flex: 1; }
.dcap-row-title { color: var(--ink); font-size: 13px; font-weight: 500; }
.dcap-switch {
  position: relative; flex: none; width: 30px; height: 17px;
  padding: 0; border: 0; border-radius: 100px; background: var(--track);
  cursor: pointer; transition: background .14s, box-shadow .14s;
}
.dcap-switch[data-checked=true] { background: var(--ink); }
.dcap-switch:hover:enabled { box-shadow: 0 0 0 3px var(--hover); }
.dcap-switch:active:enabled { box-shadow: 0 0 0 3px var(--edge); }
.dcap-switch-thumb {
  position: absolute; top: 2px; left: 2px; width: 13px; height: 13px;
  border-radius: 50%; background: #fff; transition: transform .14s;
}
.dcap-switch[data-checked=true] .dcap-switch-thumb { transform: translateX(13px); background: var(--inverse); }
.dcap-select, .dcap-input, .dcap-textarea {
  min-width: 0; max-width: 100%; min-height: 30px; padding: 4px 9px;
  border-radius: 7px; border: 1px solid var(--edge);
  background: var(--field); color: var(--ink); font: inherit; font-size: 12px;
}
.dcap-wrap :is(.dcap-select,.dcap-input,.dcap-textarea):hover:enabled { border-color: var(--track); }
.dcap-wrap :is(.dcap-select,.dcap-input,.dcap-textarea):focus-visible {
  border-color: var(--ink); background-color: var(--paper); outline: none;
  box-shadow: 0 0 0 2px var(--hover);
}
.dcap-row > :is(.dcap-input,.dcap-select) { flex: 0 1 42%; width: 42%; max-width: 285px; }
.dcap-select {
  cursor: pointer; appearance: none; text-overflow: ellipsis; padding-right: 26px;
  background-image: linear-gradient(45deg,transparent 49%,currentColor 50% 65%,transparent 66%),
    linear-gradient(-45deg,transparent 49%,currentColor 50% 65%,transparent 66%);
  background-size: 5px 5px; background-position: right 13px center, right 9px center; background-repeat: no-repeat;
}
.dcap-select :is(option,optgroup) { background: var(--paper); color: var(--ink); }
@supports (appearance: base-select) {
  .dcap-select, .dcap-select::picker(select) { appearance: base-select; }
  .dcap-select { align-items: center; }
  .dcap-select::picker-icon { display: none; }
  .dcap-select::picker(select) {
    margin-block: 4px; padding: 4px; max-height: min(340px,60vh); max-width: 90vw;
    background: var(--paper); color: var(--ink); border: 1px solid var(--edge);
    border-radius: 9px; box-shadow: 0 6px 20px #0002; font: inherit; scrollbar-width: thin;
  }
  .dcap-select option { padding: 6px 8px; border-radius: 5px; gap: 7px; overflow-wrap: anywhere; white-space: normal; }
  .dcap-select option:checked { font-weight: 600; background: var(--field); }
  .dcap-select option:is(:hover,:focus-visible) { background: var(--hover); outline: none; }
  .dcap-select option:focus-visible { box-shadow: inset 0 0 0 1px var(--muted); }
}
.dcap-actions .dcap-input, .dcap-test-bar .dcap-input { flex: 1 1 140px; }
.dcap-textarea { width: 100%; min-height: 66px; padding: 9px 10px; resize: vertical; line-height: 1.65; }
.dcap-tool .dcap-textarea { min-height: 102px; }
.dcap-model-effort {
  display: flex; flex-direction: column; align-items: center; gap: 1px;
  margin: 0 auto; width: min(230px,100%); padding: 12px 0 10px; min-width: 0;
}
.dcap-effort-value { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 14px; font-weight: 600; color: var(--effort-text); line-height: 19px; }
.dcap-model-name { display: flex; position: relative; align-items: center; max-width: 100%;
  min-height: 21px; padding: 0 8px; color: var(--muted); border-radius: 6px; font-size: 12px; gap: 5px; }
.dcap-model-name > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dcap-model-name::after { content: ""; width: 5px; height: 5px; flex: none; transform: rotate(-45deg);
  border-right: 1px solid currentColor; border-bottom: 1px solid currentColor; opacity: .75; }
.dcap-model-name:hover:not(:has(:disabled)) { background: var(--hover); color: var(--ink); }
.dcap-model-name select,.dcap-effort-rail input { position: absolute; width: 100%; height: 100%; margin: 0;
  opacity: 0; inset: 0; z-index: 1; cursor: pointer; padding: 0; border: 0; }
.dcap-model-name select { font: inherit; font-size: 13px; }
.dcap-effort-rail { position: relative; width: 100%; height: 30px; margin: 7px 0 1px; border-radius: 20px; }
.dcap-effort-rail::before { content: ""; position: absolute; inset: 3px 0;
  background: linear-gradient(to right,#0089ff var(--progress),var(--effort-track) var(--progress));
  box-shadow: inset 0 0 0 1px #00000008; border-radius: 20px; }
.dcap-effort-rail::after { content: ""; width: 28px; height: 28px; border-radius: 50%;
  position: absolute; top: 1px; left: var(--progress); transform: translateX(-50%); background: #fff;
  box-shadow: 0 1px 3px #0002,0 0 0 1px #0001; }
.dcap-effort-rail:hover:not(:has(:disabled))::after { box-shadow: 0 1px 5px #0003,0 0 0 1px #0001; }
.dcap-effort-rail:active:not(:has(:disabled))::after { transform: translateX(-50%) scale(.94); }
.dcap-effort-rail::before, .dcap-effort-rail::after, .dcap-effort-dots i { corner-shape: round; }
.dcap-effort-rail input { appearance: none; }
.dcap-effort-rail input::-webkit-slider-thumb { appearance: none; width: 28px; height: 28px; }
.dcap-effort-rail input::-moz-range-thumb { width: 28px; height: 28px; border: 0; }
.dcap-effort-dots { position: absolute; inset: 0 12px; display: flex; align-items: center; justify-content: space-between; }
.dcap-effort-dots i { width: 4px; height: 4px; border-radius: 50%; background: var(--muted); opacity: .41; }
.dcap-effort-dots i.filled { background: #fff; opacity: .38; }
.dcap-model-name:has(:focus-visible),.dcap-effort-rail:has(:focus-visible) { outline: 2px solid var(--effort-text); outline-offset: 3px; }
.dcap-model-effort:has(select:disabled) { opacity: .56; }
.dcap-model-effort :disabled { cursor: not-allowed; }
.dcap-effort-rail:has(input:disabled)::before { background: var(--effort-track); }
.dcap-model-effort[data-fixed="true"] .dcap-effort-value { color: var(--muted); font-size: 12px; }
@media (forced-colors: active) {
  .dcap-effort-rail input { opacity: 1; appearance: auto; }
  .dcap-effort-rail::before,.dcap-effort-rail::after,.dcap-effort-dots { display: none; }
}
.dcap-slider-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dcap-slider {
  appearance: none; width: 132px; margin: 0; min-width: 0; height: 20px;
  background: linear-gradient(var(--track),var(--track)) center / 100% 3px no-repeat;
  cursor: pointer; border: none;
}
.dcap-slider::-webkit-slider-thumb {
  appearance: none; width: 12px; height: 12px; border-radius: 50%;
  background: var(--ink); border: 1px solid var(--paper); box-shadow: 0 1px 2px #0002;
}
.dcap-slider-val { min-width: 48px; text-align: right; font-size: 12px; font-variant-numeric: tabular-nums; }
.dcap-row-col.dcap-ink { display: grid; grid-template-columns: minmax(0, 2fr) minmax(300px, 3fr); gap: 14px; }
.dcap-ink-preview {
  position: relative; display: grid; place-items: center; padding: 12px 8px; min-height: 62px;
  border-radius: 8px; background: linear-gradient(120deg,#474747,#bebebe);
  box-shadow: inset 0 0 0 1px var(--edge); overflow: hidden;
}
.dcap-ink-preview div { position: absolute; inset: 1px; border-radius: 7px; }
.dcap-ink-preview span { position: relative; text-align: center; font-size: 21px; line-height: 1.4; }
.dcap-ink-controls { display: grid; gap: 8px; align-content: center; min-width: 0; font-size: 12px; }
.dcap-ink-presets, .dcap-ink-pickers { display: grid; grid-auto-columns: minmax(0,1fr); grid-auto-flow: column; gap: 6px; }
.dcap-ink-presets .dcap-btn { padding: 4px; }
.dcap-wrap .dcap-ink-presets .dcap-btn[aria-pressed=true] { background: var(--ink); color: var(--inverse); border-color: var(--ink); }
.dcap-ink-presets .dcap-btn:enabled:active, .dcap-color:active { transform: translateY(1px); }
.dcap-color {
  display: flex; align-items: center; gap: 6px; min-width: 0; padding: 6px 8px;
  border: 1px solid var(--edge); border-radius: 7px; position: relative; cursor: pointer; line-height: 1.5;
}
.dcap-color:hover { background: var(--field); border-color: var(--track); }
.dcap-color:focus-within { outline: 1.5px solid var(--ink); outline-offset: 2px; }
.dcap-color input[type=color] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.dcap-swatch { width: 15px; height: 15px; flex: none; border-radius: 50%; box-shadow: inset 0 0 0 1px #8886; }
.dcap-hex { margin-left: auto; font: 11px/1.5 Consolas, monospace; color: var(--muted); white-space: nowrap; }
.dcap-ink .dcap-slider { flex: 1; width: auto; }
@container scribe (max-width: 550px) {
  .dcap-row-col.dcap-ink { grid-template-columns: minmax(0, 1fr); gap: 10px; }
}
@container scribe (max-width: 325px) {
  .dcap-ink-pickers { grid-auto-flow: row; }
}
.dcap-notice {
  padding: 8px 10px; border-radius: 7px; background: var(--field);
  color: var(--secondary); font-size: 12px; border: 1px solid var(--edge);
}
.dcap-notice-err, .dcap-notice-warn { color: var(--ink); }
.dcap-notice-err::before, .dcap-notice-warn::before {
  content: "!"; flex: none; text-align: center; font-weight: 700; line-height: 16px;
  width: 16px; height: 16px; border-radius: 50%; color: var(--inverse); background: var(--ink);
}
.dcap-notice-warn::before { background: transparent; color: inherit; outline: 1px solid currentColor; }
.dcap-notice-close { background: transparent; flex: none; margin-left: auto; min-height: 21px; width: 21px; border: none; padding: 0; font-size: 15px; }
.dcap-stream-box { max-height: 295px; min-height: 96px; overflow-y: auto; padding: 3px 13px; }
.dcap-stream-empty { margin: auto; text-align: center; font-size: 12px; color: var(--muted); padding: 16px 10px; }
.dcap-item { gap: 3px; padding: 9px 0; }
.dcap-item + .dcap-item { border-top: 1px solid var(--rule); }
.dcap-item-live { border-inline-start: 2px solid var(--ink); padding-left: 10px; }
.dcap-item-meta, .dcap-item-meta-right { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.dcap-item-meta { justify-content: space-between; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
.dcap-item-copy, .dcap-cite { min-height: 21px; font-size: 11px; padding: 1px 6px; border-radius: 5px; }
.dcap-item-trans { font-size: 13px; font-weight: 500; }
.dcap-item-src { font-size: 12px; color: var(--secondary); }
.dcap-jump-bar { text-align: center; padding: 5px; }
.dcap-test-bar { padding: 9px 12px; border-top: 1px solid var(--rule); }
.dcap-scroller { max-height: 208px; overflow: auto; }
.dcap-scroller > label {
  display: flex; align-items: center; gap: 8px; padding: 6px;
  border-bottom: 1px solid var(--rule); cursor: pointer; font-size: 12px;
}
.dcap-scroller > label:has(input:checked), .dcap-scroller > label:hover { background: var(--field); }
.dcap-scroller input { margin: 0; flex: none; width: 14px; height: 14px; }
.dcap-panel-hint { background: var(--field); padding: 9px 11px; border-radius: 7px; }
.dcap-progress { width: 100%; height: 5px; border: none; appearance: none; }
.dcap-progress::-webkit-progress-bar { background: var(--hover); border-radius: 5px; }
.dcap-progress::-webkit-progress-value { background: var(--ink); border-radius: 5px; }
.dcap-tool table { width: 100%; text-align: left; border-collapse: collapse; font-size: 12px; }
.dcap-tool :is(th,td) { padding: 7px; border-bottom: 1px solid var(--rule); font-variant-numeric: tabular-nums; }
.dcap-tool th { color: var(--muted); font-weight: 500; white-space: nowrap; }
.dcap-sheet { overflow: auto; max-height: 380px; }
.dcap-transcript { max-height: 285px; overflow: auto; }
.dcap-transcript > .dcap-item > div:last-child { color: var(--secondary); }
.dcap-sheet table { min-width: 365px; }
.dcap-sheet thead { background: var(--field); }
.dcap-sheet td:nth-child(n+2):nth-child(-n+4) { white-space: nowrap; }
.dcap-panel-hint > .dcap-actions { justify-content: space-between; }
.dcap-attachment { display: block; max-width: 100%; max-height: 180px; margin: 7px 0 2px; border-radius: 7px; cursor: zoom-in; }
.dcap-notes { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.75; }
.dcap-notes > strong { display: block; margin-top: 10px; font-size: 13px; }
.dcap-notes > strong:first-child { margin-top: 0; }
.dcap-reference { background: var(--field); padding: 8px 12px; border-left: 2px solid var(--ink); border-radius: 0 7px 7px 0; }
.dcap-reference .dcap-btn { margin-top: 6px; }
.dcap-record strong { flex: 1 1 110px; }
.dcap-wrap summary {
  cursor: pointer; list-style: none; display: flex; align-items: center; gap: 8px;
  color: var(--secondary); font-size: 12px; font-weight: 500;
}
.dcap-wrap summary::after {
  content: ""; margin-left: auto; width: 6px; height: 6px; margin-right: 3px;
  border: solid currentColor; border-width: 0 1px 1px 0; transform: rotate(45deg) translate(-1px,-1px);
}
.dcap-wrap details[open] > summary::after { transform: rotate(225deg) translate(-1px,-1px); }
.dcap-wrap summary:hover, .dcap-wrap details[open] > summary { color: var(--ink); }
.dcap-wrap details:not(.dcap-advanced,.dcap-timing) { padding: 8px 10px; border-radius: 7px; border: 1px solid var(--edge); }
.dcap-wrap details:not(.dcap-advanced,.dcap-timing)[open] > summary, .dcap-wrap details .dcap-actions { margin-bottom: 6px; }
.dcap-item-meta-right { min-width: 0; max-width: 100%; }
.dcap-item-meta:has(.dcap-timing[open]), .dcap-item-meta-right:has(.dcap-timing[open]) { align-items: flex-start; }
.dcap-item-meta:has(.dcap-timing[open]) > span { line-height: 22px; }
.dcap-wrap .dcap-timing { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.dcap-wrap .dcap-timing > summary { font-size: 11px; font-weight: 500; min-height: 22px;
  padding: 1px 6px; gap: 8px; border-radius: 5px; color: var(--muted); }
.dcap-wrap .dcap-timing > summary:hover { background: var(--hover); }
.dcap-wrap .dcap-timing > summary:active { color: var(--ink); }
.dcap-wrap .dcap-timing[open] { background: var(--field); border-radius: 6px; }
.dcap-timing-body { display: grid; gap: 3px; line-height: 1.5; padding: 2px 8px 6px; }
.dcap-timing-body > span { color: var(--secondary); }
.dcap-wrap .dcap-advanced > summary { padding: 10px 13px; background: var(--field); }
.dcap-wrap .dcap-advanced > summary:hover { background: var(--hover); }
.dcap-wrap .dcap-advanced > summary:focus-visible { outline-offset: -3px; }
@container scribe (max-width: 620px) {
  .dcap-scenes { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .dcap-nav .dcap-btn { font-size: 12px; gap: 4px; }
  .dcap-row { gap: 10px; }
  .dcap-slider { width: min(29cqi,132px); }
  .dcap-tool .dcap-actions:has(+ .dcap-scroller) .dcap-input { flex-basis: 100%; }
}
@container scribe (max-width: 465px) {
  .dcap-nav .dcap-btn svg { display: none; }
  .dcap-sheet table, .dcap-sheet tbody { display: block; min-width: 0; }
  .dcap-sheet thead { display: block; height: 0; overflow: hidden; clip-path: inset(50%); }
  .dcap-sheet tbody tr { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 5px; padding: 8px 0; }
  .dcap-sheet tr + tr { border-top: 1px solid var(--rule); }
  .dcap-sheet td { border: 0; padding: 0; }
  .dcap-sheet td:first-child { grid-column: 1 / -1; font-weight: 600; }
  .dcap-sheet td:last-child { grid-column: 1 / -1; font-size: 11px; }
  .dcap-sheet .dcap-passed { display: none; }
  .dcap-sheet td::before { content: attr(data-label); display: block; color: var(--muted); font-size: 11px; }
  .dcap-sheet td:last-child::before { display: inline; margin-right: 5px; }
  .dcap-banner .dcap-actions { flex: 1 0 100%; display: grid; }
  .dcap-row, .dcap-row-col, .dcap-record { padding: 9px 10px; }
  .dcap-row:has(> :is(.dcap-select,.dcap-input,.dcap-btn)) { flex-wrap: wrap; }
  .dcap-row:has(> :is(.dcap-select,.dcap-input,.dcap-btn)) .dcap-row-info { flex-basis: 100%; }
  .dcap-row > :is(.dcap-select,.dcap-input) { flex-basis: 100%; width: 100%; max-width: none; }
  .dcap-slider-wrap { flex: 0 1 45%; }
  .dcap-slider { flex: 1; }
  .dcap-test-bar .dcap-input { flex-basis: 100%; }
}
@container scribe (max-width: 315px) {
  .dcap-nav, .dcap-scenes { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .dcap-row:has(> .dcap-slider-wrap) { flex-wrap: wrap; }
  .dcap-row > .dcap-slider-wrap { flex-basis: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .dcap-wrap * { transition: none !important; }
}
@media (forced-colors: active) {
  .dcap-select, .dcap-slider { appearance: auto; }
  .dcap-switch { border: 1px solid ButtonText; }
  .dcap-switch-thumb { background: ButtonText !important; }
  .dcap-nav .dcap-btn[aria-pressed=true], .dcap-btn-primary { text-decoration: underline; }
}

`;
      document.head.appendChild(style);
    }

    async function apiRequest(path, method = "GET", body) {
      const res = await fetch(API_BASE + path, {
        method,
        credentials: "same-origin",
        headers: body !== undefined ? { "content-type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    }

    function formatTime(ts) {
      if (!ts) return "";
      const d = new Date(ts);
      const p = (n) => String(n).padStart(2, "0");
      return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    }

    function triggerDownload(filename, content, mimeType = "text/plain;charset=utf-8") {
      const text = String(content ?? "");
      const needsBom = /\.(?:srt|txt)$/i.test(String(filename || "")) && !text.startsWith("\uFEFF");
      const blob = new Blob([needsBom ? `\uFEFF${text}` : text], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function copyTextToClipboard(text) {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        try {
          await navigator.clipboard.writeText(text);
          return;
        } catch {
          // Fall through to execCommand fallback in non-secure / embedded WebView contexts
        }
      }
      if (typeof document === "undefined" || !document.body) {
        throw new Error("Clipboard unavailable");
      }
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.left = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      let copied = false;
      try {
        copied = typeof document.execCommand === "function" && document.execCommand("copy");
      } finally {
        document.body.removeChild(ta);
      }
      if (!copied) {
        throw new Error("Clipboard copy failed");
      }
    }

    function ToggleSwitch({ checked, disabled, onChange, ariaLabel }) {
      return h(
        "button",
        {
          type: "button",
          role: "switch",
          "aria-checked": String(Boolean(checked)),
          "aria-label": ariaLabel || undefined,
          "data-checked": String(Boolean(checked)),
          className: "dcap-switch",
          disabled: Boolean(disabled),
          onClick: () => !disabled && onChange(!checked)
        },
        h("span", { className: "dcap-switch-thumb", "aria-hidden": "true" })
      );
    }

    function SettingRow({ title, desc, control }) {
      return h(
        "div",
        { className: "dcap-row" },
        h(
          "div",
          { className: "dcap-row-info" },
          h("div", { className: "dcap-row-title" }, title),
          desc ? h("div", { className: "dcap-row-desc" }, desc) : null
        ),
        control
      );
    }

    // The settings host loads this module on its own. Keep the two original
    // sprites in sync with UiDraw without requesting the framed package icon.
    const whale20 = [
      "......ssssssss......",
      "....ss........ss....",
      "......wwwwwwww......",
      "..s.ww........ww.s..",
      "...w............w...",
      "..w..............w..",
      "s.w.....##..#..#.w.s",
      "s.w..#####..####.w.s",
      "s.w.##..###..##..w.s",
      "s.w.#....#####...w.s",
      "s.w.#..#..#.##...w.s",
      "s.w.m#######m#...w.s",
      "s.w...#####......w.s",
      "s.w..............w.s",
      "..w..............w..",
      "...w............w...",
      "..s.ww........ww.s..",
      "......wwwwwwww......",
      "....ss........ss....",
      "......ssssssss......"
    ];
    const whale32 = [
      "............ssssssss............",
      ".........sss........sss.........",
      ".......ss..............ss.......",
      "...........wwwwwwwwww...........",
      "........www..........www........",
      "....s..w................w..s....",
      "......w..................w......",
      "..s..........................s..",
      "....w......................w....",
      ".s..w......................w..s.",
      ".s.w........................w.s.",
      ".s.w...............#........w.s.",
      "s..w..........m##..##...#...w..s",
      "s..w.....m######...##.###...w..s",
      "s..w....########....####....w..s",
      "s..w...##....####...###.....w..s",
      "s..w...#......########......w..s",
      "s..w...#.......##..##.......w..s",
      "s..w...m#...#...#####m......w..s",
      "s..w....##..##..###.##......w..s",
      ".s.w......########..........w.s.",
      ".s.w........................w.s.",
      ".s..w......................w..s.",
      "....w......................w....",
      "..s..........................s..",
      "......w..................w......",
      "....s..w................w..s....",
      "........www..........www........",
      "...........wwwwwwwwww...........",
      ".......ss..............ss.......",
      ".........sss........sss.........",
      "............ssssssss............"
    ];

    function whalePaths(grid, size) {
      const paths = { s: "", w: "", m: "", "#": "" };
      const edge = n => Math.floor(n * size / grid.length);
      grid.forEach((row, y) => {
        for (let x = 0; x < row.length;) {
          const ink = row[x];
          let end = x + 1;
          while (row[end] === ink) end++;
          if (ink !== ".") {
            const w = Math.max(1, edge(end) - edge(x));
            const h = Math.max(1, edge(y + 1) - edge(y));
            paths[ink] += "M" + edge(x) + " " + edge(y) + "h" + w + "v" + h + "h-" + w + "z";
          }
          x = end;
        }
      });
      return [paths.s, paths.w, paths.m, paths["#"]];
    }

    const marks = new Map([16, 18, 20, 24, 32].map(n => [n, whalePaths(n < 28 ? whale20 : whale32, n)]));
    function CaptionsNavIcon({ size = 16 }) {
      const n = Number(size);
      const pixels = marks.has(n) ? n : n >= 28 ? 32 : 20;
      return h("svg", {
        width: size, height: size, viewBox: "0 0 " + pixels + " " + pixels,
        shapeRendering: "crispEdges", fill: "currentColor", stroke: "none",
        "aria-hidden": true, focusable: false
      }, ...marks.get(pixels).map((d, i) =>
        h("path", { key: i, d, fillOpacity: [0.43, 0.70, 0.86, 1][i] })));
    }

    const toolIcons = {
      settings: "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM6 11h3m4 0h5M6 15h7m3 0h2",
      speed: "M3 17a10 10 0 1 1 18 0M12 14l5-5M6 18h12",
      scenes: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M6 10h2m8 0h2",
      meetings: "M7 4H5v17h14V4h-2M9 2h6v4H9zM9 11h6m-6 5h4"
    };
    function ToolIcon({ id }) {
      return h("svg", { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
        strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
        h("path", { d: toolIcons[id] }));
    }

    const modelKey = (provider, model) => JSON.stringify([provider, model]);
    const hasTranslation = item => item.translatedText && item.translatedText.trim() !== item.sourceText?.trim();

    // A running DSH service may still hold the previous plugin after a client update.
    const needsHostRestart = (settings, status) =>
      typeof settings.orbEnabled !== "boolean" || settings.orbSize === undefined || settings.orbOpacity === undefined ||
      settings.meetingAudioSource === undefined || settings.captionAudioSource === undefined ||
      (settings.backgroundEnabled === undefined && status.captionsVisible === undefined);

    // Both windows use the same controls, but save to separate fields.
    function textAppearance(zh, settings, change, meeting = false) {
      const t = (cn, en) => zh ? cn : en;
      const fillKey = meeting ? "meetingFontColor" : "fontColor";
      const edgeKey = meeting ? "meetingOutlineColor" : "outlineColor";
      const widthKey = meeting ? "meetingOutlineWidth" : "outlineWidth";
      if (settings[widthKey] === undefined) {
        return h("div", { className: "dcap-row dcap-row-desc" },
          t("重启 DSH 服务后可调整文字颜色、描边和全透明背景。", "Restart the DSH service to enable text colors, outlines and transparent backgrounds."));
      }
      const fill = settings[fillKey], edge = settings[edgeKey], width = settings[widthKey];
      const theme = meeting ? settings.meetingTheme : settings.overlayTheme;
      const dark = theme === "cinema" || (theme === "dsh" &&
        (settings.dshThemeMode === "dark" || (settings.dshThemeMode !== "light" && detectDshDark())));
      const color = fill || (dark ? "#F7F7F7" : "#161616");
      const opacity = meeting ? settings.meetingOpacity : settings.opacity;
      const prefix = meeting ? t("会议", "Meeting ") : t("字幕", "Caption ");
      const preset = (label, fontColor, outlineColor, outlineWidth) =>
        h("button", { type: "button", className: "dcap-btn",
          "aria-pressed": fill === fontColor && (!outlineWidth || edge === outlineColor) && width === outlineWidth,
          onClick: () => change({ [fillKey]: fontColor, [edgeKey]: outlineColor, [widthKey]: outlineWidth }) }, label);
      function picker(key, label, value) {
        return h("label", { className: "dcap-color" },
          h("span", { className: "dcap-swatch", style: { backgroundColor: value } }), label,
          h("span", { className: "dcap-hex" }, settings[key] || t("主题", "Theme")),
          h("input", { type: "color", value, "aria-label": prefix + label, onChange: e =>
            change({ [key]: e.target.value.toUpperCase(), ...(key === edgeKey && !width ? { [widthKey]: 1.5 } : {}) }) }));
      }
      const weight = meeting ? settings.meetingFontBold : settings.fontBold;
      const thickness = t("描边粗细", "Outline width");
      return h("div", { className: "dcap-row-col dcap-ink", role: "group",
        "aria-label": prefix + t("配色与描边", "colors and outline") },
        h("div", { className: "dcap-ink-preview", "aria-hidden": true },
          h("div", { style: { opacity: opacity / 100, background: theme === "cinema" ? "#0f0f0f" : dark ? "#181818" : "#fff" } }),
          h("span", { style: { color, fontWeight: weight ? 700 : 400,
            WebkitTextStroke: `${2 * width}px ${edge}`, paintOrder: "stroke fill" } },
            meeting ? t("会议记录", "Meeting notes") : t("字幕预览", "Captions"))),
        h("div", { className: "dcap-ink-controls" },
          h("div", { className: "dcap-ink-presets" },
            preset(t("跟随主题", "Theme"), "", "#000000", 0),
            preset(t("白字黑边", "White on black"), "#FFFFFF", "#000000", 1.5),
            preset(t("黑字白边", "Black on white"), "#000000", "#FFFFFF", 1.5)),
          h("div", { className: "dcap-ink-pickers" },
            picker(fillKey, t("文字颜色", "Text color"), color),
            picker(edgeKey, t("描边颜色", "Outline color"), edge)),
          h("div", { className: "dcap-slider-wrap" }, h("span", null, thickness),
            h("input", { type: "range", className: "dcap-slider", min: 0, max: 4, step: 0.5,
              "aria-label": prefix + thickness, value: width, "aria-valuetext": width + "px",
              onChange: e => change({ [widthKey]: Number(e.target.value) }) }),
            h("span", { className: "dcap-slider-val" }, width + "px"))));
    }

    function effortOptions(reasoning) {
      return (reasoning?.efforts || []).filter(e => e.id && !/^(auto|default)$/i.test(e.id));
    }

    function concreteEffort(steps, preferred, effective) {
      for (const id of [preferred, effective, "off", "none", "minimal", "low"]) {
        const found = steps.find(e => e.id.toLowerCase() === String(id || "").toLowerCase());
        if (found) return found.id;
      }
      return steps[0]?.id;
    }

    // Both panels use the same accessible native controls. Their selections are independent.
    function modelEffort({ zh, groupLabel, modelName, modelSelect, steps, value, onChange,
      disabled, sliderLabel = zh ? "思考强度" : "Reasoning Effort" }) {
      const index = Math.max(0, steps.findIndex(e => e.id.toLowerCase() === String(value).toLowerCase()));
      const effort = steps[index];
      const known = { off: "Off", none: "Off", minimal: "Minimal", low: "Low", medium: "Medium",
        high: "High", xhigh: "Extra High", max: "Max" };
      const name = effort ? known[effort.id.toLowerCase()] || effort.name || effort.id :
        zh ? "强度不可调" : "Fixed effort";
      const progress = steps.length > 1 ? index / (steps.length - 1) : 0;

      return h("div", { className: "dcap-model-effort", role: "group", "data-fixed": String(!effort),
        "aria-label": groupLabel },
        h("div", { className: "dcap-effort-value" }, name),
        h("label", { className: "dcap-model-name" },
          h("span", { "aria-hidden": true }, modelName), modelSelect),
        steps.length > 1 ? h("div", { className: "dcap-effort-rail",
          style: { "--progress": `calc(${progress * 100}% + ${14 - 28 * progress}px)` } },
          h("div", { className: "dcap-effort-dots", "aria-hidden": true },
            ...steps.map((step, i) => h("i", { key: step.id, className: i < index ? "filled" : "" }))),
          h("input", { type: "range", min: 0, max: steps.length - 1, step: 1, value: index, disabled,
            "aria-label": sliderLabel, "aria-valuetext": name,
            onChange: e => onChange(steps[Number(e.target.value)].id)
          })) : null
      );
    }

    function CaptionTools({ tool, zh, settings, catalog, status, languages, scenes, speed, setSpeed,
      meeting, setMeeting, setStatus, updateSetting, updateSliderSetting, refreshModels, flash, applyAuthoritativeSettings, sseState }) {
      const [busy, setBusy] = useState(false);
      const [selected, setSelected] = useState(null);
      const [rounds, setRounds] = useState(2);
      const [filter, setFilter] = useState("");
      const [sheets, setSheets] = useState({});
      const [common, setCommon] = useState(false);
      const [title, setTitle] = useState("");
      const [archive, setArchive] = useState([]);
      const [chosen, setChosen] = useState("");
      const [detail, setDetail] = useState(null);
      const [summaryChoice, setSummaryChoice] = useState(null);
      const [confirmDelete, setConfirmDelete] = useState("");
      const [refresh, setRefresh] = useState(0);
      const [outputLanguage, setOutputLanguage] = useState("");
      const [reference, setReference] = useState(null);
      const [aliases, setAliases] = useState({});
      const t = (cn, en) => zh ? cn : en;
      const button = (label, onClick, disabled = false, kind = "", pressed) =>
        h("button", { type: "button", className: "dcap-btn" + (kind ? " dcap-btn-" + kind : ""), onClick, disabled, "aria-pressed": pressed }, label);
      const hint = (text) => h("div", { className: "dcap-subtitle" }, text);
      const actions = (...children) => h("div", { className: "dcap-actions" }, ...children);
      const panel = (label, ...children) => h("div", { className: "dcap-card" },
        h("div", { className: "dcap-row-col" }, h("div", { className: "dcap-tool-title" }, label), ...children));
      const select = (label, value, onChange, options, disabled = false) => h("select", {
        "aria-label": label, title: label, value, disabled, className: "dcap-select",
        onChange: (event) => onChange(event.target.value)
      }, ...options.map(([id, text]) => h("option", { key: id, value: id }, text)));
      const progress = (done, total) => h("progress", { className: "dcap-progress", value: done, max: total,
        "aria-label": t("任务进度", "Progress") });
      const run = async (fn) => {
        setBusy(true);
        try { await fn(); } catch (err) { flash(err.message, true); }
        finally { setBusy(false); }
      };
      const active = meeting.active;
      const job = meeting.job;
      const route = status.activeRoute;
      const models = useMemo(() => (catalog.flatModels || []).map((m) => ({
        ...m, key: modelKey(m.provider, m.id), label: (m.providerName || m.provider) + " · " + (m.name || m.id)
      })), [catalog.flatModels]);
      const routeKey = route ? modelKey(route.provider, route.model) : "";
      const target = settings.targetLanguage;
      const languageName = (id) => {
        const lang = languages.find((l) => l.code === id);
        return (zh ? lang?.label : lang?.enLabel) || id;
      };
      const listChanged = active?.id ? active.id : meeting.revision;
      useEffect(() => {
        if (tool !== "meetings") return;
        let disposed = false;
        (async () => {
          try {
            const response = await apiRequest("/meetings");
            if (disposed) return;
            setArchive(response.items);
            const id = response.items.some((m) => m.id === chosen) ? chosen : response.items[0]?.id || "";
            if (id !== chosen) { setChosen(id); setDetail(null); return; }
            if (id) {
              const result = await apiRequest("/meetings?id=" + encodeURIComponent(id));
              if (!disposed) setDetail(result.detail);
            } else setDetail(null);
          } catch (err) { if (!disposed) flash(err.message, true); }
        })();
        return () => { disposed = true; };
      }, [tool, chosen, listChanged, job?.running, refresh, flash]);

      useEffect(() => {
        if (sseState === "connected" || (!speed.running && !job?.running && !active)) return;
        const timer = setInterval(() => {
          apiRequest("/tools").then((data) => { setSpeed(data.speed); setMeeting(data.meeting); }).catch(() => {});
        }, 1800);
        return () => clearInterval(timer);
      }, [sseState, speed.running, job?.running, active?.id]);

      const meetingAction = (body) => run(async () => {
        const data = await apiRequest("/meetings", "POST", body);
        if (data.status) setStatus(data.status);
        setMeeting((prev) => prev.revision > data.meeting.revision ? prev : data.meeting);
        if (body.action === "start") { setChosen(data.id); setTitle(""); setDetail(null); }
        if (body.action === "delete") { setConfirmDelete(""); setChosen(""); setDetail(null); }
        if (body.action === "rename-speaker") { setReference(null); flash(t("说话人名称已保存", "Speaker name saved")); }
        setRefresh((n) => n + 1);
      });

      const oldHost = needsHostRestart(settings, status);
      const recordState = active ? h("div", { className: "dcap-record" },
        h("span", { className: "dcap-dot dcap-dot-err" }),
        h("strong", null, (meeting.paused ? t("已暂停 · ", "Paused · ") : t("正在记录 · ", "Recording · ")) + active.title),
        hint(t(`${active.count} 条 · 本机存档`, `${active.count} entries · Local archive`)),
        button(t("结束记录", "End meeting"), () => meetingAction({ action: "stop", id: active.id }), busy, "danger")
      ) : null;

      const [customSource, setCustomSource] = useState({});
      const [appDraft, setAppDraft] = useState({});
      function audioRow(key, title, running) {
        const source = settings[key] ?? "system";
        const options = [["system", t("系统混音", "System mix")], ["wemeetapp", t("腾讯会议", "Tencent Meeting")],
          ["msedge", "Microsoft Edge"], ["chrome", "Google Chrome"], ["firefox", "Firefox"], ["brave", "Brave"],
          ["vivaldi", "Vivaldi"], ["opera", "Opera"], ["vlc", "VLC"]];
        if (!source) options.unshift(["", t("请重新选择音源", "Select audio source")]);
        else if (!options.some(([id]) => id === source)) options.push([source, source + ".exe"]);
        const current = customSource[key] && !running ? "__custom__" : source;
        const activeAudio = key === "meetingAudioSource" ? meeting.meetingAudioStatus : meeting.captionAudioStatus;
        const app = (appDraft[key] || "").trim().replace(/\.exe$/i, "").toLowerCase();
        const valid = /^[a-z0-9][a-z0-9_.-]{0,62}$/.test(app) && !app.endsWith(".") && !app.endsWith(".exe") && app !== "system";
        const setCustom = value => setCustomSource(prev => ({ ...prev, [key]: value }));
        const desc = !source ? t("原音源配置无效，重新选择后才能开始。", "Invalid saved source. Choose one before starting.") :
          running && activeAudio === "unavailable" ? t("音频不可用，请关闭该窗口后重试。", "Unavailable. Restart this panel to retry.") :
          running && activeAudio === "waiting" ? t("等待应用启动，不会切到系统混音。", "Waiting for the app. No fallback to system audio.") :
          running ? t("停止此窗口后可更换来源。", "Stop this panel to change source.") :
          source === "system" ? (key === "meetingAudioSource" ? t("会收录其他应用的声音。建议选择会议应用。", "Includes other apps. Select your meeting app to isolate it.") :
            t("识别系统正在播放的所有声音。", "Transcribe all system playback.")) :
            t("仅识别所选应用播放的声音，不含本机麦克风。", "App playback only. Excludes microphone input.");
        return h("div", { key },
          h(SettingRow, { title, desc, control: h("select", { className: "dcap-select", "aria-label": title, value: current,
            disabled: running, onChange: e => {
              const value = e.target.value;
              setCustom(value === "__custom__");
              if (value !== "__custom__") updateSetting({ [key]: value });
            } }, ...options.concat([["__custom__", t("其他应用…", "Other app…")]]).map(([id, label]) =>
              h("option", { key: id, value: id, disabled: !id || (id !== "system" && !meeting.appAudioReady) }, label))) }),
          current === "__custom__" ? h("form", { className: "dcap-test-bar", onSubmit: async e => {
            e.preventDefault();
            if (valid && await updateSetting({ [key]: app })) setCustom(false);
          } }, h("input", { className: "dcap-input", placeholder: t("进程名，例如 vlc.exe", "Process name, e.g. vlc.exe"),
            value: appDraft[key] || "", "aria-label": title + t("进程名", " process"), maxLength: 67,
            "aria-invalid": !!appDraft[key] && !valid,
            onChange: e => { const value = e.target.value; setAppDraft(prev => ({ ...prev, [key]: value })); } }),
          h("button", { type: "submit", className: "dcap-btn", disabled: !valid }, t("应用", "Apply")),
          button(t("取消", "Cancel"), () => setCustom(false)),
          appDraft[key] && !valid ? hint(t("仅填写进程名，如 vlc.exe。请勿填写路径或 system。", "Use a process name like vlc.exe, without a path. The name system is reserved.")) : null) : null);
      }

      function sliderRow([key, title, min, max, unit, desc]) {
        const value = settings[key];
        return h(SettingRow, { key, title, desc,
          control: h("div", { className: "dcap-slider-wrap" },
            h("input", { type: "range", className: "dcap-slider", "aria-label": title,
              min, max, step: 1, value, "aria-valuetext": value + unit,
              onChange: e => updateSliderSetting({ [key]: Number(e.target.value) }) }),
            h("span", { className: "dcap-slider-val" }, value + unit))
        });
      }

      function standbyPanel() {
        return h("div", { className: "dcap-card" },
          h(SettingRow, {
            title: t("显示悬浮球", "Show floating button"),
            desc: settings.orbEnabled
              ? t("松手自动贴边，空闲 3 秒后半隐藏。鼠标移入时展开。", "Snaps to the nearest edge. Hides halfway after 3 seconds. Hover to reveal.")
              : t("关闭后，暂停的窗口保持可见。入会提醒可单独开启。", "Paused windows stay visible. Meeting prompts work independently."),
            control: h(ToggleSwitch, { checked: settings.orbEnabled, ariaLabel: t("显示悬浮球", "Show floating button"),
              onChange: v => updateSetting({ orbEnabled: v }, true) })
          }),
          !settings.orbEnabled && !status.captionsVisible && tool === "settings" ? h(SettingRow, {
            title: t("字幕栏", "Caption bar"),
            desc: t("打开后按播放键开始监听。", "Press play in the bar to listen."),
            control: button(t("打开字幕栏", "Open caption bar"), () => run(async () => {
              const data = await apiRequest("/action", "POST", { action: "open-paused" });
              setStatus(data.status);
            }), busy)
          }) : null,
          sliderRow(["orbSize", t("悬浮球大小", "Floating button size"), 36, 80, "px",
            settings.orbEnabled ? t("点击打开字幕栏。全部暂停 15 秒后收起。", "Click to open captions. Folds after 15 seconds when all audio is paused.")
              : t("入会提醒沿用此大小。", "Also sizes meeting prompts.")]),
          sliderRow(["orbOpacity", t("悬浮球背景不透明度", "Floating button opacity"), 20, 100, "%",
            t("入会提醒共用此设置。拖动时收起，松手再展开。", "The meeting prompt shares this background. Drag to fold it, release to expand.")]),
          h(SettingRow, {
            title: t("腾讯会议入会提醒", "Tencent Meeting prompt"),
            desc: !settings.meetingPrompts ? t("关闭时不检测会议窗口。", "Meeting detection is off.") :
              meeting.watchStatus === "unavailable" ? t("提醒服务暂不可用，正在重试。可手动开始。", "Retrying. You can start a meeting manually.") :
              meeting.inRoom ? t("已检测到腾讯会议。正在记录或已跳过提醒时不会重复弹窗。", "Meeting detected. No repeat prompts while recording or after dismissal.") :
              meeting.watchStatus === "ready" ? t("正在检测会议窗口。进入会议后，确认才开始记录。", "Watching for a meeting. Recording requires confirmation.") :
              t("只检查会议窗口。收到提示后，点击开始才记录。", "Checks meeting windows only. Recording requires a click."),
            control: h(ToggleSwitch, { checked: !!settings.meetingPrompts,
              ariaLabel: t("腾讯会议入会提醒", "Tencent Meeting prompt"), onChange: v => updateSetting({ meetingPrompts: v }, true) })
          }),
          audioRow("captionAudioSource", t("字幕栏音源", "Caption audio"), !!status.captionsVisible && !status.captionPaused),
          audioRow("meetingAudioSource", t("会议纪要音源", "Meeting audio"), !!active),
          !meeting.appAudioReady ? h("div", { className: "dcap-row-col" }, hint(t("分应用识别需在插件目录运行 bin\\setup-app-audio.ps1，安装后刷新。",
            "For per-app audio, run bin\\setup-app-audio.ps1 in the plugin folder, then refresh."))) : null,
          tool === "settings" && !active ? h(SettingRow, {
            title: t("独立会议窗", "Meeting panel"),
            desc: t("保留当前字幕栏。请先征得参会者同意。",
              "Keep captions open. Get consent first.") +
              (settings.translationEnabled ? t("字幕将发给翻译模型。", " Translation sends text to your model.") : "") +
              (settings.speakerRecognition && meeting.speakerReady ? t("在本机分析所选音源。", " The selected audio is analyzed locally.") : ""),
            control: button(t("开始会议纪要", "Start meeting notes"), () => meetingAction({ action: "start" }), busy, "primary")
          }) : null);
      }

      function appearancePanel() {
        const ranges = [
          ["meetingWidth", t("会议窗宽度", "Panel width"), 320, 1200, "px"],
          ["meetingHeight", t("会议窗高度", "Panel height"), 220, 960, "px"],
          ["meetingOpacity", t("会议窗背景不透明度", "Panel background opacity"), settings.meetingOutlineWidth === undefined ? 20 : 0, 100, "%"],
          ["meetingFontSize", t("会议正文字号", "Meeting font size"), 12, 32, "px"]
        ];
        const choices = [
          ["meetingFontFamily", t("会议字体", "Meeting font"), [["auto", t("自动", "Auto")], ["yahei", t("微软雅黑", "Microsoft YaHei")],
            ["harmony", "HarmonyOS Sans SC"], ["noto", t("思源黑体", "Noto Sans SC")], ["serif", t("思源宋体", "Noto Serif SC")]]],
          ["meetingTheme", t("会议主题", "Meeting theme"), [["dsh", t("跟随 DSH", "Follow DSH")],
            ["light", t("浅色", "Light")], ["cinema", t("深色", "Dark")]]],
          ["meetingDisplayMode", t("会议排版", "Meeting layout"), [
            ["bilingual-source-first", t("双语 · 原文在上", "Source first")], ["bilingual-trans-first", t("双语 · 译文在上", "Translation first")],
            ["source-only", t("仅原文", "Source only")], ["translation-only", t("仅译文", "Translation only")]]]
        ];
        return h("details", { className: "dcap-card dcap-advanced" },
          h("summary", null, t("会议窗外观", "Meeting panel appearance")),
          h("div", { className: "dcap-row-col" },
          hint(t("拖动标题栏移动，拖动边角缩放。背景设为 0% 时正文区全透明，操作区仍可见。",
            "Drag the title to move and the edges to resize. At 0%, the text area is transparent and the controls stay visible.")),
          ...ranges.map(sliderRow),
          textAppearance(zh, settings, updateSliderSetting, true),
          ...[["meetingFontBold", t("会议正文加粗", "Bold meeting text")],
            ["meetingSpeakerBold", t("说话人加粗", "Bold speaker names")]].map(([key, title]) =>
            h(SettingRow, { key, title, control: h(ToggleSwitch, { checked: !!settings[key], ariaLabel: title,
              onChange: value => updateSetting({ [key]: value }) }) })),
          ...choices.map(([key, title, options]) => h(SettingRow, { key, title,
            control: select(title, settings[key], value => updateSetting({ [key]: value }), options) })),
          actions(button(t("重置到右上角", "Reset to top right"), () => updateSetting({ meetingX: -1, meetingY: -1 })),
            button(t("恢复默认外观", "Restore appearance"), () => updateSliderSetting({
              meetingWidth: 360, meetingHeight: 256, meetingOpacity: 96, meetingFontSize: 14,
              meetingFontColor: "", meetingOutlineColor: "#000000", meetingOutlineWidth: 0,
              meetingFontBold: false, meetingSpeakerBold: true, meetingFontFamily: "auto", meetingTheme: "dsh", meetingDisplayMode: "bilingual-source-first"
            })))));
      }

      function speedPanel() {
        const chosenKeys = selected ?? [routeKey];
        const candidates = models.filter((m) => chosenKeys.includes(m.key));
        const visible = models.filter((m) => (m.label + " " + m.id).toLowerCase().includes(filter.trim().toLowerCase()));
        const running = speed.running;
        const completed = !running && !speed.cancelled && speed.finishedAt;
        const sameLanguage = target === speed.targetLanguage;
        const winner = completed && sameLanguage && speed.results.find((r) =>
          r.passed && models.some((m) => m.provider === r.provider && m.id === r.model));
        const recommended = winner && models.find(m => m.provider === winner.provider && m.id === winner.model);
        const current = winner && speed.results.find(r => modelKey(r.provider, r.model) === routeKey);
        const comparable = current && current !== winner && current.passed > 0 && current.passed === winner.passed &&
          current.attempted === winner.attempted && Number.isFinite(current.firstMs) && Number.isFinite(winner.firstMs);
        const savedMs = comparable ? current.firstMs - winner.firstMs : 0;
        const request = (action) => run(async () => {
          const data = await apiRequest("/speed", "POST", action === "cancel" ? { action } :
            { action, rounds, models: candidates.map((m) => ({ provider: m.provider, model: m.id })) });
          setSpeed((prev) => prev.id === data.speed.id && (prev.done > data.speed.done || prev.finishedAt) ? prev : data.speed);
        });
        const metric = (n) => n == null ? "—" : n + " ms";
        const headings = [t("模型", "Model"), t("通过", "Passed"), t("首字", "First text"), t("完成", "Total"), t("异常", "Failures")];
        return h("div", { className: "dcap-tool" },
          panel(t("选择要对比的模型", "Compare models"),
            hint(t("仅发送固定测试句，关闭上下文和术语，采用模型支持的最低思考档位。测试可能消耗所选服务商的额度。", "Uses fixed sample sentences, lowest supported effort, no history or glossary. Providers may charge for these requests.")),
            actions(h("input", { className: "dcap-input", placeholder: t("按模型或服务商筛选", "Filter by provider or model"),
              value: filter, "aria-label": t("筛选模型", "Filter models"), onChange: (e) => setFilter(e.target.value) }),
              button(visible.length > 100 ? t("选择前 100 个", "Select first 100") : t("全选筛选结果", "Select filtered"),
                () => setSelected(visible.slice(0, 100).map((m) => m.key)), running),
              button(t("清空选择", "Clear selection"), () => setSelected([]), running),
              button(t("刷新模型", "Refresh models"), refreshModels, running)),
            h("div", { className: "dcap-scroller" }, visible.length ? visible.map((m) =>
              h("label", { key: m.key, title: m.id }, h("input", {
                type: "checkbox", "aria-label": m.label, checked: chosenKeys.includes(m.key),
                disabled: running || (candidates.length >= 100 && !chosenKeys.includes(m.key)),
                onChange: (e) => setSelected(e.target.checked ? [...chosenKeys, m.key] : chosenKeys.filter((k) => k !== m.key))
              }), m.label)) : hint(t("没有匹配的模型，请检查 DSH 模型设置。", "No matching models. Check DSH settings."))),
            actions(select(t("测速轮数", "Rounds"), rounds, (v) => setRounds(Number(v)), [1, 2, 3].map((n) => [n, t(n + " 轮", n + " round(s)")]), running),
              running ? button(t("取消测速", "Cancel test"), () => request("cancel"), busy, "danger")
                : button(t("开始测速", "Run test"), () => request("start"), busy || !candidates.length, "primary"),
              hint(running ? `${speed.done} / ${speed.count} · ${speed.current}` :
                t(`${candidates.length} 个模型 · ${rounds * candidates.length} 次请求 · 译为${languageName(target)}`,
                  `${candidates.length} models · ${rounds * candidates.length} calls · ${languageName(target)}`))),
            running ? progress(speed.done, speed.count) : null),
          speed.results?.length ? panel(t("测速结果", "Measured results"),
            hint([languageName(speed.targetLanguage), new Date(speed.startedAt).toLocaleString(), speed.cancelled ? t("已取消", "Cancelled") : null].filter(Boolean).join(" · ")),
            winner ? h("div", { className: "dcap-panel-hint" }, actions(
              h("strong", null, t("推荐 ", "Recommended ") + winner.providerName + " · " + winner.name),
              button(t("采用推荐模型", "Use recommendation"), () => updateSetting({ modelMode: "manual",
                provider: winner.provider, model: winner.model, reasoningEffort: concreteEffort(effortOptions(recommended.reasoning)) || "auto" }), busy, "primary")),
              savedMs > 0 ? hint(t(`这轮测速中，推荐模型比当前模型早 ${savedMs} ms 返回首字。`,
                `In this test the recommended model returned its first text ${savedMs} ms sooner than the current model.`)) : null)
              : completed ? hint(!sameLanguage ? t("目标语言已改变，请重新测速。", "Target changed. Run the test again.") :
                t("没有通过检查且仍可用的模型。", "No available models passed the checks.")) : null,
            hint(t("先比较通过率，再按首字耗时 70% 和完成耗时 30% 排序。耗时取中位数。基础检查核对目标文字和数字，翻译质量需另行判断。", "Ranks pass rate first, then median first text (70%) and total latency (30%). Checks script and numbers, not translation quality.")),
            h("div", { className: "dcap-sheet" }, h("table", null,
              h("thead", null, h("tr", null, ...headings.map((s) => h("th", { key: s, scope: "col" }, s)))),
              h("tbody", null, ...speed.results.map((r) => h("tr", { key: modelKey(r.provider, r.model) },
                h("td", null, r.providerName + " · " + r.name), h("td", { "data-label": headings[1] }, r.passed + "/" + r.attempted),
                h("td", { "data-label": headings[2] }, metric(r.firstMs)), h("td", { "data-label": headings[3] }, metric(r.totalMs)),
                h("td", { "data-label": headings[4], className: !r.errors && !r.failedCheck ? "dcap-passed" : "" },
                  [r.errors ? t(r.errors + " 次请求失败", r.errors + " errors") : "", r.failedCheck ? t(r.failedCheck + " 次校验未过", r.failedCheck + " failed checks") : ""].filter(Boolean).join(" · ") || "—")))))),
            speed.saveFailed ? hint(t("结果暂未保存。", "Could not persist results.")) : null) : null);
      }

      function scenePanel() {
        const scene = scenes.find((s) => s.id === settings.scene) || scenes[0];
        if (!scene) return hint(t("请刷新以加载场景。", "Refresh to load presets."));
        const scope = common ? "*" : scene.id;
        const key = target + "/" + scope;
        const glossary = settings.glossary || [];
        const saved = glossary.filter((g) => g.scope === scope && g.language === target)
          .map((g) => g.source + " = " + g.target).join("\n");
        const value = sheets[key] ?? saved;
        const changed = saved !== value;
        const tuning = scene.tuning;
        const save = () => run(async () => {
          const result = await apiRequest("/terms", "POST", { scope, language: target, text: value });
          applyAuthoritativeSettings(result.settings);
          setSheets((prev) => ({ ...prev, [key]: undefined }));
          flash(t("术语已保存", "Glossary saved"));
        });
        return h("div", { className: "dcap-tool" },
          panel(t("翻译场景", "Translation style"),
            h("div", { className: "dcap-scenes" }, ...scenes.map((s) => h("button", { type: "button", key: s.id,
              className: "dcap-btn" + (scene.id === s.id ? " dcap-btn-primary" : ""), "aria-pressed": String(scene.id === s.id),
              onClick: () => updateSetting({ scene: s.id }) }, zh ? s.label : s.enLabel))),
            hint(t("场景决定翻译风格和适用术语。建议参数可单独套用。", "A scene sets the style and glossary. Timing changes are optional.")),
            actions(button(t("套用建议参数", "Apply tuning"), () => updateSetting(tuning), busy),
              hint(t(`停顿 ${tuning.pauseCommitMs} ms · 预译 ${tuning.draftIntervalMs} ms · 前文 ${tuning.contextLines} 句 · ${tuning.prioritizeLive ? "实时优先" : "逐句翻译"}`,
                `${tuning.pauseCommitMs} ms pause · ${tuning.draftIntervalMs} ms preview · ${tuning.contextLines} context lines · ${tuning.prioritizeLive ? "Live priority" : "In order"}`)))),
          panel(t("术语库", "Glossary") + " · " + languageName(target),
            actions(button(t("当前场景", "This scene") + " · " + (zh ? scene.label : scene.enLabel), () => setCommon(false), false, common ? "" : "primary", !common),
              button(t("全部场景通用", "All scenes"), () => setCommon(true), false, common ? "primary" : "", common)),
            hint(t("每行一组。只发送匹配项，优先使用长词和当前场景的译法。清空后保存可删除本组。", "Enter one source = translation per line. Only matches are sent. Longer terms win, then the current scene. Save an empty list to clear this group.")),
            h("textarea", { className: "dcap-textarea", rows: 4, spellCheck: false, disabled: busy, "aria-label": t("术语列表", "Term list"),
              placeholder: t("原词 = 译词", "Source term = translation"),
              value, onChange: (e) => { const text = e.target.value; setSheets((prev) => ({ ...prev, [key]: text })); } }),
            actions(button(t("保存术语", "Save terms"), save, busy || !changed, "primary"),
              button(t("还原", "Revert"), () => setSheets((prev) => ({ ...prev, [key]: undefined })), busy || !changed),
              hint(t(`共 ${glossary.length} / 500 条`, `${glossary.length} / 500 terms`) + (changed ? t(" · 尚未保存", " · Unsaved") : "")))));
      }

      function meetingPanel() {
        const selectedId = detail?.id === chosen ? chosen : "";
        const model = models.find((m) => m.key === (summaryChoice?.key ?? routeKey));
        const steps = effortOptions(meeting.summaryEffortSupported ? model?.reasoning : null);
        const effort = concreteEffort(steps, summaryChoice?.effort);
        const locked = busy || !!job?.running;
        const placeholder = t("请选择总结模型", "Select a model");
        const file = (format) => run(async () => {
          const data = await apiRequest(`/meetings?id=${encodeURIComponent(selectedId)}&format=${format}`);
          triggerDownload(`meeting-${selectedId.slice(0, 8)}.${format}`, data.content);
        });
        const isActive = active?.id === selectedId;
        const summary = detail?.summary;
        const jobHere = job?.id === selectedId;
        const lookup = (line) => run(async () => {
          const data = await apiRequest(`/meetings?id=${encodeURIComponent(selectedId)}&line=${line}`);
          setReference(data);
        });
        // Render text and a small subset of Markdown without interpreting
        // model-generated HTML or links. Evidence always comes from the log.
        const renderLine = (line, i) => {
          const heading = /^#{1,6}\s/.test(line);
          const text = line.replace(/^#{1,6}\s+/, "").replace(/^[-*]\s+/, "• ");
          if (!text.trim()) return null;
          return h(heading ? "strong" : "div", { key: i },
            ...text.split(/(\[#\d+\]|\*\*[^*]+\*\*)/g).map((part, j) => {
              if (/^\[#\d+\]$/.test(part)) {
                const n = Number(part.slice(2, -1));
                return h("button", { key: j, type: "button", className: "dcap-cite", disabled: busy,
                  title: t("核对原文", "Check transcript"), onClick: () => lookup(n) }, part);
              }
              return /^\*\*[^*]+\*\*$/.test(part) ? h("strong", { key: j }, part.slice(2, -2)) : part;
            }));
        };
        return h("div", { className: "dcap-tool" },
          panel(t("本地会议记录", "Local meeting archive"),
            hint(t("点击会议窗底部输入框可粘贴文字或图片，回车添加，Shift + 回车换行。开始前请征得参会者同意。",
              "Paste text or an image at the bottom of the meeting window. Enter adds a note, Shift + Enter inserts a line break. Get consent before starting.")),
            h(SettingRow, {
              title: t("本机区分说话人", "Identify speakers locally"),
              desc: !meeting.speakerReady ? t("可选组件未安装。运行插件目录中的 bin\\setup-speakers.ps1 后刷新。", "Optional component missing. Run bin\\setup-speakers.ps1 from the plugin folder, then refresh.") :
                meeting.speakerStatus === "unavailable" ? t("系统声音暂不可用，文字照常记录。", "System audio unavailable. Transcription continues.") :
                t("仅分析播放的声音。短句、重叠发言或未回放的麦克风可能漏标或误标，会后可改名。", "Uses playback audio only. Rename speakers afterwards. Short, overlapping or microphone-only speech can be missed or mislabeled."),
              control: h(ToggleSwitch, { checked: !!settings.speakerRecognition && !!meeting.speakerReady, disabled: !!active || !meeting.speakerReady,
                ariaLabel: t("本机区分说话人", "Identify speakers locally"), onChange: v => updateSetting({ speakerRecognition: v }) })
            }),
            settings.translationEnabled ? hint(t("字幕会发给翻译模型。仅需本地原文时，请先关闭翻译。", "Live translation is on. Turn it off first if you only want local transcription.")) : null,
            !active ? actions(h("input", { className: "dcap-input", "aria-label": t("会议名称", "Meeting title"), maxLength: 100,
              value: title, placeholder: t("会议名称（可选）", "Optional meeting title"), onChange: (e) => setTitle(e.target.value) }),
              button(t("开始记录", "Start meeting"),
                () => meetingAction({ action: "start", title }), busy, "primary")) : null),
          oldHost ? null : appearancePanel(),
          panel(t("已保存的会议", "Saved meetings"),
            actions(select(t("选择会议", "Select meeting"), chosen,
              (id) => { setChosen(id); setDetail(null); setConfirmDelete(""); },
              archive.length ? archive.map((m) => [m.id, `${new Date(m.startedAt).toLocaleString()} · ${m.title}${m.interrupted ? t("（意外中断）", " (interrupted)") : ""}`]) :
                [["", t("暂无记录", "No meetings")]]),
              button(t("刷新记录", "Refresh"), () => setRefresh((n) => n + 1))),
            selectedId ? h("div", { className: "dcap-tool" },
              hint(`${detail.title} · ${isActive ? active.count : detail.count} ${t("句", "lines")}`),
              detail.damaged ? hint(t("存在损坏的行，已恢复可读取的字幕。", "Some lines were damaged. Readable lines have been recovered.")) : null,
              !isActive && detail.speakers?.length ? h("details", null,
                h("summary", null, t("为说话人命名", "Name speakers")),
                hint(t("只修改本场的标签。留空恢复编号。已生成的总结需重新生成才会更新。", "Names apply only to this meeting. Clear a name to restore its number. Regenerate existing minutes to update them.")),
                ...detail.speakers.map(({ number, name, example }) => {
                  const key = selectedId + "-" + number;
                  const label = t("说话人 ", "Speaker ") + number;
                  const value = aliases[key] ?? name;
                  return h("div", { key, className: "dcap-tool" },
                    hint(label + " · " + example),
                    actions(h("input", { className: "dcap-input", "aria-label": label, placeholder: label, maxLength: 32, value,
                      onChange: e => setAliases({ ...aliases, [key]: e.target.value }) }),
                    button(t("保存名称", "Save name"), () => meetingAction({ action: "rename-speaker", id: selectedId, number, name: value.trim() }),
                      busy || value.trim() === name || (jobHere && job.running))));
                })) : null,
              actions(...["md", "txt", "srt"].map((ext) => h("button", { key: ext, type: "button", className: "dcap-btn",
                onClick: () => file(ext), disabled: busy || (isActive ? !active.count : !detail.count) }, t("导出 ", "Export ") + ext.toUpperCase())),
                confirmDelete === selectedId
                  ? actions(button(t("确认永久删除", "Delete permanently"), () => meetingAction({ action: "delete", id: selectedId, confirm: true }), busy, "danger"),
                    button(t("取消", "Cancel"), () => setConfirmDelete("")))
                  : button(t("删除记录", "Delete meeting"), () => setConfirmDelete(selectedId), busy || isActive || (jobHere && job.running), "danger")),
              h("details", null, h("summary", null, t("查看字幕（最近 200 句）", "View transcript (latest 200 lines)")),
                h("div", { className: "dcap-transcript" }, ...detail.entries.map((e, i) => h("div", { key: e.id, className: "dcap-item" },
                  h("div", { className: "dcap-subtitle" }, `[#${detail.count - detail.entries.length + i + 1}] ${formatTime(e.createdAt)} `,
                    e.speaker ? h(settings.meetingSpeakerBold ? "strong" : "span", null, e.speaker) : null),
                  h("div", { style: { fontWeight: settings.meetingFontBold ? 700 : 400 } }, e.sourceText,
                    hasTranslation(e) ? h("div", null, e.translatedText) : null,
                    e.hasImage ? h("a", { href: API_BASE + "/meetings?id=" + encodeURIComponent(selectedId) + "&picture=" + encodeURIComponent(e.id),
                      target: "_blank", rel: "noopener noreferrer", title: t("查看原图", "Open image") },
                      h("img", { className: "dcap-attachment", loading: "lazy", alt: t("补记图片", "Attached image"),
                        src: API_BASE + "/meetings?id=" + encodeURIComponent(selectedId) + "&picture=" + encodeURIComponent(e.id) })) : null)))))) : null),
          selectedId && !isActive && detail.count > 0 ? panel(t("AI 会议总结", "AI minutes"),
            hint(t("点击生成后，本场原文、补记文字和说话人标签会发给下方模型，图片仅保存在本机，可能消耗额度。请对照原文核实决定、负责人和待办。", "Generate sends text, typed notes and speaker labels to the model. Images stay local. Usage charges may apply. Verify decisions, owners and tasks against the transcript.")),
            !meeting.summaryEffortSupported && model?.reasoning?.efforts?.length
              ? hint(t("当前后台只支持自动强度。结束记录后重启 DSH 服务即可调整总结强度。",
                "This host uses automatic effort. Restart DSH after recording to enable summary effort controls.")) : null,
            modelEffort({
              zh, groupLabel: t("总结模型与思考强度", "Summary model and reasoning effort"),
              sliderLabel: t("总结思考强度", "Summary reasoning effort"),
              modelName: model?.name || model?.id || placeholder, steps, value: effort, disabled: locked,
              onChange: id => setSummaryChoice({ key: model.key, effort: id }),
              modelSelect: h("select", {
                "aria-label": t("总结模型", "Summary model"),
                value: model?.key || "", disabled: locked,
                onChange: e => setSummaryChoice({ key: e.target.value })
              }, !model ? h("option", { value: "", disabled: true, hidden: true }, placeholder) : null,
              ...models.map(m => h("option", { key: m.key, value: m.key }, m.label)))
            }),
            actions(select(t("总结语言", "Summary language"), outputLanguage || target, setOutputLanguage,
              languages.map((l) => [l.code, languageName(l.code)]), locked),
              button(summary ? t("重新生成总结", "Regenerate") : t("生成会议总结", "Generate minutes"),
                () => meetingAction({ action: "summarize", id: selectedId, provider: model.provider, model: model.id,
                  reasoningEffort: effort, language: outputLanguage || target }),
                locked || !model || detail.damaged, "primary"),
              hint(t(`预计 ${detail.calls} 次模型请求`, `${detail.calls} expected request(s)`))),
            jobHere && job.error ? hint(job.error) : null,
            jobHere && job.cancelled ? hint(t("已取消生成。", "Generation cancelled.")) : null,
            summary ? h("div", { className: "dcap-tool" },
              hint([summary.provider, summary.model, summary.reasoningEffort, new Date(summary.createdAt).toLocaleString()].filter(Boolean).join(" · ")),
              h("div", { className: "dcap-notes dcap-panel-hint" }, ...summary.text.split(/\r?\n/).map(renderLine)),
              reference?.id === selectedId ? h("div", { className: "dcap-reference" },
                hint(`[#${reference.line}] ${formatTime(reference.entry.createdAt)} ${reference.entry.speaker || ""}`),
                reference.entry.sourceText, hasTranslation(reference.entry) ? h("div", null, reference.entry.translatedText) : null,
                button(t("收起原文", "Close excerpt"), () => setReference(null))) : null,
              actions(button(t("复制总结", "Copy minutes"), () => run(async () => {
                await copyTextToClipboard(summary.text);
                flash(t("总结已复制", "Minutes copied"));
              })), button(t("保存总结 MD", "Save minutes MD"), () => triggerDownload("minutes-" + selectedId.slice(0, 8) + ".md", summary.text)))) : null) : null,
          job?.running ? panel(t("正在生成会议总结", "Summarizing"),
            progress(job.done, job.count), actions(hint(`${job.done} / ${job.count}`),
              button(t("取消总结", "Cancel summary"), () => meetingAction({ action: "cancel", id: job.id }), busy))) : null);
      }
      return h("div", { className: "dcap-tool" }, recordState,
        meeting.error ? h("div", { className: "dcap-notice dcap-notice-err" }, meeting.error) : null,
        !oldHost && (tool === "settings" || tool === "meetings") ? standbyPanel() : null,
        tool === "speed" ? speedPanel() : tool === "scenes" ? scenePanel() : tool === "meetings" ? meetingPanel() : null);
    }

    function translationTiming(item, zh) {
      const t = (cn, en) => zh ? cn : en;
      if (item.pending) return h("span", null, t("翻译中…", "Translating…"));
      if (item.error) return h("span", { role: "alert" }, item.error);
      if (item.firstTextMs == null) return null;
      const ms = n => n + " ms";
      const first = item.firstVisibleMs ?? item.firstTextMs;
      const summary = [
        item.direct ? t("本机直显", "Local") : item.cached ? t("缓存", "Cached") : item.reusedChars ? t("增量", "Incremental") : "",
        t("首译 ", "First ") + ms(first),
        item.finishedMs != null ? t("全句 ", "Full ") + ms(item.finishedMs) : ""
      ].filter(Boolean).join(" · ");
      const audio = Number.isFinite(item.recognizedAt);
      const stages = [
        audio ? t("首段识别约 ", "Recognition ≈ ") + ms(Math.max(0, item.recognizedAt - item.startedAt)) : "",
        !item.direct && !item.cached ? t("排队 ", "Queue ") + ms(item.queueWaitMs ?? 0) : "",
        !item.cached && item.prepareMs != null ? t("请求准备 ", "Prepare ") + ms(item.prepareMs) : ""
      ];
      return h("details", { className: "dcap-timing", onToggle: e => {
        if (e.currentTarget.open) e.currentTarget.closest(".dcap-item")?.scrollIntoView({ block: "nearest" });
      } },
        h("summary", null, summary),
        h("div", { className: "dcap-timing-body" },
          h("span", null, item.direct ? t("识别语种与目标一致，定稿在本机直接显示。", "Same language. Final text displayed locally.") : item.modelLabel),
          h("div", null, audio ? t("从本段音频起点估算", "Estimated from audio onset") : t("从收到原文开始计时", "Timed from source text")),
          h("div", null, stages.filter(Boolean).join(" · ")),
          !item.direct && !item.cached ? h("div", null,
            t("模型首字 ", "Model first ") + ms(item.firstTextMs) + t(" · 模型完成 ", " · Model total ") + ms(item.latencyMs)) : null));
    }

    const TranscriptRow = React.memo(function TranscriptRow({ item, zh, handleCopyItem }) {
      return h(
        "div",
        { key: item.id, className: "dcap-item" },
        h(
          "div",
          { className: "dcap-item-meta" },
          h("span", null, `#${item.seq} · ${formatTime(item.createdAt)}`),
          h(
            "div",
            { className: "dcap-item-meta-right" },
            translationTiming(item, zh),
            h(
              "button",
              {
                type: "button",
                className: "dcap-item-copy",
                "aria-label": zh ? `复制第 ${item.seq} 条字幕` : `Copy subtitle #${item.seq}`,
                onClick: () => handleCopyItem(item)
              },
              zh ? "复制" : "Copy"
            )
          )
        ),
        hasTranslation(item)
          ? h("div", { className: "dcap-item-trans" }, item.translatedText)
          : null,
        h("div", { className: "dcap-item-src" }, item.sourceText)
      );
    });

    function DshCaptionsSettingsSection() {
      const [, setLocaleTick] = useState(0);
      const zh = isZhLocale();
      const [loading, setLoading] = useState(true);
      const [loadError, setLoadError] = useState(null);
      const [sseState, setSseState] = useState("connecting");
      const [autoFollow, setAutoFollow] = useState(true);
      const [busy, setBusy] = useState(false);
      const [settings, setSettings] = useState(null);
      const [languages, setLanguages] = useState([]);
      const [catalog, setCatalog] = useState({ providers: [], flatModels: [], defaultSelection: null });
      const [status, setStatus] = useState(null);
      const [runtime, setRuntime] = useState(null);
      const [history, setHistory] = useState([]);
      const [live, setLive] = useState(null);
      const [tool, setTool] = useState("settings");
      const [scenes, setScenes] = useState([]);
      const [speed, setSpeed] = useState({ results: [] });
      const [meeting, setMeeting] = useState({});
      const [promptDraft, setPromptDraft] = useState("");
      const [testInput, setTestInput] = useState("");
      const [feedback, setFeedback] = useState(null);

      const flashTimerRef = useRef(null);
      const streamBoxRef = useRef(null);
      const autoFollowRef = useRef(true);
      const sliderDebounceRef = useRef(null);
      const pendingSliderPatchRef = useRef(null);
      const pendingSliderPrevRef = useRef(null);
      const promptRef = useRef(null);
      const promptDebounceRef = useRef(null);
      const promptDraftRef = useRef(promptDraft);
      promptDraftRef.current = promptDraft;
      const committedSettingsRef = useRef(null);
      const settingsRef = useRef(settings);
      settingsRef.current = settings;
      const settingSeqRef = useRef({});
      const sseDroppedRef = useRef(false);
      const stateRequestRef = useRef(0);
      const streamVersionRef = useRef(0);

      useEffect(() => {
        const onLocaleChange = () => setLocaleTick((t) => t + 1);
        localeListeners.add(onLocaleChange);
        return () => {
          localeListeners.delete(onLocaleChange);
        };
      }, []);

      const flash = useCallback((text, isError = false) => {
        setFeedback({ text, isError });
        if (flashTimerRef.current) {
          clearTimeout(flashTimerRef.current);
          flashTimerRef.current = null;
        }
        if (!isError) {
          flashTimerRef.current = setTimeout(() => {
            setFeedback(null);
            flashTimerRef.current = null;
          }, 3200);
        }
      }, []);

      const dismissFeedback = useCallback(() => {
        if (flashTimerRef.current) {
          clearTimeout(flashTimerRef.current);
          flashTimerRef.current = null;
        }
        setFeedback(null);
      }, []);

      const applyAuthoritativeSettings = useCallback((nextSettings) => {
        if (!nextSettings) return;
        committedSettingsRef.current = nextSettings;
        const pending = pendingSliderPatchRef.current;
        setSettings(pending ? { ...nextSettings, ...pending } : nextSettings);
        const isPromptFocused =
          typeof document !== "undefined" && promptRef.current && document.activeElement === promptRef.current;
        if (!isPromptFocused) {
          setPromptDraft(nextSettings.customPrompt || "");
        }
      }, []);

      const loadInitialState = useCallback(
        async (silent = false) => {
          const request = ++stateRequestRef.current;
          const streamVersion = streamVersionRef.current;
          if (!silent) {
            setLoading(true);
            setLoadError(null);
          }
          try {
            const data = await apiRequest("/state", "GET");
            if (request !== stateRequestRef.current) return;
            setLanguages(data.languages || []);
            setRuntime(data.runtime || null);
            if (data.scenes) setScenes(data.scenes);
            if (streamVersion === streamVersionRef.current || !committedSettingsRef.current) {
              if (data.speed) setSpeed(data.speed);
              if (data.meeting) setMeeting(data.meeting);
              applyAuthoritativeSettings(data.settings);
              setCatalog(data.catalog || { providers: [], flatModels: [] });
              setStatus(data.status || null);
              setHistory(data.history || []);
              setLive(data.live || null);
            }
            setLoadError(null);
            if (!silent) dismissFeedback();
          } catch (err) {
            if (request !== stateRequestRef.current) return;
            if (!silent || !committedSettingsRef.current) {
              setLoadError(err.message || (zh ? "无法加载听译助手设置" : "Failed to load state"));
            }
            flash(err.message, true);
          } finally {
            if (request === stateRequestRef.current) {
              setLoading(false);
            }
          }
        },
        [applyAuthoritativeSettings, dismissFeedback, flash, zh]
      );

      useEffect(() => {
        ensureStyles();
        loadInitialState(false);
        return () => { stateRequestRef.current++; };
      }, [loadInitialState]);

      // Connect SSE stream for live captions & status updates
      useEffect(() => {
        if (typeof EventSource === "undefined") return undefined;
        setSseState("connecting");
        const es = new EventSource(API_BASE + "/events");

        es.onopen = () => {
          setSseState("connected");
          if (sseDroppedRef.current) {
            sseDroppedRef.current = false;
            loadInitialState(true);
          }
        };

        es.onerror = () => {
          sseDroppedRef.current = true;
          setSseState("reconnecting");
        };

        const listen = (name, applyEvent) => es.addEventListener(name, (ev) => {
          try {
            applyEvent(JSON.parse(ev.data));
            streamVersionRef.current++;
          } catch { /* ignore malformed frames */ }
        });
        listen("init", (d) => {
          if (d.scenes) setScenes(d.scenes);
          if (d.speed) setSpeed(d.speed);
          if (d.meeting) setMeeting(d.meeting);
          if (d.settings) applyAuthoritativeSettings(d.settings);
          if (d.catalog) setCatalog(d.catalog);
          if (d.status) setStatus(d.status);
          if (Array.isArray(d.history)) setHistory(d.history);
          setLive(d.live || null);
        });
        listen("transcript", (d) => {
          if (Array.isArray(d.history)) setHistory(d.history);
          setLive(d.live || null);
          if (d.status) setStatus(d.status);
        });
        listen("live", (d) => setLive(d.live || null));
        listen("entry", (d) => {
          if (d.entry?.id) {
            setHistory((prev) => {
              const idx = prev.findIndex((it) => it.id === d.entry.id);
              if (idx < 0) return [...prev, d.entry].slice(-Math.min(120, d.limit || 120));
              const next = prev.slice();
              next[idx] = d.entry;
              return next;
            });
          }
          if ("live" in d) setLive(d.live || null);
          if (d.status) setStatus(d.status);
        });
        listen("status", setStatus);
        listen("speed", setSpeed);
        listen("meeting", setMeeting);
        listen("settings", (d) => {
          if (d.settings) applyAuthoritativeSettings(d.settings);
        });
        listen("catalog", (d) => {
          if (d.catalog) setCatalog(d.catalog);
          if (d.activeRoute !== undefined) {
            setStatus((prev) => (prev ? { ...prev, activeRoute: d.activeRoute } : prev));
          }
        });

        return () => {
          es.close();
        };
      }, [applyAuthoritativeSettings, loadInitialState]);

      // Auto-scroll live transcript box when autoFollow is enabled
      useEffect(() => {
        const el = streamBoxRef.current;
        if (!el || !autoFollowRef.current) return;
        el.scrollTop = el.scrollHeight;
      }, [history, live]);

      useEffect(
        () => () => {
          if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
          if (sliderDebounceRef.current) {
            clearTimeout(sliderDebounceRef.current);
            sliderDebounceRef.current = null;
          }
          if (pendingSliderPatchRef.current) {
            const merged = pendingSliderPatchRef.current;
            pendingSliderPatchRef.current = null;
            pendingSliderPrevRef.current = null;
            if (Object.keys(merged).length) void apiRequest("/settings", "POST", merged).catch(() => {});
          }
          if (promptDebounceRef.current) {
            clearTimeout(promptDebounceRef.current);
            promptDebounceRef.current = null;
          }
          const draftTrimmed = String(promptDraftRef.current ?? "").trim();
          const committedPrompt = String(committedSettingsRef.current?.customPrompt || "").trim();
          if (committedSettingsRef.current && draftTrimmed !== committedPrompt) {
            void apiRequest("/settings", "POST", { customPrompt: draftTrimmed }).catch(() => {});
          }
        },
        []
      );

      const updateSetting = useCallback(
        async (patch, silent = false, prevOverrides = null) => {
          const curSettings = settingsRef.current;
          if (!curSettings) return false;
          // Send a pending slider change with a model switch, never afterwards on a different model.
          if (("modelMode" in patch || "model" in patch) && pendingSliderPatchRef.current?.reasoningEffort) {
            patch = { reasoningEffort: pendingSliderPatchRef.current.reasoningEffort, ...patch };
            prevOverrides = { reasoningEffort: pendingSliderPrevRef.current.reasoningEffort, ...prevOverrides };
            delete pendingSliderPatchRef.current.reasoningEffort;
            delete pendingSliderPrevRef.current.reasoningEffort;
          }
          const keys = Object.keys(patch);
          if (keys.length === 0) return true;
          const mySeq = {};
          const prevValues = {};
          for (const k of keys) {
            const nextSeq = (settingSeqRef.current[k] || 0) + 1;
            settingSeqRef.current[k] = nextSeq;
            mySeq[k] = nextSeq;
            prevValues[k] = prevOverrides && k in prevOverrides ? prevOverrides[k] : curSettings[k];
          }
          const seqSnapshot = { ...settingSeqRef.current };
          setSettings((cur) => (cur ? { ...cur, ...patch } : cur));
          try {
            const data = await apiRequest("/settings", "POST", patch);
            if (data.settings) {
              committedSettingsRef.current = data.settings;
              setSettings((cur) => {
                const base = cur ? { ...cur } : { ...data.settings };
                for (const [k, v] of Object.entries(data.settings)) {
                  const unchanged =
                    k in mySeq
                      ? settingSeqRef.current[k] === mySeq[k]
                      : (settingSeqRef.current[k] || 0) === (seqSnapshot[k] || 0);
                  if (unchanged) {
                    base[k] = v;
                  }
                }
                return base;
              });
              const isPromptFocused =
                typeof document !== "undefined" && promptRef.current && document.activeElement === promptRef.current;
              if (!isPromptFocused && !("customPrompt" in patch && settingSeqRef.current.customPrompt !== mySeq.customPrompt)) {
                setPromptDraft(data.settings.customPrompt || "");
              }
            }
            if (data.status) setStatus(data.status);
            if (!silent) {
              flash(zh ? "设置已实时生效" : "Settings applied");
            }
            return true;
          } catch (err) {
            setSettings((cur) => {
              if (!cur) return cur;
              const reverted = { ...cur };
              for (const k of keys) {
                if (settingSeqRef.current[k] === mySeq[k]) {
                  reverted[k] = prevValues[k];
                }
              }
              return reverted;
            });
            if ("customPrompt" in patch && settingSeqRef.current.customPrompt === mySeq.customPrompt) {
              setPromptDraft(committedSettingsRef.current?.customPrompt || "");
            }
            flash(err.message, true);
            return false;
          }
        },
        [flash, zh]
      );

      const updateSliderSetting = useCallback(
        (patch) => {
          const cur = settingsRef.current;
          if (cur) {
            if (!pendingSliderPrevRef.current) pendingSliderPrevRef.current = {};
            for (const k of Object.keys(patch)) {
              if (!(k in pendingSliderPrevRef.current)) {
                pendingSliderPrevRef.current[k] = cur[k];
              }
            }
          }
          pendingSliderPatchRef.current = { ...(pendingSliderPatchRef.current || {}), ...patch };
          setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
          if (sliderDebounceRef.current) clearTimeout(sliderDebounceRef.current);
          sliderDebounceRef.current = setTimeout(() => {
            sliderDebounceRef.current = null;
            const merged = pendingSliderPatchRef.current;
            const prevOverrides = pendingSliderPrevRef.current;
            pendingSliderPatchRef.current = null;
            pendingSliderPrevRef.current = null;
            if (merged) void updateSetting(merged, true, prevOverrides);
          }, 90);
        },
        [updateSetting]
      );

      const flushPromptDraft = useCallback(
        async (draftValue, silent = true) => {
          if (promptDebounceRef.current) {
            clearTimeout(promptDebounceRef.current);
            promptDebounceRef.current = null;
          }
          const trimmed = String(draftValue ?? "").trim();
          const committed = String(committedSettingsRef.current?.customPrompt || "").trim();
          if (trimmed !== committed) {
            return updateSetting({ customPrompt: trimmed }, silent);
          }
          return true;
        },
        [updateSetting]
      );

      const refreshModels = useCallback(async () => {
        setBusy(true);
        try {
          const data = await apiRequest("/models", "GET");
          setCatalog(data.catalog || { providers: [], flatModels: [] });
          if (data.activeRoute !== undefined) {
            setStatus((prev) => (prev ? { ...prev, activeRoute: data.activeRoute } : prev));
          }
          const count = (data.catalog?.flatModels || []).length;
          flash(zh ? `已同步 DSH 内 ${count} 个可用模型` : `Synced ${count} available DSH models`);
        } catch (err) {
          flash(err.message, true);
        } finally {
          setBusy(false);
        }
      }, [flash, zh]);

      const runAction = useCallback(
        async (action, okMessage) => {
          setBusy(true);
          try {
            const data = await apiRequest("/action", "POST", { action });
            if (data.settings) applyAuthoritativeSettings(data.settings);
            if (data.status) setStatus(data.status);
            if (action === "clear-history") {
              setHistory([]);
              setLive(null);
            }
            if (action === "rebuild-overlay" && !data.built?.pendingRestart && !data.pendingRestart) {
              setRuntime((r) => (r ? { ...r, needsRebuild: false, exeReady: true } : r));
            }
            if (data.built?.pendingRestart || data.pendingRestart) {
              flash(
                zh
                  ? "旧版悬浮窗仍在运行。请先结束记录，再重启加载听译助手的 DSH 服务。"
                  : "Finish any recording and restart the DSH service running Scribe.",
                true
              );
            } else if (okMessage) {
              flash(okMessage);
            }
          } catch (err) {
            flash(err.message, true);
          } finally {
            setBusy(false);
          }
        },
        [applyAuthoritativeSettings, flash, zh]
      );

      const triggerTestTranslate = useCallback(
        async (customText) => {
          setBusy(true);
          try {
            if (!await flushPromptDraft(promptDraft, true)) return;
            const textToSend = typeof customText === "string" && customText.trim() ? customText.trim() : undefined;
            const data = await apiRequest("/test-translate", "POST", textToSend ? { text: textToSend } : {});
            if (data.status) setStatus(data.status);
            if (textToSend) setTestInput("");
            flash(
              data.entry?.error
                ? `${zh ? "翻译失败: " : "Translation error: "}${data.entry.error}`
                : zh
                ? `翻译成功 (${data.entry?.latencyMs || 0}ms)`
                : `Translated (${data.entry?.latencyMs || 0}ms)`,
              Boolean(data.entry?.error)
            );
          } catch (err) {
            flash(err.message, true);
          } finally {
            setBusy(false);
          }
        },
        [flushPromptDraft, promptDraft, flash, zh]
      );

      const handleExport = useCallback(
        async (format) => {
          try {
            const data = await apiRequest(`/export?format=${encodeURIComponent(format)}`, "GET");
            if (!data.content) {
              flash(zh ? "暂无可导出的字幕记录" : "No subtitles to export yet", true);
              return;
            }
            const ext = format === "md" ? "md" : format === "txt" ? "txt" : "srt";
            const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
            triggerDownload(`dsh-scribe-${stamp}.${ext}`, data.content);
            flash(zh ? `已导出 .${ext} 文件` : `Exported .${ext}`);
          } catch (err) {
            flash(err.message, true);
          }
        },
        [flash, zh]
      );

      const handleCopyAll = useCallback(async () => {
        try {
          const data = await apiRequest("/export?format=txt", "GET");
          if (!data.content) {
            flash(zh ? "暂无可复制的字幕记录" : "No subtitles to copy yet", true);
            return;
          }
          await copyTextToClipboard(data.content);
          flash(zh ? "已复制全部双语字幕到剪贴板" : "Copied all subtitles to clipboard");
        } catch (err) {
          flash(err.message, true);
        }
      }, [flash, zh]);

      const handleCopyItem = useCallback(
        async (item) => {
          if (!item) return;
          const parts = [];
          if (hasTranslation(item)) parts.push(item.translatedText.trim());
          if (item.sourceText && item.sourceText.trim()) parts.push(item.sourceText.trim());
          const text = parts.join("\n");
          if (!text) return;
          try {
            await copyTextToClipboard(text);
            flash(zh ? "已复制该条字幕" : "Copied subtitle item");
          } catch (err) {
            flash(err.message, true);
          }
        },
        [flash, zh]
      );

      const modelGroups = useMemo(() => (catalog.providers || []).filter(prov => prov.models?.length).map((prov) =>
        h(
          "optgroup",
          { key: prov.id, label: `${prov.name} (${prov.models.length})` },
          prov.models.map((m) =>
            h(
              "option",
              { key: `${prov.id}:::${m.id}`, value: `${prov.id}:::${m.id}` },
              m.name === m.id ? m.id : `${m.name} (${m.id})`
            )
          )
        )
      ), [catalog.providers, zh]);

      if (loading) {
        return h(
          "div",
          { className: "dcap-wrap" },
          h("p", { className: "dcap-subtitle" }, zh ? "加载中..." : "Loading...")
        );
      }

      if (loadError || !settings || !status) {
        return h(
          "div",
          { className: "dcap-wrap" },
          h(
            "div",
            { className: "dcap-banner", role: "alert" },
            h(
              "div",
              { className: "dcap-status-left" },
              h("span", { className: "dcap-dot dcap-dot-err" }),
              h(
                "div",
                null,
                h("div", { className: "dcap-status-title" }, zh ? "听译助手加载失败" : "Failed to load DSH Scribe"),
                h(
                  "div",
                  { className: "dcap-status-sub" },
                  loadError || (zh ? "请检查 DSH 插件服务是否就绪后重试。" : "Please check DSH plugin service and retry.")
                )
              )
            ),
            h(
              "div",
              { className: "dcap-actions" },
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-btn dcap-btn-primary",
                  onClick: () => loadInitialState(false)
                },
                zh ? "重试" : "Retry"
              )
            )
          )
        );
      }

      const oldHost = needsHostRestart(settings, status);
      const isRunning = Boolean(status.captionsVisible ?? status.running);
      const idleText = oldHost ? (zh ? "字幕栏已关闭" : "Caption bar off") :
        !settings.backgroundEnabled ? (zh ? "桌面功能已关闭" : "Desktop controls off") :
        !settings.orbEnabled && !settings.meetingPrompts ? (zh ? "悬浮球和入会提醒已关闭" : "Floating button and prompts off") :
        meeting.watchStatus === "unavailable" ? (zh ? "后台启动失败 · 正在重试" : "Standby unavailable · Retrying") :
        meeting.watchStatus === "starting" ? (zh ? "正在准备后台服务…" : "Starting standby…") :
        status.monitoring && !settings.orbEnabled ? (zh ? "正在检测腾讯会议" : "Checking for Tencent Meeting") :
        status.monitoring ? (zh ? "悬浮球待命 · 正在检测腾讯会议" : "Standby · Checking for Tencent Meeting") :
        status.backgroundRunning ? (zh ? "悬浮球待命 · 入会提醒已关" : "Standby · Prompts off") :
        (zh ? "后台未运行" : "Standby unavailable");
      const activeRoute = status.activeRoute;
      const dotClass = meeting.active ? "dcap-dot-err" : isRunning
        ? ["setup_required", "waiting_for_text", "starting", "error"].includes(status.bridgeState)
          ? "dcap-dot-warn"
          : "dcap-dot-on"
        : status.backgroundRunning ? "dcap-dot-on" : "dcap-dot-off";

      const selectedManualModel =
        settings.modelMode === "manual" && settings.provider && settings.model
          ? (catalog.flatModels || []).find(
              (m) => m.provider === settings.provider && m.id === settings.model
            ) || null
          : null;
      const activeReasoning =
        settings.modelMode === "manual"
          ? selectedManualModel?.reasoning ??
            (activeRoute?.provider === settings.provider && activeRoute?.model === settings.model
              ? activeRoute?.reasoning
              : null)
          : activeRoute?.reasoning ?? null;
      const routeMatchesSelection =
        settings.modelMode === "auto" ||
        (activeRoute?.provider === settings.provider && activeRoute?.model === settings.model);
      const selectedModel = settings.modelMode === "manual" ? selectedManualModel :
        (catalog.flatModels || []).find(m => m.provider === activeRoute?.provider && m.id === activeRoute?.model);
      const modelSelectValue = selectedModel ? selectedModel.provider + ":::" + selectedModel.id : "";
      const steps = effortOptions(activeReasoning);
      const effort = concreteEffort(steps, settings.reasoningEffort, routeMatchesSelection ? activeRoute?.effectiveReasoningEffort : "");
      const modelName = selectedModel?.name || selectedModel?.id || (zh ? "请选择可用模型" : "Select a model");

      const routeDesc = settings.translationEnabled
        ? activeRoute
          ? `${activeRoute.providerName} · ${activeRoute.modelName}${
              activeRoute.effectiveReasoningEffort ? ` · ${activeRoute.effectiveReasoningEffort}` : ""
            }${status.lastFirstTextMs != null
              ? (zh ? ` · 首字 ${status.lastFirstTextMs} ms · 完成 ${status.lastLatencyMs} ms`
                    : ` · First text ${status.lastFirstTextMs} ms · Complete ${status.lastLatencyMs} ms`)
              : ""}${status.queuedTranslations > 0
              ? (zh ? ` · 待译 ${status.queuedTranslations} 句` : ` · Queued ${status.queuedTranslations}`) : ""}`
          : settings.modelMode === "manual" && settings.provider
          ? (zh ? `所选服务商 ${settings.provider} 不可用，请刷新或重新选择` : `Provider ${settings.provider} is unavailable. Refresh or choose another.`)
          : zh
          ? "未检测到可用模型，请先在「模型」设置中配置"
          : "No DSH model available yet"
        : zh
        ? "仅显示原文字幕（已关闭 AI 翻译）"
        : "Source captions only (AI translation off)";

      return h(
        "div",
        { className: "dcap-wrap" },
        feedback
          ? h(
              "div",
              {
                role: feedback.isError ? "alert" : "status",
                "aria-live": "polite",
                className: `dcap-notice ${feedback.isError ? "dcap-notice-err" : ""}`
              },
              h("span", null, feedback.text),
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-notice-close",
                  "aria-label": zh ? "关闭提示" : "Dismiss notification",
                  onClick: dismissFeedback
                },
                "×"
              )
            )
          : null,

        sseState === "reconnecting"
          ? h(
              "div",
              { className: "dcap-notice dcap-notice-warn", role: "status" },
              zh
                ? "听译助手连接已断开，正在自动重连并同步最新状态..."
                : "Live event stream disconnected. Reconnecting and resyncing..."
            )
          : null,

        status.lastError
          ? h(
              "div",
              { className: "dcap-notice dcap-notice-err" },
              `${zh ? "最近一次模型调用提示：" : "Last model error: "}${status.lastError}`
            )
          : null,

        runtime && !runtime.liveCaptionsInstalled
          ? h(
              "div",
              { className: "dcap-notice dcap-notice-err" },
              zh
                ? "当前系统未检测到 Windows 11 LiveCaptions.exe（需 Windows 11 22H2 及以上版本）。你仍可在下方测试 DSH 模型字幕翻译。"
                : "Windows 11 LiveCaptions.exe was not found on this machine (requires Windows 11 22H2+)."
            )
          : null,

        oldHost || settings.directSameLanguage === undefined ? h("div", { className: "dcap-notice dcap-notice-err" }, zh
          ? "插件文件已更新，后台仍在使用旧版。请先结束正在进行的记录，再重启服务（dsh web），启用新版功能。"
          : "The host still runs an older plugin. Finish any recording, then restart dsh web to enable the new features.") : null,

        // Status & Primary Controls Banner
        h(
          "div",
          { className: "dcap-banner" },
          h(
            "div",
            { className: "dcap-status-left" },
            h("span", { className: "dcap-mark" }, h(CaptionsNavIcon, { size: 32 })),
            h(
              "div",
              null,
              h(
                "div",
                { className: "dcap-status-title" },
                meeting.active ? (meeting.paused
                  ? (isRunning && !status.captionPaused ? (zh ? "字幕监听中 · 会议已暂停" : "Captions on · Meeting paused") : (zh ? "会议监听已暂停" : "Meeting paused"))
                  : (isRunning && !status.captionPaused ? (zh ? "字幕与会议记录中" : "Captions and meeting active") : (zh ? "会议记录中" : "Recording meeting")))
                  : isRunning ? (status.captionPaused ? (zh ? "字幕监听已暂停" : "Captions paused") :
                    status.bridgeDetail || (zh ? "实时字幕运行中" : "Live Captions Active"))
                  : idleText,
                h("span", { className: `dcap-dot ${dotClass}`, "aria-hidden": true })
              ),
              h("div", { className: "dcap-status-sub" }, routeDesc)
            )
          ),
          h(
            "div",
            { className: "dcap-actions" },
            h(
              "button",
              {
                type: "button",
                className: "dcap-btn",
                disabled: busy || !settings.translationEnabled,
                onClick: () => triggerTestTranslate()
              },
              zh ? "测试翻译" : "Test Translate"
            )
          )
        ),

        h("nav", { className: "dcap-nav", "aria-label": zh ? "听译助手功能" : "Scribe tools" },
          ...[
            ["settings", zh ? "实时字幕" : "Captions"],
            ["speed", zh ? "模型测速" : "Model test"],
            ["scenes", zh ? "场景与术语" : "Glossary"],
            ["meetings", zh ? "会议记录" : "Meetings"]
          ].map(([id, name]) => h("button", { key: id, type: "button", className: "dcap-btn",
            "aria-pressed": String(tool === id), onClick: () => setTool(id) }, h(ToolIcon, { id }), name))),
        h(CaptionTools, { tool, zh, settings, catalog, status, languages, scenes, speed, setSpeed,
          meeting, setMeeting, setStatus, updateSetting, updateSliderSetting, refreshModels, flash, applyAuthoritativeSettings, sseState }),

        // Group 1: DSH Models & Translation Engine
        tool === "settings" &&
        h(
          "div",
          { className: "dcap-group" },
          h(
            "div",
            { className: "dcap-group-head" },
            h("div", { className: "dcap-group-label" }, zh ? "模型与翻译" : "DSH Models & Translation"),
            h("div", { className: "dcap-actions" },
              h("button", {
                type: "button", className: "dcap-btn",
                disabled: busy || !settings.translationEnabled || (settings.modelMode === "auto" && !selectedModel),
                onClick: () => updateSetting(settings.modelMode === "manual"
                  ? { modelMode: "auto", provider: "", model: "" }
                  : { modelMode: "manual", provider: selectedModel.provider, model: selectedModel.id })
              }, settings.modelMode === "manual"
                ? (zh ? "恢复智能选模" : "Use smart selection") : (zh ? "固定当前模型" : "Pin model")),
              h("button", { type: "button", className: "dcap-btn", disabled: busy, onClick: refreshModels },
                zh ? "刷新可用模型" : "Refresh Models"))
          ),
          h(
            "div",
            { className: "dcap-card" },
            h(SettingRow, {
              title: zh ? "启用 AI 实时翻译" : "Enable Real-time AI Translation",
              desc: zh
                ? "语音在本机识别。翻译时会把原文、所选前文和匹配术语交给所选模型。"
                : "Transcription runs locally. Your model receives the text, selected context and matching terms.",
              control: h(ToggleSwitch, {
                checked: settings.translationEnabled,
                ariaLabel: zh ? "启用 AI 实时翻译" : "Enable Real-time AI Translation",
                onChange: (v) => updateSetting({ translationEnabled: v })
              })
            }),
            modelEffort({
              zh, groupLabel: zh ? "翻译模型与思考强度" : "Translation model and reasoning effort",
              modelName, steps, value: effort, disabled: !settings.translationEnabled,
              onChange: reasoningEffort => updateSliderSetting({ reasoningEffort }),
              modelSelect: h("select", {
                "aria-label": zh ? "翻译模型" : "Translation Model",
                disabled: !settings.translationEnabled || !modelGroups.length,
                value: modelSelectValue,
                onChange: e => {
                  const m = (catalog.flatModels || []).find(m => m.provider + ":::" + m.id === e.target.value);
                  if (m) updateSetting({ modelMode: "manual", provider: m.provider, model: m.id });
                }
              }, !modelSelectValue ? h("option", { value: "", disabled: true, hidden: true }, modelName) : null,
                ...modelGroups)
            }),
            h(SettingRow, {
              title: zh ? "目标语言" : "Target Language",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "目标语言" : "Target Language",
                  disabled: !settings.translationEnabled,
                  value: settings.targetLanguage,
                  onChange: (e) => updateSetting({ targetLanguage: e.target.value })
                },
                languages.map((l) =>
                  h("option", { key: l.code, value: l.code }, zh ? `${l.label} (${l.code})` : `${l.enLabel} (${l.label})`)
                )
              )
            }),
            h(SettingRow, {
              title: zh ? "源语言提示" : "Source Language Hint",
              desc: zh
                ? "仅影响翻译。系统混音使用 Windows 实时字幕，应用音频在本机自动识别语言。"
                : "For translation only. Application audio uses local language detection.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "源语言提示" : "Source Language Hint",
                  disabled: !settings.translationEnabled,
                  value: settings.sourceLanguage,
                  onChange: (e) => updateSetting({ sourceLanguage: e.target.value })
                },
                h("option", { value: "auto" }, zh ? "自动检测" : "Auto-detect"),
                ...languages.map((l) =>
                  h("option", { key: l.code, value: l.code }, zh ? l.label : l.enLabel)
                )
              )
            }),
            h(SettingRow, {
              title: zh ? "边说边译" : "Live previews",
              desc: zh
                ? "系统和应用音源均可在说话时预译。识别修订可能增加模型请求，关闭后只翻译定稿。"
                : "Preview system and app audio as you speak. Revisions may use extra calls. Turn off to translate final phrases only.",
              control: h(ToggleSwitch, {
                checked: settings.translateLiveDraft,
                ariaLabel: zh ? "说话过程中实时草稿预译" : "Live Draft Pre-translation",
                disabled: !settings.translationEnabled,
                onChange: (v) => updateSetting({ translateLiveDraft: v })
              })
            }),
            h("details", { className: "dcap-advanced" },
              h("summary", null, zh ? "翻译节奏、前文与自定义提示" : "Translation timing, context and prompt"),
              h(SettingRow, {
                title: zh ? "同语种直显" : "Same-language display",
                desc: zh ? "通用场景下，应用音源识别为目标语言时直接显示原文。混合语言、匹配术语或有自定义提示时仍调用模型。" :
                  "In General, show matching app speech directly. Mixed languages, glossary matches and custom prompts still use the model.",
                control: h(ToggleSwitch, {
                  checked: settings.directSameLanguage === true,
                  ariaLabel: zh ? "同语种直显" : "Same-language display",
                  disabled: !settings.translationEnabled || settings.directSameLanguage === undefined,
                  onChange: v => updateSetting({ directSameLanguage: v })
                })
              }),
              h(SettingRow, {
                title: zh ? "增量翻译与智能修订" : "Incremental translation",
                desc: zh ? "保留已译完的分句，只翻译新增部分。前文被改写时重新翻译，减少字幕跳动。" :
                  "Keep a completed clause and translate new text. Revise the sentence if earlier words change.",
                control: h(ToggleSwitch, {
                  checked: settings.incrementalTranslation !== false,
                  ariaLabel: zh ? "增量翻译与智能修订" : "Incremental translation",
                  disabled: !settings.translationEnabled || !settings.translateLiveDraft,
                  onChange: (v) => updateSetting({ incrementalTranslation: v })
                })
              }),
              h(SettingRow, {
                title: zh ? "实时优先" : "Prioritize Live Captions",
                desc: zh
                  ? "积压时并行翻译最新一句，旧句继续按顺序补译。最多同时翻译两句，最新一句可能只有前文原文可参考。"
                  : "Translate the newest waiting sentence while earlier ones catch up. Up to two calls run at once. Recent context may contain only source text.",
                control: h(ToggleSwitch, {
                  checked: settings.prioritizeLive,
                  ariaLabel: zh ? "实时优先" : "Prioritize Live Captions",
                  disabled: !settings.translationEnabled,
                  onChange: (v) => updateSetting({ prioritizeLive: v })
                })
              }),
              ...[
                {
                  key: "pauseCommitMs", min: 500, max: 5000, step: 100,
                  title: zh ? "停顿定稿时间" : "Pause Before Finalizing",
                  desc: zh ? "仅用于系统混音。调短后更快定稿，也更容易在句中断开。指定应用时由本机识别器判断停顿。" :
                    "For system audio only. Shorter delays may split a sentence. App audio uses the local recognizer to detect pauses."
                },
                {
                  key: "draftIntervalMs", min: 300, max: 3000, step: 50,
                  title: zh ? "预译最小间隔" : "Minimum Preview Interval",
                  desc: zh ? "两次草稿请求之间的最短时间。调大可减少用量。" :
                    "Minimum time between draft requests. Longer intervals reduce usage."
                }
              ].map(({ key, min, max, step, title, desc }) => h(SettingRow, {
                key, title, desc,
                control: h(
                  "div",
                  { className: "dcap-slider-wrap" },
                  h("input", {
                    type: "range", className: "dcap-slider", "aria-label": title,
                    min, max, step, value: settings[key],
                    disabled: key === "draftIntervalMs" && (!settings.translationEnabled || !settings.translateLiveDraft),
                    onChange: (e) => updateSliderSetting({ [key]: Number(e.target.value) })
                  }),
                  h("span", { className: "dcap-slider-val" }, `${settings[key]} ms`)
                )
              })),
              h(SettingRow, {
                title: zh ? "参考前文句数" : "Context Window Lines",
                desc: zh
                  ? "附带前几句原文和已完成的译文，帮助模型判断代词和专业术语。设为 0 可关闭。"
                  : "Include previous subtitle lines as read-only context for coherent pronouns and terms.",
                control: h(
                  "div",
                  { className: "dcap-slider-wrap" },
                  h("input", {
                    type: "range",
                    className: "dcap-slider",
                    "aria-label": zh ? "参考前文句数" : "Context Window Lines",
                    min: 0,
                    max: 8,
                    step: 1,
                    disabled: !settings.translationEnabled,
                    value: settings.contextLines,
                    onChange: (e) => updateSliderSetting({ contextLines: Number(e.target.value) })
                  }),
                  h("span", { className: "dcap-slider-val" }, `${settings.contextLines} ${zh ? "句" : "lines"}`)
                )
              }),
              h(
                "div",
                { className: "dcap-row-col" },
                h(
                  "div",
                  { className: "dcap-row-info" },
                  h("div", { className: "dcap-row-title" }, zh ? "自定义翻译要求" : "Custom Glossary & Prompt (Optional)"),
                  h(
                    "div",
                    { className: "dcap-row-desc" },
                    zh
                      ? "填写希望保留的原词或翻译风格。自动保存，留空时不附加要求。"
                      : "Enter preferred wording or style. Saved automatically. Leave blank for no extra instructions."
                  )
                ),
                h("textarea", {
                  ref: promptRef,
                  className: "dcap-textarea",
                  "aria-label": zh ? "自定义术语与领域提示" : "Custom Glossary & Prompt",
                  disabled: !settings.translationEnabled,
                  placeholder: zh ? "输入翻译要求（可选）" : "Optional glossary or domain instructions...",
                  value: promptDraft,
                  onChange: (e) => {
                    const nextVal = e.target.value;
                    setPromptDraft(nextVal);
                    if (promptDebounceRef.current) clearTimeout(promptDebounceRef.current);
                    promptDebounceRef.current = setTimeout(() => {
                      promptDebounceRef.current = null;
                      void flushPromptDraft(nextVal, true);
                    }, 500);
                  },
                  onBlur: () => {
                    void flushPromptDraft(promptDraft, false);
                  }
                })
              )
            )
          )
        ),

        // Group 2: Desktop Overlay Appearance & Controls
        tool === "settings" &&
        h(
          "div",
          { className: "dcap-group" },
          h("div", { className: "dcap-group-head" },
            h("div", { className: "dcap-group-label" }, zh ? "字幕窗口" : "Caption window"),
            h("div", { className: "dcap-actions" },
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-btn",
                  disabled: busy || (oldHost && !!meeting.active),
                  onClick: () => runAction("center-overlay", zh ? "悬浮窗已重置到屏幕底部中央" : "Overlay position reset")
                },
                zh ? "重置位置" : "Reset Position"
              ),
              h(
                "button",
                {
                  type: "button",
                  className: `dcap-btn ${runtime?.needsRebuild ? "dcap-btn-warn" : ""}`.trim(),
                  disabled: busy || oldHost || !!meeting.active,
                  onClick: () =>
                    runAction(
                      "rebuild-overlay",
                      zh ? "原生桌面悬浮窗已重新编译并就绪" : "Native desktop overlay rebuilt"
                    )
                },
                zh ? "重编悬浮窗" : "Rebuild Overlay"
              )
            )
          ),
          h(
            "div",
            { className: "dcap-card" },
            h(SettingRow, {
              title: zh ? "字幕排版模式" : "Subtitle Display Mode",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "字幕排版模式" : "Subtitle Display Mode",
                  value: settings.displayMode,
                  onChange: (e) => updateSetting({ displayMode: e.target.value })
                },
                h("option", { value: "bilingual-trans-first" }, zh ? "双语 · 译文在上" : "Bilingual (Translation on top)"),
                h("option", { value: "bilingual-source-first" }, zh ? "双语 · 原文在上" : "Bilingual (Source on top)"),
                h("option", { value: "translation-only" }, zh ? "仅显示译文" : "Translation Only"),
                h("option", { value: "source-only" }, zh ? "仅显示原文" : "Source Only")
              )
            }),
            h(SettingRow, {
              title: zh ? "锁定悬浮窗" : "Lock overlay",
              desc: zh
                ? "锁定后鼠标可穿透字幕。点击右上角的锁即可解锁。"
                : "Pass mouse clicks straight through the overlay; click the top-right lock icon anytime to unlock without opening DSH.",
              control: h(ToggleSwitch, {
                checked: settings.clickThrough,
                ariaLabel: zh ? "锁定悬浮窗（开启鼠标穿透）" : "Lock Overlay (Mouse Click-Through)",
                onChange: (v) => updateSetting({ clickThrough: v })
              })
            }),
            h(SettingRow, {
              title: zh ? "隐藏系统字幕条" : "Hide Windows captions",
              desc: zh
                ? "切换识别语言、启用麦克风或下载语音包时，请先关闭此项。"
                : "Hide Win11's built-in Live Captions bar offscreen. Turn off temporarily to change mic input or speech language.",
              control: h(ToggleSwitch, {
                checked: settings.hideSystemCaptions,
                ariaLabel: zh ? "静默隐藏系统原生字幕条" : "Hide Windows Native Caption Bar",
                onChange: (v) => updateSetting({ hideSystemCaptions: v })
              })
            }),
            h("details", { className: "dcap-advanced" },
              h("summary", null, zh ? "主题、字体和尺寸" : "Theme, typography and size"),
              h(SettingRow, {
                title: zh ? "悬浮窗主题配色" : "Overlay Theme",
                control: h(
                  "select",
                  {
                    className: "dcap-select",
                    "aria-label": zh ? "悬浮窗主题配色" : "Overlay Theme",
                    value: settings.overlayTheme,
                    onChange: (e) => updateSetting({ overlayTheme: e.target.value })
                  },
                  h("option", { value: "dsh" }, zh ? "跟随 DSH" : "Follow DSH Appearance"),
                  h("option", { value: "cinema" }, zh ? "深色" : "Dark"),
                  h("option", { value: "light" }, zh ? "浅色" : "Light")
                )
              }),
              h(SettingRow, {
                title: zh ? "字幕字体风格" : "Subtitle Font",
                control: h(
                  "select",
                  {
                    className: "dcap-select",
                    "aria-label": zh ? "字幕字体风格" : "Subtitle Font",
                    value: settings.fontFamily || "auto",
                    onChange: (e) => updateSetting({ fontFamily: e.target.value })
                  },
                  h("option", { value: "auto" }, zh ? "自动选择" : "Automatic"),
                  h("option", { value: "harmony" }, "HarmonyOS Sans SC"),
                  h("option", { value: "noto" }, zh ? "思源黑体 (Noto Sans SC)" : "Noto Sans SC"),
                  h("option", { value: "yahei" }, zh ? "微软雅黑 UI" : "Microsoft YaHei UI"),
                  h("option", { value: "serif" }, zh ? "思源宋体" : "Noto Serif SC")
                )
              }),
              h(SettingRow, {
                title: zh ? "字幕加粗" : "Bold captions",
                control: h(ToggleSwitch, { checked: !!settings.fontBold, ariaLabel: zh ? "字幕加粗" : "Bold captions",
                  onChange: value => updateSetting({ fontBold: value }) })
              }),
              h(SettingRow, {
                title: zh ? "主字幕字号" : "Font Size",
                control: h(
                  "div",
                  { className: "dcap-slider-wrap" },
                  h("input", {
                    type: "range",
                    className: "dcap-slider",
                    "aria-label": zh ? "主字幕字号" : "Font Size",
                    min: 13,
                    max: 42,
                    step: 1,
                    value: settings.fontSize,
                    onChange: (e) => updateSliderSetting({ fontSize: Number(e.target.value) })
                  }),
                  h("span", { className: "dcap-slider-val" }, `${settings.fontSize}px`)
                )
              }),
              h(SettingRow, {
                title: zh ? "副字幕字号比例" : "Secondary Font Scale",
                control: h(
                  "div",
                  { className: "dcap-slider-wrap" },
                  h("input", {
                    type: "range",
                    className: "dcap-slider",
                    "aria-label": zh ? "副字幕字号比例" : "Secondary Font Scale",
                    min: 55,
                    max: 100,
                    step: 1,
                    value: Math.round((settings.secondaryFontScale ?? 0.74) * 100),
                    onChange: (e) =>
                      updateSliderSetting({
                        secondaryFontScale: Math.round(Number(e.target.value)) / 100
                      })
                  }),
                  h(
                    "span",
                    { className: "dcap-slider-val" },
                    `${Math.round((settings.secondaryFontScale ?? 0.74) * 100)}%`
                  )
                )
              }),
              textAppearance(zh, settings, updateSliderSetting),
              h(SettingRow, {
                title: zh ? "背景不透明度" : "Background Opacity",
                desc: zh ? "0% 时背景全透明。移入字幕区可显示工具栏和缩放把手。" : "At 0%, the background is transparent. Hover for controls and resize handles.",
                control: h(
                  "div",
                  { className: "dcap-slider-wrap" },
                  h("input", {
                    type: "range",
                    className: "dcap-slider",
                    "aria-label": zh ? "背景不透明度" : "Background Opacity",
                    min: settings.outlineWidth === undefined ? 20 : 0,
                    max: settings.outlineWidth === undefined ? 98 : 100,
                    step: 1,
                    value: settings.opacity,
                    onChange: (e) => updateSliderSetting({ opacity: Number(e.target.value) })
                  }),
                  h("span", { className: "dcap-slider-val" }, `${settings.opacity}%`)
                )
              }),
              h(SettingRow, {
                title: zh ? "悬浮窗宽度" : "Overlay Width",
                desc: zh ? "字幕卡片宽度（支持直接在悬浮窗左右边缘拖拽缩放）。" : "Subtitle card width (also resizable by dragging overlay edges).",
                control: h(
                  "div",
                  { className: "dcap-slider-wrap" },
                  h("input", {
                    type: "range",
                    className: "dcap-slider",
                    "aria-label": zh ? "悬浮窗宽度" : "Overlay Width",
                    min: 420,
                    max: 1600,
                    step: 20,
                    value: settings.overlayWidth,
                    onChange: (e) => updateSliderSetting({ overlayWidth: Number(e.target.value) })
                  }),
                  h("span", { className: "dcap-slider-val" }, `${settings.overlayWidth}px`)
                )
              }),
              h(SettingRow, {
                title: zh ? "同屏最多显示句数" : "Max Simultaneous Lines",
                control: h(
                  "select",
                  {
                    className: "dcap-select",
                    "aria-label": zh ? "同屏最多显示句数" : "Max Simultaneous Lines",
                    value: String(settings.maxLines),
                    onChange: (e) => updateSetting({ maxLines: Number(e.target.value) })
                  },
                  [1, 2, 3, 4].map((n) =>
                    h("option", { key: n, value: String(n) }, zh ? `${n} 句` : `${n} line${n > 1 ? "s" : ""}`)
                  )
                )
              }),
            )
          )
        ),

        // Group 3: Live Transcript Stream & Export inside DSH
        tool === "settings" &&
        h(
          "div",
          { className: "dcap-group" },
          h(
            "div",
            { className: "dcap-group-head" },
            h(
              "div",
              { className: "dcap-group-label" },
              zh ? `实时双语字幕流（共 ${history.length} 条）` : `Live Bilingual Transcript (${history.length})`
            ),
            h(
              "div",
              { className: "dcap-actions" },
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-btn",
                  disabled: history.length === 0,
                  onClick: handleCopyAll
                },
                zh ? "复制全部" : "Copy All"
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-btn",
                  disabled: history.length === 0,
                  onClick: () => handleExport("srt")
                },
                zh ? "导出 .SRT" : "Export .SRT"
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-btn",
                  disabled: history.length === 0,
                  onClick: () => handleExport("md")
                },
                zh ? "导出 .MD" : "Export .MD"
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-btn",
                  disabled: history.length === 0,
                  onClick: () => handleExport("txt")
                },
                zh ? "导出 .TXT" : "Export .TXT"
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dcap-btn",
                  disabled: busy || (history.length === 0 && !live),
                  onClick: () => runAction("clear-history", zh ? "已清空字幕历史记录" : "Transcript cleared")
                },
                zh ? "清空" : "Clear"
              )
            )
          ),
          h(
            "div",
            { className: "dcap-card" },
            h(
              "div",
              {
                className: "dcap-stream-box",
                ref: streamBoxRef,
                role: "log",
                "aria-live": "polite",
                "aria-label": zh ? "实时双语字幕流" : "Live Bilingual Transcript",
                onScroll: (e) => {
                  const el = e.currentTarget || streamBoxRef.current;
                  if (!el) return;
                  const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
                  autoFollowRef.current = atBottom;
                  setAutoFollow((prev) => (prev === atBottom ? prev : atBottom));
                }
              },
              history.length === 0 && !live
                ? h(
                    "div",
                    { className: "dcap-stream-empty" },
                    zh
                      ? "点击桌面悬浮球，再按绿色播放键开始监听。也可在下方输入一句话测试翻译。"
                      : "Open the floating button and press play to listen, or test a sentence below."
                  )
                : [
                    ...history.map(item => h(TranscriptRow, { key: item.id, item, zh, handleCopyItem })),
                    live && live.sourceText
                      ? h(
                          "div",
                          { key: "__live__", className: "dcap-item dcap-item-live" },
                          h(
                            "div",
                            { className: "dcap-item-meta" },
                            h("span", null, zh ? "● 正在识别说话中..." : "● Listening live..."),
                            h("span", null, live.pending ? (zh ? "预译中..." : "Translating draft...") : "")
                          ),
                          hasTranslation(live)
                            ? h("div", { className: "dcap-item-trans" }, live.translatedText)
                            : null,
                          h("div", { className: "dcap-item-src" }, live.sourceText)
                        )
                      : null
                  ]
            ),
            !autoFollow && (history.length > 0 || live)
              ? h(
                  "div",
                  { className: "dcap-jump-bar" },
                  h(
                    "button",
                    {
                      type: "button",
                      className: "dcap-btn dcap-jump-btn",
                      onClick: () => {
                        autoFollowRef.current = true;
                        setAutoFollow(true);
                        const el = streamBoxRef.current;
                        if (el) el.scrollTop = el.scrollHeight;
                      }
                    },
                    zh ? "↓ 回到底部" : "↓ Jump to Latest"
                  )
                )
              : null,
            h(
              "form",
              {
                className: "dcap-test-bar",
                onSubmit: (e) => {
                  e.preventDefault();
                  if (settings.translationEnabled && testInput.trim() && !busy) {
                    triggerTestTranslate(testInput);
                  }
                }
              },
              h("input", {
                type: "text",
                className: "dcap-input",
                "aria-label": zh ? "测试翻译输入" : "Test translation sentence",
                placeholder: zh
                  ? "输入要试译的句子"
                  : "Type any sentence to test subtitle translation with the selected DSH model...",
                value: testInput,
                onChange: (e) => setTestInput(e.target.value)
              }),
              h(
                "button",
                {
                  type: "submit",
                  className: "dcap-btn dcap-btn-primary",
                  disabled: busy || !settings.translationEnabled || !testInput.trim()
                },
                zh ? "发送测试" : "Send Test"
              )
            )
          )
        )
      );
    }

    const inject = ["slots"];

    function apply(ctx) {
      lastSyncedThemeMode = null;
      let hasAuthoritativeTheme = false;
      let hasAuthoritativeLocale = false;

      if (typeof ctx.inject === "function") {
        ctx.inject(["theme"], (tctx) => {
          hasAuthoritativeTheme = true;
          try {
            if (typeof tctx.theme?.getTheme === "function") {
              syncFromThemeSnapshot(tctx.theme.getTheme());
            }
          } catch {}
        });

        ctx.inject(["locale"], (lctx) => {
          try {
            if (typeof lctx.locale?.getLocale === "function") {
              const snap = lctx.locale.getLocale();
              if (extractLocaleCode(snap)) {
                hasAuthoritativeLocale = true;
                setAuthoritativeLocale(snap);
              }
            }
          } catch {}
        });
      }

      if (typeof ctx.on === "function") {
        ctx.on("theme/change", (snapshot) => {
          hasAuthoritativeTheme = true;
          syncFromThemeSnapshot(snapshot);
        });
        ctx.on("locale/change", (snapshot) => {
          hasAuthoritativeLocale = true;
          setAuthoritativeLocale(snapshot);
        });
      }

      if (typeof document !== "undefined" && typeof MutationObserver === "function") {
        const observers = [];
        if (document.body) {
          if (!hasAuthoritativeTheme) syncDshThemeToHost();
          const bodyObs = new MutationObserver(() => {
            if (!hasAuthoritativeTheme) syncDshThemeToHost();
          });
          bodyObs.observe(document.body, {
            attributes: true,
            attributeFilter: ["data-ds-dark-theme"]
          });
          observers.push(bodyObs);
        }
        if (document.documentElement) {
          const docObs = new MutationObserver(() => {
            if (!hasAuthoritativeTheme) syncDshThemeToHost();
            if (!hasAuthoritativeLocale) notifyLocaleListeners();
          });
          docObs.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["data-ds-theme-source", "lang", "class"]
          });
          observers.push(docObs);
        }
        if (observers.length > 0 && typeof ctx.effect === "function") {
          ctx.effect(() => () => {
            for (const o of observers) o.disconnect();
          });
        }
      }

      const label = () => (isZhLocale() ? "听译助手" : "DSH Scribe");

      ctx.slots.inject("settings.section.icon", () =>
        ctx.slots.register(
          {
            name: "settings.section.icon",
            id: "dsh-scribe",
            order: 86,
            label
          },
          (props) => h(CaptionsNavIcon, { size: props && props.size })
        )
      );

      ctx.slots.inject("settings.section", () =>
        ctx.slots.register(
          {
            name: "settings.section",
            id: "dsh-scribe",
            order: 86,
            label
          },
          DshCaptionsSettingsSection
        )
      );
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  }
});
