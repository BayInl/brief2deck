// Spike panel (only built with ANNA_DEBUG=1, only listed in debug manifests).
// Each button answers one platform unknown from docs/product-plan.md §10.
// Everything is 0 CU except the buttons marked "CU".
import { render } from "preact";
import { useState } from "preact/hooks";
import { call, connect, getRuntime } from "../sdk/anna";
import { downloadViaBlob, downloadViaFiles, linkViaUploadInline, PPTX_MIME, uploadToFiles } from "../delivery/download";
import "./debug.css";

type Line = { t: string; ok: boolean; title: string; data: unknown };

async function samplePptx(): Promise<Uint8Array> {
  const t0 = performance.now();
  const { default: PptxGenJS } = await import("pptxgenjs"); // dynamic chunk under opaque origin
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  const s1 = pptx.addSlide();
  s1.addText("中文标题：Q3 华东区复盘", { x: 0.6, y: 0.5, w: 12, h: 1, fontSize: 32, fontFace: "Microsoft YaHei", lang: "zh-CN", bold: true });
  s1.addTable(
    [
      [{ text: "月份" }, { text: "营收(万)" }],
      [{ text: "7月" }, { text: "1,200" }],
      [{ text: "8月" }, { text: "1,050" }],
    ],
    { x: 0.6, y: 1.8, w: 6, fontFace: "Microsoft YaHei", fontSize: 14 },
  );
  s1.addChart(pptx.ChartType.bar, [{ name: "营收", labels: ["7月", "8月", "9月"], values: [1200, 1050, 980] }], { x: 7, y: 1.8, w: 5.5, h: 4 });
  s1.addNotes("这是讲稿备注：数字来自 T1。");
  const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  console.log("pptx ms", performance.now() - t0);
  return out;
}

