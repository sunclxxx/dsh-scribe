/**
 * DSH Scribe host plugin
 *
 * - Bridges Windows 11 Live Captions (`LiveCaptions.exe`) to a sleek layered desktop bilingual overlay
 * - Discovers and streams translations across ALL models registered inside DSH (`ctx.llm`)
 * - Keeps all settings & real-time transcript stream/export inside DSH's native Settings UI
 */

import crypto from "node:crypto";
import {
  API_PREFIX,
  PLUGIN_NAME,
  SUPPORTED_LANGUAGES,
  exportHistoryText,
  loadSettings,
  sanitizeSettings,
  saveSettings
} from "./defaults.js";
import { CaptionSegmenter } from "./segmenter.js";
import { SCENES, continuationPlan, joinContinuation, replaceTerms, stableRevision } from "./scenes.js";
import { SpeedTest } from "./benchmarks.js";
import { MeetingBook } from "./meetings.js";
import { MeetingWatcher, SpeakerSession, speakerInstalled } from "./meeting-runtime.js";
import {
  DshSubtitleTranslator,
  discoverDshModels,
  readDefaultSelection,
  resolveTranslationRoute
} from "./translator.js";
import {
  NativeOverlayController,
  ensureOverlayExecutable,
  getRuntimeStatus
} from "./runtime-builder.js";

export const name = PLUGIN_NAME;

function writeJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let tooLarge = false;
    let size = 0;
    const chunks = [];
    const maxDrainBytes = maxBytes * 16;

    const finishResolve = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const finishReject = (err, status = 400) => {
      if (settled) return;
      settled = true;
      if (err && typeof err === "object" && !err.status) {
        err.status = status;
      }
      reject(err);
    };

    req.on("data", (chunk) => {
      size += chunk.length;
      if (tooLarge) {
        if (size > maxDrainBytes) {
          req.destroy?.();
        }
        return;
      }
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        const err = new Error("Payload Too Large");
        err.status = 413;
        finishReject(err, 413);
        return;
      }
      if (settled) return;
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled || tooLarge) return;
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        if (!raw) {
          finishResolve({});
          return;
        }
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          finishReject(new Error("Request body must be a JSON object"), 400);
          return;
        }
        finishResolve(parsed);
      } catch {
        finishReject(new Error("Invalid JSON body"), 400);
      }
    });
    req.on("error", (err) => finishReject(err, 400));
  });
}

function normalizeHostname(hostname) {
  return String(hostname || "")
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
}

function isLoopbackHost(hostname) {
  const h = normalizeHostname(hostname);
  return h === "127.0.0.1" || h === "localhost" || h === "::1";
}

function normalizePort(urlObj) {
  if (urlObj.port) return urlObj.port;
  return urlObj.protocol === "https:" ? "443" : "80";
}

