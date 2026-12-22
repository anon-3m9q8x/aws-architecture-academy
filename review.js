// 日ごとの演習記録と「前日の復習」。
// 記録 … 資格問題演習・サービス知識問題の回答履歴（aaa.practice.attempts.v1）を日付ごとにまとめる（端末の現地時間）。
// 復習で間違えた問題 … 前日の復習を解き終えたあと、今日の復習で間違えた問題（最後の回答が不正解のもの）を、正解するまで解き直せる。
// 前日の復習 … 毎日、直近の学習日（今日より前で回答がある最後の日）に解いた問題から復習セットを作る。
//   その日、各問題を最初に解いた回答（＝その日の 1 回目）を問題ごとに記録し、1 回目に不正解だった問題を中心に出題する。
//   ①1 回目に不正解だった問題（すべて。その日のうちに解き直して正解していても含める）②1 回目は正解したが、その日の解き直しで間違えた問題
//   ③類題（同じ試験・同じ論点の未回答の問題。無ければ同じサービスが登場する問題）④1 回目で正解した問題の一部（定着の確認）
//   セットはその日のうちは変わらないよう aaa.review.v1 に保存し、アカウントに同期する。
//   「その日の 1 回目」は、同じ日・同じ問題の回答のうち at が最も早いもの。新しい回答には dayFirst（true / false）も保存しているが、
//   過去の履歴や端末間の同期でも結果が変わらないよう、集計は常に at から導出する（at が同時刻のときだけ dayFirst: true を優先）。
import { store } from "./storage.js";
import { questions } from "./data/questions.js?v=20261222pooltab";
import { serviceQuestions } from "./data/service-questions.js?v=20261209review2";
import { servicesIn } from "./data/service-terms.js";
import { primaryExam } from "./data/exams.js";

const KEY = "aaa.review.v1";
const ATT = "aaa.practice.attempts.v1";
const MAX = 40;
const all = [...questions, ...serviceQuestions];
export const qById = new Map(all.map((q) => [q.id, q]));
// 新規問題はあとから読み込まれる(data/pool-questions.js)。読み込まれたら記録・復習の対象に加える
window.addEventListener("pool-ready", (e) => {
  e.detail.list.forEach((q) => qById.set(q.id, q));
  queueMicrotask(() => window.dispatchEvent(new Event("learning-update")));
});
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
/* pure:start — ここから pure:end までは DOM・保存領域に依存しない（tests/review-first.test.cjs で検証） */
const pad = (n) => String(n).padStart(2, "0");
export const ymd = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
/** 時刻順（at が同じなら、その日の 1 回目として保存された回答を先に） */
const byTime = (a, b) => Date.parse(a.at) - Date.parse(b.at) || Number(b.dayFirst === true) - Number(a.dayFirst === true);
/** この回答が「その日（端末の現地日付）にその問題を最初に解いた回答」か。prev = これまでの回答履歴 */
export function isDayFirst(prev, id, at = new Date()) {
  const d = ymd(new Date(at));
  return !prev.some((a) => a && a.id === id && ymd(new Date(a.at)) === d);
}
/** 日付 → その日に解いた問題（最初に解いた順）
 *  [{ id, n（回答回数）, ok（正解数）, last（最後の結果）, wrong（その日に 1 回でも間違えたか）, firstOk（その日の 1 回目が正解か）, firstAt（1 回目の時刻） }] */
export function dayRecords(atts = readAttempts()) {
  const days = new Map();
  [...atts].sort(byTime).forEach((a) => {
    const d = ymd(new Date(a.at));
    const m = days.get(d) || days.set(d, new Map()).get(d);
    const r = m.get(a.id) || m.set(a.id, { id: a.id, n: 0, ok: 0, last: false, wrong: false, firstOk: a.correct, firstAt: a.at }).get(a.id);
    r.n++;
    if (a.correct) r.ok++;
    else r.wrong = true;
    r.last = a.correct;
  });
  const out = new Map();
  [...days.keys()].sort().reverse().forEach((d) => out.set(d, [...days.get(d).values()]));
  return out;
}
/** その日の 1 回目の正答数 */
export const firstOkCount = (recs) => recs.filter((r) => r.firstOk).length;
/** 復習セットの並び: 1 回目に不正解（全件・先頭）→ 解き直しで不正解 → 類題 → 1 回目で正解した問題の一部。
 *  similarFor(id) は類題の id（無ければ null）。shuffle(配列) は並べ替えた配列を返す。max は全体の上限 */
