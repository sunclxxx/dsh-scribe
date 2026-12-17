import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { test, after } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { createHostHarness, startCaptionHarness, createMockLlm } from "./host-harness.mjs";
import { DEFAULT_SETTINGS, getRuntimeDir, loadSettings, saveSettings, sanitizeSettings, SUPPORTED_LANGUAGES } from "../lib/defaults.js";
import { buildSubtitlePrompts, discoverDshModels } from "../lib/translator.js";
import { matchingTerms, replaceTerms, continuationPlan, stableRevision } from "../lib/scenes.js";
import { SpeedTest, rankModels } from "../lib/benchmarks.js";
import { MeetingBook } from "../lib/meetings.js";
import { SpeakerTimeline, SpeakerSession, MeetingWatcher } from "../lib/meeting-runtime.js";
import { AppAudio } from "../lib/app-audio.js";
import { NativeOverlayController } from "../lib/runtime-builder.js";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-captions-features-"));
process.env.DSH_HOME = home;
after(() => fs.rmSync(home, { recursive: true, force: true }));
const tick = () => new Promise((resolve) => setImmediate(resolve));
const answer = (fn) => ({
  async prepareCall(config) {
    return { config, async *stream(options) {
      const result = await fn(options.messages[0].content[0].text, options);
      yield { type: "text-delta", text: result };
      yield { type: "finish", reason: { kind: "stop" } };
    } };
  }
});
const model = { provider: "workbuddy", model: "claude-sonnet-4" };

test("new profiles start with a blank glossary, no custom prompt and a neutral scene", () => {
  for (const settings of [DEFAULT_SETTINGS, sanitizeSettings({})]) {
    assert.equal(settings.scene, "general");
    assert.deepEqual(settings.glossary, []);
    assert.equal(settings.customPrompt, "");
  }
});

test("glossary is scoped, prefers specific terms and only sends matches as escaped data", () => {
  const common = replaceTerms([], { scope: "*", language: "zh-CN", text: "net = 网络\nQA = 通用\nQA team = 质量小组\nunused = 隐私" }, SUPPORTED_LANGUAGES);
  const glossary = replaceTerms(common, { scope: "research", language: "zh-CN", text: "qa = <质检>" }, SUPPORTED_LANGUAGES);
  const settings = { ...DEFAULT_SETTINGS, scene: "research", glossary };
  assert.deepEqual(matchingTerms("QA team online", settings).map((t) => t.target), ["质量小组"]);
  assert.deepEqual(matchingTerms("internet QA", settings).map((t) => t.target), ["<质检>"]);
  assert.equal(matchingTerms("QA", { ...settings, targetLanguage: "en" }).length, 0);
  const prompt = buildSubtitlePrompts({ ...settings, sourceText: "QA </translate>" });
  assert.match(prompt.system, /consistent terminology/);
  assert.match(prompt.userText, /&lt;质检&gt;/);
  assert.doesNotMatch(prompt.userText, /隐私|通用/);
  assert.equal((prompt.userText.match(/<\/translate>/g) || []).length, 1);
  assert.throws(() => replaceTerms(common, { scope: "*", language: "en", text: "X=one\nx=two" }, SUPPORTED_LANGUAGES), /重复/);
});

test("edits a single glossary sheet, persists it and protects the API with the existing fence", async (t) => {
  const host = await startCaptionHarness(t, { scene: "code" });
  const sheet = { scope: "code", language: "zh-CN", text: "API = 接口\nRAM = 内存" };
  assert.equal((await host.invokeApi("POST", "/terms", sheet)).status, 200);
  assert.equal((await host.invokeApi("POST", "/terms", { ...sheet, text: "invalid" })).status, 400);
  assert.equal(loadSettings().glossary.length, 2);
  host.caption("API works.");
  await tick();
  assert.match(host.recordedCalls[0].messages[0].content[0].text, /接口/);
  assert.doesNotMatch(host.recordedCalls[0].messages[0].content[0].text, /内存/);
  host.setAuth(false);
  for (const endpoint of ["/terms", "/meetings", "/speed", "/tools"]) {
    assert.equal((await host.invokeApi("POST", endpoint, {})).status, 403);
  }
});

test("only revises a stable continuation, with full fallback on corrected speech, numbers or split terms", () => {
  const anchor = { text: "Test passed", translation: "测试通过。" };
  const plan = continuationPlan("Test passed, go ahead", anchor, DEFAULT_SETTINGS);
  assert.equal(plan.fragment, "go ahead");
  assert.equal(plan.prefix, "测试通过，");
  assert.equal(continuationPlan("Test failed, go ahead", anchor, DEFAULT_SETTINGS), null);
  assert.equal(continuationPlan("Test passed now", anchor, DEFAULT_SETTINGS), null);
  assert.equal(continuationPlan("Cost 10,000 dollars", { ...anchor, text: "Cost 10" }, DEFAULT_SETTINGS), null);
  assert.equal(continuationPlan("Cost 10,000 dollars", { ...anchor, text: "Cost 10," }, DEFAULT_SETTINGS), null);
  const glossary = [{ scope: "*", language: "zh-CN", source: "Test passed, go", target: "检查通过" }];
  assert.equal(continuationPlan("Test passed, go ahead", anchor, { ...DEFAULT_SETTINGS, glossary }), null);
  assert.equal(stableRevision("测试通过", "测试"), "测试通过");
  assert.equal(stableRevision("测试通过", "检查失败"), "检查失败");
});

test("incremental draft sends only the new fragment, corrects the tail and commits without duplication", async (t) => {
  const prompts = [];
  const host = await startCaptionHarness(t, { draftIntervalMs: 300, pauseCommitMs: 3000 }, answer((prompt) => {
    prompts.push(prompt);
    return ["测试通过。", "继续吧", "不要继续", "测试失败，请停止"][prompts.length - 1];
  }));
  host.caption("Test passed,");
  await tick();
  host.caption("Test passed, go ahead");
  await wait(385);
  assert.match(prompts[1], /<translate>go ahead<\/translate>/);
  assert.equal((await host.state()).live.translatedText, "测试通过，继续吧");
  host.caption("Test passed, do not go");
  await wait(370);
  assert.match(prompts[2], /<translate>do not go<\/translate>/);
  host.caption("");
  await tick();
  const entry = (await host.state()).history[0];
  assert.equal(entry.translatedText, "测试通过，不要继续");
  assert.ok(entry.reusedChars > 0);
  assert.equal(prompts.length, 3);
  host.caption("Test failed, please stop");
  host.caption("");
  await tick();
  assert.match(prompts[3], /<translate>Test failed, please stop<\/translate>/);
});

