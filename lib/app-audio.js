import { spawn } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { getRuntimeDir } from "./defaults.js";
import { getOverlayExePath, hasRuntimeFiles } from "./runtime-builder.js";

const python = () => path.join(getRuntimeDir(), "speaker-v1", "Scripts", "python.exe");
const script = fileURLToPath(new URL("../native/app_speech.py", import.meta.url));

export function appAudioInstalled() {
  return process.platform === "win32" && hasRuntimeFiles("speaker-v1/ready", "speaker-v1/Scripts/python.exe",
    "speech-v1/ready", "speech-v1/model.int8.onnx", "speech-v1/tokens.txt");
}

function worker(exe, args, errors = "ignore") {
  const child = spawn(exe, args, { windowsHide: true, stdio: ["pipe", "pipe", errors] });
  child.on("error", () => {}); // spawn errors also emit close
  child.stdin.on("error", () => {});
  return child;
}

// One PCM pipe and one offline decoder per selected source. Only the
// meeting decoder may load a speaker model. Never start device loopback here.
export class AppAudio {
  status = "off";
  speakers = false;
  live = null;
  pair = null;

  constructor(change, phrase, preview) {
    this.change = change;
    this.phrase = phrase;
    this.preview = preview;
  }

  acceptPhrase(event, identify) {
    const text = event.text.trim().slice(0, 4096);
    if (!event.final && text === this.live?.sourceText && event.language === this.live.detectedLanguage) return;
    const now = Date.now();
    const row = { sourceText: text, translatedText: "", pending: false,
      startedAt: this.live?.startedAt ?? now - Math.min(10000, Math.max(0, Number(event.duration) || 0)),
      createdAt: now, updatedAt: now, recognizedAt: this.live?.recognizedAt ?? now };
    if (event.language) row.detectedLanguage = event.language;
    if (identify && Number.isInteger(event.speaker) && event.speaker >= 1 && event.speaker <= 32) row.speakerId = event.speaker;
    this.live = event.final || !text ? null : row;
    if (text && event.final) this.phrase(row);
    else this.preview(this.live);
  }

  clearPreview() {
    if (!this.live) return;
    this.live = null;
    this.preview(null);
  }

  start(name, identify = false) {
    if (this.pair) return;
    if (name === "system" || !/^[a-z0-9][a-z0-9_.-]{0,62}$/.test(name)) throw new Error("应用音源无效");
    if (!appAudioInstalled()) throw Object.assign(new Error("请先安装应用音频识别组件"), { status: 409 });
    const decoder = worker(python(), ["-I", "-B", script, ...(identify ? ["--speakers"] : [])]);
    const input = worker(getOverlayExePath(), ["--capture-app", name], "pipe");
    const pair = this.pair = { input, decoder, stopping: false };
    let loaded = false, state = "waiting";
    const changed = () => {
      if (this.pair !== pair || pair.stopping) return;
      const status = loaded ? state : "loading";
      if (status === this.status) return;
      this.status = status;
      this.change();
    };
    const failed = () => {
      if (this.pair !== pair || pair.stopping) return;
      this.pair = null;
      input.kill();
      decoder.stdin.end();
      if (decoder.exitCode === null) setTimeout(() => decoder.kill(), 2500).unref();
      this.status = "unavailable";
      this.clearPreview();
      this.speakers = false;
      this.change();
    };
    input.once("close", failed);
    decoder.once("close", failed);
    createInterface({ input: input.stderr }).on("line", line => {
      if (line === "ready" || line === "waiting") { state = line; changed(); }
    });
    createInterface({ input: decoder.stdout }).on("line", line => {
      if (this.pair !== pair) return;
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event.type === "ready") {
        loaded = true;
        this.speakers = event.speakers === true;
        changed();
      } else if (event.type === "phrase" && typeof event.text === "string") {
        if (!pair.stopping || event.final) this.acceptPhrase(event, identify);
      }
    });
    input.stdout.pipe(decoder.stdin);
    changed();
  }

  async stop(flush = false) {
    const pair = this.pair;
    if (pair) {
      pair.stopping = true;
      if (!flush) this.pair = null;
      // EOF drains the last words before the archive is sealed.
      const done = new Promise(resolve => {
        const deadline = setTimeout(() => { pair.input.kill(); pair.decoder.kill(); resolve(); }, 2600);
        deadline.unref();
        pair.decoder.once("close", () => { clearTimeout(deadline); resolve(); });
      });
      pair.input.stdin.end();
      if (flush) await done;
      if (this.pair === pair) this.pair = null;
      else if (this.pair) return;
    }
    this.clearPreview();
    this.status = "off";
    this.speakers = false;
  }
}
