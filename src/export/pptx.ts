// Native, editable PPTX from the same positioned boxes the preview renders.
// Text = text boxes, charts = native charts, tables = native tables, notes = speaker notes.
// 1280×720 px canvas ↔ 13.333×7.5 in (LAYOUT_WIDE): 96 px per inch, font pt = px × 0.75.
import type PptxGenJS from "pptxgenjs";
import type { Deck, Material, Slide as DeckSlide } from "../deck/types";
import type { Box, Para, Run, TextBox } from "../render/boxes";
import { CANVAS_W } from "../render/boxes";
import { pptxFont, THEMES, type Theme } from "../render/theme";
import { barWidth, chartSeries, constantValue, fmtCell, fmtValue, LABEL_PX, niceAxis, PLOT, refLineSegments } from "../render/chart";
import type { BuiltSlide } from "../render/fit";

const IN = (px: number) => px / 96;
/** px → pt (unrounded). */
const PT = (px: number) => px * 0.75;
/** px → pt snapped DOWN to 0.5 pt steps: never larger than the size the preview fitted. */
export const snapPt = (px: number) => Math.max(1, Math.floor(px * 0.75 * 2 + 1e-6) / 2);
const C = (hex: string) => hex.replace("#", "").toUpperCase();

const CJK = /[\u3000-\u9fff\uff00-\uffef]/;
/** Share of non-CJK glyphs (Latin, digits, punctuation) — Office fonts differ most from the browser there. */
function latinRatio(text: string): number {
  const chars = [...text.replace(/\s/g, "")];
  return chars.length ? chars.filter((c) => !CJK.test(c)).length / chars.length : 0;
}

