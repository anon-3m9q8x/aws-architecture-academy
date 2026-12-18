// ホーム(#home): 受験日までの残り日数と、この 7 日間に解いた問題の棒グラフ。(日ごとに解いた問題は資格問題演習の「日ごとの記録」タブ)
// 学習計画は廃止した(旧データ aaa.plan.v1 は読まない)。数字はすべて資格問題演習の回答履歴(aaa.practice.attempts.v1)から集計する。
import { readAttempts, ymd } from "./review.js?v=20261218days";
import { goalCodes, goalDate, openGoalDialog } from "./goal.js?v=20261117c";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const WD = ["日", "月", "火", "水", "木", "金", "土"];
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

/* ---------- 受験日まで ---------- */
function hero(data) {
  const box = el("section", "hd-hero");
  const end = goalDate();
  const codes = goalCodes();
  const t = today();
  const left = el("div", "hd-hero-main");
  left.append(el("p", "hd-kicker", `${mdw(t)} · 今日のノート`));
  if (end) {
    const n = diffDays(t, end);
    const num = el("p", "hd-count");
    if (n > 0) num.append(el("span", "", "受験日まで"), el("b", "", String(n)), el("span", "", "日"));
    else num.append(el("b", "hd-count-text", n === 0 ? "今日が受験日" : "受験日を過ぎました"));
    left.append(num, el("p", "hd-sub", `${codes.join(" / ") || "資格未選択"} · ${end.replaceAll("-", "/")} 受験予定`));
    box.classList.toggle("is-near", n >= 0 && n <= 14);
  } else {
    left.append(el("p", "hd-count"), el("p", "hd-sub", "目標の資格と受験予定日を決めると、ここに残り日数を表示します。"));
    left.querySelector(".hd-count").append(el("b", "hd-count-text", "受験日 未設定"));
  }
  const b = el("button", "hd-goal-btn", end ? "🎯 目標を変更" : "🎯 目標の資格と受験日を設定");
  b.type = "button";
  b.addEventListener("click", openGoalDialog);
  box.append(left, b);
  return box;
}

/* ---------- この 7 日間(棒グラフ) ---------- */
function week({ byDay }) {
  const box = el("section", "hd-card hd-week");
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
  page.replaceChildren(hero(data), week(data));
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
