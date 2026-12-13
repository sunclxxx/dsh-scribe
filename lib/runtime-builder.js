import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { getRuntimeDir } from "./defaults.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, "..");
const SOURCE_CS = path.join(PKG_ROOT, "native", "DshCaptions.cs");
const SOURCES = [SOURCE_CS, ...["MeetingWindow.cs", "MeetingWatch.cs", "ProcessAudio.cs"].map(name => path.join(PKG_ROOT, "native", name))];
const BUILD_VERSION = "v7-meeting-window";
let cachedFingerprint;

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function runPowerShell(script, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const detail = (stderr || stdout || err.message || "").trim();
          reject(new Error(detail || `PowerShell exited with code ${err.code}`));
          return;
        }
        resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
      }
    );
  });
}

export function getOverlayExePath() {
  return path.join(getRuntimeDir(), "DshCaptions.exe");
}

// Presence alone is insufficient after a partial install or a truncated file.
export function hasRuntimeFiles(...names) {
  const root = getRuntimeDir();
  try {
    return names.every(name => {
      const stat = fs.statSync(path.join(root, name), { throwIfNoEntry: false });
      return stat?.isFile() && stat.size > 0;
    });
  } catch {
    return false;
  }
}

export function hasLiveCaptionsSupport() {
  if (process.platform !== "win32") return false;
  const sysRoot = process.env.SystemRoot || "C:\\Windows";
  return fs.existsSync(path.join(sysRoot, "System32", "LiveCaptions.exe"));
}

export function getSourceFingerprint() {
  const signature = SOURCES.map(file => {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    return stat && `${stat.mtimeMs}:${stat.size}`;
  }).join("|");
  if (cachedFingerprint?.signature === signature) return cachedFingerprint.hash;
  if (SOURCES.some(file => !fs.existsSync(file))) return "";
  const hash = crypto.createHash("sha256");
  hash.update(BUILD_VERSION);
  for (const file of SOURCES) hash.update(fs.readFileSync(file));
  cachedFingerprint = { signature, hash: hash.digest("hex").slice(0, 16) };
  return cachedFingerprint.hash;
}

export function getRuntimeStatus() {
  const runtimeDir = getRuntimeDir();
  const exePath = getOverlayExePath();
  const metaPath = path.join(runtimeDir, "build-meta.json");

  let builtHash = "";
  try {
    if (fs.existsSync(metaPath)) {
      builtHash = JSON.parse(fs.readFileSync(metaPath, "utf8")).sourceHash || "";
    }
  } catch {
    builtHash = "";
  }

  const currentHash = getSourceFingerprint();
  const exeExists = hasRuntimeFiles("DshCaptions.exe");

  return {
    platform: process.platform,
    supported: process.platform === "win32",
    liveCaptionsInstalled: hasLiveCaptionsSupport(),
    runtimeDir,
    exePath,
    exeReady: exeExists,
    needsRebuild: !exeExists || !currentHash || builtHash !== currentHash
  };
}

let building;
export function ensureOverlayExecutable(options = {}) {
  if (!building) building = buildOverlay(options).finally(() => { building = null; });
  return building;
}

async function buildOverlay({ force = false } = {}) {
  if (process.platform !== "win32") {
    throw new Error("听译助手的桌面字幕功能仅支持 Windows 11 系统。");
  }
  const missingSource = SOURCES.find(file => !fs.existsSync(file));
  if (missingSource) throw new Error(`找不到原生源码文件: ${missingSource}`);

  const runtimeDir = getRuntimeDir();
  fs.mkdirSync(runtimeDir, { recursive: true });

  const status = getRuntimeStatus();
  if (!force && status.exeReady && !status.needsRebuild) {
    return { rebuilt: false, exePath: status.exePath };
  }

  const exePath = getOverlayExePath();
  const buildId = crypto.randomUUID();
  const tmpExePath = path.join(runtimeDir, `DshCaptions.${buildId}.new.exe`);
  const metaPath = path.join(runtimeDir, "build-meta.json");
  const tmpMetaPath = `${metaPath}.${buildId}.tmp`;
  const sourceHash = getSourceFingerprint();

  const compileScript = `
$ErrorActionPreference = 'Stop'
$sysRoot = if ($env:SystemRoot) { $env:SystemRoot } else { 'C:\\Windows' }
$fw64 = Join-Path $sysRoot 'Microsoft.NET\\Framework64\\v4.0.30319'
$wpf  = Join-Path $fw64 'WPF'
$csc  = Join-Path $fw64 'csc.exe'
if (-not (Test-Path $csc)) { throw 'Missing 64-bit .NET Framework csc.exe' }
$argsList = @(
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/optimize+',
  '/utf8output',
  '/codepage:65001',
  ('/out:' + ${psQuote(tmpExePath)}),
  '/r:System.dll',
  '/r:System.Core.dll',
  '/r:System.Drawing.dll',
  '/r:System.Windows.Forms.dll',
  '/r:System.Web.Extensions.dll',
  ('/r:' + (Join-Path $wpf 'UIAutomationClient.dll')),
  ('/r:' + (Join-Path $wpf 'UIAutomationTypes.dll')),
  ('/r:' + (Join-Path $wpf 'WindowsBase.dll')),
  ${SOURCES.map(psQuote).join(",\n  ")}
)
& $csc @argsList
if ($LASTEXITCODE -ne 0) { throw "csc failed with exit code $LASTEXITCODE" }
`;

  try {
    await runPowerShell(compileScript, 60000);
    try {
      fs.renameSync(tmpExePath, exePath);
    } catch (err) {
      if (["EPERM", "EACCES", "EBUSY"].includes(err.code) && fs.existsSync(exePath)) {
        return { rebuilt: false, pendingRestart: true, exePath };
      }
      throw err;
    }
    const meta = { sourceHash, builtAt: new Date().toISOString() };
    fs.writeFileSync(tmpMetaPath, JSON.stringify(meta, null, 2) + "\n", "utf8");
    fs.renameSync(tmpMetaPath, metaPath);
    return { rebuilt: true, pendingRestart: false, exePath };
  } finally {
    fs.rmSync(tmpExePath, { force: true });
    fs.rmSync(tmpMetaPath, { force: true });
  }
}

