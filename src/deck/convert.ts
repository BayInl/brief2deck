// Local layout switching (0 CU): map a slide's content into another layout.
// Charts/tables need a DataRef, so they are only offered when the slide (or material) has data.
import type { LayoutId, Material, Slide } from "./types";
import { GAP_MARK } from "./types";

/** Short text fragments of a slide, used to seed other layouts. */
function fragments(s: Slide): { head: string; body?: string }[] {
  switch (s.layout) {
    case "bullets":
      return s.points;
    case "stats":
      return s.stats.map((x) => ({ head: `${x.label} ${x.value}${x.unit ?? ""}`, body: x.caption }));
    case "compare":
      return [
        { head: `${s.left.head}${s.left.tag ? " " + s.left.tag : ""}`, body: s.left.items.join("；") },
        { head: `${s.right.head}${s.right.tag ? " " + s.right.tag : ""}`, body: s.right.items.join("；") },
      ];
    case "chart":
      return s.takeaway ? [{ head: `${s.takeaway.label} ${s.takeaway.value}`, body: s.takeaway.text }] : [{ head: s.title }];
    case "cover":
      return [{ head: s.subtitle || s.title }];
    case "table":
      return [{ head: s.title }];
  }
}

export function availableLayouts(s: Slide, m: Material): LayoutId[] {
  const hasData = s.layout === "chart" || s.layout === "table";
  const out: LayoutId[] = ["cover", "bullets", "stats", "compare"];
  if (hasData || m.tables.length) out.push("chart", "table");
  return out;
}

export function convertLayout(s: Slide, to: LayoutId, m: Material): Slide {
  if (s.layout === to) return s;
  const base = { id: s.id, title: s.title, notes: s.notes, sources: s.sources };
  const fr = fragments(s);
  const dataRef = s.layout === "chart" ? s.chart.data : s.layout === "table" ? s.data : undefined;
  const fallbackRef = m.tables[0] ? { table: m.tables[0].id, category: m.tables[0].headers[0], values: m.tables[0].headers.slice(1, 2) } : undefined;
  switch (to) {
    case "cover":
      return { ...base, layout: "cover", variant: "cover", subtitle: fr[0]?.head };
    case "bullets":
      return { ...base, layout: "bullets", points: fr.slice(0, 4) };
    case "stats":
      return {
        ...base,
        layout: "stats",
        stats: (fr.length >= 2 ? fr : [...fr, { head: "补充指标" }]).slice(0, 3).map((f) => {
          const num = /[+\-−]?\d[\d,，.]*/.exec(f.head)?.[0];
          return { value: num ?? GAP_MARK, label: f.head.replace(num ?? "", "").trim().slice(0, 10) || "指标", caption: f.body?.slice(0, 30) };
        }),
      };
    case "compare": {
      const half = Math.max(1, Math.ceil(fr.length / 2));
      const side = (xs: typeof fr, name: string) => ({ head: xs[0]?.head.slice(0, 8) || name, items: (xs.length ? xs : [{ head: name }]).map((x) => x.body || x.head).slice(0, 4) });
      return { ...base, layout: "compare", left: side(fr.slice(0, half), "方案 A"), right: side(fr.slice(half), "方案 B") };
    }
    case "chart": {
      const ref = dataRef ?? fallbackRef;
      if (!ref) return s;
      return { ...base, layout: "chart", chart: { type: "bar", data: { ...ref, values: ref.values.slice(0, 1) }, highlight: s.layout === "table" ? s.highlight : undefined } };
    }
    case "table": {
      const ref = dataRef ?? fallbackRef;
      if (!ref) return s;
      const line = s.layout === "chart" ? s.chart.line : undefined;
      return { ...base, layout: "table", data: { ...ref, values: line ? [...ref.values, line] : ref.values }, highlight: s.layout === "chart" ? s.chart.highlight : undefined };
    }
  }
}
