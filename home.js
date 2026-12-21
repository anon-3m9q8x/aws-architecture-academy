// ホーム(#home): 日付と目標の資格・数字のタイル(受験日まで/今日/連続学習/正答率)・学習メニュー・学習スタンプ(直近 5 週間)・この 7 日間に解いた問題の折れ線グラフ。(日ごとに解いた問題は資格問題演習の「日ごとの記録」タブ)
// 学習計画は廃止した(旧データ aaa.plan.v1 は読まない)。数字はすべて資格問題演習の回答履歴(aaa.practice.attempts.v1)から集計する。
import { store } from "./storage.js";
import { goalCodes, goalDate, openGoalDialog } from "./goal.js?v=20261117c";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const WD = ["日", "月", "火", "水", "木", "金", "土"];
// 回答履歴(aaa.practice.attempts.v1)は保存領域から直接読む。review.js 経由だと約 40MB の問題データまで読み込んでしまい、
// スマホでホームの表示が大きく遅れるため。
const pad2 = (n) => String(n).padStart(2, "0");
const ymd = (dt) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
function readAttempts() {
  try {
    const a = store.get("aaa.practice.attempts.v1", []);
    return Array.isArray(a) ? a.filter((x) => x && typeof x.id === "string" && typeof x.correct === "boolean" && Number.isFinite(Date.parse(x.at))) : [];
  } catch {
    return [];
  }
}
const today = () => ymd(new Date());
const addDays = (s, n) => {
  const d = new Date(s + "T00:00:00");
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const diffDays = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const md = (s) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
const mdw = (s) => `${md(s)}(${WD[new Date(s + "T00:00:00").getDay()]})`;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** 回答履歴を 1 回だけ読み、日ごと・問題ごとにまとめる */
function collect() {
  const atts = readAttempts().filter((a) => a && typeof a.at === "string" && Number.isFinite(Date.parse(a.at)));
  atts.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const byDay = new Map(); // 日 → { n, ok }
  const latest = new Map(); // 問題 → 直近の回答
  for (const a of atts) {
    const d = ymd(new Date(a.at));
    const s = byDay.get(d) || byDay.set(d, { n: 0, ok: 0 }).get(d);
    s.n++;
    if (a.correct) s.ok++;
    latest.set(a.id, a);
  }
  return { atts, byDay, latest };
}

/* ---------- 上部: 今日の日付・目標の資格(ページ名「ホーム」は出さない) ---------- */
function header() {
  const box = el("header", "hd-head");
  const t = today();
  const left = el("div", "hd-head-l");
  left.append(el("p", "hd-date", `${t.slice(0, 4)}年${mdw(t).replace("/", "月").replace("(", "日(")}`));
  const right = el("div", "hd-head-r");
  const codes = goalCodes();
  const chips = el("ul", "hd-goal-codes");
  chips.setAttribute("aria-label", "目標の資格");
  (codes.length ? codes : ["目標の資格 未設定"]).forEach((c) => chips.append(el("li", codes.length ? "" : "is-empty", c)));
  const b = el("button", "hd-goal-btn", goalDate() ? "目標を変更" : "目標を設定");
  b.type = "button";
  b.addEventListener("click", openGoalDialog);
  right.append(chips, b);
  box.append(left, right);
  return box;
}

/* ---------- 数字のタイル: 受験日まで・今日・連続学習・この 7 日間の正答率 ---------- */
function stats({ byDay }) {
  const t = today();
  const end = goalDate();
  const n = end ? diffDays(t, end) : null;
  // 連続学習日数: 今日(まだ解いていなければ昨日)からさかのぼって、問題を解いた日が続く日数
  let streak = 0;
  for (let d = byDay.has(t) ? t : addDays(t, -1); byDay.has(d); d = addDays(d, -1)) streak++;
  const td = byDay.get(t) || { n: 0, ok: 0 };
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const wn = days.reduce((a, d) => a + (byDay.get(d)?.n || 0), 0);
  const wok = days.reduce((a, d) => a + (byDay.get(d)?.ok || 0), 0);
  const tile = (cls, label, value, unit, sub) => {
    const c = el("div", `hd-stat ${cls}`);
    const v = el("p", "hd-stat-v");
    v.append(el("b", "", value));
    if (unit) v.append(el("span", "", unit));
    c.append(el("p", "hd-stat-l", label), v, el("p", "hd-stat-s", sub));
    return c;
  };
  const box = el("section", "hd-stats");
  box.setAttribute("aria-label", "学習の状況");
  box.append(
    n === null
      ? tile("is-exam is-none", "受験日まで", "—", "", "受験日 未設定")
      : n > 0
        ? tile(`is-exam${n <= 14 ? " is-near" : ""}`, "受験日まで", String(n), "日", `${end.replaceAll("-", "/")}(${WD[new Date(end + "T00:00:00").getDay()]})`)
        : tile("is-exam is-none", "受験日まで", n === 0 ? "当日" : "終了", "", `${end.replaceAll("-", "/")}`),
    tile("is-today", "今日解いた問題", String(td.n), "問", td.n ? `正解 ${td.ok} 問` : "まだ解いていません"),
    tile("is-streak", "連続学習", String(streak), "日", `直近 7 日で ${days.filter((d) => byDay.has(d)).length} 日`),
    tile("is-rate", "7 日間の正答率", wn ? String(pct(wok, wn)) : "—", wn ? "%" : "", wn ? `${wok} / ${wn} 問` : "回答なし"),
  );
  return box;
}

/* ---------- 学習メニュー: 各ページへの入口(資格問題演習だけ大きく) ---------- */
const MENU = [
  // 並びと色は左のメニュー(サイドバー)と同じ
  { href: "#services", icon: "▦", name: "サービス図鑑", desc: "サービスの目的・比較・関連", tone: "sand" },
  { href: "#practice", icon: "✓", name: "資格問題演習", desc: "13 資格の問題を解き、採点と解説を見る", tone: "sky", main: true },
  { href: "#build", icon: "⬡", name: "構築問題", desc: "サービスを配置して構成を組む", tone: "mint" },
  { href: "#command-lab", icon: "⌘", name: "コマンド・ポリシー演習", desc: "CLI と IAM ポリシーを書く", tone: "pink" },
  { href: "#memo", icon: "✎", name: "メモ", desc: "学習メモの一覧と編集", tone: "sand" },
  { href: "#certs", icon: "◎", name: "資格ガイド", desc: "13 資格の範囲と難易度", tone: "sky" },
  { href: "#exam", icon: "¥", name: "試験の予約・受験料", desc: "予約の手順と受験料", tone: "mint" },
];
function menu({ atts, latest }) {
  const box = el("section", "hd-panel hd-menu");
  const head = el("div", "hd-card-h");
  head.append(el("h2", "", "学習メニュー"));
  const grid = el("div", "hd-menu-grid");
  const wrong = [...latest.values()].filter((a) => !a.correct).length;
  for (const m of MENU) {
    const a = el("a", `hd-tile tone-${m.tone}${m.main ? " is-main" : ""}`);
    a.href = m.href;
    const ic = el("span", "hd-tile-ic", m.icon);
    ic.setAttribute("aria-hidden", "true");
    const tx = el("span", "hd-tile-tx");
    tx.append(el("b", "", m.name), el("small", "", m.desc));
    a.append(ic, tx);
    if (m.main) {
      const meta = el("span", "hd-tile-meta");
      meta.append(el("span", "", `回答 ${atts.length} 回`), el("span", "", `解いた問題 ${latest.size} 問`), el("span", wrong ? "is-bad" : "", `直近が不正解 ${wrong} 問`));
      a.append(meta, el("span", "hd-tile-go", "演習を開く →"));
    } else a.append(el("span", "hd-tile-arrow", "→"));
    grid.append(a);
  }
  box.append(head, grid);
  return box;
}

/* ---------- 学習スタンプ: 直近 5 週間(35 日)、解いた日にスタンプ ---------- */
function stamps({ byDay }) {
  const box = el("section", "hd-panel hd-stamps");
  const t = today();
  // 今週の土曜日で終わる 5 週間(日曜始まり)
  const endD = addDays(t, 6 - new Date(t + "T00:00:00").getDay());
  const days = Array.from({ length: 35 }, (_, i) => addDays(endD, i - 34));
  const past = days.filter((d) => d <= t);
  const done = past.filter((d) => byDay.has(d)).length;
  const head = el("div", "hd-card-h");
  head.append(el("h2", "", "学習スタンプ"), el("span", "hd-card-meta", `${past.length} 日中 ${done} 日`));
  const grid = el("div", "hd-stamp-grid");
  grid.setAttribute("role", "img");
  grid.setAttribute("aria-label", `直近 ${past.length} 日のうち ${done} 日に問題を解きました`);
  WD.forEach((w) => grid.append(el("span", "hd-wd", w)));
  const end = goalDate();
  days.forEach((d) => {
    const s = byDay.get(d);
    const lv = !s ? 0 : s.n >= 30 ? 3 : s.n >= 10 ? 2 : 1;
    const c = el("span", `hd-day lv${lv}${d === t ? " is-today" : ""}${d > t ? " is-future" : ""}${d === end ? " is-exam" : ""}`);
    c.append(el("small", "", String(Number(d.slice(8, 10)))));
    if (s) c.append(el("b", "", String(s.n)));
    c.title = `${mdw(d)}${s ? ` ${s.n} 問` : d > t ? "" : " 記録なし"}${d === end ? " · 受験日" : ""}`;
    grid.append(c);
  });
  const legend = el("p", "hd-legend");
  legend.append(el("i", "lv1"), "1〜9 問", el("i", "lv2"), "10〜29 問", el("i", "lv3"), "30 問以上");
  box.append(head, grid, legend);
  return box;
}

/* ---------- この 7 日間(折れ線グラフ: 解いた問題数と正解数) ---------- */
const SVG = "http://www.w3.org/2000/svg";
const svgEl = (tag, attrs) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
function week({ byDay }) {
  const box = el("section", "hd-panel hd-week");
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const vals = days.map((d) => byDay.get(d) || { n: 0, ok: 0 });
  const max = Math.max(10, Math.ceil(Math.max(...vals.map((v) => v.n)) / 5) * 5);
  const sum = vals.reduce((a, v) => a + v.n, 0);
  const ok = vals.reduce((a, v) => a + v.ok, 0);
  const head = el("div", "hd-card-h");
  head.append(el("h2", "", "この 7 日間"), el("span", "hd-card-meta", sum ? `${sum} 問 · 正答率 ${pct(ok, sum)}%` : "まだ記録がありません"));

  const chart = el("div", "hd-line");
  const plot = el("div", "hd-line-plot");
  // 座標は 0〜100 の箱で描き、横に伸ばす(線の太さは non-scaling-stroke で保つ)。点と数は HTML で重ねる
  const X = (i) => ((i + 0.5) / 7) * 100;
  const Y = (n) => 100 - (n / max) * 100;
  const svg = svgEl("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" });
  [0, 0.25, 0.5, 0.75, 1].forEach((r) => svg.append(svgEl("line", { x1: 0, x2: 100, y1: 100 * r, y2: 100 * r, class: r === 1 ? "base" : "grid" })));
  const pts = (key) => vals.map((v, i) => `${X(i)},${Y(v[key])}`).join(" ");
  svg.append(
    svgEl("polygon", { points: `${X(0)},100 ${pts("n")} ${X(6)},100`, class: "area" }),
    svgEl("polyline", { points: pts("ok"), class: "line-ok" }),
    svgEl("polyline", { points: pts("n"), class: "line-n" }),
  );
  plot.append(svg);
  const ymax = el("span", "hd-line-ymax", `${max}`);
  ymax.setAttribute("aria-hidden", "true");
  plot.append(ymax);
  vals.forEach((v, i) => {
    const d = days[i];
    const pt = el("span", `hd-pt${d === t ? " is-today" : ""}${v.n ? "" : " is-zero"}`);
    pt.style.left = X(i) + "%";
    pt.style.top = Y(v.n) + "%";
    pt.append(el("b", "", String(v.n)));
    const okp = el("i", "hd-pt-ok");
    okp.style.left = X(i) + "%";
    okp.style.top = Y(v.ok) + "%";
    plot.append(okp, pt);
  });
  // 日ごとの当たり領域: カーソル・タップ・Tab で、縦のガイド線とその日の内訳を出す
  vals.forEach((v, i) => {
    const d = days[i];
    const hit = el("button", `hd-hit${i === 0 ? " is-first" : i === 6 ? " is-last" : ""}`);
    hit.type = "button";
    hit.style.left = (i / 7) * 100 + "%";
    hit.style.setProperty("--y", String(Y(v.n)));
    if (Y(v.n) < 50) hit.classList.add("is-low-room");
    const label = `${mdw(d)}${d === t ? "(今日)" : ""} 解いた問題 ${v.n} 問、正解 ${v.ok} 問${v.n ? `、正答率 ${pct(v.ok, v.n)}%` : ""}`;
    hit.setAttribute("aria-label", label);
    const tip = el("span", "hd-tip");
    tip.setAttribute("aria-hidden", "true");
    tip.append(el("b", "", `${mdw(d)}${d === t ? " 今日" : ""}`));
    const row = (cls, name, val) => {
      const r = el("span", `hd-tip-r ${cls}`);
      r.append(el("i", ""), el("span", "", name), el("strong", "", val));
      return r;
    };
    tip.append(row("is-n", "解いた問題", `${v.n} 問`), row("is-ok", "正解", `${v.ok} 問`));
    if (v.n) tip.append(row("is-rate", "正答率", `${pct(v.ok, v.n)}%`));
    hit.append(el("span", "hd-hit-guide"), el("span", "hd-hit-ring"), tip);
    plot.append(hit);
  });
  if (!sum) plot.append(el("p", "hd-bars-empty", "資格問題演習で問題を解くと、日ごとの問題数がここに線で記録されます。"));
  const xs = el("div", "hd-line-x");
  days.forEach((d) => {
    const c = el("span", d === t ? "is-today" : "");
    c.append(el("span", "hd-bar-d", d === t ? "今日" : md(d)), el("span", "hd-bar-w", WD[new Date(d + "T00:00:00").getDay()]));
    xs.append(c);
  });
  chart.append(plot, xs);
  const legend = el("p", "hd-legend");
  legend.append(el("i", "ln"), "解いた問題", el("i", "lok"), "正解");
  box.append(head, chart, legend);
  return box;
}

/* ---------- 描画 ---------- */
function render() {
  const page = $("home-dash");
  if (!page) return;
  const data = collect();
  const mid = el("div", "hd-mid");
  mid.append(menu(data), stamps(data));
  page.replaceChildren(header(), stats(data), mid, week(data));
}
let dirty = false;
const visible = () => $("home") && !$("home").hidden;
const refresh = () => (visible() ? render() : (dirty = true));
window.addEventListener("learning-update", refresh);
window.addEventListener("goal-change", refresh);
window.addEventListener("route-change", (e) => {
  if (e.detail?.page === "home" && (dirty || !$("home-dash")?.childElementCount)) {
    dirty = false;
    render();
  }
});
// 日付が変わったら「今日」を更新する(開きっぱなしの対策)
let lastDay = today();
setInterval(() => {
  if (today() !== lastDay) {
    lastDay = today();
    refresh();
  }
}, 60000);
render();
