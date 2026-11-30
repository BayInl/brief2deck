// Bill popover (opened from the balance pill): what this deck has cost, call by call.
import { useLayoutEffect, useRef } from "preact/hooks";
import { balance, bill, connected, spent } from "./state";
import { fmtSpent, purposeLabel } from "./logic";
import { modelByName } from "../ai/models";

const modelLabel = (m: string) => (m === "mock" ? "离线模拟" : (modelByName(m)?.label ?? m));
const time = (at: number) => new Date(at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });

export function BillPopover({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current && !ref.current.contains(t) && !(t as Element).closest?.(".meter")) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const b = bill.value;
  const offline = connected.value === false;
  return (
    <div class="bill" ref={ref} role="dialog" aria-label="本份稿件的花费">
      <div class="bill-h">
        <b>本份稿件的花费</b>
        <span class="bill-total">
          {fmtSpent(spent.value)} <small>CU</small>
        </span>
      </div>
      {b.kind === "sample" ? (
        <p class="bill-note">这是内置示例稿件，没有调用 AI，不花额度。</p>
      ) : b.entries.length === 0 && b.kind === "live" ? (
        <p class="bill-note">还没有调用 AI。生成故事线、成稿、核验和重写时会在这里逐笔列出。</p>
      ) : (
        <div class="bill-list-wrap scroll">
        <table class="bill-list">
          <tbody>
            {b.kind === "saved" && (
              <tr>
                <td>此前累计</td>
                <td class="muted">重新打开的稿件只保存了总额</td>
                <td class="num">{b.base.toFixed(2)}</td>
              </tr>
            )}
            {b.entries.map((e, k) => (
              <tr key={k}>
                <td>
                  {purposeLabel(e.purpose)} <small class="muted">{time(e.at)}</small>
                </td>
                <td class="muted">{modelLabel(e.model)}</td>
                <td class="num">{e.cost.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
      <p class="bill-free">换版式、导出、示例稿件不花额度。{offline ? "离线演示模式下 AI 为模拟内容，不花额度。" : ""}</p>
      <div class="bill-f">
        <span>账户余额</span>
        <b>{balance.value != null ? `${balance.value} CU` : offline ? "—（未连接 Anna）" : "查询中…"}</b>
      </div>
    </div>
  );
}
