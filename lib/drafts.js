import { appendedPeriod, continuationPlan, finishStatement, stableRevision } from "./scenes.js";
import { canDisplayDirectly } from "./translator.js";

// Offline recognition punctuates every partial as if the speaker had stopped.
// A provisional full stop may disappear as more words arrive. This is ONLY
// a display rule. A different final sentence must still be translated in full.
function extendsText(text, prefix) {
  if (text.startsWith(prefix)) return true;
  if (!/[.。?!？！]$/u.test(prefix)) return false;
  const stem = prefix.slice(0, -1).trimEnd();
  if (!stem || !text.startsWith(stem) || text.length <= stem.length) return false;
  return /[\s,，:：;；]/u.test(text[stem.length]) || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(stem);
}

// Each input owns its display, throttle, in-flight request and clause context.
// No text, reference to the previous row or timer is shared across inputs.
export class LiveDraft {
  live = null;
  active = null;
  completed = null;
  earlier = null;
  anchor = null;
  lastText = "";
  lastAt = 0;

  constructor(app = false) {
    this.app = app;
  }

  cancel() {
    const active = this.active;
    this.active = null;
    active?.controller.abort();
    if (this.live) this.live.pending = false;
  }

  reset(keepLive = false) {
    this.cancel();
    this.completed = this.earlier = this.anchor = null;
    this.lastText = "";
    this.lastAt = 0;
    if (!keepLive) this.live = null;
    else if (this.live) {
      this.live.translatedText = "";
      delete this.live.direct;
      delete this.live.firstVisibleMs;
    }
  }

  update(row, settings) {
    const text = row.sourceText;
    if (this.live?.direct && !canDisplayDirectly(row, settings)) this.reset();
    const previous = this.live;
    const growing = previous && extendsText(text, previous.sourceText);
    // A correction in the tail need not interrupt a slow, still-valid prefix.
    if (this.active && !extendsText(text, this.active.text)) this.cancel();
    if (!growing) {
      if (this.completed && !extendsText(text, this.completed.text)) {
        // ASR may rewrite the last few words but keep the first clause.
        // Fall back one step only, never display a known-invalid suffix.
        this.completed = this.earlier && extendsText(text, this.earlier.text) ? this.earlier : null;
        this.earlier = null;
      }
      if (!continuationPlan(text, this.anchor, settings)) this.anchor = null;
      if (!this.active && !this.completed) this.lastText = "";
    }
    row.translatedText = growing ? previous.translatedText : this.completed?.result.text || this.anchor?.translation || "";
    if (row.translatedText) row.firstVisibleMs = previous?.firstVisibleMs;
    row.pending = Boolean(this.active);
    this.live = row;
  }