function isValidSameOrigin(req) {
  if (req.method !== "POST") return true;
  const rawOrigin = req.headers?.origin;
  if (rawOrigin === undefined) return true;
  const originStr = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  if (typeof originStr !== "string") return false;
  const trimmedOrigin = originStr.trim();
  if (!trimmedOrigin || trimmedOrigin.toLowerCase() === "null") return false;

  const rawHost = req.headers?.host;
  const hostStr = Array.isArray(rawHost) ? rawHost[0] : rawHost;
  if (typeof hostStr !== "string" || !hostStr.trim() || /[\/?#@\s]/.test(hostStr.trim())) {
    return false;
  }

  try {
    const originUrl = new URL(trimmedOrigin);
    if (
      (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") ||
      originUrl.username ||
      originUrl.password ||
      originUrl.pathname !== "/" ||
      originUrl.search ||
      originUrl.hash
    ) {
      return false;
    }
    const hostUrl = new URL(`${originUrl.protocol}//${hostStr.trim()}`);
    if (
      hostUrl.username ||
      hostUrl.password ||
      hostUrl.pathname !== "/" ||
      hostUrl.search ||
      hostUrl.hash
    ) {
      return false;
    }
    if (normalizePort(originUrl) !== normalizePort(hostUrl)) {
      return false;
    }
    const originHost = normalizeHostname(originUrl.hostname);
    const reqHost = normalizeHostname(hostUrl.hostname);
    if (originHost === reqHost) return true;
    return isLoopbackHost(originHost) && isLoopbackHost(reqHost);
  } catch {
    return false;
  }
}

export function apply(ctx) {
  let settings = loadSettings();
  const segmenter = new CaptionSegmenter();
  const translator = new DshSubtitleTranslator(ctx);
  const overlay = new NativeOverlayController();
  let meetingOnly = false;
  // A boundary also separates translation context and visibility after a meeting.
  const sessions = new WeakMap();
  let session = 0;

  /** @type {Array<{ id: string, seq: number, sourceText: string, translatedText: string, pending: boolean, error?: string, modelLabel?: string, latencyMs?: number, startedAt: number, createdAt: number }>} */
  const history = [];
  // Keep each meeting out of the ordinary caption feed, history limit and export.
  // Queued translations retain access to their own context until they finish.
  const meetingSeries = new WeakMap();
  let currentSeries = history;

  /** @type {{ sourceText: string, translatedText: string, pending: boolean, startedAt: number, updatedAt: number } | null} */
  let liveItem = null;

  let cachedCatalog = {
    available: false,
    providers: [],
    flatModels: [],
    defaultSelection: null
  };

  let activeDraft = null;
  let completedDraft = null;
  let clauseAnchor = null;
  let lastDraftAttempt = "";
  let lastDraftAt = 0;
  let silenceTimer = null;
  let disposed = false;
  let acceptingCaptions = false;
  let catalogTask = null;
  let catalogDirty = true;
  let catalogCheckedAt = 0;

  let historyEpoch = 0;
  const retryWithNewSettings = Symbol("translation settings changed");
  // The ordered worker drains every sentence. In live-priority mode a second
  // worker takes the newest waiting sentence while the first catches up.
  const runningTranslations = new Map();
  const translationQueue = [];
  let drainScheduled = false;
  let stateTransitionPromise = Promise.resolve();
  let bootTimer;

  function withStateTransitionLock(fn) {
    const next = stateTransitionPromise.then(fn, fn);
    stateTransitionPromise = next.catch(() => {});
    return next;
  }

  /** @type {Map<import("node:http").ServerResponse, () => void>} */
  const sseClients = new Map();
  const speedTest = new SpeedTest(ctx, (state) => { if (!disposed) broadcastSse("speed", state); });
  let wasRecording = false;
  const speakers = new SpeakerSession(({ end }) => {
    if (!meetings.active || disposed) return;
    for (const entry of meetings.recent) {
      if (!entry.speakerId && end - entry.createdAt < 4000) {
        meetings.attribute(entry, speakers.timeline.identify(entry.startedAt, entry.createdAt));
      }
    }
    pushOverlayRender();
  }, meetingRuntimeChanged);
  const watcher = new MeetingWatcher(() => {
    if (disposed || meetings.active || !settings.backgroundEnabled || !settings.meetingPrompts) return;
    void startMeeting("腾讯会议", true).catch(reportMeetingError);
  }, meetingRuntimeChanged, action => {
    if (disposed || !settings.backgroundEnabled) return;
    if (action === "start_meeting" && !meetings.active) void startMeeting().catch(reportMeetingError);
    if (action === "end_meeting" && meetings.active) void stopMeeting(meetings.active.id).catch(reportMeetingError);
    if ((action === "show" || action === "hide") && !meetings.active)
      void setRunningState(action === "show").catch(reportMeetingError);
    if (action === "quit" && !meetings.active) void setDesktopEnabled(false).catch(reportMeetingError);
    if (action === "monitor_on" || action === "monitor_off") {
      try { applySettingsPatch({ meetingPrompts: action === "monitor_on" }); }
      catch (err) { reportMeetingError(err); }
    }
  });

  function meetingState() {
    return { ...meetings.state(), speakerReady: speakerInstalled(), speakerStatus: speakers.status,
      watchStatus: watcher.status, standalone: meetingOnly };
  }

  function meetingRuntimeChanged() {
    if (disposed) return;
    broadcastSse("meeting", meetingState());
    broadcastSse("status", getLiveStatusSummary());
    pushOverlayRender();
  }

  function reportMeetingError(err) {
    if (disposed) return;
    meetings.error = err.message || "会议记录启动失败";
    meetings.changed();
  }

  function updateTray() {
    watcher.update(!!meetings.active, settings, overlay.isRunning && !meetingOnly && !meetings.active);
  }

  function syncWatcher() {
    if (disposed) return;
    updateTray();
    return settings.backgroundEnabled ? watcher.start() : watcher.stop();
  }

  const meetings = new MeetingBook(ctx, (state) => {
    if (disposed) return;
    if (wasRecording !== Boolean(state.active)) {
      wasRecording = Boolean(state.active);
      session++;
      currentSeries = wasRecording ? [] : history;
      clauseAnchor = null;
      completedDraft = null;
      if (state.active) speakers.start(settings.speakerRecognition);
      else speakers.stop();
      updateTray();
      if (!wasRecording && meetingOnly && acceptingCaptions) {
        // Storage failures can also close the book, independently of the Stop button.
        acceptingCaptions = false;
        void withStateTransitionLock(closeStandalone).catch(reportMeetingError);
      }
      pushOverlayRender(true);
    }
    broadcastSse("meeting", meetingState());
  });

  function extraState() {
    return {
      scenes: SCENES.map(({ prompt, ...scene }) => scene),
      speed: speedTest.state,
      meeting: meetingState()
    };
  }

  function broadcastSse(eventType, payload) {
    if (sseClients.size === 0) return;
    const frame = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const [res, cleanup] of [...sseClients.entries()]) {
      try {
        if (res.writableLength > 256 * 1024) {
          cleanup();
          res.destroy();
          continue;
        }
        res.write(frame);
      } catch {
        cleanup();
      }
    }
  }

  function buildOverlayRenderItems() {
    const maxRecent = meetings.active ? 12 : Math.max(1, settings.maxLines);
    const items = [];
    const recentCount = liveItem ? Math.max(0, maxRecent - 1) : maxRecent;
    const source = meetings.active ? meetings.recent : history;
    const recentSlice = recentCount > 0 ? source.slice(-recentCount).filter(row => sessions.get(row) === session) : [];
    for (const entry of recentSlice) {
      items.push({
        speaker: entry.speakerId ? "说话人 " + entry.speakerId : "",
        sourceText: entry.sourceText,
        translatedText: settings.translationEnabled ? entry.translatedText || "" : "",
        pending: Boolean(settings.translationEnabled && entry.pending),
        isLive: false,
        error: entry.error ? String(entry.error) : ""
      });
    }
    if (liveItem && liveItem.sourceText) {
      const number = speakers.timeline.identify(liveItem.startedAt, liveItem.updatedAt);
      items.push({
        speaker: number ? "说话人 " + number : "",
        sourceText: liveItem.sourceText,
        translatedText: settings.translationEnabled ? liveItem.translatedText || "" : "",
        pending: Boolean(settings.translationEnabled && liveItem.pending),
        isLive: true
      });
    }
    return items;
  }

  let renderThrottleTimer = null;
  function pushOverlayRender(immediate = false) {
    if (!overlay.isRunning) return;
    const flush = () => {
      renderThrottleTimer = null;
      const active = meetings.active;
      if (disposed || !overlay.isRunning || (meetingOnly && !active)) return;
      const hint = overlay.bridgeDetail || (active ? "等待会议发言…" : "听译助手 · 正在聆听系统音频…");
      const label = { ready: "本机区分说话人", loading: "正在加载说话人模型", missing: "说话人模型未安装",
        unavailable: "系统音频不可用 · 仅记录文字", off: "说话人区分已关" }[speakers.status];
      const meta = active ? { title: active.title, startedAt: active.startedAt, badge: `${active.count} 句  ·  ${label}` } : {};
      overlay.sendRender(buildOverlayRenderItems(), hint, Boolean(active), meta);
    };
    if (immediate) {
      if (renderThrottleTimer) {
        clearTimeout(renderThrottleTimer);
        renderThrottleTimer = null;
      }
      flush();
      return;
    }
    if (!renderThrottleTimer) {
      renderThrottleTimer = setTimeout(flush, 80);
      renderThrottleTimer.unref?.();
    }
  }

  let sseThrottleTimer = null;
  function broadcastLiveDelta(immediate = false) {
    if (sseClients.size === 0 || meetings.active) return;
    if (immediate) {
      if (sseThrottleTimer) clearTimeout(sseThrottleTimer);
      sseThrottleTimer = null;
      broadcastSse("live", { live: meetings.active ? null : liveItem });
      return;
    }
    if (sseThrottleTimer) return;
    sseThrottleTimer = setTimeout(() => {
      sseThrottleTimer = null;
      broadcastSse("live", { live: meetings.active ? null : liveItem });
    }, 90);
    sseThrottleTimer.unref?.();
  }

  function broadcastEntryUpdate(entry) {
    if (sseClients.size === 0) return;
    if (meetingSeries.has(entry) || (history.length > 120 && history.indexOf(entry) < history.length - 120)) {
      if (!entry.pending) broadcastSse("status", getLiveStatusSummary());
      return;
    }
    broadcastSse("entry", { entry, status: getLiveStatusSummary() });
  }

  function broadcastTranscriptSnapshot() {
    if (!sseClients.size) return;
    if (meetings.active) {
      broadcastSse("status", getLiveStatusSummary());
      return;
    }
    broadcastSse("transcript", {
      history: history.slice(-120),
      live: liveItem,
      status: getLiveStatusSummary()
    });
  }

  function getLiveStatusSummary() {
    const activeRoute = resolveTranslationRoute(settings, cachedCatalog);
    const backgroundRunning = watcher.status === "ready" || watcher.status === "starting";
    const captionsVisible = overlay.isRunning && !meetingOnly && !meetings.active;
    return {
      // Running represents the desktop plugin switch, independent of the caption bar.
      running: backgroundRunning || overlay.isRunning,
      backgroundRunning,
      captionsVisible,
      mode: meetings.active ? "meeting" : captionsVisible ? "captions" : backgroundRunning ? "background" : "off",
      monitoring: watcher.status === "ready" && settings.meetingPrompts,
      bridgeState: overlay.bridgeState,
      bridgeDetail: overlay.bridgeDetail,
      activeRoute,
      queuedTranslations: translationQueue.length,
      activeTranslations: runningTranslations.size,
      lastFirstTextMs: translator.lastFirstTextMs,
      lastLatencyMs: translator.lastLatencyMs,
      lastError: translator.lastError
    };
  }

  function sameDefaultModel(catalog = cachedCatalog) {
    return JSON.stringify(readDefaultSelection(ctx)) === JSON.stringify(catalog.defaultSelection);
  }

  function refreshCatalog(force = false) {
    if (disposed) return Promise.resolve(cachedCatalog);
    if (catalogTask) return catalogTask;
    if (!force && !catalogDirty && Date.now() - catalogCheckedAt < 30000 && sameDefaultModel()) {
      return Promise.resolve(cachedCatalog);
    }
    catalogTask = (async () => {
      do {
        catalogDirty = false;
        const catalog = await discoverDshModels(ctx, settings);
        if (disposed) break;
        // DSH may change its selection while an unrelated provider is listing.
        if (!sameDefaultModel(catalog)) catalogDirty = true;
        if (catalogDirty) continue;
        cachedCatalog = catalog;
        catalogCheckedAt = Date.now();
        const activeRoute = resolveTranslationRoute(settings, catalog);
        if (overlay.isRunning) overlay.sendCatalog(catalog, SUPPORTED_LANGUAGES, activeRoute);
        broadcastSse("catalog", { catalog, activeRoute });
      } while (catalogDirty);
      return cachedCatalog;
    })().catch(() => cachedCatalog).finally(() => { catalogTask = null; });
    return catalogTask;
  }

  function invalidateCatalog() {
    catalogDirty = true;
    catalogCheckedAt = 0;
    completedDraft = null;
    clauseAnchor = null;
    translator.cache.clear();
    return refreshCatalog();
  }

  async function requestTranslation(sourceText, contextItems, signal, onDelta, anchor) {
    const catalogRequest = refreshCatalog();
    const manual = settings.modelMode === "manual" && settings.provider && settings.model;
    const canStart = manual
      ? !cachedCatalog.available || cachedCatalog.providers.some((p) => p.id === settings.provider)
      : !catalogTask || (catalogCheckedAt > 0 && sameDefaultModel() && resolveTranslationRoute(settings, cachedCatalog));
    // An exact DSH route can prepare the call even if another provider is
    // still listing its models. Auto can reuse a valid selection during a
    // routine refresh, but waits on startup, a default change or invalidation.
    let catalog = cachedCatalog;
    if (!canStart) {
      signal.throwIfAborted();
      let onAbort;
      const cancelled = new Promise((resolve) => {
        onAbort = () => resolve(null);
        signal.addEventListener("abort", onAbort, { once: true });
      });
      try {
        catalog = await Promise.race([catalogRequest, cancelled]);
      } finally {
        signal.removeEventListener("abort", onAbort);
      }
    }
    signal.throwIfAborted();
    const selected = anchor && resolveTranslationRoute(settings, catalog);
    const reusable = selected && anchor.provider === selected.provider && anchor.model === selected.model;
    // Windows often sends the final period in a frame of its own. Keep a
    // completed translation for that edit, but retranslate a new question.
    if (reusable && settings.incrementalTranslation && /[.。]$/.test(sourceText) &&
        sourceText.slice(0, -1).trimEnd() === anchor.text && /[\p{L}\p{N}]$/u.test(anchor.text)) {
      const mark = /^(zh|ja)/.test(settings.targetLanguage) ? "。" : ".";
      const text = /[.。?!？！…]$/u.test(anchor.translation) ? anchor.translation : anchor.translation + mark;
      onDelta(text);
      return { text, route: selected, latencyMs: 0, firstTextMs: 0, cached: true, reusedChars: anchor.text.length };
    }
    const plan = reusable ? continuationPlan(sourceText, anchor, settings) : null;
    if (plan) {
      const result = await translator.translateStream({
        sourceText: plan.fragment, contextItems, settings, catalog, signal, continuation: plan,
        onDelta: (text) => onDelta(joinContinuation(plan, text))
      });
      return { ...result, text: joinContinuation(plan, result.text), reusedChars: plan.sourcePrefix.length };
    }
    return translator.translateStream({ sourceText, settings, catalog, contextItems, signal, onDelta });
  }

  function applySettingsPatch(patch, { pushConfigBack = true } = {}) {
    const prevSettings = settings;
    const prevHide = settings.hideSystemCaptions;
    const candidate = sanitizeSettings(patch, prevSettings);

    const routeChanged =
      candidate.modelMode !== prevSettings.modelMode ||
      candidate.provider !== prevSettings.provider ||
      candidate.model !== prevSettings.model;
    if (routeChanged) {
      const targetRoute = resolveTranslationRoute(candidate, cachedCatalog);
      const efforts = targetRoute?.reasoning?.efforts;
      if (Array.isArray(efforts) && efforts.length > 0) {
        const effPref = String(candidate.reasoningEffort || "auto").trim();
        if (
          effPref &&
          effPref !== "auto" &&
          effPref !== "default" &&
          !efforts.some((e) => e.id.toLowerCase() === effPref.toLowerCase())
        ) {
          candidate.reasoningEffort = "auto";
        }
      }
    }

    settings = saveSettings(candidate, prevSettings);
    if (settings.maxHistoryEntries < prevSettings.maxHistoryEntries) {
      trimHistory();
      if (meetings.active) trimHistory(currentSeries);
      broadcastTranscriptSnapshot();
    }

    const requestKeys = [
      "modelMode",
      "provider",
      "model",
      "reasoningEffort",
      "sourceLanguage",
      "targetLanguage",
      "contextLines",
      "customPrompt",
      "scene",
      "incrementalTranslation"
    ];
    const requestChanged = requestKeys.some((k) => settings[k] !== prevSettings[k]) ||
      JSON.stringify(settings.glossary) !== JSON.stringify(prevSettings.glossary);
    if (requestChanged || settings.translationEnabled !== prevSettings.translationEnabled ||
        settings.translateLiveDraft !== prevSettings.translateLiveDraft) {
      cancelDraftTranslation();
      completedDraft = null;
      clauseAnchor = null;
      lastDraftAttempt = "";
      lastDraftAt = 0;
      if (liveItem) {
        liveItem.pending = false;
        liveItem.translatedText = "";
        delete liveItem.firstVisibleMs;
      }
      if (!settings.translationEnabled) cancelCommittedTranslations();
      else if (requestChanged) {
        for (const entry of meetings.active ? history.concat(currentSeries) : history) {
          if (entry.pending) {
            entry.translatedText = "";
            delete entry.firstVisibleMs;
          }
        }
        for (const task of translationQueue) {
          task.draft?.controller.abort();
          task.draft = null;
          task.anchor = null;
        }
        for (const task of runningTranslations.values()) {
          task.controller.abort(retryWithNewSettings);
        }
      }
      broadcastTranscriptSnapshot();
    }
    if (requestChanged) {
      translator.cache.clear();
      translator.lastFirstTextMs = null;
      translator.lastLatencyMs = 0;
      translator.lastError = "";
    }
    if (routeChanged && !resolveTranslationRoute(settings, cachedCatalog)?.reasoning) {
      void invalidateCatalog();
    }
    if (settings.prioritizeLive && !prevSettings.prioritizeLive) scheduleTranslationDrain();
    if (liveItem) {
      maybeScheduleLiveDraft();
      scheduleSilenceCheck();
    }

    if (settings.speakerRecognition !== prevSettings.speakerRecognition && meetings.active) {
      speakers.start(settings.speakerRecognition);
      meetingRuntimeChanged();
    }
    if (settings.backgroundEnabled !== prevSettings.backgroundEnabled) void syncWatcher();
    else if (settings.meetingPrompts !== prevSettings.meetingPrompts || settings.translationEnabled !== prevSettings.translationEnabled ||
        settings.speakerRecognition !== prevSettings.speakerRecognition || settings.dshThemeMode !== prevSettings.dshThemeMode) updateTray();
    if (!settings.autoStartOnBoot || !settings.backgroundEnabled) clearTimeout(bootTimer);
    if (overlay.isRunning) {
      if (pushConfigBack) {
        overlay.sendConfig(settings);
      }
      if (!meetingOnly && (routeChanged || settings.reasoningEffort !== prevSettings.reasoningEffort)) {
        overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
      }
      if (prevHide && !settings.hideSystemCaptions) {
        overlay.sendAction("reveal-system-captions");
      } else if (!prevHide && settings.hideSystemCaptions) {
        overlay.sendAction("hide-system-captions");
      }
      pushOverlayRender(true);
    }

    broadcastSse("settings", { settings });
    broadcastSse("status", getLiveStatusSummary());
    return settings;
  }

  function cancelDraftTranslation() {
    activeDraft?.controller.abort();
    activeDraft = null;
    if (liveItem) liveItem.pending = false;
  }

  function cancelCommittedTranslations() {
    historyEpoch += 1;
    for (const entry of meetings.active ? history.concat(currentSeries) : history) {
      if (entry.pending) {
        entry.pending = false;
        entry.translatedText = "";
      }
    }
    while (translationQueue.length > 0) {
      const task = translationQueue.shift();
      task.draft?.controller.abort();
      task.resolve();
    }
    for (const task of runningTranslations.values()) task.controller.abort();
  }

  function enqueueCommittedTranslation(entry, draft = null, anchor = null) {
    if (activeDraft) cancelDraftTranslation();
    const epoch = historyEpoch;
    return new Promise((resolve) => {
      translationQueue.push({ entry, epoch, queuedAt: Date.now(), resolve, draft, anchor });
      scheduleTranslationDrain();
    });
  }

  function trimHistory(series = history, limit = settings.maxHistoryEntries) {
    const excess = series.length - limit;
    if (excess <= 0) return;
    const removed = new Set(series.splice(0, excess));
    for (const task of runningTranslations.values()) {
      if (removed.has(task.entry)) task.controller.abort();
    }
    for (const e of removed) {
      if (e.pending) {
        e.pending = false;
        e.translatedText = "";
      }
    }
    for (let i = translationQueue.length - 1; i >= 0; i--) {
      if (removed.has(translationQueue[i].entry)) {
        const [task] = translationQueue.splice(i, 1);
        task.draft?.controller.abort();
        task.resolve();
      }
    }
  }

  function scheduleTranslationDrain() {
    if (drainScheduled || disposed || !translationQueue.length) return;
    // Queue a whole UIA snapshot before choosing its latest sentence.
    drainScheduled = true;
    queueMicrotask(() => {
      drainScheduled = false;
      while (translationQueue.length > 0) {
        if (!settings.prioritizeLive && runningTranslations.size) break;
        const ordered = !runningTranslations.has("ordered");
        if (!ordered && runningTranslations.has("latest")) break;
        const slot = ordered ? "ordered" : "latest";
        const task = ordered ? translationQueue.shift() : translationQueue.pop();
        runningTranslations.set(slot, task);
        void runTranslationTask(slot, task);
      }
    });
  }

  async function runTranslationTask(slot, task) {
    const { entry, epoch } = task;
    entry.queueWaitMs = Date.now() - task.queuedAt;
    try {
      while (!disposed && epoch === historyEpoch && settings.translationEnabled && (meetingSeries.get(entry) || history).includes(entry)) {
        task.controller = task.draft?.controller ?? new AbortController();
        await translateCommittedEntry(task);
        if (task.controller.signal.reason !== retryWithNewSettings) break;
        task.draft = null;
        task.anchor = null;
      }
    } finally {
      runningTranslations.delete(slot);
      task.resolve();
      scheduleTranslationDrain();
      if (!disposed && epoch === historyEpoch && !runningTranslations.size && !translationQueue.length) {
        maybeScheduleLiveDraft();
        scheduleSilenceCheck();
        broadcastSse("status", getLiveStatusSummary());
      }
    }
  }

  function finishTranslation(entry, res) {
    entry.translatedText = res.text || entry.translatedText;
    entry.firstVisibleMs ??= Math.max(0, Date.now() - entry.startedAt);
    entry.pending = false;
    entry.error = "";
    entry.latencyMs = res.latencyMs;
    entry.firstTextMs = res.firstTextMs;
    entry.cached = res.cached;
    entry.reusedChars = res.reusedChars || 0;
    entry.targetLanguage = settings.targetLanguage;
    if (res.route) {
      const effTag = res.reasoningEffort ? ` [${res.reasoningEffort}]` : "";
      entry.modelLabel = `${res.route.providerName} · ${res.route.modelName}${effTag}`;
    }
  }

  async function translateCommittedEntry({ entry, epoch, controller, draft, anchor }) {
    const series = meetingSeries.get(entry) || history;
    const idx = series.indexOf(entry);
    const priorContext = idx > 0 ? series.slice(Math.max(0, idx - settings.contextLines), idx)
      .filter(row => sessions.get(row) === sessions.get(entry)) : [];

    entry.pending = true;
    entry.error = "";
    pushOverlayRender();
    broadcastEntryUpdate(entry);

    const { signal } = controller;
    let deltaTimer = null;
    const onDelta = (partial) => {
      if (signal.aborted) return;
      const first = entry.firstVisibleMs == null;
      entry.firstVisibleMs ??= Math.max(0, Date.now() - entry.startedAt);
      entry.translatedText = partial;
      pushOverlayRender(first);
      if (first) {
        broadcastEntryUpdate(entry);
        return;
      }
      if (sseClients.size && !deltaTimer) {
        deltaTimer = setTimeout(() => {
          deltaTimer = null;
          if (!signal.aborted) broadcastEntryUpdate(entry);
        }, 80);
        deltaTimer.unref?.();
      }
    };
    try {
      if (draft) draft.onDelta = onDelta;
      const res = await (draft?.promise ?? requestTranslation(entry.sourceText, priorContext, signal, onDelta, anchor));
      if (signal.aborted || disposed || epoch !== historyEpoch) return;
      finishTranslation(entry, res);
      meetings.translated(entry);
      pushOverlayRender(true);
      broadcastEntryUpdate(entry);
    } catch (err) {
      if (signal.aborted || disposed || epoch !== historyEpoch) return;
      entry.pending = false;
      entry.error = err instanceof Error ? err.message : String(err);
      translator.lastError = entry.error;
      pushOverlayRender(true);
      broadcastEntryUpdate(entry);
    } finally {
      if (deltaTimer) clearTimeout(deltaTimer);
    }
  }

  function nextDraftAt() {
    if (!liveItem || !settings.translationEnabled || !settings.translateLiveDraft ||
        activeDraft || runningTranslations.size || translationQueue.length) return Infinity;
    const text = liveItem.sourceText;
    if (text === lastDraftAttempt || !/[\p{L}\p{N}]/u.test(text)) return Infinity;
    const complete = /[.?!。？！…]["')\]”’」』）]*$/.test(text);
    if (!complete && [...text].length < 2) return Infinity;
    const smallEdit = settings.incrementalTranslation && lastDraftAttempt && text.startsWith(lastDraftAttempt)
      && text.length - lastDraftAttempt.length < 4 && !/[,，:：;；]$/.test(text);
    const stableAt = complete || (text.length >= 6 && !smallEdit) ? 0 : liveItem.updatedAt + 300;
    return Math.max(stableAt, lastDraftAt + settings.draftIntervalMs);
  }

  function maybeScheduleLiveDraft() {
    const now = Date.now();
    if (disposed || !liveItem || now < nextDraftAt() || now - liveItem.updatedAt >= settings.pauseCommitMs) return;

    lastDraftAt = now;
    const text = liveItem.sourceText;
    lastDraftAttempt = text;
    const previousTranslation = settings.incrementalTranslation ? liveItem.translatedText : "";
    const draft = {
      text,
      controller: new AbortController(),
      previous: currentSeries.at(-1),
      onDelta(partial) {
        if (activeDraft !== draft || !liveItem) return;
        const first = liveItem.firstVisibleMs == null;
        liveItem.firstVisibleMs ??= Math.max(0, Date.now() - liveItem.startedAt);
        liveItem.translatedText = stableRevision(previousTranslation, partial);
        pushOverlayRender(first);
        broadcastLiveDelta(first);
      }
    };
    completedDraft = null;
    activeDraft = draft;
    liveItem.pending = true;
    const context = settings.contextLines ? currentSeries.slice(-settings.contextLines).filter(row => sessions.get(row) === session) : [];
    draft.promise = requestTranslation(text, context, draft.controller.signal, (partial) => draft.onDelta(partial), clauseAnchor);
    function finishDraft(result) {
      if (activeDraft !== draft || !liveItem) return;
      activeDraft = null;
      liveItem.pending = false;
      liveItem.translatedText = result?.text || previousTranslation;
      completedDraft = result ? { text, result, previous: draft.previous } : null;
      if (result && settings.incrementalTranslation && result.route) {
        const next = { text, translation: result.text, provider: result.route.provider, model: result.route.model };
        // Keep the last stable boundary when only its trailing words change.
        if (!result.reusedChars || /[,，;；:：、]$/u.test(text)) clauseAnchor = next;
      }
      pushOverlayRender(true);
      broadcastLiveDelta();
      scheduleSilenceCheck();
    }
    void draft.promise.then(finishDraft, () => finishDraft(null));
  }

  function pushCommittedRawEntry(rawEntry, translate = settings.translationEnabled) {
    const entry = {
      id: `cap-${rawEntry.seq}-${crypto.randomUUID().slice(0, 8)}`,
      seq: rawEntry.seq,
      sourceText: rawEntry.sourceText,
      translatedText: "",
      pending: translate,
      startedAt: rawEntry.startedAt,
      createdAt: rawEntry.createdAt
    };

    // A stable draft can finish on either side of the finalization boundary.
    // Keep its real latency and never issue a second call for the same turn.
    const matches = (d) => d?.text === rawEntry.sourceText && d.previous === currentSeries.at(-1);
    let draft = null;
    if (matches(completedDraft)) {
      entry.firstVisibleMs = liveItem?.firstVisibleMs;
      entry.queueWaitMs = 0;
      finishTranslation(entry, completedDraft.result);
    } else if (translate && matches(activeDraft)) {
      if (liveItem?.translatedText) {
        entry.translatedText = liveItem.translatedText;
        entry.firstVisibleMs = liveItem.firstVisibleMs;
      }
      draft = activeDraft;
      activeDraft = null;
    } else {
      cancelDraftTranslation();
    }
    completedDraft = null;
    const anchor = clauseAnchor;
    clauseAnchor = null;
    if (meetings.active) {
      entry.speakerId = speakers.timeline.identify(entry.startedAt, entry.createdAt);
      meetingSeries.set(entry, currentSeries);
    }
    sessions.set(entry, session);
    currentSeries.push(entry);
    trimHistory(currentSeries);
    meetings.record(entry);
    lastDraftAttempt = "";
    if (entry.pending) void enqueueCommittedTranslation(entry, draft, anchor);
  }

  function endCapture() {
    acceptingCaptions = false;
    if (silenceTimer) clearTimeout(silenceTimer);
    silenceTimer = null;
    cancelDraftTranslation();
    cancelCommittedTranslations();
    const final = segmenter.flushActive();
    if (final) pushCommittedRawEntry(final, false);
    meetings.stop();
    speakers.stop();
    meetingOnly = false;
    clauseAnchor = null;
    liveItem = null;
    completedDraft = null;
    lastDraftAt = 0;
    broadcastTranscriptSnapshot();
  }

  function flushMeetingBoundary() {
    const final = segmenter.flushActive();
    if (!final) return;
    pushCommittedRawEntry(final);
    liveItem = null;
    scheduleSilenceCheck();
    broadcastTranscriptSnapshot();
    pushOverlayRender(true);
  }

  function scheduleSilenceCheck() {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
    if (!liveItem || disposed) return;
    const commitAt = liveItem.updatedAt + settings.pauseCommitMs;
    const now = Date.now();
    // Coalesce an already stale IPC frame with any queued revisions.
    const delay = commitAt <= now ? 120 : Math.max(1, Math.min(commitAt, nextDraftAt()) - now);
    silenceTimer = setTimeout(() => {
      silenceTimer = null;
      if (!liveItem || disposed) return;
      const flushed = segmenter.flushOnSilence(Date.now(), settings.pauseCommitMs);
      if (flushed) {
        pushCommittedRawEntry(flushed);
        liveItem = null;
        pushOverlayRender(true);
        broadcastTranscriptSnapshot();
      } else {
        maybeScheduleLiveDraft();
        scheduleSilenceCheck();
      }
    }, delay);
    silenceTimer.unref?.();
  }

  function ingestCaptionText(text, ts = Date.now()) {
    const result = segmenter.ingest(text, ts);
    if (result.idlePlaceholder && !result.changed) {
      pushOverlayRender();
      return;
    }
    if (!result.changed) return;

    if (result.committed.length > 0) {
      for (const raw of result.committed) {
        pushCommittedRawEntry(raw);
      }
    }

    if (result.active) {
      const samePrefix =
        Boolean(liveItem) &&
        result.committed.length === 0 &&
        result.active.sourceText.startsWith(liveItem.sourceText);
      if (!samePrefix) {
        cancelDraftTranslation();
        completedDraft = null;
        if (result.committed.length || !continuationPlan(result.active.sourceText, clauseAnchor, settings)) clauseAnchor = null;
        lastDraftAttempt = "";
      }
      liveItem = {
        sourceText: result.active.sourceText,
        translatedText: samePrefix ? liveItem.translatedText : clauseAnchor?.translation || "",
        pending: samePrefix ? liveItem.pending : false,
        firstVisibleMs: samePrefix ? liveItem.firstVisibleMs : undefined,
        startedAt: result.active.startedAt,
        updatedAt: result.active.updatedAt
      };
      maybeScheduleLiveDraft();
      scheduleSilenceCheck();
    } else {
      liveItem = null;
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
    }

    pushOverlayRender();
    if (result.committed.length > 0) {
      broadcastTranscriptSnapshot();
    } else {
      broadcastLiveDelta();
    }
  }

  // Wire Native Overlay Events
  overlay.on("ready", () => {
    if (disposed || !overlay.isRunning) return;
    overlay.sendConfig(settings);
    if (meetingOnly) return;
    overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
    pushOverlayRender(true);
  });

  overlay.on("raw_caption", ({ text, ts }) => {
    if (acceptingCaptions && !disposed) ingestCaptionText(text, ts);
  });

  overlay.on("overlay_moved", ({ x, y }) => {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      settings = saveSettings({ overlayX: x, overlayY: y }, settings);
      broadcastSse("settings", { settings });
      broadcastSse("status", getLiveStatusSummary());
    }
  });

  overlay.on("patch_settings", (patch) => {
    applySettingsPatch(patch, { pushConfigBack: true });
  });

  overlay.on("request_stop", () => {
    if (!meetings.active) void setRunningState(false).catch(reportMeetingError);
  });

  overlay.on("request_start_meeting", () => {
    if (!disposed && overlay.isRunning && !meetings.active) void startMeeting().catch(reportMeetingError);
  });
  for (const [event, destination] of [["request_end_meeting", "previous"],
    ["request_meeting_to_background", "background"], ["request_meeting_to_captions", "captions"]]) {
    overlay.on(event, () => {
      if (meetings.active) void stopMeeting(meetings.active.id, destination).catch(reportMeetingError);
    });
  }

  overlay.on("request_refresh_models", () => {
    void refreshCatalog(true);
  });

  overlay.on("status", () => {
    pushOverlayRender();
    broadcastSse("status", getLiveStatusSummary());
  });

  overlay.on("exit", () => {
    if (acceptingCaptions) endCapture();
    if (!disposed) updateTray();
    if (settings.enabled && !disposed) {
      settings = saveSettings({ enabled: false }, settings);
      broadcastSse("settings", { settings });
    }
    broadcastSse("status", getLiveStatusSummary());
  });

  function startMeeting(title, automatic = false) {
    clearTimeout(bootTimer);
    return withStateTransitionLock(async () => {
      if (disposed || (automatic && (!settings.backgroundEnabled || !settings.meetingPrompts))) return;
      if (meetings.active) throw Object.assign(new Error("已有会议正在记录"), { status: 409 });
      meetingOnly = !overlay.isRunning;
      try {
        if (meetingOnly) {
          translator.lastError = "";
          void refreshCatalog();
          await overlay.start(settings, { meetingOnly: true });
          if (!overlay.isRunning || disposed) throw new Error("无法开启会议记录");
        } else flushMeetingBoundary();
        const id = meetings.start(title);
        acceptingCaptions = true;
        broadcastSse("status", getLiveStatusSummary());
        return id;
      } catch (err) {
        if (meetingOnly) await closeStandalone();
        throw err;
      }
    });
  }

  async function closeStandalone() {
    if (!meetingOnly || meetings.active) return;
    acceptingCaptions = false;
    segmenter.discardCurrentBuffer();
    await overlay.stop();
    meetingOnly = false;
    if (!disposed) {
      updateTray();
      broadcastSse("meeting", meetingState());
      broadcastSse("status", getLiveStatusSummary());
    }
  }

  function stopMeeting(id, destination = "previous") {
    return withStateTransitionLock(async () => {
      if (!meetings.active || meetings.active.id !== id) throw Object.assign(new Error("会议状态已改变"), { status: 409 });
      if (destination === "background") meetingOnly = true;
      if (destination === "captions") meetingOnly = false;
      if (meetingOnly) acceptingCaptions = false;
      flushMeetingBoundary();
      meetings.stop();
      if (!meetingOnly) overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
      await closeStandalone();
      if (disposed) return;
      if (settings.enabled !== overlay.isRunning) {
        settings = saveSettings({ enabled: overlay.isRunning }, settings);
        broadcastSse("settings", { settings });
      }
      broadcastSse("status", getLiveStatusSummary());
    });
  }

  // A generic /toggle is the desktop plugin switch.
  // Enabling it never starts Windows Live Captions or the speaker worker.
  function setDesktopEnabled(enable) {
    clearTimeout(bootTimer);
    return withStateTransitionLock(async () => {
      if (disposed) return;
      if (!enable && meetings.active) throw Object.assign(new Error("请先结束会议记录"), { status: 409 });
      if (!enable && overlay.isRunning) {
        endCapture();
        await overlay.stop();
      }
      settings = saveSettings({ backgroundEnabled: enable, enabled: overlay.isRunning && !meetingOnly }, settings);
      await syncWatcher();
      broadcastSse("settings", { settings });
      broadcastSse("status", getLiveStatusSummary());
    });
  }

  async function setRunningState(enable) {
    clearTimeout(bootTimer);
    return withStateTransitionLock(async () => {
      if (meetings.active) throw Object.assign(new Error("请先结束会议记录"), { status: 409 });
      if (enable) {
        if (disposed) return;
        if (overlay.isRunning) {
          if (!settings.enabled) {
            settings = saveSettings({ enabled: true }, settings);
            broadcastSse("settings", { settings });
            broadcastSse("status", getLiveStatusSummary());
          }
          return;
        }
        translator.lastError = "";
        void refreshCatalog();
        acceptingCaptions = true;
        try {
          await overlay.start(settings);
        } catch (err) {
          endCapture();
          throw err;
        }
        if (disposed) {
          await overlay.stop();
          return;
        }
        settings = saveSettings({ enabled: true }, settings);
        overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
        pushOverlayRender(true);
      } else if (overlay.isRunning || acceptingCaptions) {
        endCapture();
        await overlay.stop();
        settings = saveSettings({ enabled: false }, settings);
      }
      updateTray();
      broadcastSse("settings", { settings });
      broadcastSse("status", getLiveStatusSummary());
    });
  }

  // Opt out of raw schema form & sync DSH General Appearance theme
  ctx.inject(["settings"], (sctx) => {
    try {
      if (typeof sctx.settings?.configure === "function") {
        ctx.effect(
          () => sctx.settings.configure({ auto: false }, ctx.fiber),
          "dsh-scribe: opt out of auto settings form"
        );
      }

      const syncThemeFromDsh = () => {
        if (typeof sctx.settings?.describe !== "function") return;
        const list = sctx.settings.describe({ redactSecrets: true });
        if (!Array.isArray(list)) return;
        const themeDesc = list.find(
          (d) => d.ns === "ui-theme" || String(d.ns || "").includes("theme")
        );
        const pref = themeDesc?.value?.theme ?? themeDesc?.value?.preference;
        if (pref === "dark" || pref === "light" || pref === "system") {
          if (settings.dshThemeMode !== pref) {
            settings = saveSettings({ dshThemeMode: pref }, settings);
            if (overlay.isRunning) {
              overlay.sendConfig(settings);
            }
            broadcastSse("settings", { settings });
          }
        }
      };

      syncThemeFromDsh();

      if (typeof sctx.on === "function") {
        const subscribe = () =>
          sctx.on("settings/document-updated", (ns) => {
            try {
              if (!ns || ns === "ui-theme" || String(ns).includes("theme")) {
                syncThemeFromDsh();
              }
            } catch {
              // ignore observer errors
            }
          });
        if (typeof ctx.effect === "function") {
          ctx.effect(subscribe, "dsh-scribe: watch theme settings");
        } else {
          subscribe();
        }
      }
    } catch {
      // optional across DSH versions
    }
  });

  // Watch DSH LLM provider changes so model dropdown stays live automatically
  ctx.inject(["llm"], () => {
    void refreshCatalog();
  });
  if (typeof ctx.on === "function") {
    // Optional, in-process desktop integration. No tray host is required to use Scribe.
    ctx.on("desktop/tray-controls", register => {
      if (disposed || typeof register !== "function") return;
      register({
        id: PLUGIN_NAME, aliases: ["dsh-captions"], zh: "听译助手", en: "DSH Scribe",
        glyph: [[-6, -4.7, 6, 4.7, 2], [-3, -1, 3, -1], [-3, 1.6, 1, 1.6]],
        read: () => getLiveStatusSummary().running,
        set: enabled => {
          if (disposed || typeof enabled !== "boolean") throw new Error("Invalid desktop switch");
          return setDesktopEnabled(enabled);
        }
      });
    }, { global: true });
    ctx.on(
      "llm/adapters-updated",
      invalidateCatalog,
      { global: true }
    );
    ctx.on(
      "llm/models-updated",
      invalidateCatalog,
      { global: true }
    );
  }

  // Auto-start if user configured `autoStartOnBoot` (otherwise reset stale `enabled` flag on fresh boot)
  syncWatcher();
  if (settings.backgroundEnabled && settings.autoStartOnBoot && process.platform === "win32") {
    bootTimer = setTimeout(() => {
      if (!disposed && !meetings.active && settings.autoStartOnBoot && settings.backgroundEnabled) {
        void setRunningState(true).catch((err) => {
          if (disposed) return;
          translator.lastError = err instanceof Error ? err.message : String(err);
          if (settings.enabled) {
            settings = saveSettings({ enabled: false }, settings);
            broadcastSse("settings", { settings });
          }
          broadcastSse("status", getLiveStatusSummary());
        });
      }
    }, 1200).unref?.();
  } else if (settings.enabled) {
    settings = saveSettings({ enabled: false }, settings);
  }

  // Clean shutdown when plugin fiber disposes
  if (typeof ctx.effect === "function") {
    ctx.effect(() => () => {
      disposed = true;
      clearTimeout(bootTimer);
      speedTest.cancel();
      meetings.cancel();
      endCapture();
      if (silenceTimer) clearTimeout(silenceTimer);
      if (renderThrottleTimer) clearTimeout(renderThrottleTimer);
      if (sseThrottleTimer) clearTimeout(sseThrottleTimer);
      for (const [res, cleanup] of [...sseClients.entries()]) {
        cleanup();
        try { res.end(); } catch {}
      }
      sseClients.clear();
      return Promise.all([overlay.stop(), watcher.stop()]);
    });
  }

  // ---- Fenced HTTP API for DSH Web Settings & Real-time SSE Stream ----
  ctx.inject(["webServer", "connection"], (wctx) => {
    const admitted = (verdict) =>
      !(verdict !== null && typeof verdict === "object" && "rejection" in verdict);

    let admitThroughProvider;
    wctx.inject(["connection.authentication"], (providerCtx) => {
      const conn = providerCtx.connection;
      if (typeof conn?.admit === "function") {
        admitThroughProvider = (req) => admitted(conn.admit.call(conn, req));
      }
    });

    const fence = (req) => {
      const conn = wctx.connection;
      if (typeof conn?.requestRejection === "function") {
        return conn.requestRejection.call(conn, req) === undefined;
      }
      if (admitThroughProvider !== undefined) {
        return admitThroughProvider(req);
      }
      if (typeof conn?.admit === "function") {
        return admitted(conn.admit.call(conn, req));
      }
      return false;
    };

    const handleRoute = async (req, res) => {
      let url;
      try {
        url = new URL(req.url || "/", "http://dsh.internal");
      } catch {
        writeJson(res, 400, { ok: false, error: "Invalid request URL" });
        return;
      }

      if (!fence(req) || !isValidSameOrigin(req)) {
        writeJson(res, 403, { ok: false, error: "Forbidden" });
        return;
      }

      const subPath = url.pathname.slice(API_PREFIX.length) || "/";

      try {
        // Real-time Server-Sent Events stream for Settings UI live transcript
        if (req.method === "GET" && subPath === "/events") {
          res.writeHead(200, {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-cache, no-transform",
            connection: "keep-alive",
            "x-accel-buffering": "no"
          });
          res.write(
            `event: init\ndata: ${JSON.stringify({
              ...extraState(),
              settings,
              catalog: cachedCatalog,
              status: getLiveStatusSummary(),
              history: history.slice(-120),
              live: meetings.active ? null : liveItem
            })}\n\n`
          );
          let cleaned = false;
          let keepAlive = null;
          const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            if (keepAlive) {
              clearInterval(keepAlive);
              keepAlive = null;
            }
            sseClients.delete(res);
            if (typeof req.off === "function") req.off("close", cleanup);
            else if (typeof req.removeListener === "function") req.removeListener("close", cleanup);
            if (typeof res.off === "function") {
              res.off("close", cleanup);
              res.off("error", cleanup);
            } else if (typeof res.removeListener === "function") {
              res.removeListener("close", cleanup);
              res.removeListener("error", cleanup);
            }
          };
          sseClients.set(res, cleanup);
          keepAlive = setInterval(() => {
            try {
              res.write(": ping\n\n");
            } catch {
              cleanup();
            }
          }, 15000);
          keepAlive.unref?.();
          req.on?.("close", cleanup);
          res.on?.("close", cleanup);
          res.on?.("error", cleanup);
          return;
        }

        if (req.method === "GET" && (subPath === "/state" || subPath === "/")) {
          const catalog = await refreshCatalog();
          writeJson(res, 200, {
            ok: true,
            ...extraState(),
            settings,
            languages: SUPPORTED_LANGUAGES,
            catalog,
            status: getLiveStatusSummary(),
            runtime: getRuntimeStatus(),
            history: history.slice(-120),
            live: meetings.active ? null : liveItem
          });
          return;
        }

        if (req.method === "GET" && subPath === "/models") {
          const catalog = await refreshCatalog(true);
          writeJson(res, 200, {
            ok: true,
            catalog,
            activeRoute: resolveTranslationRoute(settings, catalog)
          });
          return;
        }

        if (req.method === "GET" && subPath === "/tools") {
          writeJson(res, 200, { ok: true, ...extraState() });
          return;
        }

        if (req.method === "POST" && subPath === "/terms") {
          const sheet = await readJsonBody(req);
          const glossary = replaceTerms(settings.glossary, sheet, SUPPORTED_LANGUAGES);
          applySettingsPatch({ glossary });
          writeJson(res, 200, { ok: true, settings });
          return;
        }

        if (req.method === "POST" && subPath === "/speed") {
          const body = await readJsonBody(req);
          if (body.action === "cancel") speedTest.cancel();
          else if (body.action === "start") {
            const catalog = await refreshCatalog();
            if (disposed) throw new Error("字幕服务已退出");
            speedTest.start(body, catalog, settings.targetLanguage);
          } else throw Object.assign(new Error("未知测速操作"), { status: 400 });
          writeJson(res, 200, { ok: true, speed: speedTest.state });
          return;
        }

        if (req.method === "GET" && subPath === "/meetings") {
          const id = url.searchParams.get("id");
          const format = url.searchParams.get("format");
          if (id && ["md", "srt", "txt"].includes(format)) {
            writeJson(res, 200, { ok: true, content: meetings.export(id, format) });
          } else if (id && url.searchParams.has("line")) {
            const line = Number(url.searchParams.get("line"));
            const data = meetings.read(id);
            if (!Number.isInteger(line) || line < 1 || line > data.entries.length) {
              throw Object.assign(new Error("总结引用的行号超出会议范围"), { status: 400 });
            }
            writeJson(res, 200, { ok: true, id, line, entry: data.entries[line - 1] });
          } else if (id) {
            const data = meetings.read(id);
            writeJson(res, 200, { ok: true, detail: { ...data, entries: data.entries.slice(-200) } });
          } else {
            writeJson(res, 200, { ok: true, items: meetings.list(), meeting: meetingState() });
          }
          return;
        }

        if (req.method === "POST" && subPath === "/meetings") {
          const body = await readJsonBody(req);
          let id = body.id;
          if (body.action === "start") {
            id = await startMeeting(body.title);
          } else if (body.action === "stop") {
            await stopMeeting(id, body.destination);
          } else if (body.action === "rename-speaker") {
            meetings.renameSpeaker(id, body.number, body.name);
          } else if (body.action === "summarize") {
            const catalog = await refreshCatalog();
            if (disposed) throw new Error("字幕服务已退出");
            meetings.generate(id, catalog, { provider: body.provider, model: body.model }, body.language || settings.targetLanguage);
          } else if (body.action === "cancel" && meetings.job?.id === id) {
            meetings.cancel();
          } else if (body.action === "delete" && body.confirm === true) {
            meetings.remove(id);
          } else throw Object.assign(new Error("请核对会议操作"), { status: 400 });
          writeJson(res, 200, { ok: true, id, meeting: meetingState(), status: getLiveStatusSummary() });
          return;
        }

        if (req.method === "POST" && subPath === "/settings") {
          const patch = await readJsonBody(req);
          applySettingsPatch(patch, { pushConfigBack: true });
          writeJson(res, 200, {
            ok: true,
            settings,
            status: getLiveStatusSummary()
          });
          return;
        }

        if (req.method === "POST" && subPath === "/toggle") {
          const body = await readJsonBody(req);
          const target = body.target ?? "desktop";
          if (!["desktop", "captions"].includes(target) || (body.enabled !== undefined && typeof body.enabled !== "boolean"))
            throw Object.assign(new Error("请核对开关参数"), { status: 400 });
          const status = getLiveStatusSummary();
          const enable = body.enabled ?? !(target === "captions" ? status.captionsVisible : status.running);
          if (target === "captions") await setRunningState(enable);
          else await setDesktopEnabled(enable);
          writeJson(res, 200, {
            ok: true,
            settings,
            status: getLiveStatusSummary()
          });
          return;
        }

        if (req.method === "POST" && subPath === "/action") {
          const body = await readJsonBody(req);
          const action = String(body.action || "");

          if (action === "center-overlay") {
            settings = saveSettings({ overlayX: -1, overlayY: -1 }, settings);
            if (overlay.isRunning) {
              overlay.sendConfig(settings);
              overlay.sendAction("center-overlay");
            }
            broadcastSse("settings", { settings });
            broadcastSse("status", getLiveStatusSummary());
            writeJson(res, 200, { ok: true, settings });
            return;
          }

          if (action === "reveal-system-captions") {
            settings = saveSettings({ hideSystemCaptions: false }, settings);
            if (overlay.isRunning) {
              overlay.sendConfig(settings);
              overlay.sendAction("reveal-system-captions");
            }
            broadcastSse("settings", { settings });
            broadcastSse("status", getLiveStatusSummary());
            writeJson(res, 200, { ok: true, settings });
            return;
          }

          if (action === "clear-history") {
            trimHistory(history, 0);
            if (!meetings.active) {
              cancelDraftTranslation();
              liveItem = null;
              completedDraft = null;
              clauseAnchor = null;
              lastDraftAttempt = "";
              lastDraftAt = 0;
              if (silenceTimer) clearTimeout(silenceTimer);
              silenceTimer = null;
              segmenter.discardCurrentBuffer();
            }
            translator.lastError = "";
            translator.lastFirstTextMs = null;
            translator.lastLatencyMs = 0;
            translator.cache.clear();
            pushOverlayRender(true);
            broadcastSse("transcript", { history: [], live: null, status: getLiveStatusSummary() });
            broadcastSse("status", getLiveStatusSummary());
            writeJson(res, 200, { ok: true });
            return;
          }

          if (action === "rebuild-overlay") {
            const result = await withStateTransitionLock(async () => {
              if (meetings.active) throw Object.assign(new Error("请先结束会议记录再重新编译"), { status: 409 });
              await watcher.stop();
              const wasRunning = overlay.isRunning;
              if (wasRunning) {
                endCapture();
                await overlay.stop();
              }
              try {
                const built = await ensureOverlayExecutable({ force: true });
                if (wasRunning && !built.pendingRestart && !disposed) {
                  acceptingCaptions = true;
                  await overlay.start(settings);
                  if (disposed) await overlay.stop();
                  else {
                    overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
                    pushOverlayRender(true);
                  }
                }
                return { built };
              } finally {
                syncWatcher();
                if (wasRunning && !overlay.isRunning) {
                  acceptingCaptions = false;
                  settings = saveSettings({ enabled: false }, settings);
                  broadcastSse("settings", { settings });
                  broadcastSse("status", getLiveStatusSummary());
                }
              }
            });
            const status = getLiveStatusSummary();
            broadcastSse("status", status);
            writeJson(res, 200, {
              ok: true,
              built: result.built,
              pendingRestart: Boolean(result.built?.pendingRestart),
              status
            });
            return;
          }

          writeJson(res, 400, { ok: false, error: `Unknown action: ${action}` });
          return;
        }

        // Test translation / simulated caption injection right from DSH Settings
        if (req.method === "POST" && subPath === "/test-translate") {
          const body = await readJsonBody(req);
          if (!settings.translationEnabled) {
            writeJson(res, 409, { ok: false, error: "请先开启 AI 实时翻译" });
            return;
          }
          const sampleText =
            typeof body.text === "string" && body.text.trim()
              ? body.text.trim().slice(0, 500)
              : "Welcome to DeepSeek Harness live captions, real-time bilingual subtitles are now ready.";

          const now = Date.now();
          segmenter.seq += 1;
          const entry = {
            id: `test-${segmenter.seq}-${crypto.randomUUID().slice(0, 6)}`,
            seq: segmenter.seq,
            sourceText: sampleText,
            translatedText: "",
            pending: Boolean(settings.translationEnabled),
            startedAt: now,
            createdAt: now
          };
          if (!meetings.active) sessions.set(entry, session);
          history.push(entry);
          trimHistory();

          await enqueueCommittedTranslation(entry);
          if (!entry.translatedText && !entry.error) {
            writeJson(res, 409, { ok: false, error: "测试翻译已取消" });
            return;
          }
          writeJson(res, 200, {
            ok: true,
            entry,
            status: getLiveStatusSummary()
          });
          return;
        }

        if (req.method === "GET" && subPath === "/export") {
          const format = url.searchParams.get("format") || "srt";
          const safeFormat = format === "md" || format === "txt" ? format : "srt";
          const content = exportHistoryText(history, safeFormat);
          writeJson(res, 200, {
            ok: true,
            format: safeFormat,
            count: history.length,
            content
          });
          return;
        }

        if (req.method === "POST" && subPath === "/theme") {
          const body = await readJsonBody(req);
          let mode = null;
          if (body.mode === "dark" || body.mode === "light" || body.mode === "system") {
            mode = body.mode;
          } else if (settings.dshThemeMode !== "system") {
            if (body.resolvedDark === true) mode = "dark";
            else if (body.resolvedDark === false) mode = "light";
          }
          if (mode && settings.dshThemeMode !== mode) {
            settings = saveSettings({ dshThemeMode: mode }, settings);
            if (overlay.isRunning) overlay.sendConfig(settings);
            broadcastSse("settings", { settings });
            broadcastSse("status", getLiveStatusSummary());
          }
          writeJson(res, 200, { ok: true, dshThemeMode: settings.dshThemeMode });
          return;
        }

        writeJson(res, 404, { ok: false, error: "Not found" });
      } catch (err) {
        const status =
          err && typeof err === "object" && [400, 404, 409, 413].includes(err.status)
            ? err.status
            : 500;
        writeJson(res, status, {
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    };

    wctx.effect(
      () =>
        wctx.webServer.register({
          kind: "prefix",
          path: API_PREFIX,
          handler: handleRoute
        }),
      "dsh-scribe: api routes"
    );
  });
}