/**
 * Manages the running `DshCaptions.exe` child process and bidirectional UTF-8 JSON-lines IPC.
 */
export class NativeOverlayController extends EventEmitter {
  constructor() {
    super();
    this.child = null;
    this.startingPromise = null;
    this.bridgeState = "stopped";
    this.bridgeDetail = "";
    this._stdoutBuf = "";
    this._stopEpoch = 0;
  }

  get isRunning() {
    return Boolean(this.child && !this.child.killed && this.child.exitCode === null);
  }

  async start(initialSettings, { meetingOnly = false } = {}) {
    if (this.startingPromise) {
      await this.startingPromise;
      if (this.isRunning) this.sendConfig(initialSettings);
      return;
    }
    if (this.isRunning) {
      this.sendConfig(initialSettings);
      return;
    }

    const myEpoch = this._stopEpoch;
    this.startingPromise = (async () => {
      this.bridgeState = "compiling";
      this.bridgeDetail = "正在准备桌面悬浮窗组件...";
      this.emit("status", { state: this.bridgeState, detail: this.bridgeDetail });

      const { exePath, pendingRestart } = await ensureOverlayExecutable();
      if (myEpoch !== this._stopEpoch) {
        this.bridgeState = "stopped";
        this.bridgeDetail = "";
        return;
      }

      if (pendingRestart) {
        throw Object.assign(new Error("旧版悬浮窗组件仍在使用。请先结束记录，再重启加载听译助手的 DSH 服务。"), { status: 409 });
      }
      const args = ["--parent-pid", String(process.pid), "--defer-show"];
      if (meetingOnly) args.push("--meeting-only");
      const child = spawn(exePath, args, {
        cwd: getRuntimeDir(),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: false
      });

      this.child = child;
      this._stdoutBuf = "";
      this.bridgeState = "starting";
      this.bridgeDetail = "正在启动实时字幕悬浮窗...";
      this.emit("status", { state: this.bridgeState, detail: this.bridgeDetail });

      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        if (this.child !== child) return;
        this._stdoutBuf += chunk;
        let nlIdx;
        while ((nlIdx = this._stdoutBuf.indexOf("\n")) >= 0) {
          const line = this._stdoutBuf.slice(0, nlIdx).trim();
          this._stdoutBuf = this._stdoutBuf.slice(nlIdx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line);
            this._handleMessage(msg);
          } catch {
            // ignore malformed line
          }
        }
      });
      // EPIPE is reported asynchronously if the overlay exits during a write.
      child.stdin.on("error", () => {});

