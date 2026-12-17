// Translation style is independent from optional timing and display presets.
function scene(id, label, enLabel, prompt, pauseCommitMs, draftIntervalMs, contextLines, prioritizeLive) {
  return { id, label, enLabel, prompt, tuning: { pauseCommitMs, draftIntervalMs, contextLines, prioritizeLive } };
}

export const SCENES = [
  scene("general", "通用", "General", "", 1300, 750, 3, false),
  scene("video", "影视与直播", "Video & live", "Use short, idiomatic dialogue. Preserve humor, emotional tone and speaker intent.", 900, 500, 2, true),
  scene("meeting", "会议与交流", "Meetings", "Preserve speakers, names, dates, owners, deadlines, decisions and uncertainty. Do not turn suggestions into commitments.", 800, 450, 3, true),
  scene("lecture", "课程与讲座", "Lectures", "Keep definitions, mathematical symbols, units, logic and examples consistent across sentences.", 1500, 900, 5, false),
  scene("research", "专业术语", "Terminology", "Use consistent terminology. Preserve names, abbreviations, units, numbers, negation and uncertainty. Do not infer unstated details.", 1600, 900, 6, false),
  scene("code", "编程与工程", "Engineering", "Preserve code, identifiers, file paths, commands, parameters and version numbers verbatim.", 1300, 750, 4, false)
];

export function validScene(id) {
  return SCENES.some((scene) => scene.id === id);
}

function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

// Only replace the chosen language/scope. The editor never needs to submit
// other people's concurrent edits to unrelated term lists.
export function replaceTerms(terms, { scope, language, text } = {}, languages) {
  if ((scope !== "*" && !validScene(scope)) || !languages.some((l) => l.code === language) || typeof text !== "string") {
    invalid("请选择有效的术语范围和目标语言");
  }
  const next = terms.filter((t) => t.scope !== scope || t.language !== language);
  const keys = new Set();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const pos = line.search(/[=\t＝]/);
    const source = line.slice(0, pos).trim();
    const target = line.slice(pos + 1).trim();
    if (pos < 1 || !source || !target || source.length > 80 || target.length > 120 || /[\x00-\x1f]/.test(source + target)) {
      invalid(`第 ${index + 1} 行请填写「原词 = 译词」，原词最多 80 字，译词最多 120 字`);
    }
    const key = source.toLowerCase();
    if (keys.has(key)) invalid(`第 ${index + 1} 行的原词重复`);
    keys.add(key);
    next.push({ scope, language, source, target });
  }
  if (next.length > 500) invalid("术语库最多保存 500 条，请精简后再保存");
  return next;
}

export function sanitizeGlossary(raw, languages) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((t) => t && (t.scope === "*" || validScene(t.scope)) &&
    languages.some((l) => l.code === t.language) && typeof t.source === "string" && typeof t.target === "string" &&
    t.source.trim() && t.source.length <= 80 && t.target.trim() && t.target.length <= 120 &&
    !/[\x00-\x1f]/.test(t.source + t.target)).slice(0, 500)
    .map(({ scope, language, source, target }) => ({ scope, language, source: source.trim(), target: target.trim() }));
}

export function matchingTerms(text, settings) {
  const lower = text.toLowerCase();
  const matches = [];
  const word = (ch) => /[a-z0-9_]/.test(ch || "");
  for (const t of settings.glossary || []) {
    if (t.language !== settings.targetLanguage || (t.scope !== "*" && t.scope !== settings.scene)) continue;
    const key = t.source.toLowerCase();
    if (!key) continue;
    for (let pos = lower.indexOf(key); pos >= 0; pos = lower.indexOf(key, pos + key.length)) {
      if ((word(key[0]) && word(lower[pos - 1])) || (word(key.at(-1)) && word(lower[pos + key.length]))) continue;
      matches.push({ start: pos, end: pos + key.length, term: t });
    }
  }
  matches.sort((a, b) => (b.end - b.start) - (a.end - a.start) || Number(a.term.scope === "*") - Number(b.term.scope === "*"));
  const accepted = [];
  const unique = new Map();
  for (const m of matches) {
    if (accepted.some((a) => m.start < a.end && m.end > a.start)) continue;
    accepted.push(m);
    unique.set(m.term.source.toLowerCase(), m.term);
    if (unique.size >= 12) break;
  }
  return [...unique.values()];
}

// A standalone period is a display edit. Questions, numbers with more
// digits and other revisions still use the normal full translation path.
export function appendedPeriod(text, previous) {
  return Boolean(previous && /[.。]$/u.test(text) && text.slice(0, -1).trimEnd() === previous &&
    /[\p{L}\p{N}]$/u.test(previous));
}

export function finishStatement(text, targetLanguage) {
  if (/[.。?!？！…]$/u.test(text)) return text;
  return text + (/^(zh|ja)/.test(targetLanguage) ? "。" : ".");
}

// Lock only a translated clause with a visible boundary. Changes to an
// earlier word or a term spanning that boundary require the whole sentence.
export function continuationPlan(source, anchor, settings) {
  if (!settings.incrementalTranslation || !anchor || !source.startsWith(anchor.text)) return null;
  const tail = source.slice(anchor.text.length);
  const sep = tail.match(/^\s*([,，;；:：、])\s*/u);
  const ended = /[,，;；:：、]$/u.test(anchor.text);
  if (!ended && !sep) return null;
  if (sep && /\d$/.test(anchor.text) && /^\d/.test(tail.slice(sep[0].length))) return null;
  if (/\d[,，:：]$/.test(anchor.text) && /^\s*\d/.test(tail)) return null;
  const fragment = tail.slice(sep?.[0].length || 0).trim();
  if (!/[\p{L}\p{N}]/u.test(fragment)) return null;
  const lower = source.toLowerCase();
  for (const t of matchingTerms(source, settings)) {
    const key = t.source.toLowerCase();
    const offset = lower.lastIndexOf(key, anchor.text.length - 1);
    if (offset >= 0 && offset + key.length > anchor.text.length) return null;
  }
  const cjk = /^(?:zh|ja)/.test(settings.targetLanguage);
  const mark = sep?.[1] || anchor.text.at(-1);
  const punctuation = /[:：]/.test(mark) ? (cjk ? "：" : ":") : /[;；]/.test(mark) ? (cjk ? "；" : ";") : (cjk ? "，" : ",");
  const prefix = anchor.translation.replace(/[.,;:。；：，、\s]+$/u, "") + punctuation + (cjk ? "" : " ");
  return { fragment, prefix, sourcePrefix: source.slice(0, source.length - fragment.length) };
}

export function joinContinuation(plan, partial) {
  const cleaned = partial.trimStart();
  if (cleaned.startsWith(plan.prefix.trimEnd())) return cleaned;
  return plan.prefix + cleaned.replace(/^[,，;；:：、\s]+/u, "");
}

// Do not replace an established line with each short streaming prefix.
// Keep the common text until the replacement grows past the first change.
export function stableRevision(previous, partial) {
  if (!previous || !partial || partial.length >= previous.length) return partial;
  let shared = 0;
  while (shared < partial.length && previous[shared] === partial[shared]) shared++;
  return shared === partial.length || partial.length - shared < 3 ? previous : partial;
}
