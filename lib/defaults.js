import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sanitizeGlossary, validScene } from "./scenes.js";

export const PLUGIN_ID = "dsh-scribe";
export const PLUGIN_NAME = PLUGIN_ID;
// Retain the original HTTP prefix and data directory for scripts and local archives.
export const API_PREFIX = "/dsh-captions/api";

export const SUPPORTED_LANGUAGES = Object.freeze([
  { code: "zh-CN", label: "简体中文", enLabel: "Simplified Chinese" },
  { code: "zh-TW", label: "繁體中文", enLabel: "Traditional Chinese" },
  { code: "en", label: "English", enLabel: "English" },
  { code: "ja", label: "日本語", enLabel: "Japanese" },
  { code: "ko", label: "한국어", enLabel: "Korean" },
  { code: "fr", label: "Français", enLabel: "French" },
  { code: "de", label: "Deutsch", enLabel: "German" },
  { code: "es", label: "Español", enLabel: "Spanish" },
  { code: "ru", label: "Русский", enLabel: "Russian" }
]);

export const DISPLAY_MODES = Object.freeze([
  "bilingual-trans-first",
  "bilingual-source-first",
  "translation-only",
  "source-only"
]);

export const OVERLAY_THEMES = Object.freeze(["dsh", "cinema", "light"]);
export const FONT_FAMILIES = Object.freeze(["auto", "harmony", "noto", "yahei", "serif"]);

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: false,
  backgroundEnabled: true,
  autoStartOnBoot: false,
  meetingPrompts: true,
  orbEnabled: true,
  orbEdge: "",
  orbSize: 48,
  orbOpacity: 88,
  orbX: -1,
  orbY: -1,
  speakerRecognition: true,
  captionAudioSource: "system",
  meetingAudioSource: "system",
  fontBold: false,
  fontColor: "", // empty follows the current theme
  outlineColor: "#000000",
  outlineWidth: 0, // visible outside the glyph, in logical pixels
  meetingFontBold: false,
  meetingFontColor: "",
  meetingOutlineColor: "#000000",
  meetingOutlineWidth: 0,
  meetingSpeakerBold: true,
  meetingWidth: 360,
  meetingHeight: 256,
  meetingX: -1,
  meetingY: -1,
  meetingOpacity: 96,
  meetingFontSize: 14,
  meetingFontFamily: "auto",
  meetingTheme: "dsh",
  meetingDisplayMode: "bilingual-source-first",

  // Model & Translation
  translationEnabled: true,
  modelMode: "auto", // "auto" | "manual"
  provider: "",
  model: "",
  reasoningEffort: "auto", // "auto" (lowest latency) | "default" (model default) | explicit effort id ("off", "low", "medium", "high", "xhigh", ...)
  sourceLanguage: "auto",
  targetLanguage: "zh-CN",
  translateLiveDraft: true,
  incrementalTranslation: true,
  directSameLanguage: true,
  scene: "general",
  glossary: Object.freeze([]),
  prioritizeLive: false,
  draftIntervalMs: 750,
  pauseCommitMs: 1300,
  contextLines: 3,
  customPrompt: "",

  // Native Bridge & Overlay
  hideSystemCaptions: true,
  displayMode: "bilingual-trans-first",
  clickThrough: false,
  overlayTheme: "dsh", // "dsh" | "cinema" | "light"
  fontFamily: "auto", // "auto" | "harmony" | "noto" | "yahei" | "serif"
  dshThemeMode: "system", // synced from DSH appearance ("system" | "dark" | "light")
  fontSize: 21,
  secondaryFontScale: 0.74,
  opacity: 84, // 0 - 100 (%), background only
  overlayWidth: 720, // 420 - 1600 (px)
  maxLines: 2, // 1 - 4 recent entries shown in overlay
  overlayX: -1, // -1 = auto bottom-center
  overlayY: -1,

  // History
  maxHistoryEntries: 200
});

export function getDshHomeDir() {
  return process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? path.resolve(process.env.DSH_HOME.trim())
    : path.join(os.homedir(), ".dsh");
}