      let stderrTail = "";
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk) => {
        stderrTail = (stderrTail + chunk).slice(-600);
      });

      child.on("exit", (code) => {
        if (this.child === child) {
          this.child = null;
          this.bridgeState = code ? "error" : "stopped";
          this.bridgeDetail = code
            ? `悬浮窗进程异常退出 (code ${code})${stderrTail.trim() ? `: ${stderrTail.trim().slice(0, 160)}` : ""}`
            : "";
          this.emit("exit", { code });
          this.emit("status", { state: this.bridgeState, detail: this.bridgeDetail });
        }
      });

      child.on("error", (err) => {
        if (this.child === child) {
          this.child = null;
          this.bridgeState = "error";
          this.bridgeDetail = err.message;
          this.emit("status", { state: this.bridgeState, detail: this.bridgeDetail });
        }
      });

      await new Promise((resolve, reject) => {
        const finish = (err) => {
          clearTimeout(timer);
          this.off("ready", onReady);
          child.off("error", onError);
          child.off("exit", onExit);
          if (err && myEpoch === this._stopEpoch) reject(err);
          else resolve();
        };
        const onReady = () => finish();
        const onError = (err) => finish(err);
        const onExit = () => finish(new Error(this.bridgeDetail || "悬浮窗在就绪前退出"));
        const timer = setTimeout(() => finish(new Error("等待悬浮窗就绪超时")), 10000);
        this.once("ready", onReady);
        child.once("error", onError);
        child.once("exit", onExit);
        this.sendConfig(initialSettings);
      });
    })();

    try {
      await this.startingPromise;
    } catch (err) {
      await this.stop();
      this.bridgeState = "error";
      this.bridgeDetail = err.message;
      this.emit("status", { state: this.bridgeState, detail: this.bridgeDetail });
      throw err;
    } finally {
      this.startingPromise = null;
    }
  }

  _handleMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "ready") {
      this.emit("ready", msg);
      return;
    }
    if (msg.type === "status") {
      this.bridgeState = String(msg.state || "capturing");
      this.bridgeDetail = String(msg.detail || "");
      this.emit("status", { state: this.bridgeState, detail: this.bridgeDetail });
      return;
    }
    if (msg.type === "raw_caption") {
      this.emit("raw_caption", {
        ...(msg.baseline === true && { baseline: true }),
        text: String(msg.text || ""),
        ts: Number(msg.ts) || Date.now()
      });
      return;
    }
    if (msg.type === "overlay_moved") {
      this.emit("overlay_moved", {
        x: Number(msg.x),
        y: Number(msg.y)
      });
      return;
    }
    if (msg.type === "patch_settings" && msg.patch && typeof msg.patch === "object") {
      this.emit("patch_settings", msg.patch);
      return;
    }
    if (["request_start_meeting", "request_end_meeting", "request_show_captions",
        "pause_captions", "pause_meeting", "collapse", "meeting_note"].includes(msg.type)) {
      this.emit(msg.type, msg);
      return;
    }
    if (msg.type === "request_stop") {
      this.emit("request_stop");
      return;
    }
    if (msg.type === "request_refresh_models") {
      this.emit("request_refresh_models");
    }
  }

  _writeLine(payload) {
    if (!this.isRunning || !this.child?.stdin?.writable) return false;
    try {
      const line = JSON.stringify(payload) + "\n";
      if (this._lastChild !== this.child) {
        this._lastChild = this.child;
        this._lastLines = new Map();
      }
      const repeatable = payload.type === "config" || payload.type === "render" || payload.type === "catalog";
      if (repeatable && this._lastLines.get(payload.type) === line) return true;
      this.child.stdin.write(line, "utf8");
      if (repeatable) this._lastLines.set(payload.type, line);
      else this._lastLines.clear();
      return true;
    } catch {
      return false;
    }
  }

  sendConfig({ glossary, customPrompt, ...settings }) {
    return this._writeLine({ type: "config", settings });
  }

  sendCatalog(catalog, languages, activeRoute) {
    return this._writeLine({
      type: "catalog",
      providers: catalog?.providers || [],
      languages: languages || [],
      activeRoute: activeRoute || null
    });
  }

  sendRender(items, statusHint = "", recording = false, meta = {}) {
    return this._writeLine({ type: "render", items, statusHint, recording, ...meta });
  }

  sendAction(action) {
    return this._writeLine({ type: "action", action });
  }

  async stop() {
    this._stopEpoch++;
    const child = this.child;
    if (!child) {
      this.bridgeState = "stopped";
      this.bridgeDetail = "";
      return;
    }
    this.child = null;
    this._lastLines?.clear();
    this._lastChild = null;
    this.bridgeState = "stopped";
    this.bridgeDetail = "";

    await new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        resolve();
      };
      if (child.exitCode != null || child.signalCode != null) {
        finish();
        return;
      }
      child.once("exit", finish);
      try {
        if (child.stdin?.writable) {
          child.stdin.write(JSON.stringify({ type: "action", action: "quit" }) + "\n", "utf8");
          child.stdin.end();
        } else {
          child.kill();
        }
      } catch {
        try { child.kill(); } catch {}
        finish();
      }
      if (!done) {
        timer = setTimeout(() => {
          if (!done) {
            try { child.kill(); } catch {}
            finish();
          }
        }, 1500);
        timer.unref?.();
      }
    });
  }
}
