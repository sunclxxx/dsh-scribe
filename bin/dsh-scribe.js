#!/usr/bin/env node
import { appAudioInstalled } from "../lib/app-audio.js";
import { speakerInstalled } from "../lib/meeting-runtime.js";
import { loadSettings } from "../lib/defaults.js";
import { ensureOverlayExecutable, getRuntimeStatus } from "../lib/runtime-builder.js";

function printHelp() {
  console.log(`DSH Scribe · 听译助手 — Live captions, translation and AI meeting notes for DeepSeek Harness

Usage:
  dsh-scribe build    Compile or rebuild ~/.dsh/dsh-captions/DshCaptions.exe
  dsh-scribe status   Print runtime and settings status
  dsh-scribe -h       Show this help
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    printHelp();
    return;
  }

  const cmd = args[0] || "status";

  if (cmd === "build") {
    const res = await ensureOverlayExecutable({ force: true });
    if (res.pendingRestart) {
      console.warn(`Compiled update skipped swap (DshCaptions.exe is currently running). Finish recordings and exit the DSH service running Scribe before rebuilding: ${res.exePath}`);
      process.exitCode = 2;
    } else {
      console.log(`Built desktop overlay executable: ${res.exePath}`);
    }
    return;
  }

  if (cmd === "status") {
    const { customPrompt, glossary, ...settings } = loadSettings();
    console.log(
      JSON.stringify(
        {
          runtime: { ...getRuntimeStatus(), speakerReady: speakerInstalled(), appAudioReady: appAudioInstalled() },
          settings: { ...settings, hasCustomPrompt: Boolean(customPrompt), glossaryCount: glossary.length }
        },
        null,
        2
      )
    );
    return;
  }

  printHelp();
}

main().catch((err) => {
  console.error("[dsh-scribe]", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
