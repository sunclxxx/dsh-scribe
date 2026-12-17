import assert from "node:assert/strict";
import { after, test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEFAULT_SETTINGS, exportHistoryText } from "../lib/defaults.js";
import { AppAudio } from "../lib/app-audio.js";
import { LiveDraft } from "../lib/drafts.js";
import { NativeOverlayController } from "../lib/runtime-builder.js";
import { canDisplayDirectly, discoverDshModels, resolveTranslationRoute } from "../lib/translator.js";
import { startCaptionHarness } from "./host-harness.mjs";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-scribe-latency-"));
process.env.DSH_HOME = home;
after(() => fs.rmSync(home, { recursive: true, force: true }));

async function withApps(t, overrides = {}, provider = {}) {
  const apps = new Map(), frames = [];
  t.mock.method(AppAudio.prototype, "start", function (name) {
    this.status = "ready";
    apps.set(name, this);
  });
  t.mock.method(NativeOverlayController.prototype, "sendRender", (...args) => frames.push(args));
  const host = await startCaptionHarness(t, {
    captionAudioSource: "msedge", meetingAudioSource: "wemeetapp",
    translateLiveDraft: true, translationEnabled: true, prioritizeLive: true, ...overrides
  }, provider);
  await host.state();
  const speak = (name, text, final = false, language = "en") => apps.get(name).acceptPhrase({
    type: "phrase", text, final, language, duration: final ? 1500 : 700, speaker: final ? 2 : null
  }, name === "wemeetapp");
  return { ...host, frames, bar: (...args) => speak("msedge", ...args), note: (...args) => speak("wemeetapp", ...args) };
}

// One token, a gate controlled by the test, then the rest of the translation.
function gated() {
  const calls = [];
  const provider = { async prepareCall(config) {
    return { config, async *stream({ messages, signal }) {
      const prompt = messages[0].content[0].text;
      const source = /<translate>(.*?)<\/translate>/u.exec(prompt)[1];
      let release;
      const done = new Promise(resolve => { release = resolve; });
      calls.push({ signal, source, prompt, release });
      yield { type: "text-delta", text: source.includes("Private") ? "会议" : "字幕" };
      await done;
      yield { type: "text-delta", text: "译文" };
      yield { type: "finish", reason: { kind: "stop" } };
    } };
  } };
  return { provider, calls };
}

test("uses the DSH chat catalog without an extra provider scan or synthetic routes", async () => {
  let reads = 0;
  const services = {
    llm: { listProviders: () => assert.fail("duplicate scan") },
    agentDefaultModel: { currentSelection: () => ({ provider: "p", model: "m" }) },
    modelController: { async catalog() {
      reads++;
      return { groups: [{ id: "empty", models: [] }, { id: "p", name: "Local", models: [
        { id: "m", name: "Fast", reasoning: { efforts: [{ id: "auto" }, { id: "high" }, { id: "default" }, { id: "off" }] } },
        { id: "n", name: "Fixed" }
      ] }], failures: [{ id: "removed", message: "not for the menu" }] };
    } }
  };
  const catalog = await discoverDshModels({ get: k => services[k] });
  assert.equal(reads, 1);
  assert.deepEqual(catalog.providers.map(p => p.id), ["p"]);
  assert.deepEqual(catalog.flatModels.map(m => m.id), ["m", "n"]);
  assert.deepEqual(catalog.flatModels[0].reasoning.efforts.map(e => e.id), ["high", "off"]);
  assert.equal(resolveTranslationRoute(DEFAULT_SETTINGS, catalog).effectiveReasoningEffort, "off");
  assert.equal(resolveTranslationRoute({ modelMode: "manual", provider: "p", model: "stale" }, catalog), null);
  services.modelController.catalog = async () => { throw new Error("Host unavailable"); };
  assert.equal((await discoverDshModels({ get: k => services[k] })).available, false);
});

