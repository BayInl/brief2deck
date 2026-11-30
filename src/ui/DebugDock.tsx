// Debug builds only: raw LLM outputs of the last calls, for prompt tuning on staging.
import { useState } from "preact/hooks";
import { debugLog, forcedModel } from "./services";
import { MODEL_CHAIN } from "../ai/models";

export function DebugDock() {
  const [open, setOpen] = useState(false);
  const log = debugLog.value;
  return (
    <div class="debug-dock">
      <button class="btn sm" onClick={() => setOpen(!open)}>
        调试 · 原始输出 {log.length}
      </button>
      {open && (
        <div class="debug-panel scroll">
          <label>
            强制模型：
            <select aria-label="强制模型" value={forcedModel.value ?? ""} onChange={(e) => (forcedModel.value = (e.target as HTMLSelectElement).value === "" ? null : Number((e.target as HTMLSelectElement).value))}>
              <option value="">自动（回退链）</option>
              {MODEL_CHAIN.map((m, i) => (
                <option key={m.hint} value={i}>
                  {m.hint}
                </option>
              ))}
            </select>
          </label>
          {log.map((e, i) => (
            <details key={i} open={i === 0}>
              <summary>
                {e.purpose} · {e.model} · {e.cost} CU · in {e.inputTokens ?? "?"} / out {e.outputTokens ?? "?"} · {e.stopReason}
              </summary>
              <textarea readOnly class="debug-raw" aria-label={`raw-${e.purpose}-${i}`} value={e.text} />
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
