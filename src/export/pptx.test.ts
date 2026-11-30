import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import type { Deck } from "../deck/types";
import { approxMeasurer, buildSlide, type BuiltSlide } from "../render/fit";
import type { Box, TextBox } from "../render/boxes";
import { THEMES } from "../render/theme";
import { exportPptx, localBelowRef, localUnitFromHeader, provenanceLine, snapPt, textSizes } from "./pptx";
import { deckFilename } from "./deliver";

const material = parseMaterial(SAMPLE_MATERIAL);

function buildDeck(deck: Deck): BuiltSlide[] {
  return deck.slides.map((s, i) =>
    buildSlide(s, { theme: THEMES[deck.theme], tables: material.tables, pageNo: i + 1, total: deck.slides.length, deckTitle: deck.title, org: deck.meta.org, date: deck.meta.date, scene: deck.meta.scene }, approxMeasurer),
  );
}

/** Export one slide made of the given boxes (deck metadata from the sample). */
async function exportBoxes(boxes: Box[]): Promise<string> {
  const deck = sampleDeck(0);
  const one = { ...deck, slides: deck.slides.slice(1, 2) };
  const zip = await JSZip.loadAsync(await exportPptx({ deck: one, built: [{ boxes, overflow: [] }] }, PptxGenJS));
  return zip.file("ppt/slides/slide1.xml")!.async("string");
}

const textBox = (over: Partial<TextBox>): TextBox => ({
  kind: "text",
  role: "point-body",
  x: 100,
  y: 100,
  w: 600,
  h: 120,
  paras: [{ runs: [{ text: "正文" }] }],
  style: { font: "sans", size: 22, color: "#354155", lineHeight: 1.5 },
  ...over,
});

describe("pptx · rounded corners", () => {
  it("writes roundRect adj = radius / short side (×100000), same corners as the preview", async () => {
    const xml = await exportBoxes([{ kind: "rect", role: "card", x: 96, y: 96, w: 400, h: 200, fill: "#EEF3FC", radius: 14 }]);
    expect(xml).toContain('prst="roundRect"');
    const adj = Number(xml.match(/<a:gd name="adj" fmla="val (\d+)"\/>/)![1]);
    expect(Math.abs(adj - Math.round((14 / 200) * 100000))).toBeLessThanOrEqual(1);
  });

  it("caps the radius at half the short side (adj 50000)", async () => {
    const xml = await exportBoxes([{ kind: "rect", role: "card", x: 96, y: 96, w: 400, h: 20, fill: "#EEF3FC", radius: 14 }]);
    expect(xml).toContain('fmla="val 50000"');
  });

  it("matches the sample deck cards", async () => {
    const deck = sampleDeck(0);
    const built = buildDeck(deck);
    const zip = await JSZip.loadAsync(await exportPptx({ deck, built }, PptxGenJS));
    const i = built.findIndex((s) => s.boxes.some((b) => b.kind === "rect" && b.radius && !b.ellipse));
    const card = built[i].boxes.find((b) => b.kind === "rect" && b.radius && !b.ellipse)!;
    const xml = await zip.file(`ppt/slides/slide${i + 1}.xml`)!.async("string");
    const adj = Number(xml.match(/<a:gd name="adj" fmla="val (\d+)"\/>/)![1]);
    const r = card.kind === "rect" ? card.radius! : 0;
    expect(Math.abs(adj - Math.round((r / Math.min(card.w, card.h)) * 100000))).toBeLessThanOrEqual(1);
  });
});

describe("pptx · font sizes", () => {
  it("snaps to 0.5 pt steps, never above the fitted size", () => {
    expect(snapPt(22)).toBe(16.5);
    expect(snapPt(23)).toBe(17);
    expect(snapPt(21)).toBe(15.5);
  });

  it("uses one size per role when fitted sizes are within 10% (the smallest)", () => {
    const a = textBox({ role: "title", fit: [28, 44], style: { font: "sans", size: 44, color: "#000" } });
    const b = textBox({ role: "title", fit: [28, 44], style: { font: "sans", size: 41, color: "#000" } });
    const c = textBox({ role: "title", fit: [28, 44], style: { font: "sans", size: 30, color: "#000" } });
    const sizes = textSizes([{ boxes: [a], overflow: [] }, { boxes: [b, c], overflow: [] }]);
    expect(sizes.get(a)).toBe(snapPt(41));
    expect(sizes.get(b)).toBe(snapPt(41));
    expect(sizes.get(c)).toBe(snapPt(30));
  });

  it("writes 0.5 pt sizes and exact line spacing in points", async () => {
    const deck = sampleDeck(0);
    const zip = await JSZip.loadAsync(await exportPptx({ deck, built: buildDeck(deck) }, PptxGenJS));
    const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async("string")))).join("");
    const sz = [...xml.matchAll(/<a:rPr[^>]* sz="(\d+)"/g)].map((m) => Number(m[1]));
    expect(sz.length).toBeGreaterThan(20);
    expect(sz.filter((v) => v % 50 !== 0)).toEqual([]);
    expect(xml).toContain("<a:spcPts");
    expect(xml).not.toContain("<a:lnSpc><a:spcPct");
  });

  it("body text line pitch = line-height × size", async () => {
    const xml = await exportBoxes([textBox({})]);
    expect(xml).toContain('sz="1650"');
    expect(xml).toContain(`<a:lnSpc><a:spcPts val="${Math.round(1.5 * 16.5 * 100)}"/></a:lnSpc>`);
  });
});

