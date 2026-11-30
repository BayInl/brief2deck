// Semantic slide → positioned boxes (before text fitting).
// Geometry follows design/04-themes.html on a 1280×720 canvas.
import type { BulletsSlide, ChartSlide, CompareSide, CompareSlide, CoverSlide, MaterialTable, Slide, StatsSlide, TableSlide } from "../deck/types";
import { GAP_MARK } from "../deck/types";
import { tryResolve, DataRefError, resolveDataRef } from "../deck/dataref";
import { CANVAS_H, CANVAS_W, para, type Box, type Para, type Rect, type TextBox, type TextStyle } from "./boxes";
import type { Theme } from "./theme";

export interface LayoutCtx {
  theme: Theme;
  tables: MaterialTable[];
  pageNo: number;
  total: number;
  deckTitle: string;
  org?: string;
  date?: string;
  scene?: string;
}

const PAD = 80;
const pad2 = (n: number) => String(n).padStart(2, "0");

function text(role: string, r: Rect, paras: Para[] | string, style: TextStyle, fit?: [number, number]): Box {
  return { kind: "text", role, ...r, paras: typeof paras === "string" ? [para(paras)] : paras, style, fit };
}

/** Background + title + footer shared by content layouts. Returns the body rect. */
function chrome(s: Slide, c: LayoutCtx, out: Box[]): Rect {
  const t = c.theme;
  out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.bg, texture: t.texture });
  const footer: Para = { runs: [{ text: pad2(c.pageNo), color: t.accent, weight: 700 }, { text: ` / ${pad2(c.total)}` }] };
  if (t.id === "biz") {
    out.push({ kind: "rect", role: "title-bar", x: PAD, y: 66, w: 6, h: 40, fill: t.accent, radius: 3 });
    out.push(text("title", { x: PAD + 22, y: 60, w: 1098, h: 100 }, s.title, { font: "sans", size: 42, weight: 700, color: t.ink, lineHeight: 1.25 }, [28, 42]));
    out.push({ kind: "rect", role: "rule", x: PAD, y: 668, w: 1120, h: 1, fill: t.line });
    out.push(text("footer", { x: PAD, y: 680, w: 800, h: 22 }, c.deckTitle, { font: "sans", size: 15, color: t.mute }));
    out.push(text("pageno", { x: 900, y: 680, w: 300, h: 22 }, [footer], { font: "sans", size: 15, color: t.mute, align: "right", nowrap: true }));
    return { x: PAD, y: 186, w: 1120, h: 462 };
  }
  out.push(text("title", { x: PAD, y: 52, w: 1120, h: 100 }, s.title, { font: "serif", size: 46, weight: 700, color: t.ink, lineHeight: 1.22, valign: "bottom" }, [30, 46]));
  out.push({ kind: "rect", role: "rule", x: PAD, y: 166, w: 56, h: 3, fill: t.accent });
  out.push({ kind: "rect", role: "rule", x: PAD, y: 662, w: 1120, h: 1, fill: t.line });
  out.push({ kind: "rect", role: "rule", x: PAD, y: 665, w: 1120, h: 1, fill: t.line });
  out.push(text("footer", { x: PAD, y: 678, w: 800, h: 22 }, c.deckTitle, { font: "serif", size: 15, color: t.mute }));
  out.push(text("pageno", { x: 900, y: 678, w: 300, h: 22 }, [footer], { font: "serif", size: 15, color: t.mute, align: "right", nowrap: true }));
  return { x: PAD, y: 196, w: 1120, h: 452 };
}

