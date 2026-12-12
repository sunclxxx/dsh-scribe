import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DEFAULT_SETTINGS, getRuntimeDir } from "./defaults.js";
import { DshSubtitleTranslator } from "./translator.js";

const probes = [
  ["The next meeting starts in 15 minutes.", "下一次会议将在 15 分钟后开始。", "15"],
  ["Please send the 42 invitations tomorrow.", "请在明天发出这 42 份邀请。", "42"],
  ["We still need 27 more seats.", "我们还需要 27 个座位。", "27"]
];

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round((sorted[mid] + sorted[sorted.length - mid - 1]) / 2);
}

export function rankModels(results) {
  return results.map(({ first, total, ...row }) => {
    const firstMs = median(first);
    const totalMs = median(total);
    return { ...row, firstMs, totalMs, passed: first.length,
      score: first.length ? Math.round(firstMs * 0.7 + totalMs * 0.3) : null };
  }).sort((a, b) => b.passed - a.passed || a.score - b.score || a.totalMs - b.totalMs);
}

function checkProbe(input, output, digit, target) {
  const outputText = output.normalize("NFKC").toLowerCase();
  if (!new RegExp(`(?:^|\\D)${digit}(?:\\D|$)`).test(outputText)) return false;
  const words = (s) => s.toLowerCase().replace(/[^\p{L}]/gu, "");
  if (!words(outputText) || words(outputText) === words(input)) return false;
  const pattern = { "zh-CN": /\p{Script=Han}/u, "zh-TW": /\p{Script=Han}/u, ja: /[ぁ-ヿ]/, ko: /[가-힣]/, ru: /[а-яё]/ };
  return (pattern[target] || /[a-z]/).test(outputText);
}

export class SpeedTest {
  constructor(ctx, notify) {
    this.ctx = ctx;
    this.notify = notify;
    this.file = path.join(getRuntimeDir(), "model-speeds.json");
    this.state = { running: false, results: [] };
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (Array.isArray(saved.results) && saved.finishedAt && saved.version === 1) this.state = saved;
    } catch { /* No previous results. */ }
  }

  start(body, catalog, targetLanguage) {
    if (this.controller) throw Object.assign(new Error("已有测速任务正在运行"), { status: 409 });
    const rounds = Number(body.rounds ?? 2);
    const selected = body.models;
    if (![1, 2, 3].includes(rounds) || !Array.isArray(selected) || selected.length < 1 || selected.length > 100) {
      throw Object.assign(new Error("每次请选择 1–100 个模型和 1–3 轮测试"), { status: 400 });
    }
    const unique = new Map();
    for (const p of selected) {
      const hit = catalog.flatModels.find((m) => m.provider === p?.provider && m.id === p?.model);
      if (!hit) throw Object.assign(new Error("测速模型已不可用，请刷新模型列表"), { status: 400 });
      unique.set(JSON.stringify([hit.provider, hit.id]), {
        provider: hit.provider, model: hit.id, name: hit.name, providerName: hit.providerName,
        first: [], total: [], attempted: 0, failedCheck: 0, errors: 0
      });
    }
    const rows = [...unique.values()];
    this.controller = new AbortController();
    this.state = { version: 1, id: randomUUID(), running: true, targetLanguage, rounds, count: rows.length * rounds,
      done: 0, results: [], startedAt: Date.now() };
    this.task = this.run(rows, catalog, this.controller.signal);
    return this.state;
  }

  cancel() {
    this.controller?.abort();
  }

  async run(rows, catalog, signal) {
    const state = this.state;
    const tester = new DshSubtitleTranslator(this.ctx);
    const english = state.targetLanguage === "en";
    try {
      // Round-robin sampling avoids concurrent requests skewing latency.
      for (let round = 0; round < state.rounds; round++) {
        const probe = probes[round];
        const sourceText = probe[english ? 1 : 0];
        for (const row of rows) {
          if (signal.aborted) return;
          state.current = row.providerName + " · " + row.name;
          state.results = rankModels(rows);
          this.notify(state);
          try {
            const res = await tester.translateStream({
              sourceText, catalog, signal, bypassCache: true, timeoutMs: 12000,
              settings: { ...DEFAULT_SETTINGS, targetLanguage: state.targetLanguage, sourceLanguage: english ? "zh-CN" : "en",
                modelMode: "manual", provider: row.provider, model: row.model, contextLines: 0 }
            });
            if (signal.aborted) return;
            if (checkProbe(sourceText, res.text, probe[2], state.targetLanguage)) {
              row.first.push(res.firstTextMs);
              row.total.push(res.latencyMs);
            } else row.failedCheck++;
          } catch {
            if (signal.aborted) return;
            row.errors++;
          }
          row.attempted++;
          state.done++;
        }
      }
    } finally {
      state.running = false;
      state.cancelled = signal.aborted;
      state.finishedAt = Date.now();
      state.current = "";
      state.results = rankModels(rows);
      this.controller = null;
      if (!signal.aborted) {
        const tmp = this.file + "." + state.id + ".tmp";
        try {
          fs.mkdirSync(path.dirname(this.file), { recursive: true });
          fs.writeFileSync(tmp, JSON.stringify(state), "utf8");
          fs.renameSync(tmp, this.file);
        } catch {
          state.saveFailed = true;
          try { fs.rmSync(tmp, { force: true }); } catch { /* report via saveFailed */ }
        }
      }
      this.notify(state);
    }
  }
}
