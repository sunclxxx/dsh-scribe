import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL, fileURLToPath } from "node:url";
import { promisify } from "node:util";
import vm from "node:vm";

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-captions-test-"));
process.env.DSH_HOME = tmpHome;
process.env.DSH_CAPTIONS_DISABLE_WATCH = "1";

const {
  DEFAULT_SETTINGS,
  exportHistoryText,
  getRuntimeDir,
  getSettingsFilePath,
  loadSettings,
  sanitizeSettings,
  saveSettings
} = await import("../lib/defaults.js");
const { CaptionSegmenter, isSystemIdlePlaceholder, splitTailSentences } = await import("../lib/segmenter.js");
const {
  DshSubtitleTranslator,
  cleanTranslationOutput,
  discoverDshModels,
  resolveTranslationRoute
} = await import("../lib/translator.js");
const {
  NativeOverlayController,
  ensureOverlayExecutable,
  getOverlayExePath,
  getRuntimeStatus,
  getSourceFingerprint
} = await import("../lib/runtime-builder.js");
const { createMockLlm, createHostHarness, startCaptionHarness } = await import("./host-harness.mjs");

const CSC_PATH = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
const HAS_WINDOWS_CSC = process.platform === "win32" && fs.existsSync(CSC_PATH);
const cliManifest = process.env.DSH_CLI_PACKAGE_JSON || (process.env.APPDATA &&
  path.join(process.env.APPDATA, "npm/node_modules/@deepseek-ai/dsh/package.json"));

after(() => {
  fs.rmSync(tmpHome, { recursive: true, force: true });
});

