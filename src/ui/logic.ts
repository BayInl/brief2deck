// Pure UI helpers (no DOM, no signals) — unit tested in logic.test.ts.
import type { BriefParams, Deck, Slide } from "../deck/types";
import { GAP_MARK } from "../deck/types";
import type { FactIssue } from "../ai/factcheck";
import type { BuiltDeck } from "./build";

// ── layout names ──────────────────────────────────────────────────────────────
export const LAYOUT_NAME: Record<string, string> = { cover: "封面", closing: "结尾", bullets: "要点", chart: "图表", stats: "数据卡", compare: "对比", table: "表格" };
/** Display name of a slide's layout ("结尾" for a closing cover). */
export const layoutName = (s: Pick<Slide, "layout"> & { variant?: string }) => LAYOUT_NAME[s.layout === "cover" && s.variant === "closing" ? "closing" : s.layout] ?? s.layout;

// ── fact-check labels ─────────────────────────────────────────────────────────
/** Human label of a fact-check field path, e.g. "points.1.head" → "要点 2". */
export function pathLabel(path: string): string {
  const [head, idx] = path.split(".");
  const n = idx != null && /^\d+$/.test(idx) ? Number(idx) + 1 : null;
  switch (head) {
    case "title":
      return "标题";
    case "subtitle":
      return "副标题";
    case "kicker":
      return "小标题";
    case "points":
      return n ? `要点 ${n}` : "要点";
    case "asks":
      return n ? `诉求 ${n}` : "诉求";
    case "stats":
      return n ? `数据卡 ${n}` : "数据卡";
    case "left":
      return "左栏";
    case "right":
      return "右栏";
    case "takeaway":
      return "结论";
    case "notes":
      return "讲稿";
    default:
      return "正文";
  }
}
export const severityLabel = (s: FactIssue["severity"]) => (s === "high" ? "与材料不符" : "依据不足");
/** Issues that "全部采纳" can apply automatically (a non-null replacement). */
export const fixable = (issues: FactIssue[]) => issues.filter((i) => i.fix !== null);

// ── download precheck ─────────────────────────────────────────────────────────
export interface PageCount {
  /** 0-based slide index. */
  index: number;
  count: number;
}
export interface PrecheckResult {
  gaps: PageCount[];
  overflow: PageCount[];
  issues: PageCount[];
  total: { gaps: number; overflow: number; issues: number };
}

const countOf = (text: string, needle: string) => (text ? text.split(needle).length - 1 : 0);
/** Every string inside a slide (title, body, stats, notes…) — data refs only hold header names. */
function slideStrings(s: Slide): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(s);
  return out;
}
export const gapCount = (s: Slide) => slideStrings(s).reduce((n, t) => n + countOf(t, GAP_MARK), 0);

/** What to warn about before downloading: material gaps, overflowing text boxes, unresolved fact-check issues. */
export function precheck(deck: Deck, built: Pick<BuiltDeck, "slides">, issues: FactIssue[]): PrecheckResult {
  const gaps: PageCount[] = [];
  const overflow: PageCount[] = [];
  const iss: PageCount[] = [];
  deck.slides.forEach((s, index) => {
    const g = gapCount(s);
    if (g) gaps.push({ index, count: g });
    const b = built.slides[index];
    const o = b ? b.boxes.filter((x) => x.kind === "text" && x.overflow).length || b.overflow.length : 0;
    if (o) overflow.push({ index, count: o });
    const n = issues.filter((i) => i.slideId === s.id).length;
    if (n) iss.push({ index, count: n });
  });
  const sum = (xs: PageCount[]) => xs.reduce((n, x) => n + x.count, 0);
  return { gaps, overflow, issues: iss, total: { gaps: sum(gaps), overflow: overflow.length, issues: sum(iss) } };
}
export const precheckClean = (r: PrecheckResult) => r.total.gaps + r.total.overflow + r.total.issues === 0;

// ── cost accounting ───────────────────────────────────────────────────────────
export interface BillEntry {
  at: number;
  purpose: string;
  model: string;
  cost: number;
}
/**
 * The CU meter of the deck being worked on.
 * - live: every call made for it is listed (entries).
 * - saved: a reopened deck — only its saved total is known (base); calls made after reopening are listed.
 * - sample: the built-in sample deck (0 CU).
 */