export function getRuntimeDir() {
  return path.join(getDshHomeDir(), "dsh-captions");
}

export function getSettingsFilePath() {
  return path.join(getRuntimeDir(), "settings.json");
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const AUDIO_KEYS = ["captionAudioSource", "meetingAudioSource"];

// Only the explicit "system" selection permits device-wide capture. Reject aliases
// like system.exe and repeated suffixes that could change meaning on the next save.
export function normalizeAudioSource(value) {
  if (typeof value !== "string") return "";
  const name = value.trim().toLowerCase();
  if (name === "system") return name;
  const app = name.replace(/\.exe$/, "");
  if (app === "system" || app.endsWith(".exe") || app.endsWith(".")) return "";
  return /^[a-z0-9][a-z0-9_.-]{0,62}$/.test(app) ? app : "";
}

export function sanitizeSettings(input, base = DEFAULT_SETTINGS) {
  const src = input && typeof input === "object" ? input : {};
  const merged = { ...DEFAULT_SETTINGS, ...base };

  for (const boolKey of [
    "enabled",
    "backgroundEnabled",
    "autoStartOnBoot",
    "meetingPrompts",
    "orbEnabled",
    "speakerRecognition",
    "fontBold", "meetingFontBold", "meetingSpeakerBold",
    "translationEnabled",
    "translateLiveDraft",
    "incrementalTranslation",
    "directSameLanguage",
    "prioritizeLive",
    "hideSystemCaptions",
    "clickThrough"
  ]) {
    if (typeof src[boolKey] === "boolean") {
      merged[boolKey] = src[boolKey];
    }
  }

  if (src.modelMode === "auto" || src.modelMode === "manual") {
    merged.modelMode = src.modelMode;
  }
  if (validScene(src.scene)) merged.scene = src.scene;
  if (Array.isArray(src.glossary)) merged.glossary = sanitizeGlossary(src.glossary, SUPPORTED_LANGUAGES);

  if (typeof src.provider === "string") {
    merged.provider = src.provider.trim();
  }
  if (typeof src.model === "string") {
    merged.model = src.model.trim();
  }
  if (typeof src.reasoningEffort === "string" && /^[a-zA-Z0-9._-]{1,32}$/.test(src.reasoningEffort.trim())) {
    merged.reasoningEffort = src.reasoningEffort.trim();
  }

  if (typeof src.sourceLanguage === "string" && /^[a-zA-Z-]{2,12}$/.test(src.sourceLanguage.trim())) {
    merged.sourceLanguage = src.sourceLanguage.trim();
  }
  if (typeof src.targetLanguage === "string" && /^[a-zA-Z-]{2,12}$/.test(src.targetLanguage.trim())) {
    merged.targetLanguage = src.targetLanguage.trim();
  }

  if (DISPLAY_MODES.includes(src.displayMode)) {
    merged.displayMode = src.displayMode;
  }
  if (OVERLAY_THEMES.includes(src.overlayTheme)) {
    merged.overlayTheme = src.overlayTheme;
  }
  for (const key of AUDIO_KEYS) {
    const source = normalizeAudioSource(src[key]);
    if (source) merged[key] = source;
  }
  for (const key of ["fontColor", "meetingFontColor", "outlineColor", "meetingOutlineColor"]) {
    const color = src[key];
    if (color === "" && (key === "fontColor" || key === "meetingFontColor")) merged[key] = "";
    else if (typeof color === "string" && /^#[\da-f]{6}$/i.test(color)) merged[key] = color.toUpperCase();
  }
  for (const key of ["outlineWidth", "meetingOutlineWidth"]) {
    if (Number.isFinite(src[key])) merged[key] = Math.round(Math.max(0, Math.min(4, src[key])) * 2) / 2;
  }
  if (FONT_FAMILIES.includes(src.fontFamily)) {
    merged.fontFamily = src.fontFamily;
  }
  if (DISPLAY_MODES.includes(src.meetingDisplayMode)) merged.meetingDisplayMode = src.meetingDisplayMode;
  if (OVERLAY_THEMES.includes(src.meetingTheme)) merged.meetingTheme = src.meetingTheme;
  if (FONT_FAMILIES.includes(src.meetingFontFamily)) merged.meetingFontFamily = src.meetingFontFamily;
  for (const [key, min, max] of [
    ["meetingWidth", 320, 1200], ["meetingHeight", 220, 960], ["meetingOpacity", 0, 100],
    ["meetingFontSize", 12, 32], ["meetingX", -20000, 20000], ["meetingY", -20000, 20000]
  ]) {
    if (typeof src[key] === "number") merged[key] = clampInt(src[key], min, max, merged[key]);
  }
  if (src.dshThemeMode === "system" || src.dshThemeMode === "dark" || src.dshThemeMode === "light") {
    merged.dshThemeMode = src.dshThemeMode;
  }

  if (src.draftIntervalMs !== undefined) {
    merged.draftIntervalMs = clampInt(src.draftIntervalMs, 300, 3000, merged.draftIntervalMs);
  }
  if (src.pauseCommitMs !== undefined) {
    merged.pauseCommitMs = clampInt(src.pauseCommitMs, 500, 5000, merged.pauseCommitMs);
  }
  if (src.contextLines !== undefined) {
    merged.contextLines = clampInt(src.contextLines, 0, 8, merged.contextLines);
  }
  if (typeof src.customPrompt === "string") {
    merged.customPrompt = src.customPrompt.replace(/\r\n/g, "\n").slice(0, 600).trim();
  }

  if (src.fontSize !== undefined) {
    merged.fontSize = clampInt(src.fontSize, 13, 42, merged.fontSize);
  }
  if (src.secondaryFontScale !== undefined) {
    const sc = Number(src.secondaryFontScale);
    if (Number.isFinite(sc) && sc >= 0.55 && sc <= 1.0) {
      merged.secondaryFontScale = Math.round(sc * 100) / 100;
    }
  }
  if (Number.isFinite(src.opacity)) {
    merged.opacity = clampInt(src.opacity, 0, 100, merged.opacity);
  }
  if (src.overlayWidth !== undefined) {
    merged.overlayWidth = clampInt(src.overlayWidth, 420, 1600, merged.overlayWidth);
  }
  if (src.maxLines !== undefined) {
    merged.maxLines = clampInt(src.maxLines, 1, 4, merged.maxLines);
  }
  if (Number.isFinite(src.orbSize)) merged.orbSize = clampInt(src.orbSize, 36, 80, merged.orbSize);
  if (src.orbOpacity !== undefined) merged.orbOpacity = clampInt(src.orbOpacity, 20, 100, merged.orbOpacity);
  if (["", "left", "right", "top", "bottom"].includes(src.orbEdge)) merged.orbEdge = src.orbEdge;
  else if (Number.isFinite(src.orbX) || Number.isFinite(src.orbY)) merged.orbEdge = "";
  for (const key of ["orbX", "orbY"]) {
    if (Number.isFinite(src[key])) merged[key] = clampInt(src[key], -50000, 50000, merged[key]);
  }
  if (src.overlayX !== undefined) {
    const x = Number(src.overlayX);
    if (Number.isFinite(x) && x >= -20000 && x <= 20000) merged.overlayX = Math.round(x);
  }
  if (src.overlayY !== undefined) {
    const y = Number(src.overlayY);
    if (Number.isFinite(y) && y >= -20000 && y <= 20000) merged.overlayY = Math.round(y);
  }
  if (src.maxHistoryEntries !== undefined) {
    merged.maxHistoryEntries = clampInt(src.maxHistoryEntries, 50, 2000, merged.maxHistoryEntries);
  }

  return merged;
}

export function loadSettings() {
  const filePath = getSettingsFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid settings object");
      const settings = sanitizeSettings(raw);
      // Older profiles omit these keys. An explicitly damaged choice must be reselected.
      for (const key of AUDIO_KEYS) {
        if (Object.hasOwn(raw, key) && !normalizeAudioSource(raw[key])) settings[key] = "";
      }
      return settings;
    }
  } catch {
    // A broken file cannot establish consent to listen to the system mix.
    return { ...DEFAULT_SETTINGS, captionAudioSource: "", meetingAudioSource: "" };
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(nextInput, current = loadSettings()) {
  const next = sanitizeSettings(nextInput, current);
  const dir = getRuntimeDir();
  fs.mkdirSync(dir, { recursive: true });
  const filePath = getSettingsFilePath();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2) + "\n", "utf8");
    fs.renameSync(tmpPath, filePath);
  } finally {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // ignore cleanup error
    }
  }
  return next;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function pad3(n) {
  return String(n).padStart(3, "0");
}

