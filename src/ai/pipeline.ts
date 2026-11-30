// AI pipeline: storyline (C1, complete) → deck (C2, stream) → single-slide rewrite (C4, complete).
import type { BriefParams, Deck, Material, Slide, Storyline } from "../deck/types";
import { estimateTokens } from "../material/numbers";
import type { LlmAdapter } from "./llm";
import { estimateRange } from "./models";
import { deckPrompt, rewritePrompt, storylinePrompt } from "./prompts";
import { firstObject, ObjectScanner } from "./scan";
import { normalizeSlide, normalizeStoryline, type SlideContext } from "./normalize";

// ── budgets ─────────────────────────────────────────────────────────────────
export const storylineMaxTokens = (pages: number) => 400 + 120 * pages;
export const deckMaxTokens = (n: number) => Math.min(16000, 300 + 430 * n);
export const REWRITE_MAX = 900;

const tok = (p: { system: string; user: string }) => estimateTokens(p.system) + estimateTokens(p.user);

export function estimateStoryline(p: BriefParams, m: Material): [number, number] {
  const pr = storylinePrompt(p, m);
  return estimateRange(tok(pr), storylineMaxTokens(p.pages), 80 + 70 * p.pages);
}
export function estimateDeck(p: BriefParams, m: Material, s: Storyline): [number, number] {
  const pr = deckPrompt(p, m, s);
  const n = s.items.length;
  const [lo, hi] = estimateRange(tok(pr), deckMaxTokens(n), 120 + 260 * n);
  // worst case includes one automatic continuation after truncation
  return [lo, hi + estimateRange(tok(pr), Math.round(deckMaxTokens(n) / 2), 0)[1]];
}
export function estimateRewrite(p: BriefParams, m: Material, slide: Slide): [number, number] {
  return estimateRange(tok(rewritePrompt(p, m, slide, "")), REWRITE_MAX, 320);
}

export class PipelineError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "PipelineError";
  }
}