/** Conservative advance width (em) of a glyph in the Office fonts we map to (Microsoft YaHei / SimSun / Georgia). */
function emWidth(ch: string): number {
  if (CJK.test(ch)) return 1;
  if (/\d/.test(ch)) return 0.6;
  if (/[A-Z]/.test(ch)) return 0.7;
  if (/[a-z]/.test(ch)) return 0.56;
  if (/[%@&#]/.test(ch)) return 0.9;
  if (/[\s,.:;'!|()\[\]]/.test(ch)) return 0.32;
  return 0.6;
}

const boxText = (b: TextBox) => b.paras.map((p) => p.runs.map((r) => r.text).join("")).join("");

/**
 * Largest px size at which a single-line (nowrap) box still fits its width with Office glyph metrics.
 * Content-based, so big Latin numbers shrink only when they would actually spill.
 */
function nowrapCap(b: TextBox, width: number): number {
  const ls = b.style.letterSpacing ?? 0;
  let worst = Infinity;
  for (const p of b.paras) {
    let em = 0;
    let n = 0;
    for (const r of p.runs) for (const ch of r.text) {
      em += emWidth(ch) * (r.scale ?? 1);
      n++;
    }
    if (em > 0) worst = Math.min(worst, (width - ls * n) / em);
  }
  return worst;
}

/**
 * CJK safety margin as extra width (not a smaller font): Office fonts render Latin/digits a touch wider
 * than the browser fonts used for fitting. The box grows away from its alignment anchor, stays on canvas.
 */
export function safeFrame(b: TextBox): { x: number; w: number } {
  if (b.style.vertical || b.rotate) return { x: b.x, w: b.w };
  const extra = b.w * (0.02 + 0.06 * latinRatio(boxText(b)));
  const align = b.style.align ?? "left";
  let x0 = align === "left" ? b.x : align === "right" ? b.x - extra : b.x - extra / 2;
  let x1 = align === "right" ? b.x + b.w : align === "left" ? b.x + b.w + extra : b.x + b.w + extra / 2;
  x0 = Math.max(0, Math.min(b.x, x0));
  x1 = Math.min(CANVAS_W, Math.max(b.x + b.w, x1));
  return { x: x0, w: x1 - x0 };
}

/**
 * One pt size per text box for the whole deck:
 *  - nowrap boxes are capped so they fit their width with Office metrics;
 *  - auto-fitted boxes of the same role (and font) whose sizes are within ~10% share the smallest size,
 *    so e.g. every slide title or every stat value comes out the same size;
 *  - sizes are snapped down to 0.5 pt steps.
 * Every size is ≤ what the preview fitted, so this can only remove overflow, never add it.
 */
export function textSizes(built: BuiltSlide[]): Map<TextBox, number> {
  const px = new Map<TextBox, number>();
  const groups = new Map<string, TextBox[]>();
  for (const s of built)
    for (const b of s.boxes) {
      if (b.kind !== "text") continue;
      let size = b.style.size;
      if (b.style.nowrap && !b.style.vertical) size = Math.min(size, nowrapCap(b, safeFrame(b).w));
      px.set(b, size);
      if (b.fit && !b.overflow) {
        const key = `${b.role}|${b.style.font}`;
        groups.set(key, [...(groups.get(key) ?? []), b]);
      }
    }
  for (const boxes of groups.values()) {
    const sorted = [...boxes].sort((a, z) => px.get(a)! - px.get(z)!);
    let base = -1;
    for (const b of sorted) {
      const v = px.get(b)!;
      if (base < 0 || v > base * 1.1) base = v;
      else px.set(b, base);
    }
  }
  return new Map([...px].map(([b, v]) => [b, snapPt(v)]));
}

export interface ExportInput {
  deck: Deck;
  built: BuiltSlide[];
  /** When present, each slide's notes end with where its data came from (S#/T# from slide.sources). */
  material?: Material;
}

/** "本页数据出处：S2「前 20 字…」、T1「表名」" for a slide, or "" when it cites nothing resolvable. */
export function provenanceLine(slide: DeckSlide, material: Material): string {
  const items = (slide.sources ?? []).flatMap((id) => {
    const p = material.paragraphs.find((x) => x.id === id);
    if (p) {
      const chars = [...p.text.replace(/\s+/g, " ").trim()];
      return [`${id}「${chars.slice(0, 20).join("")}${chars.length > 20 ? "…" : ""}」`];
    }
    const t = material.tables.find((x) => x.id === id);
    return t ? [`${id}「${t.name}」`] : [];
  });
  return items.length ? `本页数据出处：${items.join("、")}` : "";
}

/** Strip characters that are illegal in XML 1.0 (pasted text may contain them) — PowerPoint would offer to "repair" the file. */
// eslint-disable-next-line no-control-regex
const XML_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
function scrub<T>(v: T): T {
  if (typeof v === "string") return v.replace(XML_BAD, "") as unknown as T;
  if (Array.isArray(v)) return v.map(scrub) as unknown as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, scrub(x)])) as T;
  return v;
}

export async function exportPptx(input: ExportInput, Pptx?: typeof PptxGenJS): Promise<Uint8Array> {
  const { deck, built, material } = scrub(input);
  const Ctor = Pptx ?? (await import("pptxgenjs")).default;
  const pptx = new Ctor();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  pptx.author = deck.meta.org ?? "";
  pptx.company = deck.meta.org ?? "";
  pptx.subject = deck.thesis ?? "";
  const theme = THEMES[deck.theme];
  pptx.theme = { headFontFace: pptxFont(theme.titleFont, theme), bodyFontFace: pptxFont("sans", theme) };
  const sizes = textSizes(built);

  deck.slides.forEach((s, i) => {
    const slide = pptx.addSlide();
    // Background comes from the slide's own bg box (dark stats / cover / closing slides differ).
    const bg = (built[i]?.boxes ?? []).find((b) => b.kind === "rect" && b.role === "bg");
    slide.background = { color: C(bg && bg.kind === "rect" && bg.fill ? bg.fill : theme.bg) };
    for (const b of built[i]?.boxes ?? []) drawBox(pptx, slide, b, theme, sizes);
    const prov = material ? provenanceLine(s, material) : "";
    const notes = [s.notes?.trim(), prov].filter(Boolean).join("\n\n");
    if (notes) slide.addNotes(notes);
  });

  return (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
}

type Slide = ReturnType<PptxGenJS["addSlide"]>;

/**
 * pptxgenjs writes roundRect's adj as rectRadius(in) × EMU × 100000 / min(w, h)(EMU), i.e. it expects the
 * corner radius in inches. OOXML caps adj at 50000 (radius = half the short side), as does CSS.
 */
export function rectRadiusIn(radiusPx: number, w: number, h: number): number {
  return IN(Math.min(radiusPx, Math.min(w, h) / 2));
}

function drawBox(pptx: PptxGenJS, slide: Slide, b: Box, theme: Theme, sizes: Map<TextBox, number>) {
  switch (b.kind) {
    case "rect": {
      if (b.role === "bg") return; // slide background already set
      const shape = b.ellipse ? pptx.ShapeType.ellipse : b.radius ? pptx.ShapeType.roundRect : b.h === 0 ? pptx.ShapeType.line : pptx.ShapeType.rect;
      const opts: PptxGenJS.ShapeProps = {
        x: IN(b.x),
        y: IN(b.y),
        w: IN(b.w),
        h: IN(Math.max(b.h, 0)),
        fill: b.fill ? { color: C(b.fill) } : { type: "none" },
        line: b.line ? { color: C(b.line.color), width: b.line.width * 0.75, dashType: b.line.dash ? "dash" : "solid" } : { type: "none" },
        rotate: b.rotate,
      };
      if (b.radius && !b.ellipse && b.h > 0) opts.rectRadius = rectRadiusIn(b.radius, b.w, b.h);
      slide.addShape(shape, opts);
      return;
    }
    case "text":
      drawText(slide, b, theme, sizes.get(b) ?? snapPt(b.style.size));
      return;
    case "chart":
      drawChart(pptx, slide, b, theme);
      return;
    case "table":
      drawTable(slide, b, theme);
      return;
    case "missing":
      slide.addText(`⚠ ${b.message}`, { x: IN(b.x), y: IN(b.y), w: IN(b.w), h: IN(b.h), align: "center", valign: "middle", fontFace: pptxFont("sans", theme), fontSize: 18, color: C(theme.mute), lang: "zh-CN", line: { color: C(theme.line), dashType: "dash", width: 1 } });
      return;
  }
}

function runOpts(r: Run, b: TextBox, theme: Theme, pt: number): PptxGenJS.TextPropsOptions {
  return {
    fontFace: pptxFont(r.font ?? b.style.font, theme),
    fontSize: r.scale ? snapPt((pt / 0.75) * r.scale) : pt,
    color: C(r.gap ? theme.gapInk : (r.color ?? b.style.color)),
    ...(r.gap ? { highlight: C(theme.gapFill) } : {}),
    bold: (r.weight ?? b.style.weight ?? 400) >= 600,
    lang: "zh-CN",
  };
}

function runsOf(p: Para, b: TextBox, theme: Theme, pt: number, last: boolean): PptxGenJS.TextProps[] {
  const sizePx = pt / 0.75;
  return p.runs.map((r, k) => ({
    text: r.text,
    options: {
      ...runOpts(r, b, theme, pt),
      breakLine: k === p.runs.length - 1 && !last,
      ...(k === 0 && p.bullet ? { bullet: { code: "25CF", indent: PT(sizePx * 1.1) } } : {}),
      ...(k === 0 && b.style.paraGap && !last ? { paraSpaceAfter: PT(b.style.paraGap) } : {}),
    },
  }));
}

function drawText(slide: Slide, b: TextBox, theme: Theme, pt: number) {
  const parts = b.paras.flatMap((p, i) => runsOf(p, b, theme, pt, i === b.paras.length - 1));
  if (!parts.length) return;
  const frame = safeFrame(b);
  slide.addText(parts, {
    x: IN(frame.x),
    y: IN(b.y),
    w: IN(frame.w),
    h: IN(b.h),
    margin: 0,
    align: b.style.align ?? "left",
    valign: b.style.valign ?? "top",
    // Exact line pitch in points = CSS line-height × font size, so line breaks stack like the preview.
    lineSpacing: Math.round((b.style.lineHeight ?? 1.3) * pt * 100) / 100,
    charSpacing: b.style.letterSpacing ? PT(b.style.letterSpacing) : undefined,
    vert: b.style.vertical ? "eaVert" : undefined,
    rotate: b.rotate,
    fit: "none",
    wrap: !b.style.nowrap,
    lang: "zh-CN",
  });
}

/** Local stand-in for render/chart.ts belowRef (integrator: swap for the shared one). */
export function localBelowRef(values: (number | null)[], ref: number | null): boolean[] {
  return values.map((v) => ref != null && v != null && v < ref);
}

/** Local stand-in for render/chart.ts unitFromHeader: "营收（万）" → "万", "完成率(%)" → "%". */
export function localUnitFromHeader(header: string): string | null {
  const m = header.match(/[（(]\s*([^（）()]{1,8}?)\s*[）)]\s*$/);
  if (m) return m[1];
  return /%\s*$/.test(header) ? "%" : null;
}

function drawChart(pptx: PptxGenJS, slide: Slide, b: Extract<Box, { kind: "chart" }>, theme: Theme) {
  const { main, ref } = chartSeries(b.data, b.line);
  const labels = b.data.categories;
  const vals = main.values.map((v) => v ?? 0);
  // Keep the decimals the preview shows (up to 2) instead of rounding 12.6 to 13.
  const dec = Math.min(2, Math.max(0, ...vals.map((v) => (Number.isInteger(v) ? 0 : (String(Math.round(v * 100) / 100).split(".")[1] ?? "").length))));
  const sans = pptxFont("sans", theme);
  const unit = localUnitFromHeader(main.name);
  const fmt = main.percent ? `0${dec ? "." + "0".repeat(dec) : ""}"%"` : `#,##0${dec ? "." + "0".repeat(dec) : ""}`;
  const common: PptxGenJS.IChartOpts = {
    x: IN(b.x),
    y: IN(b.y),
    w: IN(b.w),
    h: IN(b.h),
    showLegend: false,
    catAxisLabelColor: C(theme.mute),
    valAxisLabelColor: C(theme.mute),
    catAxisLabelFontFace: sans,
    valAxisLabelFontFace: sans,
    catAxisLabelFontSize: 13,
    valAxisLabelFontSize: 12,
    catAxisLineShow: false,
    valAxisLineShow: false,
    valGridLine: { color: C(theme.line), style: "solid", size: 1 },
    valAxisLabelFormatCode: fmt,
    dataLabelFontFace: sans,
    dataLabelFontSize: PT(LABEL_PX),
    dataLabelFontBold: true,
    dataLabelColor: C(theme.ink),
    altText: `${b.data.tableName}：${main.name}${unit && !main.name.includes(unit) ? `（单位：${unit}）` : ""}`,
    lang: "zh-CN",
  };

  if (b.type === "pie") {
    slide.addChart(pptx.ChartType.doughnut, [{ name: main.name, labels, values: vals.map((v) => Math.max(0, v)) }], {
      ...common,
      holeSize: 56,
      showPercent: true,
      showValue: false,
      showLegend: true,
      legendPos: "r",
      legendFontSize: 14,
      legendColor: C(theme.ink),
      chartColors: theme.palette.map(C),
      dataLabelColor: "FFFFFF",
    });
    return;
  }

  const axis = niceAxis([...vals, ...(ref?.values.map((v) => v ?? 0) ?? [])]);
  const scale = { valAxisMinVal: axis.min, valAxisMaxVal: axis.max, valAxisMajorUnit: axis.step };
  // Pin the inner plot area to the same insets the SVG preview uses, so overlays line up exactly.
  const plotW = b.w - PLOT.left - PLOT.right;
  const plotH = b.h - PLOT.top - PLOT.bottom;
  const layout = { x: PLOT.left / b.w, y: PLOT.top / b.h, w: plotW / b.w, h: plotH / b.h };
  const yOf = (v: number) => b.y + PLOT.top + plotH * (1 - (v - axis.min) / (axis.max - axis.min));

  if (b.type === "line") {
    slide.addChart(pptx.ChartType.line, [{ name: main.name, labels, values: vals }], {
      ...common, ...scale, layout,
      chartColors: [C(theme.accent)], lineSize: 3, lineDataSymbol: "circle", lineDataSymbolSize: 9,
      showValue: true, dataLabelPosition: "t", dataLabelFormatCode: fmt,
    });
    return;
  }

  // Bar: one series, per-bar colours (below target → warn, highlighted → accent, others muted), value labels above.
  const hl = b.highlight ? labels.indexOf(b.highlight) : -1;
  const bw = barWidth(plotW, labels.length);
  const slot = plotW / Math.max(1, labels.length);
  const gapPct = Math.max(0, Math.min(500, Math.round((slot / bw - 1) * 100)));
  const refConst = ref ? constantValue(ref.values) : null;
  const below = localBelowRef(main.values, refConst);
  if (refConst != null) {
    // Constant reference (e.g. monthly target): a dashed line across the whole plot, drawn beneath the
    // chart and broken where it would cross a value label, so numbers stay readable.
    const yy = yOf(refConst);
    const bars = vals.map((v, i) => ({ cx: b.x + PLOT.left + slot * (i + 0.5), top: yOf(v), text: fmtValue(main.values[i], main.percent) }));
    for (const [a, z] of refLineSegments(b.x + PLOT.left, b.x + PLOT.left + plotW, yy, bars)) {
      slide.addShape(pptx.ShapeType.line, { x: IN(a), y: IN(yy), w: IN(z - a), h: 0, line: { color: C(theme.ink), width: 1.5, dashType: "dash", transparency: 35 } });
    }
  }
  const barOpts: PptxGenJS.IChartOpts = {
    barDir: "col",
    barGrouping: "clustered",
    barGapWidthPct: gapPct,
    chartColors:
      hl >= 0 || below.some(Boolean)
        ? labels.map((_, i) => C(below[i] ? theme.warn : hl < 0 || i === hl ? theme.accent : theme.muted))
        : [C(theme.accent)],
    showValue: true,
    // pptxgenjs drops "outEnd" for clustered bars (inverted check); omitting it gives Office's default: outside end.
    dataLabelFormatCode: fmt,
  };
  const barData = [{ name: main.name, labels, values: vals }];
  if (ref && refConst == null) {
    // Varying reference: keep it as a native line series (pptxgenjs takes options as the 2nd arg for combos).
    const multi: PptxGenJS.IChartMulti[] = [
      { type: pptx.ChartType.bar, data: barData, options: barOpts },
      { type: pptx.ChartType.line, data: [{ name: ref.name, labels, values: ref.values.map((v) => v ?? 0) }], options: { chartColors: [C(theme.ink)], lineSize: 2, lineDash: "dash", lineDataSymbol: "none", showValue: false } },
    ];
    slide.addChart(multi, { ...common, ...scale, layout } as unknown as unknown[]);
  } else {
    slide.addChart(pptx.ChartType.bar, barData, { ...common, ...scale, layout, ...barOpts });
  }
}

function drawTable(slide: Slide, b: Extract<Box, { kind: "table" }>, theme: Theme) {
  const numeric = b.data.headers.map((_, k) => k > 0 && b.data.series[k - 1]?.values.some((v) => v != null));
  const firstW = b.w * (b.data.headers.length > 3 ? 0.28 : 0.34);
  const restW = (b.w - firstW) / Math.max(1, b.data.headers.length - 1);
  // Same px sizes as the preview, snapped to 0.5 pt; the CJK safety margin is the cell inset
  // (0.12 in ≈ 11.5 px vs the preview's 18 px padding), not a smaller font.
  const size = snapPt(b.fontSize);
  const font = pptxFont("sans", theme);
  const bottom = (color: string, pt: number): [PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps] => [{ type: "none" }, { type: "none" }, { type: "solid", pt, color: C(color) }, { type: "none" }];
  const header: PptxGenJS.TableCell[] = b.data.headers.map((h, k) => ({
    text: h,
    options: { bold: true, color: C(b.headInk), fill: { color: C(b.headFill) }, fontSize: snapPt(Math.round(b.fontSize * 0.8)), fontFace: theme.id === "ink" ? pptxFont("serif", theme) : font, align: numeric[k] ? "right" : "left", border: [{ type: "none" }, { type: "none" }, { type: "none" }, { type: "none" }], lang: "zh-CN" },
  }));
  const rows: PptxGenJS.TableCell[][] = b.data.cells.map((row, r) => {
    const hl = !!b.highlight && b.data.categories[r] === b.highlight;
    const fill = hl ? { color: C(b.hlFill) } : undefined;
    return row.map((cell, k) => ({
      text: fmtCell(cell),
      options: { bold: hl, color: C(hl ? theme.accent : theme.ink), fontSize: size, fontFace: font, align: numeric[k] ? "right" : "left", border: bottom(theme.line, 0.75), fill, lang: "zh-CN" },
    }));
  });
  slide.addTable([header, ...rows], {
    x: IN(b.x),
    y: IN(b.y),
    w: IN(b.w),
    colW: [IN(firstW), ...b.data.headers.slice(1).map(() => IN(restW))],
    rowH: IN(b.rowH),
    valign: "middle",
    margin: [0, 0.12, 0, 0.12],
    fontFace: font,
    fontSize: size,
  });
}
