// Optional Windows benchmark. Synthesize one utterance in memory and decode it
// once. Both modes see the very same recognizer revisions at the same times.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { after, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { AppAudio, appAudioInstalled } from "../lib/app-audio.js";
import { getRuntimeDir } from "../lib/defaults.js";
import { NativeOverlayController } from "../lib/runtime-builder.js";
import { startCaptionHarness } from "./host-harness.mjs";

const firstMs = Number(process.argv[2] ?? 2500);
assert.ok(Number.isInteger(firstMs) && firstMs >= 0 && firstMs <= 10000, "First text delay must be 0–10000 ms.");
assert.ok(appAudioInstalled(), "Install local app speech recognition first. See README.");
const python = path.join(getRuntimeDir(), "speaker-v1", "Scripts", "python.exe");
const script = fileURLToPath(new URL("../native/app_speech.py", import.meta.url));
const synthesize = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$output = New-Object IO.MemoryStream
try {
  $voice = $synth.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'en-*' } | Select-Object -First 1
  if (!$voice) { throw 'This benchmark requires an English SAPI voice.' }
  $synth.SelectVoice($voice.VoiceInfo.Name)
  $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
  $synth.SetOutputToAudioStream($output, $format)
  $synth.Speak('We will discuss our project schedule and the new product at the meeting tomorrow.')
  $synth.SetOutputToNull()
  [Console]::OpenStandardOutput().Write($output.ToArray(), 0, $output.Length)
} finally { $output.Dispose(); $synth.Dispose() }`;

async function captureTimeline() {
  const audio = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand",
    Buffer.from(synthesize, "utf16le").toString("base64")], { windowsHide: true, timeout: 30000 });
  const pcm = Buffer.concat([audio, Buffer.alloc(32000)]);
  const start = Date.now();
  const worker = spawn(python, ["-I", "-B", script], { windowsHide: true, stdio: ["pipe", "pipe", "inherit"] });
  const timeout = setTimeout(() => worker.kill(), 60000);
  const frames = [];
  try {
    const exit = once(worker, "close");
    worker.stdin.on("error", () => {}); // exit code reports decoder failures
    const lines = createInterface({ input: worker.stdout });
    let ready;
    let writing;
    async function writePcm() {
      for (let i = 0; i < pcm.length && !worker.stdin.destroyed; i += 1600) {
        await delay(Math.max(0, ready + i / 32 + 50 - Date.now()));
        worker.stdin.write(pcm.subarray(i, i + 1600));
      }
      worker.stdin.end();
    }
    const read = (async () => {
      for await (const line of lines) {
        const event = JSON.parse(line);
        if (event.type === "ready" && !writing) {
          ready = Date.now();
          writing = writePcm();
        } else if (event.type === "phrase") frames.push({ event, at: Date.now() - ready });
      }
    })();
    const [[code]] = await Promise.all([exit, read]);
    await writing;
    assert.equal(code, 0, "Local decoder failed");
    const first = frames.find(f => f.event.text && !f.event.final);
    assert.ok(first && frames.some(f => f.event.final && f.event.text), "No preview or final transcript");
    console.log({ audioMs: audio.length / 32, decoderLoadMs: ready - start, recognitionMs: first.at, mockFirstTextMs: firstMs });
    return frames;
  } finally {
    clearTimeout(timeout);
    if (worker.exitCode === null) worker.kill();
  }
}

const frames = await captureTimeline();
const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-scribe-replay-"));
process.env.DSH_HOME = home;
const results = [];
after(() => {
  fs.rmSync(home, { recursive: true, force: true });
  console.table(results);
});
for (const preview of [false, true]) {
  const mode = preview ? "live-preview" : "final-only";
  test(mode, { timeout: 60000 }, async t => {
    let start, audio, first, done, requests = 0;
    t.mock.method(AppAudio.prototype, "start", function () { audio = this; this.status = "ready"; });
    t.mock.method(NativeOverlayController.prototype, "sendRender", items => {
      const row = items.at(-1);
      if (!row?.translatedText) return;
      first ??= Date.now() - start;
      if (!row.pending && !row.isLive) done = Date.now() - start;
    });
    const h = await startCaptionHarness(t, {
      captionAudioSource: "msedge", translateLiveDraft: preview, prioritizeLive: true, displayMode: "translation-only"
    }, {
      async prepareCall(config) {
        return { config, async *stream({ signal }) {
          requests++;
          await delay(firstMs, undefined, { signal });
          yield { type: "text-delta", text: "模" };
          await delay(80, undefined, { signal });
          yield { type: "text-delta", text: "拟" };
          yield { type: "finish", reason: { kind: "stop" } };
        } };
      }
    });
    await h.state();
    start = Date.now();
    for (const { at, event } of frames) {
      await delay(Math.max(0, start + at - Date.now()));
      audio.acceptPhrase(event, false);
    }
    const finals = frames.filter(f => f.event.final && f.event.text.trim());
    const deadline = start + 50000;
    let rows;
    do {
      rows = (await h.state()).history;
      if (!rows.some(r => r.pending)) break;
      await delay(30);
    } while (Date.now() < deadline);
    assert.equal(rows.length, finals.length);
    assert.ok(rows.every(r => !r.pending && !r.error && r.translatedText === "模拟"));
    assert.ok(Number.isFinite(first) && done >= first);
    results.push({ mode, requests, firstSubtitleMs: first, fullSubtitleMs: done });
  });
}
