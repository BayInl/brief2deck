// 0.2.0 polish: bullets variants, material-gap placeholders, closing redesign, chart helpers, font fidelity.
import { describe, expect, it } from "vitest";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import { GAP_MARK, type BulletsSlide, type CoverSlide, type Slide, type ThemeId } from "../deck/types";
import { approxMeasurer, buildSlide, type BuiltSlide } from "./fit";
import { CANVAS_H, CANVAS_W, paraText, type Box, type Rect, type TextBox } from "./boxes";
import { CSS_FONTS, pptxFont, THEMES, type FontKind } from "./theme";
import { belowRef, unitFromHeader } from "./chart";
import { gapRuns, titleCore } from "./layout";
import { cssWeight } from "./measure-dom";

const material = parseMaterial(SAMPLE_MATERIAL);
const THEME_IDS: ThemeId[] = ["biz", "ink"];

function build(s: Slide, theme: ThemeId): BuiltSlide {
  return buildSlide(s, { theme: THEMES[theme], tables: material.tables, pageNo: 2, total: 8, deckTitle: "华东区 Q3 销售复盘", org: "销售运营部", date: "2026.10", scene: "复盘" }, approxMeasurer);
}
const texts = (b: BuiltSlide) => b.boxes.filter((x): x is TextBox => x.kind === "text");
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const rings = (b: BuiltSlide) => b.boxes.filter((x) => x.kind === "rect" && x.role === "deco" && x.ellipse);

function expectOnCanvas(boxes: Box[]) {
  for (const box of boxes) {
    if (box.kind === "rect" && box.role === "deco") continue;
    expect(box.x, `${box.kind}`).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(CANVAS_W + 0.5);
    expect(box.y + box.h).toBeLessThanOrEqual(CANVAS_H + 0.5);
  }
}
function textOverlaps(b: BuiltSlide): string[] {
  const ts = texts(b);
  const bad: string[] = [];
  for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) if (overlaps(ts[i], ts[j])) bad.push(`${ts[i].role}×${ts[j].role}`);
  return bad;
}

const POINTS: BulletsSlide["points"] = [
  { head: "经销商库存降到 1.2 个月以内", body: "按月盯库存周转，促销节奏与库存联动" },
  { head: "南京补招 2 名大客户经理", body: "优先跟进延期的两家大客户" },
  { head: "线上直营继续加投小程序", body: "投放 ROI 稳定在 3.2 以上时追加预算" },
  { head: "新客转复购", body: "建立 30 天回访机制" },
];

describe.each(THEME_IDS)("cover / closing · %s", (theme) => {
  const variants: [string, CoverSlide][] = [
    ["cover", sampleDeck(0).slides[0] as CoverSlide],
    ["closing clean", { id: "c", layout: "cover", variant: "closing", title: "谢谢", subtitle: "Q&A" }],
    ["closing recap+asks", { id: "c", layout: "cover", variant: "closing", title: "总结与请求", points: ["Q3 完成年度目标 76%，9 月增速放缓", "新客贡献 42% 营收，成为增长主力", "经销商库存 1.8 个月，需要压降"], asks: ["批准 Q4 经销商返利调整方案", "南京补招 2 名大客户经理的编制"] }],
    ["closing recap only", { id: "c", layout: "cover", variant: "closing", title: "谢谢", points: ["Q3 完成年度目标 76%", "新客贡献 42% 营收"] }],
    ["closing asks only", { id: "c", layout: "cover", variant: "closing", title: "需要两项支持", subtitle: "会后确认负责人", asks: ["批准返利调整"] }],
  ];
  it.each(variants)("%s: no text over rings, no text overlaps, fits, on canvas", (_, s) => {
    const b = build(s, theme);
    for (const r of rings(b)) for (const tb of texts(b)) if (tb.role !== "seal-text") expect(overlaps(r, tb), `${tb.role} over ring`).toBe(false);
    expect(textOverlaps(b)).toEqual([]);
    expect(b.overflow).toEqual([]);
    expectOnCanvas(b.boxes);
  });
  it("closing recap shows numbered points and the asks panel", () => {
    const b = build(variants[2][1], theme);
    expect(texts(b).filter((x) => x.role === "recap").length).toBe(3);
    expect(texts(b).filter((x) => x.role === "ask").length).toBe(2);
    expect(texts(b).some((x) => x.role === "ask-label" && paraText(x.paras[0]) === "需要的支持")).toBe(true);
    expect(texts(b).some((x) => x.role === "thanks" && paraText(x.paras[0]).startsWith("谢谢 · 欢迎提问"))).toBe(true);
  });
});