test("both apps stream previews independently and promote the two live calls without leaking notes", async t => {
  const { provider, calls } = gated();
  const h = await withApps(t, {}, provider);
  const { data: { id } } = await h.invokeApi("POST", "/meetings", { action: "start" });
  const sse = h.openSseClient();
  h.bar("Browser content.");
  h.note("Private meeting.");
  await tick();
  const frame = h.frames.at(-1);
  assert.equal(frame[0].at(-1).translatedText, "会议");
  assert.equal(frame[3].captionItems.at(-1).translatedText, "字幕");
  assert.equal((await h.state()).live.translatedText, "字幕");
  assert.equal((await h.state()).status.activeTranslations, 2);
  assert.equal((await h.state()).meeting.active.count, 0);
  assert.equal(calls.length, 2);
  h.bar("Browser content.", true);
  h.note("Private meeting.", true);
  await tick();
  assert.equal(calls.length, 2);
  assert.equal((await h.state()).status.activeTranslations, 2);
  for (const call of calls) { assert.ok(!call.signal.aborted); call.release(); }
  await tick();
  const row = (await h.state()).history.at(-1);
  assert.equal(row.translatedText, "字幕译文");
  assert.equal(row.pending, false);
  assert.ok(row.firstVisibleMs >= 700 && row.finishedMs >= row.firstVisibleMs);
  h.bar("Next browser phrase.");
  h.note("Private follow-up.");
  await tick();
  assert.equal(calls.length, 4);
  assert.match(calls[2].prompt, /Browser content/);
  assert.match(calls[3].prompt, /Private meeting/);
  assert.doesNotMatch(calls[2].prompt, /Private/);
  assert.doesNotMatch(calls[3].prompt, /Browser/);
  for (const call of calls.slice(2)) call.release();
  await tick();
  h.note("Private follow-up.", true);
  h.bar("Next browser phrase.", true);
  await h.invokeApi("POST", "/meetings", { action: "stop", id });
  assert.equal(calls.length, 4);
  assert.ok(!sse.events.some(e => JSON.stringify(e.data).includes("Private")));
  assert.ok(!sse.events.some(e => JSON.stringify(e.data).includes("会议译文")));
  const saved = (await h.invokeApi("GET", "/meetings?id=" + id)).data.detail;
  assert.deepEqual(saved.entries.map(e => [e.sourceText, e.translatedText, e.speakerId]), [
    ["Private meeting.", "会议译文", 2], ["Private follow-up.", "会议译文", 2]
  ]);
  sse.close();
});

test("an unrelated catalog, account or settings refresh does not restart a live translation", async t => {
  const { provider, calls } = gated();
  const h = await withApps(t, { modelMode: "auto" }, provider);
  h.bar("Still the same speech.");
  await tick();
  for (const event of ["credentials/record-updated", "credentials/reference-updated", "llm/models-updated", "settings/document-updated"]) {
    await h.emitHostEvent(event, "unrelated");
    await tick();
    assert.equal(calls.length, 1);
    assert.ok(!calls[0].signal.aborted);
  }
  h.mockServices.agentDefaultModel.currentSelection = () => ({ provider: "codearts", model: "glm-5" });
  await h.emitHostEvent("settings/document-updated", "model");
  await tick();
  assert.ok(calls[0].signal.aborted);
  assert.equal(calls.length, 2);
  h.bar("Still the same speech.", true);
  calls.forEach(c => c.release());
  await tick();
  const row = (await h.state()).history.at(-1);
  assert.equal(row.translatedText, "字幕译文");
  assert.match(row.modelLabel, /CodeArts/);
});

test("a growing provisional sentence retains its stream and still translates the complete final", async t => {
  const { provider, calls } = gated();
  const h = await withApps(t, {}, provider);
  h.bar("The first.");
  await tick();
  h.bar("The first three words.");
  h.bar("The first three words.");
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signal.aborted, false);
  assert.equal((await h.state()).live.translatedText, "字幕");
  h.bar("The first three words.", true);
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[1].source, "The first three words.");
  calls.forEach(c => c.release());
  await tick();
  assert.equal((await h.state()).history[0].translatedText, "字幕译文");
});

test("a revised tail can only reuse a matching earlier prefix, never the discarded words", async () => {
  const s = { ...DEFAULT_SETTINGS, draftIntervalMs: 750 };
  const d = new LiveDraft(true);
  const previous = {};
  const recognize = (sourceText, time = Date.now()) => d.update({ sourceText, updatedAt: time, startedAt: time - 700 }, s);
  async function finish(source, translation, latencyMs) {
    recognize(source);
    d.start(s, previous, async (_text, _signal, delta) => {
      delta(translation);
      return { text: translation, latencyMs };
    }, () => {});
    await tick();
  }
  await finish("We discussed.", "我们讨论了。", 2400);
  recognize("We discussed next week.", d.completed.finishedAt + 400);
  assert.equal(d.dueAt(s), Infinity);
  recognize("We discussed next week.", d.lastAt + 1800);
  assert.ok(d.dueAt(s) <= d.live.updatedAt);
  await finish("We discussed next week.", "我们讨论了下周。", 180);
  recognize("We discussed next month.", d.lastAt + 800);
  assert.equal(d.live.translatedText, "我们讨论了。");
  assert.equal(d.dueAt(s), Infinity);
  const entry = { sourceText: "We discussed next month.", pending: true };
  assert.ok(!d.take(entry, previous, s).result);
  assert.equal(entry.translatedText, "我们讨论了。");
  assert.equal(d.earlier, null);
  await finish("We discussed.", "我们讨论了。", 180);
  await finish("We discussed next week.", "我们讨论了下周。", 180);
  const shortened = d.take({ sourceText: "We discussed.", pending: true }, previous, s);
  assert.equal(shortened.result.text, "我们讨论了。");
  await finish("We discussed.", "我们讨论了。", 180);
  await finish("We discussed next week.", "我们讨论了下周。", 180);
  recognize("My train is late.");
  assert.equal(d.live.translatedText, "");
  assert.equal(d.earlier, null);
});