// ── cover / closing ─────────────────────────────────────────────────────────
function cover(s: CoverSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const closing = s.variant === "closing";
  const metaLine = [c.org, c.date].filter(Boolean).join("　");
  if (t.id === "biz") {
    out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.coverBg });
    if (closing) {
      out.push(text("title", { x: 0, y: 236, w: CANVAS_W, h: 140 }, s.title, { font: "sans", size: 96, weight: 800, color: t.coverInk, align: "center", valign: "middle", letterSpacing: 10 }, [56, 96]));
      out.push(text("subtitle", { x: 0, y: 392, w: CANVAS_W, h: 40 }, [s.subtitle, c.org].filter(Boolean).join(" · "), { font: "sans", size: 24, color: t.accent2, align: "center" }));
      return out;
    }
    // Concentric rings kept inside the canvas so PPTX editors don't show off-slide shapes.
    out.push({ kind: "rect", role: "deco", x: 720, y: 80, w: 560, h: 560, ellipse: true, line: { color: "#36527F", width: 2 } });
    out.push({ kind: "rect", role: "deco", x: 805, y: 165, w: 390, h: 390, ellipse: true, line: { color: "#36527F", width: 2 } });
    out.push({ kind: "rect", role: "deco", x: 890, y: 250, w: 220, h: 220, ellipse: true, fill: "#1D4A8F" });
    if (s.kicker) out.push(text("kicker", { x: 96, y: 150, w: 760, h: 30 }, s.kicker, { font: "sans", size: 20, weight: 600, color: t.accent2, letterSpacing: 6 }));
    out.push(text("title", { x: 96, y: 196, w: 760, h: 190 }, s.title, { font: "sans", size: 76, weight: 800, color: t.coverInk, lineHeight: 1.15 }, [44, 76]));
    if (s.subtitle) out.push(text("subtitle", { x: 96, y: 404, w: 700, h: 100 }, s.subtitle, { font: "sans", size: 28, color: t.coverSub, lineHeight: 1.5 }, [18, 28]));
    if (metaLine) {
      out.push({ kind: "rect", role: "rule", x: 96, y: 631, w: 48, h: 2, fill: t.accent });
      out.push(text("meta", { x: 160, y: 617, w: 700, h: 28 }, metaLine, { font: "sans", size: 18, color: t.accent2 }));
    }
    return out;
  }
  // ink
  out.push({ kind: "rect", role: "bg", x: 0, y: 0, w: CANVAS_W, h: CANVAS_H, fill: t.bg, texture: true });
  if (closing) {
    out.push(text("title", { x: 0, y: 236, w: CANVAS_W, h: 140 }, s.title, { font: "serif", size: 96, weight: 800, color: t.ink, align: "center", valign: "middle", letterSpacing: 10 }, [56, 96]));
    out.push({ kind: "rect", role: "rule", x: 612, y: 392, w: 56, h: 3, fill: t.accent });
    out.push(text("subtitle", { x: 0, y: 412, w: CANVAS_W, h: 40 }, [s.subtitle, c.org].filter(Boolean).join(" · "), { font: "serif", size: 24, color: t.mute, align: "center" }));
    return out;
  }
  if (s.kicker) out.push(text("kicker", { x: 110, y: 132, w: 760, h: 30 }, s.kicker, { font: "serif", size: 20, weight: 600, color: t.accent, letterSpacing: 10 }));
  out.push(text("title", { x: 106, y: 172, w: 840, h: 236 }, s.title, { font: "serif", size: 88, weight: 800, color: t.ink, lineHeight: 1.12, valign: "bottom" }, [48, 88]));
  out.push({ kind: "rect", role: "rule", x: 110, y: 424, w: 760, h: 1, fill: t.line });
  if (s.subtitle) out.push(text("subtitle", { x: 110, y: 446, w: 760, h: 110 }, s.subtitle, { font: "serif", size: 27, color: t.body, lineHeight: 1.6 }, [18, 27]));
  if (metaLine) out.push(text("meta", { x: 110, y: 620, w: 640, h: 28 }, metaLine, { font: "serif", size: 18, color: t.mute }));
  out.push({ kind: "rect", role: "rule", x: 1072, y: 110, w: 1, h: 420, fill: t.line });
  out.push(text("vertical", { x: 1086, y: 110, w: 40, h: 420 }, `${c.scene || "汇报"} · 结论先行`, { font: "serif", size: 24, weight: 600, color: t.mute, letterSpacing: 12, vertical: true }));
  const sealChars = (c.org || "汇报").replace(/\s/g, "").slice(0, 2);
  out.push({ kind: "rect", role: "seal", x: 1092, y: 556, w: 92, h: 92, fill: t.accent, radius: 10, rotate: -6 });
  const sealText = text("seal-text", { x: 1092, y: 556, w: 92, h: 92 }, [para(sealChars[0] ?? "汇"), para(sealChars[1] ?? "")], { font: "serif", size: 30, weight: 800, color: "#FBEFE2", align: "center", valign: "middle", lineHeight: 1.1 }) as TextBox;
  sealText.rotate = -6;
  out.push(sealText);
  return out;
}