describe.each(THEME_IDS)("bullets variants · %s", (theme) => {
  for (const style of ["cards", "list", "timeline"] as const)
    for (const n of [2, 3, 4])
      it(`${style} × ${n}: on canvas, no text overlaps, fits`, () => {
        const b = build({ id: "b", layout: "bullets", title: "Q4 两件事：库存降到 1.2 个月，南京补招 2 人", points: POINTS.slice(0, n), style, emphasis: 1 }, theme);
        expectOnCanvas(b.boxes);
        expect(textOverlaps(b)).toEqual([]);
        expect(b.overflow).toEqual([]);
        expect(texts(b).filter((x) => x.role === "point-head").length).toBe(n);
      });

  it("cards: no accent unless emphasis, then only on that card", () => {
    const plain = build({ id: "b", layout: "bullets", title: "t", points: POINTS.slice(0, 3) }, theme);
    const cards = (b: BuiltSlide) => b.boxes.filter((x) => x.kind === "rect" && x.role === "card") as Extract<Box, { kind: "rect" }>[];
    expect(cards(plain).length).toBe(3);
    expect(cards(plain).some((c) => c.fill === THEMES[theme].accent)).toBe(false);
    const em = build({ id: "b", layout: "bullets", title: "t", points: POINTS.slice(0, 3), emphasis: 2 }, theme);
    expect(cards(em).map((c) => c.fill === THEMES[theme].accent)).toEqual([false, false, true]);
  });

  it("body follows its head directly (no fixed head area)", () => {
    const b = build({ id: "b", layout: "bullets", title: "t", points: [{ head: "短", body: "正文" }, { head: "短二", body: "正文二" }] }, theme);
    const ts = texts(b);
    const head = ts.find((x) => x.role === "point-head")!;
    const body = ts[ts.indexOf(head) + 1];
    expect(body.role).toBe("point-body");
    expect(body.y - (head.y + head.h)).toBeLessThanOrEqual(14);
    expect(head.h).toBeLessThan(80);
  });

  it("list uses the title core as the key claim", () => {
    const b = build({ id: "b", layout: "bullets", title: "Q4 两件事：库存降到 1.2 个月，南京补招 2 人", points: POINTS.slice(0, 2), style: "list" }, theme);
    expect(texts(b).find((x) => x.role === "claim")!.paras.map(paraText).join("")).toBe("库存降到 1.2 个月，南京补招 2 人");
  });

  it("timeline draws a line and one numbered dot per step", () => {
    const b = build({ id: "b", layout: "bullets", title: "t", points: POINTS.slice(0, 3), style: "timeline" }, theme);
    expect(b.boxes.filter((x) => x.kind === "rect" && x.role === "timeline").length).toBe(1);
    expect(b.boxes.filter((x) => x.kind === "rect" && x.role === "dot" && x.ellipse).length).toBe(3);
    expect(texts(b).filter((x) => x.role === "dot-no").map((x) => paraText(x.paras[0]))).toEqual(["1", "2", "3"]);
  });
});

describe("titleCore", () => {
  it("takes the part after the colon when it carries a claim", () => {
    expect(titleCore("Q4 两件事：库存降到 1.2 个月")).toBe("库存降到 1.2 个月");
    expect(titleCore("Q3 三个关键结论")).toBeNull();
    expect(titleCore("结论：好")).toBeNull();
  });
});

