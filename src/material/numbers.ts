// Number parsing for the anti-fabrication layer.
//
// - cellToNumber: parse a table cell ("1,200", "1,200万", "12.5%", "−4%", "1.2亿", "-", "N/A").
// - extractNumbers: find meaningful numbers inside free text, skipping years,
//   quarters, months/dates, ordinals and list markers (product-plan §7.4).

export interface ParsedNumber {
  /** Raw matched text, e.g. "3,450" or "18%". */
  raw: string;
  /** Numeric value as written (18 for "18%", 3450 for "3,450万"). */
  value: number;
  /** Value scaled by 万/亿 (3450万 → 34,500,000). Equals value when no scale word. */
  scaled: number;
  percent: boolean;
  /** Start offset in the source string. */
  index: number;
}

const MINUS = /[−–—－]/g; // unicode minus / dashes used as minus
const SCALE: Record<string, number> = { 万: 1e4, 亿: 1e8, 千: 1e3, k: 1e3, K: 1e3 };

/** Parse a single table cell. Returns null for empty / non-numeric cells. */
export function cellToNumber(cell: string | undefined | null): number | null {
  if (cell == null) return null;
  let s = String(cell).trim();
  if (!s || /^(-|—|–|n\/?a|null|无|暂无|\/)$/i.test(s)) return null;
  s = s.replace(MINUS, "-").replace(/[,，\s]/g, "").replace(/^[¥$€£]/, "");
  const m = /^([+-]?\d+(?:\.\d+)?)(%|万|亿|千|k|K)?[元个家人次件台单户份]?$/.exec(s);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : null;
}

/** Same as cellToNumber but reports whether the cell was a percentage and which 万/亿 scale word it carried. */
export function cellInfo(cell: string | undefined | null): { value: number; percent: boolean; scale: number } | null {
  const v = cellToNumber(cell);
  if (v == null) return null;
  const word = /(万|亿|千|k|K)[元个家人次件台单户份]?\s*$/.exec(String(cell).trim())?.[1];
  return { value: v, percent: /%/.test(String(cell)), scale: word ? SCALE[word] : 1 };
}

// A number token: optional sign, digits with thousands separators, optional decimals,
// optional percent or scale word.
const NUM_RE = /([+\-−–]?)(\d{1,3}(?:[,，]\d{3})+|\d+)(?:\.(\d+))?\s*(%|万|亿)?/g;

/** Extract meaningful numbers from free text. */
export function extractNumbers(text: string): ParsedNumber[] {
  const out: ParsedNumber[] = [];
  if (!text) return out;
  NUM_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM_RE.exec(text))) {
    const [full, signRaw, intPart, dec, unit] = m;
    const start = m.index + (signRaw && !isSignContext(text, m.index) ? signRaw.length : 0);
    const sign = signRaw && isSignContext(text, m.index) ? (signRaw === "+" ? 1 : -1) : 1;
    const raw = text.slice(start, m.index + full.length).trim();
    const before = text.slice(Math.max(0, m.index - 2), m.index);
    const after = text.slice(m.index + full.length, m.index + full.length + 8);
    const digits = intPart.replace(/[,，]/g, "");
    const value = sign * Number(digits + (dec ? "." + dec : ""));
    if (!Number.isFinite(value)) continue;
    if (isExcluded(text, m.index, full, digits, dec, unit, before, after)) continue;
    const scale = unit && SCALE[unit] ? SCALE[unit] : 1;
    out.push({ raw, value, scaled: value * scale, percent: unit === "%", index: start });
  }
  return out;
}

/** A leading +/− counts as a sign only at a word boundary (not "7–9" ranges). */
function isSignContext(text: string, i: number): boolean {
  const prev = text[i - 1];
  return prev === undefined || /[\s(（:：，,、比为增降长同环是约]/.test(prev);
}

function isExcluded(
  text: string,
  index: number,
  full: string,
  digits: string,
  dec: string | undefined,
  unit: string | undefined,
  before: string,
  after: string,
): boolean {
  if (unit) return false; // 18% / 3,450万 are always meaningful
  const n = Number(digits);
  const tail = after.trimStart();
  // Years: 2026年 / bare 19xx–21xx
  if (/^年/.test(tail) || (digits.length === 4 && !dec && n >= 1900 && n <= 2100 && !/[,，]/.test(full))) return true;
  // Quarters / halves: Q3, H1
  if (/[QqHh]$/.test(before)) return true;
  // Months, days, weeks, hours, pages, ordinals: 7月 9日 3周 第2页 第3
  if (/^(月|日|号|周|时|点|页|期|季度|章|节|版|楼|层|届|代)/.test(tail)) return true;
  if (/第\s*$/.test(before)) return true;
  // Ranges like 7–9 月: first number followed by dash + number + 月
  if (/^[–—\-~～至到]\s*\d+\s*(月|日|号|周|页)/.test(tail)) return true;
  // List markers at line start: "1." "2、" "(3)"
  const lineStart = text.lastIndexOf("\n", index - 1) + 1;
  const prefix = text.slice(lineStart, index).trim();
  if (prefix === "" && /^[.、)）]/.test(after)) return true;
  if (/^[(（]$/.test(prefix) && /^[)）]/.test(after)) return true;
  // Version-like tokens: v2, 3.2.1
  if (/[vV]$/.test(before)) return true;
  return false;
}

/** Format helper used by renderers: 1200 → "1,200"; keeps decimals as given. */
export function formatNumber(v: number, digits?: number): string {
  const d = digits ?? (Number.isInteger(v) ? 0 : Math.min(2, String(v).split(".")[1]?.length ?? 0));
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Rough token estimate: CJK ≈ 0.7 token/char, other text ≈ 0.3 token/char. */
export function estimateTokens(text: string): number {
  let cjk = 0;
  let other = 0;
  for (const ch of text) {
    if (/[㐀-鿿豈-﫿　-〿＀-￯]/.test(ch)) cjk++;
    else if (!/\s/.test(ch)) other++;
  }
  return Math.round(cjk * 0.7 + other * 0.3);
}
