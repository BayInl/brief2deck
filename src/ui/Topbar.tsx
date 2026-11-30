import { Fragment, type ComponentChildren } from "preact";
import { useCallback, useState } from "preact/hooks";
import { balance, connected, spent } from "./state";
import { fmtSpent } from "./logic";
import { BillPopover } from "./Bill";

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
  const [billOpen, setBillOpen] = useState(false);
  const closeBill = useCallback(() => setBillOpen(false), []);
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
        <div class="meter-wrap">
          <button
            class="meter"
            aria-haspopup="dialog"
            aria-expanded={billOpen}
            title={connected.value === false ? "未连接 Anna：离线演示模式 · 点击查看本份花费明细" : "点击查看本份稿件的花费明细"}
            onClick={() => setBillOpen(!billOpen)}
          >
            <span class="coin" />
            <span class="lbl">余额</span> <b>{balance.value != null ? balance.value : connected.value === false ? "—" : "…"}</b> CU
            <span class="sep" />
            <span class="lbl-k">本份</span> <b class="spent">{fmtSpent(spent.value)}</b> CU
          </button>
          {billOpen && <BillPopover onClose={closeBill} />}
        </div>
      </div>
    </header>
  );
}
