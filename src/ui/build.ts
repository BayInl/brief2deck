// Deck → built slides (positioned + fitted boxes) and per-slide verification.
// One build feeds both the preview and the PPTX export.
import type { Deck, Material } from "../deck/types";
import { buildSlide, type BuiltSlide, type Measurer } from "../render/fit";
import { THEMES } from "../render/theme";
import { verifySlide, type SlideVerification } from "../deck/verify";

export interface BuiltDeck {
  slides: BuiltSlide[];
  checks: SlideVerification[];
}

export function buildDeck(deck: Deck, material: Material, measure: Measurer): BuiltDeck {
  const theme = THEMES[deck.theme];
  const total = deck.slides.length;
  const slides = deck.slides.map((s, i) =>
    buildSlide(s, { theme, tables: material.tables, pageNo: i + 1, total, deckTitle: deck.title, org: deck.meta.org, date: deck.meta.date, scene: deck.meta.scene }, measure),
  );
  const checks = deck.slides.map((s) => verifySlide(s, material));
  return { slides, checks };
}