test("an appended period reuses the statement, while an ASR correction rechecks the whole clause", async (t) => {
  const sent = [];
  const host = await startCaptionHarness(t, { draftIntervalMs: 300 }, answer((input) => {
    sent.push(input);
    return input.includes("failed") ? "测试失败" : "测试通过";
  }));
  host.caption("Test passed");
  await tick();
  host.caption("Test passed.");
  host.caption("");
  await tick();
  assert.equal(sent.length, 1);
  assert.equal((await host.state()).history[0].translatedText, "测试通过。");
  host.caption("Test passed,");
  await wait(375);
  host.caption("Test failed, please stop.");
  host.caption("");
  await tick();
  assert.match(sent.at(-1), /<translate>Test failed, please stop\.<\/translate>/);
  assert.equal((await host.state()).history.at(-1).translatedText, "测试失败");
});

test("speed test bypasses caption context/cache, ranks by passes then latency, and persists no sample text", async () => {
  const seen = [];
  const { llm } = createMockLlm(answer((text, options) => {
    seen.push(text);
    return options.provider === "codearts" ? "错误数字" : "模拟探测 " + text.match(/\d+/)[0];
  }));
  const ctx = { llm };
  const catalog = await discoverDshModels(ctx);
  const tester = new SpeedTest(ctx, () => {});
  const models = [model, model, { provider: "codearts", model: "glm-5" }];
  tester.start({ rounds: 2, models }, catalog, "zh-CN");
  await tester.task;
  assert.equal(seen.length, 4);
  assert.ok(seen.every((text) => !/history|context|glossary|隐私/.test(text)));
  assert.equal(tester.state.results[0].passed, 2);
  assert.equal(tester.state.results[1].failedCheck, 2);
  const saved = new SpeedTest(ctx, () => {});
  assert.deepEqual(saved.state, tester.state);
  assert.doesNotMatch(fs.readFileSync(saved.file, "utf8"), /模拟探测|meeting starts/);
  const ranked = rankModels([{ first: [210, 230], total: [400, 600] }, { first: [50, 70], total: [410, 460] }, { first: [2], total: [20] }]);
  assert.deepEqual(ranked.map((r) => r.firstMs), [60, 220, 2]);
  assert.throws(() => tester.start({ models: [{ ...model, provider: "missing" }] }, catalog, "zh-CN"), /不可用/);
});

test("speed HTTP jobs can be cancelled even if an adapter never completes", async (t) => {
  const host = await startCaptionHarness(t, {}, answer(() => new Promise(() => {})));
  const body = { action: "start", models: [model], rounds: 3 };
  const stream = host.openSseClient();
  assert.equal((await host.invokeApi("POST", "/speed", body)).data.speed.running, true);
  assert.equal((await host.invokeApi("POST", "/speed", body)).status, 409);
  await host.invokeApi("POST", "/speed", { action: "cancel" });
  await tick();
  const state = (await host.invokeApi("GET", "/tools")).data;
  assert.equal(state.speed.cancelled, true);
  assert.equal(state.speed.done, 0);
  assert.ok(stream.events.some((e) => e.event === "speed" && e.data.cancelled));
  stream.close();
});

test("standby has no tray registration, and closing captions keeps detection alive", async t => {
  saveSettings({ ...DEFAULT_SETTINGS, enabled: true, translationEnabled: false, speakerRecognition: false });
  let watcher, bar, starts = 0, stops = 0;
  const launched = [];
  t.mock.method(MeetingWatcher.prototype, "start", async function () {
    watcher = this;
    starts++;
    this.status = "ready";
    this.onChange();
  });
  t.mock.method(MeetingWatcher.prototype, "stop", async function () {
    stops++;
    this.status = "off";
    this.onChange();
  });
  t.mock.method(NativeOverlayController.prototype, "start", async function (settings, options) {
    launched.push(options?.meetingOnly ? "meeting" : "captions");
    bar = this;
    this.child = { exitCode: null };
    this.emit("ready");
  });
  t.mock.method(NativeOverlayController.prototype, "stop", async function () { this.child = null; });
  const host = createHostHarness();
  t.after(() => host.cleanup());
  const state = async () => (await host.invokeApi("GET", "/state")).data.status;
  const toggle = async body => host.invokeApi("POST", "/toggle", body);
  const registrations = [];
  await host.emitHostEvent("desktop/tray-controls", entry => registrations.push(entry));
  assert.deepEqual(registrations, [], "The host must not receive a shortcut");
  const configure = async patch => {
    const res = await host.invokeApi("POST", "/settings", patch);
    assert.equal(res.status, 200);
  };
  assert.equal((await state()).mode, "background");
  assert.equal((await state()).monitoring, true);
  assert.equal(loadSettings().enabled, false);
  assert.equal((await toggle({ enabled: false })).data.status.running, false);
  watcher.accept();
  await tick();
  assert.equal((await state()).mode, "off");
  await configure({ backgroundEnabled: true });
  const on = await state();
  assert.equal(on.running, true);
  assert.equal(on.captionsVisible, false);
  assert.deepEqual(launched, []);
  assert.equal((await toggle({ target: "bad", enabled: true })).status, 400);
  await toggle({ target: "captions", enabled: true });
  assert.ok((await state()).captionsVisible);
  assert.deepEqual(Object.keys(JSON.parse(watcher.config)).sort(), ["active", "edge", "error", "monitor", "notice", "opacity", "orb", "resume", "size", "theme", "x", "y"]);
  await configure({ meetingAudioSource: "WeMeetApp.exe" });
  assert.match(JSON.parse(watcher.config).notice, /腾讯会议/);
  await configure({ meetingAudioSource: "system" });
  assert.match(JSON.parse(watcher.config).notice, /系统混音/);
  bar._handleMessage({ type: "request_stop" });
  await tick();
  assert.equal((await state()).mode, "background");
  assert.equal((await state()).monitoring, true);
  assert.equal((await state()).running, true);
  assert.equal(starts, 2);
  assert.equal(stops, 1);
  await configure({ meetingPrompts: false });
  assert.equal(stops, 1);
  assert.equal(watcher.status, "ready");
  assert.equal(JSON.parse(watcher.config).monitor, false);
  assert.equal(JSON.parse(watcher.config).orb, true);
  watcher.accept();
  await tick();
  assert.equal((await state()).monitoring, false);
  assert.equal((await state()).mode, "background");
  assert.deepEqual(launched, ["captions"]);
  await configure({ meetingPrompts: true });
  assert.equal(starts, 2);
  assert.equal(watcher.status, "ready");
  watcher.accept();
  await tick();
  assert.equal((await state()).mode, "meeting");
  assert.equal(JSON.parse(watcher.config).active, true);
  assert.equal((await toggle({ enabled: false })).status, 409);
  assert.equal((await toggle({ target: "captions", enabled: false })).status, 200);
  assert.equal((await state()).mode, "meeting");
  assert.equal((await state()).captionsVisible, false);
  bar._handleMessage({ type: "request_show_captions" });
  await tick();
  assert.equal((await state()).captionsVisible, true);
  assert.equal((await state()).mode, "meeting");
  bar._handleMessage({ type: "request_end_meeting" });
  await tick();
  assert.equal((await state()).mode, "captions");
  assert.equal(loadSettings().enabled, true);
  bar._handleMessage({ type: "request_start_meeting" });
  await tick();
  assert.equal((await state()).mode, "meeting");
  assert.equal((await state()).captionsVisible, true);
  bar._handleMessage({ type: "request_stop" });
  await tick();
  assert.equal((await state()).mode, "meeting");
  bar._handleMessage({ type: "request_end_meeting" });
  await tick();
  assert.equal((await state()).mode, "background");
  assert.equal(loadSettings().enabled, false);
  assert.deepEqual(launched, ["captions", "meeting"], "in-place switches keep a single transcription bridge");
  await configure({ meetingPrompts: false });
  const manual = await host.invokeApi("POST", "/meetings", { action: "start" });
  assert.equal(manual.status, 200);
  assert.equal((await state()).mode, "meeting");
  assert.equal((await state()).monitoring, false);
  await host.invokeApi("POST", "/meetings", { action: "stop", id: manual.data.id });
  assert.equal((await state()).mode, "background");
  assert.equal(starts, 2, "Manual meetings must not restart detection");
  await configure({ backgroundEnabled: false });
  await configure({ meetingPrompts: true });
  assert.equal(starts, 2, "No detection when standby is disabled");
  assert.equal((await state()).mode, "off");
  assert.equal(loadSettings().backgroundEnabled, false);
  saveSettings(DEFAULT_SETTINGS);
});

