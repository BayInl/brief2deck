import { describe, expect, it } from "vitest";
import type { Deck, Slide } from "../deck/types";
import type { FactIssue } from "../ai/factcheck";
import type { BuiltSlide } from "../render/fit";
import { addEntry, billTotal, EMPTY_BILL, type Bill, fit169, fixable, fmtClock, fmtSpent, layoutName, pathLabel, precheck, precheckClean, presentKey, severityLabel, storyCostOf, storyKey } from "./logic";
import { DEFAULT_BRIEF } from "../deck/types";

const deck = (slides: Slide[]): Deck => ({ id: "d", schema: 1, title: "T", theme: "biz", createdAt: 0, updatedAt: 0, meta: {}, slides });
const issue = (p: Partial<FactIssue>): FactIssue => ({ id: Math.random().toString(36), slideId: "a", path: "title", quote: "x", problem: "", fix: "y", severity: "high", ...p });

describe("labels", () => {
  it("maps fact-check paths to field names", () => {
    expect(pathLabel("title")).toBe("标题");
    expect(pathLabel("subtitle")).toBe("副标题");
    expect(pathLabel("points.1.head")).toBe("要点 2");
    expect(pathLabel("points.0.body")).toBe("要点 1");
    expect(pathLabel("stats.2.caption")).toBe("数据卡 3");
    expect(pathLabel("left.items.0")).toBe("左栏");
    expect(pathLabel("right.head")).toBe("右栏");
    expect(pathLabel("takeaway.text")).toBe("结论");
    expect(pathLabel("notes")).toBe("讲稿");
  });
  it("severity and closing names", () => {
    expect(severityLabel("high")).toBe("与材料不符");
    expect(severityLabel("medium")).toBe("依据不足");
    expect(layoutName({ layout: "cover", variant: "closing" })).toBe("结尾");
    expect(layoutName({ layout: "cover" })).toBe("封面");
    expect(layoutName({ layout: "stats" })).toBe("数据卡");
  });
  it("全部采纳 counts only issues with a fix", () => {
    expect(fixable([issue({ fix: "a" }), issue({ fix: "" }), issue({ fix: null })])).toHaveLength(2);
  });
});

describe("precheck", () => {
  const slides: Slide[] = [
    { id: "a", layout: "cover", title: "封面" },
    { id: "b", layout: "stats", title: "数", stats: [{ value: "[待补充]", label: "x" }, { value: "3", label: "y", caption: "[待补充] 与 [待补充]" }] },
    { id: "c", layout: "bullets", title: "要点", points: [{ head: "h" }] },
  ];
  const built = (over: number[]): { slides: BuiltSlide[] } => ({
    slides: slides.map((_, k) => ({ boxes: over.includes(k) ? [{ kind: "text", role: "body", x: 0, y: 0, w: 1, h: 1, paras: [], style: { font: "sans", size: 10, color: "#000" }, overflow: true }] : [], overflow: over.includes(k) ? ["body"] : [] })) as BuiltSlide[],
  });
  it("counts gaps, overflowing slides and unresolved issues per page", () => {
    const r = precheck(deck(slides), built([2]), [issue({ slideId: "c" }), issue({ slideId: "c" })]);
    expect(r.gaps).toEqual([{ index: 1, count: 3 }]);
    expect(r.overflow).toEqual([{ index: 2, count: 1 }]);
    expect(r.issues).toEqual([{ index: 2, count: 2 }]);
    expect(r.total).toEqual({ gaps: 3, overflow: 1, issues: 2 });
    expect(precheckClean(r)).toBe(false);
  });
  it("clean deck downloads directly", () => {
    const clean = slides.filter((s) => s.id !== "b");
    expect(precheckClean(precheck(deck(clean), { slides: clean.map(() => ({ boxes: [], overflow: [] })) }, []))).toBe(true);
  });
});

describe("cost accounting", () => {
  it("bill total = saved base + calls; storyline subtotal", () => {
    let b: Bill = { ...EMPTY_BILL, kind: "saved", base: 1.2 };
    b = addEntry(b, { at: 0, purpose: "rewrite", model: "minimax-m3", cost: 0.13 });
    expect(billTotal(b)).toBe(1.33);
    let l = addEntry(EMPTY_BILL, { at: 0, purpose: "storyline", model: "m", cost: 0.3 });
    l = addEntry(l, { at: 1, purpose: "storyline", model: "m", cost: 0.31 });
    l = addEntry(l, { at: 2, purpose: "deck", model: "m", cost: 2.2 });
    expect(storyCostOf(l)).toBe(0.61);
    expect(billTotal(l)).toBe(2.81);
  });
  it("storyKey changes with material or brief only", () => {
    const k = storyKey(DEFAULT_BRIEF, "材料");
    expect(storyKey(DEFAULT_BRIEF, "材料 ")).toBe(k);
    expect(storyKey(DEFAULT_BRIEF, "材料2")).not.toBe(k);
    expect(storyKey({ ...DEFAULT_BRIEF, pages: 12 }, "材料")).not.toBe(k);
  });
  it("formats the meter", () => {
    expect(fmtSpent(0)).toBe("0");
    expect(fmtSpent(0.05)).toBe("0.05");
    expect(fmtSpent(2.94)).toBe("2.9");
    expect(fmtSpent(12.6)).toBe("13");
  });
});

describe("presentation helpers", () => {
  it("largest 16:9 fit", () => {
    expect(fit169(1600, 900)).toEqual({ width: 1600, height: 900 });
    expect(fit169(1130, 532)).toEqual({ width: 945, height: 531 });
    expect(fit169(500, 900)).toEqual({ width: 500, height: 281 });
  });
  it("keys", () => {
    expect(presentKey("ArrowRight")).toBe("next");
    expect(presentKey(" ")).toBe("next");
    expect(presentKey("PageDown")).toBe("next");
    expect(presentKey("PageUp")).toBe("prev");
    expect(presentKey("ArrowLeft")).toBe("prev");
    expect(presentKey("Escape")).toBe("exit");
    expect(presentKey("n")).toBe("panel");
    expect(presentKey("x")).toBe(null);
    expect(fmtClock(65_000)).toBe("01:05");
  });
});


import { applyPageOp } from "./logic";
describe("applyPageOp", () => {
  const mk = { newId: (() => { let n = 0; return () => `n${++n}`; })(), blank: () => ({ id: "blank" }) };
  const base = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const ids = (r: { slides: { id: string }[] }) => r.slides.map((x) => x.id).join("");
  it("moves, duplicates, inserts, removes and restores", () => {
    expect(ids(applyPageOp(base, { kind: "move", k: 0, dir: 1 }, mk))).toBe("bac");
    expect(applyPageOp(base, { kind: "move", k: 0, dir: -1 }, mk).slides).toBe(base); // no-op at the edge
    const d = applyPageOp(base, { kind: "dup", k: 1 }, mk);
    expect(ids(d)).toBe("abn1c");
    expect(d.sel).toBe(2);
    expect(ids(applyPageOp(base, { kind: "insert", k: 2 }, mk))).toBe("abcblank");
    const r = applyPageOp(base, { kind: "remove", k: 2 }, mk);
    expect(ids(r)).toBe("ab");
    expect(r.sel).toBe(1);
    expect(applyPageOp([{ id: "x" }], { kind: "remove", k: 0 }, mk).slides).toEqual([{ id: "x" }]); // never empty
    expect(ids(applyPageOp(r.slides, { kind: "restore", k: 2, slide: { id: "c" } as never }, mk))).toBe("abc");
  });
});
