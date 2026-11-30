// Runtime services: real host LLM + APS storage inside Anna, mock LLM + memory storage outside.
import { hostLlm, mockLlm, onLedger, type LlmAdapter } from "../ai/llm";
import { mockResponder } from "../ai/mock";
import { DeckRepo, hostKV, memoryKV } from "../store/repo";
import { connected, refreshBalance, spent } from "./state";

let host: LlmAdapter | null = null;
let mock: LlmAdapter | null = null;
let hostRepo: DeckRepo | null = null;
let memRepo: DeckRepo | null = null;

/** Mock is used whenever we are not inside Anna (standalone preview / local dev). */
export function getLlm(): LlmAdapter {
  if (connected.value) return (host ??= hostLlm());
  return (mock ??= mockLlm(mockResponder, { tokenDelayMs: 18, chunk: 20 }));
}

export function getRepo(): DeckRepo {
  if (connected.value) return (hostRepo ??= new DeckRepo(hostKV));
  return (memRepo ??= new DeckRepo(memoryKV()));
}

export const isOffline = () => connected.value === false;

// Cost accounting: every LLM call adds its charged CU to the current deck meter.
onLedger((e) => {
  spent.value = Math.round((spent.value + e.cost) * 100) / 100;
  if (connected.value) void refreshBalance();
  // Keep a console trail for docs/cost-log.csv during real testing.
  console.info("[cost]", e.purpose, e.model, e.cost, e.inputTokens, e.outputTokens, e.stopReason);
});