test("hiding the button keeps prompts independent, skips idle collapse and persists across restarts", async t => {
  let watcher, overlay;
  const frames = [];
  saveSettings({ ...DEFAULT_SETTINGS, translationEnabled: false, speakerRecognition: false });
  t.mock.method(MeetingWatcher.prototype, "start", async function () { watcher = this; this.status = "ready"; });
  t.mock.method(NativeOverlayController.prototype, "start", async function () {
    overlay = this; this.child = { exitCode: null }; this.emit("ready");
  });
  t.mock.method(NativeOverlayController.prototype, "stop", async function () { this.child = null; });
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => frames.push(args[3]));
  let host = createHostHarness();
  t.after(() => host.cleanup());
  const state = async () => (await host.invokeApi("GET", "/state")).data;
  const configure = async body => assert.equal((await host.invokeApi("POST", "/settings", body)).status, 200);
  assert.equal((await state()).settings.orbEnabled, true);
  await configure({ orbEnabled: false });
  assert.equal(JSON.parse(watcher.config).orb, false);
  assert.equal((await state()).status.monitoring, true);
  watcher.onOrb({ type: "orb_open" });
  await tick();
  assert.equal(overlay, undefined);
  await host.cleanup();
  host = createHostHarness();
  assert.equal((await state()).status.orbVisible, false);
  assert.equal(JSON.parse(watcher.config).monitor, true);
  watcher.accept();
  await tick();
  const id = (await state()).meeting.active.id;
  await configure({ orbEnabled: true });
  assert.equal((await state()).meeting.paused, false);
  overlay.emit("pause_meeting", { id });
  await tick();
  overlay.emit("collapse");
  await tick();
  assert.equal((await state()).status.collapsed, true);
  await configure({ orbEnabled: false });
  assert.equal(frames.at(-1).collapsed, false);
  assert.equal(frames.at(-1).meetingPaused, true);
  overlay.emit("collapse");
  await tick();
  assert.equal((await state()).status.collapsed, false);
  assert.equal((await state()).meeting.active.id, id);
  await host.invokeApi("POST", "/meetings", { action: "stop", id });
  await configure({ meetingPrompts: false });
  assert.equal(watcher.status, "off");
  assert.equal((await state()).status.backgroundRunning, false);
  const opened = await host.invokeApi("POST", "/action", { action: "open-paused" });
  assert.equal(opened.data.status.captionPaused, true);
  assert.equal(frames.at(-1).systemAudio, false);
  overlay.emit("collapse");
  await tick();
  assert.equal((await state()).status.captionsVisible, true);
  await configure({ orbEnabled: true });
  assert.equal(watcher.status, "ready");
  assert.equal(JSON.parse(watcher.config).orb, false);
  overlay.emit("collapse");
  await tick();
  assert.equal(JSON.parse(watcher.config).orb, true);
});

test("floating button size migrates old settings and is bounded independently of opacity and position", () => {
  const base = sanitizeSettings({ orbOpacity: 57, orbX: -320, orbY: 40 });
  assert.equal(base.orbSize, 48);
  assert.equal(base.orbEnabled, true);
  assert.equal(base.orbEdge, "");
  assert.equal(sanitizeSettings({ orbEnabled: "false", orbEdge: "free" }, base).orbEdge, "");
  assert.equal(sanitizeSettings({ orbEnabled: "false" }, base).orbEnabled, true);
  for (const [input, size] of [[0, 36], [300, 80], [51.75, 52], [null, 48], [NaN, 48], ["70px", 48]]) {
    assert.deepEqual(sanitizeSettings({ orbSize: input }, base), { ...base, orbSize: size });
  }
});

