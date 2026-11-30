// Slide templates for the design mockups. Mirrors the production deck model:
// a fixed 1280×720 canvas, one semantic layout per slide, theme via class.
// Usage: <div class="frame" data-slide="chart" data-theme="biz" data-proof></div>
(function () {
  const DECK = { title: "华东区 Q3 销售复盘", org: "销售运营部", date: "2026.10" };
  const foot = (n) => `<div class="s-foot"><span>${DECK.title}</span><span><b>${String(n).padStart(2, "0")}</b> / 08</span></div>`;
  const src = (id) => `<span class="src${id.startsWith("T") ? " t" : ""}">${id}</span>`;

  const T = {
    cover: () => `
      <div class="cv-art"><span style="width:520px;height:520px;left:180px;top:120px"></span><span style="width:760px;height:760px;left:60px;top:0"></span><span style="width:300px;height:300px;left:290px;top:230px;background:rgba(31,95,209,.35);border:0"></span></div>
      <div class="cv-kicker">Q3 REVIEW · 季度复盘</div>
      <h1 class="cv-title">${DECK.title}</h1>
      <div class="cv-sub">营收同比增长 <b class="num v">18%</b>，但 9 月增速放缓；Q4 需要补齐渠道短板</div>
      <div class="cv-meta"><span>${DECK.org}</span><span>${DECK.date}</span></div>
      <div class="cv-vert">结论先行 · 数据可溯</div>
      <div class="cv-seal"><span>汇</span><span>报</span><span>成</span><span>稿</span></div>`,

    bullets: () => `
      <h2 class="s-title">Q3 三个关键结论</h2>
      <div class="body"><div class="pts">
        <div class="pt"><div class="n">1</div><h3>营收 <b class="num v">3,450</b> 万，完成年度目标 <b class="num d">76%</b>${src("T1")}</h3><p>7–9 月均超 1,000 万，季度目标基本达成</p></div>
        <div class="pt"><div class="n">2</div><h3>新客贡献 <b class="num d">42%</b>，老客复购下滑${src("S3")}</h3><p>新签客户集中在上海、杭州两地，老客续约率需关注</p></div>
        <div class="pt"><div class="n">3</div><h3>9 月环比下降 <b class="num d">7.7%</b>，渠道库存偏高${src("S5")}</h3><p>经销商备货过多，促销节奏需要与库存联动</p></div>
      </div></div>${foot(2)}`,

    chart: () => {
      // T1: 7月 1200 · 8月 1170 · 9月 1080 · 月目标 1150 (scale max 1400 → 400px)
      const bars = [["7月", 1200, "1,200"], ["8月", 1170, "1,170"], ["9月", 1080, "1,080"]];
      const H = 360, base = 400, max = 1400, bw = 116, x0 = 100, gap = 84;
      const y = (v) => base - (v / max) * H;
      const grid = [0, 350, 700, 1050, 1400].map((v) => `<line x1="56" x2="620" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="44" y="${y(v) + 6}" text-anchor="end">${v.toLocaleString()}</text>`).join("");
      const rects = bars.map(([m, v, label], i) => {
        const x = x0 + i * (bw + gap), hl = i === 2;
        return `<rect class="${hl ? "bar-h" : "bar-m"}" x="${x}" y="${y(v)}" width="${bw}" height="${base - y(v)}" rx="6"/>
          <text class="val" x="${x + bw / 2}" y="${y(v) - 14}" text-anchor="middle">${label}</text>
          <text class="ax" x="${x + bw / 2}" y="${base + 34}" text-anchor="middle">${m}</text>`;
      }).join("");
      return `
      <h2 class="s-title">7–9 月营收逐月回落，9 月低于目标</h2>
      <div class="body"><div class="wrap">
        <svg viewBox="0 0 660 440" preserveAspectRatio="xMinYMid meet"><g class="grid">${grid}</g>${rects}
          <line class="target" x1="56" x2="620" y1="${y(1150)}" y2="${y(1150)}"/></svg>
        <div class="take"><div class="k">9 月 vs 目标</div><div class="v"><b class="num d">−6.1%</b></div><p>单位：万元。数据来自你粘贴的「月度营收表」${src("T1")}</p><div class="legend"><i></i>月目标 1,150 万</div></div>
      </div></div>${foot(3)}`;
    },

    stats: () => `
      <h2 class="s-title">新客成为增长主力</h2>
      <div class="body"><div class="grid3">
        <div class="st"><div class="big"><b class="num d">42</b><small>%</small></div><div class="lb">新客营收占比${src("T1")}</div><div class="cap">由新客营收 1,450 万 ÷ 总营收 3,450 万推算</div></div>
        <div class="st"><div class="big"><b class="num v">1,286</b></div><div class="lb">Q3 新签客户${src("S3")}</div><div class="cap">上海、杭州合计占 61%</div></div>
        <div class="st"><div class="big placeholder"><b class="num u">[待补充]</b></div><div class="lb">老客续约率</div><div class="cap">材料中未提供，请补充后再汇报</div></div>
      </div></div>${foot(4)}`,

    compare: () => `
      <h2 class="s-title">线上渠道增长快，经销商渠道压库存</h2>
      <div class="body"><div class="cols">
        <div class="col"><h3>线上直营 <em>+31%</em></h3><ul><li>小程序复购带动客单价提升</li><li>投放 ROI 稳定在 3.2 以上</li><li>履约时效 48 小时内达 92%</li></ul></div>
        <div class="vs">VS</div>
        <div class="col"><h3>经销商 <em>−4%</em></h3><ul><li>9 月渠道库存约 1.8 个月</li><li>促销返利占营收 6.5%</li><li>二线城市覆盖仍有空白</li></ul></div>
      </div></div>${foot(5)}`,

    table: () => {
      const rows = [["上海", "1,320", 104, true], ["杭州", "860", 92], ["苏州", "630", 88], ["南京", "640", 81]];
      return `
      <h2 class="s-title">重点城市：上海超额，南京缺口最大</h2>
      <div class="body"><table><thead><tr><th>城市</th><th class="num">营收（万）</th><th>目标完成率</th></tr></thead><tbody>
        ${rows.map(([c, v, p, hl]) => `<tr class="${hl ? "hl" : ""}"><td>${c}</td><td class="num"><b class="num v">${v}</b></td><td><span class="bar" style="width:${p * 2.6}px"></span><b class="num v">${p}%</b></td></tr>`).join("")}
      </tbody></table></div>${foot(6)}`;
    },

    closing: () => `<div class="cl"><h2>谢谢</h2><p>Q&amp;A · ${DECK.org}</p></div>`,
  };
  const LAYOUT = { cover: "l-cover", bullets: "l-bullets", chart: "l-chart", stats: "l-stats", compare: "l-compare", table: "l-table", closing: "l-closing" };

  function render(frame) {
    const kind = frame.dataset.slide, theme = frame.dataset.theme || "biz";
    frame.innerHTML = `<div class="slide t-${theme} ${LAYOUT[kind]}${frame.hasAttribute("data-proof") ? " proof" : ""}">${T[kind]()}</div>`;
  }
  function fit() {
    document.querySelectorAll(".frame").forEach((f) => {
      const s = f.clientWidth / 1280;
      f.style.setProperty("--s", s);
      f.style.height = 720 * s + "px";
    });
  }
  window.Slides = { render, fit, renderAll() { document.querySelectorAll(".frame[data-slide]").forEach(render); fit(); } };
  addEventListener("DOMContentLoaded", () => {
    window.Slides.renderAll();
    new ResizeObserver(fit).observe(document.body);
  });
})();