export interface Bill {
  kind: "live" | "saved" | "sample";
  base: number;
  entries: BillEntry[];
}
export const EMPTY_BILL: Bill = { kind: "live", base: 0, entries: [] };
export const round2 = (v: number) => Math.round(v * 100) / 100;
export const billTotal = (b: Bill) => round2(b.base + b.entries.reduce((n, e) => n + e.cost, 0));
export const isStoryEntry = (e: BillEntry) => e.purpose === "storyline";
export const storyCostOf = (b: Bill) => round2(b.entries.filter(isStoryEntry).reduce((n, e) => n + e.cost, 0));
export const addEntry = (b: Bill, e: BillEntry): Bill => ({ ...b, entries: [...b.entries, e] });
/**
 * Identity of "the same deck in the making" (material + brief). A storyline run with a different key starts a
 * brand-new bill; with the same key (regenerate, re-make the deck) the bill accumulates.
 */
export const storyKey = (brief: BriefParams, materialText: string) => JSON.stringify([brief, materialText.trim()]);

export const PURPOSE_LABEL: Record<string, string> = { storyline: "故事线", deck: "成稿", "deck-continue": "成稿（补全）", factcheck: "核验", rewrite: "重写" };
export const purposeLabel = (p: string) => PURPOSE_LABEL[p] ?? p;
/** Topbar / bill number: never "0.00" for nothing spent, 2 decimals for small amounts. */
export const fmtSpent = (v: number) => (v === 0 ? "0" : v < 0.1 ? v.toFixed(2) : v < 10 ? (Math.round(v * 10) / 10).toString() : String(Math.round(v)));

// ── presentation ──────────────────────────────────────────────────────────────
/** Largest 16:9 box that fits in w×h. */
export function fit169(w: number, h: number): { width: number; height: number } {
  const width = Math.max(0, Math.floor(Math.min(w, (h * 16) / 9)));
  return { width, height: Math.floor((width * 9) / 16) };
}
export type PresentKey = "next" | "prev" | "exit" | "panel" | "first" | "last" | null;
export function presentKey(key: string): PresentKey {
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
    case " ":
    case "Spacebar":
    case "PageDown":
    case "Enter":
      return "next";
    case "ArrowLeft":
    case "ArrowUp":
    case "PageUp":
    case "Backspace":
      return "prev";
    case "Escape":
    case "Esc":
      return "exit";
    case "n":
    case "N":
      return "panel";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}
export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};


// ── page management (pure) ───────────────────────────────────────────────────
export type PageOp = { kind: "move"; k: number; dir: -1 | 1 } | { kind: "dup" | "remove" | "insert"; k: number } | { kind: "restore"; k: number; slide: import("../deck/types").Slide };

/** Apply a page operation; returns the same array (unchanged) when the op is a no-op, plus the page to select. */
export function applyPageOp<S extends { id: string }>(slides: S[], op: PageOp, mk: { newId: () => string; blank: () => S }): { slides: S[]; sel: number } {
  const sl = [...slides];
  const k = Math.max(0, Math.min(op.k, sl.length - 1));
  if (op.kind === "move") {
    const j = k + op.dir;
    if (j < 0 || j >= sl.length) return { slides, sel: k };
    [sl[k], sl[j]] = [sl[j], sl[k]];
    return { slides: sl, sel: j };
  }
  if (op.kind === "dup") {
    sl.splice(k + 1, 0, { ...structuredClone(sl[k]), id: mk.newId() });
    return { slides: sl, sel: k + 1 };
  }
  if (op.kind === "remove") {
    if (sl.length <= 1) return { slides, sel: k };
    sl.splice(k, 1);
    return { slides: sl, sel: Math.min(k, sl.length - 1) };
  }
  if (op.kind === "insert") {
    sl.splice(k + 1, 0, mk.blank());
    return { slides: sl, sel: k + 1 };
  }
  if (op.kind !== "restore") return { slides, sel: k };
  const at = Math.max(0, Math.min(op.k, sl.length));
  sl.splice(at, 0, op.slide as unknown as S);
  return { slides: sl, sel: at };
}