test("enabling restores the floating button, never audio, even after legacy auto-start", async t => {
  saveSettings({ ...DEFAULT_SETTINGS, backgroundEnabled: false, autoStartOnBoot: true,
    translationEnabled: false, orbOpacity: 64, captionAudioSource: "chrome", meetingPrompts: true });
  let watcher, overlay, launches = 0, stops = 0;
  const meta = [];
  t.mock.method(MeetingWatcher.prototype, "start", async function () { watcher = this; this.status = "ready"; });
  t.mock.method(NativeOverlayController.prototype, "start", async function () {
    overlay = this; this.child = { exitCode: null }; this.emit("ready");
  });
  t.mock.method(NativeOverlayController.prototype, "stop", async function () { this.child = null; });
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => meta.push(args[3]));
  t.mock.method(AppAudio.prototype, "start", function () { launches++; this.status = "ready"; });
  t.mock.method(AppAudio.prototype, "stop", async function () { if (this.status === "ready") stops++; this.status = "off"; });
  const host = createHostHarness();
  t.after(async () => { await host.cleanup(); saveSettings(DEFAULT_SETTINGS); });
  const state = async () => (await host.invokeApi("GET", "/state")).data.status;
  assert.equal((await state()).orbVisible, true);
  assert.equal(JSON.parse(watcher.config).opacity, 64);
  assert.equal(JSON.parse(watcher.config).size, 48);
  assert.equal((await host.invokeApi("POST", "/settings", { orbSize: 56 })).status, 200);
  assert.equal(JSON.parse(watcher.config).size, 56);
  assert.equal(loadSettings().orbSize, 56);
  assert.equal(loadSettings().autoStartOnBoot, false);
  watcher.onOrb({ type: "orb_moved", x: -400, y: 31, edge: "left" });
  assert.equal(loadSettings().orbEdge, "left");
  assert.equal(JSON.parse(watcher.config).edge, "left");
  assert.equal(loadSettings().orbX, -400);
  assert.deepEqual([loadSettings().orbY, loadSettings().orbSize, loadSettings().orbOpacity], [31, 56, 64]);
  assert.deepEqual([JSON.parse(watcher.config).x, JSON.parse(watcher.config).y], [-400, 31]);
  watcher.onOrb({ type: "orb_open" });
  await tick();
  assert.equal(launches, 0);
  assert.ok((await state()).captionsVisible && (await state()).captionPaused);
  assert.ok(meta.every(frame => !frame.systemAudio));
  assert.equal((await host.invokeApi("POST", "/settings", { captionAudioSource: "msedge" })).status, 200);
  assert.equal(loadSettings().captionAudioSource, "msedge");
  assert.equal(launches, 0);
  overlay.emit("pause_captions");
  await tick();
  assert.equal(launches, 1);
  overlay.emit("collapse");
  await tick();
  assert.equal((await state()).orbVisible, false);
  overlay.emit("pause_captions");
  await tick();
  assert.equal(stops, 1);
  overlay.emit("collapse");
  await tick();
  assert.equal((await state()).orbVisible, true);
  assert.equal((await state()).monitoring, true);
  assert.equal(JSON.parse(watcher.config).orb, true);
});

test("shared audio pause boundaries separate private captions and resume the same meeting from its orb", async t => {
  let watcher;
  const frames = [];
  t.mock.method(MeetingWatcher.prototype, "start", async function () { watcher = this; this.status = "ready"; });
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => frames.push(args));
  const host = await startCaptionHarness(t, { translationEnabled: false, speakerRecognition: false });
  const { data: { id } } = await host.invokeApi("POST", "/meetings", { action: "start" });
  host.caption("Recorded one");
  host.native("pause_meeting", { id });
  await tick();
  assert.equal((await host.state()).meeting.paused, true);
  assert.equal(frames.at(-1)[3].systemAudio, true);
  host.caption("Private caption");
  host.native("pause_captions");
  await tick();
  assert.equal(frames.at(-1)[3].systemAudio, false);
  host.caption("Never heard");
  host.native("collapse");
  await tick();
  assert.equal(JSON.parse(watcher.config).orb, true);
  assert.equal((await host.state()).status.monitoring, true);
  watcher.onOrb({ type: "orb_open" });
  assert.equal((await host.state()).meeting.paused, true);
  assert.equal(frames.at(-1)[3].systemAudio, false);
  watcher.accept();
  await tick();
  assert.equal((await host.state()).meeting.active.id, id);
  assert.equal(frames.at(-1)[3].systemAudio, true);
  host.caption("Recorded two");
  host.native("collapse");
  await tick();
  assert.equal((await host.state()).status.collapsed, false);
  await host.invokeApi("POST", "/meetings", { action: "stop", id });
  assert.deepEqual((await host.state()).history.map(e => e.sourceText), ["Private caption"]);
  const detail = (await host.invokeApi("GET", "/meetings?id=" + id)).data.detail;
  assert.deepEqual(detail.entries.map(e => e.sourceText), ["Recorded one", "Recorded two"]);
});

test("resuming an existing system caption session ignores its paused snapshot", async t => {
  const host = await startCaptionHarness(t, { translationEnabled: false, speakerRecognition: false });
  const { data: { id } } = await host.invokeApi("POST", "/meetings", { action: "start" });
  host.native("raw_caption", { text: "Private speech.", baseline: true });
  host.caption("Private speech. Current speech.");
  await host.invokeApi("POST", "/meetings", { action: "stop", id });
  const detail = (await host.invokeApi("GET", "/meetings?id=" + id)).data.detail;
  assert.deepEqual(detail.entries.map(e => e.sourceText), ["Current speech."]);
});

test("app playback and meeting capture pause independently without system fallback", async t => {
  const live = new Set();
  const frames = [];
  t.mock.method(AppAudio.prototype, "start", function (name) { live.add(name); this.app = name; this.status = "ready"; });
  t.mock.method(AppAudio.prototype, "stop", async function () { live.delete(this.app); this.status = "off"; });
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => frames.push(args));
  const host = await startCaptionHarness(t, { translationEnabled: false, captionAudioSource: "chrome", meetingAudioSource: "wemeetapp" });
  const { data: { id } } = await host.invokeApi("POST", "/meetings", { action: "start" });
  assert.equal(live.size, 2);
  host.native("pause_captions"); await tick();
  assert.deepEqual([...live], ["wemeetapp"]);
  host.native("pause_meeting", { id }); await tick();
  assert.equal(live.size, 0);
  host.native("pause_captions"); await tick();
  assert.deepEqual([...live], ["chrome"]);
  host.native("pause_meeting", { id }); await tick();
  assert.equal(live.size, 2);
  assert.ok(frames.every(frame => !frame[3].systemAudio));
  await host.invokeApi("POST", "/meetings", { action: "stop", id });
  saveSettings(DEFAULT_SETTINGS);
});

test("explicit text and PNG notes survive pause, stay out of captions and never send image bytes to models", async t => {
  const calls = [];
  const host = await startCaptionHarness(t, { translationEnabled: false, speakerRecognition: false },
    answer(text => { calls.push(text); return "总结"; }));
  const image = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
  const post = body => host.invokeApi("POST", "/meetings", body);
  const id = (await post({ action: "start" })).data.id;
  const get = suffix => host.invokeApi("GET", "/meetings?id=" + id + suffix);
  host.native("pause_meeting", { id }); await tick();
  host.native("meeting_note", { id: "stale", text: "wrong meeting" });
  host.native("meeting_note", { id, image: "not a png" });
  host.native("meeting_note", { id, text: "project note", image });
  host.native("meeting_note", { id, text: "follow up" });
  await post({ action: "stop", id });
  host.native("meeting_note", { id, text: "late" });
  const { entries } = (await get("")).data.detail;
  assert.equal(entries.length, 2);
  assert.equal(entries[0].speaker, "手动补记");
  assert.ok(entries[0].createdAt && entries[0].hasImage);
  assert.equal((await host.state()).history.length, 0);
  assert.doesNotMatch(JSON.stringify(entries), /iVBOR/);
  const resource = "&picture=" + entries[0].id;
  assert.equal((await get(resource)).data.toString("base64"), image);
  assert.equal((await get("&picture=..%2Fbad")).status, 400);
  assert.ok((await get("&format=md")).data.content.includes("data:image/png;base64," + image));
  assert.equal((await post({ action: "summarize", id, ...model })).status, 200);
  await tick();
  assert.match(calls[0], /project note/);
  assert.doesNotMatch(calls[0], /iVBOR/);
  assert.equal((await post({ action: "delete", id, confirm: true })).status, 200);
  assert.equal((await get(resource)).status, 404);
  assert.ok(!fs.readdirSync(path.join(getRuntimeDir(), "meetings")).some(f => f.startsWith(id)));
});

