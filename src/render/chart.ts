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
  const s = v.toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 });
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
