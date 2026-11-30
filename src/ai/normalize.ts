// Turn loosely-shaped model output into valid Storyline / Slide objects.
// Principle: never let broken data reach the canvas — repair, then degrade gracefully.
import type { BulletsSlide, ChartType, DataRef, LayoutId, Material, OutlineItem, Slide, Storyline } from "../deck/types";
import { GAP_MARK, LAYOUTS } from "../deck/types";
import { findColumn, resolveDataRef } from "../deck/dataref";

type Obj = Record<string, unknown>;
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

// ── Storyline ───────────────────────────────────────────────────────────────
export function normalizeStoryline(o: Obj | null, m: Material, pages: number, fallbackTitle: string): Storyline {
  const raw = arr(o?.items ?? o?.slides ?? o?.pages ?? o?.outline);
  const items: OutlineItem[] = [];
  raw.forEach((r) => {
    const x = (r ?? {}) as Obj;
    const title = cleanTitle(str(x.title ?? x.headline, 60));
    if (!title) return;
    let layout = asLayout(x.layout) ?? "bullets";
    const variant = str(x.layout).toLowerCase() === "closing" || str(x.variant) === "closing" ? "closing" : undefined;
    const srcs = sourcesOf(x.sources, m);
    // Charts/tables only when the page actually cites a pasted table (anti-fabrication / no mismatched data).
    if (needsTable(layout) && (m.tables.length === 0 || !srcs.some((id) => id.startsWith("T")))) layout = "bullets";
    items.push({ id: `s${items.length + 1}`, title, layout, variant, intent: str(x.intent ?? x.note ?? x.description, 80) || undefined, sources: srcs, section: str(x.section, 20) || undefined });
  });
  const max = Math.min(16, pages + 2);
  const trimmed = items.slice(0, max);
  if (trimmed.length && trimmed[0].layout !== "cover") trimmed.unshift({ id: "s0", title: str(o?.title, 40) || fallbackTitle, layout: "cover", intent: "封面" });
  trimmed.forEach((it, i) => (it.id = `s${i + 1}`));
  const gaps = arr(o?.gaps)
    .map((g) => (typeof g === "string" ? { text: str(g, 120) } : { page: Number((g as Obj)?.page) || undefined, text: str((g as Obj)?.text ?? (g as Obj)?.gap, 120) }))
    .filter((g) => g.text);
  return { title: str(o?.title, 40) || fallbackTitle, thesis: str(o?.thesis ?? o?.conclusion, 120), items: trimmed, gaps };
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
function degradeToBullets(base: { id: string; title: string; notes?: string; sources?: string[] }, item: OutlineItem | undefined, x: Obj): BulletsSlide {
  const pts = arr(x.points ?? x.items)
    .map((p) => (typeof p === "string" ? { head: str(p, 40) } : { head: str((p as Obj)?.head ?? (p as Obj)?.title, 40), body: str((p as Obj)?.body, 70) || undefined }))
    .filter((p) => p.head);
  return { ...base, layout: "bullets", points: pts.length ? pts.slice(0, 4) : [{ head: item?.intent || base.title }] };
}

export function normalizeSlide(o: Obj, item: OutlineItem | undefined, m: Material, index: number): Slide {
  const layout = asLayout(o.layout) ?? item?.layout ?? "bullets";
  const base = {
    id: item?.id ?? `s${index + 1}`,
    title: cleanTitle(str(o.title, 48)) || item?.title || "未命名页面",
    notes: str(o.notes, 200) || undefined,
    sources: sourcesOf(o.sources, m).length ? sourcesOf(o.sources, m) : item?.sources,
  };
  switch (layout) {
    case "cover": {
      const closing = item?.variant === "closing" || str(o.variant) === "closing" || str(o.layout) === "closing";
      return { ...base, layout: "cover", variant: closing ? "closing" : "cover", kicker: str(o.kicker, 30) || undefined, subtitle: str(o.subtitle, 70) || undefined };
    }
    case "bullets":
      return degradeToBullets(base, item, o);
    case "stats": {
      const stats = arr(o.stats ?? o.items)
        .map((s) => {
          const x = (s ?? {}) as Obj;
          const value = str(x.value, 12) || GAP_MARK;
          return { value: /待补充/.test(value) ? GAP_MARK : value, unit: str(x.unit, 6) || undefined, label: str(x.label, 16), caption: str(x.caption, 50) || undefined };
        })
        .filter((s) => s.label);
      return stats.length >= 2 ? { ...base, layout: "stats", stats: stats.slice(0, 3) } : degradeToBullets(base, item, o);
    }
    case "compare": {
      const side = (v: unknown) => {
        const x = (v ?? {}) as Obj;
        return { head: str(x.head ?? x.title, 16), tag: str(x.tag, 10) || undefined, items: arr(x.items ?? x.points).map((s) => str(s, 40)).filter(Boolean).slice(0, 5) };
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
      const takeaway = str(tk.value, 14) ? { label: str(tk.label, 16) || "关键数字", value: str(tk.value, 14), text: str(tk.text, 60) || undefined } : undefined;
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
