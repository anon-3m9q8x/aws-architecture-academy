// 資格問題演習の解説を補強する: 判断軸の一文・要件ごとの比較表・選択肢ごとの構成図(SVG)・おさらいの問いかけ。
// データは data/qx/<試験コード>.json(形式は data/qx/README.md、検査は tools/check-qx.mjs)。試験ごとに必要なときだけ読み込む。
// 補強データが無い問題は、既存のデータ(決め手の記述・まずい度の理由)から比較表を作り、構成図は文章から自動で作る(qdiagram.js)。
import { byId } from "./services.js";
import { rateData } from "./choice-rate.js?v=20261222pooltab";
import { diagramOn, scenarioDiagram, autoGraph, mainPurpose } from "./qdiagram.js?v=20261225onepage";

const VER = "20261222pooltab";
const cache = new Map();
const poolCache = new Map();
const POOL_LIVE = new Set(["SAA-C03", "SAP-C03", "SOA-C03", "AIP-C01", "SCS-C03"]);
const codeOf = (qid) => qid.split("-").slice(0, 2).join("-");
// 追加問題(data/pool の保管問題。ID の末尾が S/A/X + 3 桁)か
const isPoolQ = (qid) => POOL_LIVE.has(codeOf(qid)) && /-[SAX]\d{3}$/.test(qid);
const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
// 補強データ(<試験>.json)と、不正解解説の 4 段落型・複数選択の分担(<試験>.exp.json)をまとめて読む
function loadQx(qid) {
  const code = codeOf(qid);
  if (!/^[A-Z]{3}-C\d\d$/.test(code)) return Promise.resolve([null, null]);
  // 保管問題(ID が S/A/X で始まる。tools/build-pool-qx.mjs)は data/qx/pool/ を必要なときだけ読む
  if (isPoolQ(qid)) {
    if (!poolCache.has(code)) poolCache.set(code, Promise.all([getJson(`data/qx/pool/${code}.json?v=${VER}`), getJson(`data/qx/pool/${code}.exp.json?v=${VER}`)]));
    return poolCache.get(code).then(([d, e]) => {
      if (d[qid]) return [d[qid], e[qid] || null];
      // 「追加問題」タブの問題は別ファイル(data/pool-web)
      const rest = code + ".rest";
      if (!poolCache.has(rest)) poolCache.set(rest, Promise.all([getJson(`data/pool-web/${code}.qx.json?v=${VER}`), getJson(`data/pool-web/${code}.exp.json?v=${VER}`)]));
      return poolCache.get(rest).then(([x, w]) => [x[qid] || null, w[qid] || null]);
    });
  }
  if (!cache.has(code)) cache.set(code, Promise.all([getJson(`data/qx/${code}.json?v=${VER}`), getJson(`data/qx/${code}.exp.json?v=${VER}`)]));
  return cache.get(code).then(([d, e]) => [d[qid] || null, e[qid] || null]);
}
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
};