test("caption colors, half-pixel outlines and transparent backgrounds use validated independent fields", () => {
  const s = sanitizeSettings({ fontColor: "#fafafa", outlineColor: "#0d0d0d", outlineWidth: 1.31, opacity: 0,
    meetingFontColor: "#123abc", meetingOutlineColor: "#cdefab", meetingOutlineWidth: 8, meetingOpacity: 0, orbOpacity: 0 });
  assert.deepEqual([s.fontColor, s.outlineColor, s.outlineWidth, s.opacity], ["#FAFAFA", "#0D0D0D", 1.5, 0]);
  assert.deepEqual([s.meetingFontColor, s.meetingOutlineColor, s.meetingOutlineWidth, s.meetingOpacity, s.orbOpacity],
    ["#123ABC", "#CDEFAB", 4, 0, 20]);
  assert.deepEqual(sanitizeSettings({ fontColor: "#fff", outlineColor: "", outlineWidth: Infinity, opacity: null,
    meetingFontColor: "transparent", meetingOutlineColor: "#00000000", meetingOutlineWidth: "2" }, s), s);
  assert.equal(sanitizeSettings({ fontColor: "" }, s).fontColor, "");
  assert.equal(sanitizeSettings({ outlineWidth: -1 }, s).outlineWidth, 0);
  assert.deepEqual([DEFAULT_SETTINGS.fontColor, DEFAULT_SETTINGS.outlineWidth, DEFAULT_SETTINGS.meetingOutlineWidth], ["", 0, 0]);
});

test("meeting style and geometry are validated, saved and independent from ordinary captions", async t => {
  const extremes = sanitizeSettings({ meetingWidth: 10, meetingHeight: 3000, meetingFontSize: 99, meetingOpacity: -5,
    meetingFontFamily: "invalid", meetingDisplayMode: "bad", meetingTheme: "bad" });
  assert.deepEqual([extremes.meetingWidth, extremes.meetingHeight, extremes.meetingFontSize, extremes.meetingOpacity],
    [320, 960, 32, 0]);
  assert.equal(extremes.meetingFontFamily, "auto");
  assert.equal(extremes.meetingDisplayMode, "bilingual-source-first");
  assert.equal(extremes.meetingTheme, "dsh");
  const host = await startCaptionHarness(t, { translationEnabled: false, opacity: 73, fontSize: 24, overlayWidth: 700 });
  const fields = { meetingFontBold: true, meetingSpeakerBold: false, fontBold: true, meetingWidth: 539, meetingHeight: 461, meetingOpacity: 62, meetingFontSize: 17,
    meetingFontColor: "#00AABB", meetingOutlineColor: "#663377", meetingOutlineWidth: 2.5,
    meetingX: -541, meetingY: 91, meetingFontFamily: "yahei", meetingTheme: "light", meetingDisplayMode: "source-only" };
  host.patch(fields);
  const live = (await host.state()).settings, disk = loadSettings();
  for (const [k, v] of Object.entries(fields)) {
    assert.equal(live[k], v);
    assert.equal(disk[k], v);
  }
  assert.deepEqual([disk.fontSize, disk.opacity, disk.overlayWidth, disk.overlayX], [24, 73, 700, -1]);
  await host.invokeApi("POST", "/settings", { fontSize: 30, opacity: 0, overlayWidth: 590,
    fontColor: "#ffffff", outlineColor: "#000000", outlineWidth: 1.5 });
  const next = loadSettings();
  assert.deepEqual([next.opacity, next.fontColor, next.outlineWidth, next.meetingFontColor, next.meetingOutlineWidth],
    [0, "#FFFFFF", 1.5, "#00AABB", 2.5]);
  assert.equal(loadSettings().meetingOpacity, 62);
  assert.equal(loadSettings().meetingFontSize, 17);
});

test("application sources are executable names and text weights are independent", () => {
  assert.deepEqual([DEFAULT_SETTINGS.fontBold, DEFAULT_SETTINGS.meetingFontBold, DEFAULT_SETTINGS.meetingSpeakerBold],
    [false, false, true]);
  const isolated = sanitizeSettings({ captionAudioSource: "Chrome.EXE", meetingAudioSource: "WeMeetApp.exe" });
  assert.equal(isolated.captionAudioSource, "chrome");
  assert.equal(isolated.meetingAudioSource, "wemeetapp");
  for (const bad of ["../other.exe", "name --arg", "?", "name/", "", "system.exe", "system.exe.exe", "." + "a".repeat(80)]) {
    assert.equal(sanitizeSettings({ meetingAudioSource: bad }, isolated).meetingAudioSource, "wemeetapp");
  }
});

test("invalid saved app names block capture until corrected, malformed API patches never widen the audio source", async t => {
  const file = path.join(getRuntimeDir(), "settings.json");
  fs.writeFileSync(file, JSON.stringify({ meetingAudioSource: "bad/app", captionAudioSource: "system.exe" }));
  const host = createHostHarness();
  t.after(async () => { await host.cleanup(); saveSettings(DEFAULT_SETTINGS); });
  let starts = 0;
  t.mock.method(NativeOverlayController.prototype, "start", async () => { starts++; });
  assert.equal((await host.invokeApi("POST", "/meetings", { action: "start" })).status, 409);
  assert.equal((await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true })).status, 409);
  assert.equal(starts, 0);
  const patch = body => host.invokeApi("POST", "/settings", body);
  assert.equal((await patch({ meetingAudioSource: "chrome.exe" })).status, 200);
  for (const bad of ["system.exe", "system.exe.exe", null, "x/y", ""]) {
    assert.equal((await patch({ meetingAudioSource: bad })).status, 400);
    assert.equal(loadSettings().meetingAudioSource, "chrome");
  }
  assert.equal(loadSettings().captionAudioSource, "");
  assert.equal((await patch({ captionAudioSource: "system" })).status, 200);
  assert.equal(loadSettings().captionAudioSource, "system");
});