describe("1. lib/defaults.js — sanitization, export, persistence", () => {
  it("sanitizes unified bounds, multi-monitor negative coords, -1 sentinel, scale & reasoningEffort", () => {
    const cleaned = sanitizeSettings({
      fontSize: 999,
      opacity: 5,
      overlayWidth: 3000,
      secondaryFontScale: 0.745,
      reasoningEffort: "xhigh",
      displayMode: "bilingual-source-first",
      targetLanguage: "ja",
      customPrompt: "Keep API terms\r\nuntranslated",
      overlayX: -2560,
      overlayY: -120
    });
    assert.equal(cleaned.fontSize, 42);
    assert.equal(cleaned.opacity, 5);
    assert.equal(cleaned.overlayWidth, 1600);
    assert.equal(cleaned.secondaryFontScale, 0.75);
    assert.equal(cleaned.reasoningEffort, "xhigh");
    assert.equal(cleaned.displayMode, "bilingual-source-first");
    assert.equal(cleaned.targetLanguage, "ja");
    assert.equal(cleaned.customPrompt, "Keep API terms\nuntranslated");
    assert.equal(cleaned.overlayX, -2560);
    assert.equal(cleaned.overlayY, -120);

    const minBounds = sanitizeSettings({
      fontSize: 1,
      opacity: 999,
      overlayWidth: 100,
      secondaryFontScale: 0.55,
      overlayX: -20000,
      overlayY: 20000
    });
    assert.equal(minBounds.fontSize, 13);
    assert.equal(minBounds.opacity, 100);
    assert.equal(minBounds.overlayWidth, 420);
    assert.equal(minBounds.secondaryFontScale, 0.55);
    assert.equal(minBounds.overlayX, -20000);
    assert.equal(minBounds.overlayY, 20000);

    const rejected = sanitizeSettings({
      overlayX: -20001,
      overlayY: 20001,
      secondaryFontScale: 1.5,
      reasoningEffort: "bad effort!"
    });
    assert.equal(rejected.overlayX, -1);
    assert.equal(rejected.overlayY, -1);
    assert.equal(rejected.secondaryFontScale, DEFAULT_SETTINGS.secondaryFontScale);
    assert.equal(rejected.reasoningEffort, "auto");

    const sentinel = sanitizeSettings({ overlayX: -1, overlayY: -1 }, minBounds);
    assert.equal(sentinel.overlayX, -1);
    assert.equal(sentinel.overlayY, -1);
  });

  it("exports empty history, monotonic non-overlapping SRT cues, MD, and TXT", () => {
    assert.equal(exportHistoryText([], "srt"), "");
    assert.equal(exportHistoryText([], "md"), "");
    assert.equal(exportHistoryText([], "txt"), "");

    const srtOut = exportHistoryText(
      [
        {
          sourceText: "Hello everyone.",
          translatedText: "大家好。",
          startedAt: 1000,
          createdAt: 1500
        },
        {
          sourceText: "Let's test DeepSeek Harness.",
          translatedText: "让我们测试一下 DeepSeek Harness。",
          startedAt: 3200,
          createdAt: 3800
        }
      ],
      "srt"
    );
    assert.match(srtOut, /00:00:00,000 --> 00:00:02,120/);
    assert.match(srtOut, /大家好。/);
    assert.match(srtOut, /Hello everyone\./);

    // Same startedAt across multiple entries must produce strictly monotonic non-overlapping cues
    const sameTsSrt = exportHistoryText(
      [
        { sourceText: "Cue one", translatedText: "第一句", startedAt: 5000, createdAt: 5000 },
        { sourceText: "Cue two", translatedText: "第二句", startedAt: 5000, createdAt: 5000 },
        { sourceText: "Cue three", translatedText: "第三句", startedAt: 5000, createdAt: 5000 }
      ],
      "srt"
    );
    const ranges = [...sameTsSrt.matchAll(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/g)];
    assert.equal(ranges.length, 3);
    const toMs = (s) => {
      const [hms, ms] = s.split(",");
      const [h, m, sec] = hms.split(":").map(Number);
      return ((h * 60 + m) * 60 + sec) * 1000 + Number(ms);
    };
    for (let i = 0; i < ranges.length; i++) {
      const start = toMs(ranges[i][1]);
      const end = toMs(ranges[i][2]);
      assert.ok(end > start, `cue ${i + 1} end must exceed start`);
      if (i > 0) {
        const prevEnd = toMs(ranges[i - 1][2]);
        assert.ok(start > prevEnd, `cue ${i + 1} start (${start}) must be strictly after cue ${i} end (${prevEnd})`);
      }
    }

    const sample = [
      { sourceText: "Hello world.", translatedText: "你好世界。", startedAt: 1000, createdAt: 1700000000000 },
      { sourceText: "Only source line.", translatedText: "", startedAt: 2000, createdAt: 1700000001000 }
    ];
    const mdOut = exportHistoryText(sample, "md");
    assert.match(mdOut, /^# 听译助手 · 实时字幕记录/);
    assert.match(mdOut, /- \*\*\[\d{2}:\d{2}:\d{2}\]\*\* 你好世界。\n  > Hello world\./);
    assert.match(mdOut, /- \*\*\[\d{2}:\d{2}:\d{2}\]\*\* Only source line\./);

    const txtOut = exportHistoryText(sample, "txt");
    assert.match(txtOut, /\[\d{2}:\d{2}:\d{2}\] 你好世界。\n       Hello world\./);
    assert.match(txtOut, /\[\d{2}:\d{2}:\d{2}\] Only source line\./);
  });

  it("reports component readiness without printing the prompt or term text", async () => {
    const root = path.join(tmpHome, "cli");
    const runtime = path.join(root, "dsh-captions");
    fs.mkdirSync(runtime, { recursive: true });
    fs.writeFileSync(path.join(runtime, "settings.json"), JSON.stringify({
      glossary: [{ scope: "*", language: "zh-CN", source: "private-term", target: "private-target" }],
      customPrompt: "private-prompt"
    }));
    const cli = fileURLToPath(new URL("../bin/dsh-scribe.js", import.meta.url));
    const { stdout } = await promisify(execFile)(process.execPath, [cli, "status"],
      { env: { ...process.env, DSH_HOME: root }, windowsHide: true });
    assert.doesNotMatch(stdout, /private-/);
    const data = JSON.parse(stdout);
    assert.equal(data.settings.hasCustomPrompt, true);
    assert.equal(data.settings.glossaryCount, 1);
    assert.equal(data.runtime.speakerReady, false);
    assert.equal(data.runtime.appAudioReady, false);
  });

  it("both setup scripts reject missing or empty assets despite ready markers", {
    skip: process.platform !== "win32" && "Requires Windows PowerShell"
  }, async () => {
    const root = path.join(tmpHome, "install-check");
    const runtime = path.join(root, "dsh-captions");
    const env = { ...process.env, DSH_HOME: root };
    const run = (file, ...args) => promisify(execFile)(file, args, { env, windowsHide: true, timeout: 15000 });
    const setup = name => run("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-File", fileURLToPath(new URL(`../bin/setup-${name}.ps1`, import.meta.url)));
    const status = async () => JSON.parse((await run(process.execPath,
      fileURLToPath(new URL("../bin/dsh-scribe.js", import.meta.url)), "status")).stdout).runtime;
    const touch = (name, data = "1") => {
      const file = path.join(runtime, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data);
    };
    for (const file of ["speaker-v1/ready", "speaker-v1/Scripts/python.exe", "speech-v1/ready", "speech-v1/tokens.txt"]) touch(file);
    touch("speech-v1/model.int8.onnx", "");
    await assert.rejects(setup("speakers"), /speaker\.onnx/);
    await assert.rejects(setup("app-audio"), /model\.int8\.onnx/);
    const incomplete = await status();
    assert.equal(incomplete.speakerReady, false);
    assert.equal(incomplete.appAudioReady, false);
    touch("speaker-v1/speaker.onnx");
    touch("speech-v1/model.int8.onnx");
    for (const name of ["speakers", "app-audio"]) assert.match((await setup(name)).stdout, /already installed/);
    const complete = await status();
    assert.equal(complete.speakerReady, true);
    assert.equal(complete.appAudioReady, true);
  });

  it("recovers from corrupt settings.json and cleans up temp files on saveSettings", () => {
    const settingsPath = getSettingsFilePath();
    fs.mkdirSync(getRuntimeDir(), { recursive: true });
    fs.writeFileSync(settingsPath, "{not-valid-json", "utf8");
    const recovered = loadSettings();
    assert.deepEqual(recovered, { ...DEFAULT_SETTINGS, captionAudioSource: "", meetingAudioSource: "" });

    const saved = saveSettings({ fontSize: 24, overlayX: -800 });
    assert.equal(saved.fontSize, 24);
    assert.equal(loadSettings().overlayX, -800);
    const leftovers = fs.readdirSync(getRuntimeDir()).filter((f) => f.endsWith(".tmp"));
    assert.equal(leftovers.length, 0);

    // Force renameSync failure by replacing settings.json with a directory and verify .tmp cleanup
    fs.rmSync(settingsPath, { force: true });
    fs.mkdirSync(settingsPath);
    assert.throws(() => saveSettings({ fontSize: 22 }));
    const afterErrLeftovers = fs.readdirSync(getRuntimeDir()).filter((f) => f.endsWith(".tmp"));
    assert.equal(afterErrLeftovers.length, 0);
    fs.rmSync(settingsPath, { recursive: true, force: true });
    saveSettings(DEFAULT_SETTINGS);
  });

  it("fits same-frame SRT cues before the next observation and exports only finished translations", () => {
    const list = [
      { startedAt: 0, createdAt: 900, sourceText: "One", pending: true, translatedText: "partial draft" },
      { startedAt: 0, createdAt: 900, sourceText: "Two", error: "max tokens", translatedText: "partial result" },
      { startedAt: 100, createdAt: 1000, sourceText: "Three", translatedText: "三" }
    ];
    const srt = exportHistoryText(list, "srt");
    assert.match(srt, /00:00:00,000 --> 00:00:00,045/);
    assert.match(srt, /00:00:00,050 --> 00:00:00,095/);
    assert.match(srt, /00:00:00,100 --> 00:00:03,300/);
    for (const format of ["srt", "md", "txt"]) {
      const content = exportHistoryText(list, format);
      assert.doesNotMatch(content, /partial/);
      assert.match(content, /One[\s\S]+Two[\s\S]+三[\s\S]+Three/);
    }
  });
});

describe("2. lib/segmenter.js — abbreviations, CJK, soft/force splits, reset & scroll-off", () => {
  it("separates short dialogue while keeping punctuation groups, titles and decimal numbers intact", () => {
    assert.deepEqual(splitTailSentences("好。是吗？！当然。下一步"), {
      committed: ["好。", "是吗？！", "当然。"], active: "下一步"
    });
    assert.deepEqual(splitTailSentences('Hi! Dr. Lee said "Yes." It costs 3.50 today.'), {
      committed: ["Hi!", 'Dr. Lee said "Yes."'], active: "It costs 3.50 today."
    });
    assert.deepEqual(splitTailSentences("Yes. No. Okay.", { minSentenceChars: 7 }), {
      committed: ["Yes. No."], active: "Okay."
    });
    assert.deepEqual(splitTailSentences("No. Try No. 4 first. Okay."), {
      committed: ["No.", "Try No. 4 first."], active: "Okay."
    });
    const line = "长".repeat(300);
    const split = splitTailSentences(line + "\n继续");
    assert.equal(split.committed.join(""), line);
    assert.ok(split.committed.every((s) => s.length <= 135));
  });

  it("commits the last words on a buffer reset and accepts the same utterance again", () => {
    const seg = new CaptionSegmenter();
    seg.ingest("谢谢大家", 1000);
    assert.deepEqual(seg.ingest("", 1100).committed, [
      { seq: 1, sourceText: "谢谢大家", startedAt: 1000, createdAt: 1100 }
    ]);
    assert.equal(seg.ingest("", 1200).changed, false);
    assert.equal(seg.ingest("谢谢大家", 1300).active.startedAt, 1300);
    const idle = seg.ingest("Ready to caption", 1400);
    assert.equal(idle.committed[0].seq, 2);
    assert.equal(idle.committed[0].sourceText, "谢谢大家");
    seg.ingest("此前的文字", 1500);
    seg.discardCurrentBuffer();
    assert.equal(seg.ingest("此前的文字。新的一句", 1600).active.sourceText, "新的一句");
  });

  it("handles idle placeholders, abbreviations, decimals, closing quotes, CJK punctuation", () => {
    assert.equal(isSystemIdlePlaceholder("Ready to show live captions in English"), true);
    assert.equal(isSystemIdlePlaceholder("准备就绪，可显示实时字幕"), true);
    assert.equal(isSystemIdlePlaceholder("已准备好在 简体中文(中国大陆) 中显示实时字幕"), true);
    assert.equal(isSystemIdlePlaceholder("Welcome to the keynote presentation today"), false);

    const abbrTail =
      "Prof. Lee and Dr. Smith at Acme Inc. and Widget Ltd. in the U.S. etc. see Fig. 2 Vol. 3 No. 4 at 3.14 ratio. Now next sentence starts";
    const abbrRes = splitTailSentences(abbrTail, { minSentenceChars: 12 });
    assert.equal(abbrRes.committed.length, 1);
    assert.equal(
      abbrRes.committed[0],
      "Prof. Lee and Dr. Smith at Acme Inc. and Widget Ltd. in the U.S. etc. see Fig. 2 Vol. 3 No. 4 at 3.14 ratio."
    );
    assert.equal(abbrRes.active, "Now next sentence starts");

    const quoteRes = splitTailSentences('He said "Hello world today." And she smiled back.', {
      minSentenceChars: 10
    });
    assert.deepEqual(quoteRes.committed, ['He said "Hello world today."']);
    assert.equal(quoteRes.active, "And she smiled back.");

    const cjkRes = splitTailSentences("大家好欢迎来到今天的直播现场。接下来我们看第一个演示！大家现在都准备好了吗？现在开始", {
      minSentenceChars: 10
    });
    assert.deepEqual(cjkRes.committed, [
      "大家好欢迎来到今天的直播现场。",
      "接下来我们看第一个演示！",
      "大家现在都准备好了吗？"
    ]);
    assert.equal(cjkRes.active, "现在开始");
  });

  it("handles maxLiveChars soft/force splitting, silence flush, reset, and tail-anchor continuity", () => {
    const softComma = splitTailSentences(
      "This is a continuous unpunctuated clause that keeps going on, and then continues further into the tail",
      { maxLiveChars: 70 }
    );
    assert.equal(softComma.committed.length, 1);
    assert.ok(softComma.committed[0].endsWith(","));
    assert.equal(softComma.active, "and then continues further into the tail");

    const hardToken = splitTailSentences("A".repeat(85), { maxLiveChars: 50 });
    assert.deepEqual(hardToken.committed, ["A".repeat(50)]);
    assert.equal(hardToken.active, "A".repeat(35));

    const seg = new CaptionSegmenter({ minSentenceChars: 12, maxLiveChars: 90 });
    assert.equal(seg.ingest("Ready to caption", 100).idlePlaceholder, "Ready to caption");
    const r1 = seg.ingest("Dr. Smith welcomed everyone to the summit", 200);
    assert.equal(r1.committed.length, 0);
    assert.equal(r1.active.sourceText, "Dr. Smith welcomed everyone to the summit");

    const r2 = seg.ingest("Dr. Smith welcomed everyone to the summit. Now we begin part one", 500);
    assert.equal(r2.committed.length, 1);
    assert.equal(r2.committed[0].sourceText, "Dr. Smith welcomed everyone to the summit.");
    assert.equal(r2.active.sourceText, "Now we begin part one");

    assert.equal(seg.flushOnSilence(1000, 1200), null);
    const flushed = seg.flushOnSilence(1800, 1200);
    assert.equal(flushed.sourceText, "Now we begin part one");
    assert.equal(seg.activeText, "");

    // Top scroll-off keeps continuity via tail anchor
    const r3 = seg.ingest("welcomed everyone to the summit. Now we begin part one\nHere comes a brand new line", 2200);
    assert.equal(r3.committed.length, 0);
    assert.equal(r3.active.sourceText, "Here comes a brand new line");

    // Completely unrelated replacement resets anchor cleanly
    const r4 = seg.ingest("Completely different audio stream started", 2600);
    assert.equal(r4.active.sourceText, "Completely different audio stream started");

    seg.reset();
    assert.equal(seg.committedPrefix, "");
    assert.equal(seg.anchorTail, "");
    assert.equal(seg.activeText, "");
    assert.equal(seg.seq, 0);
  });

  it("handles R2-A10 silence-flush orphan punctuation, UTF-16 surrogate pairs, repeated-line scroll-off, and <16-char punctuation revision", () => {
    // 1) Silence flush followed by ASR appending "." -> no orphan "." in next active tail
    const seg1 = new CaptionSegmenter();
    seg1.ingest("Wait a moment", 1000);
    const flushed1 = seg1.flushOnSilence(2500, 1200);
    assert.equal(flushed1.sourceText, "Wait a moment");
    const afterFlush = seg1.ingest("Wait a moment. And then we go on", 3000);
    assert.equal(afterFlush.committed.length, 0);
    assert.equal(afterFlush.active.sourceText, "And then we go on");

    // 2) UTF-16 surrogate pair safety on maxLiveChars softCut
    const emojiTail = `${"一".repeat(39)}${"😀".repeat(5)}`;
    const emojiRes = splitTailSentences(emojiTail, { maxLiveChars: 40 });
    assert.equal(emojiRes.committed.length, 1);
    assert.equal(emojiRes.committed[0], "一".repeat(39));
    assert.equal(emojiRes.active, "😀".repeat(5));
    // Verify zero unpaired UTF-16 surrogates
    assert.equal(Buffer.from(emojiRes.committed[0], "utf16le").toString("utf16le"), emojiRes.committed[0]);
    assert.equal(Buffer.from(emojiRes.active, "utf16le").toString("utf16le"), emojiRes.active);
    assert.equal(emojiRes.committed[0].isWellFormed?.() ?? true, true);
    assert.equal(emojiRes.active.isWellFormed?.() ?? true, true);

    // 3) Scroll-off repeated-line anchor does not skip intermediate lines
    const seg2 = new CaptionSegmenter({ minSentenceChars: 8 });
    const s1 = seg2.ingest("Okay. Alpha line one.\nOkay. Beta line two.\nGamma active", 100);
    assert.deepEqual(
      s1.committed.map((c) => c.sourceText),
      ["Okay. Alpha line one.", "Okay. Beta line two."]
    );
    assert.equal(s1.active.sourceText, "Gamma active");

    const s2 = seg2.ingest("Alpha line one.\nOkay. Beta line two.\nGamma active.\nDelta next", 400);
    assert.deepEqual(
      s2.committed.map((c) => c.sourceText),
      ["Gamma active."]
    );
    assert.equal(s2.active.sourceText, "Delta next");

    // 4) <16-char committed punctuation revision ("Hello world." -> "Hello world, next line")
    const seg3 = new CaptionSegmenter({ minSentenceChars: 8 });
    seg3.ingest("Hello world.", 100);
    const f3 = seg3.flushOnSilence(2000, 1200);
    assert.equal(f3.sourceText, "Hello world.");
    const rev = seg3.ingest("Hello world, next line", 2300);
    assert.equal(rev.committed.length, 0);
    assert.equal(rev.active.sourceText, "next line");
  });
});

describe("3. lib/translator.js — discovery, routing, caching, cancellation & thinking edge cases", () => {
  it("streams listed routes through the installed DSH LlmRuntime and rejects unlisted IDs", {
    skip: (!cliManifest || !fs.existsSync(cliManifest)) && "DSH CLI not installed; set DSH_CLI_PACKAGE_JSON to its package.json"
  }, async () => {
    const sdk = createRequire(path.resolve(cliManifest));
    const { Context } = await import(pathToFileURL(sdk.resolve("@deepseek-ai/cordis")).href);
    const { LlmRuntime, LlmAdapter } = await import(pathToFileURL(sdk.resolve("@deepseek-ai/dsh-llm")).href);
    const app = new Context();
    const fiber = await app.plugin(LlmRuntime);
    const dispatched = [];
    class LocalAdapter extends LlmAdapter {
      async listModels(provider) {
        return provider === "listed" ? [{ provider, id: "model-a", name: "Model A" }] : [];
      }
      async resolveModel(provider, id) {
        return { provider, id, name: id, reasoning: { efforts: [{ id: "quick", name: "Quick" }] } };
      }
      async *stream(options) {
        dispatched.push([options.provider, options.model, options.reasoningEffort]);
        yield { type: "block-start", index: 0, blockType: "text" };
        yield { type: "text-delta", index: 0, text: "本地测试" };
        yield { type: "block-end", index: 0, block: { type: "text", text: "本地测试" } };
        yield { type: "finish", reason: { kind: "stop" } };
      }
    }
    try {
      app.llm.registerAdapter(["listed", "unlisted"], new LocalAdapter());
      const translator = new DshSubtitleTranslator(app);
      for (const [provider, model] of [["listed", "model-a"], ["unlisted", "custom/v2"]]) {
        const settings = { ...DEFAULT_SETTINGS, modelMode: "manual", provider, model };
        const catalog = await discoverDshModels(app, settings);
        const task = translator.translateStream({ sourceText: "Sample caption", settings, catalog });
        if (provider === "listed") assert.equal((await task).text, "本地测试");
        else await assert.rejects(task, /模型不可用/);
      }
      assert.deepEqual(dispatched, [["listed", "model-a", "quick"]]);
    } finally { await fiber.dispose(); }
  });

  it("uses the current adapter's capabilities when an advertised reasoning level or token budget changes", async () => {
    const oldReasoning = { efforts: [{ id: "high" }], defaultEffort: "high" };
    const catalog = { flatModels: [{ provider: "p", id: "m", reasoning: oldReasoning }] };
    let info = { reasoning: oldReasoning, defaultMaxTokens: 512 };
    const options = [];
    const llm = { async prepareCall(config, _signal, configure) {
      return { config: { ...config, ...configure({ maxTokens: 384 }, info) }, async *stream(opts) {
        options.push(opts);
        yield { type: "text-delta", text: "ok" };
        yield { type: "finish", reason: { kind: "stop" } };
      } };
    } };
    const translator = new DshSubtitleTranslator({ llm });
    const request = { settings: { ...DEFAULT_SETTINGS, reasoningEffort: "high" }, catalog };
    await translator.translateStream({ ...request, sourceText: "High effort" });
    assert.equal(options[0].maxTokens, 512);
    assert.equal(options[0].reasoningEffort, "high");
    info = { defaultMaxTokens: 192 };
    await translator.translateStream({ ...request, sourceText: "Replacement adapter" });
    assert.equal(options[1].reasoningEffort, undefined);
    assert.equal(options[1].maxTokens, 192);
  });
  it("omits empty providers, rejects stale settings and bounds legacy model lookups", async () => {
    let active = 0, peak = 0;
    const calls = [];
    const { llm } = createMockLlm({
      listProviders: () => [{ id: "empty" }, { id: "many" }],
      listModels: (p) => p === "empty" ? [] : Array.from({ length: 20 }, (_, i) => ({ id: "m" + i })),
      async resolveModelInfo(p, id) {
        peak = Math.max(peak, ++active);
        calls.push([p, id]);
        await new Promise((resolve) => setImmediate(resolve));
        active--;
        return { reasoning: { efforts: [{ id: "quick" }, { id: "deep" }], defaultEffort: "deep" } };
      }
    });
    const settings = { ...DEFAULT_SETTINGS, modelMode: "manual", provider: "empty", model: "custom/v2" };
    const catalog = await discoverDshModels({ llm }, settings);
    assert.equal(catalog.flatModels.length, 20);
    assert.deepEqual(catalog.providers.map(p => p.id), ["many"]);
    assert.equal(calls.length, 20);
    assert.ok(peak <= 6);
    assert.equal(resolveTranslationRoute(settings, catalog), null);
    assert.equal(resolveTranslationRoute(DEFAULT_SETTINGS, catalog).provider, "many");
    assert.equal(resolveTranslationRoute(DEFAULT_SETTINGS, catalog).effectiveReasoningEffort, "quick");
    await assert.rejects(new DshSubtitleTranslator({ llm }).translateStream({ sourceText: "A sentence", settings, catalog }), /模型不可用/);
  });

  it("keys cached translations on the actual context, including all eight selected lines", async () => {
    const { llm, recordedCalls } = createMockLlm();
    const catalog = await discoverDshModels({ llm });
    const translator = new DshSubtitleTranslator({ llm });
    const request = { sourceText: "It was a bank.", settings: { ...DEFAULT_SETTINGS, contextLines: 8 }, catalog };
    const context = Array.from({ length: 8 }, (_, i) => ({ sourceText: "Line " + i }));
    await translator.translateStream({ ...request, contextItems: context });
    assert.match(recordedCalls[0].messages[0].content[0].text, /Line 0[\s\S]*Line 7/);
    const changed = context.map((c, i) => i === 0 ? { ...c, translatedText: "河岸" } : c);
    assert.equal((await translator.translateStream({ ...request, contextItems: changed })).cached, false);
    assert.equal((await translator.translateStream({ ...request, contextItems: changed })).cached, true);
    await translator.translateStream({ ...request, contextItems: [
      { sourceText: "Earlier <word>", translatedText: "ancienne traduction", targetLanguage: "fr" }
    ] });
    assert.match(recordedCalls[2].messages[0].content[0].text, /Earlier &lt;word&gt;/);
    assert.doesNotMatch(recordedCalls[2].messages[0].content[0].text, /ancienne traduction/);
    const off = { ...request, settings: { ...request.settings, contextLines: 0 } };
    await translator.translateStream({ ...off, contextItems: context });
    assert.doesNotMatch(recordedCalls[3].messages[0].content[0].text, /<context>/);
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(translator.translateStream({ ...off, signal: ac.signal, onDelta: assert.fail }), { name: "AbortError" });
  });

  it("times out an adapter that never settles and allows the following translation", async (t) => {
    const nativeTimer = globalThis.setTimeout;
    let expire, entered;
    const preparing = new Promise((resolve) => { entered = resolve; });
    t.mock.method(globalThis, "setTimeout", (fn, ms, ...args) => {
      if (ms === 22000) expire = fn;
      return nativeTimer(fn, ms, ...args);
    });
    let stalled = true;
    const llm = { async prepareCall(config) {
      if (stalled) { entered(); await new Promise(() => {}); }
      return { config, async *stream() {
        yield { type: "block-end", index: 0, block: { type: "text", text: "完成" } };
        yield { type: "finish", reason: { kind: "stop" } };
      } };
    } };
    const translator = new DshSubtitleTranslator({ llm });
    const request = { sourceText: "Sample", settings: DEFAULT_SETTINGS, catalog: { flatModels: [{ id: "m", provider: "p" }] } };
    const first = translator.translateStream(request);
    await preparing;
    expire();
    await assert.rejects(first, /请求超时/);
    stalled = false;
    assert.equal((await translator.translateStream(request)).text, "完成");
    assert.equal(translator.lastError, "");
  });

  it("releases uncooperative adapters on cancellation and suppresses late output and incomplete translations", async () => {
    const catalog = { available: true, flatModels: [{ id: "m", provider: "p" }] };
    for (const stall of ["prepare", "stream"]) {
      let release, entered;
      const pending = new Promise((resolve) => { release = resolve; });
      const ready = new Promise((resolve) => { entered = resolve; });
      let streamCalls = 0;
      const llm = {
        async prepareCall(config) {
          if (stall === "prepare") { entered(); await pending; }
          return { config, async *stream() {
            streamCalls++;
            entered();
            await pending;
            yield { type: "text-delta", text: "late result" };
          } };
        }
      };
      const translator = new DshSubtitleTranslator({ llm });
      const ac = new AbortController();
      const result = translator.translateStream({
        sourceText: "A sentence", settings: DEFAULT_SETTINGS, catalog, signal: ac.signal, onDelta: assert.fail
      });
      await ready;
      ac.abort();
      try {
        await assert.rejects(result, { name: "AbortError" });
      } finally {
        release();
      }
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(streamCalls, stall === "prepare" ? 0 : 1);
      assert.equal(translator.cache.size, 0);
    }
    let sendFinish = true;
    const llm = { async prepareCall(config) { return { config, async *stream() {
      for (const text of ["<th", "ink>working", "</think>", "译"]) yield { type: "text-delta", text };
      if (sendFinish) yield { type: "finish", reason: { kind: "max-tokens" } };
    } }; } };
    const translator = new DshSubtitleTranslator({ llm });
    const partials = [];
    await assert.rejects(translator.translateStream({
      sourceText: "Another line", settings: DEFAULT_SETTINGS, catalog, onDelta: (v) => partials.push(v)
    }), /token 上限/);
    assert.deepEqual(partials, ["译"]);
    sendFinish = false;
    await assert.rejects(translator.translateStream({
      sourceText: "Another line", settings: DEFAULT_SETTINGS, catalog
    }), /结束标记/);
    assert.equal(translator.cache.size, 0);
  });

  it("strips <think> tags, discovers multi-provider models, routes auto/manual, and caches hits", async () => {
    assert.equal(cleanTranslationOutput("<think>analyzing grammar...</think>实时双语字幕"), "实时双语字幕");
    assert.equal(cleanTranslationOutput("<think>still thinking"), "");

    const { llm, recordedCalls } = createMockLlm();
    const mockServices = {
      llm,
      agentDefaultModel: {
        currentSelection: () => ({ provider: "deepseek-account", model: "deepseek-reasoner" })
      }
    };

    const catalog = await discoverDshModels({ get: (k) => mockServices[k] });
    assert.equal(catalog.providers.length, 3);
    assert.equal(catalog.flatModels.length, 4);

    const autoRoute = resolveTranslationRoute(DEFAULT_SETTINGS, catalog);
    assert.equal(autoRoute.provider, "deepseek-account");
    assert.equal(autoRoute.model, "deepseek-chat");
    assert.equal(autoRoute.effectiveReasoningEffort, "off");

    const manualRoute = resolveTranslationRoute(
      { ...DEFAULT_SETTINGS, modelMode: "manual", provider: "workbuddy", model: "claude-sonnet-4", reasoningEffort: "high" },
      catalog
    );
    assert.equal(manualRoute.provider, "workbuddy");
    assert.equal(manualRoute.model, "claude-sonnet-4");
    assert.equal(manualRoute.effectiveReasoningEffort, "high");

    // A missing manual provider must never send captions to another adapter.
    const fallbackRoute = resolveTranslationRoute(
      { ...DEFAULT_SETTINGS, modelMode: "manual", provider: "removed-provider", model: "gone" },
      catalog
    );
    assert.equal(fallbackRoute, null);

    const streamedPartials = [];
    const translator = new DshSubtitleTranslator({ get: (k) => mockServices[k] });
    const transRes = await translator.translateStream({
      sourceText: "Hello, live captions are ready!",
      settings: { ...DEFAULT_SETTINGS, modelMode: "manual", provider: "codearts", model: "glm-5", reasoningEffort: "auto" },
      catalog,
      contextItems: [{ sourceText: "Previous line", translatedText: "上一句" }],
      onDelta: (p) => streamedPartials.push(p)
    });
    assert.equal(transRes.text, "你好，实时字幕已就绪！");
    assert.equal(transRes.reasoningEffort, "off");
    assert.deepEqual(streamedPartials, ["你好，", "你好，实时字幕已就绪！"]);
    assert.equal(recordedCalls[0].maxTokens, 384);
    assert.equal(Object.isFrozen(recordedCalls[0].signal), false);

    // Second identical request hits cache without calling prepareCall again
    const cachedPartials = [];
    const cachedRes = await translator.translateStream({
      sourceText: "Hello, live captions are ready!",
      settings: { ...DEFAULT_SETTINGS, modelMode: "manual", provider: "codearts", model: "glm-5", reasoningEffort: "auto" },
      catalog,
      contextItems: [{ sourceText: "Previous line", translatedText: "上一句" }],
      onDelta: (p) => cachedPartials.push(p)
    });
    assert.equal(cachedRes.cached, true);
    assert.equal(cachedRes.latencyMs, 0);
    assert.equal(recordedCalls.length, 1);
    assert.deepEqual(cachedPartials, ["你好，实时字幕已就绪！"]);

    // Changing reasoningEffort to "high" bypasses "off" cache and bumps maxTokens to >= 2048
    const highRes = await translator.translateStream({
      sourceText: "Hello, live captions are ready!",
      settings: { ...DEFAULT_SETTINGS, modelMode: "manual", provider: "codearts", model: "glm-5", reasoningEffort: "high" },
      catalog
    });
    assert.equal(highRes.cached, false);
    assert.equal(highRes.reasoningEffort, "high");
    assert.equal(recordedCalls.length, 2);
    assert.equal(recordedCalls[1].maxTokens, 2048);
  });

  it("aborts resolveModelInfo via AbortSignal on timeout and preserves listModels reasoning fallback", async () => {
    let observedSignal = null;
    const llm = {
      listProviders: () => [{ id: "p1", name: "Provider 1" }],
      async listModels() {
        return [
          {
            provider: "p1",
            id: "m1",
            name: "Model 1",
            reasoning: {
              efforts: [
                { id: "off", name: "Off" },
                { id: "medium", name: "Medium" }
              ],
              defaultEffort: "medium"
            }
          }
        ];
      },
      resolveModelInfo(_pid, _id, signal) {
        observedSignal = signal;
        return new Promise(() => {
          // Intentionally hang until timeout aborts signal
        });
      }
    };

    const catalog = await discoverDshModels({ get: (k) => (k === "llm" ? llm : null) });
    assert.ok(observedSignal instanceof AbortSignal);
    assert.equal(observedSignal.aborted, true);
    assert.equal(catalog.flatModels.length, 1);
    assert.deepEqual(catalog.flatModels[0].reasoning, {
      efforts: [
        { id: "off", name: "Off" },
        { id: "medium", name: "Medium" }
      ],
      defaultEffort: "medium"
    });
  });

  it("handles AbortError cancellation, thinkingActive maxTokens scaling, and empty/max-tokens errors", async () => {
    const calls = [];
    let streamMode = "slow-abort";
    const llm = {
      listProviders: () => [{ id: "p1", name: "P1" }],
      async listModels() {
        return [{ provider: "p1", id: "m1", name: "M1" }];
      },
      async resolveModelInfo() {
        return {
          provider: "p1",
          id: "m1",
          defaultMaxTokens: 8192,
          reasoning: {
            efforts: [
              { id: "off", name: "Off" },
              { id: "high", name: "High" }
            ],
            defaultEffort: "high"
          }
        };
      },
      async prepareCall(config, _signal, configure) {
        const info = await this.resolveModelInfo();
        const { provider, model, ...controls } = config;
        const adjusted = configure(controls, info);
        return {
          config: { provider, model, ...adjusted },
          async *stream(options) {
            calls.push(options);
            if (streamMode === "slow-abort") {
              yield { type: "text-delta", index: 0, text: "部分" };
              if (options.signal.aborted) {
                const err = new Error("aborted");
                err.name = "AbortError";
                throw err;
              }
              await new Promise((_, reject) => {
                options.signal.addEventListener("abort", () => {
                  const err = new Error("aborted");
                  err.name = "AbortError";
                  reject(err);
                });
              });
            } else if (streamMode === "terminal-aborted") {
              yield { type: "finish", reason: { kind: "aborted", failure: { message: "cancelled" } } };
            } else if (streamMode === "max-tokens-empty") {
              yield { type: "text-delta", index: 0, text: "<think>long reasoning..." };
              yield { type: "finish", reason: { kind: "max-tokens" } };
            } else if (streamMode === "think-only") {
              yield { type: "text-delta", index: 0, text: "<think>only thoughts</think>" };
              yield { type: "finish", reason: { kind: "stop" } };
            } else if (streamMode === "empty") {
              yield { type: "finish", reason: { kind: "stop" } };
            }
          }
        };
      }
    };

    const ctx = { get: (k) => (k === "llm" ? llm : null) };
    const catalog = await discoverDshModels(ctx);
    const translator = new DshSubtitleTranslator(ctx);
    const highSettings = {
      ...DEFAULT_SETTINGS,
      modelMode: "manual",
      provider: "p1",
      model: "m1",
      reasoningEffort: "high"
    };

    // External AbortController cancellation preserves lastError
    const ac = new AbortController();
    const p = translator.translateStream({
      sourceText: "Cancel me mid-stream",
      settings: highSettings,
      catalog,
      signal: ac.signal,
      onDelta: () => ac.abort()
    });
    await assert.rejects(p, (err) => err.name === "AbortError");
    assert.equal(translator.lastError, "");
    // defaultMaxTokens=8192 should be capped at 4096 when thinkingActive=true
    assert.equal(calls[0].maxTokens, 4096);

    streamMode = "terminal-aborted";
    await assert.rejects(
      translator.translateStream({ sourceText: "Term abort", settings: highSettings, catalog }),
      (err) => err.name === "AbortError"
    );

    streamMode = "max-tokens-empty";
    await assert.rejects(
      translator.translateStream({ sourceText: "Max tokens hit", settings: highSettings, catalog }),
      /token 上限/
    );

    streamMode = "think-only";
    await assert.rejects(
      translator.translateStream({ sourceText: "Think only", settings: highSettings, catalog }),
      /仅输出了思考过程/
    );

    streamMode = "empty";
    await assert.rejects(
      translator.translateStream({ sourceText: "Empty", settings: highSettings, catalog }),
      /空译文/
    );
  });

  it("supports route.reasoning fallback, deep-thinking timeout selection, sourceLanguage/customPrompt cache isolation, and final-chunk abort guard", async () => {
    const calls = [];
    const seenTimeouts = [];
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;
    let finalChunkAc = null;
    let mode = "normal";

    const llm = {
      listProviders: () => [{ id: "p1", name: "P1" }],
      async listModels() {
        return [
          {
            provider: "p1",
            id: "m1",
            name: "M1",
            reasoning: {
              efforts: [
                { id: "off", name: "Off" },
                { id: "high", name: "High" }
              ],
              defaultEffort: "high"
            }
          }
        ];
      },
      async resolveModelInfo() {
        return null; // Simulate missing resolveModelInfo so route.reasoning fallback is exercised
      },
      async prepareCall(config, _signal, configure) {
        const { provider, model, ...controls } = config;
        // Pass undefined modelInfo so prepareCall must fall back to route.reasoning
        const adjusted = configure(controls, undefined);
        return {
          config: { provider, model, ...adjusted },
          async *stream(options) {
            calls.push(options);
            yield { type: "text-delta", index: 0, text: `译文-${calls.length}` };
            if (mode === "abort-on-finish" && finalChunkAc) {
              finalChunkAc.abort();
            }
            yield { type: "finish", reason: { kind: "stop" } };
          }
        };
      }
    };

    const ctx = { get: (k) => (k === "llm" ? llm : null) };
    const catalog = await discoverDshModels(ctx);
    const translator = new DshSubtitleTranslator(ctx);

    const baseSettings = {
      ...DEFAULT_SETTINGS,
      modelMode: "manual",
      provider: "p1",
      model: "m1",
      reasoningEffort: "default", // Resolves to route's defaultEffort ("high") -> 45000ms timeout
      sourceLanguage: "en",
      targetLanguage: "zh-CN",
      customPrompt: "Term A"
    };

    globalThis.setTimeout = (fn, ms, ...args) => {
      if (ms === 22000 || ms === 45000) seenTimeouts.push(ms);
      return origSetTimeout(fn, ms, ...args);
    };
    try {
      const r1 = await translator.translateStream({ sourceText: "Same text", settings: baseSettings, catalog });
      assert.equal(r1.reasoningEffort, "high");
      assert.equal(seenTimeouts[0], 45000, "wantsDeepThinking must use route.effectiveReasoningEffort");

      // sourceLanguage isolation (R2-A09)
      const r2 = await translator.translateStream({
        sourceText: "Same text",
        settings: { ...baseSettings, sourceLanguage: "ja" },
        catalog
      });
      assert.equal(r2.cached, false);
      assert.equal(calls.length, 2);

      // customPrompt isolation (R2-A09)
      const r3 = await translator.translateStream({
        sourceText: "Same text",
        settings: { ...baseSettings, customPrompt: "Term B" },
        catalog
      });
      assert.equal(r3.cached, false);
      assert.equal(calls.length, 3);

      // "off" effectiveReasoningEffort uses 22000ms timeout
      await translator.translateStream({
        sourceText: "Fast text",
        settings: { ...baseSettings, reasoningEffort: "off" },
        catalog
      });
      assert.equal(seenTimeouts[seenTimeouts.length - 1], 22000);
    } finally {
      globalThis.setTimeout = origSetTimeout;
      globalThis.clearTimeout = origClearTimeout;
    }

    // Challenger Bug 3: aborting on the final finish chunk must reject AbortError and NOT cache partial output
    mode = "abort-on-finish";
    finalChunkAc = new AbortController();
    await assert.rejects(
      translator.translateStream({
        sourceText: "Final chunk abort test",
        settings: baseSettings,
        catalog,
        signal: finalChunkAc.signal
      }),
      (err) => err.name === "AbortError"
    );

    mode = "normal";
    finalChunkAc = null;
    const retryAfterAbort = await translator.translateStream({
      sourceText: "Final chunk abort test",
      settings: baseSettings,
      catalog
    });
    assert.equal(retryAfterAbort.cached, false);
  });
});

describe("4. lib/index.js — HTTP/SSE routes, theme, serialized queue, models-updated & overlay IPC sync", () => {
  it("previews stable short phrases and promotes an identical in-flight request to the final caption", async (t) => {
    const requests = [];
    let release;
    const blocked = new Promise((resolve) => { release = resolve; });
    const host = await startCaptionHarness(t, { pauseCommitMs: 500, draftIntervalMs: 300 }, {
      async prepareCall(config) {
        return { config, async *stream(options) {
          requests.push(options);
          yield { type: "text-delta", text: "你" };
          await blocked;
          yield { type: "text-delta", text: "好" };
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    host.caption("Hi");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests.length, 0);
    await new Promise((resolve) => setTimeout(resolve, 365));
    const preview = await host.state();
    assert.equal(preview.live.translatedText, "你");
    assert.equal(preview.history.length, 0);
    await new Promise((resolve) => setTimeout(resolve, 190));
    const during = await host.state();
    assert.equal(during.history[0].pending, true);
    assert.equal(during.history[0].translatedText, "你");
    assert.equal(during.live, null);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    const after = await host.state();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].signal.aborted, false);
    assert.equal(after.history[0].translatedText, "你好");
    assert.equal(after.history[0].pending, false);
    assert.ok(after.history[0].firstVisibleMs >= 300);
  });

  it("renders the first draft token immediately and keeps the original model timings after completion", async (t) => {
    let release;
    const blocked = new Promise((resolve) => { release = resolve; });
    const renders = [];
    t.mock.method(NativeOverlayController.prototype, "sendRender", (items) => renders.push(items));
    let calls = 0;
    const host = await startCaptionHarness(t, {}, {
      async prepareCall(config) {
        calls++;
        return { config, async *stream() {
          yield { type: "text-delta", text: "好" };
          await blocked;
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    await host.state();
    const sse = host.openSseClient();
    try {
      host.caption("Yes!");
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(renders.at(-1).at(-1).translatedText, "好");
      assert.ok(sse.events.some((e) => e.event === "live" && e.data.live?.translatedText === "好"));
      await new Promise((resolve) => setTimeout(resolve, 15));
      release();
      await new Promise((resolve) => setImmediate(resolve));
      host.caption("");
      const state = await host.state();
      assert.equal(calls, 1);
      assert.equal(state.history[0].cached, false);
      assert.ok(state.history[0].latencyMs > 0);
      assert.equal(state.status.lastLatencyMs, state.history[0].latencyMs);
      assert.equal(state.history[0].translatedText, "好");
    } finally { release(); sse.close(); }
  });

  it("uses one FIFO worker and a newest-first worker while preserving history order and cancelling both", async (t) => {
    const requests = [];
    const host = await startCaptionHarness(t, { translateLiveDraft: false, prioritizeLive: true }, {
      async prepareCall(config) {
        return { config, async *stream(options) {
          const prompt = options.messages[0].content[0].text;
          const source = /<translate>(.*?)<\/translate>/.exec(prompt)[1];
          await new Promise((release) => requests.push({ source, release, signal: options.signal }));
          yield { type: "text-delta", text: "译 " + source };
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    const tick = () => new Promise((resolve) => setImmediate(resolve));
    const lines = ["One.", "Two.", "Three.", "Four.", "Five."];
    host.caption(lines.join(" ") + " Continuing");
    await tick();
    assert.deepEqual(requests.map((r) => r.source), ["One.", "Five."]);
    assert.equal((await host.state()).status.queuedTranslations, 3);
    requests[1].release();
    await tick();
    assert.equal(requests[2].source, "Four.");
    assert.equal((await host.state()).history[4].translatedText, "译 Five.");
    requests[0].release();
    await tick();
    assert.equal(requests[3].source, "Two.");
    host.patch({ prioritizeLive: false });
    requests[3].release();
    await tick();
    assert.equal(requests.length, 4);
    requests[2].release();
    await tick();
    assert.equal(requests[4].source, "Three.");
    requests[4].release();
    await tick();
    assert.deepEqual((await host.state()).history.map((e) => e.translatedText), lines.map((s) => "译 " + s));
    host.patch({ prioritizeLive: true });
    host.caption(lines.join(" ") + " Continuing. Six. Seven. More");
    await tick();
    assert.equal(requests.length, 7);
    await host.invokeApi("POST", "/action", { action: "clear-history" });
    for (const r of requests.slice(5)) {
      assert.equal(r.signal.aborted, true);
      r.release();
    }
    await tick();
    assert.deepEqual((await host.state()).history, []);
  });

  it("does not delay a manually selected route for an unrelated slow catalog", async (t) => {
    let release;
    const delayed = new Promise((resolve) => { release = resolve; });
    const host = await startCaptionHarness(t, { modelMode: "manual", provider: "workbuddy", model: "available/v2" }, {
      async listModels(p) {
        if (p === "codearts") await delayed;
        return p === "workbuddy" ? [{ id: "available/v2" }] : [];
      }
    });
    try {
      host.caption("Yes!");
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(host.recordedCalls.length, 1);
      assert.equal(host.recordedCalls[0].provider, "workbuddy");
      assert.equal(host.recordedCalls[0].model, "available/v2");
    } finally { release(); }
  });

  it("keeps translating during a routine refresh but waits after the DSH default changes", async (t) => {
    const host = await startCaptionHarness(t, { translateLiveDraft: false });
    await host.state();
    const tick = () => new Promise((resolve) => setImmediate(resolve));
    const original = host.llm.listModels;
    let release;
    const delayed = new Promise((resolve) => { release = resolve; });
    host.llm.listModels = async (id) => {
      if (id === "codearts") await delayed;
      return original(id);
    };
    const refreshing = host.invokeApi("GET", "/models");
    try {
      host.caption("One. Two.");
      await tick();
      assert.equal(host.recordedCalls.length, 1);
      host.mockServices.agentDefaultModel.currentSelection = () => ({ provider: "codearts", model: "glm-5" });
      host.caption("One. Two. Three.");
      await tick();
      assert.equal(host.recordedCalls.length, 1);
    } finally { release(); await refreshing; }
    await tick();
    assert.equal(host.recordedCalls.length, 2);
    assert.equal(host.recordedCalls[1].provider, "codearts");
  });

  it("starts capture during model discovery and coalesces refreshes without losing adapter changes", async (t) => {
    saveSettings({ ...DEFAULT_SETTINGS, translateLiveDraft: false });
    let release;
    const discovery = new Promise((resolve) => { release = resolve; });
    let scans = 0;
    let overlay;
    t.mock.method(NativeOverlayController.prototype, "start", async function () {
      overlay = this;
      this.child = { exitCode: null };
    });
    t.mock.method(NativeOverlayController.prototype, "stop", async function () { this.child = null; });
    const host = createHostHarness({
      listProviders: () => [{ id: "p" }],
      async listModels() {
        const generation = ++scans;
        await discovery;
        return [{ id: "m" + generation }];
      }
    });
    try {
      const reads = [host.invokeApi("GET", "/state"), host.invokeApi("GET", "/models")];
      const changed = host.emitHostEvent("llm/models-updated", "p");
      const toggle = await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
      assert.equal(toggle.data.status.running, true);
      overlay.emit("raw_caption", { text: "Caption before provider is ready", ts: Date.now() });
      assert.equal(host.openSseClient().events[0].data.live.sourceText, "Caption before provider is ready");
      release();
      await changed;
      for (const result of await Promise.all(reads)) assert.equal(result.data.catalog.flatModels[0].id, "m2");
      await host.invokeApi("GET", "/state");
      assert.equal(scans, 2);
      await host.invokeApi("GET", "/models");
      assert.equal(scans, 3);
    } finally { release(); await host.cleanup(); }
  });

  it("restarts a pending translation in the new language and cancels active and queued work when disabled", async () => {
    saveSettings(DEFAULT_SETTINGS);
    let enterStream;
    const started = () => new Promise((resolve) => { enterStream = resolve; });
    let hold = true;
    const signals = [];
    const host = createHostHarness({ async prepareCall(config) {
      return { config, async *stream(options) {
        signals.push(options.signal);
        yield { type: "text-delta", text: hold ? "old partial" : "新しい訳文" };
        if (hold) {
          enterStream();
          await new Promise(() => {}); // Adapter deliberately ignores cancellation.
        }
        yield { type: "finish", reason: { kind: "stop" } };
      } };
    } });
    try {
      const waiting = started();
      const first = host.invokeApi("POST", "/test-translate", { text: "First caption" });
      await waiting;
      hold = false;
      await host.invokeApi("POST", "/settings", { targetLanguage: "ja" });
      const translated = (await first).data.entry;
      assert.equal(translated.translatedText, "新しい訳文");
      assert.equal(translated.pending, false);
      assert.ok(translated.firstTextMs >= 0 && translated.firstTextMs <= translated.latencyMs);
      assert.equal(signals[0].aborted, true);
      assert.equal(signals.length, 2);

      hold = true;
      const waitingAgain = started();
      const active = host.invokeApi("POST", "/test-translate", { text: "Second caption" });
      await waitingAgain;
      const queued = host.invokeApi("POST", "/test-translate", { text: "Third caption" });
      assert.equal((await host.invokeApi("GET", "/state")).data.status.queuedTranslations, 1);
      await host.invokeApi("POST", "/settings", { translationEnabled: false });
      assert.equal((await active).status, 409);
      assert.equal((await queued).status, 409);
      assert.equal((await host.invokeApi("POST", "/test-translate", {})).status, 409);
      assert.equal(signals.length, 3);
      const state = (await host.invokeApi("GET", "/state")).data;
      assert.equal(state.history.length, 3);
      assert.equal(state.history[0].translatedText, "新しい訳文");
      assert.ok(state.history.slice(1).every((e) => !e.pending && !e.translatedText));
    } finally { await host.cleanup(); }
  });

  it("isolates ASR revisions, keeps the final utterance on stop, and excludes cleared text from subsequent snapshots", async (t) => {
    saveSettings(DEFAULT_SETTINGS);
    let overlay, firstToken;
    const streaming = new Promise((resolve) => { firstToken = resolve; });
    t.mock.method(NativeOverlayController.prototype, "start", async function () {
      overlay = this;
      this.child = { exitCode: null };
    });
    t.mock.method(NativeOverlayController.prototype, "stop", async function () { this.child = null; });
    let draftSignal;
    const host = createHostHarness({ async prepareCall(config) { return {
      config, async *stream(options) {
        draftSignal = options.signal;
        yield { type: "text-delta", text: "旧草稿" };
        firstToken();
        await new Promise(() => {});
      }
    }; } });
    try {
      await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
      const emit = (text) => overlay.emit("raw_caption", { text, ts: Date.now() });
      const state = async () => (await host.invokeApi("GET", "/state")).data;
      emit("Original live words");
      await streaming;
      emit("Revised utterance");
      assert.equal(draftSignal.aborted, true);
      assert.equal((await state()).live.translatedText, "");
      await host.invokeApi("POST", "/settings", { translationEnabled: false });
      await host.invokeApi("POST", "/action", { action: "clear-history" });
      emit("Revised utterance. Brand new words");
      assert.equal((await state()).live.sourceText, "Brand new words");
      await host.invokeApi("POST", "/toggle", { target: "captions", enabled: false });
      emit("Late IPC frame");
      const stopped = await state();
      assert.equal(stopped.live, null);
      assert.deepEqual(stopped.history.map((e) => e.sourceText), ["Brand new words"]);
      assert.equal(stopped.history[0].pending, false);
      assert.equal((await host.invokeApi("GET", "/export?format=txt")).data.count, 1);
    } finally { await host.cleanup(); }
  });

  it("uses the authenticated DSH 0.3 owner directly and closes the event stream when the peer expires", async () => {
    const host = createHostHarness();
    const controller = new AbortController();
    const owner = { principal: { kind: "owner" }, signal: controller.signal };
    const state = peer => host.invokeApi("GET", "/state", undefined, undefined, {}, peer);
    try {
      assert.equal(host.registeredRoute.auth, "required");
      assert.equal((await state({ principal: { kind: "guest" } })).status, 403);
      assert.equal((await state({})).status, 403);
      host.setAuth(false); // no secondary admission when DSH already gave the route a peer
      assert.equal((await state(owner)).status, 200);
      assert.equal((await host.invokeApi("POST", "/settings", { orbEnabled: false }, undefined,
        { origin: "http://invalid.example", host: "localhost" }, owner)).status, 403);
      const stream = host.openSseClient(owner);
      assert.equal(stream.statusCode, 200);
      assert.equal(stream.closed, false);
      controller.abort();
      assert.equal(stream.closed, true);
      assert.equal(stream.res.listenerCount("close"), 0);
      assert.equal((await state(owner)).status, 403);
    } finally { await host.cleanup(); }
  });

  it("enforces auth fence, /state, /models, /settings, /theme, /action, /export & invalid JSON", async () => {
    saveSettings(DEFAULT_SETTINGS);
    const host = createHostHarness();
    try {
      host.setAuth(false);
      const denied = await host.invokeApi("GET", "/state");
      assert.equal(denied.status, 403);
      host.setAuth(true);

      const sse = host.openSseClient();
      assert.equal(sse.statusCode, 200);
      assert.equal(sse.events[0].event, "init");
      assert.ok(sse.events[0].data.catalog, "init SSE must include catalog payload");

      const stateRes = await host.invokeApi("GET", "/state");
      assert.equal(stateRes.status, 200);
      assert.equal(stateRes.data.catalog.flatModels.length, 4);

      const modelsRes = await host.invokeApi("GET", "/models");
      assert.equal(modelsRes.status, 200);
      assert.equal(modelsRes.data.activeRoute.model, "deepseek-chat");

      // Invalid JSON body -> 400 Invalid JSON body (R2-A03)
      const badJson = await host.invokeApi("POST", "/settings", undefined, "{bad json");
      assert.equal(badJson.status, 400);
      assert.match(badJson.data.error, /Invalid JSON body/);

      // Non-object JSON payloads (null, [], "str") -> 400
      for (const nonObj of ["null", "[1,2]", '"hello"']) {
        const res = await host.invokeApi("POST", "/settings", undefined, nonObj);
        assert.equal(res.status, 400);
      }

      // Malformed URL -> 400
      const badUrlRes = await host.invokeApi("GET", "http://[::1");
      assert.equal(badUrlRes.status, 400);

      // Cross-origin POST -> 403; loopback same-origin -> 200
      const csrfDenied = await host.invokeApi("POST", "/theme", { resolvedDark: true }, undefined, {
        origin: "https://evil.example",
        host: "127.0.0.1:3000"
      });
      assert.equal(csrfDenied.status, 403);
      const loopbackAllowed = await host.invokeApi("POST", "/theme", { resolvedDark: true }, undefined, {
        origin: "http://localhost:3000",
        host: "127.0.0.1:3000"
      });
      assert.equal(loopbackAllowed.status, 200);

      // POST /theme preserves "system" on bare resolvedDark
      assert.equal(loadSettings().dshThemeMode, "system");
      const keepSys = await host.invokeApi("POST", "/theme", { resolvedDark: true });
      assert.equal(keepSys.status, 200);
      assert.equal(keepSys.data.dshThemeMode, "system");
      assert.equal(loadSettings().dshThemeMode, "system");

      // Explicit mode changes dshThemeMode and broadcasts SSE settings
      const sseBeforeTheme = sse.events.length;
      const setDark = await host.invokeApi("POST", "/theme", { mode: "dark" });
      assert.equal(setDark.data.dshThemeMode, "dark");
      assert.equal(loadSettings().dshThemeMode, "dark");
      assert.ok(sse.events.slice(sseBeforeTheme).some((e) => e.event === "settings" && e.data.settings.dshThemeMode === "dark"));

      // Now bare resolvedDark updates non-system theme
      const setLight = await host.invokeApi("POST", "/theme", { resolvedDark: false });
      assert.equal(setLight.data.dshThemeMode, "light");

      // Switch back to system
      await host.invokeApi("POST", "/theme", { mode: "system" });
      assert.equal(loadSettings().dshThemeMode, "system");

      // POST /settings updates and persists
      const updateRes = await host.invokeApi("POST", "/settings", {
        modelMode: "manual",
        provider: "workbuddy",
        model: "claude-sonnet-4",
        targetLanguage: "zh-CN",
        clickThrough: true,
        overlayX: -1200,
        overlayY: 400
      });
      assert.equal(updateRes.status, 200);
      assert.equal(loadSettings().provider, "workbuddy");
      assert.equal(loadSettings().overlayX, -1200);

      // POST /action center-overlay & reveal-system-captions broadcast settings SSE
      const sseBeforeCenter = sse.events.length;
      const centerRes = await host.invokeApi("POST", "/action", { action: "center-overlay" });
      assert.equal(centerRes.status, 200);
      assert.equal(centerRes.data.settings.overlayX, -1);
      assert.equal(centerRes.data.settings.overlayY, -1);
      assert.ok(sse.events.slice(sseBeforeCenter).some((e) => e.event === "settings"));

      const revealRes = await host.invokeApi("POST", "/action", { action: "reveal-system-captions" });
      assert.equal(revealRes.status, 200);
      assert.equal(revealRes.data.settings.hideSystemCaptions, false);

      // Unknown action -> 400
      const unknownAct = await host.invokeApi("POST", "/action", { action: "nope" });
      assert.equal(unknownAct.status, 400);

      // /test-translate + /export (srt, md, txt)
      const testTrans = await host.invokeApi("POST", "/test-translate", {
        text: "Real-time AI subtitles inside DeepSeek Harness."
      });
      assert.equal(testTrans.status, 200);
      assert.equal(testTrans.data.entry.translatedText, "你好，实时字幕已就绪！");

      for (const fmt of ["srt", "md", "txt"]) {
        const exp = await host.invokeApi("GET", `/export?format=${fmt}`);
        assert.equal(exp.status, 200);
        assert.equal(exp.data.format, fmt);
        assert.equal(exp.data.count, 1);
        assert.match(exp.data.content, /你好，实时字幕已就绪！/);
      }

      // llm/models-updated listener refreshes catalog & broadcasts SSE catalog event
      const sseBeforeModels = sse.events.length;
      await host.emitHostEvent("llm/models-updated");
      await new Promise((r) => setTimeout(r, 15));
      assert.ok(sse.events.slice(sseBeforeModels).some((e) => e.event === "catalog"));

      // clear-history empties transcript
      await host.invokeApi("POST", "/action", { action: "clear-history" });
      const emptyExp = await host.invokeApi("GET", "/export?format=txt");
      assert.equal(emptyExp.data.count, 0);
      assert.equal(emptyExp.data.content, "");

      sse.close();
    } finally {
      await host.cleanup();
    }
  });

  it("serializes committed translation queue (concurrency=1), propagates priorContext, and aborts on clear-history / stop / eviction", async () => {
    saveSettings({ ...DEFAULT_SETTINGS, translationEnabled: true, translateLiveDraft: false, contextLines: 3 });

    const origStart = NativeOverlayController.prototype.start;
    const origStop = NativeOverlayController.prototype.stop;
    const origWrite = NativeOverlayController.prototype._writeLine;

    const overlayOutbound = [];
    let activeOverlay = null;
    let stopAwaitCount = 0;

    NativeOverlayController.prototype.start = async function (initialSettings) {
      activeOverlay = this;
      this.child = { killed: false, exitCode: null, stdin: { writable: true } };
      this.bridgeState = "capturing";
      this.bridgeDetail = "mock capturing";
      this.sendConfig(initialSettings);
    };
    NativeOverlayController.prototype.stop = async function () {
      stopAwaitCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      this.child = null;
      this.bridgeState = "stopped";
    };
    NativeOverlayController.prototype._writeLine = function (payload) {
      overlayOutbound.push(payload);
      return true;
    };

    const callLog = [];
    let concurrent = 0;
    let maxConcurrent = 0;
    let deferredFirst = null;
    let callCounter = 0;

    const host = createHostHarness({
      async prepareCall(config, _signal, configure) {
        const info = await this.resolveModelInfo(config.provider, config.model);
        const { provider, model, ...controls } = config;
        const adjusted = configure(controls, info);
        return {
          config: { provider, model, ...adjusted },
          async *stream(options) {
            const myNum = ++callCounter;
            concurrent += 1;
            maxConcurrent = Math.max(maxConcurrent, concurrent);
            callLog.push({ num: myNum, options });
            try {
              if (myNum === 1) {
                await new Promise((resolve, reject) => {
                  deferredFirst = resolve;
                  if (options.signal?.aborted) {
                    const e = new Error("aborted");
                    e.name = "AbortError";
                    reject(e);
                    return;
                  }
                  options.signal.addEventListener("abort", () => {
                    const e = new Error("aborted");
                    e.name = "AbortError";
                    reject(e);
                  });
                });
                yield { type: "text-delta", index: 0, text: "第一句译文。" };
              } else if (myNum === 2) {
                yield { type: "text-delta", index: 0, text: "第二句译文。" };
              } else {
                await new Promise((_, reject) => {
                  if (options.signal?.aborted) {
                    const e = new Error("aborted");
                    e.name = "AbortError";
                    reject(e);
                    return;
                  }
                  options.signal.addEventListener("abort", () => {
                    const e = new Error("aborted");
                    e.name = "AbortError";
                    reject(e);
                  });
                });
              }
              yield { type: "finish", reason: { kind: "stop" } };
            } finally {
              concurrent -= 1;
            }
          }
        };
      }
    });

    try {
      const sse = host.openSseClient();

      // Start via POST /toggle
      const toggleOn = await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
      assert.equal(toggleOn.status, 200);
      assert.equal(toggleOn.data.status.running, true);
      assert.ok(activeOverlay);

      // Emit overlay "ready" -> re-sends config, catalog, render
      const outBeforeReady = overlayOutbound.length;
      activeOverlay.emit("ready", { type: "ready", pid: 1234 });
      const readySent = overlayOutbound.slice(outBeforeReady).map((p) => p.type);
      assert.deepEqual(readySent, ["config", "catalog", "render"]);

      // Bidirectional sync: overlay_moved & patch_settings
      const sseBeforeOverlaySync = sse.events.length;
      activeOverlay.emit("overlay_moved", { x: -1920, y: 900 });
      assert.equal(loadSettings().overlayX, -1920);
      assert.equal(loadSettings().overlayY, 900);
      assert.ok(sse.events.slice(sseBeforeOverlaySync).some((e) => e.event === "settings" && e.data.settings.overlayX === -1920));

      const outBeforePatch = overlayOutbound.length;
      activeOverlay.emit("patch_settings", { fontSize: 30, clickThrough: true });
      assert.equal(loadSettings().fontSize, 30);
      assert.equal(loadSettings().clickThrough, true);
      assert.ok(overlayOutbound.slice(outBeforePatch).some((p) => p.type === "config" && p.settings.fontSize === 30));

      // Inject 2 committed sentences at once -> must execute sequentially (maxConcurrent === 1)
      activeOverlay.emit("raw_caption", {
        text: "First sentence here today. Second sentence follows now. Trailing live words",
        ts: 1000
      });

      await new Promise((r) => setTimeout(r, 25));
      assert.equal(callLog.length, 1, "2nd sentence must wait in translationQueue until 1st finishes");
      assert.equal(maxConcurrent, 1);

      deferredFirst();
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(callLog.length, 2);
      assert.equal(maxConcurrent, 1);
      // 2nd sentence must receive 1st sentence's completed translation in <context>
      assert.match(callLog[1].options.messages[0].content[0].text, /First sentence here today\. -> 第一句译文。/);

      // Queue a 3rd sentence that hangs until aborted by clear-history
      activeOverlay.emit("raw_caption", {
        text: "First sentence here today. Second sentence follows now. Third sentence hangs now. Next start",
        ts: 2000
      });
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(callLog.length, 3);
      const thirdSignal = callLog[2].options.signal;
      assert.equal(thirdSignal.aborted, false);

      await host.invokeApi("POST", "/action", { action: "clear-history" });
      assert.equal(thirdSignal.aborted, true, "clear-history must abort in-flight committed translation");

      // Queue another hanging sentence and abort via POST /toggle { enabled: false }
      activeOverlay.emit("raw_caption", {
        text: "Fourth sentence hangs now. Next start",
        ts: 3000
      });
      await new Promise((r) => setTimeout(r, 25));
      assert.equal(callLog.length, 4);
      const fourthSignal = callLog[3].options.signal;
      await host.invokeApi("POST", "/toggle", { target: "captions", enabled: false });
      assert.equal(fourthSignal.aborted, true, "stop must abort in-flight committed translation");

      // Test disposer awaits overlay.stop()
      await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
      const stopsBefore = stopAwaitCount;
      await host.cleanup();
      assert.equal(stopAwaitCount, stopsBefore + 1);
      sse.close();
    } finally {
      NativeOverlayController.prototype.start = origStart;
      NativeOverlayController.prototype.stop = origStop;
      NativeOverlayController.prototype._writeLine = origWrite;
    }
  });

  it("skips evicted history entries in translationQueue and propagates pendingRestart on locked rebuild-overlay", async () => {
    saveSettings({
      ...DEFAULT_SETTINGS,
      translationEnabled: true,
      translateLiveDraft: false,
      maxHistoryEntries: 50
    });

    const origStart = NativeOverlayController.prototype.start;
    const origStop = NativeOverlayController.prototype.stop;
    const origWrite = NativeOverlayController.prototype._writeLine;
    let activeOverlay = null;

    NativeOverlayController.prototype.start = async function () {
      activeOverlay = this;
      this.child = { killed: false, exitCode: null, stdin: { writable: true } };
      this.bridgeState = "capturing";
    };
    NativeOverlayController.prototype.stop = async function () {
      this.child = null;
      this.bridgeState = "stopped";
    };
    NativeOverlayController.prototype._writeLine = () => true;

    let releaseFirst = null;
    const translatedSources = [];
    const host = createHostHarness({
      async prepareCall(config, _signal, configure) {
        const info = await this.resolveModelInfo(config.provider, config.model);
        const { provider, model, ...controls } = config;
        const adjusted = configure(controls, info);
        return {
          config: { provider, model, ...adjusted },
          async *stream(options) {
            const prompt = options.messages[0].content[0].text;
            translatedSources.push(prompt);
            if (translatedSources.length === 1) {
              await new Promise((r) => {
                releaseFirst = r;
              });
            }
            yield { type: "text-delta", index: 0, text: "已译" };
            yield { type: "finish", reason: { kind: "stop" } };
          }
        };
      }
    });

    try {
      await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
      // Emit 52 sentences at once: entry #1 starts translating and blocks; entry #2 gets evicted when #52 arrives
      const lines = Array.from({ length: 52 }, (_, i) => `Sentence number ${String(i + 1).padStart(2, "0")} is ready.`).join(" ");
      activeOverlay.emit("raw_caption", { text: `${lines} Trailing`, ts: 5000 });

      await new Promise((r) => setTimeout(r, 20));
      assert.equal(translatedSources.length, 1);
      releaseFirst();
      await new Promise((r) => setTimeout(r, 120));

      // Entry #2 was evicted from history[50], so only 50 remaining entries (excluding evicted #2) were translated
      assert.ok(!translatedSources.some((t) => t.includes("Sentence number 02 is ready.")));
      assert.ok(translatedSources.some((t) => t.includes("Sentence number 52 is ready.")));

      // Also verify POST /action rebuild-overlay propagates pendingRestart when DshCaptions.exe is locked
      if (HAS_WINDOWS_CSC) {
        await ensureOverlayExecutable({ force: true });
        const lockProc = spawn(getOverlayExePath(), ["--no-bridge", "--parent-pid", String(process.pid)], {
          cwd: getRuntimeDir(),
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true
        });
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("timeout waiting ready")), 8000);
          let buf = "";
          lockProc.stdout.setEncoding("utf8");
          lockProc.stdout.on("data", (d) => {
            buf += d;
            if (buf.includes("\n")) {
              clearTimeout(timer);
              resolve();
            }
          });
        });
        try {
          const rebuildRes = await host.invokeApi("POST", "/action", { action: "rebuild-overlay" });
          assert.equal(rebuildRes.status, 200);
          assert.equal(rebuildRes.data.pendingRestart, true);
          assert.equal(rebuildRes.data.built.pendingRestart, true);
        } finally {
          await new Promise((resolve) => {
            lockProc.once("exit", resolve);
            lockProc.stdin.write(JSON.stringify({ type: "action", action: "quit" }) + "\n");
            lockProc.stdin.end();
          });
        }
      }
    } finally {
      await host.cleanup();
      NativeOverlayController.prototype.start = origStart;
      NativeOverlayController.prototype.stop = origStop;
      NativeOverlayController.prototype._writeLine = origWrite;
    }
  });

  it("handles R2 HTTP 413 oversized payload without socket drop, R2-A06 reasoningEffort normalization, R2-A05-B lastError clear, R2-A07-B settings/document-updated, R2-A08 SSE cleanup & Challenger Bug 2 dispose race", async () => {
    saveSettings(DEFAULT_SETTINGS);
    let currentDshTheme = "dark";
    const mockSettingsService = {
      configure: () => () => {},
      describe: () => [{ ns: "ui-theme", value: { preference: currentDshTheme } }]
    };

    const origStart = NativeOverlayController.prototype.start;
    const origStop = NativeOverlayController.prototype.stop;
    const origWrite = NativeOverlayController.prototype._writeLine;
    let releaseStart = null;
    let startCalled = 0;
    let stopCalled = 0;

    NativeOverlayController.prototype.start = async function () {
      startCalled += 1;
      await new Promise((r) => {
        releaseStart = r;
      });
      this.child = { killed: false, exitCode: null, stdin: { writable: true } };
      this.bridgeState = "capturing";
    };
    NativeOverlayController.prototype.stop = async function () {
      stopCalled += 1;
      this.child = null;
      this.bridgeState = "stopped";
    };
    NativeOverlayController.prototype._writeLine = () => true;

    let failLlm = false;
    const host = createHostHarness(
      {
        async listModels(provider) {
          if (provider === "deepseek-account") {
            return [
              { provider, id: "deepseek-reasoner", name: "DeepSeek Reasoner" },
              { provider, id: "deepseek-chat", name: "DeepSeek V3 Chat" }
            ];
          }
          if (provider === "codearts") {
            return [{ provider, id: "glm-5", name: "GLM-5" }];
          }
          if (provider === "workbuddy") {
            return [{ provider, id: "claude-sonnet-4", name: "Claude Sonnet 4" }];
          }
          return [];
        },
        async resolveModelInfo(provider, model) {
          if (model === "glm-5") {
            return {
              provider,
              id: model,
              reasoning: {
                efforts: [
                  { id: "off", name: "Off" },
                  { id: "low", name: "Low" }
                ],
                defaultEffort: "off"
              }
            };
          }
          return {
            provider,
            id: model,
            reasoning: {
              efforts: [
                { id: "off", name: "Off" },
                { id: "low", name: "Low" },
                { id: "high", name: "High" }
              ],
              defaultEffort: "high"
            }
          };
        },
        async prepareCall(config, _signal, configure) {
          const info = await this.resolveModelInfo(config.provider, config.model);
          const { provider, model, ...controls } = config;
          const adjusted = configure(controls, info);
          return {
            config: { provider, model, ...adjusted },
            async *stream() {
              if (failLlm) {
                throw new Error("Simulated model failure");
              }
              yield { type: "text-delta", index: 0, text: "成功" };
              yield { type: "finish", reason: { kind: "stop" } };
            }
          };
        }
      },
      { settingsService: mockSettingsService }
    );

    try {
      assert.equal(loadSettings().dshThemeMode, "dark");

      const sse = host.openSseClient();
      await host.invokeApi("GET", "/state");

      // R2-A07-B: settings/document-updated updates theme & broadcasts SSE settings
      const beforeThemeEv = sse.events.length;
      currentDshTheme = "light";
      await host.emitHostEvent("settings/document-updated", "ui-theme");
      assert.equal(loadSettings().dshThemeMode, "light");
      assert.ok(sse.events.slice(beforeThemeEv).some((e) => e.event === "settings" && e.data.settings.dshThemeMode === "light"));

      // R2-A06: Switching to model that doesn't support "high" normalizes reasoningEffort -> "auto"
      await host.invokeApi("POST", "/settings", {
        modelMode: "manual",
        provider: "workbuddy",
        model: "claude-sonnet-4",
        reasoningEffort: "high"
      });
      assert.equal(loadSettings().reasoningEffort, "high");

      const switchedRes = await host.invokeApi("POST", "/settings", {
        modelMode: "manual",
        provider: "codearts",
        model: "glm-5"
      });
      assert.equal(switchedRes.data.settings.reasoningEffort, "auto");
      assert.equal(loadSettings().reasoningEffort, "auto");

      // R2-A05-B: lastError is cleared on clear-history
      failLlm = true;
      await host.invokeApi("POST", "/test-translate", { text: "Trigger error" });
      const errState = await host.invokeApi("GET", "/state");
      assert.match(errState.data.status.lastError, /Simulated model failure/);
      failLlm = false;

      const beforeClear = sse.events.length;
      await host.invokeApi("POST", "/action", { action: "clear-history" });
      const afterClearState = await host.invokeApi("GET", "/state");
      assert.equal(afterClearState.data.status.lastError, "");
      assert.ok(sse.events.slice(beforeClear).some((e) => e.event === "status" && e.data.lastError === ""));

      // R2-A03 / Challenger Bug 4: Real HTTP server 413 oversized payload without TCP socket destruction
      const server = http.createServer((req, res) => {
        void host.registeredRoute.handler(req, res);
      });
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      try {
        const { port } = server.address();
        const oversizedBody = JSON.stringify({ customPrompt: "X".repeat(70000) });
        const http413 = await new Promise((resolve, reject) => {
          const req = http.request(
            {
              host: "127.0.0.1",
              port,
              path: "/dsh-captions/api/settings",
              method: "POST",
              headers: {
                "content-type": "application/json",
                "content-length": Buffer.byteLength(oversizedBody)
              }
            },
            (res) => {
              let raw = "";
              res.setEncoding("utf8");
              res.on("data", (c) => {
                raw += c;
              });
              res.on("end", () => {
                resolve({ status: res.statusCode, data: JSON.parse(raw) });
              });
            }
          );
          req.on("error", reject);
          req.write(oversizedBody);
          req.end();
        });
        assert.equal(http413.status, 413);
        assert.match(http413.data.error, /Payload Too Large/);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }

      // R2-A08: SSE client cleanup on res error event
      const sseErr = host.openSseClient();
      const countBeforeErr = sseErr.events.length;
      sseErr.res.emit("error", new Error("broken pipe"));
      await host.invokeApi("POST", "/theme", { mode: "system" });
      assert.equal(sseErr.events.length, countBeforeErr);

      // Challenger Bug 2: disposing during in-flight setRunningState(true) stops the overlay cleanly
      const togglePromise = host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(startCalled, 1);
      const cleanupPromise = host.cleanup();
      releaseStart();
      await Promise.all([togglePromise, cleanupPromise]);
      assert.ok(stopCalled >= 1, "overlay.stop() must run when disposed during in-flight start");

      sse.close();
    } finally {
      await host.cleanup();
      NativeOverlayController.prototype.start = origStart;
      NativeOverlayController.prototype.stop = origStop;
      NativeOverlayController.prototype._writeLine = origWrite;
    }
  });

  it("R2-A11: broadcasts live delta on draft failure", async () => {
    saveSettings({
      ...DEFAULT_SETTINGS,
      translationEnabled: true,
      translateLiveDraft: true,
      draftIntervalMs: 300
    });

    const origStart = NativeOverlayController.prototype.start;
    const origStop = NativeOverlayController.prototype.stop;
    const origWrite = NativeOverlayController.prototype._writeLine;
    let activeOverlay = null;
    NativeOverlayController.prototype.start = async function () {
      activeOverlay = this;
      this.child = { killed: false, exitCode: null, stdin: { writable: true } };
      this.bridgeState = "capturing";
    };
    NativeOverlayController.prototype.stop = async function () {
      this.child = null;
      this.bridgeState = "stopped";
    };
    NativeOverlayController.prototype._writeLine = () => true;

    const host = createHostHarness({
      async prepareCall() {
        return {
          config: {},
          async *stream() {
            throw new Error("Draft fail");
          }
        };
      }
    });

    try {
      const sse = host.openSseClient();
      await host.invokeApi("POST", "/toggle", { target: "captions", enabled: true });
      const beforeDraft = sse.events.length;
      activeOverlay.emit("raw_caption", { text: "Hello live draft words", ts: Date.now() });
      await new Promise((r) => setTimeout(r, 150));
      const liveEvents = sse.events.slice(beforeDraft).filter((e) => e.event === "live");
      assert.ok(liveEvents.length > 0);
      assert.equal(liveEvents[liveEvents.length - 1].data.live.pending, false);
      sse.close();
    } finally {
      await host.cleanup();
      NativeOverlayController.prototype.start = origStart;
      NativeOverlayController.prototype.stop = origStop;
      NativeOverlayController.prototype._writeLine = origWrite;
    }
  });
});

describe("5. lib/runtime-builder.js & native/DshCaptions.cs — fingerprint, lock-safe pendingRestart, and IPC smoke", () => {
  it("native cleanup closes only its owned process when another instance of the same executable exists", {
    skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe"
  }, async () => {
    const { exePath } = await ensureOverlayExecutable();
    // Exercise the compiled bridge with two test-owned sleepers. No Windows
    // Live Captions session, speech pack or audio input is needed.
    const script = `
$ErrorActionPreference = 'Stop'
$assembly = [Reflection.Assembly]::LoadFrom($env:DSH_CAPTIONS_TEST_EXE)
$bridgeType = $assembly.GetType('DshCaptions.LiveCaptionsBridge', $true)
$bridge = [Activator]::CreateInstance($bridgeType, $true)
$ownedField = $bridgeType.GetField('_ownedProcess', [Reflection.BindingFlags]'Instance,NonPublic')
$watch = $null
$other = $null
$owned = Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -Command "Start-Sleep 30"' -WindowStyle Hidden -PassThru
try {
    $watch = [Diagnostics.Process]::GetProcessById($owned.Id)
    $other = Start-Process powershell.exe -ArgumentList '-NoProfile -NonInteractive -Command "Start-Sleep 30"' -WindowStyle Hidden -PassThru
    $ownedField.SetValue($bridge, $owned)
    $bridge.StopAndCleanup()
    $bridge.StopAndCleanup()
    if (-not $watch.WaitForExit(3000) -or $other.HasExited) { throw 'Process ownership mismatch' }
} finally {
    foreach ($proc in @($watch, $other)) {
        if ($null -ne $proc) {
            if (-not $proc.HasExited) { $proc.Kill() }
            $proc.Dispose()
        }
    }
    $owned.Dispose()
}`;
    await promisify(execFile)("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")
    ], { windowsHide: true, timeout: 15000, env: { ...process.env, DSH_CAPTIONS_TEST_EXE: exePath } });
  });

  async function runWindowScript(name) {
    const { exePath } = await ensureOverlayExecutable();
    const script = fileURLToPath(new URL(name, import.meta.url));
    const { stdout } = await promisify(execFile)("powershell.exe", [
      "-STA", "-NoProfile", "-NonInteractive", "-Command",
      "& ([scriptblock]::Create([IO.File]::ReadAllText($env:DSH_CAPTIONS_TEST_SCRIPT)))"
    ], { windowsHide: true, timeout: 20000, env: { ...process.env, DSH_CAPTIONS_TEST_EXE: exePath, DSH_CAPTIONS_TEST_SCRIPT: script } });
    return stdout;
  }

  it("centers native Chinese and English single lines across fonts, sizes and outline settings", {
    skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe"
  }, async () => {
    assert.match(await runWindowScript("./caption-render.ps1"), /Centered 100 lines/);
  });

  it("checks meeting prompt debounce, panel bounds, hover stability, frame reuse and bottom anchor", {
    skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe"
  }, async () => {
    const stdout = await runWindowScript("./window-smoke.ps1");
    assert.match(stdout, /Inset \d+\. Meeting/);
    assert.match(stdout, /request_start_meeting/);
    const styles = stdout.split(/\r?\n/).filter(line => line.startsWith('{"type":"patch_settings"'))
      .map(line => JSON.parse(line).patch).filter(patch => Object.hasOwn(patch, "outlineWidth"));
    assert.deepEqual(styles.map(style => style.outlineWidth), [1.5, 2, 2.5, 0]);
    assert.deepEqual(styles[0], { fontColor: "#FFFFFF", outlineColor: "#000000", outlineWidth: 1.5 });
    assert.match(stdout, /pause_captions/);
    assert.equal(stdout.match(/"type":"meeting_accept"/g)?.length, 1);
    assert.equal(stdout.match(/"type":"orb_moved"/g)?.length, 4, "One position update per drop");
    assert.equal(stdout.match(/"type":"orb_open"/g)?.length, 1, "Only the standby click can open captions");
    assert.match(stdout, /pause_meeting/);
    assert.match(stdout, /"image":"iVBOR/);
    assert.match(stdout, /"text":"Test note"/);
    assert.match(stdout, /meeting_present/);
    assert.match(stdout, /meeting_left/);
    assert.match(stdout, /"reasoningEffort":"max"/);
    assert.match(stdout, /request_show_captions/);
    assert.match(stdout, /request_stop/);
    assert.match(stdout, /request_end_meeting/);
  });

  it("runs the prompt monitor and hidden meeting host independently, closing both on pipe EOF", {
    skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe"
  }, async t => {
    const { exePath } = await ensureOverlayExecutable();
    for (const [arg, ready] of [["--watch-meetings", "watch_ready"], ["--meeting-only", "ready"]]) {
      const child = spawn(exePath, [arg, "--no-bridge", "--defer-show"], { windowsHide: true });
      t.after(() => { if (child.exitCode === null) child.kill(); });
      const result = new Promise((resolve, reject) => {
        let buf = "";
        const timeout = setTimeout(() => { child.kill(); reject(new Error("IPC timeout " + arg)); }, 7000);
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", chunk => {
          buf += chunk;
          if (buf.includes("\n")) child.stdin.end();
        });
        child.once("exit", code => { clearTimeout(timeout); resolve({ code, buf }); });
        child.once("error", reject);
      });
      if (arg === "--watch-meetings") child.stdin.write(JSON.stringify({ active: false, captions: false, monitor: false, notice: "Test" }) + "\n");
      else {
        for (const msg of [
          { type: "config", settings: DEFAULT_SETTINGS },
          { type: "render", recording: false, items: [] },
          { type: "render", recording: true, title: "Test", startedAt: Date.now(), items: [{ speaker: "A", sourceText: "Test" }] }
        ]) child.stdin.write(JSON.stringify(msg) + "\n");
      }
      const { code, buf } = await result;
      assert.equal(JSON.parse(buf.split("\n")[0]).type, ready);
      assert.equal(code, 0);
    }
  });

  it("compiles the Windows helper without a notification icon or popup menu", {
    skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe"
  }, async () => {
    const { exePath } = await ensureOverlayExecutable();
    const assembly = fs.readFileSync(exePath);
    for (const symbol of ["NotifyIcon", "ContextMenuStrip", "Shell_NotifyIcon"]) {
      assert.equal(assembly.includes(Buffer.from(symbol)), false, "Unexpected tray symbol: " + symbol);
    }
  });

  it("restarts the headless meeting detector after an unexpected exit without opening the audio bridge", {
    skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe", timeout: 18000
  }, async () => {
    const { MeetingWatcher } = await import("../lib/meeting-runtime.js");
    const watch = new MeetingWatcher(() => assert.fail("unexpected recording request"), () => {});
    const previous = process.env.DSH_CAPTIONS_DISABLE_WATCH;
    const until = async expected => {
      for (let i = 0; i < 110 && watch.status !== expected; i++) await new Promise(resolve => setTimeout(resolve, 50));
      assert.equal(watch.status, expected);
    };
    try {
      delete process.env.DSH_CAPTIONS_DISABLE_WATCH;
      watch.update(false, { ...DEFAULT_SETTINGS, meetingPrompts: false });
      await watch.start();
      await until("ready");
      assert.deepEqual(watch.child.spawnargs.slice(1), ["--watch-meetings"]);
      const first = watch.child;
      first.stdin.end();
      await until("unavailable");
      await until("ready");
      assert.notEqual(watch.child.pid, first.pid);
      assert.equal(JSON.parse(watch.config).monitor, false);
    } finally {
      await watch.stop();
      process.env.DSH_CAPTIONS_DISABLE_WATCH = previous;
    }
    assert.equal(watch.status, "off");
    assert.equal(watch.child, null);
  });

  it("keeps only the silent floating button when prompts are disabled across rebuilds and restarts", {
    skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe", timeout: 30000
  }, async () => {
    const previous = loadSettings();
    const previousFlag = process.env.DSH_CAPTIONS_DISABLE_WATCH;
    let host;
    const state = async () => (await host.invokeApi("GET", "/state")).data;
    const expectIdle = async () => {
      for (let i = 0; i < 100 && (await state()).meeting.watchStatus === "starting"; i++)
        await new Promise(resolve => setTimeout(resolve, 50));
      const { meeting, status } = await state();
      assert.equal(meeting.watchStatus, "ready");
      assert.equal(status.orbVisible, true);
      assert.equal(status.captionPaused, true);
      assert.equal(status.mode, "background");
      assert.equal(status.running, true);
      assert.equal(status.backgroundRunning, true);
      assert.equal(status.captionsVisible, false);
      assert.equal(status.monitoring, false);
    };
    try {
      saveSettings({ ...DEFAULT_SETTINGS, meetingPrompts: false });
      delete process.env.DSH_CAPTIONS_DISABLE_WATCH;
      host = createHostHarness();
      await expectIdle();
      const rebuilt = await host.invokeApi("POST", "/action", { action: "rebuild-overlay" });
      assert.equal(rebuilt.status, 200);
      assert.equal(rebuilt.data.built.rebuilt, true);
      assert.equal(rebuilt.data.status.mode, "background");
      await expectIdle();
      const off = await host.invokeApi("POST", "/toggle", { enabled: false });
      assert.equal(off.data.status.mode, "off");
      await host.cleanup();
      host = createHostHarness();
      assert.equal((await state()).status.mode, "background");
      await expectIdle();
    } finally {
      await host?.cleanup();
      process.env.DSH_CAPTIONS_DISABLE_WATCH = previousFlag;
      saveSettings(previous);
    }
  });

  it("drops duplicate frames per process and excludes prompt and glossary from native config", () => {
    const controller = new NativeOverlayController();
    const lines = [];
    const fake = () => ({ exitCode: null, stdin: { writable: true, write: data => lines.push(JSON.parse(data)) } });
    controller.child = fake();
    for (let n = 0; n < 100; n++) {
      controller.sendConfig({ ...DEFAULT_SETTINGS, customPrompt: "private", glossary: [{ source: "test" }] });
      controller.sendRender([{ sourceText: "A" }]);
    }
    assert.equal(lines.length, 2);
    assert.ok(!("glossary" in lines[0].settings) && !("customPrompt" in lines[0].settings));
    controller.sendRender([{ sourceText: "A" }], "", true, { title: "M" });
    controller.child = fake();
    controller.sendRender([{ sourceText: "A" }], "", true, { title: "M" });
    assert.equal(lines.length, 4);
  });

  it("computes source fingerprint & runtime status accurately", () => {
    const fp = getSourceFingerprint();
    assert.match(fp, /^[a-f0-9]{16}$/);
    const st = getRuntimeStatus();
    assert.equal(st.exePath, getOverlayExePath());
    assert.equal(typeof st.supported, "boolean");
  });

  it("stops NativeOverlayController immediately on already-exited child and aborts in-flight start on _stopEpoch", async () => {
    const ctrl = new NativeOverlayController();
    const fakeChild = new EventEmitter();
    fakeChild.killed = false;
    fakeChild.exitCode = null;
    fakeChild.stdin = {
      writable: true,
      written: [],
      write(chunk) {
        this.written.push(chunk);
      },
      end() {
        setImmediate(() => {
          fakeChild.exitCode = 0;
          fakeChild.emit("exit", 0);
        });
      }
    };
    ctrl.child = fakeChild;
    await ctrl.stop();
    assert.equal(ctrl.isRunning, false);
    assert.equal(ctrl.bridgeState, "stopped");
    assert.match(fakeChild.stdin.written[0], /"action":"quit"/);

    // R2-N08: stop() on already-exited child returns immediately without 1500ms stall
    const deadChild = new EventEmitter();
    deadChild.killed = false;
    deadChild.exitCode = 0;
    ctrl.child = deadChild;
    const t0 = Date.now();
    await ctrl.stop();
    assert.ok(Date.now() - t0 < 200, "stop() on exited child must finish immediately");

    // R2-N08 / Challenger Bug 2: stop() during in-flight start() aborts before spawning child
    if (HAS_WINDOWS_CSC) {
      const metaPath = path.join(getRuntimeDir(), "build-meta.json");
      try { fs.unlinkSync(metaPath); } catch {}
      const raceCtrl = new NativeOverlayController();
      const startP = raceCtrl.start(DEFAULT_SETTINGS);
      await new Promise((r) => setTimeout(r, 30));
      await raceCtrl.stop();
      await startP;
      assert.equal(raceCtrl.isRunning, false);
      assert.equal(raceCtrl.bridgeState, "stopped");
    }
  });

  it(
    "builds DshCaptions.exe via csc.exe, runs --no-bridge IPC smoke, and preserves build-meta.json on locked pendingRestart",
    { skip: !HAS_WINDOWS_CSC && "Requires Windows with 64-bit .NET csc.exe" },
    async () => {
      const built = await ensureOverlayExecutable({ force: true });
      assert.equal(built.rebuilt, true);
      assert.equal(built.pendingRestart, false);
      assert.ok(fs.existsSync(built.exePath));

      const stAfter = getRuntimeStatus();
      assert.equal(stAfter.exeReady, true);
      assert.equal(stAfter.needsRebuild, false);

      // No-op build returns rebuilt: false
      const noop = await ensureOverlayExecutable({ force: false });
      assert.equal(noop.rebuilt, false);

      // Launch DshCaptions.exe --no-bridge to exercise real IPC AND lock the exe on Windows
      const child = spawn(built.exePath, ["--no-bridge", "--parent-pid", String(process.pid)], {
        cwd: getRuntimeDir(),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true
      });

      const readyLine = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for DshCaptions.exe ready")), 10000);
        let buf = "";
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => {
          buf += chunk;
          const idx = buf.indexOf("\n");
          if (idx >= 0) {
            clearTimeout(timer);
            resolve(buf.slice(0, idx).trim());
          }
        });
        child.once("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`DshCaptions.exe exited prematurely (${code})`));
        });
      });

      const readyMsg = JSON.parse(readyLine);
      assert.equal(readyMsg.type, "ready");
      assert.equal(typeof readyMsg.pid, "number");

      // Write sentinel build-meta.json, then attempt force rebuild while DshCaptions.exe holds OS lock
      const metaPath = path.join(getRuntimeDir(), "build-meta.json");
      const sentinel = { sourceHash: "sentinel-lock-test", builtAt: "2026-01-01T00:00:00.000Z" };
      fs.writeFileSync(metaPath, JSON.stringify(sentinel, null, 2) + "\n", "utf8");

      const lockedBuild = await ensureOverlayExecutable({ force: true });
      assert.equal(lockedBuild.rebuilt, false);
      assert.equal(lockedBuild.pendingRestart, true);
      const other = new NativeOverlayController();
      try {
        await assert.rejects(other.start(DEFAULT_SETTINGS), { status: 409 });
        assert.equal(other.isRunning, false);
      } finally { await other.stop(); }
      assert.deepEqual(JSON.parse(fs.readFileSync(metaPath, "utf8")), sentinel);
      const leftoverNewExe = fs.readdirSync(getRuntimeDir()).filter((f) => f.endsWith(".new.exe"));
      assert.equal(leftoverNewExe.length, 0);

      // Cleanly send initial config + render before JSONL quit command
      child.stdin.write(
        JSON.stringify({
          type: "config",
          settings: { ...DEFAULT_SETTINGS, overlayX: 120, overlayY: 140, overlayWidth: 720 }
        }) + "\n",
        "utf8"
      );
      child.stdin.write(
        JSON.stringify({
          type: "render",
          items: [
            {
              sourceText: "Hello desktop overlay",
              translatedText: "你好桌面悬浮窗",
              pending: false,
              isLive: false
            }
          ],
          statusHint: "smoke",
          recording: true
        }) + "\n",
        "utf8"
      );
      await new Promise((r) => setTimeout(r, 80));

      const exitCode = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          try { child.kill(); } catch {}
          reject(new Error("Timed out waiting for DshCaptions.exe clean quit"));
        }, 5000);
        child.once("exit", (code) => {
          clearTimeout(timer);
          resolve(code);
        });
        child.stdin.write(JSON.stringify({ type: "action", action: "quit" }) + "\n", "utf8");
        child.stdin.end();
      });
      assert.equal(exitCode, 0);

      // Clean rebuild restores matching build-meta.json
      const restored = await ensureOverlayExecutable({ force: true });
      assert.equal(restored.rebuilt, true);
      assert.equal(getRuntimeStatus().needsRebuild, false);
    }
  );
});