// ── bullets ─────────────────────────────────────────────────────────────────
function bullets(s: BulletsSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const pts = s.points.slice(0, 4);
  const n = Math.max(1, pts.length);
  const gap = n >= 4 ? 18 : 28;
  const top = B.y + 6;
  const slotH = (B.h - 6 - (n - 1) * gap) / n;
  pts.forEach((p, i) => {
    const y = top + i * (slotH + gap);
    const badge = Math.min(64, slotH - 8);
    if (t.id === "biz") out.push({ kind: "rect", role: "badge", x: PAD, y, w: badge, h: badge, ellipse: true, fill: t.soft });
    else out.push({ kind: "rect", role: "badge", x: PAD + 2, y: y + 2, w: badge - 4, h: badge - 4, radius: 6, rotate: -3, line: { color: t.accent, width: 1.5 } });
    out.push(text("badge-no", { x: PAD, y, w: badge, h: badge }, String(i + 1), { font: t.titleFont, size: Math.round(badge * 0.47), weight: 800, color: t.accent, align: "center", valign: "middle", nowrap: true }));
    const headH = p.body ? Math.min(50, slotH * 0.55) : Math.min(slotH, 100);
    out.push(text("point-head", { x: PAD + 92, y: y + 2, w: 1028, h: headH }, p.head, { font: t.titleFont, size: 34, weight: 700, color: t.ink, lineHeight: 1.3 }, [22, 34]));
    if (p.body) out.push(text("point-body", { x: PAD + 92, y: y + headH + 8, w: 1028, h: slotH - headH - 8 }, p.body, { font: "sans", size: 24, color: t.body, lineHeight: 1.5 }, [16, 24]));
  });
  return out;
}

// ── stats ───────────────────────────────────────────────────────────────────
function stats(s: StatsSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const items = s.stats.slice(0, 3);
  const n = Math.max(1, items.length);
  const gap = 36;
  const w = (B.w - (n - 1) * gap) / n;
  const h = 360;
  const y = B.y + (B.h - h) / 2;
  const px = t.id === "biz" ? 36 : 0;
  items.forEach((it, i) => {
    const x = B.x + i * (w + gap);
    if (t.id === "biz") out.push({ kind: "rect", role: "card", x, y, w, h, fill: t.soft, radius: 14 });
    else out.push({ kind: "rect", role: "card-rule", x, y, w, h: 3, fill: i === 0 ? t.accent : t.ink });
    const gap0 = it.value.includes(GAP_MARK);
    const valueColor = gap0 ? t.mute : i === 0 ? t.accent : t.ink;
    const runs = gap0 ? [{ text: it.value }] : [{ text: it.value }, ...(it.unit ? [{ text: it.unit, scale: 0.45, weight: 700 as const }] : [])];
    out.push(text("stat-value", { x: x + px, y: y + 40, w: w - 2 * px, h: 126 }, [{ runs }], { font: gap0 ? "sans" : t.numFont, size: gap0 ? 40 : 116, weight: gap0 ? 600 : 800, color: valueColor, lineHeight: 1.05, valign: gap0 ? "middle" : "bottom", letterSpacing: gap0 ? 0 : -1, nowrap: true }, gap0 ? undefined : [44, 116]));
    out.push(text("stat-label", { x: x + px, y: y + 186, w: w - 2 * px, h: 40 }, it.label, { font: "sans", size: 28, weight: 700, color: t.ink, lineHeight: 1.3 }, [18, 28]));
    if (it.caption) out.push(text("stat-caption", { x: x + px, y: y + 234, w: w - 2 * px, h: 100 }, it.caption, { font: "sans", size: 21, color: t.mute, lineHeight: 1.5 }, [14, 21]));
  });
  return out;
}

// ── compare ─────────────────────────────────────────────────────────────────
function compare(s: CompareSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const colW = (B.w - 72) / 2;
  const y = B.y + 8;
  const h = B.h - 16;
  const side = (sd: CompareSide, x: number, left: boolean) => {
    if (t.id === "biz") {
      out.push(left ? { kind: "rect", role: "card", x, y, w: colW, h, fill: t.soft, radius: 14 } : { kind: "rect", role: "card", x, y, w: colW, h, radius: 14, line: { color: t.line, width: 2 } });
    } else {
      out.push({ kind: "rect", role: "card", x, y, w: colW, h, fill: "#FBF7EE", radius: 4, line: { color: t.line, width: 1 } });
      if (left) out.push({ kind: "rect", role: "card-rule", x, y, w: colW, h: 4, fill: t.accent });
    }
    out.push(text("col-head", { x: x + 40, y: y + 36, w: colW - 80 - (sd.tag ? 130 : 0), h: 52 }, sd.head, { font: t.titleFont, size: 34, weight: 700, color: t.ink, lineHeight: 1.25 }, [22, 34]));
    if (sd.tag) out.push(text("col-tag", { x: x + colW - 40 - 130, y: y + 40, w: 130, h: 44 }, sd.tag, { font: "num", size: 28, weight: 700, color: left ? t.accent : t.mute, align: "right", nowrap: true }, [16, 28]));
    out.push(text("col-items", { x: x + 40, y: y + 110, w: colW - 80, h: h - 140 }, sd.items.slice(0, 6).map((it) => para(it, { bullet: true })), { font: "sans", size: 25, color: t.body, lineHeight: 1.5, paraGap: 14 }, [16, 25]));
  };
  side(s.left, B.x, true);
  side(s.right, B.x + colW + 72, false);
  out.push(text("vs", { x: B.x + colW, y: y + h / 2 - 20, w: 72, h: 40 }, "VS", { font: t.titleFont, size: 22, weight: 800, color: t.mute, align: "center", valign: "middle" }));
  return out;
}

