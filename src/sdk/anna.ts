// Thin wrapper around the Anna App runtime SDK.
//
// The SDK is a host-served native ES module at an absolute path. We load it
// with a runtime dynamic import so the bundler never tries to resolve it.

const SDK_URL = "/static/anna-apps/_sdk/latest/index.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type AnnaRuntime = any;

export class HostError extends Error {
  code: string;
  data: unknown;
  constructor(code: string, message: string, data?: unknown) {
    super(message);
    this.name = "HostError";
    this.code = code;
    this.data = data;
  }
}

let runtime: AnnaRuntime | null = null;
let connecting: Promise<AnnaRuntime | null> | null = null;

/** Connect once. Resolves to null when running outside the Anna host. */
export function connect(): Promise<AnnaRuntime | null> {
  if (runtime) return Promise.resolve(runtime);
  if (connecting) return connecting;
  connecting = (async () => {
    // Standalone (opened directly, no ?wid=&t=): there is no host to talk to.
    const qs = new URLSearchParams(location.search);
    if (!qs.get("wid")) return null;
    try {
      const mod: any = await import(/* @vite-ignore */ SDK_URL);
      runtime = await mod.AnnaAppRuntime.connect();
      return runtime;
    } catch (e) {
      console.error("[anna] connect failed", e);
      return null;
    }
  })();
  return connecting;
}

export function getRuntime(): AnnaRuntime | null {
  return runtime;
}

/** Normalise SDK errors / `{ok,result}` envelopes into values or HostError. */
export function unwrap<T = any>(res: any): T {
  if (res && typeof res === "object" && typeof res.ok === "boolean" && ("result" in res || "error" in res)) {
    if (res.ok) return res.result as T;
    const err = res.error ?? {};
    throw new HostError(String(err.code ?? "unknown"), String(err.message ?? "host error"), err.details ?? err.data);
  }
  return res as T;
}

export function toHostError(e: unknown): HostError {
  if (e instanceof HostError) return e;
  const anyE = e as any;
  const code = anyE?.code ?? anyE?.data?.code ?? "unknown";
  return new HostError(String(code), String(anyE?.message ?? e), anyE?.data ?? anyE?.details);
}

// ---- Bounded concurrency: the host rate-limits in-flight RPCs per window ----
const MAX_IN_FLIGHT = 3;
let inFlight = 0;
const queue: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (inFlight < MAX_IN_FLIGHT) {
    inFlight++;
    return;
  }
  await new Promise<void>((r) => queue.push(r));
  inFlight++;
}
function release(): void {
  inFlight--;
  const next = queue.shift();
  if (next) next();
}

/** Call `anna.<ns>.<method>(args)` with queueing and error normalisation. */
export async function call<T = any>(ns: string, method: string, args?: unknown, opts?: { timeoutMs?: number }): Promise<T> {
  const anna = runtime ?? (await connect());
  if (!anna) throw new HostError("no_host", "未连接到 Anna（请在 Anna 内打开本应用）");
  const fn = anna[ns]?.[method];
  if (typeof fn !== "function") throw new HostError("not_implemented", `host API ${ns}.${method} 不可用`);
  await acquire();
  try {
    return unwrap<T>(await fn.call(anna[ns], args, opts));
  } catch (e) {
    throw toHostError(e);
  } finally {
    release();
  }
}