test("a final period promotes an in-flight call, a question needs its own translation", async t => {
  const { provider, calls } = gated();
  const h = await withApps(t, {}, provider);
  h.bar("The test passed");
  await tick();
  h.bar("The test passed.", true);
  calls[0].release();
  await tick();
  assert.equal(calls.length, 1);
  assert.equal((await h.state()).history[0].translatedText, "字幕译文。");
  h.bar("The test failed");
  await tick();
  h.bar("The test failed?", true);
  await tick();
  assert.equal(calls[1].signal.aborted, true);
  assert.equal(calls[2].source, "The test failed?");
  calls.slice(1).forEach(c => c.release());
  await tick();
  assert.equal((await h.state()).history[1].translatedText, "字幕译文");
});

test("no draft survives a correction, empty result, history clear, pause or settings change", async t => {
  const { provider, calls } = gated();
  const h = await withApps(t, {}, provider);
  h.bar("Pending caption.");
  await tick();
  h.bar("Corrected caption.");
  assert.ok(calls[0].signal.aborted);
  assert.equal((await h.state()).live.translatedText, "");
  h.bar("", true);
  assert.equal((await h.state()).live, null);
  h.bar("Please clear this.");
  await tick();
  await h.invokeApi("POST", "/action", { action: "clear-history" });
  assert.equal((await h.state()).live, null);
  assert.ok(calls[1].signal.aborted);
  h.bar("Please pause.");
  await tick();
  h.native("pause_captions");
  await tick();
  assert.ok(calls[2].signal.aborted);
  assert.equal((await h.state()).live, null);
  h.native("pause_captions");
  await tick();
  h.bar("Please disable.");
  await tick();
  h.patch({ translationEnabled: false });
  assert.ok(calls[3].signal.aborted);
  calls.forEach(c => c.release());
  await tick();
  assert.equal((await h.state()).live.translatedText, "");
  h.bar("Please disable.", true);
  assert.equal((await h.state()).history[0].translatedText, "");
});

test("previews respect the same one or two slots as finals, with no hidden third stream", async t => {
  const { provider, calls } = gated();
  const h = await withApps(t, { prioritizeLive: false }, provider);
  h.bar("First.", true);
  h.bar("Next.");
  await tick();
  assert.equal(calls.length, 1);
  h.patch({ prioritizeLive: true });
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].source, "Next.");
  h.bar("Next.", true);
  h.bar("Third.");
  await tick();
  assert.equal(calls.length, 2);
  calls[1].release();
  await tick();
  assert.equal(calls.length, 3);
  assert.equal((await h.state()).status.activeTranslations, 2);
  h.bar("Third.", true);
  calls.forEach(c => c.release());
  await tick();
  const state = await h.state();
  assert.ok(state.history.every(e => e.translatedText === "字幕译文" && !e.pending));
  assert.equal(state.status.activeTranslations, 0);
});

test("only confirmed unmixed app speech can use direct display, including in translation-only mode", async t => {
  const row = { detectedLanguage: "zh-CN", sourceText: "大家好。" };
  const pass = (r, patch = {}) => canDisplayDirectly(r, { ...DEFAULT_SETTINGS, ...patch });
  assert.ok(pass(row));
  assert.equal(pass({ ...row, sourceText: "大家 hello" }), false);
  assert.equal(pass({ ...row, sourceText: "2026。" }), false);
  assert.equal(pass({ sourceText: "大家好。" }), false);
  for (const patch of [{ scene: "meeting" }, { sourceLanguage: "en" }, { targetLanguage: "zh-TW" },
    { directSameLanguage: false }, { customPrompt: "Use a formal tone" }, { translationEnabled: false },
    { glossary: [{ source: "大家", target: "各位", scope: "*", language: "zh-CN" }] }]) assert.equal(pass(row, patch), false);
  assert.ok(pass({ detectedLanguage: "en", sourceText: "Thank you." }, { targetLanguage: "en" }));
  assert.ok(pass({ detectedLanguage: "ja", sourceText: "会議です。" }, { targetLanguage: "ja" }));
  assert.ok(pass({ detectedLanguage: "ko", sourceText: "감사합니다." }, { targetLanguage: "ko" }));
  const h = await withApps(t, { displayMode: "translation-only" });
  h.bar("大家好。", false, "zh-CN");
  assert.equal(h.frames.at(-1)[0].at(-1).translatedText, "大家好。");
  h.bar("大家好。", true, "zh-CN");
  assert.equal(h.recordedCalls.length, 0);
  assert.equal((await h.state()).history[0].direct, true);
  h.bar("大家好。", false, "zh-CN");
  h.bar("大家 hello。", true, "zh-CN");
  await tick();
  assert.equal(h.recordedCalls.length, 1);
  assert.notEqual((await h.state()).history[1].translatedText, "大家好。");
  h.patch({ directSameLanguage: false });
  h.bar("开会了。", true, "zh-CN");
  await tick();
  assert.equal(h.recordedCalls.length, 2);
});