describe("6. lib/client.js — DSH frontend React UI, SSE sync, rollback, export & pre-flush", () => {
  function mountClientHarness(fetchImpl) {
    let loadedClientModule = null;
    const clientCode = fs.readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");
    const eventSources = [];
    const downloads = [];
    const execCommands = [];
    const injectedStyles = [];
    const blobContentByUrl = new Map();
    const clientEventListeners = new Map();
    let clipboardReject = false;
    let clipboardText = "";

    const FakeElement = (tag) => ({
      tag,
      style: {},
      attributes: {},
      setAttribute(k, v) {
        this.attributes[k] = v;
      },
      focus() {},
      select() {},
      click() {
        downloads.push({
          href: this.href,
          download: this.download,
          content: blobContentByUrl.get(this.href) || ""
        });
      }
    });

    const sandbox = {
      window: {
        __ModuleLoader__: {
          load(def) {
            loadedClientModule = def;
          }
        },
        matchMedia: () => ({ matches: true })
      },
      document: {
        activeElement: null,
        documentElement: { lang: "zh-CN", dataset: {}, classList: { contains: () => true } },
        body: {
          hasAttribute: () => true,
          getAttribute: () => "true",
          appendChild() {},
          removeChild() {}
        },
        getElementById: () => null,
        createElement: FakeElement,
        head: {
          appendChild(node) {
            injectedStyles.push(node);
          }
        },
        execCommand(cmd) {
          execCommands.push(cmd);
          return true;
        }
      },
      navigator: {
        language: "zh-CN",
        clipboard: {
          async writeText(txt) {
            if (clipboardReject) throw new Error("clipboard denied");
            clipboardText = txt;
          }
        }
      },
      MutationObserver: class {
        observe() {}
        disconnect() {}
      },
      Blob: class {
        constructor(parts, opts) {
          this.parts = parts;
          this.opts = opts;
        }
      },
      URL: {
        createObjectURL(blob) {
          const text = blob.parts.join("");
          const url = `blob:${blobContentByUrl.size + 1}`;
          blobContentByUrl.set(url, text);
          return url;
        },
        revokeObjectURL() {}
      },
      EventSource: class {
        constructor(url) {
          this.url = url;
          this.listeners = new Map();
          this.onopen = null;
          this.onerror = null;
          this.closed = false;
          eventSources.push(this);
        }
        addEventListener(type, fn) {
          if (!this.listeners.has(type)) this.listeners.set(type, []);
          this.listeners.get(type).push(fn);
        }
        emit(type, data) {
          const ev = { data: JSON.stringify(data) };
          for (const fn of this.listeners.get(type) || []) fn(ev);
        }
        close() {
          this.closed = true;
        }
      },
      fetch: fetchImpl,
      setTimeout,
      setInterval,
      clearInterval,
      clearTimeout
    };

    vm.runInNewContext(clientCode, sandbox);
    assert.ok(loadedClientModule && loadedClientModule.id === "dsh-scribe");

    // Minimal deterministic React hook & VDOM runner
    const hooks = [];
    let hookIdx = 0;
    let pendingEffects = [];
    let currentTree = null;
    let renderQueued = false;

    const depsEqual = (a, b) => {
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (!Object.is(a[i], b[i])) return false;
      }
      return true;
    };

    function createElement(type, props, ...children) {
      const flatChildren = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true);
      return { type, props: props || {}, children: flatChildren };
    }

    function expand(vnode) {
      if (vnode === null || vnode === undefined || typeof vnode !== "object") return vnode;
      if (Array.isArray(vnode)) return vnode.map(expand);
      if (typeof vnode.type === "function") {
        const res = vnode.type({ ...vnode.props, children: vnode.children });
        return expand(res);
      }
      if (vnode.props?.ref && typeof vnode.props.ref === "object") {
        vnode.props.ref.current = vnode;
      }
      return {
        ...vnode,
        children: (vnode.children || []).map(expand)
      };
    }

    const fakeReact = {
      createElement,
      memo: component => component,
      useMemo(factory, deps) {
        const idx = hookIdx++;
        if (!hooks[idx] || !depsEqual(hooks[idx].deps, deps)) hooks[idx] = { value: factory(), deps };
        return hooks[idx].value;
      },
      useState(init) {
        const idx = hookIdx++;
        if (!(idx in hooks)) {
          hooks[idx] = typeof init === "function" ? init() : init;
        }
        const setState = (val) => {
          const prev = hooks[idx];
          const next = typeof val === "function" ? val(prev) : val;
          if (!Object.is(prev, next)) {
            hooks[idx] = next;
            scheduleRender();
          }
        };
        return [hooks[idx], setState];
      },
      useRef(init) {
        const idx = hookIdx++;
        if (!(idx in hooks)) {
          hooks[idx] = { current: init };
        }
        return hooks[idx];
      },
      useCallback(fn, deps) {
        const idx = hookIdx++;
        const prev = hooks[idx];
        if (!prev || !depsEqual(prev.deps, deps)) {
          hooks[idx] = { fn, deps };
        }
        return hooks[idx].fn;
      },
      useEffect(fn, deps) {
        const idx = hookIdx++;
        const prev = hooks[idx];
        if (!prev || !depsEqual(prev.deps, deps)) {
          pendingEffects.push({ idx, fn, deps, prevCleanup: prev?.cleanup });
        }
      }
    };

    const clientExports = loadedClientModule.factory((id) => {
      if (id === "react") return fakeReact;
      throw new Error(`Unexpected require: ${id}`);
    });

    const registeredSlots = [];
    clientExports.apply({
      on(event, fn) {
        if (!clientEventListeners.has(event)) clientEventListeners.set(event, []);
        clientEventListeners.get(event).push(fn);
        return () => {};
      },
      slots: {
        inject(_name, fn) {
          fn();
        },
        register(meta, comp) {
          registeredSlots.push({ meta, comp });
        }
      }
    });

    const settingsSlot = registeredSlots.find((s) => s.meta.name === "settings.section");
    assert.ok(settingsSlot);
    assert.equal(settingsSlot.meta.label(), "听译助手");
    const iconSlot = registeredSlots.find(s => s.meta.name === "settings.section.icon");
    assert.ok(iconSlot);
    for (const size of [16, 20, 32]) {
      const icon = expand(createElement(iconSlot.comp, { size }));
      assert.equal(icon.props.shapeRendering, "crispEdges");
      assert.equal(icon.props.viewBox, `0 0 ${size} ${size}`);
      assert.equal(icon.props.stroke, "none");
      assert.equal(icon.props.fill, "currentColor");
      assert.equal(icon.children.length, 4);
      assert.ok(icon.children.every(layer => layer.type === "path" && layer.props.d));
    }

    function renderNow() {
      renderQueued = false;
      hookIdx = 0;
      pendingEffects = [];
      currentTree = expand(createElement(settingsSlot.comp, null));
      for (const eff of pendingEffects.splice(0)) {
        if (typeof eff.prevCleanup === "function") eff.prevCleanup();
        const cleanup = eff.fn();
        hooks[eff.idx] = { deps: eff.deps, cleanup: typeof cleanup === "function" ? cleanup : null };
      }
    }

    function scheduleRender() {
      if (renderQueued) return;
      renderQueued = true;
      queueMicrotask(() => {
        if (renderQueued) renderNow();
      });
    }

    async function flush(ticks = 4) {
      for (let i = 0; i < ticks; i++) {
        await new Promise((r) => setTimeout(r, 0));
        if (renderQueued) renderNow();
      }
    }

    function findAll(pred, node = currentTree, out = []) {
      if (!node || typeof node !== "object") return out;
      if (Array.isArray(node)) {
        for (const item of node) findAll(pred, item, out);
        return out;
      }
      if (pred(node)) out.push(node);
      for (const ch of node.children || []) findAll(pred, ch, out);
      return out;
    }

    function getText(node) {
      if (node === null || node === undefined) return "";
      if (typeof node === "string" || typeof node === "number") return String(node);
      if (Array.isArray(node)) return node.map(getText).join("");
      return (node.children || []).map(getText).join("");
    }

    function unmount() {
      for (const h of hooks) {
        if (h && typeof h.cleanup === "function") h.cleanup();
      }
    }

    renderNow();
    return {
      getTree: () => currentTree,
      flush,
      findAll,
      getText,
      eventSources,
      downloads,
      execCommands,
      injectedStyles,
      emitClientEvent(event, payload) {
        for (const fn of clientEventListeners.get(event) || []) {
          fn(payload);
        }
      },
      setClipboardReject: (v) => {
        clipboardReject = v;
      },
      getClipboardText: () => clipboardText,
      unmount
    };
  }

  it("drives speed recommendations, scoped terms and meeting notes through the real settings routes", async (t) => {
    const host = await startCaptionHarness(t, { translateLiveDraft: false }, {
      async prepareCall(config) {
        return { config, async *stream(options) {
          const input = options.messages[0].content[0].text;
          yield { type: "text-delta", text: options.system.includes("meeting notes") ? "会议要点 [#1]" : "译文 " + (input.match(/\d+/)?.[0] || "") };
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    const ui = mountClientHarness(async (url, opts) => {
      const res = await host.invokeApi(opts.method, url.slice("/dsh-captions/api".length), opts.body && JSON.parse(opts.body));
      return { ok: res.status === 200, json: async () => res.data };
    });
    const click = async (text) => {
      const btn = ui.findAll((n) => n.type === "button" && ui.getText(n) === text)[0];
      assert.ok(btn && !btn.props.disabled, "Expected enabled button " + text);
      await btn.props.onClick();
      await ui.flush(2);
    };
    const input = async (key, value) => {
      ui.findAll((n) => n.props?.["aria-label"] === key)[0].props.onChange({ target: { value } });
      await ui.flush(2);
    };
    try {
      await ui.flush();
      const es = ui.eventSources[0];
      es.onopen();
      const orbSwitch = () => ui.findAll(n => n.props?.["aria-label"] === "显示悬浮球")[0];
      assert.equal(orbSwitch().props["aria-checked"], "true");
      await orbSwitch().props.onClick();
      await ui.flush(2);
      assert.equal((await host.state()).settings.orbEnabled, false);
      await click("场景与术语");
      const termList = ui.findAll((n) => n.props?.["aria-label"] === "术语列表")[0];
      assert.equal(termList.props.placeholder, "原词 = 译词");
      assert.equal(termList.props.value, "");
      await click("专业术语");
      await click("套用建议参数");
      await input("术语列表", "weekly meeting = 周会");
      await click("保存术语");
      const saved = (await host.state()).settings;
      assert.equal(saved.glossary[0].scope, "research");
      assert.equal(saved.contextLines, 6);
      await click("模型测速");
      await click("开始测速");
      es.emit("speed", (await host.state()).speed);
      await ui.flush(2);
      await click("采用推荐模型");
      assert.equal((await host.state()).settings.modelMode, "manual");
      await click("会议记录");
      assert.equal(orbSwitch().props["aria-checked"], "false");
      await orbSwitch().props.onClick();
      await ui.flush(2);
      assert.equal((await host.state()).settings.orbEnabled, true);
      assert.ok(ui.findAll(n => n.props?.["aria-label"] === "腾讯会议入会提醒").length);
      await input("会议正文字号", "19");
      await input("会议窗背景不透明度", "0");
      await input("会议文字颜色", "#abc123");
      await input("会议描边颜色", "#120042");
      await input("会议描边粗细", "2.5");
      await input("会议主题", "light");
      await new Promise(resolve => setTimeout(resolve, 350));
      await ui.flush(2);
      const appearance = (await host.state()).settings;
      assert.equal(appearance.meetingFontSize, 19);
      assert.equal(appearance.meetingOpacity, 0);
      assert.deepEqual([appearance.meetingFontColor, appearance.meetingOutlineColor, appearance.meetingOutlineWidth],
        ["#ABC123", "#120042", 2.5]);
      assert.deepEqual([appearance.fontColor, appearance.outlineWidth], ["", 0]);
      assert.equal(appearance.meetingTheme, "light");
      await input("会议名称", "Project call");
      await click("开始记录");
      host.caption("weekly meeting");
      await click("结束记录");
      await click("生成会议总结");
      es.emit("meeting", (await host.state()).meeting);
      await ui.flush();
      await click("[#1]");
      const excerpt = ui.findAll((n) => n.props?.className === "dcap-reference")[0];
      assert.match(ui.getText(excerpt), /weekly meeting/);
      await click("复制总结");
      assert.equal(ui.getClipboardText(), "会议要点 [#1]");
      await click("导出 MD");
      assert.match(ui.downloads.at(-1).content, /Project call[\s\S]*weekly meeting/);
      await click("删除记录");
      await click("确认永久删除");
      assert.equal((await host.invokeApi("GET", "/meetings")).data.items.length, 0);
    } finally { ui.unmount(); }
  });

  it("switches models with pending effort and adjusts meeting summaries independently", async () => {
    const local = { provider: "local", name: "Example", id: "example",
      reasoning: { efforts: [{ id: "low" }, { id: "high" }] } };
    const fixed = { provider: "local", name: "Fixed", id: "fixed" };
    const detail = { id: "sample", title: "Meeting", count: 1, entries: [], calls: 1, startedAt: 10 };
    const data = {
      ok: true, settings: { ...DEFAULT_SETTINGS, translationEnabled: true }, languages: [],
      catalog: { providers: [{ id: "local", name: "Local", models: [local, fixed] }], flatModels: [local, fixed] },
      status: { running: false, activeRoute: { provider: "local", model: local.id, reasoning: local.reasoning } },
      meeting: { revision: 1, summaryEffortSupported: true }, items: [detail], detail, history: []
    };
    const sent = [];
    const ui = mountClientHarness(async (url, opts) => {
      if (opts?.body && !url.endsWith("/theme")) {
        const patch = JSON.parse(opts.body);
        sent.push(patch);
        if (url.endsWith("/settings")) Object.assign(data.settings, patch);
      }
      return { ok: true, json: async () => structuredClone(data) };
    });
    const control = label => ui.findAll(n => n.props?.["aria-label"] === label)[0];
    const button = label => ui.findAll(n => n.type === "button" && ui.getText(n) === label)[0];
    const change = (label, value) => control(label).props.onChange({ target: { value } });
    try {
      await ui.flush();
      assert.equal(control("思考强度").props.max, 1);
      change("思考强度", "0");
      change("翻译模型", "local:::example");
      await new Promise(resolve => setTimeout(resolve, 130));
      await ui.flush();
      assert.deepEqual(sent, [{ modelMode: "manual", provider: "local", model: "example", reasoningEffort: "low" }]);
      button("会议记录").props.onClick();
      await ui.flush();
      assert.equal(ui.findAll(n => n.props?.className === "dcap-model-effort").length, 1);
      change("总结思考强度", "1");
      await ui.flush();
      assert.equal(control("总结思考强度").props["aria-valuetext"], "High");
      button("生成会议总结").props.onClick();
      await ui.flush();
      assert.equal(sent.at(-1).action, "summarize");
      assert.equal(sent.at(-1).reasoningEffort, "high");
      assert.equal(data.settings.reasoningEffort, "low");
      change("总结模型", JSON.stringify(["local", "fixed"]));
      await ui.flush();
      assert.equal(control("总结思考强度"), undefined);
      change("总结模型", "");
      await ui.flush();
      assert.equal(button("生成会议总结").props.disabled, true);
      change("总结模型", JSON.stringify(["local", "example"]));
      ui.eventSources[0].emit("meeting", { revision: 2 });
      await ui.flush();
      assert.equal(control("总结思考强度"), undefined);
      assert.match(ui.getText(ui.getTree()), /重启 DSH 服务即可调整总结强度/);
    } finally { ui.unmount(); }
  });

  it("explains an old running host and hides controls that need the new backend", async () => {
    const settings = { ...DEFAULT_SETTINGS };
    delete settings.orbEnabled;
    const initial = {
      ok: true, settings, languages: [], catalog: { providers: [], flatModels: [] },
      status: { running: false }, runtime: { liveCaptionsInstalled: true }, history: [], live: null
    };
    const ui = mountClientHarness(async () => ({ ok: true, json: async () => initial }));
    try {
      await ui.flush();
      const text = ui.getText(ui.getTree());
      assert.match(text, /后台仍在使用旧版.*重启服务/);
      assert.doesNotMatch(text, /后台待命已关闭/);
      assert.equal(ui.findAll(n => n.props?.["aria-label"] === "后台待命").length, 0);
      assert.equal(ui.findAll(n => n.type === "button" && ui.getText(n) === "重编悬浮窗")[0].props.disabled, true);
    } finally { ui.unmount(); }
  });

  it("keeps newer streamed captions during a slow state load and disables an empty model catalog", async () => {
    let resolveState;
    const stateResponse = new Promise((resolve) => { resolveState = resolve; });
    const initial = {
      ok: true, settings: { ...DEFAULT_SETTINGS }, languages: [],
      catalog: { providers: [{ id: "local", name: "Local", models: [] }], flatModels: [] },
      status: { running: false }, runtime: { liveCaptionsInstalled: true }, history: [], live: null
    };
    const posted = [];
    const ui = mountClientHarness(async (url, opts) => {
      if (url.endsWith("/state")) return stateResponse;
      if (url.endsWith("/settings")) {
        const patch = JSON.parse(opts.body);
        posted.push(patch);
        return { ok: true, json: async () => ({ ok: true, settings: { ...initial.settings, ...patch } }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    try {
      const es = ui.eventSources[0];
      es.emit("init", initial);
      es.emit("entry", { entry: { id: "new", seq: 1, sourceText: "Newer caption", createdAt: Date.now() } });
      resolveState({ ok: true, json: async () => initial });
      await ui.flush();
      assert.match(ui.getText(ui.getTree()), /Newer caption/);
      const select = ui.findAll((n) => n.props?.["aria-label"] === "翻译模型")[0];
      assert.equal(select.props.disabled, true);
      assert.equal(ui.findAll(n => n.props?.["aria-label"] === "模型 ID").length, 0);
      select.props.onChange({ target: { value: "local:::custom/v2" } });
      await ui.flush();
      assert.deepEqual(posted, []);
      es.emit("settings", { settings: { ...initial.settings, translationEnabled: false } });
      await ui.flush();
      assert.equal(ui.findAll((n) => n.type === "button" && ui.getText(n) === "测试翻译")[0].props.disabled, true);
    } finally { ui.unmount(); }
  });

  it("renders error/retry on initial /state failure, SSE reconnect banner, .TXT export, clipboard fallback, sliders, catalog sync, rollback & customPrompt pre-flush", async () => {
    let failInitialState = true;
    let failNextSettings = false;
    const apiCalls = [];

    const baseState = {
      ok: true,
      settings: { ...DEFAULT_SETTINGS },
      languages: [
        { code: "zh-CN", label: "简体中文", enLabel: "Simplified Chinese" },
        { code: "en", label: "English", enLabel: "English" }
      ],
      catalog: {
        available: true,
        providers: [
          {
            id: "deepseek-account",
            name: "DeepSeek 官方账号",
            models: [
              {
                provider: "deepseek-account",
                providerName: "DeepSeek 官方账号",
                id: "deepseek-chat",
                name: "DeepSeek V3 Chat",
                reasoning: { efforts: [{ id: "off", name: "Off" }, { id: "high", name: "High" }], defaultEffort: "off" }
              }
            ]
          }
        ],
        flatModels: [
          {
            provider: "deepseek-account",
            providerName: "DeepSeek 官方账号",
            id: "deepseek-chat",
            name: "DeepSeek V3 Chat",
            reasoning: { efforts: [{ id: "off", name: "Off" }, { id: "high", name: "High" }], defaultEffort: "off" }
          }
        ]
      },
      status: {
        running: false,
        bridgeState: "stopped",
        bridgeDetail: "",
        activeRoute: {
          provider: "deepseek-account",
          providerName: "DeepSeek 官方账号",
          model: "deepseek-chat",
          modelName: "DeepSeek V3 Chat",
          reasoning: { efforts: [{ id: "off" }, { id: "high" }], defaultEffort: "off" },
          effectiveReasoningEffort: "off"
        },
        lastLatencyMs: 0,
        lastError: ""
      },
      runtime: { liveCaptionsInstalled: true },
      history: [],
      live: null
    };

    const ui = mountClientHarness(async (url, opts = {}) => {
      const method = opts.method || "GET";
      const body = opts.body ? JSON.parse(opts.body) : undefined;
      apiCalls.push({ url, method, body });

      if (url === "/dsh-captions/api/theme") {
        return { ok: true, json: async () => ({ ok: true, dshThemeMode: "system" }) };
      }
      if (url === "/dsh-captions/api/state") {
        if (failInitialState) {
          return { ok: false, status: 503, json: async () => ({ ok: false, error: "Backend down" }) };
        }
        return { ok: true, json: async () => structuredClone(baseState) };
      }
      if (url === "/dsh-captions/api/settings" && method === "POST") {
        if (failNextSettings) {
          return { ok: false, status: 500, json: async () => ({ ok: false, error: "Persist failed" }) };
        }
        baseState.settings = { ...baseState.settings, ...body };
        return { ok: true, json: async () => ({ ok: true, settings: baseState.settings, status: baseState.status }) };
      }
      if (url === "/dsh-captions/api/test-translate" && method === "POST") {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            entry: { id: "t1", seq: 1, sourceText: "Test", translatedText: "测试", latencyMs: 12 },
            status: baseState.status
          })
        };
      }
      if (url.startsWith("/dsh-captions/api/export")) {
        const fmt = url.includes("format=srt") ? "srt" : url.includes("format=md") ? "md" : "txt";
        return {
          ok: true,
          json: async () => ({ ok: true, format: fmt, count: 1, content: "[00:00:00] 你好\n       Hello" })
        };
      }
      if (url === "/dsh-captions/api/action" && method === "POST") {
        if (body?.action === "rebuild-overlay") {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              built: { rebuilt: true, pendingRestart: false },
              pendingRestart: false,
              status: baseState.status
            })
          };
        }
        return { ok: true, json: async () => ({ ok: true, settings: baseState.settings, status: baseState.status }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });

    try {
      await ui.flush();

      // 1) Initial failure renders alert & Retry button
      const alertNode = ui.findAll((n) => n.props?.role === "alert")[0];
      assert.ok(alertNode);
      assert.match(ui.getText(alertNode), /Backend down/);
      const retryBtn = ui.findAll((n) => n.type === "button" && ui.getText(n) === "重试")[0];
      assert.ok(retryBtn);

      // Click Retry with backend healthy
      failInitialState = false;
      retryBtn.props.onClick();
      await ui.flush();
      assert.equal(ui.findAll((n) => n.props?.role === "alert").length, 0);

      // 2) SSE reconnect notice & resync
      const es = ui.eventSources[0];
      assert.ok(es);
      es.onerror();
      await ui.flush();
      const warnBanner = ui.findAll((n) => n.props?.role === "status")[0];
      assert.ok(warnBanner);
      assert.match(ui.getText(warnBanner), /自动重连/);

      const stateCallsBeforeOpen = apiCalls.filter((c) => c.url === "/dsh-captions/api/state").length;
      es.onopen();
      await ui.flush();
      assert.equal(ui.findAll((n) => n.props?.role === "status").length, 0);
      assert.equal(apiCalls.filter((c) => c.url === "/dsh-captions/api/state").length, stateCallsBeforeOpen + 1);

      // 3) Unified slider bounds + secondaryFontScale slider
      const sliders = ui.findAll((n) => n.type === "input" && n.props?.type === "range");
      const sliderByLabel = Object.fromEntries(sliders.map((s) => [s.props["aria-label"], s]));
      const orb = sliderByLabel["悬浮球大小"];
      assert.deepEqual([orb.props.min, orb.props.max, orb.props.value], [36, 80, 48]);
      assert.equal(orb.props["aria-valuetext"], "48px");
      orb.props.onChange({ target: { value: "60" } });
      const effort = sliderByLabel["思考强度"];
      assert.equal(effort.props.max, 1);
      assert.equal(effort.props["aria-valuetext"], "Off");
      assert.equal(ui.findAll(n => n.props?.className === "dcap-model-effort").length, 1);
      assert.equal(ui.findAll(n => n.type === "select" && n.props["aria-label"] === "思考强度").length, 0);
      effort.props.onChange({ target: { value: "1" } });
      await new Promise(resolve => setTimeout(resolve, 130));
      await ui.flush();
      assert.ok(apiCalls.some(call => call.body?.reasoningEffort === "high"));
      assert.ok(apiCalls.some(call => call.body?.orbSize === 60));
      assert.equal(sliderByLabel["主字幕字号"].props.min, 13);
      assert.equal(sliderByLabel["主字幕字号"].props.max, 42);
      assert.equal(sliderByLabel["副字幕字号比例"].props.min, 55);
      assert.equal(sliderByLabel["副字幕字号比例"].props.max, 100);
      assert.equal(sliderByLabel["副字幕字号比例"].props.value, 74);
      assert.equal(sliderByLabel["背景不透明度"].props.min, 0);
      assert.equal(sliderByLabel["背景不透明度"].props.max, 100);
      const stroke = sliderByLabel["字幕描边粗细"].props;
      assert.deepEqual([stroke.min, stroke.max, stroke.step, stroke.value], [0, 4, 0.5, 0]);
      assert.equal(sliderByLabel["悬浮窗宽度"].props.min, 420);
      assert.equal(sliderByLabel["悬浮窗宽度"].props.max, 1600);

      // 4) Export buttons disabled when empty, then enabled via SSE entry + .TXT export + per-item copy + clipboard fallback
      const findBtn = (txt) => ui.findAll((n) => n.type === "button" && ui.getText(n) === txt)[0];
      findBtn("白字黑边").props.onClick();
      sliderByLabel["背景不透明度"].props.onChange({ target: { value: "0" } });
      await new Promise(resolve => setTimeout(resolve, 130));
      await ui.flush();
      assert.deepEqual(apiCalls.filter(call => call.body?.fontColor).at(-1).body,
        { fontColor: "#FFFFFF", outlineColor: "#000000", outlineWidth: 1.5, opacity: 0 });
      assert.equal(findBtn("白字黑边").props["aria-pressed"], true);
      findBtn("跟随主题").props.onClick();
      await ui.flush();
      const customColor = (label, value) => ui.findAll(n => n.props?.["aria-label"] === label)[0]
        .props.onChange({ target: { value } });
      customColor("字幕文字颜色", "#cafe01");
      customColor("字幕描边颜色", "#2010ab");
      await new Promise(resolve => setTimeout(resolve, 130));
      await ui.flush();
      assert.deepEqual(apiCalls.filter(call => call.body?.fontColor).at(-1).body,
        { fontColor: "#CAFE01", outlineColor: "#2010AB", outlineWidth: 1.5 });
      assert.equal(findBtn("导出 .SRT").props.disabled, true);
      assert.equal(findBtn("导出 .MD").props.disabled, true);
      assert.equal(findBtn("导出 .TXT").props.disabled, true);

      es.emit("entry", {
        entry: {
          id: "cap-1",
          seq: 1,
          sourceText: "Hello live captions.",
          translatedText: "你好实时字幕。",
          createdAt: 1700000000000
        }
      });
      await ui.flush();
      assert.equal(findBtn("导出 .TXT").props.disabled, false);

      await findBtn("导出 .TXT").props.onClick();
      await ui.flush();
      const txtDl = ui.downloads.find((d) => d.download.endsWith(".txt"));
      assert.ok(txtDl);
      assert.equal(txtDl.content.startsWith("\uFEFF"), true, ".txt export must include UTF-8 BOM");

      await findBtn("导出 .SRT").props.onClick();
      await ui.flush();
      const srtDl = ui.downloads.find((d) => d.download.endsWith(".srt"));
      assert.ok(srtDl);
      assert.equal(srtDl.content.startsWith("\uFEFF"), true, ".srt export must include UTF-8 BOM");

      await findBtn("导出 .MD").props.onClick();
      await ui.flush();
      const mdDl = ui.downloads.find((d) => d.download.endsWith(".md"));
      assert.ok(mdDl);
      assert.equal(mdDl.content.startsWith("\uFEFF"), false, ".md export must not include UTF-8 BOM");

      // Clipboard fallback to execCommand("copy") when navigator.clipboard.writeText fails
      ui.setClipboardReject(true);
      await findBtn("复制全部").props.onClick();
      await ui.flush();
      assert.deepEqual(ui.execCommands, ["copy"]);

      // Per-item copy button
      ui.setClipboardReject(false);
      const itemCopyBtn = ui.findAll((n) => n.type === "button" && n.props?.className === "dcap-item-copy")[0];
      assert.ok(itemCopyBtn);
      await itemCopyBtn.props.onClick();
      await ui.flush();
      assert.equal(ui.getClipboardText(), "你好实时字幕。\nHello live captions.");

      // 5) catalog SSE updates status.activeRoute
      es.emit("catalog", {
        catalog: baseState.catalog,
        activeRoute: {
          provider: "workbuddy",
          providerName: "腾讯 WorkBuddy",
          model: "claude-sonnet-4",
          modelName: "Claude Sonnet 4",
          effectiveReasoningEffort: "low"
        }
      });
      await ui.flush();
      const statusSub = ui.findAll((n) => n.props?.className === "dcap-status-sub")[0];
      assert.match(ui.getText(statusSub), /腾讯 WorkBuddy · Claude Sonnet 4 · low/);

      assert.equal(ui.findAll(n => n.type === "input" && n.props?.["aria-label"] === "思考强度").length, 0);
      // 6) Optimistic rollback on POST /settings failure
      const clickThroughSwitch = ui.findAll(
        (n) => n.props?.role === "switch" && n.props?.["aria-label"] === "锁定悬浮窗（开启鼠标穿透）"
      )[0];
      assert.equal(clickThroughSwitch.props["aria-checked"], "false");
      failNextSettings = true;
      await clickThroughSwitch.props.onClick();
      await ui.flush();
      failNextSettings = false;
      const afterRollbackSwitch = ui.findAll(
        (n) => n.props?.role === "switch" && n.props?.["aria-label"] === "锁定悬浮窗（开启鼠标穿透）"
      )[0];
      assert.equal(afterRollbackSwitch.props["aria-checked"], "false");
      assert.ok(ui.findAll((n) => n.props?.className?.includes("dcap-notice-err")).some((n) => /Persist failed/.test(ui.getText(n))));

      // 7) customPrompt edit + immediate Test Translate click pre-flushes POST /settings before POST /test-translate
      const textarea = ui.findAll((n) => n.type === "textarea")[0];
      textarea.props.onChange({ target: { value: "Keep DSH untranslated" } });
      await ui.flush();
      const callIdxBeforeTest = apiCalls.length;
      await findBtn("测试翻译").props.onClick();
      await ui.flush();
      const testCalls = apiCalls.slice(callIdxBeforeTest);
      const saveIdx = testCalls.findIndex((c) => c.url === "/dsh-captions/api/settings" && c.body?.customPrompt === "Keep DSH untranslated");
      const transIdx = testCalls.findIndex((c) => c.url === "/dsh-captions/api/test-translate");
      assert.ok(saveIdx >= 0, "customPrompt must be flushed via POST /settings");
      assert.ok(transIdx > saveIdx, "POST /settings must complete before POST /test-translate");

      // 8) Light-mode CSS selector check (R2-A01)
      assert.ok(ui.injectedStyles.length > 0);
      assert.match(
        ui.injectedStyles[0].textContent,
        /body\[data-ds-dark-theme\]:not\(\[data-ds-dark-theme="false"\]\):not\(\[data-ds-dark-theme="0"\]\) \.dcap-wrap/
      );

      for (const [, hex] of ui.injectedStyles[0].textContent.matchAll(/#([a-f\d]{3,8})\b/gi)) {
        if (["075fb7", "82c1ff", "0089ff"].includes(hex)) continue; // Reasoning slider only
        const step = hex.length < 6 ? 1 : 2;
        const red = hex.slice(0, step);
        assert.equal(hex.slice(0, 3 * step), red.repeat(3), "Settings must use neutral shades");
      }

      // 9) Live priority is opt-in. Changing several sliders merges into one POST.
      const prioritySwitch = ui.findAll((n) => n.props?.role === "switch" && n.props["aria-label"] === "实时优先")[0];
      assert.equal(prioritySwitch.props["aria-checked"], "false");
      await prioritySwitch.props.onClick();
      await ui.flush();
      assert.ok(apiCalls.some((c) => c.url === "/dsh-captions/api/settings" && c.body?.prioritizeLive === true));
      const callsBeforeSliders = apiCalls.length;
      const fontSlider = ui.findAll((n) => n.type === "input" && n.props?.["aria-label"] === "主字幕字号")[0];
      const opacitySlider = ui.findAll((n) => n.type === "input" && n.props?.["aria-label"] === "背景不透明度")[0];
      fontSlider.props.onChange({ target: { value: "26" } });
      opacitySlider.props.onChange({ target: { value: "72" } });
      sliderByLabel["停顿定稿时间"].props.onChange({ target: { value: "900" } });
      sliderByLabel["预译最小间隔"].props.onChange({ target: { value: "450" } });
      await new Promise((r) => setTimeout(r, 140));
      await ui.flush();
      const sliderPosts = apiCalls.slice(callsBeforeSliders).filter((c) => c.url === "/dsh-captions/api/settings");
      assert.equal(sliderPosts.length, 1);
      assert.deepEqual(sliderPosts[0].body, { fontSize: 26, opacity: 72, pauseCommitMs: 900, draftIntervalMs: 450 });

      // 10) "重编悬浮窗" button invokes rebuild-overlay and dismissible .dcap-notice-close clears notice (R2-A05-C)
      const rebuildBtn = findBtn("重编悬浮窗");
      assert.ok(rebuildBtn);
      await rebuildBtn.props.onClick();
      await ui.flush();
      assert.ok(apiCalls.some((c) => c.url === "/dsh-captions/api/action" && c.body?.action === "rebuild-overlay"));
      const closeNoticeBtn = ui.findAll((n) => n.type === "button" && n.props?.className === "dcap-notice-close")[0];
      assert.ok(closeNoticeBtn);
      closeNoticeBtn.props.onClick();
      await ui.flush();
      assert.equal(ui.findAll((n) => n.props?.className === "dcap-notice-close").length, 0);

      // 11) autoFollow & Jump-to-Latest button (R2-A04)
      const streamBox = ui.findAll((n) => n.props?.className === "dcap-stream-box")[0];
      assert.ok(streamBox);
      const fakeStreamTarget = { scrollHeight: 500, scrollTop: 100, clientHeight: 200 };
      streamBox.props.onScroll({ currentTarget: fakeStreamTarget });
      await ui.flush();
      const jumpBtn = findBtn("↓ 回到底部");
      assert.ok(jumpBtn);
      jumpBtn.props.onClick();
      await ui.flush();
      assert.equal(findBtn("↓ 回到底部"), undefined);

      // 12) locale/change switches UI text to English (R2-A07-C)
      ui.emitClientEvent("locale/change", { active: "en-US" });
      await ui.flush();
      assert.ok(findBtn("Export .TXT"));
      assert.ok(findBtn("Rebuild Overlay"));
    } finally {
      ui.unmount();
    }
  });

  it("R2-A02: supports per-key settingSeqRef rollback without clobbering newer updates and flushes pending prompt/sliders on unmount", async () => {
    const apiCalls = [];
    const deferredPosts = [];
    const baseState = {
      ok: true,
      settings: { ...DEFAULT_SETTINGS, fontSize: 21, opacity: 84, clickThrough: false, customPrompt: "Initial" },
      languages: [{ code: "zh-CN", label: "简体中文", enLabel: "Simplified Chinese" }],
      catalog: { available: true, providers: [], flatModels: [] },
      status: { running: false, bridgeState: "stopped", bridgeDetail: "", activeRoute: null, lastLatencyMs: 0, lastError: "" },
      runtime: { liveCaptionsInstalled: true },
      history: [],
      live: null
    };

    const ui = mountClientHarness((url, opts = {}) => {
      const method = opts.method || "GET";
      const body = opts.body ? JSON.parse(opts.body) : undefined;
      apiCalls.push({ url, method, body });

      if (url === "/dsh-captions/api/state") {
        return Promise.resolve({ ok: true, json: async () => structuredClone(baseState) });
      }
      if (url === "/dsh-captions/api/settings" && method === "POST") {
        return new Promise((resolve) => {
          deferredPosts.push({ body, resolve });
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ ok: true }) });
    });

    await ui.flush();

    // Fire two overlapping updates on the SAME key (maxLines: 2 -> 3 fails AFTER 3 -> 4 succeeds):
    // settingSeqRef must keep 4 instead of rolling back to 2!
    const getMaxLinesSelect = () =>
      ui.findAll((n) => n.type === "select" && n.props?.["aria-label"] === "同屏最多显示句数")[0];
    assert.equal(getMaxLinesSelect().props.value, "2");
    const p1 = getMaxLinesSelect().props.onChange({ target: { value: "3" } }); // req1 (seq 1, prev 2)
    await ui.flush();
    const p2 = getMaxLinesSelect().props.onChange({ target: { value: "4" } }); // req2 (seq 2, prev 3)
    await ui.flush();

    deferredPosts[1].resolve({
      ok: true,
      json: async () => ({ ok: true, settings: { ...baseState.settings, maxLines: 4 }, status: baseState.status })
    });
    await p2;
    await ui.flush();

    deferredPosts[0].resolve({
      ok: false,
      status: 500,
      json: async () => ({ ok: false, error: "Stale req1 failed" })
    });
    await p1;
    await ui.flush();
    assert.equal(getMaxLinesSelect().props.value, "4", "Stale req1 rollback must not clobber newer req2 value");

    // Edit customPrompt + slider and unmount immediately BEFORE debounce timers fire -> both must flush on unmount
    const textarea = ui.findAll((n) => n.type === "textarea")[0];
    textarea.props.onChange({ target: { value: "Unmount Flushed Prompt" } });
    const fontSlider = ui.findAll((n) => n.type === "input" && n.props?.["aria-label"] === "主字幕字号")[0];
    fontSlider.props.onChange({ target: { value: "32" } });
    await ui.flush();

    const callsBeforeUnmount = apiCalls.length;
    ui.unmount();
    const unmountCalls = apiCalls.slice(callsBeforeUnmount).filter((c) => c.url === "/dsh-captions/api/settings");
    assert.ok(unmountCalls.some((c) => c.body?.fontSize === 32), "Pending slider patch must flush on unmount");
    assert.ok(
      unmountCalls.some((c) => c.body?.customPrompt === "Unmount Flushed Prompt"),
      "Pending customPrompt must flush on unmount"
    );
  });
});
