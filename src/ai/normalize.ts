// Turn loosely-shaped model output into valid Storyline / Slide objects.
// Principle: never let broken data reach the canvas — repair, then degrade gracefully.
// Everything here is deterministic code (0 CU): no extra model calls.
import type { BriefParams, BulletsSlide, ChartType, CoverSlide, DataRef, LayoutId, Material, OutlineItem, Slide, StatItem, Storyline } from "../deck/types";
import { GAP_MARK, LAYOUTS } from "../deck/types";
import { findColumn, resolveDataRef } from "../deck/dataref";
import { findDerivation, findVerbatim, materialNumbers } from "../deck/verify";
import { extractNumbers, type ParsedNumber } from "../material/numbers";

type Obj = Record<string, unknown>;
type BulletStyle = NonNullable<BulletsSlide["style"]>;
/** Drop role prefixes models like to add to titles: "封面：…", "结尾:…", "第3页：…". */
export const cleanTitle = (t: string) => t.replace(/^\s*(封面|结尾|结语|尾页|标题|第\s*\d+\s*页)\s*[:：]\s*/, "").trim();
const str = (v: unknown, max = 200): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").replace(/\s+/g, " ").trim().slice(0, max);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const LAYOUT_ALIASES: Record<string, LayoutId> = { closing: "cover", ending: "cover", end: "cover", title: "cover", list: "bullets", points: "bullets", bullet: "bullets", stat: "stats", numbers: "stats", kpi: "stats", comparison: "compare", vs: "compare", bar: "chart", line: "chart", pie: "chart", graph: "chart" };

export function asLayout(v: unknown): LayoutId | null {
  const s = str(v, 20).toLowerCase();
  if ((LAYOUTS as readonly string[]).includes(s)) return s as LayoutId;
  return LAYOUT_ALIASES[s] ?? null;
}

function sourcesOf(v: unknown, m: Material): string[] {
  const valid = new Set([...m.paragraphs.map((p) => p.id), ...m.tables.map((t) => t.id)]);
  return [...new Set(arr(v).map((x) => str(x, 8).toUpperCase()).filter((x) => valid.has(x)))];
}

const needsTable = (l: LayoutId) => l === "chart" || l === "table";

/** True when the material carries at least one meaningful number (any table, or a number in the paragraphs). */
export const materialHasNumbers = (m: Material): boolean => m.tables.length > 0 || m.paragraphs.some((p) => extractNumbers(p.text).length > 0);

// ── Internal-trace scrubbing ────────────────────────────────────────────────
// The model sees material as numbered slices ([S3] / [T1]) and a "故事线"; neither must leak onto slides or notes.
const REF = String.raw`[ST]\d+(?:\s*[、,，和及]\s*[ST]?\d+)*`;
const SRC_REF_RE = new RegExp(String.raw`[（(]?\s*(?:数据)?(?:来自|来源|出处|参见|引自|见|据)\s*[:：]?\s*(?:材料)?(?:编号)?\s*${REF}\s*[)）]?`, "g");
const BRACKET_REF_RE = new RegExp(String.raw`[\[【(（]\s*${REF}\s*[\]】)）]`, "g");
const LABEL_REF_RE = /(^|[^A-Za-z0-9])[ST]\d+\s*[:：]\s*/g;
const CLAUSE_SPLIT = /(?<=[，,。；;！!？?])/;
const PUNCT_END = /[，,。；;！!？?]$/;

/** Remove the clauses (comma / period separated) whose text matches `re`. */
function dropClauses(s: string, re: RegExp): string {
  const kept = s.split(CLAUSE_SPLIT).filter((c) => !re.test(c.replace(PUNCT_END, "").trim()));
  return kept.join("").replace(/[，,；;、:：]\s*$/, "").trim();
}