test("app drafts use audio updates to coalesce revisions and only finals when previews are off", async t => {
  const d = new LiveDraft(true);
  const s = { ...DEFAULT_SETTINGS, draftIntervalMs: 750 };
  d.update({ sourceText: "We can.", updatedAt: Date.now() }, s);
  d.start(s, null, async () => ({ text: "可以。", latencyMs: 200 }), () => {});
  await tick();
  d.update({ sourceText: "We can start.", updatedAt: d.lastAt + 800 }, s);
  assert.equal(d.dueAt(s), Infinity);
  d.update({ sourceText: "We can start now.", updatedAt: d.lastAt + 1601 }, s);
  assert.ok(d.dueAt(s) <= d.live.updatedAt);
  const h = await withApps(t, { translateLiveDraft: false });
  h.bar("An intermediate phrase.");
  await tick();
  assert.equal(h.recordedCalls.length, 0);
  h.bar("A final phrase.", true);
  await tick();
  assert.equal(h.recordedCalls.length, 1);
  assert.equal((await h.state()).history[0].sourceText, "A final phrase.");
});

test("pausing a system meeting keeps an independent browser visible and its context intact", async t => {
  const h = await withApps(t, { meetingAudioSource: "system", speakerRecognition: false });
  h.bar("Earlier browser text.", true);
  await tick();
  const { data: { id } } = await h.invokeApi("POST", "/meetings", { action: "start" });
  h.caption("Private meeting text.");
  h.caption("");
  await tick();
  h.native("pause_meeting", { id });
  await tick();
  assert.equal(h.frames.at(-1)[3].captionItems[0]?.sourceText, "Earlier browser text.");
  h.bar("Next browser words.");
  await tick();
  const input = h.recordedCalls.at(-1).messages[0].content[0].text;
  assert.match(input, /Earlier browser text/);
  assert.doesNotMatch(input, /Private meeting/);
  h.native("pause_meeting", { id });
  await tick();
  h.caption("New meeting paragraph.");
  await tick();
  assert.doesNotMatch(h.recordedCalls.at(-1).messages[0].content[0].text, /Private meeting|browser/);
  await h.invokeApi("POST", "/meetings", { action: "stop", id });
});

test("same-language captions display and export one copy, also when the speaker is named", async t => {
  const h = await withApps(t);
  const { data: { id } } = await h.invokeApi("POST", "/meetings", { action: "start" });
  h.bar("字幕内容。", true, "zh-CN");
  h.note("会议内容。", true, "zh-CN");
  const frame = h.frames.at(-1);
  assert.equal(frame[3].captionItems[0].translatedText, "");
  assert.equal(frame[0][0].translatedText, "");
  assert.equal(h.recordedCalls.length, 0);
  await h.invokeApi("POST", "/meetings", { action: "stop", id });
  for (const format of ["srt", "md", "txt"]) {
    const body = exportHistoryText((await h.state()).history, format);
    assert.equal(body.match(/字幕内容/g).length, 1);
    const { data } = await h.invokeApi("GET", "/meetings?id=" + id + "&format=" + format);
    assert.equal(data.content.match(/会议内容/g).length, 1);
    assert.match(data.content, /说话人 2/);
  }
});

test("incremental caption events reconstruct the exact SSE window including a smaller history limit", async t => {
  const h = await withApps(t, { translationEnabled: false, maxHistoryEntries: 50 });
  const sse = h.openSseClient();
  for (let i = 0; i < 143; i++) h.bar("Line " + i, true);
  let rows = [];
  for (const {event, data} of sse.events) {
    assert.notEqual(event, "transcript");
    if (event === "entry") {
      assert.equal(data.live, null);
      rows = [...rows, data.entry].slice(-data.limit);
    }
  }
  assert.deepEqual(rows, (await h.state()).history);
  assert.equal(rows.length, 50);
  sse.close();
});
