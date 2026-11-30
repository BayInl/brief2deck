import { describe, expect, it } from "vitest";
import { generateStoryline, peekStoryline } from "./pipeline";
import { mockLlm } from "./llm";
import { mockResponder } from "./mock";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL } from "../deck/sample";
import { DEFAULT_BRIEF } from "../deck/types";

describe("storyline peek", () => {
  it("reads thesis and page titles from a partial JSON stream, ignoring the deck title", () => {
    const part = '{"title":"华东区 Q3 复盘","thesis":"Q3 达标但 9 月放缓","items":[{"title":"封面","layout":"cover"},{"title":"营收 3,450 万，同比 \\"+18%\\"","lay';
    expect(peekStoryline(part)).toEqual({ thesis: "Q3 达标但 9 月放缓", items: ["封面", '营收 3,450 万，同比 "+18%"'] });
    expect(peekStoryline('{"title":"x"')).toEqual({ thesis: undefined, items: [] });
  });
  it("streams titles to the waiting screen and still returns the normalized storyline", async () => {
    const seen: number[] = [];
    const llm = mockLlm(mockResponder, { tokenDelayMs: 0, chunk: 15 });
    const r = await generateStoryline(llm, { ...DEFAULT_BRIEF, topic: "华东区 Q3 销售复盘", scene: "复盘" }, parseMaterial(SAMPLE_MATERIAL), undefined, (pk) => seen.push(pk.items.length));
    expect(r.storyline.items.length).toBeGreaterThan(3);
    expect(seen.length).toBeGreaterThan(2);
    expect(seen.at(-1)).toBeGreaterThan(3);
  });
});
