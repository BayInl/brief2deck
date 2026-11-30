// LLM adapter: host implementation (Anna llm.complete / llm.stream with model fallback and
// cost accounting) and an offline mock for development / standalone preview (0 CU).
import { getRuntime, HostError, toHostError } from "../sdk/anna";
import { MODEL_CHAIN, QUALITY_ORDER, quality, modelByName, costCU, type ModelInfo } from "./models";

export interface LlmRequest {
  system: string;
  user: string;
  maxTokens: number;
  /** Tag for the cost ledger, e.g. "storyline" | "deck" | "rewrite". */
  purpose: string;
  signal?: AbortSignal;
}

export interface LlmResult {
  text: string;
  model: string;
  stopReason: string;
  inputTokens?: number;
  outputTokens?: number;
  /** CU actually charged (host _meta.quotaConsumed), or an estimate for the mock. */
  cost: number;
}

export interface LlmAdapter {
  readonly kind: "host" | "mock";
  complete(req: LlmRequest): Promise<LlmResult>;
  /** onToken receives raw text deltas as they arrive. */
  stream(req: LlmRequest, onToken: (delta: string) => void): Promise<LlmResult>;
}

export interface LedgerEntry {
  at: number;
  purpose: string;
  model: string;
  cost: number;
  inputTokens?: number;
  outputTokens?: number;
  stopReason: string;
  /** Raw model text (kept only in memory, used by the debug panel). */
  text: string;
}
type LedgerListener = (e: LedgerEntry) => void;
const ledgerListeners = new Set<LedgerListener>();
export const onLedger = (fn: LedgerListener) => (ledgerListeners.add(fn), () => ledgerListeners.delete(fn));
function record(purpose: string, r: LlmResult) {
  const e: LedgerEntry = { at: Date.now(), purpose, model: r.model, cost: r.cost, inputTokens: r.inputTokens, outputTokens: r.outputTokens, stopReason: r.stopReason, text: r.text };
  ledgerListeners.forEach((fn) => fn(e));
}

/** Errors worth retrying on the next model in the chain (only before any token arrived). */
function isModelError(e: HostError): boolean {
  const s = `${e.code} ${e.message}`;
  return /PROVIDER|not available|no longer available|ModelNotFound|unavailable|-32003|model/i.test(s) && !/QUOTA|quota/i.test(s);
}

/** The host call itself can't be cancelled, but the caller must stop waiting for it as soon as the user hits "stop". */
function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(new HostError("aborted", "aborted"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new HostError("aborted", "aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

const messages = (req: LlmRequest) => [{ role: "user", content: { type: "text", text: req.user } }];

export function hostLlm(opts: { force?: () => number | null } = {}): LlmAdapter {
  async function withFallback<T>(fn: (m: ModelInfo) => Promise<T>, started: () => boolean): Promise<T> {
    let lastErr: unknown;
    const forced = opts.force?.() ?? null;
    for (let k = 0; k < MODEL_CHAIN.length; k++) {
      const idx = forced != null ? forced : QUALITY_ORDER[quality.value][k];
      if (forced != null && k > 0) break; // debug: no fallback when a model is forced
      try {
        const r = await fn(MODEL_CHAIN[idx]);
        return r;
      } catch (e) {
        const he = toHostError(e);
        lastErr = he;
        if (started() || !isModelError(he)) throw he;
      }
    }
    throw lastErr;
  }

  return {
    kind: "host",
    async complete(req) {
      const anna = getRuntime();
      if (!anna) throw new HostError("no_host", "未连接到 Anna");
      const r = await withFallback(async (m) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const res: any = await abortable(anna.llm.complete({ messages: messages(req), systemPrompt: req.system, maxTokens: req.maxTokens, thinking: false, modelPreferences: { hints: [{ name: m.hint }] } }, { timeoutMs: 180_000 }), req.signal);
        const model = res?.model ?? m.hint;
        const info = modelByName(model) ?? m;
        return {
          text: String(res?.content?.text ?? ""),
          model,
          stopReason: res?.stopReason ?? "endTurn",
          inputTokens: res?.usage?.inputTokens,
          outputTokens: res?.usage?.outputTokens,
          cost: Number(res?._meta?.quotaConsumed ?? costCU(info, res?.usage?.inputTokens ?? 0, res?.usage?.outputTokens ?? 0)),
        } satisfies LlmResult;
      }, () => false);
      record(req.purpose, r);
      return r;
    },
    async stream(req, onToken) {
      const anna = getRuntime();
      if (!anna) throw new HostError("no_host", "未连接到 Anna");
      let gotToken = false;
      const r = await withFallback(async (m) => {
        let text = "";
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let done: any = null;
        const it = anna.llm.stream({ messages: messages(req), systemPrompt: req.system, maxTokens: req.maxTokens, thinking: false, modelPreferences: { hints: [{ name: m.hint }] } }, { timeoutMs: 300_000 });
        for await (const f of it) {
          if (req.signal?.aborted) {
            await it.cancel?.();
            throw new HostError("aborted", "已停止生成");
          }
          if (f.event === "model_token" && f.text) {
            gotToken = true;
            text += f.text;
            onToken(f.text);
          } else if (f.event === "complete") done = f;
          else if (f.event === "error") throw new HostError(String(f.code ?? f.error?.code ?? "stream_error"), String(f.message ?? f.error?.message ?? "生成中断"));
        }
        const model = done?.model ?? m.hint;
        const info = modelByName(model) ?? m;
        const outTok = done?.usage?.outputTokens ?? Math.round(text.length * 0.7);
        return {
          text: done?.content?.text && !done?._meta?.textOmitted ? String(done.content.text) : text,
          model,
          stopReason: done?.stopReason ?? "endTurn",
          inputTokens: done?.usage?.inputTokens,
          outputTokens: done?.usage?.outputTokens,
          cost: Number(done?._meta?.quotaConsumed ?? costCU(info, done?.usage?.inputTokens ?? 0, outTok)),
        } satisfies LlmResult;
      }, () => gotToken);
      record(req.purpose, r);
      return r;
    },
  };
}

/** Offline mock: replays canned responses with simulated streaming (0 CU). */
export function mockLlm(responder: (req: LlmRequest) => string, opts: { tokenDelayMs?: number; chunk?: number } = {}): LlmAdapter {
  const delay = opts.tokenDelayMs ?? 12;
  const chunk = opts.chunk ?? 24;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return {
    kind: "mock",
    async complete(req) {
      const text = responder(req);
      await sleep(delay * 10);
      const r: LlmResult = { text, model: "mock", stopReason: "endTurn", cost: 0 };
      record(req.purpose, r);
      return r;
    },
    async stream(req, onToken) {
      const text = responder(req);
      for (let i = 0; i < text.length; i += chunk) {
        if (req.signal?.aborted) throw new HostError("aborted", "已停止生成");
        onToken(text.slice(i, i + chunk));
        if (delay) await sleep(delay);
      }
      const r: LlmResult = { text, model: "mock", stopReason: "endTurn", cost: 0 };
      record(req.purpose, r);
      return r;
    },
  };
}
