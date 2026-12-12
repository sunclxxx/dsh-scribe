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
  --dcap-text: #162338;
  --dcap-surface: #fff;
  --dcap-surface-subtle: #f2f6fc;
  --dcap-border: #d6dfed;
  --dcap-border-soft: #e5ebf4;
  --dcap-muted: #556885;
  --dcap-focus: #5382e8;
  --dcap-error: #af2c3f;
  --dcap-success: #008c6a;
  --dcap-warning: #995400;
  --dcap-radius-lg: 16px;
  --dcap-radius-md: 8px;
  --dcap-tint: #e7efff;
  --dcap-hover: #e5edf9;
  --dcap-switch-off: #c1cde0;
  --dcap-btn-primary-bg: #2b5ed6;
  --dcap-btn-primary-fg: #fff;
  --dcap-btn-primary-hover: #1f4ab5;
  --dcap-switch-on: var(--dcap-btn-primary-bg);
  --dcap-thumb-on: #fff;
  --dcap-ink: #1f4eb7;
  --dcap-ink-inv: #fff;
  --dcap-input-bg: #f4f7fc;
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  min-width: 0;
  max-width: 800px;
  padding-bottom: 32px;
  color: var(--dcap-text);
  font-size: 13px;
  line-height: 1.55;
  container: scribe / inline-size;
}
.dcap-wrap *, .dcap-wrap *::before, .dcap-wrap *::after { box-sizing: border-box; }
body[data-ds-dark-theme]:not([data-ds-dark-theme="false"]):not([data-ds-dark-theme="0"]) .dcap-wrap {
  color-scheme: dark;
  --dcap-text: #f3f7ff;
  --dcap-surface: #192130;
  --dcap-surface-subtle: #1d283b;
  --dcap-border: #3b4a62;
  --dcap-border-soft: #2e3b50;
  --dcap-muted: #aabcd6;
  --dcap-focus: #96c1ff;
  --dcap-error: #ffa6a7;
  --dcap-success: #4dddb8;
  --dcap-warning: #ffc776;
  --dcap-tint: #233b63;
  --dcap-hover: #2f3e56;
  --dcap-switch-off: #46566f;
  --dcap-btn-primary-hover: #376dee;
  --dcap-ink: #96c1ff;
  --dcap-ink-inv: #162338;
  --dcap-input-bg: #232e41;
}
.dcap-subtitle {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dcap-muted);
}
.dcap-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--dcap-border);
  border-radius: var(--dcap-radius-lg);
  background: var(--dcap-surface);
}
.dcap-banner { background: linear-gradient(118deg, var(--dcap-surface) 38%, var(--dcap-surface-subtle)); }
.dcap-mark { position: relative; flex: none; display: flex; }
.dcap-mark .dcap-dot { position: absolute; right: -2px; bottom: -2px; width: 12px; height: 12px;
  border: 2px solid var(--dcap-surface); box-shadow: none; }