test("desktop shutdown drains final app speech before closing the caption history", async t => {
  t.mock.method(AppAudio.prototype, "start", function () { this.status = "ready"; });
  t.mock.method(AppAudio.prototype, "stop", async function (flush) {
    if (flush && this.status === "ready") {
      await tick();
      this.phrase({ sourceText: "Last words", createdAt: Date.now(), startedAt: Date.now() });
    }
    this.status = "off";
  });
  const host = await startCaptionHarness(t, { captionAudioSource: "chrome", translationEnabled: false });
  assert.equal((await host.invokeApi("POST", "/toggle", { enabled: false })).status, 200);
  assert.deepEqual((await host.state()).history.map(e => e.sourceText), ["Last words"]);
  saveSettings(DEFAULT_SETTINGS);
});

test("dual app sources isolate pending phrases, speaker labels, translations, context, SSE and archives", async t => {
  const sessions = new Map(), frames = [], prompts = [];
  t.mock.method(AppAudio.prototype, "start", function (name, speakers) {
    this.status = "ready";
    this.speakers = !!speakers;
    sessions.set(name, this);
  });
  t.mock.method(SpeakerSession.prototype, "start", () => assert.fail("system speaker input was opened"));
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => frames.push(args));
  const host = await startCaptionHarness(t, { captionAudioSource: "chrome", meetingAudioSource: "wemeetapp",
    speakerRecognition: true, translationEnabled: true, contextLines: 3 }, answer(text => {
    prompts.push(text);
    return text.includes("Browser") ? "浏览器内容" : "会议内容";
  }));
  const record = async body => host.invokeApi("POST", "/meetings", body);
  const { data: { id } } = await record({ action: "start" });
  const bar = sessions.get("chrome"), notes = sessions.get("wemeetapp");
  assert.equal(bar.speakers, false);
  assert.equal(notes.speakers, true);
  assert.equal((await host.invokeApi("POST", "/settings", { meetingAudioSource: "system" })).status, 409);
  assert.equal((await host.invokeApi("POST", "/settings", { captionAudioSource: "system" })).status, 409);
  const row = (sourceText, speakerId) => ({ sourceText, speakerId, startedAt: Date.now() - 1000, createdAt: Date.now() });
  host.caption("Unrelated system playback.");
  bar.live = row("Browser preview"); notes.live = row("Call preview");
  bar.change();
  assert.equal((await host.state()).live.sourceText, "Browser preview");
  bar.live = notes.live = null;
  bar.phrase(row("Browser one")); notes.phrase(row("Call one", 2));
  notes.phrase(row("Call two", 1)); bar.phrase(row("Browser two"));
  await wait(130);
  const frame = frames.at(-1);
  assert.equal(frame[3].systemAudio, false);
  assert.equal(frame[3].captionsVisible, true);
  assert.ok(frame[3].captionItems.every(r => r.sourceText.startsWith("Browser")));
  assert.equal(frame[0].at(-1).speaker, "说话人 1");
  assert.equal(frame[0].at(-1).translatedText, "会议内容");
  assert.ok(prompts.length === 4 && prompts.every(p => !p.includes("Call") || !p.includes("Browser")));
  const before = await host.state();
  assert.deepEqual(before.history.map(r => r.sourceText), ["Browser one", "Browser two"]);
  await host.invokeApi("POST", "/toggle", { target: "captions", enabled: false });
  assert.equal((await host.state()).meeting.active.id, id);
  notes.phrase(row("Call after close"));
  await record({ action: "stop", id });
  const detail = (await host.invokeApi("GET", "/meetings?id=" + id)).data.detail;
  assert.deepEqual(detail.entries.map(r => r.sourceText), ["Call one", "Call two", "Call after close"]);
  assert.equal(detail.entries[0].speakerId, 2);
  saveSettings(DEFAULT_SETTINGS);
});

test("an isolated meeting never accepts system captions, even when the bar uses system audio", async t => {
  let app;
  t.mock.method(AppAudio.prototype, "start", function () { app = this; this.status = "waiting"; });
  const host = await startCaptionHarness(t, { translationEnabled: false, meetingAudioSource: "wemeetapp" });
  const { data: { id } } = await host.invokeApi("POST", "/meetings", { action: "start" });
  host.caption("Video playback.");
  host.caption("");
  app.phrase({ sourceText: "Meeting only", startedAt: 100, createdAt: 200 });
  await host.invokeApi("POST", "/meetings", { action: "stop", id });
  assert.deepEqual((await host.state()).history.map(e => e.sourceText), ["Video playback."]);
  assert.deepEqual((await host.invokeApi("GET", "/meetings?id=" + id)).data.detail.entries.map(e => e.sourceText), ["Meeting only"]);
  saveSettings(DEFAULT_SETTINGS);
});

test("application captions cannot leak into a system meeting and remain visible when it ends", async t => {
  let bar;
  t.mock.method(AppAudio.prototype, "start", function () { bar = this; this.status = "ready"; });
  const host = await startCaptionHarness(t, { captionAudioSource: "msedge", translationEnabled: false, speakerRecognition: false });
  const { data: { id } } = await host.invokeApi("POST", "/meetings", { action: "start" });
  bar.phrase({ sourceText: "Browser video", createdAt: 120, startedAt: 100 });
  host.caption("Meeting speech");
  assert.equal((await host.state()).live, null);
  await host.invokeApi("POST", "/meetings", { action: "stop", id });
  const state = await host.state();
  assert.equal(state.status.captionsVisible, true);
  assert.deepEqual(state.history.map(e => e.sourceText), ["Browser video"]);
  assert.deepEqual((await host.invokeApi("GET", "/meetings?id=" + id)).data.detail.entries.map(e => e.sourceText), ["Meeting speech"]);
  saveSettings(DEFAULT_SETTINGS);
});

test("missing per-app recognition never falls back to recording system audio", async t => {
  const host = await startCaptionHarness(t, { meetingAudioSource: "wemeetapp", translationEnabled: false });
  const archiveBefore = (await host.invokeApi("GET", "/meetings")).data.items;
  const result = await host.invokeApi("POST", "/meetings", { action: "start" });
  assert.equal(result.status, 409);
  const initial = await host.state();
  assert.equal(initial.meeting.active, null);
  assert.equal(initial.status.captionsVisible, true);
  host.caption("Only captions");
  host.caption("");
  assert.equal((await host.state()).history[0].sourceText, "Only captions");
  assert.deepEqual((await host.invokeApi("GET", "/meetings")).data.items, archiveBefore);
  saveSettings(DEFAULT_SETTINGS);
});

