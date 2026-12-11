// 資格問題演習の「構成図付きで解く」モード。
// 問題文と各選択肢に登場する AWS サービスを自動で拾い(data/service-terms.js)、役割ごとの列に並べた構成図を作る。
//   問題文の図 … 問題文に出てくる構成(現状)
//   選択肢の図 … 問題文の構成(薄く表示)に、その選択肢で使うサービスを重ねる。「＋追加」= 問題文に無いサービス、
//                「★この選択肢だけ」= ほかの選択肢には出てこないサービス・用語。どこが違うかを一目で比べられる。
// 図は文章から自動で作るため、接続の向きなどは目安(サービスの並びは 利用者 → 入口 → 処理 → データ の順)。
import { store } from "./storage.js";
import { byId } from "./services.js";
import { servicesIn } from "./data/service-terms.js";
import { findTerms, termById } from "./glossary.js?v=20261209commands";

const KEY = "aaa.practice.diagram"; // { on, pin } 端末ごとの表示設定(同期しない)
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/* ---------- モードの切り替えと固定 ---------- */
const saved = (() => {
  const v = store.get(KEY, null);
  return v && typeof v === "object" ? v : {};
})();
let pin = !!saved.pin;
let on = pin ? !!saved.on : false; // 固定していないときは、開き直すと「構成図なし」に戻る
export const diagramOn = () => on;
export const diagramPinned = () => pin;
function persist() {
  store.set(KEY, { on: pin ? on : false, pin });
  window.dispatchEvent(new Event("qdiagram-change"));
}
export function setDiagram(v) {
  on = !!v;
  persist();
}
export function setDiagramPin(v) {
  pin = !!v;
  persist();
}

/* ---------- 図に並べる列 ---------- */
const LANES = [
  ["actor", "利用者・外部"],
  ["edge", "入口・ネットワーク"],
  ["compute", "処理"],
  ["data", "データ"],
];
const GOV = "セキュリティ・運用";
const LANE_OF = {
  "ネットワーク": "edge",
  "コンピューティング": "compute", "アプリ統合": "compute", "開発者ツール": "compute", "AI・機械学習": "compute", "IoT": "compute", "メディア": "compute", "エンドユーザー・業務": "compute",
  "ストレージ": "data", "データベース": "data", "分析": "data", "移行": "data",
  "セキュリティ": "gov", "運用・管理": "gov", "コスト管理": "gov", "その他": "gov", "一般概念": "gov",
};
const laneOf = (id) => (id === "user" || id === "onprem" || id === "internet" ? "actor" : LANE_OF[byId.get(id)?.cat] || "gov");
// 利用者・オンプレミスは service-terms の対象外なので、文章の語から拾う
const ACTORS = [
  ["onprem", /オンプレミス|データセンター|社内のサーバー|自社のサーバー/],
  ["user", /ユーザー|利用者|顧客|クライアント|モバイルアプリ|ブラウザ|視聴者|会員/],
];
function actorsIn(text) {
  return ACTORS.filter(([, re]) => re.test(text)).map(([id]) => id);
}
const MAX_NODES = 12;