// ── table ───────────────────────────────────────────────────────────────────
function table(s: TableSlide, c: LayoutCtx): Box[] {
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const data = resolveOrMissing(s.data, c, B, out);
  if (!data) return out;
  const n = Math.min(data.cells.length, 10);
  const rowH = Math.max(44, Math.min(66, (B.h - 8) / (n + 1)));
  const fontSize = Math.round(Math.max(16, Math.min(27, rowH * 0.42)));
  out.push({ kind: "table", role: "table", x: B.x, y: B.y + 4, w: B.w, h: rowH * (n + 1), data: { ...data, cells: data.cells.slice(0, n), categories: data.categories.slice(0, n) }, highlight: s.highlight, fontSize, rowH });
  return out;
}

// ── chart ───────────────────────────────────────────────────────────────────
function chart(s: ChartSlide, c: LayoutCtx): Box[] {
  const t = c.theme;
  const out: Box[] = [];
  const B = chrome(s, c, out);
  const refValues = s.chart.line && s.chart.type === "bar" ? [...s.chart.data.values, s.chart.line] : s.chart.data.values;
  const data = resolveOrMissing({ ...s.chart.data, values: refValues }, c, B, out);
  if (!data) return out;
  const tk = s.takeaway;
  const chartW = tk ? 730 : B.w;
  out.push({ kind: "chart", role: "chart", x: B.x, y: B.y + 6, w: chartW, h: B.h - 12, type: s.chart.type, data, line: s.chart.line ? data.series[data.series.length - 1]?.name : undefined, highlight: s.chart.highlight });
  if (tk) {
    const x = B.x + chartW + 50;
    const w = B.x + B.w - x;
    out.push({ kind: "rect", role: "take-rule", x, y: B.y + 70, w: 4, h: 260, fill: t.accent });
    out.push(text("take-label", { x: x + 26, y: B.y + 76, w: w - 26, h: 28 }, tk.label, { font: "sans", size: 18, weight: 700, color: t.mute, letterSpacing: 3 }));
    out.push(text("take-value", { x: x + 26, y: B.y + 110, w: w - 26, h: 84 }, tk.value, { font: t.numFont, size: 64, weight: 800, color: t.accent, lineHeight: 1.1, nowrap: true }, [32, 64]));
    if (tk.text) out.push(text("take-text", { x: x + 26, y: B.y + 204, w: w - 26, h: 84 }, tk.text, { font: "sans", size: 21, color: t.body, lineHeight: 1.5 }, [14, 21]));
    if (s.chart.line && s.chart.type === "bar") {
      out.push({ kind: "rect", role: "legend-line", x: x + 26, y: B.y + 312, w: 30, h: 0, line: { color: t.ink, width: 2, dash: true } });
      out.push(text("legend", { x: x + 66, y: B.y + 300, w: w - 66, h: 24 }, data.series[data.series.length - 1].name, { font: "sans", size: 17, color: t.mute }));
    }
  }
  return out;
}

function resolveOrMissing(ref: Parameters<typeof resolveDataRef>[0], c: LayoutCtx, B: Rect, out: Box[]) {
  const data = tryResolve(ref, c.tables);
  if (data && data.cells.length) return data;
  let message = "数据引用无法解析";
  try {
    resolveDataRef(ref, c.tables);
  } catch (e) {
    if (e instanceof DataRefError) message = e.message;
  }
  out.push({ kind: "missing", role: "missing", x: B.x, y: B.y + 20, w: B.w, h: B.h - 40, message });
  return null;
}

export function layoutSlide(s: Slide, c: LayoutCtx): Box[] {
  switch (s.layout) {
    case "cover":
      return cover(s, c);
    case "bullets":
      return bullets(s, c);
    case "stats":
      return stats(s, c);
    case "compare":
      return compare(s, c);
    case "table":
      return table(s, c);
    case "chart":
      return chart(s, c);
  }
}