test("speaker attribution requires overlapping evidence and ignores ambiguous hand-offs and stale audio", () => {
  const voices = new SpeakerTimeline();
  assert.equal(voices.add({ start: 100, end: 2300, number: 0 }), false);
  assert.equal(voices.add({ start: 100, end: 2300, number: 1 }), true);
  assert.equal(voices.identify(1000, 2300), 1);
  assert.equal(voices.identify(7000, 9200), undefined);
  voices.add({ start: 2300, end: 4400, number: 2 });
  assert.equal(voices.identify(2300, 3700), undefined);
  assert.equal(voices.identify(3800, 4800), 2);
  voices.add({ start: 60000, end: 62000, number: 3 });
  assert.equal(voices.identify(1000, 2300), undefined);
});

test("standalone meeting hides captions throughout, labels late speakers and supports renaming in all exports", async t => {
  let overlay, speaker;
  const frames = [];
  t.mock.method(NativeOverlayController.prototype, "start", async function (settings, options) {
    assert.deepEqual(options, { meetingOnly: true });
    overlay = this;
    this.child = { exitCode: null };
    this.emit("ready");
  });
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => frames.push(args));
  t.mock.method(NativeOverlayController.prototype, "stop", async function () { this.child = null; });
  t.mock.method(SpeakerSession.prototype, "start", function () { speaker = this; });
  const host = createHostHarness();
  t.after(() => host.cleanup());
  const post = body => host.invokeApi("POST", "/meetings", body);
  await host.invokeApi("POST", "/settings", { translationEnabled: false, speakerRecognition: true, enabled: false });
  const { data: { id } } = await post({ action: "start", title: "Solo" });
  assert.ok(id);
  assert.equal((await post({ action: "start" })).status, 409);
  const { status } = (await host.invokeApi("GET", "/state")).data;
  assert.equal(status.running, true);
  assert.equal(status.captionsVisible, false);
  assert.equal(status.mode, "meeting");
  assert.equal(loadSettings().enabled, false);
  const now = Date.now();
  overlay.emit("raw_caption", { text: "Our budget has changed.", ts: now });
  overlay.emit("raw_caption", { text: "Our budget has changed. Next topic", ts: now + 900 });
  const event = { start: now - 1400, end: now + 400, number: 2 };
  speaker.timeline.add(event);
  speaker.onObservation(event);
  await wait(110);
  assert.ok(frames.at(-1)[0].some(line => line.speaker === "说话人 2"));
  overlay._handleMessage({ type: "request_end_meeting" });
  await tick();
  assert.equal(overlay.isRunning, false);
  assert.ok(frames.length > 1 && frames.every(([, , recording, meta]) => recording && meta.title === "Solo"));
  assert.equal((await post({ action: "rename-speaker", id, number: 4, name: "No such speaker" })).status, 400);
  assert.equal((await post({ action: "rename-speaker", id, number: 2, name: "Lin" })).status, 200);
  for (const ext of ["md", "txt", "srt"]) {
    const result = await host.invokeApi("GET", "/meetings?id=" + id + "&format=" + ext);
    assert.match(result.data.content, /【Lin】Our budget/);
  }
  assert.equal((await post({ action: "rename-speaker", id, number: 2, name: "" })).status, 200);
  const detail = (await host.invokeApi("GET", "/meetings?id=" + id)).data.detail;
  assert.equal(detail.entries[0].speaker, "说话人 2");
});

test("a meeting over regular captions has separate frames, restores the overlay and ignores disabled prompts", async t => {
  let watcher;
  const frames = [];
  t.mock.method(MeetingWatcher.prototype, "start", async function () { watcher = this; });
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => frames.push(args));
  const host = await startCaptionHarness(t, { translationEnabled: false, meetingPrompts: true });
  host.caption("Previous session.");
  watcher.accept();
  await tick();
  const active = (await host.state()).meeting.active;
  assert.equal(active.title, "腾讯会议");
  assert.equal(frames.at(-1)[2], true);
  assert.deepEqual(frames.at(-1)[0], []);
  host.caption("Private meeting topic");
  assert.equal((await host.state()).live, null);
  await host.invokeApi("POST", "/action", { action: "clear-history" });
  await host.invokeApi("POST", "/meetings", { action: "stop", id: active.id });
  const detail = (await host.invokeApi("GET", "/meetings?id=" + active.id)).data.detail;
  assert.equal(detail.entries.at(-1).sourceText, "Private meeting topic");
  assert.ok((await host.state()).status.running);
  assert.equal(frames.at(-1)[2], false);
  assert.deepEqual(frames.at(-1)[0], []);
  await host.invokeApi("POST", "/settings", { meetingPrompts: false });
  watcher.accept();
  await tick();
  assert.equal((await host.state()).meeting.active, null);
});

test("meetings exclude older captions and tests, flush the last phrase and outlive the history limit and service", async (t) => {
  const host = await startCaptionHarness(t, { translationEnabled: false, maxHistoryEntries: 50 });
  host.caption(Array.from({ length: 51 }, (_, i) => "Older caption " + i + "!").join("\n"));
  host.caption("");
  host.caption("Before the meeting.");
  const start = await host.invokeApi("POST", "/meetings", { action: "start", title: "Progress" });
  const id = start.data.id;
  assert.ok(id);
  assert.equal((await host.invokeApi("POST", "/meetings", { action: "delete", id, confirm: true })).status, 409);
  host.caption("");
  host.caption(Array.from({ length: 55 }, (_, i) => "Item number " + i + "!").join("\n") + "\nLast words");
  await host.invokeApi("POST", "/meetings", { action: "stop", id });
  assert.equal((await host.state()).history.length, 50);
  assert.doesNotMatch(JSON.stringify((await host.state()).history), /Item number|Last words/);
  assert.doesNotMatch((await host.invokeApi("GET", "/export?format=txt")).data.content, /Item number|Last words/);
  await host.invokeApi("POST", "/action", { action: "clear-history" });
  const other = createHostHarness();
  try {
    const detail = (await other.invokeApi("GET", "/meetings?id=" + id)).data.detail;
    assert.equal(detail.count, 56);
    assert.equal(detail.entries.at(-1).sourceText, "Last words");
    assert.doesNotMatch(JSON.stringify(detail), /Before the meeting/);
    for (const ext of ["srt", "md", "txt"]) {
      const data = await other.invokeApi("GET", "/meetings?id=" + id + "&format=" + ext);
      assert.match(data.data.content, /Item number 0![\s\S]*Last words/);
    }
    assert.equal((await other.invokeApi("GET", "/meetings?id=..%2Fsettings")).status, 400);
    assert.equal((await other.invokeApi("POST", "/meetings", { action: "delete", id })).status, 400);
    assert.equal((await other.invokeApi("POST", "/meetings", { action: "delete", id, confirm: true })).status, 200);
    assert.equal((await other.invokeApi("GET", "/meetings?id=" + id)).status, 404);
  } finally { await other.cleanup(); }
});

