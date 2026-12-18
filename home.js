// ホーム(#home): 受験日までの残り日数・今日の学習・この 7 日間・資格ごとの進み具合・すぐ始める・日ごとに解いた問題。
// 学習計画は廃止した(旧データ aaa.plan.v1 は読まない)。数字はすべて資格問題演習の回答履歴(aaa.practice.attempts.v1)から集計する。
import { questions, poolQuestions } from "./data/questions.js?v=20261218home";
import { EXAMS, examByCode } from "./data/exams.js";
import { recordList, readAttempts, ymd } from "./review.js?v=20261218home";
import { studyMinutes } from "./report.js?v=20261218home";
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

// 資格ごとの問題(資格試験の問題)
const examQs = new Map();
questions.forEach((q) => Object.keys(q.exams || {}).forEach((c) => (examQs.get(c) || examQs.set(c, []).get(c)).push(q.id)));
const examIds = new Map([...examQs].map(([c, ids]) => [c, new Set(ids)]));
const poolIds = new Set(poolQuestions.map((q) => q.id));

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

/** 今日(まだ解いていなければ昨日)から遡って、毎日解いた日数 */
function streakOf(byDay) {
  let d = today();
  if (!byDay.has(d)) d = addDays(d, -1);
  let n = 0;
  while (byDay.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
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

/* ---------- 今日の学習(付箋 4 枚) ---------- */
function kpis({ atts, byDay }) {
  const t = today();
  const s = byDay.get(t) || { n: 0, ok: 0 };
  const min = s.n ? studyMinutes(t, atts) : 0;
  const streak = streakOf(byDay);
  const total = atts.length;
  const okAll = atts.filter((a) => a.correct).length;
  const wrap = el("section", "hd-kpis");
  wrap.setAttribute("aria-label", "今日の学習");
  const card = (label, value, unit, sub, tone = "") => {
    const c = el("div", `hd-kpi ${tone}`);
    const v = el("p", "hd-kpi-v");
    v.append(el("b", "", value), el("span", "", unit));
    c.append(el("p", "hd-kpi-l", label), v, el("p", "hd-kpi-s", sub));
    return c;
  };
  wrap.append(
    card("今日解いた問題", String(s.n), "問", s.n ? `正解 ${s.ok} 問 · 正答率 ${pct(s.ok, s.n)}%` : "まだ解いていません"),
    card("今日の学習時間", String(min), "分", "回答の間隔から推定"),
    card("連続学習", String(streak), "日", streak ? "毎日続いています" : "今日から始めましょう", streak >= 3 ? "good" : ""),
    card("これまでの回答", String(total), "回", total ? `正答率 ${pct(okAll, total)}%` : "記録はまだありません"),
  );
  return wrap;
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

/* ---------- 資格ごとの進み具合 ---------- */
function progress({ latest }) {
  const box = el("section", "hd-card hd-progress");
  const goals = goalCodes().filter((c) => examIds.has(c));
  // 目標の資格 → それ以外で解いたことのある資格(解いた数の多い順)を、合わせて 4 つまで
  const tried = EXAMS.map((e) => e.code)
    .filter((c) => examIds.has(c) && !goals.includes(c))
    .map((c) => [c, [...latest.keys()].filter((id) => examIds.get(c).has(id)).length])
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c);
  const codes = [...goals, ...tried].slice(0, 4);
  const head = el("div", "hd-card-h");
  head.append(el("h2", "", "資格ごとの進み具合"));
  box.append(head);
  if (!codes.length) {
    box.append(el("p", "hd-empty", "資格問題演習で問題を解くと、資格ごとに解いた問題の数と正答率がここに表示されます。"));
    return box;
  }
  const ul = el("ul", "hd-prog-list");
  codes.forEach((c) => {
    const ids = examIds.get(c);
    const done = [...latest.values()].filter((a) => ids.has(a.id));
    const ok = done.filter((a) => a.correct).length;
    const li = el("li");
    const a = el("a", "hd-prog");
    a.href = "#practice";
    a.dataset.exam = c;
    const top = el("span", "hd-prog-top");
    top.append(el("b", "", c), el("span", "hd-prog-name", examByCode.get(c)?.name || ""), goals.includes(c) ? el("span", "hd-prog-goal", "目標") : "");
    const bar = el("span", "hd-prog-bar");
    const fill = el("i");
    fill.style.width = Math.min(100, pct(done.length, ids.size)) + "%";
    bar.append(fill);
    a.append(top, bar, el("span", "hd-prog-s", `${done.length} / ${ids.size} 問 · 直近の正答率 ${done.length ? pct(ok, done.length) + "%" : "—"}`));
    li.append(a);
    ul.append(li);
  });
  box.append(ul);
  return box;
}

/* ---------- すぐ始める ---------- */
function quick({ latest }) {
  const box = el("section", "hd-card hd-quick");
  const head = el("div", "hd-card-h");
  head.append(el("h2", "", "すぐ始める"));
  const wrong = [...latest.values()].filter((a) => !a.correct).length;
  const poolDone = [...latest.keys()].filter((id) => poolIds.has(id)).length;
  const items = [
    { t: "資格試験の問題", s: `${questions.length.toLocaleString()} 問から出題`, go: "practice", kind: "exam", tone: "mint" },
    { t: "新規問題", s: `SAA・SAP・SOA ${poolQuestions.length.toLocaleString()} 問 · 解いた ${poolDone} 問`, go: "practice", kind: "pool", tone: "sky" },
    { t: "間違えた問題を解き直す", s: wrong ? `直近が不正解の問題 ${wrong} 問` : "今は不正解の問題はありません", go: "practice", review: true, tone: "pink" },
    { t: "構築問題", s: "構成図を組み立てて答える", go: "build", tone: "sand" },
    { t: "コマンド・ポリシー演習", s: "CLI とポリシーを書いて覚える", go: "command-lab", tone: "sand" },
  ];
  const ul = el("ul", "hd-quick-list");
  items.forEach((it) => {
    const li = el("li");
    const a = el("a", `hd-quick-item ${it.tone}`);
    a.href = "#" + it.go;
    a.append(el("b", "", it.t), el("small", "", it.s), el("span", "hd-arrow", "→"));
    if (it.kind || it.review)
      a.addEventListener("click", () => {
        // 資格問題演習を開いたあと、種類の切り替え・復習タブを押す(practice.js のボタンをそのまま使う)
        setTimeout(() => {
          if (it.kind) document.querySelector(`#quiz-kind [data-kind="${it.kind}"]`)?.click();
          if (it.review) {
            const tab = $("rec-tab-review");
            tab?.click();
            tab?.closest(".setup-records")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 60);
      });
    li.append(a);
    ul.append(li);
  });
  box.append(head, ul);
  return box;
}

/* ---------- 描画 ---------- */
function render() {
  const page = $("home-dash");
  if (!page) return;
  const data = collect();
  const grid = el("div", "hd-grid");
  const main = el("div", "hd-col");
  main.append(week(data), progress(data));
  const side = el("div", "hd-col");
  side.append(quick(data));
  grid.append(main, side);
  const rec = el("div", "hd-records");
  rec.append(recordList());
  page.replaceChildren(hero(data), kpis(data), grid, rec);
}
// 資格ごとの進み具合: その資格を選んだ状態で資格問題演習を開く
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("#home-dash .hd-prog");
  if (!a) return;
  const c = a.dataset.exam;
  setTimeout(() => {
    document.querySelector('#quiz-kind [data-kind="exam"]')?.click();
    const sel = $("quiz-cert");
    if (sel && [...sel.options].some((o) => o.value === c)) {
      sel.value = c;
      sel.dispatchEvent(new Event("change"));
    }
  }, 60);
});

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
