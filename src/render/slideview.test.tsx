// @vitest-environment happy-dom
// Smoke test: every sample slide renders through SlideView without throwing (catches TDZ/runtime errors
// that type-checking cannot see, e.g. the blank-window bug in rev 11).
import { describe, expect, it } from "vitest";
import { render } from "preact";
import { SlideView } from "./SlideView";
import { THEMES } from "./theme";
import { approxMeasurer } from "./fit";
import { buildDeck } from "../ui/build";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";

describe.each(["biz", "ink"] as const)("SlideView · %s", (theme) => {
  it("renders all sample slides (with proof view)", () => {
    const deck = { ...sampleDeck(0), theme };
    const built = buildDeck(deck, parseMaterial(SAMPLE_MATERIAL), approxMeasurer);
    const host = document.createElement("div");
    document.body.appendChild(host);
    built.slides.forEach((s, i) => {
      render(<SlideView boxes={s.boxes} theme={THEMES[theme]} proof verification={built.checks[i]} width={640} />, host);
      expect(host.querySelectorAll(".bx").length).toBeGreaterThan(3);
      if (deck.slides[i].layout === "chart") expect(host.querySelectorAll("svg line").length).toBeGreaterThan(3);
    });
  });
});