describe("material-gap placeholders", () => {
  it("splits text into gap runs", () => {
    expect(gapRuns("续约率 [待补充]，同比 [待补充]")).toEqual([
      { text: "续约率 " },
      { text: "待补", gap: true },
      { text: "，同比 " },
      { text: "待补", gap: true },
    ]);
    expect(gapRuns(GAP_MARK)).toEqual([{ text: "待补数据", gap: true }]);
    expect(gapRuns("无缺口")).toEqual([{ text: "无缺口" }]);
  });

  it.each(THEME_IDS)("marks gaps in titles, points, compare items, takeaway; stats gap is a dashed slot (%s)", (theme) => {
    const t = THEMES[theme];
    const slides: Slide[] = [
      { id: "1", layout: "bullets", title: `负责人 ${GAP_MARK}`, points: [{ head: `截止 ${GAP_MARK}`, body: GAP_MARK }, { head: "b" }] },
      { id: "2", layout: "compare", title: "t", left: { head: "A", items: [`续约率 ${GAP_MARK}`] }, right: { head: "B", items: ["x"] } },
      { id: "3", layout: "chart", title: "t", chart: { type: "bar", data: { table: "T1", category: "月份", values: ["营收（万）"] } }, takeaway: { label: "环比", value: GAP_MARK } },
      { id: "4", layout: "stats", title: "t", stats: [{ value: "42", unit: "%", label: "占比" }, { value: GAP_MARK, label: `老客续约率` }] },
    ];
    for (const s of slides) {
      const b = build(s, theme);
      const all = texts(b).flatMap((x) => x.paras.flatMap((p) => p.runs));
      expect(all.some((r) => r.text.includes(GAP_MARK)), s.id).toBe(false);
      if (s.layout !== "stats") expect(all.some((r) => r.gap), s.id).toBe(true);
    }
    const bt = texts(build(slides[0], theme));
    expect(bt.find((x) => x.role === "title")!.paras[0].runs).toEqual([{ text: "负责人 " }, { text: "待补", gap: true }]);
    expect(bt.find((x) => x.role === "point-body")!.paras[0].runs).toEqual([{ text: "待补数据", gap: true }]);

    const st = build(slides[3], theme);
    const slot = st.boxes.find((x) => x.kind === "rect" && x.role === "stat-gap");
    expect(slot && slot.kind === "rect" ? slot.line : undefined).toEqual({ color: t.gapInk, width: 2, dash: true });
    const label = texts(st).find((x) => x.role === "stat-gap-text")!;
    expect(paraText(label.paras[0])).toBe("待补数据");
    expect(label.style.color).toBe(t.gapInk);
    expect(label.style.align).toBe("center");
    expect(st.overflow).toEqual([]);
  });

  it("chip padding is measured (a gap run is wider than its glyphs)", () => {
    const style = { font: "sans" as FontKind, size: 20, color: "#000", nowrap: true };
    const plain = approxMeasurer([{ runs: [{ text: "待补" }] }], style, 41);
    const chip = approxMeasurer([{ runs: [{ text: "待补", gap: true }] }], style, 41);
    expect(plain).toBeLessThan(Infinity);
    expect(chip).toBe(Infinity);
  });

  it("a gap chip wraps as one unit (never split across lines)", () => {
    const style = { font: "sans" as FontKind, size: 20, color: "#000", lineHeight: 1 };
    // "负责人" = 60px; chip "待补" = 40 + 16 = 56px; width 100 → chip moves to line 2 whole
    expect(approxMeasurer([{ runs: [{ text: "负责人" }, { text: "待补", gap: true }] }], style, 100)).toBe(40);
    expect(approxMeasurer([{ runs: [{ text: "负责人" }, { text: "待补", gap: true }] }], style, 120)).toBe(20);
  });
});

describe("chart helpers", () => {
  it("unitFromHeader", () => {
    expect(unitFromHeader("付费会员（万）")).toBe("单位：万");
    expect(unitFromHeader("营收(万元)")).toBe("单位：万元");
    expect(unitFromHeader("完成率（%）")).toBeNull();
    expect(unitFromHeader("完成率")).toBeNull();
    expect(unitFromHeader("营收")).toBeNull();
  });
  it("belowRef", () => {
    expect(belowRef([1200, 1170, 1080, null], 1150)).toEqual([false, false, true, false]);
    expect(belowRef([1, 2], null)).toEqual([false, false]);
    expect(belowRef([1150], 1150)).toEqual([false]);
    // per-quarter targets (季度目标) — Q2 and Q3 miss theirs
    expect(belowRef([9.1, 10.2, 11.4, 12.6], [9.0, 10.5, 11.5, 12.5])).toEqual([false, true, true, false]);
  });
});

describe("typography fidelity", () => {
  const first = (stack: string) => stack.split(",")[0].trim().replace(/^"|"$/g, "");
  it.each(THEME_IDS)("CSS stacks start with the PPTX font (%s)", (id) => {
    const t = THEMES[id];
    for (const k of new Set<FontKind>(["sans", t.titleFont, t.numFont])) expect(first(CSS_FONTS[k]), k).toBe(pptxFont(k, t));
  });
  it.each(THEME_IDS)("every text box / run in the sample deck previews in its PPTX font (%s)", (id) => {
    const t = THEMES[id];
    for (const s of sampleDeck(0).slides)
      for (const tb of texts(build(s, id)))
        for (const p of tb.paras) for (const r of p.runs) {
          const k = r.font ?? tb.style.font;
          expect(first(CSS_FONTS[k]), `${s.layout}/${tb.role}/${k}`).toBe(pptxFont(k, t));
        }
  });
  it("biz numerals use the sans (Microsoft YaHei) stack", () => {
    expect(THEMES.biz.numFont).toBe("sans");
    const b = build(sampleDeck(0).slides[3], "biz");
    expect(texts(b).filter((x) => x.role === "stat-value").every((x) => x.style.font === "sans")).toBe(true);
  });
  it("caps CJK serif weight at 700", () => {
    expect(cssWeight(800, "serif")).toBe(700);
    expect(cssWeight(800, "sans")).toBe(800);
    expect(cssWeight(undefined, "serif")).toBe(400);
  });
});
