import { describe, expect, it } from "vitest";
import { parseMaterial } from "../material/parse";
import { extractNumbers } from "../material/numbers";
import { findVerbatim, materialNumbers } from "./verify";
import { resolveDataRef } from "./dataref";
import { applyFix } from "../ai/factcheck";
import { sampleDeck } from "./sample";

describe("pre-release review fixes", () => {
  it("a percentage is not verbatim-backed by a plain number", () => {
    const m = parseMaterial("客户 18 家，覆盖 3 个城市。");
    const src = materialNumbers(m);
    const pct = extractNumbers("增长 18%")[0];
    const plain = extractNumbers("客户 18 家")[0];
    expect(findVerbatim(pct, src)).toBeUndefined();
    expect(findVerbatim(plain, src)).toBeDefined();
  });
  it("mixed 万/亿 columns are put on one scale for charts", () => {
    const m = parseMaterial("区域\t营收\nA\t1.2亿\nB\t800万\nC\t500万");
    const r = resolveDataRef({ table: m.tables[0].id, category: "区域", values: ["营收"] }, m.tables);
    expect(r.series[0].values).toEqual([1.2e8, 8e6, 5e6]);
  });
  it("a single-unit column keeps its own numbers", () => {
    const m = parseMaterial("区域\t营收\nA\t12万\nB\t8万");
    const r = resolveDataRef({ table: m.tables[0].id, category: "区域", values: ["营收"] }, m.tables);
    expect(r.series[0].values).toEqual([12, 8]);
  });
  it("applyFix treats $ literally", () => {
    const d = sampleDeck(0);
    const s = d.slides[1];
    const title = (s as { title: string }).title;
    const out = applyFix(s, { path: "title", quote: title.slice(0, 3), fix: "$$5M $&" }) as { title: string };
    expect(out.title.startsWith("$$5M $&")).toBe(true);
  });
});