export function formatSrtTimestamp(ms) {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3600000);
  const mins = Math.floor((safe % 3600000) / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const millis = safe % 1000;
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)},${pad3(millis)}`;
}

export function formatClockTime(ts) {
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function srtCueStarts(list) {
  const origin = list[0].startedAt ?? list[0].createdAt ?? 0;
  const starts = list.map((item) => Math.max(0, (item.startedAt ?? item.createdAt ?? origin) - origin));
  for (let i = 0; i < starts.length;) {
    let next = i + 1;
    while (next < starts.length && starts[next] <= starts[i]) next++;
    // UIA can deliver several sentences in one frame. Fit them before the
    // next observed start without moving that next cue forward by 800 ms each.
    const spacing = next < starts.length ? Math.floor((starts[next] - starts[i]) / (next - i)) : 840;
    for (let j = i + 1; j < next; j++) {
      starts[j] = starts[i] + (j - i) * Math.max(2, Math.min(840, spacing));
    }
    i = next;
  }
  return starts;
}

function finishedTranslation(item) {
  const text = (item.translatedText || "").trim();
  return item.pending || item.error || text === item.sourceText.trim() ? "" : text;
}

export function exportHistoryText(entries, format = "srt") {
  const list = Array.isArray(entries) ? entries.filter((e) => e && e.sourceText) : [];
  if (list.length === 0) return "";

  if (format === "srt") {
    const starts = srtCueStarts(list);
    let prevEndRel = -1;
    return list
      .map((item, idx) => {
        const startRel = Math.max(prevEndRel + 1, starts[idx]);
        let endRel = startRel + 3200;
        if (idx + 1 < starts.length) {
          const gap = starts[idx + 1] - startRel;
          const margin = Math.min(80, Math.ceil(gap / 10));
          endRel = startRel + Math.max(1, Math.min(8000, gap - margin));
        }
        prevEndRel = endRel;
        const lines = [String(idx + 1), `${formatSrtTimestamp(startRel)} --> ${formatSrtTimestamp(endRel)}`];
        const translated = finishedTranslation(item);
        if (translated) lines.push(translated);
        lines.push(item.sourceText.trim());
        return lines.join("\n");
      })
      .join("\n\n") + "\n";
  }

  if (format === "md") {
    const header = `# 听译助手 · 实时字幕记录 (${new Date().toLocaleString()})\n\n`;
    const body = list
      .map((item) => {
        const time = formatClockTime(item.createdAt || Date.now());
        const translated = finishedTranslation(item);
        if (translated) {
          return `- **[${time}]** ${translated}\n  > ${item.sourceText.trim()}`;
        }
        return `- **[${time}]** ${item.sourceText.trim()}`;
      })
      .join("\n\n");
    return header + body + "\n";
  }

  // plain txt
  return (
    list
      .map((item) => {
        const time = formatClockTime(item.createdAt || Date.now());
      const translated = finishedTranslation(item);
      if (translated) {
        return `[${time}] ${translated}\n       ${item.sourceText.trim()}`;
        }
        return `[${time}] ${item.sourceText.trim()}`;
      })
      .join("\n\n") + "\n"
  );
}
