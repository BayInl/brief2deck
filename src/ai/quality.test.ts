import { describe, expect, it } from "vitest";
import { activeModel, estimateRange, MODEL_CHAIN, QUALITY_ORDER, quality } from "./models";

describe("quality modes", () => {
  it("standard starts on MiniMax and saver on Qwen Flash; the dear Plus model is always last", () => {
    for (const q of ["standard", "saver"] as const) expect(QUALITY_ORDER[q].at(-1)).toBe(2);
    quality.value = "standard";
    expect(activeModel().hint).toBe("minimax-m3");
    quality.value = "saver";
    expect(activeModel().hint).toBe("qwen3.8-flash");
  });
  it("estimates follow the selected mode", () => {
    quality.value = "standard";
    const std = estimateRange(2000, 2000, 1000);
    quality.value = "saver";
    const sav = estimateRange(2000, 2000, 1000);
    expect(std[0]).toBeGreaterThan(sav[0] * 1.8);
    quality.value = "standard";
    expect(MODEL_CHAIN).toHaveLength(3);
  });
});