const tidy = (s: string) =>
  s
    .replace(/[（(]\s*[)）]/g, "")
    .replace(/\s*[，,、；;:：]\s*(?=[，,、；;。！？!?])/g, "")
    .replace(/\s+(?=[，,、；;。！？!?）)])/g, "")
    .replace(/^[\s，,、；;:：。]+/, "")
    .replace(/[\s，,、；;:：]+$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();

/** Strip material-slice references ("（来自 S3）", "[T1]", "S3：") and "故事线" mentions. */
export function scrubTrace(s: string): string {
  if (!s) return s;
  let t = s.replace(SRC_REF_RE, "").replace(BRACKET_REF_RE, "").replace(LABEL_REF_RE, "$1");
  if (t.includes("故事线")) t = dropClauses(t, /故事线/);
  return tidy(t);
}

const NOTES_OPENER = /^\s*(?:这是|这一页是|这页是|下面是)?(?:封面页|结尾页|尾页|本页|这一页|这页|此页)(?:主要|用来|用于|是)?(?:讲|展示|介绍|说明|总结|放|呈现)?(?:的是)?\s*[，,：:。、]?\s*/;
/** Speaker notes: no trace refs and no page-describing openers ("封面页，" / "本页…" / "结尾页…"). */
export function scrubNotes(s: string): string {
  return scrubTrace(scrubTrace(s).replace(NOTES_OPENER, ""));
}

/** Caption / takeaway text: also drop "单位：…" (the renderer shows the column unit) and "数据来自…" clauses. */
const scrubCaption = (s: string) => dropClauses(dropClauses(scrubTrace(s), /^单位\s*[:：]/), /^(数据)?(来自|来源|出处)/);

// ── Numbers in titles ───────────────────────────────────────────────────────
// Small counts like "三个结论 / 2 件事" describe the page, not data.
const COUNTING = /^\s*(?:个(?!月|百分点|点)|件|条|项|大|步|类|招|方面|种|句话)/;

function pointDiff(n: ParsedNumber, pct: number[]): boolean {
  const decimals = (n.raw.replace(/[,，]/g, "").match(/\.(\d+)/)?.[1] ?? "").length;
  const tol = 0.5 * 10 ** -decimals + 1e-9;
  for (const a of pct) for (const b of pct) if (a !== b && Math.abs(Math.abs(a - b) - Math.abs(n.value)) <= tol) return true;
  return false;
}

/**
 * Replace every number token that cannot be traced to the material (verbatim, or derived from
 * the cited sources) with GAP_MARK. Years / months / quarters are not number tokens (extractNumbers).
 */
export function gapUnknownNumbers(text: string, m: Material, sources: string[] = []): string {
  const found = extractNumbers(text);
  if (!found.length) return text;
  const src = materialNumbers(m);
  // Derivations (differences, ratios, growth) only from the page's own cited sources: across the whole
  // material almost any round percentage is "reachable" by chance.
  const scoped = sources.length ? src.filter((x) => sources.includes(x.source)) : [];
  const pool = scoped.filter((x) => !x.percent).map((x) => x.value);
  const pct = scoped.filter((x) => x.percent).map((x) => x.value);
  let out = text;
  for (const n of [...found].sort((a, b) => b.index - a.index)) {
    const after = text.slice(n.index + n.raw.length);
    if (!n.percent && n.scaled === n.value && Number.isInteger(n.value) && n.value >= 0 && n.value <= 10 && COUNTING.test(after)) continue;
    if (findVerbatim(n, src) || (pool.length && findDerivation(n, pool)) || (!n.percent && pointDiff(n, pct))) continue;
    out = out.slice(0, n.index) + GAP_MARK + out.slice(n.index + n.raw.length);
  }
  return out;
}

// ── Layout heuristics ───────────────────────────────────────────────────────
const PLAN_RE = /计划|下一步|步骤|路径|里程碑|路线图|规划|roadmap|next\s*steps?/i;
const COMPARE_RE = /\bvs\.?(?![a-z])|对比|前后|改版前|改版后|一升一降/i;
const STYLE_ALIASES: Record<string, BulletStyle> = { cards: "cards", card: "cards", list: "list", numbered: "list", timeline: "timeline", steps: "timeline", roadmap: "timeline" };
const asStyle = (v: unknown): BulletStyle | undefined => STYLE_ALIASES[str(v, 12).toLowerCase()];

/** A model-provided point index, accepted only when it is an integer inside the list. */
function emphasisOf(v: unknown, n: number): number | undefined {
  const k = typeof v === "number" ? v : typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(k) && k >= 0 && k < n ? k : undefined;
}

/** Storyline-level variety: too many bullets pages, or this page closes / sits in a run of 3 bullets. */
function needsVariety(s: Storyline, k: number): boolean {
  const L = s.items.map((it) => it.layout);
  if (L.filter((l) => l === "bullets").length > 2) return true;
  const b = (j: number) => L[j] === "bullets";
  return (b(k - 2) && b(k - 1)) || (b(k - 1) && b(k + 1)) || (b(k + 1) && b(k + 2));
}

/** Bullets → stats when every point head (2–3 points) carries exactly one number found verbatim in the material. */
export function bulletsToStats(points: BulletsSlide["points"], m: Material): StatItem[] | null {
  if (points.length < 2 || points.length > 3) return null;
  const src = materialNumbers(m);
  const out: StatItem[] = [];
  for (const p of points) {
    const ns = extractNumbers(p.head);
    if (ns.length !== 1 || !findVerbatim(ns[0], src)) return null;
    const n = ns[0];
    const rest = p.head.slice(n.index + n.raw.length).trimStart();
    const tail = /^[元家人个次件台户份名]/.exec(rest)?.[0] ?? "";
    const scale = /(%|万|亿)$/.exec(n.raw)?.[1] ?? "";
    const value = n.raw.replace(/\s*(%|万|亿)$/, "").replace(/^\+/, "");
    const label = tidy(`${p.head.slice(0, n.index)} ${rest.slice(tail.length)}`);
    if (!label) return null;
    out.push({ value, unit: scale + tail || undefined, label: label.slice(0, 16), caption: p.body ? p.body.slice(0, 50) : undefined });
  }
  return out;
}

// ── Storyline ───────────────────────────────────────────────────────────────
export function normalizeStoryline(o: Obj | null, m: Material, pages: number, fallbackTitle: string, p?: Partial<BriefParams>): Storyline {
  const raw = arr(o?.items ?? o?.slides ?? o?.pages ?? o?.outline);
  const hasNums = materialHasNumbers(m);
  const items: OutlineItem[] = [];
  raw.forEach((r) => {
    const x = (r ?? {}) as Obj;
    const srcs = sourcesOf(x.sources, m);
    const title = gapUnknownNumbers(scrubTrace(cleanTitle(str(x.title ?? x.headline, 60))), m, srcs);
    if (!title) return;
    let layout = asLayout(x.layout) ?? "bullets";
    const variant = str(x.layout).toLowerCase() === "closing" || str(x.variant) === "closing" ? "closing" : undefined;
    // Charts/tables only when the page actually cites a pasted table (anti-fabrication / no mismatched data).
    if (needsTable(layout) && (m.tables.length === 0 || !srcs.some((id) => id.startsWith("T")))) layout = "bullets";
    // No numbers in the material: number cards could only be invented.
    if (layout === "stats" && !hasNums) layout = "bullets";
    items.push({ id: `s${items.length + 1}`, title, layout, variant, intent: scrubTrace(str(x.intent ?? x.note ?? x.description, 80)) || undefined, sources: srcs, section: str(x.section, 20) || undefined });
  });
  const max = Math.min(16, pages + 2);
  const trimmed = items.slice(0, max);
  const topic = str(p?.topic, 40);
  const title = topic || str(o?.title, 40) || fallbackTitle;
  if (trimmed.length && trimmed[0].layout !== "cover") trimmed.unshift({ id: "s0", title, layout: "cover", intent: "封面" });
  if (topic && trimmed[0]?.layout === "cover") trimmed[0].title = topic;
  trimmed.forEach((it, i) => (it.id = `s${i + 1}`));
  diversifyOutline(trimmed);
  const gaps = arr(o?.gaps)
    .map((g) => (typeof g === "string" ? { text: str(g, 120) } : { page: Number((g as Obj)?.page) || undefined, text: str((g as Obj)?.text ?? (g as Obj)?.gap, 120) }))
    .filter((g) => g.text);
  return { title, thesis: str(o?.thesis ?? o?.conclusion, 120), items: trimmed, gaps };
}

/**
 * More than 2 bullets pages, or 3 pages in a row with one layout: convert bullets pages whose
 * title/intent reads as a comparison into "compare". Never invents chart/table pages.
 * (Number-carrying bullets become stats later, in normalizeSlide, where the points are known.)
 */
function diversifyOutline(items: OutlineItem[]): void {
  items.forEach((it, k) => {
    if (it.layout !== "bullets") return;
    const tooMany = items.filter((x) => x.layout === "bullets").length > 2;
    const run3 = k >= 2 && items[k - 1].layout === "bullets" && items[k - 2].layout === "bullets";
    if ((tooMany || run3) && COMPARE_RE.test(`${it.title} ${it.intent ?? ""}`)) it.layout = "compare";
  });
}

// ── DataRef repair ──────────────────────────────────────────────────────────
/** Validate a DataRef; fix column names / table id when possible; null if unusable. */
export function repairDataRef(v: unknown, m: Material): DataRef | null {
  const x0 = (typeof v === "string" ? { table: v } : (v ?? {})) as Obj;
  // accept common variants: {table:"T2", columns:[…]}, {tableId:…}, {category, values} at top level
  const x: Obj = { ...x0, table: x0.table ?? x0.tableId ?? x0.id, values: x0.values ?? x0.columns ?? x0.series ?? x0.fields, category: x0.category ?? x0.label ?? x0.x };
  // Only fall back to the sole table when the model clearly meant a table (gave columns / a category).
  const named = m.tables.find((t) => t.id === str(x.table, 8).toUpperCase());
  const table = named ?? (m.tables.length === 1 && (arr(x.values).length || str(x.category)) ? m.tables[0] : undefined);
  if (!table) return null;
  let category = str(x.category, 40);
  let values = arr(x.values).map((s) => str(s, 40)).filter(Boolean);
  // canonicalise to the exact header text so the deck stores real column names
  const ci0 = findColumn(table.headers, category);
  category = table.headers[ci0 >= 0 ? ci0 : 0];
  values = values.map((c) => findColumn(table.headers, c)).filter((k) => k >= 0).map((k) => table.headers[k]);
  if (!values.length) {
    // pick numeric columns other than the category
    const ci = findColumn(table.headers, category);
    values = table.headers.filter((_, k) => k !== ci && table!.rows.some((r) => /\d/.test(r[k] ?? ""))).slice(0, 2);
  }
  const rows = arr(x.rows).map((s) => str(s, 40)).filter(Boolean);
  const ref: DataRef = { table: table.id, category, values, ...(rows.length ? { rows } : {}) };
  try {
    const r = resolveDataRef(ref, m.tables);
    if (!r.cells.length) return rows.length ? repairDataRef({ ...x, rows: [] }, m) : null;
    return ref;
  } catch {
    return null;
  }
}

// ── Slides ──────────────────────────────────────────────────────────────────
export interface SlideContext {
  /** Brief parameters: cover kicker (scene · org) and cover title (topic) come from here, never from the model. */
  params?: Partial<Pick<BriefParams, "topic" | "scene" | "org">>;
  /** The confirmed storyline: closing recap fallback and deck-level layout variety. */
  storyline?: Storyline;
  /** Slides produced so far, indexed like storyline.items (may be sparse). */
  slides?: readonly (Slide | undefined)[];
  /** Single-page rewrite: keep the page's layout (no variety conversion). */
  rewrite?: boolean;
}

/** Cover kicker generated by code: "复盘汇报 · 销售运营部". */
export function coverKicker(p?: SlideContext["params"]): string | undefined {
  const scene = str(p?.scene, 8);
  if (!scene) return undefined;
  const label = scene === "周报" ? "周报" : scene === "通用" ? "工作汇报" : `${scene}汇报`;
  const org = str(p?.org, 20);
  return org ? `${label} · ${org}` : label;
}

type Base = { id: string; title: string; notes?: string; sources?: string[] };

function pointsOf(x: Obj): BulletsSlide["points"] {
  return arr(x.points ?? x.items)
    .map((p) => (typeof p === "string" ? { head: scrubTrace(str(p, 40)) } : { head: scrubTrace(str((p as Obj)?.head ?? (p as Obj)?.title, 40)), body: scrubTrace(str((p as Obj)?.body, 70)) || undefined }))
    .filter((p) => p.head);
}

function degradeToBullets(base: Base, item: OutlineItem | undefined, x: Obj): BulletsSlide {
  const pts = pointsOf(x);
  return { ...base, layout: "bullets", points: pts.length ? pts.slice(0, 4) : [{ head: item?.intent || base.title }] };
}

/** One-line recap from the thesis: its first clause, at most 40 chars. */
const thesisLine = (t: string) => (t.split(/[；;。]/)[0] ?? "").trim().slice(0, 40);

function closingPoints(o: Obj, ctx: SlideContext): string[] | undefined {
  const own = arr(o.points ?? o.recap ?? o.conclusions)
    .map((x) => scrubTrace(str(typeof x === "object" && x ? ((x as Obj).head ?? (x as Obj).text ?? (x as Obj).title) : x, 60)).slice(0, 40))
    .filter(Boolean);
  const out = [...new Set(own)].slice(0, 3);
  const s = ctx.storyline;
  if (out.length < 2 && s) {
    const content = s.items.filter((it) => it.layout !== "cover" && !it.title.includes(GAP_MARK)).map((it) => it.title.slice(0, 40));
    const key = [content[0], content.length > 1 ? content[content.length - 1] : undefined].filter((t): t is string => !!t);
    for (const c of [thesisLine(s.thesis), ...key]) if (c && !out.includes(c) && out.length < 3) out.push(c);
  }
  return out.length ? out : undefined;
}

function closingAsks(o: Obj): string[] | undefined {
  const asks = arr(o.asks ?? o.requests ?? o.support ?? o.needs)
    .map((x) => scrubTrace(str(typeof x === "object" && x ? ((x as Obj).text ?? (x as Obj).head) : x, 80)).slice(0, 40))
    .filter(Boolean);
  return asks.length ? [...new Set(asks)].slice(0, 2) : undefined;
}

const CLOSING_THANKS = /^\s*(谢谢|感谢|致谢|结束|Q\s*&\s*A|thank|the\s+end)/i;

function coverSlide(base: Base, o: Obj, item: OutlineItem | undefined, ctx: SlideContext): CoverSlide {
  const closing = item?.variant === "closing" || str(o.variant) === "closing" || str(o.layout) === "closing";
  const subtitle = scrubTrace(str(o.subtitle, 70)) || undefined;
  if (closing) {
    // The closing page is "总结与请求": a bare thank-you title gives way to it.
    const title = CLOSING_THANKS.test(base.title) && base.title.length <= 12 ? "总结与请求" : base.title;
    return { ...base, title, layout: "cover", variant: "closing", subtitle, points: closingPoints(o, ctx), asks: closingAsks(o) };
  }
  const topic = str(ctx.params?.topic, 48);
  const title = topic || base.title;
  const pov = topic && base.title !== topic ? base.title : undefined;
  const thesis = ctx.storyline?.thesis ? str(ctx.storyline.thesis, 70) : undefined;
  return { ...base, layout: "cover", variant: "cover", title, kicker: coverKicker(ctx.params), subtitle: subtitle || pov || (topic ? thesis : undefined) || undefined };
}

function statsSlide(base: Base, o: Obj, item: OutlineItem | undefined, m: Material): Slide {
  const stats = arr(o.stats ?? o.items)
    .map((s) => {
      const x = (s ?? {}) as Obj;
      const value = str(x.value, 12) || GAP_MARK;
      return { value: /待补充/.test(value) ? GAP_MARK : value, unit: str(x.unit, 6) || undefined, label: scrubTrace(str(x.label, 16)), caption: scrubCaption(str(x.caption, 50)) || undefined };
    })
    .filter((s) => s.label);
  if (stats.length < 2) return degradeToBullets(base, item, o);
  // Mostly-missing data (or no numbers in the material at all): a list of what to fill in, never invented values.
  const noNums = !materialHasNumbers(m);
  const isGap = (s: StatItem) => noNums || s.value === GAP_MARK;
  if (stats.filter(isGap).length >= 2) {
    const points = stats.slice(0, 4).map((s) => ({
      head: s.label,
      body: (isGap(s) ? `需要补齐：${s.label}${s.unit ? `（${s.unit}）` : ""}` : `${s.value}${s.unit ?? ""}${s.caption ? `，${s.caption}` : ""}`).slice(0, 70),
    }));
    return { ...base, layout: "bullets", style: "list", points };
  }
  return { ...base, layout: "stats", stats: stats.slice(0, 3) };
}

function buildSlide(o: Obj, item: OutlineItem | undefined, m: Material, index: number, ctx: SlideContext): Slide {
  const layout = asLayout(o.layout) ?? item?.layout ?? "bullets";
  const base: Base = {
    id: item?.id ?? `s${index + 1}`,
    title: scrubTrace(cleanTitle(str(o.title, 48))) || item?.title || "未命名页面",
    notes: scrubNotes(str(o.notes, 200)) || undefined,
    sources: sourcesOf(o.sources, m).length ? sourcesOf(o.sources, m) : item?.sources,
  };
  switch (layout) {
    case "cover":
      return coverSlide(base, o, item, ctx);
    case "bullets":
      return degradeToBullets(base, item, o);
    case "stats":
      return statsSlide(base, o, item, m);
    case "compare": {
      const side = (v: unknown) => {
        const x = (v ?? {}) as Obj;
        return { head: scrubTrace(str(x.head ?? x.title, 16)), tag: str(x.tag, 10) || undefined, items: arr(x.items ?? x.points).map((s) => scrubTrace(str(s, 40))).filter(Boolean).slice(0, 5) };
      };
      const left = side(o.left);
      const right = side(o.right);
      return left.head && right.head && left.items.length && right.items.length ? { ...base, layout: "compare", left, right } : degradeToBullets(base, item, o);
    }
    case "table": {
      if (item && !(item.sources ?? []).some((id) => id.startsWith("T")) && !/^T\d+$/i.test(str((o.data as Obj)?.table ?? o.table))) return degradeToBullets(base, item, o);
      const data = repairDataRef(o.data ?? o.dataRef ?? (typeof o.table === "object" ? o.table : { table: o.table, category: o.category, values: o.values ?? o.columns }), m);
      return data ? { ...base, layout: "table", data, highlight: str(o.highlight, 30) || undefined, sources: [...new Set([data.table, ...(base.sources ?? [])])] } : degradeToBullets(base, item, o);
    }
    case "chart": {
      const c = ((o.chart ?? o) as Obj) ?? {};
      const data = repairDataRef(c.data ?? c.dataRef ?? o.data ?? { table: c.table ?? o.table, category: c.category ?? o.category, values: c.values ?? o.values }, m);
      if (!data) return degradeToBullets(base, item, o);
      const type: ChartType = (["bar", "line", "pie"] as const).includes(str(c.type) as ChartType) ? (str(c.type) as ChartType) : "bar";
      const table = m.tables.find((t) => t.id === data.table)!;
      const lineCol = str(c.line, 40);
      const line = lineCol && findColumn(table.headers, lineCol) >= 0 && type === "bar" ? table.headers[findColumn(table.headers, lineCol)] : undefined;
      const values = line ? data.values.filter((v) => findColumn(table.headers, v) !== findColumn(table.headers, line)) : data.values;
      const tk = (o.takeaway ?? {}) as Obj;
      const takeaway = str(tk.value, 14) ? { label: scrubTrace(str(tk.label, 16)) || "关键数字", value: str(tk.value, 14), text: scrubCaption(str(tk.text, 60)) || undefined } : undefined;
      return {
        ...base,
        layout: "chart",
        chart: { type, data: { ...data, values: values.length ? values.slice(0, 1) : data.values.slice(0, 1) }, line, highlight: str(c.highlight, 30) || undefined },
        takeaway,
        sources: [...new Set([data.table, ...(base.sources ?? [])])],
      };
    }
  }
}

/** Most recent bullets slide before index k (deck order). */
function prevBullets(slides: SlideContext["slides"], k: number): BulletsSlide | undefined {
  for (let j = Math.min(k, slides?.length ?? 0) - 1; j >= 0; j--) {
    const s = slides?.[j];
    if (s?.layout === "bullets") return s;
  }
  return undefined;
}

/** Bullets post-processing: content-based variety conversion, style and emphasis. */
function finishBullets(s: BulletsSlide, o: Obj, item: OutlineItem | undefined, m: Material, k: number, ctx: SlideContext): Slide {
  const modelStyle = asStyle(o.style);
  const planLike = modelStyle === "timeline" || PLAN_RE.test(`${s.title} ${item?.title ?? ""} ${item?.intent ?? ""}`);
  const forced = s.style; // set by a degraded stats page ("list")
  if (!forced && !planLike && !ctx.rewrite && ctx.storyline && (item?.layout === "stats" || needsVariety(ctx.storyline, k))) {
    const prev = ctx.slides?.[k - 1]?.layout ?? ctx.storyline.items[k - 1]?.layout;
    const next = ctx.storyline.items[k + 1]?.layout;
    const stats = prev !== "stats" && next !== "stats" ? bulletsToStats(s.points, m) : null;
    if (stats) return { id: s.id, layout: "stats", title: s.title, notes: s.notes, sources: s.sources, stats };
  }
  const emphasis = emphasisOf(o.emphasis, s.points.length);
  const p = prevBullets(ctx.slides, k);
  const prevStyle: BulletStyle | undefined = p ? (p.style ?? "cards") : undefined;
  let style: BulletStyle | undefined = forced ?? modelStyle ?? (planLike ? "timeline" : undefined);
  // Alternate cards / list so that consecutive bullets pages look different.
  // A rewrite keeps the page's own (valid) style.
  if (!forced && !ctx.rewrite && style && style !== "timeline" && style === prevStyle) style = undefined;
  if (!style) style = prevStyle === "cards" ? "list" : "cards";
  return { ...s, style, emphasis };
}

export function normalizeSlide(o: Obj, item: OutlineItem | undefined, m: Material, index: number, ctx: SlideContext = {}): Slide {
  const s = buildSlide(o, item, m, index, ctx);
  return s.layout === "bullets" ? finishBullets(s, o, item, m, index, ctx) : s;
}
