import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { getRuntimeDir } from "./defaults.js";
import { ensureOverlayExecutable, hasRuntimeFiles } from "./runtime-builder.js";

const worker = fileURLToPath(new URL("../native/speakers.py", import.meta.url));
const runtime = () => path.join(getRuntimeDir(), "speaker-v1");

export function speakerInstalled() {
  return process.platform === "win32" && hasRuntimeFiles("speaker-v1/ready", "speaker-v1/Scripts/python.exe", "speaker-v1/speaker.onnx");
}

// Neither process has access to the transcript or the model configuration.
function launch(exe, args, onLine, onClose) {
  const child = spawn(exe, args, { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  child.stdin.on("error", () => {});
  child.once("error", () => {}); // also followed by close
  child.once("close", () => onClose(child));
  createInterface({ input: child.stdout }).on("line", line => {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (event?.type) onLine(event, child);
  });
  return child;
}

// Audio arrives before Windows publishes its first words. Weight each local
// observation by overlap, leaving ambiguous hand-offs unattributed.
export class SpeakerTimeline {
  windows = [];

  add({ start, end, number }) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start || end - start > 5000 ||
        !Number.isInteger(number) || number < 1 || number > 32) return false;
    this.windows.push({ start, end, number });
    this.windows = this.windows.filter(w => w.end > end - 45000).slice(-80);
    return true;
  }

  identify(startedAt, createdAt) {
    if (!Number.isFinite(startedAt) || !Number.isFinite(createdAt)) return;
    const start = startedAt - 900, end = Math.max(start + 600, createdAt - 500);
    const scores = new Map();
    for (const w of this.windows) {
      const overlap = Math.min(w.end, end) - Math.max(w.start, start);
      if (overlap > 0) scores.set(w.number, (scores.get(w.number) || 0) + overlap);
    }
    const total = [...scores.values()].reduce((s, n) => s + n, 0);
    for (const [number, score] of scores) {
      if (score >= 350 && score >= total * 0.68) return number;
    }
  }
}

export class SpeakerSession {
  timeline = new SpeakerTimeline();
  status = "off";
  child = null;

  constructor(onObservation, onChange) {
    this.onObservation = onObservation;
    this.onChange = onChange;
  }

  start(enabled) {
    this.stop();
    if (!enabled) return;
    if (!speakerInstalled()) {
      this.status = "missing";
      return;
    }
    this.status = "loading";
    const exe = path.join(runtime(), "Scripts", "python.exe");
    this.child = launch(exe, ["-I", "-B", worker], (event, child) => {
      if (child !== this.child) return;
      if (event.type === "ready") {
        this.status = "ready";
        this.onChange();
      } else if (event.type === "speaker" && this.timeline.add(event)) {
        this.onObservation(event);
      }
    }, child => {
      if (child !== this.child) return;
      this.child = null;
      this.status = "unavailable";
      this.onChange();
    });
  }

  stop() {
    const child = this.child;
    this.child = null;
    this.timeline = new SpeakerTimeline();
    this.status = "off";
    // A Windows venv may have a redirector parent. EOF also terminates its real worker.
    child?.stdin.end();
    if (child) setTimeout(() => { if (child.exitCode === null) child.kill(); }, 1200).unref();
  }
}

export class MeetingWatcher {
  child = null;
  status = "off";
  config = "";
  inRoom = false;
  generation = 0;
  retry = null;
  retryDelay = 3000;

  constructor(accept, onChange, onOrb = () => {}) {
    this.onOrb = onOrb;
    this.accept = accept;
    this.onChange = onChange;
  }

  failed() {
    this.inRoom = false;
    this.status = "unavailable";
    this.retry = setTimeout(() => this.start(), this.retryDelay);
    this.retry.unref();
    this.retryDelay = Math.min(60000, this.retryDelay * 2);
    this.onChange();
  }

  async start() {
    if (this.child || this.status === "starting" || process.platform !== "win32" ||
        process.env.DSH_CAPTIONS_DISABLE_WATCH === "1") return;
    clearTimeout(this.retry);
    const gen = ++this.generation;
    this.status = "starting";
    this.onChange();
    try {
      const { exePath, pendingRestart } = await ensureOverlayExecutable();
      if (this.generation !== gen) return;
      if (pendingRestart) throw new Error("restart required");
      const readyTimer = setTimeout(() => {
        if (this.generation === gen && this.status === "starting") this.child?.kill();
      }, 10000);
      readyTimer.unref();
      this.child = launch(exePath, ["--watch-meetings"], (event, child) => {
        if (this.child !== child) return;
        if (event.type === "watch_ready") {
          clearTimeout(readyTimer);
          this.status = "ready";
          this.retryDelay = 3000;
          this.onChange();
        }
        if (event.type === "meeting_present" || event.type === "meeting_left") {
          this.inRoom = event.type === "meeting_present";
          this.onChange();
        }
        if (event.type === "meeting_accept") this.accept();
        if (event.type === "orb_open" || event.type === "orb_moved") this.onOrb(event);
      }, child => {
        clearTimeout(readyTimer);
        if (this.child !== child) return;
        this.child = null;
        this.failed();
      });
      this.child.stdin.write(this.config + "\n");
    } catch {
      if (this.generation !== gen) return;
      this.failed();
    }
  }

  update(active, settings, orb = true, resume = false, error = "") {
    const app = settings.meetingAudioSource;
    const source = !app ? "未选音源" : app === "system" ? "系统混音" : app === "wemeetapp" ? "腾讯会议" : app.slice(0, 15);
    const notice = source + (settings.translationEnabled ? " · AI 翻译" : " · 仅本机");
    const config = JSON.stringify({ active, monitor: settings.meetingPrompts, theme: settings.dshThemeMode,
      notice, orb: orb && settings.orbEnabled, resume, error, size: settings.orbSize, opacity: settings.orbOpacity,
      edge: settings.orbEdge, x: settings.orbX, y: settings.orbY });
    if (this.config === config) return;
    this.config = config;
    this.child?.stdin.write(config + "\n");
  }

  async stop() {
    this.generation++;
    this.inRoom = false;
    clearTimeout(this.retry);
    this.retryDelay = 3000;
    this.status = "off";
    const child = this.child;
    this.child = null;
    this.onChange();
    if (!child) return;
    await new Promise(resolve => {
      const timer = setTimeout(() => child.kill(), 1200);
      child.once("close", () => { clearTimeout(timer); resolve(); });
      child.stdin.end();
    });
  }
}
