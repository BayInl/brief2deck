// Model routing and cost estimation (docs/spike.md, 2026-11-30 calibration).
// The platform default route is broken (resolves to an offline model), so the App always
// passes modelPreferences.hints and falls back along this chain on provider errors.
// Hints match by substring, so every hint here must be unique in the catalogue
// (e.g. "gpt-5.6-luna" would also match "gpt-5.6-luna-pro", whose thinking cannot be disabled).

import { signal } from "@preact/signals";

export interface ModelInfo {
  hint: string;
  label: string;
  /** CU per million tokens (from llm.catalog). */
  inCU: number;
  outCU: number;
  /** Approx. output speed, tokens/s (calibration). */
  tps: number;
}

export const MODEL_CHAIN: ModelInfo[] = [
  { hint: "qwen3.8-flash", label: "Qwen 3.8 Flash", inCU: 129.31, outCU: 405.17, tps: 65 },
  { hint: "minimax-m3", label: "MiniMax M3", inCU: 258.62, outCU: 1034.48, tps: 50 },
  { hint: "qwen3.7-plus", label: "Qwen 3.7 Plus", inCU: 1069.32, outCU: 1425.8, tps: 45 },
];

/** 标准质量 = MiniMax M3（标题更准、成稿更稳）；省额度 = Qwen Flash（约 40% 的价格）。 */
export type Quality = "standard" | "saver";
/** Indices into MODEL_CHAIN, tried in this order (the dear Plus model is always last). */
export const QUALITY_ORDER: Record<Quality, number[]> = { standard: [1, 0, 2], saver: [0, 1, 2] };
export const QUALITY_LABEL: Record<Quality, string> = { standard: "标准质量", saver: "省额度" };
export const quality = signal<Quality>("standard");
export const activeModel = (): ModelInfo => MODEL_CHAIN[QUALITY_ORDER[quality.value][0]];

export const MIN_CHARGE = 0.01;

export function costCU(m: ModelInfo, inputTokens: number, outputTokens: number): number {
  return Math.max(MIN_CHARGE, (inputTokens * m.inCU + outputTokens * m.outCU) / 1e6);
}

/** Range shown before a call: typical (≈60% of the output cap used) … worst case (cap fully used). */
export function estimateRange(inputTokens: number, maxTokens: number, typicalOut: number, m: ModelInfo = activeModel()): [number, number] {
  return [costCU(m, inputTokens, typicalOut), costCU(m, inputTokens, maxTokens)];
}

export function fmtCU(v: number): string {
  return v < 0.1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : String(Math.round(v));
}
export const fmtRange = ([a, b]: [number, number]) => (fmtCU(a) === fmtCU(b) ? `≈ ${fmtCU(a)} CU` : `≈ ${fmtCU(a)}–${fmtCU(b)} CU`);

export function modelByName(name: string | undefined): ModelInfo | undefined {
  if (!name) return undefined;
  return MODEL_CHAIN.find((m) => name.includes(m.hint));
}
