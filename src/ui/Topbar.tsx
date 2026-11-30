import { Fragment, type ComponentChildren } from "preact";
import { balance, connected, spent } from "./state";

const STEPS = ["材料", "故事线", "成稿"];
const NUM = ["壹", "贰", "叁"];

export function Topbar({ step, children }: { step: 1 | 2 | 3; children?: ComponentChildren }) {
  return (
    <header class="topbar">
      <div class="brand">
        <div class="seal" aria-hidden="true">
          汇
        </div>
        <div class="wordmark">
          <b>汇报成稿</b>
          <span>Brief2Deck</span>
        </div>
      </div>
      <nav class="steps" aria-label="步骤">
        {STEPS.map((s, i) => (
          <Fragment key={s}>
            {i > 0 && <span class="dash" />}
            <div class={`step${i + 1 === step ? " on" : i + 1 < step ? " done" : ""}`} aria-current={i + 1 === step ? "step" : undefined}>
              <i>{i + 1 < step ? "✓" : NUM[i]}</i>
              {s}
            </div>
          </Fragment>
        ))}
      </nav>
      <div class="top-right">
        {children}
        <div class="meter" title={connected.value === false ? "未连接 Anna：独立预览模式" : "余额来自 llm.catalog（免费查询）"}>
          <span class="coin" />
          <span class="lbl">余额</span> <b>{balance.value != null ? balance.value : connected.value === false ? "—" : "…"}</b> CU
          <span class="sep" />
          <span class="lbl">本份</span> <b class="spent">{Math.round(spent.value * 100) / 100}</b>
        </div>
      </div>
    </header>
  );
}