function App() {
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");

  const log = (title: string, ok: boolean, data: unknown) =>
    setLines((ls) => [{ t: new Date().toLocaleTimeString(), ok, title, data }, ...ls]);

  const run = (title: string, fn: () => Promise<unknown>, confirmMsg?: string) => async () => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusy(true);
    try {
      log(title, true, await fn());
    } catch (e) {
      const err = e as { code?: string; message?: string; data?: unknown };
      log(title, false, { code: err.code, message: err.message, data: err.data });
    } finally {
      setBusy(false);
    }
  };

  const tests: [string, () => Promise<unknown>, string?][] = [
    [
      "0 环境 / connect",
      async () => {
        const anna = await connect();
        const pp = (document as unknown as { permissionsPolicy?: { allowsFeature(f: string): boolean } }).permissionsPolicy;
        return {
          connected: !!anna,
          app: anna?.app,
          appId: anna?.appId,
          versionId: anna?.versionId,
          windowUuid: anna?.windowUuid,
          capabilities: anna?.capabilities,
          viewMeta: anna?.viewMeta,
          theme: anna?.theme,
          locale: anna?.locale,
          entryPayload: anna?.entryPayload,
          origin: location.origin,
          href: location.href.replace(/t=[^&]+/, "t=***"),
          features: pp ? Object.fromEntries(["fullscreen", "clipboard-write", "clipboard-read", "downloads"].map((f) => [f, safe(() => pp.allowsFeature(f))])) : "n/a",
          viewport: { w: innerWidth, h: innerHeight },
        };
      },
    ],
    [
      "1 llm.catalog（免费，余额 + 文本模型单价摘要）",
      async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const cat: any = await call("llm", "catalog", {});
        const { models = [], ...rest } = cat ?? {};
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const pick = (m: any) => ({
          name: m.modelName,
          def: m.isPlatformDefault,
          pref: m.isUserPreferred,
          price: m.pricing,
          maxOut: m.capabilities?.maxOutputTokens,
          ctx: m.capabilities?.contextLength,
          thinking: m.capabilities?.thinking,
          structured: m.capabilities?.supportsStructuredOutput,
        });
        const byType: Record<string, number> = {};
        for (const m of models) for (const s of m.serviceTypes ?? []) byType[s] = (byType[s] ?? 0) + 1;
        return {
          rest,
          byType,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          text: models.filter((m: any) => m.serviceTypes?.includes("text")).map(pick),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          imageDefaults: models
            .filter((m: any) => m.serviceTypes?.some((s: string) => s.startsWith("image")) && (m.isPlatformDefault || m.isUserPreferred))
            .map((m: any) => ({ name: m.modelName, def: m.isPlatformDefault, pref: m.isUserPreferred, price: m.pricing })),
        };
      },
    ],
    [
      "2 pptxgenjs 生成（动态 chunk + CSP）",
      async () => {
        const b = await samplePptx();
        return { bytes: b.byteLength };
      },
    ],
    [
      "3A files 上传 + files.download（中文文件名）",
      async () => {
        const b = await samplePptx();
        return downloadViaFiles("spike/test.pptx", b, "测试文件 Q3复盘.pptx");
      },
    ],
    [
      "3a 只上传，打印 put_url host",
      async () => {
        const b = await samplePptx();
        return uploadToFiles("spike/only-upload.pptx", b, PPTX_MIME);
      },
    ],
    [
      "3B Blob + <a download>",
      async () => {
        const b = await samplePptx();
        downloadViaBlob(b, "测试 blob 下载.pptx");
        return "clicked — 观察是否出现下载 / 控制台 sandbox 报错";
      },
    ],
    [
      "3C upload.inline → 链接",
      async () => {
        const b = await samplePptx();
        const url = await linkViaUploadInline(b, "inline-test.pptx");
        setLink(url);
        return { host: new URL(url).host };
      },
    ],
    [
      "4 window.open / print / clipboard",
      async () => {
        const r: Record<string, unknown> = {};
        r.open = safe(() => String(window.open("about:blank", "_blank")));
        r.clipboard = await navigator.clipboard?.writeText("spike").then(() => "ok", (e: Error) => "err: " + e.message);
        r.print = safe(() => (window.print(), "called"));
        return r;
      },
    ],
    [
      "5 storage 60KB / 256KB / 并发 20",
      async () => {
        const r: Record<string, unknown> = {};
        for (const kb of [60, 256]) {
          r[`set_${kb}KB`] = await call("storage", "set", { key: `spike/big${kb}`, value: "x".repeat(kb * 1024) }).then(
            () => "ok",
            (e) => `${e.code}: ${e.message}`,
          );
        }
        const anna = getRuntime();
        const res = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => anna.storage.get({ key: `spike/none${i}` })));
        r.concurrent = res.map((x) => (x.status === "fulfilled" ? "ok" : (x.reason?.code ?? String(x.reason)))).join(",");
        await call("storage", "delete", { key: "spike/big60" }).catch(() => 0);
        await call("storage", "delete", { key: "spike/big256" }).catch(() => 0);
        return r;
      },
    ],
    [
      "6 fetch 自身 bundle 文件",
      async () => {
        const r = await fetch("./index.html").then((x) => `HTTP ${x.status}`, (e) => "blocked: " + String(e));
        return r;
      },
    ],
    [
      "7 files.list + 清理 spike/",
      async () => {
        const l = await call<{ items: { path: string }[] }>("files", "list", { prefix: "spike/" });
        for (const it of l.items ?? []) await call("files", "delete", { path: it.path }).catch(() => 0);
        return { deleted: (l.items ?? []).map((i) => i.path) };
      },
    ],
    // ---- [CU] pricing calibration. No window.confirm: modals are blocked in the sandbox. ----
    ["8a [CU] complete · 不指定模型（默认路由）", () => calibrateComplete(undefined)],
    ["8b [CU] complete · hint qwen3.8-flash", () => calibrateComplete("qwen3.8-flash")],
    ["8c [CU] complete · hint minimax-m3", () => calibrateComplete("minimax-m3")],
    ["9 [CU] stream · hint qwen3.8-flash（maxTokens 300，故意截断）", () => calibrateStream("qwen3.8-flash", 300)],
  ];

  return (
    <div class="spike">
      <h1>Brief2Deck · Spike</h1>
      <div class="btns">
        {tests.map(([t, fn, c]) => (
          <button disabled={busy} onClick={run(t, fn, c)}>
            {t}
          </button>
        ))}
        <button onClick={() => navigator.clipboard?.writeText(JSON.stringify(lines, null, 2))}>复制全部结果</button>
      </div>
      {link && (
        <p>
          inline 链接（手动复制）：<input readOnly value={link} onFocus={(e) => (e.target as HTMLInputElement).select()} />
        </p>
      )}
      <textarea readOnly class="dump" value={JSON.stringify(lines, null, 2)} />
      {lines.map((l) => (
        <pre class={l.ok ? "ok" : "bad"}>
          [{l.t}] {l.ok ? "✓" : "✗"} {l.title}
          {"\n"}
          {JSON.stringify(l.data, null, 2)}
        </pre>
      ))}
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function balance(): Promise<number | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cat: any = await call("llm", "catalog", {}).catch(() => null);
  return cat?.quota?.remainingCU ?? null;
}