// 「SNS で話題」のように、ソーシャルメディアの意味で使われた SNS は Amazon SNS として拾わない
const SOCIAL = /SNS\s*(?:で(?:話題|拡散|紹介|告知|宣伝)|上|の(?:投稿|口コミ|広告|キャンペーン|公式アカウント|フォロワー)|キャンペーン|広告|映え)/;
const AMAZON_SNS = /Amazon SNS|SNS\s*(?:トピック|の通知|のサブスクリプション|FIFO|メッセージ)|サブスクライブ/;
function svcsOf(text) {
  let ids = servicesIn(text).filter((id) => byId.has(id));
  if (ids.includes("sns") && SOCIAL.test(text) && !AMAZON_SNS.test(text)) ids = ids.filter((id) => id !== "sns");
  return ids;
}
// 選択肢ごとの違いを拾うための語(カタカナ語・英数字の語・3 文字以上の漢字の語)
const TOKEN = /[A-Za-z0-9][A-Za-z0-9.\-\/]*(?: [A-Za-z0-9][A-Za-z0-9.\-\/]*)*|[ァ-ヶー]{3,}|[一-龠々]{3,}/g;
const STOP = new Set(["サービス", "データ", "システム", "アプリケーション", "アプリ", "ユーザー", "リソース", "AWS", "Amazon", "コスト", "アクセス", "リクエスト"]);
function tokensOf(text) {
  const out = [];
  for (const m of text.matchAll(TOKEN)) {
    const t = m[0].trim();
    if (t.length < 2 || STOP.has(t) || /^\d+$/.test(t)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

const cache = new Map();
/** 問題ごとの解析結果: 問題文のサービス、選択肢ごとのサービス・用語、ほかの選択肢に無いもの */
function analyze(q) {
  if (cache.has(q.id)) return cache.get(q.id);
  const base = [...actorsIn(q.prompt), ...svcsOf(q.prompt)].slice(0, MAX_NODES);
  const opts = q.choices.map((c) => {
    const svcs = svcsOf(c.text);
    const terms = [];
    for (const t of findTerms(c.text)) if (!terms.includes(t.id) && termById.has(t.id)) terms.push(t.id);
    return { svcs, terms };
  });
  const count = (key) => {
    const m = new Map();
    for (const o of opts) for (const x of o[key]) m.set(x, (m.get(x) || 0) + 1);
    return m;
  };
  const sc = count("svcs"), tc = count("terms");
  const n = opts.length;
  opts.forEach((o) => {
    o.onlySvcs = new Set(o.svcs.filter((x) => sc.get(x) === 1));
    // 全部の選択肢に出てくる用語は違いにならないので外す
    o.terms = o.terms.filter((x) => tc.get(x) < n);
    o.onlyTerms = new Set(o.terms.filter((x) => tc.get(x) === 1));
  });
  // この選択肢の文章にだけ出てくる語(設定や方式の違い)。サービス名・用語として拾えたものと重なる語は除く
  q.choices.forEach((c, i) => {
    const others = q.choices.filter((_, j) => j !== i).map((x) => x.text);
    const shown = [...opts[i].svcs.map((id) => byId.get(id).name), ...opts[i].terms.map((id) => termById.get(id).term)].map((x) => x.toLowerCase());
    opts[i].words = tokensOf(c.text)
      .filter((t) => !others.some((x) => x.includes(t)))
      .filter((t) => !shown.some((x) => x.includes(t.toLowerCase()) || t.toLowerCase().includes(x)))
      .slice(0, 5);
  });
  const any = base.some((id) => laneOf(id) !== "actor") || opts.some((o) => o.svcs.length);
  const r = { base, opts, any };
  cache.set(q.id, r);
  return r;
}

function node(id, cls, badge) {
  const s = byId.get(id);
  const n = el("span", `qd-node ${cls || ""}`);
  n.append(el("span", `svc-glyph c-${s.color}${s.abbr.length > 3 ? " long" : ""}`, s.abbr), el("span", "qd-name", s.name));
  if (badge) n.append(el("span", "qd-badge", badge));
  n.title = `${s.full || s.name}：${s.purpose || ""}`;
  return n;
}

/** nodes: [{ id, cls, badge }] を列に並べた図 */
function lanes(nodes) {
  const wrap = el("div", "qd-lanes");
  const by = { actor: [], edge: [], compute: [], data: [], gov: [] };
  for (const n of nodes) by[laneOf(n.id)].push(n);
  let first = true;
  for (const [key, label] of LANES) {
    if (!by[key].length) continue;
    if (!first) wrap.append(el("span", "qd-arrow", "→"));
    first = false;
    const lane = el("div", `qd-lane qd-${key}`);
    lane.append(el("small", "qd-lane-h", label));
    by[key].forEach((n) => lane.append(node(n.id, n.cls, n.badge)));
    wrap.append(lane);
  }
  const box = el("div", "qd-box");
  if (!first) box.append(wrap);
  if (by.gov.length) {
    const g = el("div", "qd-lane qd-gov");
    g.append(el("small", "qd-lane-h", GOV));
    by.gov.forEach((n) => g.append(node(n.id, n.cls, n.badge)));
    box.append(g);
  }
  return box;
}

/** 問題文の構成図(構成図モードが OFF、または図にできるサービスが無いときは null) */
export function scenarioDiagram(q) {
  if (!on) return null;
  const a = analyze(q);
  const fig = el("figure", "qd qd-scenario");
  if (!a.any) {
    fig.classList.add("qd-none");
    fig.append(el("figcaption", "", "🗺 この問題は用語・考え方を問う問題のため、構成図はありません。"));
    return fig;
  }
  const cap = el("figcaption");
  cap.append(el("b", "", "🗺 問題文の構成"), el("small", "", "問題文に出てくるサービスを、利用者 → 入口 → 処理 → データ の順に並べた図です(文章から自動作成)。"));
  fig.append(cap);
  if (a.base.some((id) => laneOf(id) !== "actor")) fig.append(lanes(a.base.map((id) => ({ id }))));
  else fig.append(el("p", "qd-empty", "問題文には具体的なサービスが出てきません。選択肢ごとの図で、使うサービスの違いを比べてください。"));
  const lg = el("p", "qd-legend");
  lg.innerHTML = '選択肢の図の見方：<span class="qd-lg base">薄い色</span> 問題文の構成 ／ <span class="qd-lg use">濃い色</span> その選択肢で使う ／ <span class="qd-lg add">＋追加</span> 問題文に無いサービス ／ <span class="qd-lg only">★</span> この選択肢だけ';
  fig.append(lg);
  return fig;
}

/** 選択肢 i の構成図(違いが分かるよう、問題文の構成に重ねて表示) */
export function choiceDiagram(q, i) {
  if (!on) return null;
  const a = analyze(q);
  if (!a.any) return null;
  const o = a.opts[i];
  const fig = el("span", "qd qd-choice");
  const used = new Set(o.svcs);
  const nodes = [];
  for (const id of a.base) {
    if (used.has(id)) nodes.push({ id, cls: `use${o.onlySvcs.has(id) ? " only" : ""}`, badge: o.onlySvcs.has(id) ? "★" : "" });
    else nodes.push({ id, cls: "base" });
  }
  for (const id of o.svcs) {
    if (a.base.includes(id)) continue;
    const only = o.onlySvcs.has(id);
    nodes.push({ id, cls: `add${only ? " only" : ""}`, badge: only ? "＋★" : "＋" });
  }
  if (nodes.length) fig.append(lanes(nodes.slice(0, MAX_NODES + 4)));
  // 違いのポイント: この選択肢だけに出てくるサービス・用語
  const diff = el("span", "qd-diff");
  const onlyS = o.svcs.filter((id) => o.onlySvcs.has(id)).map((id) => byId.get(id).name);
  const terms = [...o.terms].sort((x, y) => Number(o.onlyTerms.has(y)) - Number(o.onlyTerms.has(x))).slice(0, 6);
  if (onlyS.length || terms.length || o.words.length) {
    diff.append(el("b", "", "この選択肢の違い"));
    onlyS.forEach((n) => diff.append(el("span", "qd-chip only", `★ ${n}`)));
    terms.forEach((id) => diff.append(el("span", `qd-chip${o.onlyTerms.has(id) ? " only" : ""}`, `${o.onlyTerms.has(id) ? "★ " : ""}${termById.get(id).term}`)));
    o.words.forEach((w) => diff.append(el("span", "qd-chip only", `★ ${w}`)));
  } else diff.append(el("small", "", "ほかの選択肢と同じサービス・用語だけで書かれています。文章の言い回しの違いを比べてください。"));
  fig.append(diff);
  return fig;
}


/* ---------- 補強データが無い問題の構成図(詳しい問題と同じ SVG の形で表示する) ---------- */
const ORDER = ["actor", "edge", "compute", "data", "gov"];
const short = (t, n) => (t && [...t].length > n ? [...t].slice(0, n).join("") + "…" : t || "");
/**
 * 選択肢 i の構成図データ({ label, nodes, edges, callouts, cross })。qx.js の svgDiagram で描く。
 * 問題文の構成に、その選択肢で使うサービスを重ねて 利用者 → 入口 → 処理 → データ の順につなぐ(文章から自動作成)。
 * reason: 正解なら判断の決め手、不正解なら外れる理由(吹き出しに出す)。図にできるサービスが 2 つ未満なら null。
 */
export function autoGraph(q, i, reason) {
  const a = analyze(q);
  if (!a.any) return null;
  const o = a.opts[i];
  const ids = [];
  for (const id of [...a.base, ...o.svcs]) if (!ids.includes(id) && byId.has(id)) ids.push(id);
  const pick = ids.slice(0, 7);
  if (pick.filter((id) => laneOf(id) !== "actor").length < 1 || pick.length < 2) return null;
  const by = Object.fromEntries(ORDER.map((k) => [k, []]));
  pick.forEach((id) => by[laneOf(id)].push(id));
  const nodes = [], edges = [];
  const only = (id) => o.onlySvcs.has(id);
  const added = (id) => !a.base.includes(id);
  ORDER.forEach((k) => by[k].forEach((id) => {
    const s = byId.get(id);
    nodes.push({ id, svc: id === "user" || id === "onprem" || id === "internet" ? (s ? id : null) : id, label: `${added(id) ? "＋" : ""}${s ? s.name : id}${only(id) ? " ★" : ""}` });
  }));
  // 隣り合う列どうしをつなぐ(運用・セキュリティは処理の段から点線で)
  let prev = null;
  for (const k of ["actor", "edge", "compute", "data"]) {
    if (!by[k].length) continue;
    if (prev) by[k].forEach((id) => edges.push({ from: prev, to: id, label: "", style: "solid" }));
    prev = by[k][0];
  }
  const hub = by.compute[0] || by.edge[0] || by.data[0] || by.actor[0];
  if (hub) by.gov.forEach((id) => edges.push({ from: hub, to: id, label: "管理・監視", style: "dashed" }));
  const correct = q.choices[i].correct;
  const at = pick.find((id) => only(id)) || pick.find((id) => o.svcs.includes(id)) || pick[pick.length - 1];
  const callouts = reason ? [{ at, tone: correct ? "ok" : "ng", text: short(reason, 22) }] : [];
  return { label: short(q.choices[i].text, 20), nodes, edges, callouts, cross: [] };
}
/** 不正解の選択肢で、主に使うサービスの本来の使いどころ(図鑑の説明)。無ければ "" */
export function mainPurpose(q, i) {
  const a = analyze(q);
  const o = a.opts[i];
  const id = o.svcs.find((x) => o.onlySvcs.has(x)) || o.svcs[0];
  const s = id && byId.get(id);
  return s && s.purpose ? `${s.name}の本来の用途は「${s.purpose.replace(/。$/, "")}」です。` : "";
}

/* ---------- 切り替えの UI(設定画面のスイッチと、演習中のボタン) ---------- */
/** 設定画面に置くスイッチ */
export function diagramSwitch() {
  const box = el("div", "qd-switch");
  const mk = (label, checked, onChange, hint) => {
    const l = el("label", "qd-sw");
    const i = el("input");
    i.type = "checkbox";
    i.checked = checked;
    i.addEventListener("change", () => onChange(i.checked));
    const t = el("span", "qd-sw-t");
    t.append(el("b", "", label), el("small", "", hint));
    l.append(i, t);
    return l;
  };
  box.append(
    mk("🗺 構成図付きで問題を解く", on, setDiagram, "回答したあとの解説で、問題文と選択肢ごとの構成図を表示し、どこが違うかを比べられます。"),
    mk("📌 このモードを固定する", pin, setDiagramPin, "オンにすると、次に開いたときも同じ設定(構成図あり/なし)で始まります。"),
  );
  return box;
}
/** 演習中の切り替えボタンの表示を更新 */
export function syncToggle(btn) {
  if (!btn) return;
  btn.textContent = on ? "🗺 構成図 ON" : "🗺 構成図 OFF";
  btn.setAttribute("aria-pressed", String(on));
  btn.classList.toggle("on", on);
  btn.title = `回答後の解説に構成図を表示するモードを切り替えます${pin ? "(固定中: 次回もこの設定)" : ""}`;
}
