import { describe, expect, it } from "vitest";
import { DeckRepo, memoryKV } from "./repo";
import { sampleDeck, SAMPLE_MATERIAL } from "../deck/sample";
import { DEFAULT_BRIEF } from "../deck/types";
import { convertLayout, availableLayouts } from "../deck/convert";
import { parseMaterial } from "../material/parse";
import { approxMeasurer, buildSlide } from "../render/fit";
import { THEMES } from "../render/theme";

const m = parseMaterial(SAMPLE_MATERIAL);

describe("DeckRepo", () => {
  it("saves, lists, snapshots and cascades deletes", async () => {
    const repo = new DeckRepo(memoryKV());
    const deck = sampleDeck(1);
    await repo.save({ deck, brief: DEFAULT_BRIEF, materialText: SAMPLE_MATERIAL, cost: 2.5 });
    await repo.save({ deck: { ...deck, id: "d2", updatedAt: 2 }, brief: DEFAULT_BRIEF, materialText: "", cost: 0 });
    expect((await repo.list()).map((d) => d.id)).toEqual(["d2", deck.id]);
    expect((await repo.load(deck.id))?.cost).toBe(2.5);

    await repo.pushSnapshot(deck.id, deck.slides[1]);
    await repo.pushSnapshot(deck.id, deck.slides[2]);
    expect((await repo.popSnapshot(deck.id, deck.slides[1].id))?.slide.title).toBe(deck.slides[1].title);
    expect((await repo.snapshots(deck.id)).length).toBe(1);

    await repo.remove(deck.id);
    expect(await repo.load(deck.id)).toBeNull();
    expect(await repo.snapshots(deck.id)).toEqual([]);
    expect((await repo.list()).map((d) => d.id)).toEqual(["d2"]);
  });

  it("refuses oversized records", async () => {
    const repo = new DeckRepo(memoryKV());
    await expect(repo.save({ deck: sampleDeck(0), brief: DEFAULT_BRIEF, materialText: "x".repeat(250_000), cost: 0 })).rejects.toThrow(/过大/);
  });
});

describe("convertLayout", () => {
  const deck = sampleDeck(0);
  it("converts every slide to every available layout and still renders", () => {
    for (const s of deck.slides) {
      for (const to of availableLayouts(s, m)) {
        const c = convertLayout(s, to, m);
        expect(c.layout).toBe(to);
        expect(c.id).toBe(s.id);
        const b = buildSlide(c, { theme: THEMES.biz, tables: m.tables, pageNo: 1, total: 8, deckTitle: "t" }, approxMeasurer);
        expect(b.boxes.some((x) => x.kind === "missing")).toBe(false);
      }
    }
  });
  it("chart ↔ table keeps the data reference and target column", () => {
    const chart = deck.slides[2];
    const t = convertLayout(chart, "table", m);
    expect(t.layout === "table" && t.data.values).toEqual(["营收（万）", "月目标（万）"]);
  });
});