const prefs = (hint?: string) => (hint ? { modelPreferences: { hints: [{ name: hint }] } } : {});

/** One tiny llm.complete; reports the actually-routed model and the CU it cost. */
async function calibrateComplete(hint?: string) {
  const before = await balance();
  const t0 = performance.now();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r: any = await call("llm", "complete", {
    messages: [{ role: "user", content: { type: "text", text: "只回复两个字：收到" } }],
    maxTokens: 20,
    thinking: false,
    ...prefs(hint),
  });
  const ms = Math.round(performance.now() - t0);
  const after = await balance();
  return {
    hint: hint ?? null,
    model: r?.model,
    text: r?.content?.text,
    stopReason: r?.stopReason,
    usage: r?.usage,
    quotaConsumed: r?._meta?.quotaConsumed,
    provider: r?._meta?.provider,
    maxTokens: r?._meta?.maxTokens,
    thinking: r?._meta?.thinking ? { effective: r._meta.thinking.effective, reason: r._meta.thinking.reason } : null,
    ms,
    balance: { before, after },
  };
}

/** One llm.stream truncated at maxTokens; reports frame kinds, speed, terminal frame and cost. */
async function calibrateStream(hint: string | undefined, maxTokens: number) {
  const anna = getRuntime();
  const before = await balance();
  const t0 = performance.now();
  let first = 0;
  let frames = 0;
  let text = "";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let terminal: any = null;
  const kinds: Record<string, number> = {};
  for await (const f of anna.llm.stream({
    messages: [{ role: "user", content: { type: "text", text: "用中文写一篇关于城市骑行的长文，至少 3000 字，分很多小节。" } }],
    maxTokens,
    thinking: false,
    ...prefs(hint),
  })) {
    frames++;
    kinds[f.event] = (kinds[f.event] ?? 0) + 1;
    if (!first) first = performance.now() - t0;
    if (f.event === "model_token") text += f.text ?? "";
    else terminal = f;
  }
  const totalMs = Math.round(performance.now() - t0);
  const after = await balance();
  return {
    hint: hint ?? null,
    firstFrameMs: Math.round(first),
    totalMs,
    frames,
    kinds,
    chars: text.length,
    head: text.slice(0, 60),
    terminal: terminal && {
      event: terminal.event,
      model: terminal.model,
      stopReason: terminal.stopReason,
      usage: terminal.usage,
      quotaConsumed: terminal._meta?.quotaConsumed,
      maxTokens: terminal._meta?.maxTokens,
      thinking: terminal._meta?.thinking ? { effective: terminal._meta.thinking.effective, reason: terminal._meta.thinking.reason } : null,
      textOmitted: terminal._meta?.textOmitted,
    },
    balance: { before, after },
  };
}

function safe<T>(fn: () => T): T | string {
  try {
    return fn();
  } catch (e) {
    return "throws: " + String(e);
  }
}

connect().finally(() => render(<App />, document.getElementById("root")!));
