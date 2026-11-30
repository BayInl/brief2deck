import { describe, expect, it } from "vitest";
import { parseMaterial } from "../material/parse";
import { findColumn, resolveDataRef, DataRefError } from "./dataref";
import { SAMPLE_MATERIAL, sampleDeck } from "./sample";
import { summarise, verifySlide } from "./verify";
import type { ChartSlide, Slide } from "./types";

const material = parseMaterial(SAMPLE_MATERIAL);
const deck = sampleDeck(0);
const bySlide = (id: string) => deck.slides.find((s) => s.id === id) as Slide;

describe("sample material", () => {
  it("has 7 slices and 2 named tables", () => {
    expect(material.paragraphs.length).toBe(7);
    expect(material.tables.map((t) => `${t.id}:${t.name}`)).toEqual(["T1:月度营收表", "T2:重点城市表"]);
  });
});

describe("findColumn", () => {
  const h = ["月份", "营收（万）", "月目标（万）"];
  it.each([
    ["营收（万）", 1],
    ["营收(万)", 1],
    ["营收 （万）", 1],
    ["营收", 1],
    ["月目标", 2],
    ["月份", 0],
  ])("%s → %i", (name, idx) => expect(findColumn(h, name)).toBe(idx));
  it("returns -1 for unknown / ambiguous", () => {
    expect(findColumn(h, "利润")).toBe(-1);
  });
});

describe("resolveDataRef", () => {
  it("reads chart numbers straight from the table", () => {
    const s = bySlide("s3") as ChartSlide;
    const r = resolveDataRef(s.chart.data, material.tables);
    expect(r.categories).toEqual(["7月", "8月", "9月"]);
    expect(r.series[0].values).toEqual([1200, 1170, 1080]);
    expect(r.tableName).toBe("月度营收表");
  });

  it("supports row subsets and percent columns", () => {
    const r = resolveDataRef({ table: "T2", category: "城市", values: ["完成率"], rows: ["南京", "上海"] }, material.tables);
    expect(r.categories).toEqual(["南京", "上海"]);
    expect(r.series[0]).toMatchObject({ values: [81, 104], percent: true });
  });

  it("throws a helpful error for a missing column", () => {
    expect(() => resolveDataRef({ table: "T1", category: "月份", values: ["利润"] }, material.tables)).toThrow(DataRefError);
  });
});

describe("verifySlide", () => {
  it("marks material numbers as verified and derived numbers as derived", () => {
    const v = verifySlide(bySlide("s2"), material);
    const by = Object.fromEntries(v.checks.map((c) => [c.raw, c.verdict]));
    expect(by["3,450 万"]).toBe("v");
    expect(by["76%"]).toBe("v");
    expect(by["42%"]).toBe("d"); // 1,450 ÷ 3,450
    expect(by["7.7%"]).toBe("d"); // (1,170 − 1,080) ÷ 1,170
  });

  it("explains derived numbers", () => {
    const v = verifySlide(bySlide("s3"), material);
    const c = v.checks.find((x) => x.raw === "−6.1%");
    expect(c?.verdict).toBe("d");
    expect(c?.why).toContain("1,080");
  });

  it("counts gaps as unsourced and flags invented numbers", () => {
    const s = bySlide("s4");
    expect(summarise(verifySlide(s, material)).u).toBe(1);
    const fake: Slide = { id: "x", layout: "bullets", title: "客单价提升到 5,321 元", points: [{ head: "续约率 87%" }] };
    const v = verifySlide(fake, material);
    expect(v.checks.map((c) => c.verdict)).toEqual(["u", "u"]);
  });

  it("does not flag years, quarters or months", () => {
    const s: Slide = { id: "y", layout: "bullets", title: "2026 年 Q3 第 2 页", points: [{ head: "7–9 月回顾" }] };
    expect(verifySlide(s, material).checks).toEqual([]);
  });
});

describe("verify · percentage points", () => {
  it("treats 68% − 61% = 7 (pp) as derived", () => {
    const mm = parseMaterial("续费率从 61% 提升到 68%。");
    const s: Slide = { id: "x", layout: "stats", title: "续费率提升", stats: [{ value: "7", unit: "pp", label: "续费率提升" }, { value: "68", unit: "%", label: "续费率" }], sources: ["S1"] };
    const v = verifySlide(s, mm);
    expect(v.checks.find((c) => c.raw.startsWith("7"))?.verdict).toBe("d");
  });
});
