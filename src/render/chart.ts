// Chart helpers shared by the SVG preview and the PPTX exporter
// (same axis range and tick step on both sides).
import type { ResolvedData } from "../deck/dataref";

export interface Axis {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

/** "Nice" axis from 0 (or the negative minimum) to a rounded maximum, ~4–5 ticks. */
export function niceAxis(values: number[], targetTicks = 4): Axis {
  const finite = values.filter((v) => Number.isFinite(v));
  const hi = Math.max(0, ...finite);
  const lo = Math.min(0, ...finite);
  const span = hi - lo || 1;
  const raw = span / targetTicks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const min = Math.floor(lo / step) * step;
  let max = Math.ceil(hi / step) * step;
  if (max - hi < step * 0.12) max += step; // headroom for value labels
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toFixed(10)));
  return { min, max, step, ticks };
}

export function chartSeries(data: ResolvedData, line?: string) {
  const main = data.series.find((s) => s.name !== line) ?? data.series[0];
  const ref = line ? data.series.find((s) => s.name === line) : undefined;
  return { main, ref };
}

export function fmtValue(v: number | null, percent: boolean): string {
  if (v == null) return "";
  // Show the material's own precision (up to 2 decimals): 10.2 must not become "10".
  const s = v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return percent ? `${s}%` : s;
}

/** Display form of a table cell: "1320" → "1,320"; keeps percents, units and text as written. */
export function fmtCell(cell: string): string {
  const t = cell.trim();
  if (/^[+\-−]?\d{4,}(\.\d+)?$/.test(t)) {
    const neg = /^[\-−]/.test(t);
    const [i, d] = t.replace(/^[+\-−]/, "").split(".");
    return `${neg ? "−" : ""}${Number(i).toLocaleString("en-US")}${d ? "." + d : ""}`;
  }
  return cell;
}

/** Plot-area insets (px) shared by the SVG preview and the PPTX manual layout. */
export const PLOT = { left: 70, right: 16, top: 34, bottom: 46 };
export function barWidth(plotW: number, n: number): number {
  const slot = plotW / Math.max(1, n);
  return Math.min(120, slot * 0.56);
}
/** A reference series with one repeated value (e.g. a monthly target) is drawn as a straight line. */
export function constantValue(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x != null);
  return v.length && v.every((x) => x === v[0]) ? v[0] : null;
}

/** Value-label font size on the 1280 canvas (PPTX uses the same size in pt × 0.75). */
export const LABEL_PX = 22;

/**
 * Split a horizontal reference line into segments that skip value labels it would cross.
 * Labels sit just above each bar top (Office's default "outside end"), centred on the bar.
 */
export function refLineSegments(x0: number, x1: number, lineY: number, bars: { cx: number; top: number; text: string }[]): [number, number][] {
  const gaps = bars
    .filter((b) => {
      const bottom = b.top - 2;
      const top = bottom - LABEL_PX * 1.25;
      return lineY >= top - 3 && lineY <= bottom + 3;
    })
    .map((b) => {
      const w = [...b.text].length * LABEL_PX * 0.62 + 16;
      return [b.cx - w / 2, b.cx + w / 2] as [number, number];
    })
    .sort((a, b) => a[0] - b[0]);
  const segs: [number, number][] = [];
  let at = x0;
  for (const [g0, g1] of gaps) {
    if (g0 > at) segs.push([at, Math.min(g0, x1)]);
    at = Math.max(at, g1);
  }
  if (at < x1) segs.push([at, x1]);
  return segs.filter(([a, b]) => b - a > 4);
}

/**
 * Unit label for a value column, from its parenthesised unit: "付费会员（万）" → "单位：万",
 * "营收(万元)" → "单位：万元". Percent columns ("完成率（%）") and headers without a unit → null.
 */
export function unitFromHeader(header: string): string | null {
  const m = header.trim().match(/[（(]\s*([^（）()]+?)\s*[）)]\s*$/);
  if (!m) return null;
  const unit = m[1];
  if (/[%％‰]|百分/.test(unit)) return null;
  return `单位：${unit}`;
}

/** Per value: true when it is strictly below its reference — a constant target, or a per-category target series. */
export function belowRef(values: (number | null)[], ref: number | (number | null)[] | null): boolean[] {
  return values.map((v, i) => {
    const r = Array.isArray(ref) ? ref[i] : ref;
    return r != null && v != null && Number.isFinite(v) && Number.isFinite(r) && v < r;
  });
}
