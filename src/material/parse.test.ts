import { describe, expect, it } from "vitest";
import { parseMaterial, sliceRange } from "./parse";

const SAMPLE = `【华东区 Q3 销售复盘 · 周会材料】
1. Q3 华东区总营收 3,450 万元，同比增长 18%，完成年度目标的 76%。
2. 7–9 月营收分别为 1,200 万、1,170 万、1,080 万，9 月低于月目标 1,150 万。

月度营收表：
月份\t营收（万）\t月目标（万）
7月\t1200\t1150
8月\t1170\t1150
9月\t1080\t1150

| 城市 | 营收（万） | 完成率 |
| --- | ---: | --- |
| 上海 | 1320 | 104% |
| 南京 | 640 | 81% |
`;

describe("parseMaterial", () => {
  const m = parseMaterial(SAMPLE);

  it("numbers paragraphs, skipping headings and table captions", () => {
    expect(m.paragraphs.map((p) => p.id)).toEqual(["S1", "S2"]);
    expect(m.paragraphs[0].text.startsWith("Q3 华东区总营收")).toBe(true); // list marker stripped
  });

  it("parses a TSV table with its caption as name", () => {
    const t = m.tables[0];
    expect(t.id).toBe("T1");
    expect(t.name).toBe("月度营收表");
    expect(t.headers).toEqual(["月份", "营收（万）", "月目标（万）"]);
    expect(t.rows).toEqual([
      ["7月", "1200", "1150"],
      ["8月", "1170", "1150"],
      ["9月", "1080", "1150"],
    ]);
  });

  it("parses a Markdown table with an auto name", () => {
    const t = m.tables[1];
    expect(t.id).toBe("T2");
    expect(t.headers).toEqual(["城市", "营收（万）", "完成率"]);
    expect(t.rows.length).toBe(2);
    expect(t.name).toContain("城市");
  });

  it("estimates tokens and summarises slices", () => {
    expect(m.tokens).toBeGreaterThan(50);
    expect(sliceRange(m)).toBe("S1–S2");
  });

  it("pads ragged TSV rows and ignores single tab lines", () => {
    const r = parseMaterial("a\tb\tc\n1\t2\n\n只是\t一行");
    expect(r.tables[0].rows).toEqual([["1", "2", ""]]);
    expect(r.paragraphs.map((p) => p.text)).toEqual(["只是\t一行"]);
  });

  it("handles empty input", () => {
    const r = parseMaterial("  \n ");
    expect(r.paragraphs).toEqual([]);
    expect(r.tables).toEqual([]);
  });
});