.dcap-status-left > div { min-width: 0; overflow-wrap: anywhere; }
.dcap-status-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.dcap-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
.dcap-dot-on {
  background: var(--dcap-success);
  box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.18);
}
.dcap-dot-warn { background: var(--dcap-warning); }
.dcap-dot-err { background: var(--dcap-error); }
.dcap-dot-off { background: #a1a1aa; }
.dcap-status-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dcap-text);
}
.dcap-status-sub {
  font-size: 12px;
  color: var(--dcap-muted);
  margin-top: 1px;
}
.dcap-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dcap-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  padding: 4px 12px;
  border-radius: var(--dcap-radius-md);
  border: 1px solid var(--dcap-border);
  background: transparent;
  color: var(--dcap-text);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
  white-space: nowrap;
}
.dcap-btn:hover:not(:disabled) {
  background: var(--dcap-hover);
}
.dcap-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.dcap-btn:focus-visible,
.dcap-switch:focus-visible,
.dcap-item-copy:focus-visible,
.dcap-notice-close:focus-visible {
  outline: 2px solid var(--dcap-focus);
  outline-offset: 2px;
}
.dcap-select:focus-visible,
.dcap-input:focus-visible,
.dcap-textarea:focus-visible,
.dcap-slider:focus-visible {
  outline: 2px solid var(--dcap-focus);
  outline-offset: 1px;
  border-color: var(--dcap-focus);
}
.dcap-slider:focus-visible {
  border-radius: 4px;
}
.dcap-btn-primary {
  background: var(--dcap-btn-primary-bg);
  border-color: var(--dcap-btn-primary-bg);
  color: var(--dcap-btn-primary-fg);
}
.dcap-btn-primary:hover:not(:disabled) {
  background: var(--dcap-btn-primary-hover);
  border-color: var(--dcap-btn-primary-hover);
}
.dcap-btn-warn {
  border-color: rgba(245, 158, 11, 0.55);
  color: var(--dcap-warning);
  background: rgba(245, 158, 11, 0.08);
}
.dcap-btn-warn:hover:not(:disabled) {
  background: rgba(245, 158, 11, 0.16);
}
.dcap-btn-danger {
  background: rgba(239, 68, 68, 0.08);
  border-color: rgba(239, 68, 68, 0.2);
  color: var(--dcap-error);
}
.dcap-btn-danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.1);
}
.dcap-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dcap-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
}
.dcap-group-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--dcap-text);
}
.dcap-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--dcap-border);
  border-radius: var(--dcap-radius-lg);
  background: var(--dcap-surface);
  overflow: hidden;
}
.dcap-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--dcap-border-soft);
}
.dcap-row-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--dcap-border-soft);
}
.dcap-row:last-child, .dcap-row-col:last-child {
  border-bottom: none;
}
.dcap-row-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.dcap-row-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dcap-text);
}
.dcap-row-desc {
  font-size: 12px;
  line-height: 17px;
  color: var(--dcap-muted);
}
.dcap-switch {
  position: relative;
  flex: none;
  width: 36px;
  height: 20px;
  border-radius: 999px;
  border: none;
  padding: 0;
  cursor: pointer;
  background: var(--dcap-switch-off);
  transition: background 0.16s ease, opacity 0.16s ease;
}
.dcap-switch[data-checked="true"] {
  background: var(--dcap-switch-on);
}
.dcap-switch:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.dcap-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #ffffff;
  transition: transform 0.16s ease, background 0.16s ease;
}
.dcap-switch[data-checked="true"] .dcap-switch-thumb {
  transform: translateX(16px);
  background: var(--dcap-thumb-on);
}
.dcap-select, .dcap-input {
  height: 32px;
  padding: 0 10px;
  border-radius: var(--dcap-radius-md);
  border: 1px solid var(--dcap-border);
  background: var(--dcap-input-bg);
  color: var(--dcap-text);
  font: inherit;
  font-size: 12.5px;
  outline: none;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.dcap-select:hover:not(:disabled), .dcap-input:hover:not(:disabled), .dcap-textarea:hover:not(:disabled) {
  border-color: var(--dcap-muted);
}
.dcap-select {
  max-width: 320px;
  min-width: 170px;
  cursor: pointer;
}
.dcap-select option, .dcap-select optgroup { color: var(--dcap-text); background: var(--dcap-surface); }
.dcap-textarea {
  width: 100%;
  min-height: 58px;
  padding: 8px 10px;
  border-radius: var(--dcap-radius-md);
  border: 1px solid var(--dcap-border);
  background: var(--dcap-input-bg);
  color: var(--dcap-text);
  font: inherit;
  font-size: 12.5px;
  line-height: 18px;
  resize: vertical;
  outline: none;
  box-sizing: border-box;
}
.dcap-slider-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.dcap-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 132px;
  height: 4px;
  border-radius: 999px;
  background: var(--dcap-switch-off);
  accent-color: var(--dcap-ink);
  cursor: pointer;
}
.dcap-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--dcap-ink);
  border: 1.5px solid var(--dcap-ink-inv);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  cursor: pointer;
  transition: transform 0.12s ease;
}
.dcap-slider::-webkit-slider-thumb:hover {
  transform: scale(1.12);
}
.dcap-slider-val {
  min-width: 53px;
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--dcap-muted);
}
.dcap-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border-radius: var(--dcap-radius-md);
  font-size: 12px;
  line-height: 18px;
  border: 1px solid var(--dcap-border);
  background: var(--dcap-surface-subtle);
  color: var(--dcap-text);
}
.dcap-notice-err {
  border-color: rgba(239, 68, 68, 0.35);
  color: var(--dcap-error);
}
.dcap-notice-warn {
  border-color: rgba(245, 158, 11, 0.4);
  color: #d97706;
}
body[data-ds-dark-theme]:not([data-ds-dark-theme="false"]):not([data-ds-dark-theme="0"]) .dcap-notice-warn {
  color: #fbbf24;
}
.dcap-notice-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 4px;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.7;
  flex: none;
}
.dcap-notice-close:hover {
  opacity: 1;
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
}
.dcap-stream-box {
  max-height: 310px;
  min-height: 140px;
  overflow-y: auto;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--dcap-surface-subtle);
}
.dcap-stream-empty {
  margin: auto;
  text-align: center;
  font-size: 12px;
  color: var(--dcap-muted);
  padding: 28px 12px;
}
.dcap-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 12px;
  border-radius: 9px;
  border: 1px solid var(--dcap-border-soft);
  background: var(--dcap-surface);
}
.dcap-item-live {
  border-style: dashed;
  opacity: 0.92;
}
.dcap-item-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--dcap-muted);
}
.dcap-item-meta-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.dcap-item-copy {
  height: 20px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid var(--dcap-border);
  background: transparent;
  color: var(--dcap-muted);
  font: inherit;
  font-size: 10.5px;
  line-height: 1;
  cursor: pointer;
  transition: color 0.14s ease, border-color 0.14s ease, background 0.14s ease;
}
.dcap-item-copy:hover {
  color: var(--dcap-text);
  background: var(--dcap-hover);
}
.dcap-item-trans {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dcap-text);
}
.dcap-item-src {
  font-size: 12px;
  line-height: 18px;
  color: var(--dcap-muted);
}
.dcap-jump-bar {
  display: flex;
  justify-content: center;
  padding: 6px 12px;
  border-top: 1px solid var(--dcap-border-soft);
  background: var(--dcap-surface);
}
.dcap-jump-btn {
  height: 24px;
  padding: 0 10px;
  font-size: 11.5px;
}
.dcap-test-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid var(--dcap-border-soft);
  background: var(--dcap-surface);
}
.dcap-test-bar .dcap-input {
  flex: 1;
}
.dcap-nav, .dcap-scenes {
  display: grid;
  grid-template-columns: repeat(auto-fit,minmax(min(126px,100%),1fr));
  gap: 6px;
}
.dcap-nav {
  padding: 4px;
  border-radius: var(--dcap-radius-lg);
  background: var(--dcap-surface-subtle);
}
.dcap-nav .dcap-btn { border-color: transparent; color: var(--dcap-muted); height: 34px; }
.dcap-nav .dcap-btn[aria-pressed=true] {
  background: var(--dcap-surface);
  border-color: var(--dcap-border);
  color: var(--dcap-ink);
  box-shadow: 0 1px 4px #14295112;
  font-weight: 600;
}
.dcap-nav .dcap-btn { gap: 8px; }
.dcap-nav .dcap-btn svg { flex: none; }
.dcap-card, .dcap-banner { box-shadow: 0 3px 12px #172a4f06; }
.dcap-card .dcap-slider-val { color: var(--dcap-ink); font-weight: 500; }
.dcap-tool {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  color: var(--dcap-text);
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.dcap-tool .dcap-row-col { gap: 12px; padding: 16px; }
.dcap-tool :is(.dcap-select, .dcap-input, .dcap-textarea) { min-width: 0; max-width: 100%; box-sizing: border-box; }
.dcap-tool .dcap-textarea { min-height: 152px; line-height: 1.7; resize: vertical; }
.dcap-tool .dcap-actions { align-items: center; }
.dcap-tool .dcap-actions .dcap-input { flex: 1 1 180px; }
.dcap-tool-title { font-weight: 600; font-size: 14px; }
.dcap-tool .dcap-scroller { max-height: 225px; overflow: auto; }
.dcap-scroller > label {
  display: flex; gap: 9px; align-items: center;
  padding: 7px 4px; border-bottom: 1px solid var(--dcap-border-soft); cursor: pointer;
}
.dcap-scroller > label input { flex: none; accent-color: var(--dcap-switch-on); }
.dcap-tool .dcap-panel-hint { background: var(--dcap-surface-subtle); padding: 10px 12px; border-radius: var(--dcap-radius-md); }
.dcap-tool .dcap-progress { accent-color: var(--dcap-switch-on); height: 8px; width: 100%; }
.dcap-tool table { width: 100%; text-align: left; border-collapse: collapse; font-size: 12px; }
.dcap-tool :is(th,td) { padding: 8px; border-bottom: 1px solid var(--dcap-border-soft); font-variant-numeric: tabular-nums; }
.dcap-tool th { color: var(--dcap-muted); font-weight: 500; white-space: nowrap; }
.dcap-tool .dcap-sheet { overflow: auto; max-height: 420px; }
.dcap-tool .dcap-transcript { max-height: 320px; overflow: auto; }
.dcap-tool .dcap-notes { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.8; }
.dcap-notes > strong { display: block; margin-top: 12px; font-size: 14px; }
.dcap-notes > strong:first-child { margin-top: 0; }
.dcap-notes .dcap-cite {
  background: var(--dcap-input-bg); color: var(--dcap-text); cursor: pointer;
  border: 1px solid var(--dcap-border); border-radius: 5px; padding: 1px 5px; font: inherit; font-size: 11px;
}
.dcap-notes .dcap-cite:hover { border-color: var(--dcap-muted); }
.dcap-reference { padding: 6px 12px; border-left: 3px solid var(--dcap-text); }
.dcap-tool .dcap-wide { width: 100%; max-width: 100%; }
.dcap-record {
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
  padding: 10px 14px; border: 1px solid var(--dcap-border);
  border-radius: var(--dcap-radius-md); font-size: 13px; overflow-wrap: anywhere;
}
.dcap-record strong { flex: 1; }
.dcap-record { background: var(--dcap-surface); }
.dcap-tool .dcap-reference { background: var(--dcap-tint); border-color: var(--dcap-ink); border-radius: 0 8px 8px 0; }
.dcap-tool .dcap-scroller { scrollbar-color: var(--dcap-switch-off) transparent; }
.dcap-tool .dcap-scroller label:hover { background: var(--dcap-surface-subtle); }
.dcap-wrap :is(button,select,input,textarea):focus-visible { outline: 2px solid var(--dcap-focus); outline-offset: 2px; }
.dcap-wrap .dcap-actions { min-width: 0; }
.dcap-wrap .dcap-status-title { font-weight: 600; }
@container scribe (max-width: 560px) {
  .dcap-nav, .dcap-scenes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dcap-banner, .dcap-row, .dcap-group-head, .dcap-test-bar { flex-wrap: wrap; gap: 10px; }
  .dcap-row .dcap-row-info { flex: 1 1 160px; }
  .dcap-row :is(.dcap-select, .dcap-input, .dcap-slider-wrap), .dcap-actions > * { min-width: 0; max-width: 100%; }
  .dcap-slider { max-width: 30cqi; }
  .dcap-banner .dcap-actions { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); }
  .dcap-banner .dcap-status-left { flex-basis: 100%; }
}
@container scribe (max-width: 380px) {
  .dcap-row :is(.dcap-select, .dcap-slider-wrap) { width: 100%; }
  .dcap-row:has(.dcap-btn) .dcap-row-info { flex-basis: 100%; }
  .dcap-slider { max-width: none; flex: 1; min-width: 0; }
  .dcap-btn { white-space: normal; overflow-wrap: anywhere; }
}
@media (max-width: 600px) {
  .dcap-nav, .dcap-scenes { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .dcap-tool .dcap-row-col { padding: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .dcap-btn,
  .dcap-switch,
  .dcap-switch-thumb,
  .dcap-item-copy,
  .dcap-notice-close {
    transition: none !important;
  }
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

    function CaptionsNavIcon({ size }) {
      const s = size || 16;
      return h(
        "svg",
        {
          width: s,
          height: s,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.75",
          strokeLinecap: "round",
          strokeLinejoin: "round"
        },
        h("rect", { x: "2.5", y: "4.5", width: "19", height: "15", rx: "2.8" }),
        h("path", { d: "M7 11.5h4.5" }),
        h("path", { d: "M13.5 11.5H17" }),
        h("path", { d: "M7 15h6.5" }),
        h("path", { d: "M15.5 15H17" })
      );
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

    // A running DSH service may still hold the previous plugin after a client update.
    const needsHostRestart = (settings, status) =>
      settings.backgroundEnabled === undefined && status.captionsVisible === undefined;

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
      const [summaryRoute, setSummaryRoute] = useState("");
      const [confirmDelete, setConfirmDelete] = useState("");
      const [refresh, setRefresh] = useState(0);
      const [outputLanguage, setOutputLanguage] = useState("");
      const [reference, setReference] = useState(null);
      const [aliases, setAliases] = useState({});
      const t = (cn, en) => zh ? cn : en;
      const button = (label, onClick, disabled = false, kind = "") =>
        h("button", { type: "button", className: "dcap-btn" + (kind ? " dcap-btn-" + kind : ""), onClick, disabled }, label);
      const hint = (text) => h("div", { className: "dcap-subtitle" }, text);
      const actions = (...children) => h("div", { className: "dcap-actions" }, ...children);
      const panel = (label, ...children) => h("div", { className: "dcap-card" },
        h("div", { className: "dcap-row-col" }, h("div", { className: "dcap-tool-title" }, label), ...children));
      const select = (label, value, onChange, options, wide = false) => h("select", {
        "aria-label": label, title: label, value, className: "dcap-select" + (wide ? " dcap-wide" : ""),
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
        h("strong", null, t("正在记录 · ", "Recording · ") + active.title),
        hint(t(`${active.count} 句 · 仅存文字`, `${active.count} lines · Text only`)),
        !oldHost && button(meeting.standalone ? t("结束并转字幕", "End and show captions") : t("结束并收起", "End and hide"),
          () => meetingAction({ action: "stop", id: active.id, destination: meeting.standalone ? "captions" : "background" }), busy),
        button(t("结束记录", "End meeting"), () => meetingAction({ action: "stop", id: active.id }), busy, "danger")
      ) : null;

      function standbyPanel() {
        const enabled = settings.backgroundEnabled !== false;
        return h("div", { className: "dcap-card" },
          h(SettingRow, {
            title: t("后台待命", "Standby in system tray"),
            desc: t("DSH 运行时保留托盘入口。关闭字幕栏不退出待命。待命期间不开启听写或声音分析。",
              "Keep tray controls while DSH runs. Closing the caption bar leaves standby on. No transcription or audio processing while idle."),
            control: h(ToggleSwitch, { checked: enabled, ariaLabel: t("后台待命", "Standby in system tray"),
              onChange: v => updateSetting({ backgroundEnabled: v }) })
          }),
          h(SettingRow, {
            title: t("腾讯会议入会提醒", "Tencent Meeting prompt"),
            desc: !enabled ? t("开启后台待命后可用。", "Enable standby to use prompts.") :
              meeting.watchStatus === "unavailable" ? t("提醒服务暂不可用，正在重试。可手动开始。", "Retrying. You can start a meeting manually.") :
              t("只检查会议窗口。收到提示后，点击开始才记录。", "Checks meeting windows only. Recording requires a click."),
            control: h(ToggleSwitch, { checked: enabled && !!settings.meetingPrompts, disabled: !enabled,
              ariaLabel: t("腾讯会议入会提醒", "Tencent Meeting prompt"), onChange: v => updateSetting({ meetingPrompts: v }) })
          }),
          tool === "settings" && !active ? h(SettingRow, {
            title: t("独立会议窗", "Meeting panel"),
            desc: t("可直接开始，外观和存档在「会议记录」中管理。请先征得同意。",
              "Start without opening captions. Manage appearance and archives under Meetings. Obtain consent first.") +
              (settings.translationEnabled ? t("翻译已开，字幕将发给翻译模型。", " Translation sends text to your model.") : "") +
              (settings.speakerRecognition && meeting.speakerReady ? t("本机会分析系统声音。", " Playback audio is analyzed locally.") : ""),
            control: button(t("开始会议纪要", "Start meeting notes"), () => meetingAction({ action: "start" }), busy, "primary")
          }) : null);
      }

      function appearancePanel() {
        const ranges = [
          ["meetingWidth", t("会议窗宽度", "Panel width"), 320, 1200, "px"],
          ["meetingHeight", t("会议窗高度", "Panel height"), 220, 960, "px"],
          ["meetingOpacity", t("会议窗背景不透明度", "Panel background opacity"), 20, 100, "%"],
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
        return panel(t("会议窗外观", "Meeting panel appearance"),
          hint(t("拖动标题栏移动，拖动边缘或四角缩放。会议窗的设置独立保存，不影响普通字幕。",
            "Drag the title to move. Drag any edge or corner to resize. Saved independently from the caption bar.")),
          ...ranges.map(([key, title, min, max, unit]) => h(SettingRow, { key, title,
            control: h("div", { className: "dcap-slider-wrap" },
              h("input", { type: "range", className: "dcap-slider", "aria-label": title, min, max, step: 1, value: settings[key],
                onChange: e => updateSliderSetting({ [key]: Number(e.target.value) }) }),
              h("span", { className: "dcap-slider-val" }, settings[key] + unit)) })),
          ...choices.map(([key, title, options]) => h(SettingRow, { key, title,
            control: select(title, settings[key], value => updateSetting({ [key]: value }), options) })),
          actions(button(t("重置到右上角", "Reset to top right"), () => updateSetting({ meetingX: -1, meetingY: -1 })),
            button(t("恢复默认外观", "Restore appearance"), () => updateSliderSetting({
              meetingWidth: 388, meetingHeight: 280, meetingOpacity: 96, meetingFontSize: 14,
              meetingFontFamily: "auto", meetingTheme: "dsh", meetingDisplayMode: "bilingual-source-first"
            }))));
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
        const request = (action) => run(async () => {
          const data = await apiRequest("/speed", "POST", action === "cancel" ? { action } :
            { action, rounds, models: candidates.map((m) => ({ provider: m.provider, model: m.id })) });
          setSpeed((prev) => prev.id === data.speed.id && (prev.done > data.speed.done || prev.finishedAt) ? prev : data.speed);
        });
        const metric = (n) => n == null ? "—" : n + " ms";
        return h("div", { className: "dcap-tool" },
          panel(t("选择要对比的模型", "Compare models"),
            hint(t("仅发送固定测试句，关闭上下文和术语，思考强度设为自动。测试可能消耗所选服务商的额度。", "Uses fixed sample sentences, auto effort, no history or glossary. Providers may charge for these requests.")),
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
            actions(select(t("测速轮数", "Rounds"), rounds, (v) => setRounds(Number(v)), [1, 2, 3].map((n) => [n, t(n + " 轮", n + " round(s)")])),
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
                provider: winner.provider, model: winner.model, reasoningEffort: "auto" }), busy, "primary")))
              : completed ? hint(!sameLanguage ? t("目标语言已改变，请重新测速。", "Target changed. Run the test again.") :
                t("没有通过检查且仍可用的模型。", "No available models passed the checks.")) : null,
            hint(t("先比较通过率，再按首字耗时 70% 和完成耗时 30% 排序。耗时取中位数。基础检查核对目标文字和数字，翻译质量需另行判断。", "Ranks pass rate first, then median first text (70%) and total latency (30%). Checks script and numbers, not translation quality.")),
            h("div", { className: "dcap-sheet" }, h("table", null,
              h("thead", null, h("tr", null, ...[t("模型", "Model"), t("通过", "Passed"), t("首字", "First text"), t("完成", "Total"), t("异常", "Failures")].map((s) => h("th", { key: s }, s)))),
              h("tbody", null, ...speed.results.map((r) => h("tr", { key: modelKey(r.provider, r.model) },
                h("td", null, r.providerName + " · " + r.name), h("td", null, r.passed + "/" + r.attempted),
                h("td", null, metric(r.firstMs)), h("td", null, metric(r.totalMs)), h("td", null,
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
            hint(t("切换场景会改变翻译风格和适用的术语。可另行套用建议参数，保留当前模型、语言和自定义提示词。", "Changing the scene updates style and terminology. Optional timing presets keep your model, languages and prompt.")),
            actions(button(t("套用建议参数", "Apply tuning"), () => updateSetting(tuning), busy),
              hint(t(`停顿 ${tuning.pauseCommitMs} ms · 预译 ${tuning.draftIntervalMs} ms · 前文 ${tuning.contextLines} 句 · ${tuning.prioritizeLive ? "实时优先" : "逐句翻译"}`,
                `${tuning.pauseCommitMs} ms pause · ${tuning.draftIntervalMs} ms preview · ${tuning.contextLines} context lines · ${tuning.prioritizeLive ? "Live priority" : "In order"}`)))),
          panel(t("术语库", "Glossary") + " · " + languageName(target),
            actions(button(t("当前场景", "This scene") + " · " + (zh ? scene.label : scene.enLabel), () => setCommon(false), false, common ? "" : "primary"),
              button(t("全部场景通用", "All scenes"), () => setCommon(true), false, common ? "primary" : "")),
            hint(t("每行填写一对原词和译词。仅命中的术语随字幕发送。优先匹配长词，同一原词优先采用当前场景译法。留空并保存可清空本组。", "Enter one source = translation per line. Only matches are sent. Longer terms win, then the current scene. Save an empty list to clear this group.")),
            h("textarea", { className: "dcap-textarea", rows: 7, spellCheck: false, disabled: busy, "aria-label": t("术语列表", "Term list"),
              placeholder: t("FTIR = 傅里叶变换红外光谱\nbaseline correction = 基线校正", "术语库 = glossary\n基线校正 = baseline correction"),
              value, onChange: (e) => { const text = e.target.value; setSheets((prev) => ({ ...prev, [key]: text })); } }),
            actions(button(t("保存术语", "Save terms"), save, busy || !changed, "primary"),
              button(t("还原", "Revert"), () => setSheets((prev) => ({ ...prev, [key]: undefined })), busy || !changed),
              hint(t(`共 ${glossary.length} / 500 条`, `${glossary.length} / 500 terms`) + (changed ? t(" · 尚未保存", " · Unsaved") : "")))));
      }

      function meetingPanel() {
        const selectedId = detail?.id === chosen ? chosen : "";
        const model = models.find((m) => m.key === (summaryRoute || routeKey));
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
            hint(t("右上角小窗只显示本场发言和译文。结束记录后恢复原来的字幕开关。仅保存文字，不保存音频。开始前请征得参会者同意。",
              "The top-right panel shows this meeting only. Ending restores your previous caption setting. Only text is saved. Get participants’ consent before starting.")),
            h(SettingRow, {
              title: t("本机区分说话人", "Identify speakers locally"),
              desc: !meeting.speakerReady ? t("可选组件未安装。运行插件目录中的 bin\\setup-speakers.ps1 后刷新。", "Optional component missing. Run bin\\setup-speakers.ps1 from the plugin folder, then refresh.") :
                meeting.speakerStatus === "unavailable" ? t("系统声音暂不可用，文字照常记录。", "System audio unavailable. Transcription continues.") :
                t("只分析系统播放的声音，会后可改名。麦克风未回放、短句或多人同时说话时可能漏标或误标。", "Uses playback audio only. Rename speakers afterwards. Short, overlapping or microphone-only speech can be missed or mislabeled."),
              control: h(ToggleSwitch, { checked: !!settings.speakerRecognition && !!meeting.speakerReady, disabled: !!active || !meeting.speakerReady,
                ariaLabel: t("本机区分说话人", "Identify speakers locally"), onChange: v => updateSetting({ speakerRecognition: v }) })
            }),
            settings.translationEnabled ? hint(t("当前翻译已开启，字幕会交给翻译模型。只需本地原文时，请先关闭 AI 翻译。", "Live translation is on. Turn it off first if you only want local transcription.")) : null,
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
                h("summary", { style: { cursor: "pointer" } }, t("为说话人命名", "Name speakers")),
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
              h("details", null, h("summary", { style: { cursor: "pointer" } }, t("查看字幕（最近 200 句）", "View transcript (latest 200 lines)")),
                h("div", { className: "dcap-transcript" }, ...detail.entries.map((e, i) => h("p", { key: e.id },
                  hint(`[#${detail.count - detail.entries.length + i + 1}] ${formatTime(e.createdAt)} ${e.speaker || ""}`), e.sourceText,
                  e.translatedText ? h("div", null, e.translatedText) : null))))) : null),
          selectedId && !isActive && detail.count > 0 ? panel(t("AI 会议总结", "AI minutes"),
            hint(t("点击生成后，本场原文和说话人标签会分段发给下方模型，可能消耗额度。请对照原文核实决定、负责人和待办。", "Generate sends the transcript and speaker labels to the selected model. Usage charges may apply. Verify decisions, owners and tasks against the transcript.")),
            select(t("总结模型", "Summary model"), model?.key || "", setSummaryRoute,
              [["", t("请选择总结模型", "Select a model")], ...models.map((m) => [m.key, m.label])], true),
            actions(select(t("总结语言", "Summary language"), outputLanguage || target, setOutputLanguage,
              languages.map((l) => [l.code, languageName(l.code)])),
              button(summary ? t("重新生成总结", "Regenerate") : t("生成会议总结", "Generate minutes"),
                () => meetingAction({ action: "summarize", id: selectedId, provider: model.provider, model: model.id, language: outputLanguage || target }),
                busy || !model || !!job?.running || detail.damaged, "primary"),
              hint(t(`预计 ${detail.calls} 次模型请求`, `${detail.calls} expected request(s)`))),
            jobHere && job.error ? hint(job.error) : null,
            jobHere && job.cancelled ? hint(t("已取消生成。", "Generation cancelled.")) : null,
            summary ? h("div", { className: "dcap-tool" },
              hint(`${summary.provider} · ${summary.model} · ${new Date(summary.createdAt).toLocaleString()}`),
              h("div", { className: "dcap-notes dcap-panel-hint" }, ...summary.text.split(/\r?\n/).map(renderLine)),
              reference?.id === selectedId ? h("div", { className: "dcap-reference" },
                hint(`[#${reference.line}] ${formatTime(reference.entry.createdAt)} ${reference.entry.speaker || ""}`),
                reference.entry.sourceText, reference.entry.translatedText ? h("div", null, reference.entry.translatedText) : null,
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
            h(
              "span",
              item.firstTextMs == null ? null : {
                title: item.cached
                  ? (zh ? `原文到首个译文 ${item.firstVisibleMs} ms · 命中缓存` :
                    `Caption to first translation ${item.firstVisibleMs} ms · Cached`)
                  : zh
                  ? `原文到首个译文 ${item.firstVisibleMs ?? item.firstTextMs} ms · 排队 ${item.queueWaitMs ?? 0} ms · 模型首字 ${item.firstTextMs} ms · 模型完成 ${item.latencyMs} ms`
                  : `Caption to first translation ${item.firstVisibleMs ?? item.firstTextMs} ms · Queue ${item.queueWaitMs ?? 0} ms · First text ${item.firstTextMs} ms · Complete ${item.latencyMs} ms`
              },
              item.pending
                ? zh
                  ? "流式翻译中..."
                  : "Streaming..."
                : item.error
                ? `⚠ ${item.error}`
                : item.modelLabel
                ? `${item.modelLabel}${item.reusedChars ? (zh ? " · 增量" : " · Incremental") : ""}${item.cached ? (zh ? " · 缓存" : " · Cached") : ` (${item.latencyMs ?? 0}ms)`}`
                : ""
            ),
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
        item.translatedText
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
      const [customProvider, setCustomProvider] = useState("");
      const [customModel, setCustomModel] = useState("");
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
              if (idx < 0) return [...prev.slice(-119), d.entry];
              const next = prev.slice();
              next[idx] = d.entry;
              return next;
            });
          }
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
            void apiRequest("/settings", "POST", merged).catch(() => {});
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

      const toggleRunning = useCallback(async () => {
        if (!status) return;
        setBusy(true);
        try {
          const nextEnable = !(status.captionsVisible ?? status.running);
          const data = await apiRequest("/toggle", "POST", { target: "captions", enabled: nextEnable });
          applyAuthoritativeSettings(data.settings);
          setStatus(data.status);
          flash(
            nextEnable
              ? zh
                ? "实时双语字幕悬浮窗已启动"
                : "Live captions overlay started"
              : zh
              ? "实时字幕已停止"
              : "Live captions stopped"
          );
        } catch (err) {
          flash(err.message, true);
        } finally {
          setBusy(false);
        }
      }, [status, applyAuthoritativeSettings, flash, zh]);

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
                  ? "旧悬浮窗仍占用程序文件。请关闭占用它的悬浮窗，再点「重编悬浮窗」。"
                  : "Close the overlay holding the executable open, then choose Rebuild Overlay again.",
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
          if (item.translatedText && item.translatedText.trim()) parts.push(item.translatedText.trim());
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

      const modelGroups = useMemo(() => (catalog.providers || []).map((prov) =>
        h(
          "optgroup",
          { key: prov.id, label: `${prov.name} (${prov.models.length})` },
          prov.models.map((m) =>
            h(
              "option",
              { key: `${prov.id}:::${m.id}`, value: `${prov.id}:::${m.id}` },
              m.name === m.id ? m.id : `${m.name} (${m.id})`
            )
          ),
          h("option", { value: `custom:${prov.id}` }, zh ? "输入模型 ID…" : "Enter model ID…")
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
        !settings.backgroundEnabled ? (zh ? "后台待命已关闭" : "Standby off") :
        meeting.watchStatus === "unavailable" ? (zh ? "后台启动失败 · 正在重试" : "Standby unavailable · Retrying") :
        meeting.watchStatus === "starting" ? (zh ? "正在准备后台服务…" : "Starting standby…") :
        status.monitoring ? (zh ? "后台待命 · 正在检测腾讯会议" : "Standby · Checking for Tencent Meeting") :
        status.backgroundRunning ? (zh ? "后台待命 · 入会提醒已关" : "Standby · Prompts off") :
        (zh ? "后台未运行" : "Standby unavailable");
      const activeRoute = status.activeRoute;
      const modelSelectValue =
        settings.modelMode === "manual" && settings.provider && settings.model
          ? `${settings.provider}:::${settings.model}`
          : "__auto__";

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
      const activeEfforts = Array.isArray(activeReasoning?.efforts) ? activeReasoning.efforts : [];
      const activeDefaultEffort = activeReasoning?.defaultEffort || "";
      const routeMatchesSelection =
        settings.modelMode === "auto" ||
        (activeRoute?.provider === settings.provider && activeRoute?.model === settings.model);
      const autoHintEffort = routeMatchesSelection ? activeRoute?.effectiveReasoningEffort : "";
      const formatEffortLabel = (id, name) => {
        const l = String(id || "").toLowerCase();
        if (zh) {
          if (l === "off" || l === "none") return `关闭 (${id}) · 最低延迟`;
          if (l === "minimal") return `极低 (${id})`;
          if (l === "low") return `低 (${id})`;
          if (l === "medium") return `中 (${id})`;
          if (l === "high") return `高 (${id})`;
          if (l === "xhigh" || l === "max") return `最高 (${id})`;
          return name && name !== id ? `${name} (${id})` : id;
        }
        return name && name !== id ? `${name} (${id})` : id;
      };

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
        h(
          "p",
          { className: "dcap-subtitle" },
          zh
            ? "Windows 在本机识别语音。开启翻译后，字幕文字会交给所选的 DSH 模型。"
            : "Windows recognizes speech locally. When translation is on, caption text goes to your selected DSH model."
        ),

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

        oldHost ? h("div", { className: "dcap-notice dcap-notice-err" }, zh
          ? "插件文件已更新，后台仍在使用旧版。请先结束正在进行的记录，再重启服务（dsh web），启用新版功能。"
          : "The host still runs an older plugin. Finish any recording, then restart dsh web to enable the new features.") : null,

        // Status & Primary Controls Banner
        h(
          "div",
          { className: "dcap-banner" },
          h(
            "div",
            { className: "dcap-status-left" },
            h("span", { className: "dcap-mark" }, h(CaptionsNavIcon, { size: 36 }), h("span", { className: `dcap-dot ${dotClass}` })),
            h(
              "div",
              null,
              h(
                "div",
                { className: "dcap-status-title" },
                meeting.active ? (zh ? "会议记录中 · 独立悬浮窗" : "Recording in the meeting panel") : isRunning
                  ? status.bridgeDetail || (zh ? "实时字幕运行中" : "Live Captions Active")
                  : idleText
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
                className: `dcap-btn ${isRunning ? "dcap-btn-danger" : "dcap-btn-primary"}`,
                disabled: busy || !!meeting.active,
                onClick: toggleRunning
              },
              meeting.active ? (zh ? "会议记录中" : "Recording meeting") :
                isRunning ? (zh ? "停止实时字幕" : "Stop Captions") : zh ? "开启实时字幕" : "Start Captions"
            ),
            h(
              "button",
              {
                type: "button",
                className: "dcap-btn",
                disabled: busy || !settings.translationEnabled,
                onClick: () => triggerTestTranslate()
              },
              zh ? "测试翻译" : "Test Translate"
            ),
            h(
              "button",
              {
                type: "button",
                className: "dcap-btn",
                disabled: busy || (oldHost && !!meeting.active),
                onClick: () => meeting.active ? updateSetting({ meetingX: -1, meetingY: -1 }) :
                  runAction("center-overlay", zh ? "悬浮窗已重置到屏幕底部中央" : "Overlay position reset")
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
            h("div", { className: "dcap-group-label" }, zh ? "DSH 模型与翻译引擎" : "DSH Models & Translation"),
            h(
              "button",
              {
                type: "button",
                className: "dcap-btn",
                style: { height: "24px", padding: "0 9px", fontSize: "11.5px" },
                disabled: busy,
                onClick: refreshModels
              },
              zh ? "刷新可用模型" : "Refresh Models"
            )
          ),
          h(
            "div",
            { className: "dcap-card" },
            h(SettingRow, {
              title: zh ? "启用 AI 实时翻译" : "Enable Real-time AI Translation",
              desc: zh
                ? "Windows 在本机识别语音。开启翻译后，所选 DSH 服务商会收到字幕原文、设定的上下文和术语提示。"
                : "Windows transcribes audio on this device. Translation sends caption text, selected context and glossary guidance to the chosen DSH provider.",
              control: h(ToggleSwitch, {
                checked: settings.translationEnabled,
                ariaLabel: zh ? "启用 AI 实时翻译" : "Enable Real-time AI Translation",
                onChange: (v) => updateSetting({ translationEnabled: v })
              })
            }),
            h(SettingRow, {
              title: zh ? "翻译模型（共享 DSH 全部可用模型）" : "Translation Model (All DSH Models)",
              desc: zh
                ? "直接复用 DSH 内已登录账号或已配置插件的全部模型，可在下方自由调节思考强度。"
                : "Uses any provider/model configured in DSH; adjust reasoning effort freely below.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "翻译模型" : "Translation Model",
                  disabled: !settings.translationEnabled,
                  value: customProvider ? `custom:${customProvider}` : modelSelectValue,
                  onChange: (e) => {
                    const val = e.target.value;
                    const inputProvider = (catalog.providers || []).find((p) => val === `custom:${p.id}`);
                    setCustomProvider(inputProvider?.id || "");
                    setCustomModel("");
                    if (inputProvider) return;
                    if (val === "__auto__") {
                      updateSetting({ modelMode: "auto", provider: "", model: "" });
                    } else {
                      const sep = val.indexOf(":::");
                      if (sep > 0) {
                        updateSetting({
                          modelMode: "manual",
                          provider: val.slice(0, sep),
                          model: val.slice(sep + 3)
                        });
                      }
                    }
                  }
                },
                h(
                  "option",
                  { value: "__auto__" },
                  zh
                    ? `✦ 自动选择（${
                        activeRoute && settings.modelMode === "auto"
                          ? `${activeRoute.providerName} / ${activeRoute.modelName}`
                          : "跟随 DSH 默认模型"
                      }）`
                    : "✦ Auto (Follow DSH Default)"
                ),
                modelSelectValue !== "__auto__" && !selectedManualModel
                  ? h("option", { value: modelSelectValue }, `${settings.provider} / ${settings.model}`)
                  : null,
                ...modelGroups
              )
            }),
            customProvider && settings.translationEnabled ? h(
              "form", {
                className: "dcap-test-bar",
                onSubmit: async (e) => {
                  e.preventDefault();
                  const model = customModel.trim();
                  if (model && await updateSetting({ modelMode: "manual", provider: customProvider, model })) {
                    setCustomProvider("");
                    setCustomModel("");
                  }
                }
              },
              h("input", {
                className: "dcap-input", type: "text", value: customModel,
                "aria-label": zh ? "模型 ID" : "Model ID",
                placeholder: zh ? `输入 ${customProvider} 的模型 ID` : `Model ID for ${customProvider}`,
                onChange: (e) => setCustomModel(e.target.value)
              }),
              h("button", { type: "submit", className: "dcap-btn", disabled: !customModel.trim() }, zh ? "使用模型" : "Use model")
            ) : null,
            h(SettingRow, {
              title: zh ? "思考强度 (Reasoning Effort)" : "Reasoning Effort",
              desc:
                activeEfforts.length > 0
                  ? zh
                    ? "控制当前所选模型的深度思考档位。实时字幕推荐「自动 / 关闭」以保证低延迟；开启中高思考时会自动放宽输出上限以防截断。"
                    : "Adjust reasoning effort for the selected model. Off/low gives lowest subtitle latency."
                  : zh
                  ? "当前所选模型未声明可调节的思考强度档位。"
                  : "The selected model does not expose configurable reasoning efforts.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "思考强度" : "Reasoning Effort",
                  disabled: !settings.translationEnabled || activeEfforts.length === 0,
                  value:
                    activeEfforts.length === 0
                      ? "__unsupported__"
                      : settings.reasoningEffort === "auto" ||
                        settings.reasoningEffort === "default" ||
                        activeEfforts.some(
                          (ef) => ef.id.toLowerCase() === String(settings.reasoningEffort || "").toLowerCase()
                        )
                      ? settings.reasoningEffort
                      : "auto",
                  onChange: (e) => {
                    const v = e.target.value;
                    if (v !== "__unsupported__") {
                      updateSetting({ reasoningEffort: v });
                    }
                  }
                },
                activeEfforts.length === 0
                  ? h("option", { value: "__unsupported__" }, zh ? "不支持调节" : "Not configurable")
                  : [
                      h(
                        "option",
                        { key: "auto", value: "auto" },
                        zh
                          ? `自动 · 最低延迟${
                              autoHintEffort && settings.reasoningEffort === "auto" ? ` (${autoHintEffort})` : ""
                            }`
                          : `Auto (Lowest Latency)${
                              autoHintEffort && settings.reasoningEffort === "auto" ? ` (${autoHintEffort})` : ""
                            }`
                      ),
                      h(
                        "option",
                        { key: "default", value: "default" },
                        zh
                          ? `跟随模型默认${activeDefaultEffort ? ` (${activeDefaultEffort})` : ""}`
                          : `Model Default${activeDefaultEffort ? ` (${activeDefaultEffort})` : ""}`
                      ),
                      ...activeEfforts.map((ef) =>
                        h("option", { key: ef.id, value: ef.id }, formatEffortLabel(ef.id, ef.name))
                      )
                    ]
              )
            }),
            h(SettingRow, {
              title: zh ? "目标翻译语言" : "Target Language",
              desc: zh ? "将识别到的实时语音翻译为该语言。" : "Language to translate spoken captions into.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "目标翻译语言" : "Target Language",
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
                ? "给翻译模型指定原文语言。语音识别语言和麦克风在 Windows 实时字幕窗口中设置。"
                : "Sets the source language for translation. Choose the recognition language and microphone in Windows Live Captions.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "源语言提示" : "Source Language Hint",
                  disabled: !settings.translationEnabled,
                  value: settings.sourceLanguage,
                  onChange: (e) => updateSetting({ sourceLanguage: e.target.value })
                },
                h("option", { value: "auto" }, zh ? "自动检测 (Auto)" : "Auto-detect"),
                ...languages.map((l) =>
                  h("option", { key: l.code, value: l.code }, zh ? l.label : l.enLabel)
                )
              )
            }),
            h(SettingRow, {
              title: zh ? "说话过程中实时草稿预译" : "Live Draft Pre-translation",
              desc: zh
                ? "边说边翻译。短句稳定 300 毫秒后可开始预译。关闭后只翻译定稿，减少模型调用。"
                : "Preview translations while speaking. Short phrases can start after 300 ms of stability. Turn off to translate only completed sentences.",
              control: h(ToggleSwitch, {
                checked: settings.translateLiveDraft,
                ariaLabel: zh ? "说话过程中实时草稿预译" : "Live Draft Pre-translation",
                disabled: !settings.translationEnabled,
                onChange: (v) => updateSetting({ translateLiveDraft: v })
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
                desc: zh ? "原文停止变化多久后收下最后一句。调短后出句更快，也更容易把句中停顿当作句尾。" :
                  "Finalize the last caption after this much time without changes. Shorter delays may split a sentence at a brief pause."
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
              title: zh ? "上下文记忆句数" : "Context Window Lines",
              desc: zh
                ? "附带前几句原文和已完成的译文，帮助模型判断代词和专业术语。设为 0 可关闭。"
                : "Include previous subtitle lines as read-only context for coherent pronouns and terms.",
              control: h(
                "div",
                { className: "dcap-slider-wrap" },
                h("input", {
                  type: "range",
                  className: "dcap-slider",
                  "aria-label": zh ? "上下文记忆句数" : "Context Window Lines",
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
                h("div", { className: "dcap-row-title" }, zh ? "自定义术语与领域提示（可选）" : "Custom Glossary & Prompt (Optional)"),
                h(
                  "div",
                  { className: "dcap-row-desc" },
                  zh
                    ? "例如：「这是机器学习公开课，Transformer、LoRA、KV Cache 等术语保持英文原文」。输入后自动防抖保存。"
                    : "E.g. 'Keep technical API names and character names untranslated.' Auto-saved after typing."
                )
              ),
              h("textarea", {
                ref: promptRef,
                className: "dcap-textarea",
                "aria-label": zh ? "自定义术语与领域提示" : "Custom Glossary & Prompt",
                disabled: !settings.translationEnabled,
                placeholder: zh ? "输入专有名词对照或翻译风格要求..." : "Optional glossary or domain instructions...",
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
        ),

        // Group 2: Desktop Overlay Appearance & Controls
        tool === "settings" &&
        h(
          "div",
          { className: "dcap-group" },
          h("div", { className: "dcap-group-label" }, zh ? "桌面悬浮窗外观与交互" : "Desktop Overlay & Controls"),
          h(
            "div",
            { className: "dcap-card" },
            h(SettingRow, {
              title: zh ? "字幕排版模式" : "Subtitle Display Mode",
              desc: zh ? "控制桌面悬浮窗展示双语或单语的上下顺序。" : "Choose bilingual order or single-language display.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "字幕排版模式" : "Subtitle Display Mode",
                  value: settings.displayMode,
                  onChange: (e) => updateSetting({ displayMode: e.target.value })
                },
                h("option", { value: "bilingual-trans-first" }, zh ? "双语对照（译文在上 · 推荐）" : "Bilingual (Translation on top)"),
                h("option", { value: "bilingual-source-first" }, zh ? "双语对照（原文在上）" : "Bilingual (Source on top)"),
                h("option", { value: "translation-only" }, zh ? "仅显示译文" : "Translation Only"),
                h("option", { value: "source-only" }, zh ? "仅显示原文" : "Source Only")
              )
            }),
            h(SettingRow, {
              title: zh ? "锁定悬浮窗（开启鼠标穿透）" : "Lock Overlay (Mouse Click-Through)",
              desc: zh
                ? "开启后鼠标点击直接穿透字幕窗操作底层视频/游戏；点击悬浮窗右上角锁形图标即可随时解锁，无需打开 DSH。"
                : "Pass mouse clicks straight through the overlay; click the top-right lock icon anytime to unlock without opening DSH.",
              control: h(ToggleSwitch, {
                checked: settings.clickThrough,
                ariaLabel: zh ? "锁定悬浮窗（开启鼠标穿透）" : "Lock Overlay (Mouse Click-Through)",
                onChange: (v) => updateSetting({ clickThrough: v })
              })
            }),
            h(SettingRow, {
              title: zh ? "静默隐藏系统原生字幕条" : "Hide Windows Native Caption Bar",
              desc: zh
                ? "后台静默读取 Windows 11 实时字幕；如需切换系统识别语言、开启麦克风收音或首次下载离线语音包，可临时关闭此项。"
                : "Hide Win11's built-in Live Captions bar offscreen. Turn off temporarily to change mic input or speech language.",
              control: h(ToggleSwitch, {
                checked: settings.hideSystemCaptions,
                ariaLabel: zh ? "静默隐藏系统原生字幕条" : "Hide Windows Native Caption Bar",
                onChange: (v) => updateSetting({ hideSystemCaptions: v })
              })
            }),
            h(SettingRow, {
              title: zh ? "悬浮窗主题配色" : "Overlay Theme",
              desc: zh ? "柔光渐变毛玻璃质感，支持自动跟随 DSH 深浅色外观或固定为影院深色。" : "Follow DSH appearance or lock to high-contrast cinema dark.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "悬浮窗主题配色" : "Overlay Theme",
                  value: settings.overlayTheme,
                  onChange: (e) => updateSetting({ overlayTheme: e.target.value })
                },
                h("option", { value: "dsh" }, zh ? "跟随 DSH 外观（深色 / 浅色自适应）" : "Follow DSH Appearance"),
                h("option", { value: "cinema" }, zh ? "沉浸影院深色玻璃（高对比）" : "Cinema Dark Glass"),
                h("option", { value: "light" }, zh ? "纯净磨砂浅色" : "Pure Porcelain Light")
              )
            }),
            h(SettingRow, {
              title: zh ? "字幕字体风格" : "Subtitle Font",
              desc: zh ? "自动优选系统内已安装的现代无衬线字体（如 HarmonyOS Sans / 思源黑体）。" : "Automatically selects crispest installed modern CJK/Latin font.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "字幕字体风格" : "Subtitle Font",
                  value: settings.fontFamily || "auto",
                  onChange: (e) => updateSetting({ fontFamily: e.target.value })
                },
                h("option", { value: "auto" }, zh ? "自动优选无衬线（推荐）" : "Auto (Best Installed Sans)"),
                h("option", { value: "harmony" }, "HarmonyOS Sans SC"),
                h("option", { value: "noto" }, zh ? "思源黑体 (Noto Sans SC)" : "Noto Sans SC"),
                h("option", { value: "yahei" }, zh ? "微软雅黑 UI" : "Microsoft YaHei UI"),
                h("option", { value: "serif" }, zh ? "电影衬线体 (Noto Serif SC)" : "Cinema Serif (Noto Serif SC)")
              )
            }),
            h(SettingRow, {
              title: zh ? "主字幕字号" : "Font Size",
              desc: zh ? "主字幕像素字号，副字幕自动按下方比例缩放。" : "Primary line font size in pixels.",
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
              desc: zh ? "控制双语模式下副语言行的相对字号比例（55%–100%）。" : "Relative scale of the secondary subtitle line (55%–100%).",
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
            h(SettingRow, {
              title: zh ? "背景不透明度" : "Background Opacity",
              desc: zh ? "调低可更通透融入视频画面，调高可增强复杂背景下的阅读清晰度。" : "Adjust backdrop translucency.",
              control: h(
                "div",
                { className: "dcap-slider-wrap" },
                h("input", {
                  type: "range",
                  className: "dcap-slider",
                  "aria-label": zh ? "背景不透明度" : "Background Opacity",
                  min: 20,
                  max: 98,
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
              desc: zh ? "桌面悬浮窗内同时保留最近几句字幕。" : "Number of recent subtitle entries shown in overlay.",
              control: h(
                "select",
                {
                  className: "dcap-select",
                  "aria-label": zh ? "同屏最多显示句数" : "Max Simultaneous Lines",
                  style: { minWidth: "110px" },
                  value: String(settings.maxLines),
                  onChange: (e) => updateSetting({ maxLines: Number(e.target.value) })
                },
                [1, 2, 3, 4].map((n) =>
                  h("option", { key: n, value: String(n) }, zh ? `${n} 句` : `${n} line${n > 1 ? "s" : ""}`)
                )
              )
            }),
            h(SettingRow, {
              title: zh ? "随 DSH 启动时自动开启实时字幕" : "Auto-start with DSH",
              desc: zh ? "默认关闭。只需会议提醒时，保留后台待命即可。" : "Off by default. Leave this off for standby and meeting prompts only.",
              control: h(ToggleSwitch, {
                checked: settings.autoStartOnBoot && settings.backgroundEnabled !== false,
                disabled: settings.backgroundEnabled === false,
                ariaLabel: zh ? "随 DSH 启动时自动开启实时字幕" : "Auto-start with DSH",
                onChange: (v) => updateSetting({ autoStartOnBoot: v })
              })
            })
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
                  style: { height: "25px", padding: "0 9px", fontSize: "11.5px" },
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
                  style: { height: "25px", padding: "0 9px", fontSize: "11.5px" },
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
                  style: { height: "25px", padding: "0 9px", fontSize: "11.5px" },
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
                  style: { height: "25px", padding: "0 9px", fontSize: "11.5px" },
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
                  style: { height: "25px", padding: "0 9px", fontSize: "11.5px" },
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
                      ? "暂无实时字幕记录。点击上方「开启实时字幕」播放任意视频/直播，或在下方输入一句话测试 DSH 模型翻译。"
                      : "No captions yet. Click 'Start Captions' above and play any audio/video, or test a sentence below."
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
                          live.translatedText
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
                  ? "输入任意外语句子，测试当前所选 DSH 模型的字幕翻译与悬浮窗效果..."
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
            attributeFilter: ["data-ds-theme-source", "lang"]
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