/* ---------- 比較表 ---------- */
function rowHead(q, i, label, L, sel) {
  const th = el("th", "qx-ch");
  th.scope = "row";
  th.append(el("span", "qx-mark", q.choices[i].correct ? "✅" : "❌"), el("b", "", String(L[i])), document.createTextNode(" " + label));
  if (sel.has(i)) th.append(el("small", "", "あなたの回答"));
  return th;
}
function table(q, x, order, L, sel, role) {
  const wrap = el("div", "qx-table-wrap");
  const t = el("table", "qx-table");
  const hr = el("tr");
  hr.append(el("th", "", "選択肢"));
  if (role) hr.append(el("th", "qx-role", role.head));
  hr.append(...x.reqs.map((r) => el("th", "", r)));
  const thead = el("thead");
  thead.append(hr);
  const tb = el("tbody");
  order.forEach((i) => {
    const c = x.choices[i];
    const tr = el("tr", q.choices[i].correct ? "is-correct" : sel.has(i) ? "is-chosen" : "");
    tr.append(rowHead(q, i, c.label, L, sel));
    // 複数選択: 正解どうしが何を分担するかの列(不正解は「該当なし」「不足」)
    if (role) tr.append(el("td", `qx-role ${q.choices[i].correct ? "ok" : "na"}`, role.cells[i]));
    c.cells.forEach((cell, k) => {
      // 「指摘なし」= 解説に評価が無い要件、「別の正解で対応」= 複数選択でほかの正解が受け持つ要件 → ○× を付けない
      const na = /指摘なし|言及なし|記載なし|対象外|別の正解|もう一方で対応|で補う|扱わない|触れていない/.test(cell);
      const td = el("td", na ? "na" : c.ok[k] ? "ok" : "ng");
      td.append(el("i", "", na ? "—" : c.ok[k] ? "○" : "×"), document.createTextNode(" " + cell));
      tr.append(td);
    });
    tb.append(tr);
  });
  t.append(thead, tb);
  wrap.append(t);
  return wrap;
}
/** 補強データが無い問題: 決め手の記述と、まずい度の理由から作る表 */
function autoTable(q, order, L, sel, rates, role) {
  const wrap = el("div", "qx-table-wrap");
  const t = el("table", "qx-table qx-auto");
  const thead = el("thead"), hr = el("tr");
  hr.append(el("th", "", "選択肢"));
  if (role) hr.append(el("th", "qx-role", role.head));
  hr.append(el("th", "", "決め手になる記述"), el("th", "", "判定の理由"));
  thead.append(hr);
  const tb = el("tbody");
  order.forEach((i) => {
    const c = q.choices[i];
    const tr = el("tr", c.correct ? "is-correct" : sel.has(i) ? "is-chosen" : "");
    const short = c.text.length > 26 ? c.text.slice(0, 26) + "…" : c.text;
    tr.append(rowHead(q, i, short, L, sel));
    if (role) tr.append(el("td", `qx-role ${c.correct ? "ok" : "na"}`, role.cells[i]));
    const mk = el("td", c.correct ? "ok" : "ng");
    if (c.correct) {
      mk.textContent = q.selectCount > 1 ? "正解の組み合わせの一部" : "すべての要件を満たす";
    } else {
      mk.textContent = c.marks?.length ? c.marks.map((m) => `「${m}」`).join(" ") : "—";
    }
    const why = el("td", c.correct ? "ok" : "ng");
    why.textContent = c.correct ? "○ 正解" : `× ${c.explanation || rates?.[i]?.[1] || "要件を満たさない"}`;
    tr.append(mk, why);
    tb.append(tr);
  });
  t.append(thead, tb);
  wrap.append(t);
  return wrap;
}

