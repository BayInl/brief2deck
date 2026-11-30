// Resolve a DataRef (column names) against the user's pasted tables.
// Numbers in charts/tables come only from here — never from model text.
import type { DataRef, MaterialTable } from "./types";
import { cellInfo } from "../material/numbers";

export interface ResolvedSeries {
  name: string;
  values: (number | null)[];
  percent: boolean;
}
export interface ResolvedData {
  tableId: string;
  tableName: string;
  categoryName: string;
  categories: string[];
  series: ResolvedSeries[];
  /** Raw cells of the selected rows (category column first, then value columns) for tables. */
  cells: string[][];
  headers: string[];
}

export class DataRefError extends Error {
  constructor(
    message: string,
    public readonly detail: { table?: string; column?: string; candidates?: string[] },
  ) {
    super(message);
    this.name = "DataRefError";
  }
}

/** Normalise a header for fuzzy comparison: drop spaces, unify brackets/punctuation, lower-case. */
export function normHeader(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s_]/g, "")
    .replace(/[（(]/g, "(")
    .replace(/[）)]/g, ")")
    .replace(/[：:]/g, "")
    .replace(/[，,]/g, "");
}
const stripUnit = (s: string) => normHeader(s).replace(/\(.*?\)/g, "");

function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** Find a column index by name: exact → normalised → without unit → containment → edit distance 1. */
export function findColumn(headers: string[], name: string): number {
  const exact = headers.indexOf(name);
  if (exact >= 0) return exact;
  const n = normHeader(name);
  let i = headers.findIndex((h) => normHeader(h) === n);
  if (i >= 0) return i;
  const nu = stripUnit(name);
  i = headers.findIndex((h) => stripUnit(h) === nu && nu.length > 0);
  if (i >= 0) return i;
  const hits = headers.map((h, k) => [k, normHeader(h)] as const).filter(([, h]) => nu.length >= 2 && (h.includes(nu) || nu.includes(stripUnit(h))));
  if (hits.length === 1) return hits[0][0];
  const near = headers.map((h, k) => [k, lev(stripUnit(h), nu)] as const).filter(([, d]) => d <= 1);
  return near.length === 1 ? near[0][0] : -1;
}

export function resolveDataRef(ref: DataRef, tables: MaterialTable[]): ResolvedData {
  const table = tables.find((t) => t.id === ref.table) ?? tables.find((t) => normHeader(t.name) === normHeader(ref.table));
  if (!table) throw new DataRefError(`找不到表格 ${ref.table}`, { table: ref.table, candidates: tables.map((t) => t.id) });

  const ci = findColumn(table.headers, ref.category);
  if (ci < 0) throw new DataRefError(`${table.id} 中没有列「${ref.category}」`, { table: table.id, column: ref.category, candidates: table.headers });
  const vis = ref.values.map((v) => {
    const k = findColumn(table.headers, v);
    if (k < 0) throw new DataRefError(`${table.id} 中没有列「${v}」`, { table: table.id, column: v, candidates: table.headers });
    return k;
  });

  let rows = table.rows;
  if (ref.rows?.length) {
    const want = ref.rows.map((r) => r.trim());
    rows = want.map((w) => table.rows.find((r) => r[ci]?.trim() === w)).filter((r): r is string[] => !!r);
  }

  const series = vis.map((k) => {
    const infos = rows.map((r) => cellInfo(r[k]));
    // A column mixing "1.2亿" and "800万" must be put on one scale, or the bars compare 1.2 with 800.
    const mixed = new Set(infos.filter((x) => x && !x.percent).map((x) => x!.scale)).size > 1;
    return { name: table.headers[k], values: infos.map((x) => (x ? (mixed && !x.percent ? x.value * x.scale : x.value) : null)), percent: infos.some((x) => x?.percent) };
  });
  return {
    tableId: table.id,
    tableName: table.name,
    categoryName: table.headers[ci],
    categories: rows.map((r) => r[ci]?.trim() ?? ""),
    series,
    cells: rows.map((r) => [r[ci] ?? "", ...vis.map((k) => r[k] ?? "")]),
    headers: [table.headers[ci], ...vis.map((k) => table.headers[k])],
  };
}

/** Safe variant for renderers: returns null instead of throwing. */
export function tryResolve(ref: DataRef | undefined, tables: MaterialTable[]): ResolvedData | null {
  if (!ref) return null;
  try {
    return resolveDataRef(ref, tables);
  } catch {
    return null;
  }
}