export function pickReview(recs, similarFor, shuffle, max) {
  const wrong = recs.filter((x) => !x.firstOk).map((x) => x.id);
  const later = recs.filter((x) => x.firstOk && x.wrong).map((x) => x.id);
  const right = shuffle(recs.filter((x) => x.firstOk && !x.wrong).map((x) => x.id));
  const similar = [];
  for (const id of [...wrong, ...later]) {
    if (similar.length >= 10) break;
    const s = similarFor(id);
    if (s && !similar.includes(s)) similar.push(s);
  }
  // 1 回目で正解した問題は 3 分の 1（最低 3 問・最大 8 問）を確認用に入れる
  const keep = right.slice(0, Math.min(8, Math.max(Math.min(3, right.length), Math.ceil(right.length / 3))));
  const w = shuffle(wrong.slice(0, max));
  const l = later.slice(0, Math.max(0, max - w.length));
  const s = similar.slice(0, Math.max(0, max - w.length - l.length));
  const k = keep.slice(0, Math.max(0, max - w.length - l.length - s.length));
  const kinds = {};
  w.forEach((id) => (kinds[id] = "wrong"));
  l.forEach((id) => (kinds[id] = "later"));
  s.forEach((id) => (kinds[id] = "similar"));
  k.forEach((id) => (kinds[id] = "right"));
  return { ids: [...w, ...l, ...s, ...k], kinds };
}
/** 本番形式の結果 [{ at, exam, correct, total }] → 日付ごとのいちばん高い点数(正答率が同じなら正解数の多いほう) */
export function bestMockByDay(mocks) {
  const best = new Map();
  for (const m of Array.isArray(mocks) ? mocks : []) {
    if (!m || !Number.isFinite(Date.parse(m.at)) || !(m.total > 0) || !(m.correct >= 0)) continue;
    const d = ymd(new Date(m.at));
    const b = best.get(d);
    const r = m.correct / m.total;
    if (!b || r > b.correct / b.total || (r === b.correct / b.total && m.correct > b.correct)) best.set(d, m);
  }
  return best;
}
/* pure:end */
const today = () => ymd(new Date());
const WD = ["日", "月", "火", "水", "木", "金", "土"];
export const mdw = (s) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}(${WD[new Date(s + "T00:00:00").getDay()]})`;

export function readAttempts() {
  try {
    const a = store.get(ATT, []);
    return Array.isArray(a) ? a.filter((x) => x && qById.has(x.id) && typeof x.correct === "boolean" && Number.isFinite(Date.parse(x.at))) : [];
  } catch {
    return [];
  }
}

/* ---------- 前日の復習セット ---------- */
function rng(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (a, r) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
function similarOf(q, answered, taken, r) {
  const ok = (x) => x.id !== q.id && !answered.has(x.id) && !taken.has(x.id);
  if (q.kind === "service") {
    const c = serviceQuestions.filter((x) => ok(x) && x.service === q.service);
    return c.length ? c[Math.floor(r() * c.length)] : null;
  }
  const code = primaryExam(q);
  const same = questions.filter((x) => ok(x) && x.exams[code] && x.topic === q.topic);
  if (same.length) return same[Math.floor(r() * same.length)];
  const svc = servicesIn(q.concept || "", q.prompt || "").slice(0, 3);
  if (!svc.length) return null;
  const near = questions.filter((x) => ok(x) && x.exams[code] && servicesIn(x.concept || "").some((s) => svc.includes(s)));
  return near.length ? near[Math.floor(r() * near.length)] : null;
}
function build(from, recs, atts) {
  const r = rng(today() + from);
  const answered = new Set(atts.map((a) => a.id));
  const taken = new Set(recs.map((x) => x.id));
  const similarFor = (id) => {
    const q = similarOf(qById.get(id), answered, taken, r);
    if (q) taken.add(q.id);
    return q ? q.id : null;
  };
  const { ids, kinds } = pickReview(recs, similarFor, (a) => shuffle(a, r), MAX);
  // v: 2 = 1 回目に不正解だった問題を中心にしたセット（それより前に保存されたセットは v が無い）
  return { v: 2, date: today(), from, ids, kinds, size: recs.length, firstOk: firstOkCount(recs) };
}
/** 今日の復習セット（前の学習日が無ければ null） */
export function reviewSet() {
  const atts = readAttempts();
  const t = today();
  const saved = store.get(KEY, null);
  if (saved && saved.date === t && Array.isArray(saved.ids) && saved.ids.every((id) => qById.has(id))) return saved;
  const days = dayRecords(atts);
  const from = [...days.keys()].find((d) => d < t);
  if (!from) return null;
  const set = build(from, days.get(from), atts.filter((a) => ymd(new Date(a.at)) < t));
  if (!set.ids.length) return null;
  if (Number.isInteger(saved?.pick)) set.pick = saved.pick; // 選んだ出題数は日をまたいで引き継ぐ
  store.set(KEY, set);
  return set;
}
/** 今日の実施状況: done（今日解いた問題数）, correct（そのうち直近が正解）
 *  missed（今日の復習で 1 回でも間違えた問題）, retry（そのうち、最後の回答がまだ不正解の問題 = 解き直しが必要） */
export function reviewProgress(set, atts = readAttempts()) {
  const t = today(), ids = new Set(set.ids);
  const last = new Map(), missed = new Set();
  [...atts].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).forEach((a) => {
    if (!ids.has(a.id) || ymd(new Date(a.at)) !== t) return;
    last.set(a.id, a.correct);
    if (!a.correct) missed.add(a.id);
  });
  const order = set.ids.filter((id) => missed.has(id));
  return {
    done: last.size,
    correct: [...last.values()].filter(Boolean).length,
    total: set.ids.length,
    doneIds: new Set(last.keys()),
    missed: order,
    retry: order.filter((id) => last.get(id) === false),
  };
}
/** 今日の復習で間違えた問題のうち、まだ正解していない問題を解き直す */
export function startRetry() {
  const set = reviewSet();
  if (!set) return;
  const p = reviewProgress(set);
  const ids = p.retry.length ? p.retry : p.missed;
  startIds(ids, `前日の復習で間違えた問題（${ids.length} 問）`);
}
export function startIds(ids, label) {
  if (!ids.length) return;
  window.dispatchEvent(new CustomEvent("practice-preset", { detail: { ids, label } }));
  $("quiz-start")?.click();
  if (location.hash !== "#practice") location.hash = "practice";
}
/** limit を指定すると、その問題数だけ出題する（未指定 = 残り全部） */
export function startReview(limit) {
  const set = reviewSet();
  if (!set) return;
  const p = reviewProgress(set);
  const rest = set.ids.filter((id) => !p.doneIds.has(id));
  const ids = rest.length ? rest : set.ids;
  startIds(limit > 0 ? ids.slice(0, limit) : ids, `前日の復習（${mdw(set.from)} の問題から）`);
}
const PICKS = [5, 10, 20, 30];
/** 出題数の選択（5・10・20・30 問・すべて）。選んだ数は aaa.review.v1 の pick に保存（0 = すべて）。残りより多い数は残り全部を出題する */
function pickSelect(set, left) {
  const sel = el("select", "plan-pick");
  sel.setAttribute("aria-label", "出題数");
  PICKS.forEach((n) => sel.append(new Option(n < left ? `${n} 問` : `${n} 問（残り ${left} 問すべて）`, String(n))));
  sel.append(new Option(`すべて（${left} 問）`, "0"));
  sel.value = PICKS.includes(set.pick) ? String(set.pick) : "0";
  sel.addEventListener("change", () => {
    const cur = store.get(KEY, null);
    if (cur && cur.date === set.date) store.set(KEY, { ...cur, pick: Number(sel.value) });
  });
  return sel;
}
const KIND_LABEL = { wrong: "1回目に不正解", later: "解き直しで不正解", similar: "類題", right: "1回目で正解した問題の確認" };
const KIND_LABEL_V1 = { wrong: "間違えた問題", similar: "類題", right: "正解の確認" }; // 改修前に保存された今日のセット用
export function reviewSummary(set) {
  const label = set.v === 2 ? KIND_LABEL : KIND_LABEL_V1;
  const c = {};
  Object.keys(label).forEach((k) => (c[k] = 0));
  set.ids.forEach((id) => set.kinds?.[id] in c && c[set.kinds[id]]++);
  return Object.entries(c).filter(([, n]) => n).map(([k, n]) => `${label[k]} ${n}`).join("・");
}

/** 前日の復習のカード（資格問題演習の設定画面で使う） */
export function reviewCard(cls = "") {
  const set = reviewSet();
  const box = el("div", `review-card ${cls}`);
  if (!set) {
    box.classList.add("empty");
    box.append(el("span", "review-ic", "🔁"), el("p", "review-txt", "前日の復習：問題を解いた翌日から、前の学習日に解いた問題をもとに復習問題を毎日作ります。その日の 1 回目に不正解だった問題を中心に出題し、類題と 1 回目で正解した問題の確認を加えます。"));
    return box;
  }
  const p = reviewProgress(set);
  const txt = el("div", "review-txt");
  const head = el("p", "review-h");
  head.append(el("b", "", "🔁 前日の復習"), document.createTextNode(` ${mdw(set.from)} に解いた ${set.size} 問から ${set.ids.length} 問を作成`));
  const bar = el("span", "review-bar");
  const fill = el("i");
  fill.style.width = Math.round((p.done / p.total) * 100) + "%";
  bar.append(fill);
  const lead = set.v === 2 ? `1回目に不正解だった問題を中心に出題${Number.isInteger(set.firstOk) ? `（${mdw(set.from)} の 1回目の正答 ${set.firstOk} / ${set.size} 問）` : ""}` : "";
  txt.append(head, ...(lead ? [el("small", "", lead)] : []), el("small", "", reviewSummary(set)), bar, el("small", "", `今日 ${p.done} / ${p.total} 問を実施${p.done ? `（正解 ${p.correct}）` : ""}${p.done >= p.total ? " ✓ 完了" : ""}`));
  const fin = p.done >= p.total;
  const b = el("button", fin ? "goal-btn" : "button primary", fin ? "もう一度解く" : p.done ? "続きから" : "復習を始める");
  b.type = "button";
  const left = fin ? p.total : p.total - p.done;
  const sel = pickSelect(set, left);
  b.addEventListener("click", () => startReview(Number(sel.value)));
  const go = el("div", "plan-go-box");
  go.append(sel, b);
  box.append(txt, go);
  // 復習を解き終えたら: 復習の中で間違えた問題を、正解するまで解き直す
  if (fin && p.missed.length) {
    const row = el("div", `review-retry${p.retry.length ? "" : " clear"}`);
    const info = el("div", "review-retry-t");
    if (p.retry.length) {
      info.append(el("b", "", `✏️ 復習で間違えた問題を解き直す`), el("small", "", `間違えた ${p.missed.length} 問のうち、まだ正解していない問題が ${p.retry.length} 問あります。正解するとここから外れます。`));
      const rb = el("button", "button primary", `解き直す（${p.retry.length} 問）`);
      rb.type = "button";
      rb.addEventListener("click", startRetry);
      row.append(info, rb);
    } else {
      info.append(el("b", "", `✓ 復習で間違えた ${p.missed.length} 問をすべて解き直しました`), el("small", "", "もう一度確認したいときは、間違えた問題だけをまとめて解けます。"));
      const rb = el("button", "goal-btn", `もう一度（${p.missed.length} 問）`);
      rb.type = "button";
      rb.addEventListener("click", startRetry);
      row.append(info, rb);
    }
    box.classList.add("has-retry");
    box.append(row);
  }
  return box;
}

/** 日ごとに解いた問題の一覧。各日の不正解は開いたときに描画する。 */
export function recordList(limit = 21) {
  const atts = readAttempts();
  const days = dayRecords(atts);
  // 問題ごとの最新の結果(日をまたいで、いちばん新しい回答)。解き直して正解になった問題は一覧から消す
  const latestOk = new Map();
  [...atts].sort(byTime).forEach((a) => latestOk.set(a.id, a.correct));
  // その日の 1 回目に不正解で、まだ正解し直していない問題。これが 0 になるまで、その日の記録を残して解き直しを繰り返す
  const open_ = (r) => !r.firstOk && latestOk.get(r.id) === false;
  const wrap = el("section", "record-list panel");
  const h = el("div", "plan-cal-h");
  // 不正解が残っている日だけを表示する(すべて解き直して正解した日・不正解がなかった日は消す)
  // 本番形式で解いた日は、不正解がなくなっても点数(その日のいちばん高い点数)を残す
  const mocks = bestMockByDay(store.get("aaa.practice.mocks.v1", []));
  const pending = [...days.entries()].filter(([d, recs]) => recs.some(open_) || mocks.has(d));
  h.append(el("h2", "", "日ごとに解いた問題"), el("span", "plan-legend", `不正解が残っている日 ${pending.filter(([, recs]) => recs.some(open_)).length} 日`));
  wrap.append(h);
  if (!days.size && !mocks.size) {
    wrap.append(el("p", "plan-note-s", "資格問題演習で問題を解くと、不正解だった問題が日ごとに記録されます。解き直して正解すると消えます。"));
    return wrap;
  }
  if (!pending.length) {
    wrap.append(el("p", "plan-note-s", "不正解だった問題は、すべて解き直して正解しました。新しく間違えた問題があると、その日の記録がここに表示されます。"));
    return wrap;
  }
  const entries = el("div", "record-days");
  wrap.append(entries);
  pending.slice(0, limit).forEach(([d, recs]) => {
    const det = el("details", "record-day");
    det.dataset.date = d;
    const firstNgN = recs.filter((r) => !r.firstOk).length;
    const first = firstOkCount(recs);
    const sum = el("summary");
    const mk = mocks.get(d);
    const leftN = recs.filter(open_).length;
    if (mk) {
      const t = el("span", "rec-mock", `模試 ${mk.correct} / ${mk.total}（${Math.round((mk.correct / mk.total) * 100)}%）`);
      t.title = `この日に本番形式で解いたうち、いちばん高い点数${mk.exam ? `(${mk.exam})` : ""}`;
      sum.append(el("b", "", mdw(d) + (d === today() ? " 今日" : "")), t);
      if (!leftN) {
        sum.append(el("span", "muted", "不正解はすべて解き直し済み"));
        det.append(sum);
        det.addEventListener("toggle", () => {
          if (!det.open || det.dataset.ready) return;
          det.dataset.ready = "1";
          det.append(el("p", "plan-note-s record-note", "この日に 1 回目で不正解だった問題は、すべて解き直して正解しました。本番形式の点数だけを残しています。"));
        });
        entries.append(det);
        return;
      }
    } else sum.append(el("b", "", d === today() ? "今日間違えた問題" : mdw(d)));
    sum.append(el("span", "", `${recs.length} 問`), el("span", first / recs.length >= 0.8 ? "rec-good" : first / recs.length < 0.6 ? "rec-bad" : "", `1回目の正答 ${first} / ${recs.length}（${Math.round((first / recs.length) * 100)}%）`), el("span", "rec-bad", `残りの不正解 ${recs.filter(open_).length} / ${firstNgN} 問`));
    det.append(sum);
    det.addEventListener(
      "toggle",
      () => {
        if (!det.open || det.dataset.ready) return;
        det.dataset.ready = "1";
        const acts = el("div", "record-acts");
        const left = recs.filter(open_);
        if (left.length) {
          const w = el("button", "goal-btn", `1回目に不正解だった問題を解き直す(残り ${left.length} 問)`);
          w.type = "button";
          w.addEventListener("click", () => startIds(left.map((r) => r.id), `${mdw(d)} の 1回目に不正解だった問題`));
          acts.append(w);
        }
        // 正解した問題は表示しない。不正解だった問題も、解き直して正解したら消える
        const ul = el("ul", "record-qs");
        left.forEach((r) => {
          const q = qById.get(r.id);
          const li = el("li", "ng");
          li.append(el("span", "rec-mark", "×"), el("span", "rec-code", q.kind === "service" ? "サービス" : primaryExam(q) || ""));
          const btn = el("button", "rec-q", q.concept || q.topic || q.prompt.slice(0, 40));
          btn.type = "button";
          btn.title = "この問題を解き直す\n" + q.prompt.slice(0, 120);
          btn.addEventListener("click", () => startIds([r.id], `${mdw(d)} の問題`));
          li.append(btn, el("small", "", `1回目 ${r.firstOk ? "○" : "✕"}${r.n > 1 ? ` · ${r.n} 回（正解 ${r.ok}）` : ""}`));
          ul.append(li);
        });
        const fixed = firstNgN - left.length;
        const note = `1回目に不正解だった ${firstNgN} 問がすべて正解になるまで、この日の記録が残ります。解き直して正解した問題は一覧から消えます${fixed ? `(解き直し済み ${fixed} 問)` : ""}。`;
        const p = el("p", "plan-note-s record-note", note);
        det.append(acts, p, ul);
      },
    );
    entries.append(det);
  });
  return wrap;
}

/* ---------- 資格問題演習の設定画面に表示 ---------- */
function renderPractice() {
  const holder = $("review-box");
  if (!holder) return;
  const retry = reviewCard().querySelector(".review-retry");
  holder.replaceChildren(...(retry ? [retry] : []));
  // 日ごとに解いた問題(資格問題演習の「日ごとの記録」タブ)
  $("days-box")?.replaceChildren(recordList());
}
let dirty = true;
window.addEventListener("learning-update", () => {
  if ($("practice")?.hidden === false && $("practice-setup")?.hidden === false) renderPractice();
  else dirty = true;
});
window.addEventListener("route-change", (e) => {
  if (e.detail?.page === "practice" && dirty) {
    dirty = false;
    renderPractice();
  }
});
// 演習の結果から設定画面に戻ったときも最新にする
new MutationObserver(() => $("practice-setup") && !$("practice-setup").hidden && renderPractice()).observe($("practice-setup") || document.body, { attributes: true, attributeFilter: ["hidden"] });
renderPractice();