test("closing the caption bar preserves running and queued translations in a finished meeting", async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const calls = [];
  const host = await startCaptionHarness(t, { translateLiveDraft: false, prioritizeLive: false, speakerRecognition: false },
    answer(async (text, options) => {
      calls.push(options.signal);
      await gate;
      return "译文" + calls.length;
    }));
  const post = body => host.invokeApi("POST", "/meetings", body);
  const id = (await post({ action: "start" })).data.id;
  host.caption("First sentence of the meeting. Second sentence of the meeting.");
  await post({ action: "stop", id });
  await tick();
  assert.equal(calls.length, 1);
  await host.invokeApi("POST", "/toggle", { target: "captions", enabled: false });
  release();
  await tick();
  assert.equal(calls[0].aborted, false);
  const { data: { detail } } = await host.invokeApi("GET", "/meetings?id=" + id);
  assert.deepEqual(detail.entries.map(e => e.translatedText), ["译文1", "译文2"]);
  assert.equal((await host.state()).history.length, 0);
});

test("deleting an ended meeting cancels its pending requests and never recreates the log", async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const calls = [];
  const host = await startCaptionHarness(t, { translateLiveDraft: false, prioritizeLive: false, speakerRecognition: false },
    answer(async (text, options) => {
      calls.push(options.signal);
      await gate;
      return "结果";
    }));
  const post = body => host.invokeApi("POST", "/meetings", body);
  const id = (await post({ action: "start" })).data.id;
  host.caption("First meeting line. More details follow.");
  await post({ action: "stop", id });
  await tick();
  assert.equal(calls.length, 1);
  assert.equal((await post({ action: "delete", id, confirm: true })).status, 200);
  release();
  await tick();
  assert.equal(calls[0].aborted, true);
  assert.equal(calls.length, 1);
  assert.equal(fs.existsSync(path.join(getRuntimeDir(), "meetings", id + ".jsonl")), false);
  assert.equal((await host.invokeApi("POST", "/test-translate", { text: "Check captions" })).status, 200);
});

test("summary validates the selected model effort before sending and leaves translation preferences intact", async t => {
  const host = await startCaptionHarness(t, { translationEnabled: false, reasoningEffort: "low", speakerRecognition: false });
  const post = body => host.invokeApi("POST", "/meetings", body);
  const id = (await post({ action: "start" })).data.id;
  host.caption("Discuss the schedule.");
  await post({ action: "stop", id });
  const generate = reasoningEffort => post({ action: "summarize", id, ...model, reasoningEffort });
  assert.equal((await generate("nonexistent")).status, 400);
  assert.equal(host.recordedCalls.length, 0);
  assert.equal((await generate("high")).status, 200);
  await tick();
  assert.equal(host.recordedCalls[0].reasoningEffort, "high");
  assert.equal((await host.state()).settings.reasoningEffort, "low");
  const { data: { detail } } = await host.invokeApi("GET", "/meetings?id=" + id);
  assert.equal(detail.summary.reasoningEffort, "high");
});

test("saves late translations, excludes injected test captions and only sends meeting source on explicit summary", async (t) => {
  const inputs = [];
  const host = await startCaptionHarness(t, { translateLiveDraft: false, customPrompt: "private tone" }, answer((text, options) => {
    if (options.system.includes("meeting notes")) {
      inputs.push({ text, options });
      return "<think>omit</think>## 要点\n\n会议延期 [#1]";
    }
    return "字幕译文";
  }));
  const post = (body) => host.invokeApi("POST", "/meetings", body);
  const id = (await post({ action: "start", title: "Lab" })).data.id;
  await host.invokeApi("POST", "/test-translate", { text: "test not recorded" });
  host.caption("The meeting was postponed.");
  await post({ id, action: "stop" });
  await tick();
  assert.equal(inputs.length, 0);
  assert.equal((await post({ action: "summarize", id, ...model })).status, 200);
  await tick();
  assert.equal(inputs.length, 1);
  assert.match(inputs[0].text, /postponed/);
  assert.doesNotMatch(inputs[0].text, /字幕译文|test not recorded/);
  assert.doesNotMatch(inputs[0].options.system, /private tone/);
  const result = (await host.invokeApi("GET", "/meetings?id=" + id)).data.detail;
  assert.equal(result.entries[0].translatedText, "字幕译文");
  assert.equal(result.summary.text, "## 要点\n\n会议延期 [#1]");
  assert.equal(result.summary.provider, model.provider);
  const md = await host.invokeApi("GET", "/meetings?id=" + id + "&format=md");
  assert.match(md.data.content, /要点[\s\S]*延期[\s\S]*\[#1\].*postponed/);
});

test("long transcripts fan out and merge, cancellation preserves previous notes, damage leaves readable lines", async () => {
  let calls = 0;
  let hold = false;
  const efforts = [];
  const { llm } = createMockLlm();
  const prepare = llm.prepareCall.bind(llm);
  llm.prepareCall = async (...args) => {
    const { config } = await prepare(...args);
    return { config, async *stream(options) {
      efforts.push(options.reasoningEffort);
      calls++;
      if (hold) await new Promise(() => {});
      yield { type: "text-delta", text: "notes " + calls };
      yield { type: "finish", reason: { kind: "stop" } };
    } };
  };
  const catalog = await discoverDshModels({ llm });
  const book = new MeetingBook({ llm }, () => {});
  const id = book.start("Long session");
  for (let i = 0; i < 121; i++) book.record({ id: "n" + i, sourceText: "原文".repeat(65), createdAt: Date.now() });
  book.stop();
  const amount = book.read(id).calls;
  assert.ok(amount >= 4);
  book.generate(id, catalog, { ...model, reasoningEffort: "high" }, "zh-CN");
  await book.task;
  assert.equal(calls, amount);
  assert.deepEqual(efforts, Array(amount).fill("high"));
  assert.equal(book.read(id).summary.text, "notes " + amount);
  hold = true;
  book.generate(id, catalog, model, "zh-CN");
  book.cancel();
  await book.task;
  assert.equal(book.job.cancelled, true);
  assert.equal(book.read(id).summary.text, "notes " + amount);
  fs.appendFileSync(path.join(getRuntimeDir(), "meetings", id + ".jsonl"), '{"partial"');
  assert.equal(book.read(id).damaged, true);
  assert.equal(book.read(id).entries.length, 121);
  assert.throws(() => book.generate(id, catalog, model, "zh-CN"), /损坏/);
});
