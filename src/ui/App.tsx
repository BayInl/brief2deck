import { useEffect, useMemo, useState } from "preact/hooks";
import { Viewer } from "./Viewer";
import { boot } from "./state";
import { parseMaterial } from "../material/parse";
import { SAMPLE_MATERIAL, sampleDeck } from "../deck/sample";
import type { Deck } from "../deck/types";

export function App() {
  const material = useMemo(() => parseMaterial(SAMPLE_MATERIAL), []);
  const [deck, setDeck] = useState<Deck>(() => sampleDeck());
  useEffect(() => {
    void boot();
  }, []);
  return (
    <div class="app">
      <Viewer deck={deck} material={material} onDeck={setDeck} sample />
    </div>
  );
}
