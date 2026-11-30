import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { call, connect } from "./sdk/anna";

function App() {
  const [status, setStatus] = useState("连接中…");
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    connect().then(async (anna) => {
      if (!anna) {
        setStatus("独立预览模式（未连接 Anna）");
        return;
      }
      setStatus(`已连接 · app ${anna.app?.id ?? anna.appId}`);
      await call("window", "set_title", { title: "汇报成稿 Brief2Deck" }).catch(() => 0);
      const cat = await call<{ quota?: { remainingCU?: number } }>("llm", "catalog", {}).catch(() => null);
      if (cat?.quota?.remainingCU != null) setBalance(cat.quota.remainingCU);
    });
  }, []);

  return (
    <main style={{ font: '14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif', padding: 24 }}>
      <h1 style={{ fontSize: 20 }}>汇报成稿 Brief2Deck</h1>
      <p>{status}</p>
      {balance != null && <p>余额 {balance} CU</p>}
      {__ANNA_DEBUG__ && (
        <p>
          <button onClick={() => call("window", "open_view", { view: "debug" }).catch((e) => setStatus(`open_view 失败：${e.code} ${e.message}`))}>
            打开 Spike 面板（仅调试构建）
          </button>
        </p>
      )}
    </main>
  );
}

render(<App />, document.getElementById("root")!);
