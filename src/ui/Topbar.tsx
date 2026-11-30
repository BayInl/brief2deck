import { Fragment, type ComponentChildren } from "preact";
import { balance, connected, spent } from "./state";

const STEPS = ["材料", "故事线", "成稿"];
const NUM = ["壹", "贰", "叁"];

export interface TopbarProps {
  step: 1 | 2 | 3;
  /** Steps the user may jump back to. */
  reachable?: (1 | 2 | 3)[];
  onStep?: (s: 1 | 2 | 3) => void;
  onLibrary?: () => void;
  libraryCount?: number;
  children?: ComponentChildren;
}

export function Topbar({ step, reachable = [], onStep, onLibrary, libraryCount, children }: TopbarProps) {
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
        {STEPS.map((s, i) => {
          const n = (i + 1) as 1 | 2 | 3;
          const can = n !== step && reachable.includes(n);
          return (
            <Fragment key={s}>
              {i > 0 && <span class="dash" />}
              <div
                class={`step${n === step ? " on" : n < step ? " done" : ""}${can ? " link" : ""}`}
                aria-current={n === step ? "step" : undefined}
                role={can ? "button" : undefined}
                tabIndex={can ? 0 : undefined}
                onClick={can ? () => onStep?.(n) : undefined}
                onKeyDown={can ? (e) => e.key === "Enter" && onStep?.(n) : undefined}
              >
                <i>{n < step ? "✓" : NUM[i]}</i>
                {s}
              </div>
            </Fragment>
          );
        })}
      </nav>
      <div class="top-right">
        {children}
        {onLibrary && (
          <button class="btn ghost sm" onClick={onLibrary}>
            我的稿件{libraryCount ? ` · ${libraryCount}` : ""}
          </button>
        )}
        <div class="meter" title={connected.value === false ? "未连接 Anna：离线演示模式" : "余额来自 llm.catalog（免费查询）；本份 = 这份稿件已花费的额度"}>
          <span class="coin" />
          <span class="lbl">余额</span> <b>{balance.value != null ? balance.value : connected.value === false ? "—" : "…"}</b> CU
          <span class="sep" />
          <span class="lbl">本份</span> <b class="spent">{Math.round(spent.value * 100) / 100}</b>
        </div>
      </div>
    </header>
  );
}
