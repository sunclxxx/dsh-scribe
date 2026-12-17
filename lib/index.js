/**
 * DSH Scribe host plugin
 *
 * - Bridges Windows 11 Live Captions (`LiveCaptions.exe`) to a sleek layered desktop bilingual overlay
 * - Discovers and streams translations across ALL models registered inside DSH (`ctx.llm`)
 * - Keeps all settings & real-time transcript stream/export inside DSH's native Settings UI
 */

import crypto from "node:crypto";
import fs from "node:fs";
import {
  API_PREFIX,
  PLUGIN_NAME,
  SUPPORTED_LANGUAGES,
  exportHistoryText,
  loadSettings,
  normalizeAudioSource,
  sanitizeSettings,
  saveSettings
} from "./defaults.js";
import { CaptionSegmenter } from "./segmenter.js";
import { SCENES, appendedPeriod, continuationPlan, finishStatement, joinContinuation, replaceTerms, stableRevision } from "./scenes.js";
import { LiveDraft } from "./drafts.js";
import { SpeedTest } from "./benchmarks.js";
import { AppAudio, appAudioInstalled } from "./app-audio.js";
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
  // Plugin enable always enters silent standby, including upgrades from the old auto-start option.
  let settings = loadSettings();
  if (!settings.backgroundEnabled || settings.enabled || settings.autoStartOnBoot) {
    settings = saveSettings({ enabled: false, backgroundEnabled: true, autoStartOnBoot: false }, settings);
  }
  let captionPaused = true;
  let meetingPaused = false;
  let collapsed = false;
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
  let meetingRows = [];
  let meetingContext = {};
  const contextOwner = series => series === history ? session : meetingContext;
  const systemMeeting = () => Boolean(meetings.active && !meetingPaused && settings.meetingAudioSource === "system");
  const systemBar = () => !meetingOnly && !captionPaused && settings.captionAudioSource === "system";
  const systemDraft = new LiveDraft();
  const barDraft = new LiveDraft(true);
  const noteDraft = new LiveDraft(true);
  const drafts = [systemDraft, barDraft, noteDraft];
  const captionLive = () => !systemBar() ? barAudio.live : systemMeeting() ? null : systemDraft.live;
  const barAudio = new AppAudio(meetingRuntimeChanged, row => commitApp(row, false), row => previewApp(row, false));
  const noteAudio = new AppAudio(meetingRuntimeChanged, row => commitApp(row, true), row => previewApp(row, true));

  function acceptsApp(forMeeting) {
    return !disposed && acceptingCaptions && (forMeeting
      ? meetings.active && !meetingPaused && settings.meetingAudioSource !== "system"
      : !meetingOnly && !captionPaused && settings.captionAudioSource !== "system");
  }

  function previewApp(row, forMeeting) {
    const lane = forMeeting ? noteDraft : barDraft;
    if (!row || !acceptsApp(forMeeting)) lane.reset();
    else {
      lane.update(row, settings);
      lane.displayDirect(settings);
    }
    if (disposed) return;
    scheduleDrafts();
    pushOverlayRender(true);
    if (!forMeeting) broadcastLiveDelta(true);
  }

  function commitApp(row, forMeeting) {
    if (!acceptsApp(forMeeting)) return;
    const series = forMeeting ? meetingRows : history;
    const entry = { ...row, id: "app-" + crypto.randomUUID(), seq: (series.at(-1)?.seq || 0) + 1,
      pending: settings.translationEnabled };
    commitRow(entry, series, forMeeting ? noteDraft : barDraft);
    if (!forMeeting) broadcastNewCaption(entry);
    pushOverlayRender(true);
  }

  function speakerStatus() {
    if (meetingPaused) return "off";
    if (!meetings.active || systemMeeting()) return speakers.status;
    if (!settings.speakerRecognition) return "off";
    if (noteAudio.status === "loading") return "loading";
    return noteAudio.speakers ? "ready" : "unavailable";
  }

  function appHint(audio, source) {
    const app = source === "wemeetapp" ? "腾讯会议" : source;
    return ({ loading: "正在加载本机识别…", waiting: "等待打开 " + app,
      ready: "正在聆听 " + app + " 的声音…", unavailable: app + " 音频不可用，请重新开启" })[audio.status] || "";
  }

  let cachedCatalog = {
    available: false,
    providers: [],
    flatModels: [],
    defaultSelection: null
  };

  let draftTimer = null;
  let silenceTimer = null;
  let disposed = false;
  let acceptingCaptions = false;
  let catalogTask = null;
  let listedRoute = null;
  let catalogUsesController = false;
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
    if (disposed || !settings.backgroundEnabled || !settings.meetingPrompts) return;
    if (meetings.active) {
      if (meetingPaused) void pauseWindow(true, false, meetings.active.id).catch(reportMeetingError);
    } else void startMeeting("腾讯会议", true).catch(reportMeetingError);
  }, meetingRuntimeChanged, event => {
    if (disposed || !settings.backgroundEnabled) return;
    if (event.type === "orb_moved") {
      applySettingsPatch({ orbX: event.x, orbY: event.y, orbEdge: event.edge }, { pushConfigBack: false });
    } else if (event.type === "orb_open" && settings.orbEnabled) {
      if (collapsed) {
        collapsed = false;
        publishListeningState();
      } else if (!overlay.isRunning) void setRunningState(true, true).catch(reportMeetingError);
    }
  });

  let capabilities;
  function meetingState(refresh = false) {
    // Streaming updates should not stat the Python runtime and both models
    // for every caption. Opening settings and starting capture check afresh.
    if (refresh || !capabilities || Date.now() >= capabilities.until) {
      capabilities = { until: Date.now() + 3000, speakerReady: speakerInstalled(), appAudioReady: appAudioInstalled() };
    }
    return { ...meetings.state(), summaryEffortSupported: true, paused: meetingPaused,
      speakerReady: capabilities.speakerReady, speakerStatus: speakerStatus(),
      appAudioReady: capabilities.appAudioReady, captionAudioStatus: barAudio.status, meetingAudioStatus: noteAudio.status,
      watchStatus: watcher.status, inRoom: watcher.inRoom, standalone: meetingOnly };
  }

  function meetingRuntimeChanged() {
    if (disposed) return;
    if (sseClients.size) {
      broadcastSse("meeting", meetingState());
      broadcastSse("status", getLiveStatusSummary());
    }
    pushOverlayRender();
  }

  function reportMeetingError(err) {
    if (disposed) return;
    meetings.error = err.message || "会议记录启动失败";
    updateMeetingPrompt(meetings.error);
    meetings.changed();
  }

  function needsWatcher(s) {
    return s.backgroundEnabled && (s.orbEnabled || s.meetingPrompts);
  }

  function updateMeetingPrompt(error = "") {
    if (!disposed && needsWatcher(settings)) watcher.update(!!meetings.active && !meetingPaused, settings,
      collapsed || !overlay.isRunning, meetingPaused, error);
  }

  function syncWatcher() {
    if (disposed) return;
    if (!needsWatcher(settings)) return watcher.stop();
    updateMeetingPrompt();
    return watcher.start();
  }

  const meetings = new MeetingBook(ctx, (state) => {
    if (disposed) return;
    if (wasRecording !== Boolean(state.active)) {
      wasRecording = Boolean(state.active);
      if (settings.meetingAudioSource === "system") {
        if (settings.captionAudioSource === "system") session++;
        systemDraft.reset();
      }
      noteDraft.reset();
      meetingRows = [];
      meetingContext = {};
      currentSeries = systemMeeting() ? meetingRows : history;
      if (systemMeeting()) speakers.start(settings.speakerRecognition);
      else speakers.stop();
      if (!wasRecording) {
        meetingPaused = false;
        collapsed = false;
        void noteAudio.stop();
      }
      broadcastTranscriptSnapshot();
      updateMeetingPrompt();
      if (!wasRecording && meetingOnly && acceptingCaptions) {
        // Storage failures can also close the book, independently of the Stop button.
        acceptingCaptions = false;
        void withStateTransitionLock(closeStandalone).catch(reportMeetingError);
      }
      pushOverlayRender(true);
    }
    if (sseClients.size) broadcastSse("meeting", meetingState());
  });

  function extraState() {
    return {
      scenes: SCENES.map(({ prompt, ...scene }) => scene),
      speed: speedTest.state,
      meeting: meetingState(true)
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

  function buildOverlayRenderItems(forMeeting) {
    const maxRecent = forMeeting ? 12 : Math.max(1, settings.maxLines);
    const shared = systemMeeting() && systemBar();
    const source = forMeeting || shared ? meetings.recent : history;
    const onlyTranslation = (forMeeting ? settings.meetingDisplayMode : settings.displayMode) === "translation-only";
    const translation = row => settings.translationEnabled && (onlyTranslation || row.sourceText !== row.translatedText)
      ? row.translatedText || "" : "";
    const draft = forMeeting ? (systemMeeting() ? systemDraft.live : noteAudio.live) : (shared ? systemDraft.live : captionLive());
    const items = [];
    const recentCount = draft ? Math.max(0, maxRecent - 1) : maxRecent;
    const recentSlice = recentCount > 0 ? (source === history
      ? history.slice(-recentCount).filter(row => sessions.get(row) === session)
      : (forMeeting ? source : source.filter(row => !row.manual)).slice(-recentCount)) : [];
    for (const entry of recentSlice) {
      items.push({
        speaker: entry.manual ? (entry.hasImage ? "补记 · 图片" : "手动补记") : forMeeting && entry.speakerId ? "说话人 " + entry.speakerId : "",
        sourceText: entry.sourceText,
        translatedText: translation(entry),
        pending: Boolean(settings.translationEnabled && entry.pending),
        isLive: false,
        error: entry.error ? String(entry.error) : ""
      });
    }
    if (draft?.sourceText) {
      const number = forMeeting && systemMeeting() ? speakers.timeline.identify(draft.startedAt, draft.updatedAt) : null;
      items.push({
        speaker: number ? "说话人 " + number : "",
        sourceText: draft.sourceText,
        translatedText: translation(draft),
        pending: Boolean(settings.translationEnabled && draft.pending),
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
      const captionHint = captionPaused ? "监听已暂停 · 点击绿色播放键继续" : systemBar() ? overlay.bridgeDetail || "听译助手 · 正在聆听系统音频…" :
        appHint(barAudio, settings.captionAudioSource);
      const hint = !active ? captionHint : meetingPaused ? "监听已暂停 · 点击绿色播放键继续" : systemMeeting() ? overlay.bridgeDetail || "等待会议发言…" :
        appHint(noteAudio, settings.meetingAudioSource);
      const label = { ready: "本机区分说话人", loading: "正在加载说话人模型", missing: "说话人模型未安装",
        unavailable: "说话人区分不可用", off: "说话人区分已关" }[speakerStatus()];
      const meta = { captionsVisible: !meetingOnly, systemAudio: systemBar() || systemMeeting(),
        captionPaused, meetingPaused, collapsed, meetingId: active?.id };
      if (active) {
        const source = settings.meetingAudioSource;
        const audio = source === "system" ? "系统混音" : source === "wemeetapp" ? "腾讯会议" : source;
        const issue = !systemMeeting() && ["unavailable", "waiting", "loading"].includes(noteAudio.status);
        Object.assign(meta, { title: active.title, startedAt: active.startedAt, captionHint,
          badge: meetingPaused ? "监听已暂停 · 可继续补记" : issue ? hint : `${active.count} 句 · ${audio} · ${label}`,
          captionItems: meetingOnly ? [] : buildOverlayRenderItems(false) });
      }
      overlay.sendRender(buildOverlayRenderItems(Boolean(active)), hint, Boolean(active), meta);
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
    if (sseClients.size === 0) return;
    if (immediate) {
      if (sseThrottleTimer) clearTimeout(sseThrottleTimer);
      sseThrottleTimer = null;
      broadcastSse("live", { live: captionLive() });
      return;
    }
    if (sseThrottleTimer) return;
    sseThrottleTimer = setTimeout(() => {
      sseThrottleTimer = null;
      broadcastSse("live", { live: captionLive() });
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

  function broadcastNewCaption(entry) {
    if (!sseClients.size || !entry || meetingSeries.has(entry)) return;
    // Keep existing row objects in the settings UI. Sending 120 rows on
    // every final used to defeat React.memo and repeatedly serialize them.
    if (sseThrottleTimer) clearTimeout(sseThrottleTimer);
    sseThrottleTimer = null;
    broadcastSse("entry", { entry, limit: Math.min(120, history.length), live: captionLive(), status: getLiveStatusSummary() });
  }

  function broadcastTranscriptSnapshot() {
    if (!sseClients.size) return;
    broadcastSse("transcript", {
      history: history.slice(-120),
      live: captionLive(),
      status: getLiveStatusSummary()
    });
  }

  function getLiveStatusSummary() {
    const activeRoute = resolveTranslationRoute(settings, cachedCatalog);
    const backgroundRunning = needsWatcher(settings) && (watcher.status === "ready" || watcher.status === "starting");
    const captionsVisible = overlay.isRunning && !meetingOnly && !collapsed;
    const appInput = captionsVisible && !captionPaused && !systemBar() ? barAudio :
      (meetingOnly && meetings.active && !meetingPaused && !systemMeeting() ? noteAudio : null);
    const appState = { loading: "starting", ready: "capturing", waiting: "waiting_for_text", unavailable: "error" };
    return {
      // Running represents the desktop plugin switch, independent of the caption bar.
      running: backgroundRunning || overlay.isRunning,
      backgroundRunning,
      captionsVisible,
      mode: meetings.active ? "meeting" : captionsVisible ? "captions" : backgroundRunning ? "background" : "off",
      captionPaused: !captionsVisible || captionPaused, collapsed,
      orbVisible: settings.orbEnabled && backgroundRunning && (collapsed || !overlay.isRunning),
      monitoring: backgroundRunning && settings.meetingPrompts && watcher.status === "ready",
      bridgeState: appInput ? appState[appInput.status] || "starting" : overlay.bridgeState,
      bridgeDetail: appInput ? appHint(appInput, appInput === barAudio ? settings.captionAudioSource : settings.meetingAudioSource) : overlay.bridgeDetail,
      activeRoute,
      queuedTranslations: translationQueue.length,
      activeTranslations: runningTranslations.size + drafts.filter(lane => lane.active).length,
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
        catalogUsesController = typeof ctx.get?.("modelController")?.catalog === "function";
        // A legacy provider can finish listing before slower neighbors. Use
        // that advertised selection privately, never publish a partial menu.
        let onListed;
        listedRoute = settings.modelMode === "manual" ? new Promise(resolve => { onListed = resolve; }) : null;
        const catalog = await discoverDshModels(ctx, settings, onListed);
        if (disposed) break;
        // DSH may change its selection while an unrelated provider is listing.
        if (!sameDefaultModel(catalog)) catalogDirty = true;
        if (catalogDirty) continue;
        const previous = resolveTranslationRoute(settings, cachedCatalog);
        cachedCatalog = catalog;
        catalogCheckedAt = Date.now();
        const activeRoute = resolveTranslationRoute(settings, catalog);
        if (previous && (previous.provider !== activeRoute?.provider || previous.model !== activeRoute?.model ||
            previous.effectiveReasoningEffort !== activeRoute?.effectiveReasoningEffort)) {
          // Model lists and credentials also refresh for unrelated providers.
          // Restart previews only if the effective selection actually changed.
          for (const lane of drafts) {
            if (!lane.live?.direct) lane.reset(true);
          }
          translator.cache.clear();
          scheduleDrafts();
        }
        if (overlay.isRunning) overlay.sendCatalog(catalog, SUPPORTED_LANGUAGES, activeRoute);
        broadcastSse("catalog", { catalog, activeRoute });
      } while (catalogDirty);
      return cachedCatalog;
    })().catch(() => cachedCatalog).finally(() => { catalogTask = listedRoute = null; });
    return catalogTask;
  }

  function invalidateCatalog() {
    catalogDirty = true;
    catalogCheckedAt = 0;
    translator.cache.clear();
    return refreshCatalog();
  }

  async function requestTranslation(sourceText, contextItems, signal, onDelta, anchor) {
    const catalogRequest = refreshCatalog();
    const canStart = !catalogTask || (catalogCheckedAt > 0 && sameDefaultModel() && resolveTranslationRoute(settings, cachedCatalog));
    let catalog = cachedCatalog;
    if (!canStart) {
      signal.throwIfAborted();
      let onAbort;
      const cancelled = new Promise((resolve) => {
        onAbort = () => resolve(null);
        signal.addEventListener("abort", onAbort, { once: true });
      });
      try {
        const pending = [catalogRequest, cancelled];
        const listed = listedRoute;
        if (listed && settings.modelMode === "manual") {
          pending.push(listed.then(partial => listed === listedRoute && !catalogDirty && resolveTranslationRoute(settings, partial)
            ? partial : catalogRequest));
        }
        catalog = await Promise.race(pending);
      } finally {
        signal.removeEventListener("abort", onAbort);
      }
    }
    signal.throwIfAborted();
    const selected = anchor && resolveTranslationRoute(settings, catalog);
    const reusable = selected && anchor.provider === selected.provider && anchor.model === selected.model;
    // Windows often sends the final period in a frame of its own. Keep a
    // completed translation for that edit, but retranslate a new question.
    if (reusable && settings.incrementalTranslation && appendedPeriod(sourceText, anchor.text)) {
      const text = finishStatement(anchor.translation, settings.targetLanguage);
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
    for (const key of ["captionAudioSource", "meetingAudioSource"]) {
      if (Object.hasOwn(patch, key) && !normalizeAudioSource(patch[key])) {
        throw Object.assign(new Error("音源无效，请选择系统混音或填写有效的应用进程名。"), { status: 400 });
      }
    }
    const candidate = sanitizeSettings(patch, prevSettings);
    if ((meetings.active && (candidate.meetingAudioSource !== settings.meetingAudioSource ||
          candidate.speakerRecognition !== settings.speakerRecognition && !systemMeeting())) ||
        (overlay.isRunning && !meetingOnly && !captionPaused && candidate.captionAudioSource !== settings.captionAudioSource)) {
      throw Object.assign(new Error("请先停止对应窗口，再更改音频来源。"), { status: 409 });
    }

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
    if (settings.captionAudioSource !== prevSettings.captionAudioSource) session++;
    if (settings.maxHistoryEntries < prevSettings.maxHistoryEntries) {
      trimHistory();
      if (meetings.active) trimHistory(meetingRows);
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
      "incrementalTranslation",
      "directSameLanguage"
    ];
    const requestChanged = requestKeys.some((k) => settings[k] !== prevSettings[k]) ||
      JSON.stringify(settings.glossary) !== JSON.stringify(prevSettings.glossary);
    if (requestChanged || settings.translationEnabled !== prevSettings.translationEnabled ||
        settings.translateLiveDraft !== prevSettings.translateLiveDraft) {
      for (const lane of drafts) {
        lane.reset(true);
        lane.displayDirect(settings);
      }
      if (!settings.translationEnabled) cancelCommittedTranslations();
      else if (requestChanged) {
        for (const entry of meetings.active ? history.concat(meetingRows) : history) {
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
    if (routeChanged && !resolveTranslationRoute(settings, cachedCatalog)) {
      void invalidateCatalog();
    }
    if (settings.prioritizeLive && !prevSettings.prioritizeLive) scheduleTranslationDrain();
    scheduleDrafts();
    if (systemDraft.live) scheduleSilenceCheck();

    if (settings.speakerRecognition !== prevSettings.speakerRecognition && systemMeeting()) {
      speakers.start(settings.speakerRecognition);
      meetingRuntimeChanged();
    }
    // A paused meeting must never be stranded behind a disabled return button.
    if (collapsed && (!settings.orbEnabled || !settings.backgroundEnabled)) collapsed = false;
    if (needsWatcher(settings) !== needsWatcher(prevSettings)) {
      void syncWatcher();
    } else if (["meetingPrompts", "translationEnabled", "meetingAudioSource", "speakerRecognition",
        "dshThemeMode", "orbEnabled", "orbSize", "orbOpacity", "orbEdge", "orbX", "orbY"].some(k => settings[k] !== prevSettings[k])) {
      updateMeetingPrompt();
    }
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

  function cancelCommittedTranslations({ keepMeetings = false } = {}) {
    if (!keepMeetings) historyEpoch++;
    cancelTranslationTasks(entry => !keepMeetings || !meetingSeries.has(entry));
  }

  function cancelTranslationTasks(shouldCancel) {
    const reset = entry => {
      if (!entry.pending) return;
      entry.pending = false;
      entry.translatedText = "";
    };
    for (const task of runningTranslations.values()) {
      if (!shouldCancel(task.entry)) continue;
      task.controller.abort();
      reset(task.entry);
    }
    for (let i = translationQueue.length - 1; i >= 0; i--) {
      if (!shouldCancel(translationQueue[i].entry)) continue;
      const [task] = translationQueue.splice(i, 1);
      task.draft?.controller.abort();
      reset(task.entry);
      task.resolve();
    }
  }

  function enqueueCommittedTranslation(entry, draft = null, anchor = null) {
    const epoch = historyEpoch;
    return new Promise((resolve) => {
      const task = { entry, epoch, queuedAt: Date.now(), resolve, draft, anchor };
      if (draft) {
        // The preview already holds a slot. Retarget its next delta before
        // yielding to another task, even if the other window is busy.
        dispatchTranslation(runningTranslations.has("ordered") ? "latest" : "ordered", task);
      } else {
        translationQueue.push(task);
        scheduleTranslationDrain();
      }
    });
  }

  function trimHistory(series = history, limit = settings.maxHistoryEntries) {
    const excess = series.length - limit;
    if (excess <= 0) return;
    const removed = new Set(series.splice(0, excess));
    cancelTranslationTasks(entry => removed.has(entry));
  }

  function dispatchTranslation(slot, task) {
    runningTranslations.set(slot, task);
    void runTranslationTask(slot, task);
  }

  function scheduleTranslationDrain() {
    if (drainScheduled || disposed) return;
    // Queue a whole UIA snapshot before choosing its latest sentence.
    drainScheduled = true;
    queueMicrotask(() => {
      drainScheduled = false;
      if (disposed) return;
      const limit = settings.prioritizeLive ? 2 : 1;
      while (translationQueue.length && runningTranslations.size < limit) {
        // Finals take precedence over speculative work. Never displace an
        // older final and never start a third stream for the second window.
        const active = drafts.filter(lane => lane.active).sort((a, b) => a.lastAt - b.lastAt);
        while (active.length + runningTranslations.size >= limit) {
          const lane = active.pop();
          lane.cancel();
          lane.lastText = "";
        }
        const ordered = !runningTranslations.has("ordered");
        dispatchTranslation(ordered ? "ordered" : "latest", ordered ? translationQueue.shift() : translationQueue.pop());
      }
      scheduleDrafts();
    });
  }

  async function runTranslationTask(slot, task) {
    const { entry, epoch } = task;
    entry.queueWaitMs = Date.now() - task.queuedAt;
    try {
      while (!disposed && entry.pending && epoch === historyEpoch && settings.translationEnabled &&
          (meetingSeries.get(entry) || history).includes(entry)) {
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
      if (!disposed && sseClients.size && epoch === historyEpoch && !runningTranslations.size && !translationQueue.length) {
        broadcastSse("status", getLiveStatusSummary());
      }
    }
  }

  function finishTranslation(entry, res) {
    entry.translatedText = res.text || entry.translatedText;
    entry.firstVisibleMs ??= Math.max(0, Date.now() - entry.startedAt);
    entry.pending = false;
    entry.error = "";
    entry.finishedMs = Math.max(0, Date.now() - entry.startedAt);
    entry.latencyMs = res.latencyMs;
    entry.firstTextMs = res.firstTextMs;
    entry.prepareMs = res.prepareMs;
    entry.cached = res.cached;
    if (res.direct) entry.direct = true;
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
    const preview = settings.incrementalTranslation ? entry.translatedText : "";
    const onDelta = (partial) => {
      if (signal.aborted) return;
      const first = entry.firstVisibleMs == null;
      entry.firstVisibleMs ??= Math.max(0, Date.now() - entry.startedAt);
      entry.translatedText = stableRevision(preview, partial);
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
      if (draft && draft.text !== entry.sourceText) {
        // Only a trailing period can promote a non-identical live request.
        finishTranslation(entry, { ...res, text: finishStatement(res.text, settings.targetLanguage), reusedChars: draft.text.length });
      } else finishTranslation(entry, res);
      meetings.translated(entry);
      pushOverlayRender(true);
      broadcastEntryUpdate(entry);
    } catch (err) {
      if (signal.aborted || disposed || epoch !== historyEpoch) return;
      entry.pending = false;
      entry.translatedText = "";
      entry.error = err instanceof Error ? err.message : String(err);
      translator.lastError = entry.error;
      pushOverlayRender(true);
      broadcastEntryUpdate(entry);
    } finally {
      if (deltaTimer) clearTimeout(deltaTimer);
    }
  }

  function scheduleDrafts() {
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = null;
    if (disposed || !acceptingCaptions || translationQueue.length || !settings.translationEnabled || !settings.translateLiveDraft) return;
    let free = (settings.prioritizeLive ? 2 : 1) - runningTranslations.size - drafts.filter(lane => lane.active).length;
    if (free <= 0) return;
    const now = Date.now();
    let next = Infinity;
    // Prefer the least recently served source. A busy video cannot starve
    // meeting previews when only the ordered worker is enabled.
    for (const lane of [...drafts].sort((a, b) => a.lastAt - b.lastAt)) {
      const due = lane.dueAt(settings);
      if (!Number.isFinite(due)) continue;
      if (lane === systemDraft && Math.max(now, due) >= lane.live.updatedAt + settings.pauseCommitMs) continue;
      if (due > now) { next = Math.min(next, due); continue; }
      const series = lane === systemDraft ? currentSeries : lane === noteDraft ? meetingRows : history;
      const owner = contextOwner(series);
      const context = settings.contextLines ? series.slice(-settings.contextLines).filter(row => sessions.get(row) === owner) : [];
      lane.start(settings, series.at(-1),
        (text, signal, delta, anchor) => requestTranslation(text, context, signal, delta, anchor),
        (immediate, finished) => {
          pushOverlayRender(immediate);
          if (lane === barDraft || (lane === systemDraft && !systemMeeting())) broadcastLiveDelta(immediate);
          if (finished) scheduleDrafts();
        });
      if (--free <= 0) return;
    }
    if (next !== Infinity) {
      draftTimer = setTimeout(scheduleDrafts, Math.max(1, next - now));
      draftTimer.unref?.();
    }
  }

  function commitRow(entry, series, lane) {
    const { draft, result, anchor } = lane.take(entry, series.at(-1), settings);
    if (result) {
      entry.queueWaitMs = 0;
      finishTranslation(entry, result);
    }
    sessions.set(entry, contextOwner(series));
    if (series !== history) meetingSeries.set(entry, series);
    series.push(entry);
    trimHistory(series);
    if (series !== history) meetings.record(entry);
    if (entry.pending) void enqueueCommittedTranslation(entry, draft, anchor);
    else scheduleDrafts();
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

    if (systemMeeting()) entry.speakerId = speakers.timeline.identify(entry.startedAt, entry.createdAt);
    commitRow(entry, currentSeries, systemDraft);
    return entry;
  }

  function endCapture({ keepMeetings = false } = {}) {
    acceptingCaptions = false;
    collapsed = false;
    void barAudio.stop();
    void noteAudio.stop();
    if (silenceTimer) clearTimeout(silenceTimer);
    silenceTimer = null;
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = null;
    for (const lane of drafts) lane.reset();
    cancelCommittedTranslations({ keepMeetings });
    const final = segmenter.flushActive();
    if (final) pushCommittedRawEntry(final, false);
    meetings.stop();
    speakers.stop();
    meetingOnly = false;
    broadcastTranscriptSnapshot();
  }

  function flushMeetingBoundary() {
    const final = segmenter.flushActive();
    if (!final) return;
    pushCommittedRawEntry(final);
    scheduleSilenceCheck();
    broadcastTranscriptSnapshot();
    pushOverlayRender(true);
  }

  function scheduleSilenceCheck() {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
    if (!systemDraft.live || disposed) return;
    const commitAt = systemDraft.live.updatedAt + settings.pauseCommitMs;
    const now = Date.now();
    // Coalesce an already stale IPC frame with any queued revisions.
    const delay = commitAt <= now ? 120 : Math.max(1, commitAt - now);
    silenceTimer = setTimeout(() => {
      silenceTimer = null;
      if (!systemDraft.live || disposed) return;
      const flushed = segmenter.flushOnSilence(Date.now(), settings.pauseCommitMs);
      if (flushed) {
        const entry = pushCommittedRawEntry(flushed);
        pushOverlayRender(true);
        broadcastNewCaption(entry);
      } else {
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

    let latest;
    for (const raw of result.committed) latest = pushCommittedRawEntry(raw);

    const first = !systemDraft.live;
    if (result.active) {
      systemDraft.update({
        sourceText: result.active.sourceText,
        startedAt: result.active.startedAt,
        updatedAt: result.active.updatedAt
      }, settings);
    } else systemDraft.reset();
    scheduleDrafts();
    scheduleSilenceCheck();
    pushOverlayRender(first);
    if (result.committed.length > 1 && !systemMeeting()) broadcastTranscriptSnapshot();
    else if (latest) broadcastNewCaption(latest);
    else if (!systemMeeting()) broadcastLiveDelta(first);
  }

  // Wire Native Overlay Events
  overlay.on("ready", () => {
    if (disposed || !overlay.isRunning) return;
    overlay.sendConfig(settings);
    if (meetingOnly) return;
    overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
    pushOverlayRender(true);
  });

  overlay.on("raw_caption", ({ text, ts, baseline }) => {
    if (!acceptingCaptions || disposed || !(systemBar() || systemMeeting())) return;
    if (baseline) {
      segmenter.ingest(text, ts);
      segmenter.discardCurrentBuffer();
      return;
    }
    ingestCaptionText(text, ts);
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

  function publishListeningState() {
    pushOverlayRender(true);
    updateMeetingPrompt();
    broadcastTranscriptSnapshot();
    broadcastSse("meeting", meetingState());
    broadcastSse("status", getLiveStatusSummary());
  }

  async function changePause(notes, pause, id) {
    if (disposed || !overlay.isRunning || (notes ? !meetings.active || meetings.active.id !== id : meetingOnly)) return;
    const paused = notes ? meetingPaused : captionPaused;
    const next = typeof pause === "boolean" ? pause : !paused;
    if (paused === next) return;
    const source = notes ? settings.meetingAudioSource : settings.captionAudioSource;
    const audio = notes ? noteAudio : barAudio;
    if (source !== "system") {
      if (next) await audio.stop(true);
      else audio.start(source, notes && settings.speakerRecognition);
    } else if (notes || !systemMeeting()) {
      // A shared system stream switches ownership at this exact sentence boundary.
      // Paused minutes must not receive caption-only speech, including partial text.
      flushMeetingBoundary();
      segmenter.discardCurrentBuffer();
      if (settings.captionAudioSource === "system") session++;
      systemDraft.reset();
    }
    if (disposed || (notes && meetings.active?.id !== id)) return;
    if (notes) {
      meetingContext = {};
      meetingPaused = next;
      if (source === "system") {
        currentSeries = next ? history : meetingRows;
        if (next) speakers.stop();
        else speakers.start(settings.speakerRecognition);
      }
    } else captionPaused = next;
    collapsed = false;
    publishListeningState();
  }

  function pauseWindow(notes, pause, id) {
    return withStateTransitionLock(() => changePause(notes, pause, id));
  }

  overlay.on("meeting_note", msg => {
    if (disposed) return;
    let error = "";
    try {
      meetings.addNote(msg.id, msg.text, msg.image);
      pushOverlayRender(true);
    } catch (err) { error = err.status ? err.message : "保存失败，请检查磁盘空间"; }
    overlay._writeLine({ type: "note_result", id: msg.id, error });
  });

  overlay.on("pause_captions", () => { void pauseWindow(false).catch(reportMeetingError); });
  overlay.on("pause_meeting", msg => { void pauseWindow(true, undefined, msg.id).catch(reportMeetingError); });
  overlay.on("collapse", () => {
    void withStateTransitionLock(async () => {
      if (disposed || !overlay.isRunning || !settings.backgroundEnabled || !settings.orbEnabled ||
          (!meetingOnly && !captionPaused) || (meetings.active && !meetingPaused)) return;
      if (meetings.active) {
        collapsed = true;
      } else {
        endCapture({ keepMeetings: true });
        await overlay.stop();
        settings = saveSettings({ enabled: false }, settings);
        broadcastSse("settings", { settings });
      }
      publishListeningState();
    }).catch(reportMeetingError);
  });

  overlay.on("request_stop", () => {
    if (!disposed) void setRunningState(false).catch(reportMeetingError);
  });

  overlay.on("request_start_meeting", () => {
    if (!disposed && overlay.isRunning && !meetings.active) void startMeeting().catch(reportMeetingError);
  });
  overlay.on("request_show_captions", () => {
    if (!disposed && meetings.active) void setRunningState(true).catch(reportMeetingError);
  });
  overlay.on("request_end_meeting", () => {
    if (meetings.active) void stopMeeting(meetings.active.id).catch(reportMeetingError);
  });

  overlay.on("request_refresh_models", () => {
    void refreshCatalog(true);
  });

  overlay.on("status", () => {
    pushOverlayRender();
    broadcastSse("status", getLiveStatusSummary());
  });

  overlay.on("exit", () => {
    if (acceptingCaptions) endCapture();
    updateMeetingPrompt();
    if (settings.enabled && !disposed) {
      settings = saveSettings({ enabled: false }, settings);
      broadcastSse("settings", { settings });
    }
    broadcastSse("status", getLiveStatusSummary());
  });

  function startMeeting(title, automatic = false) {
    return withStateTransitionLock(async () => {
      if (disposed || (automatic && (!settings.backgroundEnabled || !settings.meetingPrompts))) return;
      if (meetings.active) throw Object.assign(new Error("已有会议正在记录"), { status: 409 });
      if (!settings.meetingAudioSource) throw Object.assign(new Error("请先在设置中重新选择会议纪要音源。"), { status: 409 });
      collapsed = false;
      meetingPaused = false;
      meetingOnly = !overlay.isRunning;
      try {
        if (meetingOnly) {
          translator.lastError = "";
          void refreshCatalog();
          await overlay.start(settings, { meetingOnly: true });
          if (!overlay.isRunning || disposed) throw new Error("无法开启会议记录");
        } else if (settings.meetingAudioSource === "system" && systemBar()) flushMeetingBoundary();
        if (settings.meetingAudioSource !== "system")
          noteAudio.start(settings.meetingAudioSource, settings.speakerRecognition);
        const id = meetings.start(title);
        acceptingCaptions = true;
        broadcastSse("status", getLiveStatusSummary());
        return id;
      } catch (err) {
        void noteAudio.stop();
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
    updateMeetingPrompt();
    if (!disposed) {
      broadcastSse("meeting", meetingState());
      broadcastSse("status", getLiveStatusSummary());
    }
  }

  function stopMeeting(id) {
    return withStateTransitionLock(async () => {
      if (!meetings.active || meetings.active.id !== id) throw Object.assign(new Error("会议状态已改变"), { status: 409 });
      if (systemMeeting()) flushMeetingBoundary();
      else await noteAudio.stop(true);
      if (meetingOnly) acceptingCaptions = false;
      meetings.stop();
      if (!meetingOnly) overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
      await closeStandalone();
      if (disposed) return;
      broadcastTranscriptSnapshot();
      broadcastSse("status", getLiveStatusSummary());
    });
  }

  // A generic /toggle is the desktop plugin switch.
  // Enabling it never starts Windows Live Captions or the speaker worker.
  function setDesktopEnabled(enable) {
    return withStateTransitionLock(async () => {
      if (disposed) return;
      if (!enable && meetings.active) throw Object.assign(new Error("请先结束会议记录"), { status: 409 });
      if (!enable && overlay.isRunning) {
        if (settings.captionAudioSource !== "system") await barAudio.stop(true);
        endCapture();
        await overlay.stop();
      }
      settings = saveSettings({ backgroundEnabled: enable, enabled: overlay.isRunning && !meetingOnly }, settings);
      await syncWatcher();
      broadcastSse("settings", { settings });
      broadcastSse("status", getLiveStatusSummary());
    });
  }

  async function setRunningState(enable, paused = false) {
    return withStateTransitionLock(async () => {
      if (disposed) return;
      if (enable) {
        if (overlay.isRunning && !meetingOnly && settings.enabled) {
          if (!paused && captionPaused) await changePause(false, false);
          return;
        }
        if (!settings.captionAudioSource) throw Object.assign(new Error("请先在设置中重新选择字幕栏音源。"), { status: 409 });
        translator.lastError = "";
        void refreshCatalog();
        const existing = overlay.isRunning;
        collapsed = false;
        captionPaused = paused;
        try {
          if (!existing) {
            acceptingCaptions = true;
            await overlay.start(settings);
          }
          if (disposed) { await overlay.stop(); return; }
          if (!captionPaused && settings.captionAudioSource !== "system") barAudio.start(settings.captionAudioSource);
        } catch (err) {
          if (!existing) {
            endCapture();
            await overlay.stop();
          }
          throw err;
        }
        meetingOnly = false;
        settings = saveSettings({ enabled: true }, settings);
        overlay.sendCatalog(cachedCatalog, SUPPORTED_LANGUAGES, resolveTranslationRoute(settings, cachedCatalog));
        pushOverlayRender(true);
      } else if (overlay.isRunning || acceptingCaptions) {
        if (meetingOnly && meetings.active) return;
        if (settings.captionAudioSource !== "system") await barAudio.stop(true);
        if (meetings.active) {
          if (systemBar() && !systemMeeting()) {
            flushMeetingBoundary();
            segmenter.discardCurrentBuffer();
          }
          meetingOnly = true;
          captionPaused = true;
          pushOverlayRender(true);
        } else {
          // The last meeting may still have translations on the ordered worker.
          endCapture({ keepMeetings: true });
          await overlay.stop();
        }
        settings = saveSettings({ enabled: false }, settings);
      }
      updateMeetingPrompt();
      if (meetings.active) broadcastSse("meeting", meetingState());
      broadcastSse("settings", { settings });
      broadcastSse("status", getLiveStatusSummary());
    });
  }

  // Opt out of raw schema form & sync DSH General Appearance theme
  ctx.inject(["settings"], (sctx) => {
    try {
      const scope = typeof sctx.effect === "function" ? sctx : ctx;
      if (typeof sctx.settings?.configure === "function") {
        scope.effect(
          () => sctx.settings.configure({ auto: false }, ctx.fiber),
          "dsh-scribe: opt out of auto settings form"
        );
      }

      const syncThemeFromDsh = () => {
        if (typeof sctx.settings?.describe !== "function") return;
        const list = sctx.settings.describe({ redactSecrets: true });
        if (!Array.isArray(list)) return;
        const themeDesc = list.find((d) => d.ns === "ui-theme");
        const pref = themeDesc?.value?.preference ?? themeDesc?.value?.theme;
        if (pref === "dark" || pref === "light" || pref === "system") {
          if (settings.dshThemeMode !== pref) {
            settings = saveSettings({ dshThemeMode: pref }, settings);
            updateMeetingPrompt();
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
              if (!ns || ns === "ui-theme") {
                syncThemeFromDsh();
              }
            } catch {
              // ignore observer errors
            }
          });
        if (typeof scope.effect === "function") {
          scope.effect(subscribe, "dsh-scribe: watch theme settings");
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
  ctx.inject(["modelController"], () => { if (!catalogUsesController) void invalidateCatalog(); });
  if (typeof ctx.on === "function") {
    for (const event of ["llm/adapters-updated", "llm/models-updated"]) {
      ctx.on(event, invalidateCatalog, { global: true });
    }
    for (const event of ["credentials/record-updated", "credentials/reference-updated"]) {
      ctx.on(event, () => refreshCatalog(true), { global: true });
    }
    // Match DSH's selector refresh signals without cancelling a live caption
    // on unrelated settings changes such as appearance.
    ctx.on("settings/document-updated", ns => {
      if (ns !== "ui-theme") void refreshCatalog(true);
    }, { global: true });
  }

  syncWatcher();

  // Clean shutdown when plugin fiber disposes
  if (typeof ctx.effect === "function") {
    ctx.effect(() => () => {
      disposed = true;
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
    // DSH 0.3 passes an authenticated PeerScope to each protected route.
    // Only the owner can see transcripts or control capture. Older hosts
    // provided the decision through the connection service instead.
    const isOwner = peer => peer?.principal?.kind === "owner" && !peer.signal?.aborted;
    const fence = (req, peer) => {
      if (peer !== undefined) return isOwner(peer);
      const conn = wctx.connection;
      if (typeof conn?.requestRejection === "function") return conn.requestRejection(req) === undefined;
      const admission = conn?.admit?.(req);
      return admission && typeof admission === "object" && !("rejection" in admission) && isOwner(admission.peer);
    };

    const handleRoute = async (req, res, peer) => {
      let url;
      try {
        url = new URL(req.url || "/", "http://dsh.internal");
      } catch {
        writeJson(res, 400, { ok: false, error: "Invalid request URL" });
        return;
      }

      if (!isValidSameOrigin(req) || !fence(req, peer)) {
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
              live: captionLive()
            })}\n\n`
          );
          let cleaned = false;
          let keepAlive = null;
          const disconnect = () => { cleanup(); res.end(); };
          const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            if (keepAlive) {
              clearInterval(keepAlive);
              keepAlive = null;
            }
            sseClients.delete(res);
            peer?.signal?.removeEventListener("abort", disconnect);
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
          peer?.signal?.addEventListener("abort", disconnect, { once: true });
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
            live: captionLive()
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
          if (id && url.searchParams.has("picture")) {
            meetings.meta(id);
            const filename = meetings.picture(id, url.searchParams.get("picture"));
            if (!fs.existsSync(filename)) throw Object.assign(new Error("找不到图片"), { status: 404 });
            const bytes = fs.readFileSync(filename);
            res.writeHead(200, { "content-type": "image/png", "cache-control": "private, no-store",
              "x-content-type-options": "nosniff", "content-length": bytes.length });
            res.end(bytes);
          } else if (id && ["md", "srt", "txt"].includes(format)) {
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
            await stopMeeting(id);
          } else if (body.action === "rename-speaker") {
            meetings.renameSpeaker(id, body.number, body.name);
          } else if (body.action === "summarize") {
            const catalog = await refreshCatalog();
            if (disposed) throw new Error("字幕服务已退出");
            meetings.generate(id, catalog, {
              provider: body.provider, model: body.model, reasoningEffort: body.reasoningEffort
            }, body.language || settings.targetLanguage);
          } else if (body.action === "cancel" && meetings.job?.id === id) {
            meetings.cancel();
          } else if (body.action === "delete" && body.confirm === true) {
            meetings.remove(id);
            cancelTranslationTasks(entry => meetings.pending.get(entry) === id);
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

          if (action === "open-paused") {
            await setRunningState(true, true);
            writeJson(res, 200, { ok: true, status: getLiveStatusSummary() });
            return;
          }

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
            barDraft.reset();
            barAudio.live = null;
            if (!systemMeeting()) {
              systemDraft.reset();
              if (silenceTimer) clearTimeout(silenceTimer);
              silenceTimer = null;
              segmenter.discardCurrentBuffer();
            }
            scheduleDrafts();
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
                if (settings.captionAudioSource !== "system") await barAudio.stop(true);
                endCapture({ keepMeetings: true });
                await overlay.stop();
              }
              try {
                const built = await ensureOverlayExecutable({ force: true });
                if (wasRunning && !built.pendingRestart && !disposed) {
                  acceptingCaptions = true;
                  await overlay.start(settings);
                  if (disposed) await overlay.stop();
                  else {
                    if (!captionPaused && settings.captionAudioSource !== "system") barAudio.start(settings.captionAudioSource);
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
            updateMeetingPrompt();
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
          auth: "required",
          handler: handleRoute
        }),
      "dsh-scribe: api routes"
    );
  });
}
