import { describe, expect, it } from "vitest";
import { cellInfo, cellToNumber, estimateTokens, extractNumbers, formatNumber } from "./numbers";

describe("cellToNumber", () => {
  it.each([
    ["1200", 1200],
    ["1,200", 1200],
    ["1，200", 1200],
    ["1,200万", 1200],
    ["12.5%", 12.5],
    ["−4%", -4],
    ["-6.5", -6.5],
    ["+31%", 31],
    ["1.2亿", 1.2],
    ["¥3,450", 3450],
    ["1,286家", 1286],
    [" 81% ", 81],
  ])("%s → %s", (cell, v) => expect(cellToNumber(cell)).toBe(v));

  it.each(["", "-", "—", "N/A", "n/a", "暂无", "上海", "7月", "abc12"])("%s → null", (cell) => expect(cellToNumber(cell)).toBeNull());

  it("cellInfo reports percent", () => {
    expect(cellInfo("104%")).toEqual({ value: 104, percent: true, scale: 1 });
    expect(cellInfo("860")).toEqual({ value: 860, percent: false, scale: 1 });
    expect(cellInfo("1.2亿")).toEqual({ value: 1.2, percent: false, scale: 1e8 });
  });
});

describe("extractNumbers", () => {
  const vals = (t: string) => extractNumbers(t).map((n) => n.raw);

  it("finds amounts, percents and scaled values", () => {
    expect(vals("Q3 华东区总营收 3,450 万元，同比增长 18%，完成年度目标的 76%。")).toEqual(["3,450 万", "18%", "76%"]);
  });

  it("scales 万/亿", () => {
    const [n] = extractNumbers("营收 1.2亿");
    expect(n.value).toBe(1.2);
    expect(n.scaled).toBe(120000000);
  });

  it("keeps signs only at word boundaries", () => {
    const ns = extractNumbers("经销商渠道同比 −4%，线上 +31%");
    expect(ns.map((n) => n.value)).toEqual([-4, 31]);
  });

  it("skips years, quarters, months, ranges, ordinals and list markers", () => {
    expect(vals("2026年 Q3 第2页 7月 9日")).toEqual([]);
    expect(vals("7–9 月营收分别为 1,200 万、1,170 万、1,080 万")).toEqual(["1,200 万", "1,170 万", "1,080 万"]);
    expect(vals("1. 营收 300 万\n2、新客 42%")).toEqual(["300 万", "42%"]);
    expect(vals("报告发布于 2025")).toEqual([]);
  });

  it("keeps plain counts", () => {
    expect(vals("新签客户 1,286 家，补招 2 名")).toEqual(["1,286", "2"]);
  });
});

describe("helpers", () => {
  it("formatNumber", () => {
    expect(formatNumber(1200)).toBe("1,200");
    expect(formatNumber(12.5)).toBe("12.5");
  });
  it("estimateTokens grows with CJK text", () => {
    expect(estimateTokens("华东区营收")).toBe(4);
    expect(estimateTokens("hello world")).toBe(3);
  });
});