// ── C1: storyline ───────────────────────────────────────────────────────────
/** What the user can already see while the storyline streams: the thesis and the page titles written so far. */
export interface StoryPeek {
  thesis?: string;
  items: string[];
}
const unq = (x: string) => x.replace(/\\"/g, '"').replace(/\\n/g, " ").replace(/\\\\/g, "\\");
export function peekStoryline(text: string): StoryPeek {
  const thesis = /"thesis"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text)?.[1];
  const at = text.indexOf('"items"');
  const items = at < 0 ? [] : [...text.slice(at).matchAll(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => unq(m[1]).trim()).filter(Boolean);
  return { thesis: thesis ? unq(thesis).trim() : undefined, items };
}

// Streamed (same cost as a plain call) so the waiting screen can show titles as they are written.
export async function generateStoryline(llm: LlmAdapter, p: BriefParams, m: Material, signal?: AbortSignal, onPeek?: (peek: StoryPeek) => void): Promise<{ storyline: Storyline; cost: number; model: string }> {
  const pr = storylinePrompt(p, m);
  let acc = "";
  let shown = "";
  const r = await llm.stream({ ...pr, maxTokens: storylineMaxTokens(p.pages), purpose: "storyline", signal }, (d) => {
    acc += d;
    if (!onPeek) return;
    const pk = peekStoryline(acc);
    const key = `${pk.thesis ?? ""}|${pk.items.join("|")}`;
    if (key !== shown) {
      shown = key;
      onPeek(pk);
    }
  });
  const s = normalizeStoryline(firstObject(r.text || acc), m, p.pages, p.topic || "汇报", p);
  if (s.items.length < 2) throw new PipelineError("没能生成有效的故事线，请调整材料后重试", "bad_storyline");
  return { storyline: s, cost: r.cost, model: r.model };
}

// ── C2: deck (streamed) ─────────────────────────────────────────────────────
export interface DeckProgress {
  /** Called whenever a slide becomes available (index into storyline.items). */
  onSlide: (index: number, slide: Slide) => void;
  /** Raw text of the slide currently being written (for the "writing…" thumbnail). */
  onPartial?: (index: number, text: string) => void;
}

export async function generateDeck(llm: LlmAdapter, p: BriefParams, m: Material, s: Storyline, cb: DeckProgress, signal?: AbortSignal): Promise<{ slides: Slide[]; cost: number; model: string; filled: string[] }> {
  const slides: (Slide | undefined)[] = new Array(s.items.length).fill(undefined);
  // Cover kicker/title from the brief, closing recap fallback and layout variety need deck context (0 CU).
  const ctx: SlideContext = { params: p, storyline: s, slides };
  let cost = 0;
  let model = "";
  const indexOf = (o: Record<string, unknown>, fallback: number) => {
    const id = String(o.id ?? "");
    const k = s.items.findIndex((it) => it.id === id);
    return k >= 0 && !slides[k] ? k : fallback;
  };

  const run = async (onlyIds?: string[]) => {
    const pr = deckPrompt(p, m, s, onlyIds);
    const order = onlyIds ? s.items.map((it, i) => (onlyIds.includes(it.id) ? i : -1)).filter((i) => i >= 0) : s.items.map((_, i) => i);
    let next = 0;
    let partial = "";
    const sc = new ObjectScanner((o) => {
      const k = indexOf(o, order[next] ?? -1);
      if (k < 0) return;
      const slide = normalizeSlide(o, s.items[k], m, k, ctx);
      slides[k] = slide;
      cb.onSlide(k, slide);
      while (next < order.length && slides[order[next]]) next++;
      partial = "";
    });
    const r = await llm.stream({ ...pr, maxTokens: deckMaxTokens(order.length), purpose: onlyIds ? "deck-continue" : "deck", signal }, (d) => {
      sc.push(d);
      partial += d;
      if (cb.onPartial && order[next] !== undefined) cb.onPartial(order[next], partial.slice(-160));
    });
    cost += r.cost;
    model = r.model;
    return r;
  };

  const first = await run();
  let missing = s.items.filter((_, i) => !slides[i]).map((it) => it.id);
  if (missing.length && first.stopReason === "maxTokens" && !signal?.aborted) {
    await run(missing); // one automatic continuation (already included in the pre-call estimate)
    missing = s.items.filter((_, i) => !slides[i]).map((it) => it.id);
  }
  // Pages the model never produced: fall back to the storyline content (visible, editable, 0 CU).
  missing.forEach((id) => {
    const k = s.items.findIndex((it) => it.id === id);
    const it = s.items[k];
    const slide = normalizeSlide({ layout: it.layout === "cover" ? "cover" : "bullets", title: it.title, points: [{ head: it.intent || it.title }] }, it, m, k, ctx);
    slides[k] = slide;
    cb.onSlide(k, slide);
  });
  return { slides: slides as Slide[], cost, model, filled: missing };
}

// ── C4: rewrite one slide ───────────────────────────────────────────────────
export async function rewriteSlide(llm: LlmAdapter, p: BriefParams, m: Material, deck: Deck, index: number, instruction: string, signal?: AbortSignal): Promise<{ slide: Slide; cost: number; model: string }> {
  const cur = deck.slides[index];
  const r = await llm.complete({ ...rewritePrompt(p, m, cur, instruction), maxTokens: REWRITE_MAX, purpose: "rewrite", signal });
  const o = firstObject(r.text);
  if (!o) throw new PipelineError("AI 返回的内容无法解析，本页未改动", "bad_rewrite");
  const item = { id: cur.id, title: cur.title, layout: cur.layout, sources: cur.sources, variant: cur.layout === "cover" ? cur.variant : undefined };
  // Context for the cover kicker/title and closing recap; rewrite keeps the page's layout (no variety conversion).
  const storyline: Storyline = { title: deck.title, thesis: deck.thesis ?? "", items: deck.slides.map((x) => ({ id: x.id, title: x.title, layout: x.layout, variant: x.layout === "cover" ? x.variant : undefined })), gaps: [] };
  // The topic is not forced onto a rewritten cover: the user may be asking for a different title.
  const ctx: SlideContext = { params: { scene: p.scene, org: p.org }, storyline, slides: deck.slides.slice(0, index), rewrite: true };
  return { slide: normalizeSlide(o, item, m, index, ctx), cost: r.cost, model: r.model };
}

export function deckFrom(s: Storyline, p: BriefParams, slides: Slide[], id: string): Deck {
  const now = Date.now();
  return { id, schema: 1, title: s.title || p.topic || "汇报", theme: p.theme, createdAt: now, updatedAt: now, meta: { scene: p.scene, audience: p.audience, org: p.org, date: new Date(now).toISOString().slice(0, 7).replace("-", ".") }, thesis: s.thesis, slides };
}
