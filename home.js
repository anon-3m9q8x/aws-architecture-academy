// ホーム(#home): 受験票(受験日までの残り日数)・学習スタンプ(直近 5 週間)・この 7 日間に解いた問題の棒グラフ。(日ごとに解いた問題は資格問題演習の「日ごとの記録」タブ)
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

/* ---------- 受験日まで: 切り取り線つきの受験票 ---------- */
function hero() {
  const end = goalDate();
  const codes = goalCodes();
  const t = today();
  const n = end ? diffDays(t, end) : null;
  const box = el("section", `hd-ticket${n !== null && n >= 0 && n <= 14 ? " is-near" : ""}${end ? "" : " is-empty"}`);
  box.setAttribute("aria-label", "受験日まで");
  // 左の半券: 資格と受験日
  const stub = el("div", "hd-stub");
  stub.append(el("p", "hd-stub-h", "受験票"));
  const ex = el("ul", "hd-stub-codes");
  (codes.length ? codes : ["資格未選択"]).forEach((c) => ex.append(el("li", "", c)));
  stub.append(ex, el("p", "hd-stub-date", end ? `${end.replaceAll("-", "/")}(${WD[new Date(end + "T00:00:00").getDay()]})` : "受験日 未設定"));
  // 右の本券: 残り日数
  const main = el("div", "hd-ticket-main");
  main.append(el("p", "hd-kicker", `${mdw(t)} · 今日`));
  const num = el("p", "hd-count");
  if (n === null) num.append(el("b", "hd-count-text", "受験日を決めると、残り日数を印字します"));
  else if (n > 0) num.append(el("span", "hd-count-pre", "受験日まで"), el("b", "", String(n)), el("span", "hd-count-unit", "日"));
  else num.append(el("b", "hd-count-text", n === 0 ? "今日が受験日" : "受験日を過ぎました"));
  const b = el("button", "hd-goal-btn", end ? "目標を変更" : "目標の資格と受験日を設定");
  b.type = "button";
  b.addEventListener("click", openGoalDialog);
  main.append(num, b);
  if (n !== null && n > 0) {
    const stamp = el("span", "hd-stamp", n <= 14 ? "追い込み" : n <= 45 ? "仕上げ期" : "準備期");
    stamp.setAttribute("aria-hidden", "true");
    main.append(stamp);
  }
  box.append(stub, main);
  return box;
}

/* ---------- 学習スタンプ: 直近 5 週間(35 日)、解いた日にスタンプ ---------- */
function stamps({ byDay }) {
  const box = el("section", "hd-stamps");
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

/* ---------- 机の上の小物(飾り。読み上げない) ---------- */
function deskProps() {
  const w = el("div", "hd-props");
  w.setAttribute("aria-hidden", "true");
  w.innerHTML = `<svg class="hd-pencil" viewBox="0 0 240 28"><rect x="22" y="4" width="170" height="20" rx="2" fill="#ffd23f"/><rect x="22" y="4" width="170" height="7" fill="#ffe57a"/><rect x="192" y="4" width="22" height="20" fill="#e9a3a8"/><rect x="186" y="4" width="8" height="20" fill="#b8b8b0"/><path d="M22 4 L2 14 L22 24 Z" fill="#f3d9b1"/><path d="M8 11 L2 14 L8 17 Z" fill="#26302c"/></svg>
<svg class="hd-eraser" viewBox="0 0 90 46"><rect x="2" y="6" width="86" height="36" rx="5" fill="#fbfbf7" stroke="#26302c" stroke-width="2"/><rect x="30" y="6" width="44" height="36" fill="#5b8fd6"/><text x="52" y="29" font-size="11" font-family="sans-serif" fill="#fff" text-anchor="middle" font-weight="700">ERASE</text></svg>`;
  return w;
}

/* ---------- この 7 日間(棒グラフ) ---------- */
function week({ byDay }) {
  const box = el("section", "hd-card hd-week");
  box.append(el("span", "hd-tape", ""));
  const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
  const max = Math.max(10, ...days.map((d) => byDay.get(d)?.n || 0));
  const sum = days.reduce((a, d) => a + (byDay.get(d)?.n || 0), 0);
  const ok = days.reduce((a, d) => a + (byDay.get(d)?.ok || 0), 0);
  const head = el("div", "hd-card-h");
  head.append(el("h2", "", "この 7 日間"), el("span", "hd-card-meta", sum ? `${sum} 問 · 正答率 ${pct(ok, sum)}%` : "まだ記録がありません"));
  const chart = el("div", "hd-bars");
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", days.map((d) => `${mdw(d)} ${byDay.get(d)?.n || 0}問`).join("、"));
  days.forEach((d) => {
    const s = byDay.get(d) || { n: 0, ok: 0 };
    const col = el("div", `hd-bar${d === today() ? " is-today" : ""}`);
    const track = el("div", "hd-bar-track");
    const okH = (s.ok / max) * 100, ngH = ((s.n - s.ok) / max) * 100;
    const ng = el("i", "ng");
    ng.style.height = ngH + "%";
    const good = el("i", "ok");
    good.style.height = okH + "%";
    track.append(ng, good);
    col.title = `${mdw(d)} ${s.n} 問(正解 ${s.ok})`;
    col.append(el("span", "hd-bar-n", s.n ? String(s.n) : ""), track, el("span", "hd-bar-d", d === today() ? "今日" : `${md(d)}`), el("span", "hd-bar-w", WD[new Date(d + "T00:00:00").getDay()]));
    chart.append(col);
  });
  const legend = el("p", "hd-legend");
  legend.append(el("i", "ok"), "正解", el("i", "ng"), "不正解");
  if (!sum) chart.append(el("p", "hd-bars-empty", "資格問題演習で問題を解くと、日ごとの問題数がここに積み上がります。"));
  box.append(head, chart, legend);
  return box;
}

/* ---------- 描画 ---------- */
function render() {
  const page = $("home-dash");
  if (!page) return;
  const data = collect();
  const top = el("div", "hd-top");
  top.append(hero(), stamps(data));
  page.replaceChildren(deskProps(), top, week(data));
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