describe("pptx · material gaps", () => {
  it("highlights [待补充] runs with gapFill and colours them gapInk", async () => {
    const t = THEMES.biz;
    const xml = await exportBoxes([textBox({ paras: [{ runs: [{ text: "老客续约率 " }, { text: "[待补充]", gap: true }] }] })]);
    const run = xml.split("<a:r>").find((x) => x.includes("[待补充]"))!;
    expect(run).toContain(`<a:highlight><a:srgbClr val="${t.gapFill.slice(1)}"/></a:highlight>`);
    expect(run).toContain(`<a:srgbClr val="${t.gapInk.slice(1)}"`);
    const plain = xml.split("<a:r>").find((x) => x.includes("老客续约率"))!;
    expect(plain).not.toContain("<a:highlight>");
  });
});

describe("pptx · charts", () => {
  it("colours bars below a constant target with theme.warn", async () => {
    const deck = sampleDeck(0);
    const zip = await JSZip.loadAsync(await exportPptx({ deck, built: buildDeck(deck) }, PptxGenJS));
    const names = Object.keys(zip.files).filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n));
    const xmls = await Promise.all(names.map((n) => zip.file(n)!.async("string")));
    const bar = xmls.find((x) => x.includes("<c:barChart>"))!;
    // 9月 (1,080) is below the 1,150 target; 7月/8月 are above.
    const pts = [...bar.matchAll(/<c:dPt>[\s\S]*?<c:idx val="(\d+)"\/>[\s\S]*?<a:srgbClr val="([0-9A-F]{6})"/g)].map((m) => [Number(m[1]), m[2]]);
    expect(pts).toContainEqual([2, THEMES.biz.warn.slice(1)]);
    expect(pts.filter(([, c]) => c === THEMES.biz.warn.slice(1)).length).toBe(1);
    const s3 = await zip.file("ppt/slides/slide3.xml")!.async("string");
    expect(s3).toContain('prstDash val="dash"'); // the (broken) target line stays
  });

  it("local belowRef / unitFromHeader helpers", () => {
    expect(localBelowRef([1200, null, 1080], 1150)).toEqual([false, false, true]);
    expect(localBelowRef([1, 2], null)).toEqual([false, false]);
    expect(localUnitFromHeader("营收（万）")).toBe("万");
    expect(localUnitFromHeader("完成率(%)")).toBe("%");
    expect(localUnitFromHeader("城市")).toBeNull();
  });
});

describe("pptx · notes provenance", () => {
  it("appends 本页数据出处 to notes when material is passed", async () => {
    const deck = sampleDeck(0);
    const built = buildDeck(deck);
    const zip = await JSZip.loadAsync(await exportPptx({ deck, built, material }, PptxGenJS));
    const i = deck.slides.findIndex((s) => s.notes && s.sources?.includes("T1"));
    const notes = await zip.file(`ppt/notesSlides/notesSlide${i + 1}.xml`)!.async("string");
    const t1 = material.tables.find((t) => t.id === "T1")!;
    expect(notes).toContain(`本页数据出处：`);
    expect(notes).toContain(`T1「${t1.name}」`);
    expect(notes).toContain(deck.slides[i].notes!.slice(0, 10));

    const plain = await JSZip.loadAsync(await exportPptx({ deck, built }, PptxGenJS));
    expect(await plain.file(`ppt/notesSlides/notesSlide${i + 1}.xml`)!.async("string")).not.toContain("本页数据出处");
  });

  it("quotes the first 20 characters of a paragraph source", () => {
    const p = material.paragraphs[0];
    const line = provenanceLine({ id: "x", layout: "bullets", title: "t", points: [], sources: [p.id, "T1", "S99"] }, material);
    const chars = [...p.text.replace(/\s+/g, " ").trim()];
    expect(line.startsWith(`本页数据出处：${p.id}「${chars.slice(0, 20).join("")}${chars.length > 20 ? "…" : ""}」、T1「`)).toBe(true);
    expect(line).not.toContain("S99");
  });
});

describe("deliver · filename", () => {
  it("uses the sanitized deck title", () => {
    expect(deckFilename("2025 Q3 经营复盘")).toBe("2025 Q3 经营复盘.pptx");
    expect(deckFilename(' a/b\\c:d*e?f"g<h>i|j\u0001k\u007f ')).toBe("abcdefghijk.pptx");
    expect([...deckFilename("长".repeat(100)).replace(/\.pptx$/, "")].length).toBe(60);
    expect(deckFilename("")).toBe("汇报成稿.pptx");
    expect(deckFilename(' /:*?"<>| ')).toBe("汇报成稿.pptx");
    expect(deckFilename(undefined)).toBe("汇报成稿.pptx");
  });
});