/* ---------- 選択肢ごとの構成図(SVG) ---------- */
const NW = 124, NH = 62, GX = 74, ROW = 132, PAD = 14;
function layout(c) {
  const ids = c.nodes.map((n) => n.id);
  const layer = new Map(ids.map((id) => [id, 0]));
  // 左 → 右に並べる: 矢印の先を 1 列右へ(循環していても止まるよう回数を限る)
  for (let pass = 0; pass < ids.length; pass++) {
    let moved = false;
    for (const e of c.edges) {
      if (!layer.has(e.from) || !layer.has(e.to)) continue;
      if (layer.get(e.to) < layer.get(e.from) + 1 && layer.get(e.from) + 1 < ids.length) {
        layer.set(e.to, layer.get(e.from) + 1);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const cols = [];
  for (const id of ids) (cols[layer.get(id)] ||= []).push(id);
  const used = cols.filter(Boolean);
  const rows = Math.max(...used.map((col) => col.length));
  const pos = new Map();
  used.forEach((col, ci) => {
    const off = ((rows - col.length) * ROW) / 2;
    col.forEach((id, ri) => pos.set(id, { x: PAD + ci * (NW + GX), y: PAD + 8 + off + ri * ROW }));
  });
  return { pos, w: PAD * 2 + used.length * NW + (used.length - 1) * GX, h: PAD * 2 + rows * ROW };
}
export function svgDiagram(c, correct) {
  const { pos, w, h } = layout(c);
  const fig = el("div", `qx-fig ${correct ? "is-correct" : "is-wrong"}`);
  const s = svg("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", class: "qx-svg" });
  s.setAttribute("aria-label", `構成図: ${c.label}。${c.callouts.map((k) => k.text).join("、")}`);
  const defs = svg("defs");
  const mk = (id, color) => {
    const m = svg("marker", { id, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    m.append(svg("path", { d: "M0 0L10 5L0 10z", fill: color }));
    return m;
  };
  const uid = Math.random().toString(36).slice(2, 8);
  defs.append(mk(`a-${uid}`, "#22302b"), mk(`d-${uid}`, "#9aa5a0"));
  s.append(defs);
  const crossed = new Set(c.cross || []);
  // 矢印
  c.edges.forEach((e) => {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) return;
    const fwd = b.x > a.x;
    const x1 = fwd ? a.x + NW : a.x + NW / 2, y1 = fwd ? a.y + NH / 2 : a.y + (b.y > a.y ? NH : 0);
    const x2 = fwd ? b.x - 3 : b.x + NW / 2, y2 = fwd ? b.y + NH / 2 : b.y + (b.y > a.y ? -3 : NH + 3);
    const dashed = e.style === "dashed";
    s.append(svg("line", { x1, y1, x2, y2, stroke: dashed ? "#9aa5a0" : "#22302b", "stroke-width": 2, "stroke-dasharray": dashed ? "6 5" : "", "marker-end": `url(#${dashed ? "d" : "a"}-${uid})` }));
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    if (e.label) {
      const tw = [...e.label].length * 11 + 8;
      s.append(svg("rect", { x: mx - tw / 2, y: my - 20, width: tw, height: 16, rx: 3, fill: "#fffdf6" }));
      s.append(svg("text", { x: mx, y: my - 8, "text-anchor": "middle", "font-size": 11, "font-weight": 700, fill: dashed ? "#6b7772" : "#22302b" }, e.label));
    }
    if (crossed.has(`${e.from}>${e.to}`)) s.append(svg("text", { x: mx, y: my + 9, "text-anchor": "middle", "font-size": 26, "font-weight": 900, fill: "#e5484d" }, "×"));
  });
  // ノードと吹き出し
  c.nodes.forEach((n) => {
    const p = pos.get(n.id);
    if (!p) return;
    const sv = n.svc && byId.get(n.svc);
    const fo = svg("foreignObject", { x: p.x, y: p.y, width: NW, height: NH });
    const box = el("div", `qx-node${crossed.has(n.id) ? " crossed" : ""}`);
    box.append(el("span", `svc-glyph c-${sv ? sv.color : "gray"}${sv && sv.abbr.length > 3 ? " long" : ""}`, sv ? sv.abbr : "□"), el("span", "qx-node-l", n.label));
    if (sv) box.title = `${sv.full || sv.name}：${sv.purpose || ""}`;
    fo.append(box);
    s.append(fo);
    if (crossed.has(n.id)) s.append(svg("text", { x: p.x + NW - 6, y: p.y + 12, "text-anchor": "middle", "font-size": 28, "font-weight": 900, fill: "#e5484d" }, "×"));
    c.callouts.filter((k) => k.at === n.id).forEach((k, j) => {
      const cw = Math.max(NW, [...k.text].reduce((a, ch) => a + (ch.charCodeAt(0) < 128 ? 7 : 12.5), 0) + 40);
      const cf = svg("foreignObject", { x: Math.max(2, Math.min(w - cw - 2, p.x + NW / 2 - cw / 2)), y: p.y + NH + 5 + j * 28, width: cw, height: 26 });
      cf.append(el("div", `qx-call ${k.tone}`, `${k.tone === "ok" ? "✓" : "✕"} ${k.text}`));
      s.append(cf);
    });
  });
  fig.append(s);
  return fig;
}

/* ---------- 解説への組み込み ---------- */
/** top: 選択肢一覧の上 / slots: [[選択肢番号, 要素]] / end: 一覧の下 */
export function fillQx(q, { top, slots, end, order, labels, sel }) {
  Promise.all([loadQx(q.id), rateData(q.id)]).then(([[x, e], rates]) => {
    if (e) slots.forEach(([i, , why]) => why && fillExp(q, e, i, why));
    const role = e?.role?.cells?.length === q.choices.length ? e.role : null;
    if (x && Array.isArray(x.choices) && x.choices.length === q.choices.length) {
      const ax = el("p", "qx-axis");
      ax.append(el("b", "", "判断軸"), document.createTextNode(x.axis));
      top.append(ax, table(q, x, order, labels, sel, role));
      // 追加問題は構成図 OFF のときも、補強データのある選択肢ごとに構成図を出す
      if (diagramOn() || isPoolQ(q.id)) slots.forEach(([i, slot]) => x.choices[i] && slot.append(svgDiagram(x.choices[i], q.choices[i].correct)));
      if (x.review?.length) {
        const rv = el("div", "qx-review");
        rv.append(el("b", "", "📝 おさらい(答えを見ずに言えますか)"));
        const ul = el("ul");
        x.review.forEach((r) => ul.append(el("li", "", r)));
        rv.append(ul);
        end.append(rv);
      }
      return;
    }
    // 補強データが無い問題も、詳しい問題と同じ形(判断軸・比較表・選択肢ごとの SVG 構成図・4 段落の解説・おさらい)で表示する
    if (q.concept) {
      const ax = el("p", "qx-axis");
      ax.append(el("b", "", "判断軸"), document.createTextNode(q.concept));
      top.append(ax);
    }
    top.append(autoTable(q, order, labels, sel, rates, role));
    if (!e) slots.forEach(([i, , why]) => why && autoExp(q, i, why, rates));
    end.append(autoReview(q));
    if (!diagramOn()) return;
    const fig = scenarioDiagram(q);
    if (fig && fig.classList.contains("qd-none")) top.append(fig);
    slots.forEach(([i, slot]) => {
      const c = q.choices[i];
      const g = autoGraph(q, i, c.correct ? q.concept : rates?.[i]?.[1] || c.explanation);
      if (g) {
        const f = svgDiagram(g, c.correct);
        f.classList.add("qx-fig-auto");
        f.append(el("small", "qx-fig-note", "問題文と選択肢に出てくるサービスから作った図です(＋は問題文に無いサービス、★はこの選択肢だけ)。"));
        slot.append(f);
      }
    });
  });
}

/* ---------- 補強データが無い問題の 4 段落型・おさらい(既存の解説だけから組み立てる) ---------- */
const firstSentence = (t) => (t ? (t.match(/^[^。]*。/) || [t])[0] : "");
function autoExp(q, i, why, rates) {
  const c = q.choices[i];
  if (c.correct) return;
  const reason = c.explanation || rates?.[i]?.[1];
  if (!reason) return;
  const right = q.choices.filter((x) => x.correct);
  const diff = right.length === 1 && right[0].explanation ? right[0].explanation : firstSentence(q.explanation);
  const paras = [
    [PARA[0], c.text],
    [PARA[1], mainPurpose(q, i)],
    [PARA[2], reason],
    [PARA[3], diff],
  ].filter(([, t]) => t);
  const box = el("div", "qx-exp");
  paras.forEach(([l, t]) => {
    const p = el("p", "qx-p");
    p.append(el("span", "qx-p-l", l), el("span", "qx-p-t", t));
    box.append(p);
  });
  why.replaceChildren(box);
  why.className = "why-4";
  why.hidden = false;
}
function autoReview(q) {
  const rv = el("div", "qx-review");
  rv.append(el("b", "", "📝 おさらい(答えを見ずに言えますか)"));
  const ul = el("ul");
  if (q.concept) ul.append(el("li", "", `「${q.concept}」で、正解の構成が要件をどう満たすか説明できますか?`));
  ul.append(el("li", "", "不正解の選択肢が、それぞれどの要件で外れるか言えますか?"));
  rv.append(ul);
  return rv;
}

/* ---------- 不正解解説の 4 段落型 ---------- */
const PARA = ["何をする構成か", "本来の使いどころ", "本問で合わない点", "正解との差"];
function fillExp(q, e, i, why) {
  const c = q.choices[i];
  if (!c.correct && Array.isArray(e.wrong?.[i]) && e.wrong[i].length === 4) {
    const box = el("div", "qx-exp");
    e.wrong[i].forEach((t, k) => {
      const p = el("p", `qx-p p${k}`);
      p.append(el("span", "qx-p-l", PARA[k]), el("span", "qx-p-t", t));
      box.append(p);
    });
    why.replaceChildren(box);
    why.className = "why-4";
    why.hidden = false;
  } else if (c.correct && typeof e.alone?.[i] === "string") {
    const p = el("p", "qx-alone");
    p.append(el("span", "qx-p-l", "単独では"), el("span", "qx-p-t", e.alone[i]));
    why.after(p);
  }
}
