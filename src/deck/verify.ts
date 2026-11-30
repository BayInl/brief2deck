// Three-tier number verification (product-plan §7.4):
//   v  原文   — the number appears in the material (text or tables)
//   d  推算   — derivable from two material numbers (difference, ratio, share, growth, sum)
//   u  查无出处 — neither; or an explicit material gap "[待补充]"
// Only meaningful numbers are checked (years, quarters, months, ordinals are skipped).
import type { Material, Slide } from "./types";
import { GAP_MARK } from "./types";
import { cellInfo, extractNumbers, type ParsedNumber } from "../material/numbers";

export type Verdict = "v" | "d" | "u";
export interface NumberCheck {
  raw: string;
  verdict: Verdict;
  /** Human-readable reason, e.g. "(1,080−1,150) ÷ 1,150". */
  why?: string;
  /** Slice that contains the number, when verdict is v. */
  source?: string;
}

interface SourceNum {
  value: number;
  scaled: number;
  percent: boolean;
  source: string;
}

export function materialNumbers(m: Material): SourceNum[] {
  const out: SourceNum[] = [];
  for (const p of m.paragraphs) for (const n of extractNumbers(p.text)) out.push({ value: n.value, scaled: n.scaled, percent: n.percent, source: p.id });
  for (const t of m.tables)
    for (const r of t.rows)
      for (const c of r) {
        const info = cellInfo(c);
        if (info) out.push({ value: info.value, scaled: info.value * info.scale, percent: info.percent, source: t.id });
      }
  return out;
}

const close = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const fmt = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Half a unit of the last displayed digit: "87%" → 0.5, "7.7%" → 0.05. */
function displayTolerance(raw: string): number {
  const m = /\d(?:\.(\d+))?/.exec(raw.replace(/[,，]/g, "").match(/\d+(?:\.\d+)?/)?.[0] ?? "");
  const decimals = m?.[1]?.length ?? 0;
  return 0.5 * 10 ** -decimals + 1e-9;
}

/** Verbatim check: the number appears in the material. */
export function findVerbatim(n: ParsedNumber, src: SourceNum[]): SourceNum | undefined {
  const abs = Math.abs(n.value);
  // A percentage only matches a percentage and a plain number only a plain number ("18%" is not "18 家").
  return src.find((s) => s.percent === n.percent && (s.value === n.value || (n.scaled !== n.value && s.scaled === n.scaled) || (n.value < 0 && s.value === abs && !s.percent)));
}

/**
 * Derived check, deliberately conservative: only combines numbers from the
 * slide's own sources plus numbers already verified on the same slide, and only
 * within the precision the number is displayed with.
 */
export function findDerivation(n: ParsedNumber, pool: number[]): string | null {
  const vals = [...new Set(pool)];
  // With many candidate numbers (big tables) almost any integer is "reachable" by chance: demand a tighter match.
  const tol = displayTolerance(n.raw) / (vals.length > 24 ? 5 : 1);
  for (const a of vals)
    for (const b of vals) {
      if (a === b || b === 0) continue;
      if (n.percent) {
        const g = ((a - b) / b) * 100; // "下降 7.7%" is written unsigned: compare magnitudes too
        if (close(g, n.value, tol) || close(Math.abs(g), Math.abs(n.value), tol)) return `(${fmt(a)}−${fmt(b)}) ÷ ${fmt(b)}`;
        if (close((a / b) * 100, n.value, tol)) return `${fmt(a)} ÷ ${fmt(b)}`;
      } else {
        if (close(a - b, n.value, tol)) return `${fmt(a)} − ${fmt(b)}`;
        if (close(a + b, n.value, tol)) return `${fmt(a)} + ${fmt(b)}`;
        if (close(a / b, n.value, tol)) return `${fmt(a)} ÷ ${fmt(b)}`;
      }
    }
  return null;
}

/** "7 个百分点" style numbers: difference of two percentages from the slide's sources. */
function findPointDiff(n: ParsedNumber, pct: number[]): string | null {
  const tol = displayTolerance(n.raw);
  for (const a of pct) for (const b of pct) if (a !== b && close(Math.abs(a - b), Math.abs(n.value), tol)) return `${fmt(a)}% − ${fmt(b)}%`;
  return null;
}

/** All human-visible text of a slide, used for verification and proof view. */
export function slideTexts(s: Slide): string[] {
  const t: string[] = [s.title];
  switch (s.layout) {
    case "cover":
      t.push(s.kicker ?? "", s.subtitle ?? "");
      break;
    case "bullets":
      for (const p of s.points) t.push(p.head, p.body ?? "");
      break;
    case "stats":
      for (const x of s.stats) t.push(x.value + (x.unit ?? ""), x.label, x.caption ?? "");
      break;
    case "compare":
      t.push(s.left.head, s.left.tag ?? "", ...s.left.items, s.right.head, s.right.tag ?? "", ...s.right.items);
      break;
    case "chart":
      if (s.takeaway) t.push(s.takeaway.label, s.takeaway.value, s.takeaway.text ?? "");
      break;
    case "table":
      break;
  }
  if (s.notes) t.push(s.notes);
  return t.filter(Boolean);
}

export interface SlideVerification {
  checks: NumberCheck[];
  gaps: number;
  /** raw → verdict, used by the proof view to mark numbers in rendered text. */
  byRaw: Map<string, NumberCheck>;
}

export function verifySlide(s: Slide, m: Material): SlideVerification {
  const src = materialNumbers(m);
  const allowed = new Set(s.sources ?? []);
  const checks: NumberCheck[] = [];
  const byRaw = new Map<string, NumberCheck>();
  let gaps = 0;

  // Pass 1: collect numbers, mark verbatim ones.
  const found: ParsedNumber[] = [];
  for (const text of slideTexts(s)) {
    if (text.includes(GAP_MARK)) {
      gaps++;
      byRaw.set(GAP_MARK, { raw: GAP_MARK, verdict: "u", why: "材料中未提供" });
    }
    for (const n of extractNumbers(text)) if (!found.some((f) => f.raw === n.raw)) found.push(n);
  }
  const pool = src.filter((x) => allowed.has(x.source) && !x.percent).map((x) => x.value);
  // Percentages of the same slide sources: their differences are "percentage points" (68% − 61% = 7 pp).
  const pctPool = src.filter((x) => allowed.has(x.source) && x.percent).map((x) => x.value);
  for (const n of found) {
    const hit = findVerbatim(n, src);
    if (hit) {
      const c: NumberCheck = { raw: n.raw, verdict: "v", source: hit.source };
      checks.push(c);
      byRaw.set(n.raw, c);
      if (!n.percent) pool.push(Math.abs(n.value));
    }
  }
  // Pass 2: try to explain the rest from the slide's own number pool.
  for (const n of found) {
    if (byRaw.has(n.raw)) continue;
    const why = findDerivation(n, pool) ?? (n.percent ? null : findPointDiff(n, pctPool));
    const c: NumberCheck = why ? { raw: n.raw, verdict: "d", why } : { raw: n.raw, verdict: "u" };
    checks.push(c);
    byRaw.set(n.raw, c);
  }
  return { checks, gaps, byRaw };
}

export function summarise(v: SlideVerification): { v: number; d: number; u: number } {
  const r = { v: 0, d: 0, u: v.gaps };
  for (const c of v.checks) r[c.verdict]++;
  return r;
}
