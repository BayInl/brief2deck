// @vitest-environment happy-dom
// Preview details: gap chips (no raw brackets), chart unit label and below-target bars.
import { describe, expect, it } from "vitest";
import { render } from "preact";
import { SlideView } from "./SlideView";
import { THEMES } from "./theme";
import { approxMeasurer, buildSlide } from "./fit";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import { GAP_MARK, type Slide } from "../deck/types";

const material = parseMaterial(SAMPLE_MATERIAL);
const ctx = (theme: "biz" | "ink") => ({ theme: THEMES[theme], tables: material.tables, pageNo: 1, total: 1, deckTitle: "t" });

function mount(s: Slide, theme: "biz" | "ink", proof = false) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  render(<SlideView boxes={buildSlide(s, ctx(theme), approxMeasurer).boxes} theme={THEMES[theme]} proof={proof} width={640} />, host);
  return host;
}

describe.each(["biz", "ink"] as const)("SlideView polish · %s", (theme) => {
  it("renders gap runs as chips, never the raw [待补充]", () => {
    for (const proof of [false, true]) {
      const host = mount({ id: "x", layout: "bullets", title: `负责人 ${GAP_MARK}`, points: [{ head: `截止 ${GAP_MARK}` }, { head: "b" }], style: "list" }, theme, proof);
      const chips = host.querySelectorAll(".bx-gap");
      expect(chips.length).toBeGreaterThanOrEqual(2);
      expect(chips[0].textContent).toBe("待补");
      expect((chips[0] as HTMLElement).getAttribute("style")).toContain("padding");
      expect(host.textContent).not.toContain(GAP_MARK);
    }
  });

  it("chart: unit label from the value header and warn-coloured bars below the target", () => {
    const host = mount(sampleDeck(0).slides[2], theme);
    expect(host.querySelector(".chart-unit")?.textContent).toBe("单位：万");
    const fills = [...host.querySelectorAll("svg rect")].map((r) => r.getAttribute("fill"));
    expect(fills).toContain(THEMES[theme].warn);
  });

  it("renders every bullets style and the redesigned closing", () => {
    for (const style of ["cards", "list", "timeline"] as const) {
      const host = mount({ id: "b", layout: "bullets", title: "t", points: [{ head: "a", body: "b" }, { head: "c" }], style }, theme);
      expect(host.querySelectorAll(".bx").length).toBeGreaterThan(8);
    }
    const host = mount({ id: "c", layout: "cover", variant: "closing", title: "谢谢", points: ["一", "二"], asks: ["批准预算"] }, theme);
    expect(host.textContent).toContain("需要的支持");
    expect(host.textContent).toContain("谢谢 · 欢迎提问");
  });
});
