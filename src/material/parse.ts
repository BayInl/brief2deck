// Split pasted material into citable slices:
//   paragraphs → S1, S2, …   tables → T1, T2, …
// Supported table formats: TSV (copied from Excel / Sheets / WPS) and Markdown pipe tables.
import type { Material, MaterialTable, Paragraph } from "../deck/types";
import { estimateTokens } from "./numbers";

const MD_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function splitTsv(line: string): string[] {
  return line.split("\t").map((c) => c.trim());
}
function splitMd(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}
const isTsvRow = (l: string) => l.includes("\t") && splitTsv(l).filter(Boolean).length >= 2;
const isMdRow = (l: string) => /^\s*\|.*\|\s*$/.test(l) || (l.split("|").length >= 3 && /\|/.test(l.trim().slice(1, -1)));

/** Heading-like lines are kept as context but are not numbered slices. */
function isHeading(line: string): boolean {
  const t = line.trim();
  if (/^#{1,6}\s/.test(t)) return true;
  if (/^【.*】$/.test(t) || /^\[.*\]$/.test(t)) return true;
  return t.length <= 24 && /[:：]$/.test(t) && !/\d/.test(t);
}

/** A caption right above a table, e.g. "月度营收表：" → table name. */
function captionOf(line: string | undefined): string | null {
  if (!line) return null;
  const t = line.trim().replace(/^#{1,6}\s*/, "").replace(/^【|】$/g, "");
  if (t.length > 0 && t.length <= 24 && (/[:：]$/.test(t) || /表$/.test(t))) return t.replace(/[:：]$/, "");
  return null;
}

function normaliseRows(rows: string[][]): string[][] {
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => {
    const out = r.slice(0, width);
    while (out.length < width) out.push("");
    return out;
  });
}

function autoName(headers: string[], idx: number): string {
  const first = headers[0];
  return first ? `${headers.slice(0, 3).filter(Boolean).join(" / ")}` : `表${idx}`;
}

export function parseMaterial(text: string): Material {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const paragraphs: Paragraph[] = [];
  const tables: MaterialTable[] = [];
  let i = 0;
  let lastText: string | undefined;
  let lastWasCaption = false;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    // ---- TSV block ----
    if (isTsvRow(line)) {
      const block: string[][] = [];
      while (i < lines.length && isTsvRow(lines[i])) block.push(splitTsv(lines[i++]));
      if (block.length >= 2) {
        pushTable(block, lastWasCaption ? captionOf(lastText) : null);
        if (lastWasCaption) paragraphs.pop();
        lastWasCaption = false;
        continue;
      }
      i -= block.length; // single tab line: treat as text
    }

    // ---- Markdown table ----
    if (isMdRow(line) && i + 1 < lines.length && MD_SEP.test(lines[i + 1])) {
      const header = splitMd(line);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && isMdRow(lines[i]) && !MD_SEP.test(lines[i])) body.push(splitMd(lines[i++]));
      pushTable([header, ...body], lastWasCaption ? captionOf(lastText) : null);
      if (lastWasCaption) paragraphs.pop();
      lastWasCaption = false;
      continue;
    }

    // ---- Paragraph / heading ----
    const t = line.trim();
    if (isHeading(t)) {
      lastText = t;
      lastWasCaption = captionOf(t) != null;
      // headings that look like captions are tentatively kept until we see whether a table follows
      if (lastWasCaption) paragraphs.push({ id: "", text: t });
      i++;
      continue;
    }
    paragraphs.push({ id: "", text: t.replace(/^\s*(\d+[.、)）]|[-*•·])\s*/, "") });
    lastText = t;
    lastWasCaption = captionOf(t) != null;
    i++;
  }

  // Number paragraphs after caption pruning so ids stay contiguous.
  const numbered = paragraphs.map((p, k) => ({ id: `S${k + 1}`, text: p.text }));
  return { text, paragraphs: numbered, tables, tokens: estimateTokens(text) };

  function pushTable(block: string[][], caption: string | null) {
    const rows = normaliseRows(block);
    const [headers, ...body] = rows;
    const id = `T${tables.length + 1}`;
    tables.push({ id, name: caption || autoName(headers, tables.length + 1), headers, rows: body.filter((r) => r.some(Boolean)) });
  }
}

/** Compact slice summary for UI chips: "S1–S7". */
export function sliceRange(material: Material): string {
  const n = material.paragraphs.length;
  return n === 0 ? "" : n === 1 ? "S1" : `S1–S${n}`;
}
