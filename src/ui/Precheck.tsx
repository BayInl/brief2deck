// Download precheck modal: material gaps, overflowing text, unresolved fact-check findings.
import { useEffect } from "preact/hooks";
import type { PageCount, PrecheckResult } from "./logic";

export interface PrecheckProps {
  result: PrecheckResult;
  onJump: (index: number) => void;
  onDownload: () => void;
  onCancel: () => void;
}

function Group({ title, hint, pages, unit, onJump }: { title: string; hint: string; pages: PageCount[]; unit: (c: number) => string; onJump: (i: number) => void }) {
  if (!pages.length) return null;
  return (
    <div class="pc-group">
      <div class="pc-h">
        <b>{title}</b>
        <span class="muted">{hint}</span>
      </div>
      <ul>
        {pages.map((p) => (
          <li key={p.index}>
            <span>
              第 {p.index + 1} 页 · {unit(p.count)}
            </span>
            <button class="link-btn" onClick={() => onJump(p.index)}>
              跳到第 {p.index + 1} 页
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Precheck({ result, onJump, onDownload, onCancel }: PrecheckProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const { total } = result;
  const parts = [total.gaps && `${total.gaps} 处待补充`, total.overflow && `${total.overflow} 页文字过长`, total.issues && `${total.issues} 处待核实`].filter(Boolean);
  return (
    <>
      <div class="modal-back" onClick={onCancel} />
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="pc-title">
        <h3 id="pc-title">下载前检查</h3>
        <p class="pc-sum">还有 {parts.join("、")}。可以先改好再下载，也可以直接下载后在 PowerPoint 里改。</p>
        <div class="pc-body scroll">
          <Group title="待补数据" hint="材料里没有的数字或事实，PPT 里会黄底高亮" pages={result.gaps} unit={(c) => `${c} 处`} onJump={onJump} />
          <Group title="文字过长" hint="缩到最小字号仍放不下，导出后会溢出文本框" pages={result.overflow} unit={(c) => `${c} 个文本框`} onJump={onJump} />
          <Group title="AI 核验待处理" hint="与材料不符或依据不足的说法" pages={result.issues} unit={(c) => `${c} 处`} onJump={onJump} />
        </div>
        <div class="modal-f">
          <button class="btn ghost" onClick={onCancel}>
            返回修改
          </button>
          <button class="btn" onClick={onDownload}>
            仍然下载
          </button>
        </div>
      </div>
    </>
  );
}