  dueAt(settings) {
    if (!this.live || this.live.direct || this.active || !settings.translationEnabled || !settings.translateLiveDraft) return Infinity;
    const text = this.live.sourceText;
    if (text === this.lastText || text === this.completed?.text || !/[\p{L}\p{N}]/u.test(text)) return Infinity;
    const complete = /[.?!。？！…]["')\]”’」』）]*$/.test(text);
    if (!complete && [...text].length < 2) return Infinity;
    const smallEdit = settings.incrementalTranslation && this.lastText && text.startsWith(this.lastText)
      && text.length - this.lastText.length < 4 && !/[,，:：;；]$/.test(text);
    const stableAt = complete || (text.length >= 6 && !smallEdit) ? 0 : this.live.updatedAt + 300;
    let due = this.lastAt + settings.draftIntervalMs;
    if (this.app && this.completed && settings.incrementalTranslation && extendsText(text, this.completed.text)) {
      // The offline recognizer revises whole sentences on a short cadence.
      // Coalesce intermediate frames and let a slow first answer be read.
      // The final event always bypasses this preview budget.
      const rest = Math.round(Math.min(settings.draftIntervalMs, this.completed.result.latencyMs) / 2);
      due = Math.max(due, this.completed.finishedAt + rest);
      if (!/[,，:：;；]$/.test(text)) {
        due = Math.max(due, this.lastAt + Math.min(1600, 2 * settings.draftIntervalMs));
        // Wait for a new decoder frame instead of sending an old hypothesis
        // from a timer immediately before the next revision.
        if (this.live.updatedAt < due) return Infinity;
      }
    }
    return Math.max(stableAt, due);
  }

  displayDirect(settings) {
    if (!this.app || !this.live || !settings.translateLiveDraft || !canDisplayDirectly(this.live, settings)) return false;
    const row = this.live;
    this.reset();
    row.direct = true;
    row.translatedText = row.sourceText;
    row.firstVisibleMs ??= Math.max(0, Date.now() - row.startedAt);
    this.live = row;
    return true;
  }

  start(settings, previous, translate, render) {
    this.lastAt = Date.now();
    const text = this.lastText = this.live.sourceText;
    const prior = settings.incrementalTranslation ? this.live.translatedText : "";
    const draft = this.active = {
      text, previous, controller: new AbortController(),
      onDelta: partial => {
        if (this.active !== draft || !this.live) return;
        const first = this.live.firstVisibleMs == null;
        this.live.firstVisibleMs ??= Math.max(0, Date.now() - this.live.startedAt);
        this.live.translatedText = stableRevision(prior, partial);
        render(first);
      }
    };
    this.live.pending = true;
    draft.promise = translate(text, draft.controller.signal, partial => draft.onDelta(partial), this.anchor);
    const finish = result => {
      if (this.active !== draft || !this.live) return;
      this.active = null;
      this.live.pending = false;
      this.live.translatedText = result?.text || prior;
      if (result) {
        this.earlier = this.app && settings.incrementalTranslation ? this.completed : null;
        this.completed = { text, result, previous, finishedAt: Date.now() };
      }
      if (result?.route && settings.incrementalTranslation && (!result.reusedChars || /[,，;；:：、]$/u.test(text))) {
        this.anchor = { text, translation: result.text, provider: result.route.provider, model: result.route.model };
      }
      render(true, true);
    };
    void draft.promise.then(finish, () => finish(null));
  }

  take(entry, previous, settings) {
    if (entry.pending && this.app && canDisplayDirectly(entry, settings)) {
      if (this.live?.direct && extendsText(entry.sourceText, this.live.sourceText)) entry.firstVisibleMs = this.live.firstVisibleMs;
      this.reset();
      return { result: { text: entry.sourceText, direct: true, latencyMs: 0, firstTextMs: 0 } };
    }
    if (this.live?.direct) this.reset();
    const matches = d => entry.pending && d && d.previous === previous &&
      (d.text === entry.sourceText || (settings.incrementalTranslation && appendedPeriod(entry.sourceText, d.text)));
    const exact = matches(this.completed) ? this.completed : matches(this.earlier) ? this.earlier : null;
    let result = exact?.result;
    if (result && exact.text !== entry.sourceText) {
      result = { ...result, text: finishStatement(result.text, settings.targetLanguage), reusedChars: exact.text.length };
    }
    const draft = !result && matches(this.active) ? this.active : null;
    if (draft) this.active = null; // transfer ownership, including the streaming callback
    if (entry.pending && this.live?.translatedText && extendsText(entry.sourceText, this.live.sourceText)) {
      entry.translatedText = this.live.translatedText;
      entry.firstVisibleMs = this.live.firstVisibleMs;
    } else if (entry.pending && this.app && settings.incrementalTranslation) {
      const valid = [this.completed, this.earlier].find(d => d && d.previous === previous && extendsText(entry.sourceText, d.text));
      if (valid) {
        entry.translatedText = valid.result.text;
        entry.firstVisibleMs = this.live?.firstVisibleMs;
      }
    }
    const anchor = this.anchor;
    this.reset();
    return { draft, result, anchor };
  }
}
