import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import type { Deck, ThemeId } from "../deck/types";
import { approxMeasurer, buildSlide, type BuiltSlide } from "./fit";
import { CANVAS_H, CANVAS_W } from "./boxes";
import { THEMES } from "./theme";
import { niceAxis } from "./chart";
import { exportPptx } from "../export/pptx";

const material = parseMaterial(SAMPLE_MATERIAL);

function buildDeck(deck: Deck): BuiltSlide[] {
  return deck.slides.map((s, i) =>
    buildSlide(s, { theme: THEMES[deck.theme], tables: material.tables, pageNo: i + 1, total: deck.slides.length, deckTitle: deck.title, org: deck.meta.org, date: deck.meta.date, scene: deck.meta.scene }, approxMeasurer),
  );
}

describe.each<ThemeId>(["biz", "ink"])("layout · %s", (theme) => {
  const deck = { ...sampleDeck(0), theme };
  const built = buildDeck(deck);

  it("produces finite, on-canvas boxes for every slide", () => {
    built.forEach((b) => {
      for (const box of b.boxes) {
        for (const k of ["x", "y", "w", "h"] as const) expect(Number.isFinite(box[k]), `${box.kind}.${k}`).toBe(true);
        if (box.kind === "rect" && box.role === "deco") continue; // cover circles bleed by design
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(CANVAS_W + 0.5);
        expect(box.y + box.h).toBeLessThanOrEqual(CANVAS_H + 0.5);
      }
    });
  });

  it("fits all sample text without overflow", () => {
    expect(built.flatMap((b, i) => b.overflow.map((r) => `${i + 1}:${r}`))).toEqual([]);
  });

  it("resolves chart and table data (no missing boxes)", () => {
    expect(built.flatMap((b) => b.boxes.filter((x) => x.kind === "missing"))).toEqual([]);
    expect(built[2].boxes.some((x) => x.kind === "chart")).toBe(true);
    expect(built[5].boxes.some((x) => x.kind === "table")).toBe(true);
  });
});

describe("overflow handling", () => {
  it("shrinks long titles and flags text that cannot fit", () => {
    const long = "这是一个非常非常长的观点句标题，".repeat(12);
    const b = buildSlide({ id: "x", layout: "bullets", title: long, points: [{ head: "a" }] }, { theme: THEMES.biz, tables: [], pageNo: 1, total: 1, deckTitle: "t" }, approxMeasurer);
    const title = b.boxes.find((x) => x.kind === "text" && x.role === "title");
    expect(title && title.kind === "text" ? title.style.size : 0).toBe(28);
    expect(b.overflow).toContain("title");
  });

  it("renders a missing-data placeholder instead of inventing numbers", () => {
    const b = buildSlide({ id: "x", layout: "chart", title: "t", chart: { type: "bar", data: { table: "T9", category: "月份", values: ["营收"] } } }, { theme: THEMES.biz, tables: material.tables, pageNo: 1, total: 1, deckTitle: "t" }, approxMeasurer);
    const miss = b.boxes.find((x) => x.kind === "missing");
    expect(miss && miss.kind === "missing" ? miss.message : "").toContain("T9");
  });
});

describe("niceAxis", () => {
  it("rounds to friendly ticks with headroom", () => {
    const a = niceAxis([1200, 1170, 1080, 1150]);
    expect(a.min).toBe(0);
    expect(a.ticks).toEqual([0, 500, 1000, 1500]);
  });
});

describe("exportPptx", () => {
  it("writes a native, editable deck: 8 slides, chart, table, notes, zh-CN text", async () => {
    const deck = sampleDeck(0);
    const bytes = await exportPptx({ deck, built: buildDeck(deck) }, PptxGenJS);
    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files);
    expect(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length).toBe(8);
    expect(names.some((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n))).toBe(true);
    expect(names.filter((n) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).length).toBeGreaterThanOrEqual(7);

    const tableSlide = await zip.file("ppt/slides/slide6.xml")!.async("string");
    expect(tableSlide).toContain("<a:tbl>");
    expect(tableSlide).toContain("1,320");
    const all = (await Promise.all(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async("string")))).join("");
    expect(all).toContain('lang="zh-CN"');
    expect(all).not.toContain('lang="en-US"');
    expect(all).toContain('typeface="Microsoft YaHei"');

    const chartXml = await zip.file(names.find((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n))!)!.async("string");
    expect(chartXml).toContain("1200");
    expect(chartXml).toContain("<c:manualLayout>"); // plot area pinned to the preview geometry
    expect(chartXml).toContain("<c:dPt>"); // per-bar colours (highlight)
    expect(chartXml).not.toContain("inEnd"); // labels sit above bars (Office default for clustered bars)
    const s3 = await zip.file("ppt/slides/slide3.xml")!.async("string");
    expect(s3).toContain('prstDash val="dash"'); // target line spans the plot
    const notes = await zip.file("ppt/notesSlides/notesSlide3.xml")!.async("string");
    expect(notes).toContain("比月目标低约 6%");
  });

  it("uses serif fonts for the ink theme", async () => {
    const deck = { ...sampleDeck(0), theme: "ink" as const };
    const bytes = await exportPptx({ deck, built: buildDeck(deck) }, PptxGenJS);
    const zip = await JSZip.loadAsync(bytes);
    const s2 = await zip.file("ppt/slides/slide2.xml")!.async("string");
    expect(s2).toContain('typeface="SimSun"');
  });
});

describe("fmtCell", () => {
  it("adds thousands separators to plain integers only", async () => {
    const { fmtCell } = await import("./chart");
    expect(fmtCell("1320")).toBe("1,320");
    expect(fmtCell("640")).toBe("640");
    expect(fmtCell("104%")).toBe("104%");
    expect(fmtCell("上海")).toBe("上海");
    expect(fmtCell("12345.5")).toBe("12,345.5");
  });
});

describe("single-line text", () => {
  it("exports big numbers as non-wrapping text boxes", async () => {
    const deck = sampleDeck(0);
    const bytes = await exportPptx({ deck, built: buildDeck(deck) }, PptxGenJS);
    const zip = await JSZip.loadAsync(bytes);
    const s4 = await zip.file("ppt/slides/slide4.xml")!.async("string");
    const sp = s4.split("<p:sp>").find((x) => x.includes("<a:t>1,286</a:t>"))!;
    expect(sp).toContain('wrap="none"');
  });
});

describe("slide backgrounds", () => {
  it("exports the dark background of the stats slide", async () => {
    const deck = sampleDeck(0);
    const bytes = await exportPptx({ deck, built: buildDeck(deck) }, PptxGenJS);
    const zip = await JSZip.loadAsync(bytes);
    const s4 = await zip.file("ppt/slides/slide4.xml")!.async("string");
    expect(s4).toContain("0F2547");
  });
});

describe("refLineSegments", () => {
  it("breaks the target line around a label it would cross", async () => {
    const { refLineSegments } = await import("./chart");
    // bar top 20px below the line → its label (above the bar) sits on the line
    const segs = refLineSegments(0, 600, 100, [
      { cx: 100, top: 60, text: "1,200" },
      { cx: 300, top: 120, text: "1,080" },
    ]);
    expect(segs.length).toBe(2);
    expect(segs[0][1]).toBeLessThan(300 - 30);
    expect(segs[1][0]).toBeGreaterThan(300 + 30);
  });
});
