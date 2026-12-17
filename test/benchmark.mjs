// Replay identical UI Automation snapshots through the real host and queue.
// All translation responses are local. This benchmark does not open a window.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { startCaptionHarness } from "./host-harness.mjs";
import { NativeOverlayController } from "../lib/runtime-builder.js";
import { AppAudio } from "../lib/app-audio.js";

const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-captions-benchmark-"));
const previousHome = process.env.DSH_HOME;
process.env.DSH_HOME = tempHome;
after(() => {
  if (previousHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = previousHome;
  fs.rmSync(tempHome, { recursive: true, force: true });
});

const lines = ["Ready?", "Let's go.", "太好了。", "Start now!", "看到结果了吗？", "Yes."];
const results = [];
for (const [mode, settings, input, expected] of [
  ["ordered", { translateLiveDraft: false }, lines.join(" ") + " Next", lines],
  ["live-priority", { translateLiveDraft: false, prioritizeLive: true }, lines.join(" ") + " Next", lines],
  ["final-only", { translateLiveDraft: false }, "Hi", ["Hi"]],
  ["preview", { translateLiveDraft: true }, "Hi", ["Hi"]]
]) {
  test(mode, { timeout: 12000 }, async (t) => {
    let calls = 0;
    const host = await startCaptionHarness(t, {
      pauseCommitMs: expected.length === 1 ? 1300 : 5000,
      ...settings
    }, {
      async prepareCall(config) {
        return { config, async *stream({ signal }) {
          calls++;
          await delay(120, undefined, { signal });
          yield { type: "text-delta", text: "模" };
          await delay(80, undefined, { signal });
          yield { type: "text-delta", text: "拟" };
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    await host.state(); // Exclude model discovery and plugin startup.
    const start = Date.now();
    host.caption(input, start);
    while (Date.now() - start < 9000) {
      await delay(10);
      const { history } = await host.state();
      if (history.length < expected.length || history.some((e) => e.pending)) continue;
      assert.deepEqual(history.map((e) => e.sourceText), expected);
      assert.ok(history.every((e) => e.translatedText === "模拟" && Number.isFinite(e.firstVisibleMs)));
      assert.equal(calls, expected.length);
      const latest = history.at(-1);
      results.push({
        mode, calls, latestFirstTextMs: latest.firstVisibleMs,
        latestQueueMs: latest.queueWaitMs, allFinalMs: Date.now() - start
      });
      return;
    }
    assert.fail("Replay did not finish within 9 seconds");
  });
}

// Replay fixed decoder events, independent of Windows audio devices and
// installed ASR models. Time the first frame handed to the native bridge.
for (const mode of ["app-final-only", "app-preview", "app-same-language"]) {
  test(mode, { timeout: 5000 }, async t => {
    let audio, start, visible, calls = 0;
    t.mock.method(AppAudio.prototype, "start", function () { audio = this; this.status = "ready"; });
    t.mock.method(NativeOverlayController.prototype, "sendRender", items => {
      if (items.at(-1)?.translatedText) visible ??= Date.now() - start;
    });
    const local = mode === "app-same-language";
    const host = await startCaptionHarness(t, {
      captionAudioSource: "msedge", prioritizeLive: true, displayMode: "translation-only",
      translateLiveDraft: mode !== "app-final-only"
    }, {
      async prepareCall(config) {
        return { config, async *stream({ signal }) {
          calls++;
          await delay(120, undefined, { signal });
          yield { type: "text-delta", text: "你" };
          await delay(80, undefined, { signal });
          yield { type: "text-delta", text: "好。" };
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    await host.state();
    start = Date.now();
    const phrase = { text: local ? "你好。" : "Hello.", language: local ? "zh-CN" : "en" };
    await delay(700);
    audio.acceptPhrase({ ...phrase, duration: 700, final: false });
    await delay(900);
    assert.equal(visible == null, mode === "app-final-only");
    audio.acceptPhrase({ ...phrase, duration: 1600, final: true });
    for (let i = 0; i < 150; i++) {
      await delay(10);
      const row = (await host.state()).history[0];
      if (row?.pending) continue;
      assert.equal(calls, local ? 0 : 1);
      assert.equal(row.translatedText, "你好。");
      assert.ok(Number.isFinite(visible));
      results.push({ mode, calls, latestFirstTextMs: visible, latestQueueMs: row.queueWaitMs, allFinalMs: Date.now() - start });
      return;
    }
    assert.fail("Application replay did not complete");
  });
}

const revisions = [];
for (const incrementalTranslation of [false, true]) {
  test(incrementalTranslation ? "revision-incremental" : "revision-full", async (t) => {
    const input = [];
    const host = await startCaptionHarness(t, {
      incrementalTranslation, draftIntervalMs: 300, pauseCommitMs: 4000, contextLines: 0
    }, {
      async prepareCall(config) {
        return { config, async *stream(options) {
          const prompt = options.messages[0].content[0].text;
          const source = /<translate>(.*?)<\/translate>/.exec(prompt)[1];
          input.push(source);
          const result = source.startsWith("We") ? "议程已定。" : source.startsWith("The")
            ? (source.endsWith(",") ? "记录已准备好，" : "记录已准备好，开始下个议题。") : "开始下个议题。";
          yield { type: "text-delta", text: result };
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    await host.state();
    const replay = async (text) => {
      host.caption(text);
      for (let i = 0; i < 100; i++) {
        await delay(10);
        const { live } = await host.state();
        if (live?.translatedText && !live.pending) break;
      }
    };
    await replay("We have finished the agenda");
    host.caption("We have finished the agenda.");
    host.caption("");
    await delay(10);
    const clause = "The notes for the next part of our weekly meeting are ready,";
    await replay(clause);
    host.caption(clause + " start the next topic.");
    host.caption("");
    await delay(15);
    const { history } = await host.state();
    assert.deepEqual(history.map((e) => e.translatedText), ["议程已定。", "记录已准备好，开始下个议题。"]);
    assert.equal(input.length, incrementalTranslation ? 3 : 4);
    revisions.push({ incrementalTranslation, requests: input.length, sourceCharacters: input.join("").length });
  });
}
after(() => { console.table(results); console.table(revisions); });
