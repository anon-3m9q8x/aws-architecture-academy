import {TECHNICAL_REVIEWS} from "./data/technical-review.js?v=20261211pj";
import { store } from "./storage.js";
import { POOL_COUNT, isPoolId, poolLoaded, loadPool } from "./data/pool-questions.js?v=20261225pool";
import { questions, DIFFICULTY, loadWhy, loadExplanations } from "./data/questions.js?v=20261222pooltab";
import { legacyQuestions, isDedicated, isCurrentDedicated } from "./data/dedicated-mocks.js?v=20261211audit";
import {dedicatedSets,dedicatedQuestions,MOCK_VERSION,mockSetStatus,readinessCodes} from "./data/mock/current-forms.js?v=20261211audit";
import {chooseScored,simulationScore,readinessEvidence} from "./data/mock/exam-operation.js?v=20261209exp";
import {specialistQuestions} from "./data/mock/specialist-cases.js?v=20261211audit";
import { auditMock, diagnosticSlices, partitionSession, assessmentSection } from "./data/mock/audit.js?v=20261209exp";
import { buildObservation, makeExport } from "./data/mock/validation.js?v=20261209";
import { reservedQuestions } from "./data/readiness-cases.js?v=20261211audit";
import { UPPER, unseenPlan, diagnose, shuffle, mixedPlan } from "./readiness-engine.js?v=20261208m";
import { judgePass, backtestJudgment, pct as judgePct } from "./pass-judgment.js?v=20261211b";
import { specChangesFor, specChangesByDate } from "./data/spec-changes.js?v=20261211";
import {formatOf, formatLabel, slotToken, slotChoice, complete, grade} from "./data/question-formats.js";
import { serviceQuestions } from "./data/service-questions.js?v=20261209review2";
import { expertQuestions as existingExpertQuestions, loadExpertExplanations } from "./data/expert-questions.js?v=20261222pooltab";
const expertQuestions=[...existingExpertQuestions,...specialistQuestions];
import { questionNumber, normalizeQuestionNumber } from "./data/question-number.js";
import { BUILD } from "./data/build.js";
import { LAB_QUESTIONS } from "./data/command-lab/index.js";
// 複合演習(学習用)は削除済み。履歴に残る kind:"composite" の記録は問題が見つからないものとして読み飛ばす
import { byId as svcById } from "./services.js";
import { findServices, servicesIn } from "./data/service-terms.js";
import { findTerms, termButton, termById, termify } from "./glossary.js?v=20261225round";
import { textRows, textBlocks } from "./text-lists.js?v=20261225round";
import { relatedOperationIds } from "./data/aws-operation-terms.js?v=20261224detail";
import { EXAMS, LEVELS, examByCode, probability, probBand, primaryExam, TIER } from "./data/exams.js";
// 受験終了日を過ぎた旧版の試験か(端末の日付で判定)
const retired = (e) => { if (!e?.retire) return false; const d = new Date(); return e.retire < `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/* 学習重要度 S/A/B/C: 公式試験ガイドの分野配点と論点の頻出度から出す内部スコア(probability)を段階に変換する。
   数値(%)は出題予測として表示しない。フィルタ値 high/mid/low は保存データ互換のため維持(high=S・A, mid=B, low=C)。 */

const IMPORTANCE_NOTE ="学習重要度はサイト独自の目安で、AWS公式の出題確率ではありません。重要度が低い論点も出題され得ます。";
function importanceOf(q, code) {
  const p = probability(q, code);
  if (p === null || p === undefined) return null;
  return p >= 95 ? "S" : p >= 85 ? "A" : p >= 60 ? "B" : "C";
}
function importanceReason(q, code) {
  const ex = examByCode.get(code);
  const [d, tier] = q.exams?.[code] || [];
  const w = ex?.domains[d - 1]?.[1];
  return `公式試験ガイドの分野配点 ${w ?? "?"}% と論点の頻出度(${TIER[tier]?.[0] || "標準の論点"})からサイト独自に推定。${IMPORTANCE_NOTE}`;
}
/* index.html 側の旧文言(注意書き)を実行時に学習重要度の表現へ置き換える */
function relabelImportanceUi() {
  document.querySelectorAll(".study-notice b").forEach((b) => {
    if (!b.textContent.includes("出題確率")) return;
    let n = b.nextSibling;
    if (n && n.nodeType === 3) n.textContent = " 公式試験ガイドの分野配点と、その論点が分野内で占める頻出度から S/A/B/C の段階で示しています。";
    b.textContent = IMPORTANCE_NOTE;
  });
  document.querySelectorAll("small").forEach((sm) => {
    if (sm.textContent.includes("出題確率")) sm.textContent = sm.textContent.replace("出題確率つき", "学習重要度つき");
  });
}
relabelImportanceUi();
/* 解答後に表示する仕様変更(data/spec-changes.js) */
function specChangeBox(q) {
  const list = specChangesFor([q.prompt, q.concept, q.explanation, ...(q.choices || []).map((c) => c.text)].join(" "));
  if (!list.length) return null;
  const box = el("div", "spec-change");
  box.append(el("p", "spec-change-h", "仕様変更"));
  for (const c of list) {
    const item = el("div", "spec-change-item");
    item.append(el("p", "", c.date + " · " + c.service + "：" + c.title), el("p", "muted", "以前：" + c.before), el("p", "", "現在：" + c.after), el("p", "score-note", "試験では：" + c.exam));
    const a = el("a", "source-link", "公式の発表 ↗"); a.href = c.source; a.target = "_blank"; a.rel = "noopener noreferrer"; item.append(a);
    box.append(item);
  }
  return box;
}
function specChangeLog() {
  const d = el("details", "rd-history spec-change-log");
  d.append(el("summary", "", "AWS の仕様変更の記録(" + specChangesByDate().length + " 件)"));
  const ul = el("ul", "rd-domain");
  for (const c of specChangesByDate()) ul.append(el("li", "", c.date + " · " + c.service + "：" + c.title + "。" + c.after));
  d.append(ul);
  return d;
}
const REPORT_BASE = "https://github.com/anon-3m9q8x/aws-architecture-academy/issues/new";
/* 解答後に表示する教材情報(ID・検証ステータス・試験コード・誤り報告) */
function contentMeta(q) {
  const box = el("div", "content-meta");
  const id = String(q.id ?? "");
  box.append(el("span", "content-meta-h", "教材情報"), el("code", "question-number", questionNumber(id)));
  const reviewed = TECHNICAL_REVIEWS[id];
  const v = reviewed ? {status:"AIによる選択肢別の公式資料照合（独立査読前）",date:reviewed.date} : q.verification;
  const vText = v ? (typeof v === "string" ? v : [v.status, v.note || v.date].filter(Boolean).join(" · ")) : "未検証（AI作成・公式仕様との個別照合前）";
  box.append(el("span", `content-meta-status${v ? "" : " unverified"}`, `検証: ${vText}`));
  const codes = Object.keys(q.exams || {});
  box.append(el("span", "", codes.length ? `試験 ${codes.join(" / ")}` : isSvc(q) ? "サービス知識(試験外)" : "試験 —"));
  const srcs = reviewed ? reviewed.sources : Array.isArray(q.sources) ? q.sources : q.sources ? [q.sources] : q.source ? [q.source] : [];
  srcs.slice(0, reviewed ? srcs.length : 3).forEach((src, i) => {
    const url = typeof src === "string" ? src : src?.url;
    if (!url || !/^https?:\/\//.test(url)) return;
    const a = el("a", "", typeof src === "object" && src.title ? `${src.title} ↗` : `出典${srcs.length > 1 ? i + 1 : ""} ↗`);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    box.append(a);
  });
  if (reviewed) box.append(el("p","",reviewed.note));
  const rep = el("a", "content-report", "誤りを報告 ↗");
  rep.href = `${REPORT_BASE}?template=content-error.yml&title=${encodeURIComponent("[誤情報] " + id)}&content_id=${encodeURIComponent(id)}`;
  rep.target = "_blank";
  rep.rel = "noopener";
  box.append(rep);
  return box;
}
import { rateTag, rateSummary, chosenAlert } from "./choice-rate.js?v=20261222pooltab";
import { shuffledOrder, labelsFor } from "./ui.js";
import { goalCodes, goalDate, haveCodes, daysLeft, focusOn, setFocus, openGoalDialog } from "./goal.js?v=20261117c";
import { diagramOn, setDiagram, syncToggle } from "./qdiagram.js?v=20261225round";
import { fillQx } from "./qx.js?v=20261225round";
import { rebuildMarks } from "./svc-marks.js?v=20261218marks";
// 「復習」「日ごとの記録」タブ(review.js)。ホームから外したあと読み込まれていなかったため、演習と一緒に読み込む
import "./review.js?v=20261222pooltab";
const $ = (id) => document.getElementById(id);
const key = "aaa.practice.attempts.v1";
const LETTERS = "12345678"; // 選択肢の番号(1 から)
document
  .querySelectorAll("[data-question-count]")
  .forEach((n) => (n.textContent = questions.length));
// 資格試験の問題と、サービス知識問題(別枠)。回答履歴は両方まとめて保存する
// 上級チャレンジ(試験より難しい問題)も別枠として同じ仕組みで出題する
const allQuestions = [...questions, ...serviceQuestions, ...expertQuestions];
const questionMap = new Map([...allQuestions, ...reservedQuestions, ...legacyQuestions, ...dedicatedQuestions].map((q) => [q.id, q]));
const otherQuestionRoutes = new Map([
  ...BUILD.map((q) => [normalizeQuestionNumber(q.id), `build/${q.id}`]),
  ...LAB_QUESTIONS.map((q) => [normalizeQuestionNumber(q.id), `command-lab/${q.id}`]),
]);
let kind = "exam"; // 演習の種類: exam = 資格試験の問題 / service = サービス知識(試験外) / expert = 上級チャレンジ(試験より難しい) / pool = 追加問題(SAA・SAP・SOA。資格を選んだときに読み込む)
const isSvc = (q) => q.kind === "service";
const isExpert = (q) => q?.kind === "expert";
const isPool = (q) => q?.kind === "pool";
// 追加問題の難易度の呼び名(難易度 2 / 3 / 4 = 通常 / 上級 / 最高)
const POOL_DIFF = ["", "", "通常", "上級", "最高"];
const diffName = (q) => (isPool(q) ? POOL_DIFF[q.difficulty] : DIFFICULTY[q.difficulty]);
/** 資格ごとの実施数・定着度に含めない別枠の問題(上級チャレンジ・追加問題など) */
const isExtra = (q) => isExpert(q) || isPool(q) || q?.kind === "reserved";
const bankQ = () => (kind === "service" ? serviceQuestions : kind === "expert" ? expertQuestions : kind === "pool" ? [...poolLoaded.values()].flat() : questions);
const expertQs = new Map();
expertQuestions.forEach((q) => Object.keys(q.exams).forEach((c) => (expertQs.get(c) || expertQs.set(c, []).get(c)).push(q)));
/** 選択中の種類での、資格ごとの問題(通常の問題 / 上級チャレンジ) */
const qsOf = (code) => (kind === "expert" ? expertQs : kind === "pool" ? poolLoaded : examQs).get(code) || [];
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
let attempts = [];
// 出題から外した問題(data/question-set.json に無いもの)の回答は集計に使わないが、履歴としてはそのまま残す
let retiredAttempts = [];
const saveAttempts = () => store.set(key, retiredAttempts.length ? [...retiredAttempts, ...attempts].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : attempts);
try {
  const data = store.get(key, []);
  if (Array.isArray(data)) {
    retiredAttempts = data.filter((a) => a && typeof a.id === "string" && !questionMap.has(a.id) && typeof a.correct === "boolean" && Number.isFinite(Date.parse(a.at)));
    attempts = data.filter(
      (a) =>
        a &&
        questionMap.has(a.id) &&
        typeof a.correct === "boolean" &&
        Number.isFinite(Date.parse(a.at)),
    );
  }
} catch {
  $("storage-warning").hidden = false;
}

/* ---------- 回答履歴の集計(回答のたびに全件を数え直さないよう、追加分だけ反映する) ---------- */
// 資格ごとの問題(examProgress・概要表示で何度も使う)
const examQs = new Map();
questions.forEach((q) => Object.keys(q.exams).forEach((c) => (examQs.get(c) || examQs.set(c, []).get(c)).push(q)));
const lastMap = new Map(), // 問題 → 直近の回答
  wrongMap = new Map(), // 問題 → 誤答回数
  totalMap = new Map(), // 問題 → 回答回数
  examDone = new Map(), // 資格 → 解いた問題数(重複なし)
  examAnswers = new Map(); // 資格 → 回答回数
let correctTotal = 0;
const histMap = new Map(); // 問題 → [回答日時, 正解か] の一覧(定着度の判定に使う)
function indexAttempt(a) {
  const q = questionMap.get(a.id);
  const h = histMap.get(a.id) || histMap.set(a.id, []).get(a.id);
  h.push([a.at, a.correct]);
  if (h.length > 1 && h[h.length - 2][0] > a.at) h.sort((x, y) => (x[0] < y[0] ? -1 : 1));
  const first = !lastMap.has(a.id);
  lastMap.set(a.id, a);
  totalMap.set(a.id, (totalMap.get(a.id) || 0) + 1);
  if (a.correct) correctTotal++;
  else wrongMap.set(a.id, (wrongMap.get(a.id) || 0) + 1);
  if (isExtra(q)) return; // 上級チャレンジは資格ごとの実施数に含めない(別枠)
  for (const c of Object.keys(q?.exams || {})) {
    examAnswers.set(c, (examAnswers.get(c) || 0) + 1);
    if (first) examDone.set(c, (examDone.get(c) || 0) + 1);
  }
}
attempts.forEach(indexAttempt);

/* ---------- 解説の文章: 根拠ライン・サービス名のリンク ---------- */
const NUM = "①②③④⑤⑥⑦⑧⑨";
/** 文章にサービス名のリンクを付ける(図鑑へ移動し、戻るボタンで演習へ戻れる) */
// 用語のボタンは、問題文から各解説まで同じ用語が出てくるたびに付ける(どこからでも詳細解説を開ける)。
// termify の seen に「何も覚えない」集合を渡して、2 回目以降もボタンにする
const EVERY_TIME = { has: () => false, add: () => {} };
function linkify(text, parent) {
  let p = 0;
  // サービス名(図鑑へのリンク)と用語(解説のボタン)を、重ならないように順に置く
  const spans = [...findServices(text).map((x) => ({ ...x, k: "svc" })), ...findTerms(text).map((x) => ({ ...x, k: "term" }))].sort((a, b) => a.start - b.start || (a.k === "svc" ? -1 : 1));
  for (const { start, end, id, k } of spans) {
    if (start < p) continue;
    parent.append(document.createTextNode(text.slice(p, start)));
    if (k === "term") {
      parent.append(termButton(id, text.slice(start, end)));
    } else {
      const a = el("a", "svc-link", text.slice(start, end));
      a.href = `#services/${id}`;
      a.dataset.svc = id;
      a.title = `サービス図鑑で「${svcById.get(id)?.name || id}」を開く`;
      parent.append(a);
    }
    p = end;
  }
  parent.append(document.createTextNode(text.slice(p)));
  return parent;
}
/** 問題文に根拠ライン(下線と番号)を引く。links=true ならサービス名もリンクにする */
function linedText(text, lines, parent, links) {
  const put = (t, into) => (links ? linkify(t, into) : termify(t, into, EVERY_TIME));
  let p = 0;
  (lines || []).forEach(([a, b, kind], i) => {
    if (a < p) return;
    put(text.slice(p, a), parent);
    const m = el("mark", `ev-line ev-${i % 4}`);
    m.dataset.n = NUM[i] || i + 1;
    m.title = `根拠${NUM[i] || i + 1}:${kind}`;
    put(text.slice(a, b), m);
    parent.append(m);
    p = b;
  });
  put(text.slice(p), parent);
  return parent;
}
/** 選択肢の本文の「間違いに直結する部分」に下線を引く(marks は本文の部分文字列) */
function markedText(text, marks, parent, links) {
  const put = (t, into) => (links ? linkify(t, into) : into.append(document.createTextNode(t)));
  const spans = [];
  (marks || []).forEach((m) => {
    const a = m ? text.indexOf(m) : -1;
    if (a >= 0) spans.push([a, a + m.length]);
  });
  spans.sort((x, y) => x[0] - y[0]);
  let p = 0;
  spans.forEach(([a, b]) => {
    if (a < p) return;
    put(text.slice(p, a), parent);
    const m = el("mark", "why-mark");
    m.title = "ここが間違いの決め手";
    put(text.slice(a, b), m);
    parent.append(m);
    p = b;
  });
  put(text.slice(p), parent);
  return parent;
}
const sentencesOf = (t) => (t.match(/[^。]+。?/g) || []).map((x) => x.trim()).filter(Boolean);

/* ---------- 成績 ---------- */
/** 資格ごとに、今までに解いた問題数(重複なし)と回答回数 */
function examProgress(code) {
  return { total: examQs.get(code)?.length || 0, done: examDone.get(code) || 0, answers: examAnswers.get(code) || 0 };
}
const progressText = (code) => {
  const p = examProgress(code);
  return `実施 ${p.done}/${p.total}問`;
};
/** 問題ごとの直近の回答(集計済みの Map。書き換えないこと) */
function latest() {
  return lastMap;
}
/** 問題ごとの誤答回数 */
function wrongCounts() {
  return wrongMap;
}
const REPEAT = 2; // 「複数回間違えた」とみなす誤答回数
/* ---------- 定着度: 2 回以上解いたら判定。直近 3 回すべて正解 = 定着 / 直近 2 回正解 = ほぼ定着 / 直近 3 回に正解あり = うろ覚え / 無し = 苦手 ---------- */
const MASTERY = {
  solid: ["定着", "直近 3 回続けて正解"],
  almost: ["ほぼ定着", "直近 2 回続けて正解。あと 1 回で定着"],
  shaky: ["うろ覚え", "直近 3 回の中に正解と不正解が混在"],
  weak: ["苦手", "直近の回答に正解がない"],
  pending: ["判定前", "2 回以上解くと判定します"],
};
function mastery(id) {
  const h = histMap.get(id);
  if (!h?.length) return null;
  if (h.length < 2) return "pending";
  const r = h.slice(-3).map((x) => x[1]);
  if (r.length === 3 && r.every(Boolean)) return "solid";
  if (r[r.length - 1] && r[r.length - 2]) return "almost";
  return r.some(Boolean) ? "shaky" : "weak";
}
/** 直近 10 回の ○× と定着度のバッジ */
function masteryBadge(id) {
  const m = mastery(id);
  const box = el("p", `mastery-line m-${m || "none"}`);
  if (!m) return box;
  box.append(el("span", `mastery-tag m-${m}`, MASTERY[m][0]));
  const marks = el("span", "mastery-marks");
  marks.setAttribute("aria-label", "直近の結果(古い順)");
  (histMap.get(id) || []).slice(-10).forEach(([, ok]) => marks.append(el("i", ok ? "ok" : "ng", ok ? "○" : "×")));
  box.append(marks, el("span", "muted", MASTERY[m][1]));
  return box;
}
/** 資格問題(サービス知識・上級を除く)の定着度の内訳 */
function masteryCounts() {
  const n = { solid: 0, almost: 0, shaky: 0, weak: 0, pending: 0 };
  for (const id of histMap.keys()) {
    const q = questionMap.get(id);
    if (!q || !kindOfQ(q) || !inReviewKind(q)) continue;
    n[mastery(id)]++;
  }
  return n;
}
const DOMAINS = [...new Set(questions.map((q) => q.domain)), "サービス知識(試験外)"];
/* ---------- 問題の種類(資格試験・サービス知識・上級チャレンジ) ---------- */
const KIND_LIST = [["exam", "資格試験の問題"], ["service", "サービス知識"], ["expert", "上級チャレンジ"], ["pool", "追加問題"]];
const kindOfQ = (q) => (!q ? "" : isSvc(q) ? "service" : isExpert(q) ? "expert" : isPool(q) ? "pool" : q.kind === "reserved" ? "" : "exam");
const kindBank = { exam: () => questions, service: () => serviceQuestions, expert: () => expertQuestions, pool: () => [...poolLoaded.values()].flat() };
/** 選択中の資格(すべて / 目標の資格 / 試験コード)に含まれる問題か。サービス知識は資格に属さないので常に含める */
function inSelectedCert(q) {
  const code = $("quiz-cert")?.value || "all";
  if (code === "all" || isSvc(q)) return true;
  const codes = code === "goal" ? goalCodes() : [code];
  return codes.some((c) => q.exams?.[c]);
}
/** 選択中の資格のうち、追加問題がある資格 */
function poolCodes() {
  const code = $("quiz-cert")?.value || "all";
  return Object.keys(POOL_COUNT).filter((c) => code === "all" || (code === "goal" ? goalCodes().includes(c) : c === code));
}
/** 解いたことのある追加問題の数(本体を読み込む前は回答履歴の番号から数える) */
const poolDone = (c) => (poolLoaded.has(c) ? poolLoaded.get(c).filter((q) => lastMap.has(q.id)).length : new Set(retiredAttempts.filter((a) => isPoolId(a.id) && a.id.startsWith(c)).map((a) => a.id)).size);
/** 設定画面の「問題の種類」カードに、問題数と解いた数(割合・帯グラフ)を表示する。
 *  母数は、選択中の資格に用意されている、その種類の問題の数 */
function renderKindProgress() {
  const box = $("quiz-kind");
  if (!box) return;
  const code = $("quiz-cert")?.value || "all";
  const scope = code === "all" ? "" : code === "goal" ? "目標の資格" : code;
  KIND_LIST.forEach(([k]) => {
    const b = box.querySelector(`[data-kind="${k}"]`);
    if (!b) return;
    const list = kindBank[k]().filter(inSelectedCert);
    const total = k === "pool" ? poolCodes().reduce((n, c) => n + POOL_COUNT[c], 0) : list.length;
    const done = k === "pool" ? poolCodes().reduce((n, c) => n + poolDone(c), 0) : list.reduce((n, q) => n + (lastMap.has(q.id) ? 1 : 0), 0);
    const r = total ? (done / total) * 100 : 0;
    const pct = r > 0 && r < 10 ? (Math.floor(r * 10) / 10).toFixed(1) : String(Math.floor(r));
    b.querySelector("small")?.replaceChildren(`${total.toLocaleString()}問`);
    let p = b.querySelector(".kind-prog");
    if (!p) {
      p = el("span", "kind-prog");
      b.append(p);
    }
    const bar = el("i", "kind-prog-bar");
    const fill = el("i");
    fill.style.width = `${r.toFixed(1)}%`;
    bar.append(fill);
    const sc = k === "service" ? "" : scope;
    p.replaceChildren(el("span", "kind-prog-t", `${sc ? `${sc} · ` : ""}解いた ${done.toLocaleString()} 問・${pct}%`), bar);
    b.title = `${sc || (k === "service" ? "サービス知識" : "すべての資格")}の ${total} 問のうち ${done} 問を 1 回以上解いた`;
  });
}
function stats() {
  const last = latest();
  let wrong = 0, examAnswered = 0, svcAnswered = 0;
  for (const [id, a] of last) {
    if (!a.correct) wrong++;
    if (isSvc(questionMap.get(id))) svcAnswered++;
    else examAnswered++;
  }
  const correct = correctTotal;
  // 初見正答率: 各問題の最初の回答だけで集計(復習で上がった正答率と区別する)
  const firstSeen = new Map();
  for (const a of attempts) {
    const f = firstSeen.get(a.id);
    if (!f || (a.at ?? 0) < (f.at ?? 0)) firstSeen.set(a.id, a);
  }
  let firstOk = 0;
  for (const a of firstSeen.values()) if (a.correct) firstOk++;
  const firstRate = firstSeen.size ? Math.round((firstOk / firstSeen.size) * 100) + "%" : "未回答";
  renderKindProgress();
  // 資格の選択肢に、各資格で今までに解いた問題数を表示する
  $("quiz-cert").querySelectorAll("option[data-base]").forEach((o) => (o.textContent = `${o.dataset.base} · ${progressText(o.value)}`));
  if (typeof renderOverview === "function" && $("exam-overview") && !$("practice-setup").hidden) renderOverview();
  const history = $("practice-history") || document.createElement("div");
  history.replaceChildren(
    el("span", "eyebrow", "PRACTICE INSIGHTS"),
    el("h2", "", "演習の学習状況"),
    el(
      "p",
      "muted",
      `資格試験 ${examAnswered} / ${questions.length} 問・サービス知識 ${svcAnswered} / ${serviceQuestions.length} 問に回答 · 回答 ${attempts.length} 回 · 正答率 ${attempts.length ? Math.round((correct / attempts.length) * 100) + "%" : "未回答"}(初見正答率 ${firstRate})· 復習対象 ${wrong} 問`,
    ),
    el("p", "score-note", "サイト内の正答率は公式スコアではありません。初見正答率は各問題の最初の回答だけで集計しています。"),
  );

  // 資格ごとの実施状況(1 問でも解いた資格のみ)
  const examRows = el("div", "domain-results exam-progress");
  EXAMS.forEach((e) => {
    const p = examProgress(e.code);
    if (!p.total || !p.done) return;
    const row = el("div", "domain-row");
    const bar = el("span", "domain-bar");
    const fill = el("i");
    fill.style.width = Math.round((p.done / p.total) * 100) + "%";
    bar.append(fill);
    row.append(el("span", "", e.code), bar, el("span", "", `${p.done}/${p.total}問 実施 · ${p.answers}回答`));
    examRows.append(row);
  });
  if (examRows.childElementCount) history.append(el("p", "exam-ov-h", "資格ごとの実施問題数"), examRows, el("p", "exam-ov-h", "分野ごとの正答率"));
  const list = el("div", "domain-results");
  // 分野ごとの回答数・正解数を 1 回の走査で集計する
  const agg = new Map();
  for (const a of attempts) {
    const q = questionMap.get(a.id);
    const d = isSvc(q) ? "サービス知識(試験外)" : isExpert(q) ? "上級チャレンジ" : isPool(q) ? "追加問題" : q.domain;
    const r = agg.get(d) || agg.set(d, [0, 0]).get(d);
    r[0]++;
    if (a.correct) r[1]++;
  }
  DOMAINS.forEach((domain) => {
    const [n, ok] = agg.get(domain) || [0, 0];
    const subset = { length: n };
    const rate = n ? Math.round((ok / n) * 100) : null;
    const row = el("div", "domain-row");
    const bar = el("span", "domain-bar");
    const fill = el("i");
    fill.style.width = (rate ?? 0) + "%";
    bar.append(fill);
    row.append(el("span", "", domain), bar, el("span", "", rate === null ? "未回答" : `${rate}% · ${subset.length}回答`));
    list.append(row);
  });
  history.append(list);
  const a = el("a", "", "演習・復習を開く →");
  a.href = "#practice";
  history.append(a);
  renderWeak();
}

/* ---------- 間違えた問題の一覧(誤答回数つき・個別にピックアップ) ---------- */
let weakPicked = new Set();
// 復習で一度に解く問題数(0 = すべて)。端末に保存する
const REVIEW_COUNTS = [5, 10, 20, 30];
let reviewCount = Number(store.get("aaa.review.count.v1", 0));
if (!REVIEW_COUNTS.includes(reviewCount)) reviewCount = 0;
const takeCount = (ids) => (reviewCount ? ids.slice(0, reviewCount) : ids);
function reviewCountSelect() {
  const lab = el("label", "review-count");
  lab.append(document.createTextNode("問題数"));
  const sel = el("select");
  REVIEW_COUNTS.forEach((n) => sel.append(new Option(`${n}問`, String(n))));
  sel.append(new Option("すべて", "0"));
  sel.value = String(reviewCount);
  sel.addEventListener("change", () => {
    reviewCount = Number(sel.value);
    store.set("aaa.review.count.v1", reviewCount);
    renderWeak();
  });
  lab.append(sel);
  return lab;
}
// 復習で扱う問題の種類(all / exam / service / expert / pool)。端末に保存する
let reviewKind = store.get("aaa.review.kind.v1", "all");
if (!["all", ...KIND_LIST.map(([k]) => k)].includes(reviewKind)) reviewKind = "all";
const inReviewKind = (q) => reviewKind === "all" || kindOfQ(q) === reviewKind;
/** 復習の種類タブ(種類ごとの不正解の問題数つき) */
function reviewKindTabs(wrongs) {
  const nav = el("div", "review-kind");
  nav.setAttribute("role", "group");
  nav.setAttribute("aria-label", "復習する問題の種類");
  const count = (k) => wrongs.filter((x) => k === "all" || kindOfQ(x.q) === k).length;
  [["all", "すべて"], ...KIND_LIST].forEach(([k, label]) => {
    const b = el("button", "");
    b.type = "button";
    b.dataset.kind = k;
    b.setAttribute("aria-pressed", String(reviewKind === k));
    b.append(el("b", "", label), el("small", "", `不正解 ${count(k)}問`));
    b.addEventListener("click", () => {
      if (reviewKind === k) return;
      reviewKind = k;
      store.set("aaa.review.kind.v1", k);
      weakFilter.exam = "all";
      weakShown = 40;
      weakPicked = new Set();
      renderWeak();
    });
    nav.append(b);
  });
  return nav;
}
// 一覧の絞り込み: min = 誤答回数の下限 / open = 直近も不正解のみ / exam = 資格(all / 試験コード / service)
const weakFilter = { min: 1, open: false, exam: "all" };
let weakShown = 40; // 一度に表示する件数(「さらに表示」で増やす)
const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}/${d.getDate()}`;
};
/** 不正解だった問題を、最後に間違えたあと何回正解したら欄から消すか */
const CLEAR_AFTER = 3;
/** 最後に間違えたあとの正解の回数 */
function okSinceMiss(id) {
  const h = histMap.get(id) || [];
  let n = 0;
  for (let i = h.length - 1; i >= 0 && h[i][1]; i--) n++;
  return n;
}
/** 不正解だった問題(誤答回数・回答回数・直近の結果つき)。間違えたあと 3 回正解した問題は除く */
function wrongAll() {
  const last = latest();
  const total = totalMap;
  return [...wrongCounts()]
    .map(([id, n]) => {
      const l = last.get(id);
      return { q: questionMap.get(id), n, total: total.get(id) || n, lastOk: !!l?.correct, at: l?.at || "", ok: okSinceMiss(id) };
    })
    .filter((x) => x.q && x.ok < CLEAR_AFTER)
    .sort((a, b) => b.n - a.n || (a.lastOk === b.lastOk ? b.at.localeCompare(a.at) : a.lastOk ? 1 : -1));
}
function weakList() {
  return wrongAll().filter(
    (x) =>
      inReviewKind(x.q) &&
      x.n >= weakFilter.min &&
      (!weakFilter.open || !x.lastOk) &&
      (weakFilter.exam === "all" || (weakFilter.exam === "service" ? isSvc(x.q) : !isSvc(x.q) && !!x.q.exams?.[weakFilter.exam])),
  );
}
function startWith(ids, label) {
  window.dispatchEvent(new CustomEvent("practice-preset", { detail: { ids, label } }));
  $("quiz-start").click();
}
function masteryPanel() {
  // 定着度の内訳(2 回以上解いた資格問題)。押すとその判定の問題で演習を始める
  const mc = masteryCounts();
  const judged = mc.solid + mc.almost + mc.shaky + mc.weak;
  if (!(judged + mc.pending)) return null;
  {
    const grid = el("div", "mastery-grid");
    ["solid", "almost", "shaky", "weak", "pending"].forEach((k) => {
      const b = el("button", `mastery-card m-${k}`);
      b.type = "button";
      b.append(el("b", "", String(mc[k])), el("span", "", MASTERY[k][0]), el("small", "", k === "pending" ? "1 回だけ解いた" : judged ? `${Math.round((mc[k] / judged) * 100)}%` : "—"));
      b.title = MASTERY[k][1];
      if (!mc[k]) b.disabled = true;
      else
        b.addEventListener("click", () => {
          const ids = takeCount(shuffle([...histMap.keys()].filter((id) => { const q = questionMap.get(id); return q && kindOfQ(q) && inReviewKind(q) && mastery(id) === k; })));
          startWith(ids, `定着度「${MASTERY[k][0]}」の問題(${ids.length}問)`);
        });
      grid.append(b);
    });
    const wrap = el("div", "mastery-box");
    wrap.append(el("p", "mastery-h", `定着度(${reviewKind === "all" ? "" : `${KIND_LIST.find(([k]) => k === reviewKind)[1]}のうち、`}2 回以上解いた問題を判定。直近 3 回連続正解で「定着」。押すとその問題を解けます)`), grid);
    return wrap;
  }
}
function renderWeak() {
  const box = $("weak-box");
  if (!box) return;
  const allWrong = wrongAll();
  const everything = allWrong.filter((x) => inReviewKind(x.q));
  const list = weakList();
  weakPicked = new Set([...weakPicked].filter((id) => list.some((x) => x.q.id === id)));
  box.replaceChildren();
  if (histMap.size) box.append(reviewKindTabs(allWrong));
  const mp = masteryPanel();
  if (mp || everything.length) {
    const bar = el("div", "review-count-bar");
    bar.append(reviewCountSelect(), el("small", "muted", "定着度のカードと「解き直す」で一度に出題する問題数"));
    box.append(bar);
  }
  if (mp) box.append(mp);
  const head = el("div", "weak-head");
  const title = el("div");
  const wrongTotal = everything.reduce((s, x) => s + x.n, 0);
  title.append(
    el("p", "eyebrow orange", "REVIEW · 間違えた問題"),
    el("h3", "", `不正解だった問題 · ${everything.length} 問(誤答 合計 ${wrongTotal} 回)`),
    el("p", "muted weak-scope", `間違えたあと ${CLEAR_AFTER} 回正解すると、この欄から消えます。`),
  );
  head.append(title);
  box.append(head);
  if (!everything.length) {
    box.append(el("p", "muted weak-empty", "不正解だった問題が、間違えた回数つきでここに表示されます。1 問ずつ選んで解き直せます。"));
    return;
  }

  // 絞り込み
  const filters = el("div", "weak-filters");
  const seg = el("div", "weak-seg");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", "表示する問題");
  const opts = [
    { label: "すべて", min: 1, open: false },
    { label: `${REPEAT}回以上`, min: REPEAT, open: false },
    { label: "直近も不正解", min: 1, open: true },
  ];
  opts.forEach((o) => {
    const b = el("button", "", o.label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(weakFilter.min === o.min && weakFilter.open === o.open));
    b.addEventListener("click", () => {
      weakFilter.min = o.min;
      weakFilter.open = o.open;
      weakShown = 40;
      renderWeak();
    });
    seg.append(b);
  });
  const sel = el("select", "weak-exam");
  sel.setAttribute("aria-label", "資格で絞り込む");
  const addOpt = (v, t) => {
    const o = el("option", "", t);
    o.value = v;
    sel.append(o);
  };
  addOpt("all", `すべての資格(${everything.length})`);
  EXAMS.forEach((e) => {
    const c = everything.filter((x) => !isSvc(x.q) && x.q.exams?.[e.code]).length;
    if (c) addOpt(e.code, `${e.code}(${c})`);
  });
  const sc = everything.filter((x) => isSvc(x.q)).length;
  if (sc) addOpt("service", `サービス知識(${sc})`);
  if (![...sel.options].some((o) => o.value === weakFilter.exam)) weakFilter.exam = "all";
  sel.value = weakFilter.exam;
  sel.addEventListener("change", () => {
    weakFilter.exam = sel.value;
    weakShown = 40;
    renderWeak();
  });
  sel.hidden = reviewKind === "service";
  filters.append(seg, sel, el("span", "weak-count", `${list.length} 問を表示`));
  box.append(filters);

  if (!list.length) {
    box.append(el("p", "muted weak-empty", "この条件に当てはまる問題はありません。"));
    return;
  }
  const tools = el("div", "weak-tools");
  const n = reviewCount ? Math.min(reviewCount, list.length) : list.length;
  const all = el("button", "", n < list.length ? `表示中からランダムに ${n} 問を解き直す` : `表示中をすべて解き直す(${list.length}問)`);
  all.type = "button";
  all.addEventListener("click", () => startWith(takeCount(shuffle(list.map((x) => x.q.id))), `間違えた問題(${n}問)`));
  const picked = el("button", "primary", "選んだ問題を解く");
  picked.type = "button";
  picked.disabled = !weakPicked.size;
  if (weakPicked.size) picked.textContent = `選んだ ${weakPicked.size} 問を解く`;
  picked.addEventListener("click", () => weakPicked.size && startWith([...weakPicked], `選んだ間違えた問題(${weakPicked.size}問)`));
  tools.append(picked, all);
  box.append(tools);

  const ul = el("ul", "weak-list");
  list.slice(0, weakShown).forEach(({ q, n, total, lastOk, at, ok }) => {
    const li = el("li", lastOk ? "is-ok" : "");
    const lab = el("label", "weak-pick");
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = weakPicked.has(q.id);
    cb.setAttribute("aria-label", `${q.id} を選ぶ`);
    cb.addEventListener("change", () => {
      if (cb.checked) weakPicked.add(q.id);
      else weakPicked.delete(q.id);
      picked.disabled = !weakPicked.size;
      picked.textContent = weakPicked.size ? `選んだ ${weakPicked.size} 問を解く` : "選んだ問題を解く";
    });
    const code = isSvc(q) ? "サービス知識" : primaryExam(q);
    const cnt = el("span", "weak-n");
    cnt.title = `${total} 回中 ${n} 回 不正解`;
    cnt.append(el("b", "", `×${n}`), el("small", "", `${total}回中`));
    const date = fmtDate(at);
    lab.append(
      cb,
      cnt,
      el("span", "weak-meta", `${code} · ${q.topic}${date ? ` · 最終 ${date}` : ""}`),
      el("span", "weak-q", q.prompt),
      el("span", `weak-last ${lastOk ? "ok" : "ng"}`, lastOk ? `直近は正解 · あと ${CLEAR_AFTER - ok} 回正解で消えます` : "直近も不正解"),
    );
    const go = el("button", "weak-go", "この問題を解く");
    go.type = "button";
    go.addEventListener("click", () => startWith([q.id], `間違えた問題 ${q.id}`));
    li.append(lab, go);
    ul.append(li);
  });
  box.append(ul);
  if (list.length > weakShown) {
    const more = el("button", "weak-more", `さらに表示(残り ${list.length - weakShown} 問)`);
    more.type = "button";
    more.addEventListener("click", () => {
      weakShown += 40;
      renderWeak();
    });
    box.append(more);
  }
}

/* ---------- 出題条件 ---------- */
/** 「出題対象」(③)で選んだ問題だけを残す判定。すべての問題なら null */
function modeFilter() {
  const last = latest(), favs = favSet();
  return {
    unseen: (q) => !last.has(q.id),
    // 直近の回答が不正解、または定着度が「苦手」「うろ覚え」
    weak: (q) => (last.has(q.id) && !last.get(q.id).correct) || ["weak", "shaky"].includes(mastery(q.id)),
    fav: (q) => favs.has(q.id),
  }[$("quiz-mode").value] || null;
}
/* ---------- 出題方式「網羅」: 始めた時点では範囲の全問が対象で、そのあと回答した問題を外していく ----------
 * 保存するのは「いつ・どの範囲で一巡を始めたか」だけ。外す問題は回答履歴の日時から決めるので、中断・再読み込みをしても続きから進む。
 * { on, rounds: { "種類|資格": [{ dom, diff, at }] } }(dom・diff は一巡を始めた範囲。"all" はすべて) */
const ROUND_KEY = "aaa.practice.rounds.v1";
const readRounds = () => {
  const v = store.get(ROUND_KEY, null);
  return { on: !!v?.on, rounds: v?.rounds && typeof v.rounds === "object" ? v.rounds : {} };
};
const roundKey = () => `${kind}|${kind === "service" ? "all" : $("quiz-cert").value}`; // サービス知識は資格に属さない
const inDomain = (q, dom, code) => dom === "all" || (dom.startsWith("d:") ? q.exams[code]?.[0] === Number(dom.slice(2)) : q.domain === dom);
const inDiff = (q, diff) => diff === "all" || q.difficulty === Number(diff);
const roundOn = () => !presetIds && $("quiz-method").value === "round";
/** 今の一巡で回答済みかを調べる関数 */
function roundDone() {
  const code = $("quiz-cert").value;
  const starts = readRounds().rounds[roundKey()] || [];
  return (q) => {
    const last = lastMap.get(q.id);
    const own = last ? starts.filter((r) => inDomain(q, r.dom, code) && inDiff(q, r.diff)) : [];
    return own.length > 0 && own.every((r) => Date.parse(last.at) >= Date.parse(r.at));
  };
}
/** 一巡を始める。restart = 選んでいる分野・難易度の範囲を、もう一度最初から */
function startRound(restart = false) {
  const v = readRounds(), list = v.rounds[roundKey()] || [];
  if (list.length && !restart) return;
  const r = restart ? { dom: $("quiz-domain").value, diff: $("quiz-difficulty").value } : { dom: "all", diff: "all" };
  // 新しい範囲に含まれる古い開始の記録は、もう使わないので消す
  const rest = list.filter((x) => !((r.dom === "all" || r.dom === x.dom) && (r.diff === "all" || r.diff === x.diff)));
  v.rounds[roundKey()] = [...rest, { ...r, at: new Date().toISOString() }];
  store.set(ROUND_KEY, v);
}
/** ③の「網羅」の進み具合と、最初からやり直すボタン */
function renderRound(waiting) {
  const box = $("round-box");
  box.hidden = !roundOn();
  if (box.hidden) return;
  if (waiting) return box.replaceChildren(el("span", "", "進み具合は、資格を選ぶと表示します"));
  const all = pool(false), done = all.filter(roundDone()).length;
  const bar = el("span", "round-bar");
  bar.setAttribute("aria-hidden", "true");
  const fill = el("i");
  fill.style.width = `${all.length ? (done / all.length) * 100 : 0}%`;
  bar.append(fill);
  box.replaceChildren(el("span", "", done && done === all.length ? `${all.length}問を一巡しました` : `一巡 ${done} / ${all.length}問`), bar);
  if (!done) return;
  const again = el("button", "round-again", "最初から");
  again.type = "button";
  again.title = "選んでいる分野・難易度の全問を、もう一度対象に戻します(回答履歴は消えません)";
  again.addEventListener("click", () => {
    startRound(true);
    updatePool();
    $("quiz-start").focus();
  });
  box.append(again);
}
/** 出題の対象になる問題。byRound = false なら、「網羅」で外した問題も含める */
function pool(byRound = true) {
  const code = $("quiz-cert").value;
  const dom = $("quiz-domain").value;
  const svc = kind === "service";
  // 苦手問題などの指定出題は、種類をまたいで出す
  const goalSel = code === "goal";
  const base = presetIds
    ? allQuestions.filter((q) => presetIds.has(q.id))
    : !svc && goalSel
      ? kind === "expert" || kind === "pool"
        ? bankQ().filter((q) => goalCodes().some((c) => q.exams[c]))
        : goalQuestions()
      : !svc && code !== "all"
        ? qsOf(code)
        : bankQ();
  const diff = $("quiz-difficulty").value, inMode = modeFilter();
  const done = byRound && roundOn() ? roundDone() : null;
  return base.filter(
    (q) =>
      (presetIds || svc || code === "all" || goalSel || !!q.exams[code]) &&
      (presetIds || inDomain(q, dom, code)) &&
      inDiff(q, diff) &&
      (!inMode || inMode(q)) &&
      (!done || !done(q)) &&
      (!presetIds || presetIds.has(q.id)) &&
      (presetIds || matchSvc(q)),
  );
}
/* ---------- サービス名で関連問題を絞り込む(苦手克服) ---------- */
let svcIdCache = new WeakMap();
let svcReady = false; // 解説の読み込みと、全問題のサービス名の照合が済んだか(済むまでは候補・苦手の集計を出さない)
/** 問題に登場するサービス(問題文・選択肢・解説) */
function svcIdsOf(q) {
  let s = svcIdCache.get(q);
  if (!s) {
    s = new Set(servicesIn(q.prompt || "", ...(q.choices || []).map((c) => c.text || ""), q.explanation || ""));
    if (q.service) s.add(q.service);
    svcIdCache.set(q, s);
  }
  return s;
}
/** 絞り込みの条件: { id: 図鑑のサービス, text: 入力 } / id が無ければキーワードの部分一致 */
let svcFilter = null;
const normKey = (t) => String(t || "").toLowerCase().replace(/[\s・()（）]/g, "");
const stripVendor = (t) => normKey(t).replace(/^(amazon|aws)/, "");
function resolveSvc(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  const want = stripVendor(t);
  for (const [id, s] of svcById) if (s?.name && stripVendor(s.name) === want) return { id, text: s.name };
  const found = findServices(t);
  const ids = [...new Set(found.map((f) => f.id))];
  if (ids.length === 1 && found[0].end - found[0].start >= t.replace(/^(Amazon|AWS)\s*/i, "").length * 0.6) return { id: ids[0], text: t };
  return { text: t };
}
function matchSvc(q) {
  if (!svcFilter || kind === "service") return true;
  if (svcFilter.id) return svcIdsOf(q).has(svcFilter.id);
  const k = normKey(svcFilter.text);
  return [q.prompt, q.concept, q.explanation, ...(q.choices || []).map((c) => c.text)].some((x) => normKey(x).includes(k));
}
const svcName = (id) => svcById.get(id)?.name || id;
function setSvcFilter(f) {
  svcFilter = f;
  if ($("quiz-svc")) $("quiz-svc").value = f ? (f.id ? svcName(f.id) : f.text) : "";
  updatePool();
}
/** 選択中の条件(サービス以外)で対象の問題・候補のサービス・苦手なサービスを表示 */
function renderSvcFocus() {
  const box = $("svc-focus");
  if (!box) return;
  box.hidden = kind === "service";
  if (box.hidden) return;
  const save = svcFilter;
  svcFilter = null;
  const waiting = !presetIds && !svcReady && !save;
  const all = presetIds ? [] : pool();
  const base = waiting ? [] : all;
  svcFilter = save;
  const code = $("quiz-cert").value;
  const scope = code === "all" ? "すべての資格" : code === "goal" ? "目標の資格" : code;
  const count = new Map(), miss = new Map();
  const last = latest(), wc = wrongCounts();
  const isWrong = (q) => (wc.get(q.id) || 0) > 0 && !(last.get(q.id)?.correct && okSinceMiss(q.id) >= CLEAR_AFTER);
  for (const q of base) {
    const wrong = isWrong(q);
    for (const id of svcIdsOf(q)) {
      count.set(id, (count.get(id) || 0) + 1);
      if (wrong) miss.set(id, (miss.get(id) || 0) + 1);
    }
  }
  const list = $("quiz-svc-list");
  list.replaceChildren(
    ...[...count]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 200)
      .map(([id, n]) => {
        const o = el("option", "", `${n}問`);
        o.value = svcName(id);
        return o;
      }),
  );
  $("quiz-svc-clear").hidden = !svcFilter;
  const status = $("quiz-svc-status");
  if (presetIds) status.textContent = "指定の問題を出題中のため、サービスの絞り込みは使われません。";
  else if (svcFilter) {
    const n = base.filter(matchSvc).length;
    const label = svcFilter.id ? svcName(svcFilter.id) : `「${svcFilter.text}」`;
    status.replaceChildren(
      `${scope} の範囲で `,
      el("b", "", label),
      n ? ` が登場する問題: ${n}問` : " が登場する問題はありません。名前を変えるか、資格の選択を確認してください。",
      !svcFilter.id && n ? "(キーワードの一致)" : "",
    );
  } else status.textContent = `${scope} の範囲で、入力したサービスが問題文・選択肢・解説に登場する問題を出題します。`;
  const weak = $("quiz-svc-weak");
  const top = [...miss].sort((a, b) => b[1] - a[1] || (count.get(b[0]) || 0) - (count.get(a[0]) || 0)).slice(0, 8);
  weak.replaceChildren();
  if (!presetIds && top.length) {
    weak.append(el("span", "svc-focus-weak-title", "間違えた問題に多いサービス:"));
    top.forEach(([id, n]) => {
      const b = el("button", "note-chip svc-focus-chip", `${svcName(id)}`);
      b.type = "button";
      b.append(el("small", "", ` 誤答 ${n}・全 ${count.get(id)}問`));
      b.setAttribute("aria-pressed", String(svcFilter?.id === id));
      b.title = `${scope} の範囲で ${svcName(id)} の関連問題に絞り込む`;
      b.addEventListener("click", () => setSvcFilter(svcFilter?.id === id ? null : { id, text: svcName(id) }));
      weak.append(b);
    });
    // 高さは固定(CSS)。入りきらない行のサービスは出さない
    const limit = weak.getBoundingClientRect().bottom;
    if (weak.offsetHeight) [...weak.children].forEach((x) => { if (x.getBoundingClientRect().bottom > limit + 1) x.hidden = true; });
  } else if (waiting && all.some(isWrong)) {
    // 照合が済むまでの間も同じ高さを取っておき、あとから下のタブを押し下げない
    weak.append(el("span", "svc-focus-weak-title", "間違えた問題に多いサービスを集計中…"));
  }
}
/** 解説のサービスから: その資格の範囲で、そのサービスの関連問題の演習を準備する */
function focusService(id, code) {
  settings();
  presetIds = null;
  const sel = $("quiz-cert");
  if ([...sel.options].some((o) => o.value === code)) sel.value = code;
  fillDomains();
  ["quiz-domain", "quiz-difficulty", "quiz-mode"].forEach((x) => ($(x).value = "all"));
  renderOverview();
  setSvcFilter({ id, text: svcName(id) });
  $("svc-focus")?.scrollIntoView({ block: "center", behavior: "smooth" });
}
let svcTimer = 0;
$("quiz-svc")?.addEventListener("input", (e) => {
  clearTimeout(svcTimer);
  svcTimer = setTimeout(() => {
    svcFilter = resolveSvc(e.target.value);
    updatePool();
  }, 250);
});
$("quiz-svc")?.addEventListener("change", (e) => {
  clearTimeout(svcTimer);
  svcFilter = resolveSvc(e.target.value);
  updatePool();
});
$("quiz-svc-clear")?.addEventListener("click", () => setSvcFilter(null));
let presetIds = null;
/** 演習を始めた時点の、問題ごとの前回の結果(今回の回答で上書きしない) */
let prevResults = new Map();
function updatePool() {
  // 追加問題を資格を選ばずに始めるときは、始めるボタンを押してから読み込む
  const waiting = kind === "pool" && !presetIds && poolCodes().some((c) => !poolLoaded.has(c));
  const count = waiting ? poolCodes().reduce((n, c) => n + POOL_COUNT[c], 0) : pool().length;
  const real = $("quiz-limit").value === "real" && count ? ` → 本番形式で ${Math.min(count, realCount())} 問をランダムに出題(制限時間 ${realMinutes()} 分・解説は終了後に表示)` : "";
  $("pool-count").replaceChildren(el("b", "", String(count)), `問が対象${count ? "" : roundOn() && pool(false).length ? " — 「最初から」でもう一巡できます" : " — 条件を変更してください"}${waiting && ($("quiz-mode").value !== "all" || roundOn()) ? "(出題対象・方式は、はじめるを押したときに絞り込みます)" : ""}${real}`);
  $("quiz-start").disabled = !count;
  renderRound(waiting);
  const chip = $("preset-chip");
  if (chip) chip.hidden = !presetIds;
  renderSvcFocus();
}
/* ---------- 学習の記録: タブで 1 つずつ表示 ---------- */
{
  const tabs = [...document.querySelectorAll(".rec-tabs [role=tab]")];
  const pick = (t, focus) => {
    tabs.forEach((x) => {
      const on = x === t;
      x.setAttribute("aria-selected", String(on));
      x.tabIndex = on ? 0 : -1;
      const panel = $(x.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
    });
    if (focus) t.focus({ preventScroll: true });
    try { localStorage.setItem("academy.recTab", t.id); } catch {}
  };
  // 中身の短いタブに替えるとページが縮んでタブの位置が動くため、縮んだ分の高さを足して同じ位置に留める
  const rec = tabs[0]?.closest(".setup-records");
  const pickInPlace = (t, focus) => {
    const top = t.getBoundingClientRect().top;
    rec.style.minHeight = "";
    pick(t, focus);
    // ページの下の余白で一部が吸収されることがあるため、位置が戻るまで足す
    for (let i = 0; i < 4; i++) {
      const d = Math.ceil(t.getBoundingClientRect().top - top);
      if (d <= 0) return;
      rec.style.minHeight = rec.offsetHeight + d + "px";
      scrollBy({ top: d, behavior: "instant" });
    }
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => pickInPlace(t));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      pickInPlace(tabs[(i + d + tabs.length) % tabs.length], true);
    });
  });
  let saved = null;
  try { saved = localStorage.getItem("academy.recTab"); } catch {}
  const first = tabs.find((t) => t.id === saved) || tabs[0];
  if (first) pick(first);
}
/* ---------- 取得目標の資格 ---------- */
/** 目標の資格のうち、問題がある試験（一覧の順） */
const goalsWithQs = () => goalCodes().filter((c) => examQs.get(c)?.length);
let goalQsCache = { key: "", list: [] };
/** 目標の資格すべての問題（重複なし） */
function goalQuestions() {
  const codes = goalsWithQs();
  const key = codes.join(",");
  if (goalQsCache.key !== key) {
    const seen = new Set(), list = [];
    codes.forEach((c) => (examQs.get(c) || []).forEach((q) => !seen.has(q.id) && (seen.add(q.id), list.push(q))));
    goalQsCache = { key, list };
  }
  return goalQsCache.list;
}
const focusing = () => focusOn() && goalsWithQs().length > 0;
/** 資格の選択の既定値：目標に集中しているなら目標（複数なら「目標の資格すべて」）、ほかは すべて */
const defaultCert = () => (focusing() ? (goalsWithQs().length > 1 ? "goal" : goalsWithQs()[0]) : "all");
/* 資格(試験)の選択肢: 目標に集中しているときは目標の資格を先頭に出す。ほかはレベルごとにまとめ、目標の資格に ★ を付ける */
function buildCert() {
  const sel = $("quiz-cert");
  const ready = !!sel.querySelector("[data-base]"); // 初回は index.html の仮の選択肢なので、既定値(目標の資格)を使う
  const keep = sel.value;
  sel.replaceChildren();
  const goals = goalsWithQs();
  if (focusing()) {
    if (goals.length > 1) {
      const o = el("option", "", `🎯 目標の資格すべて(${goals.join("・")})· ${goalQuestions().length}問`);
      o.value = "goal";
      sel.append(o);
    }
    goals.forEach((c) => {
      const e = examByCode.get(c);
      const o = el("option", "", "");
      o.value = c;
      o.dataset.base = `🎯 ${e.code} ${e.name}`;
      sel.append(o);
    });
  }
  {
    const all = el("option", "", "すべての資格");
    all.value = "all";
    sel.append(all);
    LEVELS.forEach((lv) => {
      const g = el("optgroup");
      g.label = { Foundational: "基礎", Business: "ビジネス", Associate: "アソシエイト", Professional: "プロフェッショナル", Specialty: "専門知識" }[lv];
      EXAMS.filter((e) => e.level === lv).forEach((e) => {
        const n = examQs.get(e.code)?.length || 0;
        if (!n || (focusing() && goals.includes(e.code))) return; // 問題のない試験(旧版)と、先頭に出した目標の資格は出さない
        const o = el("option", "", "");
        o.value = e.code;
        o.dataset.base = `${goals.includes(e.code) ? "🎯 " : haveCodes().includes(e.code) ? "✅ " : ""}${e.code} ${e.name}${e.retire ? (retired(e) ? "(受験終了)" : `(${e.retire.slice(5).replace("-", "/")} まで)`) : ""}`;
        g.append(o);
      });
      if (g.children.length) sel.append(g);
    });
  }
  sel.querySelectorAll("option[data-base]").forEach((o) => (o.textContent = `${o.dataset.base} · ${progressText(o.value)}`));
  sel.value = keep && ready && [...sel.options].some((o) => o.value === keep) ? keep : defaultCert();
}
/* 演習の設定画面の上：目標の資格と「目標の資格に集中」 */
function renderGoalBar() {
  const bar = $("goal-bar");
  if (!bar) return;
  bar.replaceChildren();
  const goals = goalsWithQs();
  if (!goals.length) {
    bar.className = "goal-bar empty";
    const b = el("button", "goal-btn", "目標を設定する");
    b.type = "button";
    b.addEventListener("click", openGoalDialog);
    bar.append(el("span", "goal-ic", "🎯"), el("span", "goal-txt", "取得目標の資格を設定すると、その資格の問題に集中して演習できます。"), b);
    return;
  }
  bar.className = "goal-bar";
  const names = el("span", "goal-txt");
  names.append(el("b", "", "目標："), ...goals.map((c) => el("span", "goal-chip", c)));
  const d = daysLeft();
  if (d != null) names.append(el("span", "goal-days", d > 0 ? `受験まで あと ${d} 日` : d === 0 ? "今日が受験日" : "受験予定日を過ぎています"));
  const sw = el("label", "goal-sw");
  const cb = el("input");
  cb.type = "checkbox";
  cb.checked = focusOn();
  cb.addEventListener("change", () => setFocus(cb.checked));
  sw.append(cb, el("span", "", "目標の資格に集中"));
  const b = el("button", "goal-btn", "変更");
  b.type = "button";
  b.addEventListener("click", openGoalDialog);
  bar.append(el("span", "goal-ic", "🎯"), names, sw, b);
}
/* ホームの「取得目標の資格」カード：目標ごとの実施状況と受験までの日数 */
function renderGoalCard() {
  const card = $("goal-card");
  if (!card) return;
  card.replaceChildren();
  const goals = goalsWithQs();
  const head = el("div", "goal-card-h");
  head.append(el("h2", "", "🎯 取得目標と取得済みの資格"));
  const have = haveCodes();
  const edit = el("button", "goal-btn", goals.length || have.length ? "変更" : "目標を設定する");
  edit.type = "button";
  edit.addEventListener("click", openGoalDialog);
  head.append(edit);
  card.append(head);
  const haveRow = () => {
    if (!have.length) return;
    const row = el("p", "goal-have");
    row.append(el("b", "", "✅ 取得済み"), ...have.map((c) => {
      const x = el("span", "goal-have-chip", c);
      x.title = examByCode.get(c)?.name || c;
      return x;
    }));
    card.append(row);
  };
  if (!goals.length) {
    card.append(el("p", "goal-card-empty", "目指している資格を選ぶと、資格問題演習がその資格の問題に絞られ、ここに進み具合が表示されます。取得済みの資格も登録できます。"));
    haveRow();
    return;
  }
  const d = daysLeft();
  if (d != null) card.append(el("p", "goal-card-days", `${goalDate().replaceAll("-", "/")} 受験予定 · ${d > 0 ? `あと ${d} 日` : d === 0 ? "今日が受験日" : "受験予定日を過ぎています"}`));
  const list = el("div", "goal-card-list");
  goals.forEach((c) => {
    const e = examByCode.get(c), pg = examProgress(c);
    const a = el("a", "goal-card-item");
    a.href = "#practice";
    a.dataset.goal = c;
    const bar = el("span", "goal-card-bar");
    const fill = el("i");
    fill.style.width = (pg.total ? Math.round((pg.done / pg.total) * 100) : 0) + "%";
    bar.append(fill);
    a.append(el("b", "", e.code), el("span", "goal-card-name", e.name), bar, el("small", "", `${pg.done} / ${pg.total} 問を実施 · 演習する →`));
    list.append(a);
  });
  card.append(list);
  haveRow();
}
$("goal-card")?.addEventListener("click", (e) => {
  const a = e.target.closest("[data-goal]");
  if (!a) return;
  setFocus(true);
  $("quiz-cert").value = a.dataset.goal;
  $("quiz-cert").dispatchEvent(new Event("change"));
});
window.addEventListener("goal-change", () => {
  buildCert();
  $("quiz-cert").value = defaultCert();
  fillDomains();
  renderOverview();
  syncKind();
  updatePool();
  renderGoalBar();
  renderGoalCard();
});
window.addEventListener("route-change", (e) => e.detail?.page === "home" && renderGoalCard());
buildCert();
renderGoalBar();
renderGoalCard();
/** 表示・確率の計算に使う試験: 選択中の試験があればそれ、なければ問題の主な試験 */
function examFor(q) {
  if (isSvc(q)) return null;
  if (sessionReadiness && q.exams[sessionReadiness.exam]) return sessionReadiness.exam;
  const code = $("quiz-cert").value;
  if (code === "goal") return goalsWithQs().find((c) => q.exams[c]) || primaryExam(q);
  return code !== "all" && q.exams[code] ? code : primaryExam(q);
}
/* 分野の選択肢: 資格を選ぶと試験ガイドの分野、すべてのときは問題の領域 */
function fillDomains() {
  const code = $("quiz-cert").value;
  const sel = $("quiz-domain");
  sel.replaceChildren(el("option", "", "すべての分野"));
  sel.firstChild.value = "all";
  if (kind === "service") {
    sel.firstChild.textContent = "すべてのカテゴリ";
    [...new Set(serviceQuestions.map((q) => q.domain))].forEach((cat) => {
      const o = el("option", "", cat);
      o.value = cat;
      sel.append(o);
    });
  } else if (code === "all" || code === "goal") {
    [...new Set((code === "goal" && kind !== "expert" && kind !== "pool" ? goalQuestions() : bankQ()).map((q) => q.domain))].forEach((domain) => {
      const o = el("option", "", domain);
      o.value = domain;
      sel.append(o);
    });
  } else {
    examByCode.get(code).domains.forEach(([name, w], i) => {
      const n = qsOf(code).filter((q) => q.exams[code][0] === i + 1).length;
      const o = el("option", "", `分野${i + 1} ${name}(配点 ${w}%)· ${n}問`);
      o.value = "d:" + (i + 1);
      sel.append(o);
    });
  }
}
/** 資格の一覧へ戻るボタン。目標の資格に集中しているときも、すべての資格から選びなおせる */
function certBack() {
  const back = el("button", "exam-ov-back", "← 資格を選びなおす");
  back.type = "button";
  back.addEventListener("click", () => {
    $("quiz-difficulty").value = "all";
    $("quiz-cert").value = "all";
    $("quiz-cert").dispatchEvent(new Event("change"));
    $("step-pick-h")?.scrollIntoView({ block: "nearest" });
  });
  return back;
}
/** 資格を選んだあとの難易度の選択(資格の一覧と同じカードの形。問題数と実施数つき) */
function difficultyPick(list) {
  const sel = $("quiz-difficulty");
  const box = el("div", "diff-pick");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "難易度");
  const levels = [1, 2, 3, 4].filter((l) => list.some((q) => q.difficulty === l));
  box.hidden = levels.length < 2;
  const names = kind === "pool" ? POOL_DIFF : DIFFICULTY;
  box.append(el("p", "exam-ov-weight-label", "難易度を選ぶ"));
  const row = el("div", "exam-chips diff-chips");
  [["all", "すべて", list.length], ...levels.map((l) => [String(l), names[l], list.filter((q) => q.difficulty === l).length])].forEach(([v, name, n]) => {
    const b = el("button", "exam-chip");
    b.type = "button";
    b.dataset.diff = v;
    b.append(el("b", "", name), el("span", "", `${n}問`));
    const done = list.filter((q) => (v === "all" || q.difficulty === Number(v)) && lastMap.has(q.id)).length;
    b.append(el("span", "exam-chip-done", done ? `実施 ${done}` : "未実施"));
    b.setAttribute("aria-pressed", String(sel.value === v));
    b.addEventListener("click", () => {
      sel.value = v;
      sel.dispatchEvent(new Event("change"));
      $("exam-overview").querySelector(`[data-diff="${v}"]`)?.focus();
    });
    row.append(b);
  });
  box.append(row);
  return box;
}
/* 選択中の試験の概要: 分野ごとの配点と問題数、学習重要度の内訳 */
function renderOverview() {
  const box = $("exam-overview");
  if (!box) return;
  const code = $("quiz-cert").value;
  box.replaceChildren();
  if (kind === "service") {
    const grid = el("div", "exam-chips exam-service-chips");
    [...new Set(serviceQuestions.map((q) => q.domain))].forEach((cat) => {
      const b = el("button", "exam-chip");
      b.type = "button";
      b.append(el("b", "", cat), el("span", "", `${serviceQuestions.filter((q) => q.domain === cat).length}問`));
      b.setAttribute("aria-pressed", String($("quiz-domain").value === cat));
      b.addEventListener("click", () => {
        $("quiz-domain").value = $("quiz-domain").value === cat ? "all" : cat;
        updatePool();
        renderOverview();
      });
      grid.append(b);
    });
    box.append(
      el("p", "exam-ov-h", "サービス知識は資格試験の問題とは別枠です。図鑑の 250 以上のサービスについて、用途・利用シーン・試験のキーワード・種類や機能・紛らわしいサービスとの違いを確認します。カテゴリを選んで絞り込めます。"),
      grid,
    );
    return;
  }
  const picking = code === "all" || code === "goal";
  if (kind === "pool" && !picking && !poolLoaded.has(code)) {
    box.append(certBack(), el("p", "exam-ov-h", POOL_COUNT[code] ? "問題データを読み込み中…" : `${code} の追加問題は準備中です。「資格を選びなおす」から SAA-C03・SAP-C03・SOA-C03・AIP-C01・SCS-C03 を選んでください。`));
    return;
  }
  if ((kind === "expert" || kind === "pool") && picking) {
    // 上級チャレンジ・追加問題: 資格ごとの問題数と、解いた数
    const grid = el("div", "exam-chips");
    const only = code === "goal" ? goalCodes() : null;
    const soons = []; // 準備中の資格は、選べる資格の後ろに並べる
    EXAMS.forEach((e) => {
      const list = expertQs.get(e.code) || [];
      const total = kind === "pool" ? POOL_COUNT[e.code] || 0 : list.length;
      if (only && !only.includes(e.code)) return;
      if (!total) {
        // まだ問題のない資格は「準備中」の押せないカードにする(受験が終了した旧版は出さない)
        if (retired(e)) return;
        const soon = el("button", "exam-chip expert-chip exam-chip-soon");
        soon.type = "button";
        soon.disabled = true;
        soon.append(el("b", "", e.code), el("span", "", "準備中"));
        soon.title = `${e.name}(準備中)`;
        soons.push(soon);
        return;
      }
      const done = list.filter((q) => lastMap.has(q.id));
      const ok = done.filter((q) => lastMap.get(q.id).correct).length;
      const doneText = kind === "pool" ? (poolDone(e.code) ? `実施 ${poolDone(e.code)}` : "未実施") : done.length ? `実施 ${done.length} · 正解 ${ok}` : "未実施";
      const b = el("button", "exam-chip expert-chip");
      b.type = "button";
      b.append(el("b", "", e.code), el("span", "", `${total}問`), el("span", "exam-chip-done", doneText));
      b.title = e.name;
      b.addEventListener("click", () => {
        $("quiz-cert").value = e.code;
        $("quiz-cert").dispatchEvent(new Event("change"));
      });
      grid.append(b);
    });
    grid.append(...soons);
    box.append(
      el("p", "exam-ov-h", kind === "pool" ? "追加問題は、新しく作った問題のうち、「資格試験の問題」に入っていないものです。全問に構成図・比較表と、不正解の選択肢ごとの解説が付いています。資格を選ぶと、難易度と分野を選べます。" : "上級チャレンジは、試験の想定レベルより一段難しい専門的な問題です。複数のサービスの制約が絡む設計、拮抗するトレードオフ、障害の根本原因の特定などを扱います。通常の資格問題演習・成績の集計とは別枠で記録されます。"),
      grid,
    );
    return;
  }
  if (code === "all" || code === "goal") {
    const grid = el("div", "exam-chips");
    const only = code === "goal" ? goalsWithQs() : null;
    EXAMS.forEach((e) => {
      const n = examQs.get(e.code)?.length || 0;
      if (!n || (only && !only.includes(e.code))) return;
      if (!only && retired(e)) return; // 受験が終了した旧版はチップに出さない(資格の選択欄からは選べる)
      const b = el("button", "exam-chip");
      b.type = "button";
      b.append(el("b", "", e.code), el("span", "", `${n}問`), el("span", "exam-chip-done", progressText(e.code).replace(/\/\d+問/, "問")));
      b.title = e.name;
      b.addEventListener("click", () => {
        $("quiz-cert").value = e.code;
        $("quiz-cert").dispatchEvent(new Event("change"));
      });
      grid.append(b);
    });
    box.append(el("p", "exam-ov-h", only ? "目標の資格の問題をまとめて出題します。資格を選ぶと、分野ごとに演習できます" : "資格を選ぶと、分野ごとに演習できます。選ばずに「はじめる」と、全資格から出題します"), grid);
    return;
  }
  const ex = examByCode.get(code);
  const every = qsOf(code);
  const diff = $("quiz-difficulty").value;
  const qs = diff === "all" ? every : every.filter((q) => q.difficulty === Number(diff));
  const head = el("div", "exam-ov-top");
  const link = el("a", "", "公式試験ガイド ↗");
  link.href = ex.guide;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  const pg = kind === "exam" ? examProgress(code) : { done: every.filter((q) => lastMap.has(q.id)).length, total: every.length, answers: every.reduce((n, q) => n + (totalMap.get(q.id) || 0), 0) };
  head.append(certBack(), el("b", "", `${ex.code} ${ex.name}`), el("span", "exam-ov-done", `今までに ${pg.done} / ${pg.total} 問を実施(回答 ${pg.answers} 回)`), el("span", "muted", `採点対象 ${ex.scored} 問${ex.scoredEstimated ? "(推定)" : ""}${ex.retire ? ` · ${ex.retire} で受験終了` : ""}`), link);
  const table = el("div", "exam-ov-rows");
  const curDom = $("quiz-domain").value;
  const allRow = el("button", "exam-ov-row exam-ov-all");
  allRow.type = "button";
  allRow.setAttribute("aria-pressed", String(curDom === "all"));
  allRow.append(el("span", "exam-ov-name", "すべての分野"), el("span", "exam-ov-n", `${qs.length}問`));
  allRow.addEventListener("click", () => {
    $("quiz-domain").value = "all";
    updatePool();
    renderOverview();
  });
  table.append(allRow);
  const maxWeight = Math.max(...ex.domains.map(([, weight]) => weight));
  ex.domains.forEach(([name, w], i) => {
    const sub = qs.filter((q) => q.exams[code][0] === i + 1);
    const imp = { S: 0, A: 0, B: 0, C: 0 };
    sub.forEach((q) => imp[importanceOf(q, code) || "C"]++);
    const row = el("button", "exam-ov-row");
    row.type = "button";
    const bar = el("span", "exam-ov-bar");
    bar.setAttribute("aria-hidden", "true");
    const fill = el("i");
    fill.style.width = `${w / maxWeight * 100}%`;
    bar.append(fill);
    const weight = el("span", "exam-ov-w", `${w}%`);
    if (w === maxWeight) weight.classList.add("highest");
    row.append(
      el("span", "exam-ov-name", `分野${i + 1} ${name}`),
      weight,
      bar,
      el("span", "exam-ov-n", kind === "exam" ? `${sub.length}問 ／ 重要度 S・A ${imp.S + imp.A}問` : `${sub.length}問`),
    );
    row.setAttribute("aria-pressed", String(curDom === "d:" + (i + 1)));
    row.addEventListener("click", () => {
      $("quiz-domain").value = "d:" + (i + 1);
      updatePool();
      renderOverview();
    });
    table.append(row);
  });
  // 難易度の隣に分野を並べる(幅が狭いときは縦に並ぶ)
  const domains = el("div", "domain-pick");
  domains.append(el("p", "exam-ov-weight-label", "分野を選ぶ(％は試験の配点)"), table);
  const cols = el("div", "pick-cols");
  cols.append(difficultyPick(every), domains);
  box.append(head, cols, el("p", "importance-note", `${kind === "exam" ? `${IMPORTANCE_NOTE} ` : ""}サイト内の正答率は公式スコアではありません。`));
}
$("quiz-cert").addEventListener("change", () => {
  fillDomains();
  renderOverview();
  syncKind();
  renderKindProgress();
  needPool();
});
$("quiz-difficulty").addEventListener("change", () => renderOverview());
/** 追加問題: 選んだ資格の問題データを読み込む */
function needPool() {
  const code = $("quiz-cert").value;
  if (kind !== "pool" || !POOL_COUNT[code] || poolLoaded.has(code)) return;
  loadPool(code).catch((err) => {
    console.error(err);
    if (kind === "pool" && $("quiz-cert").value === code) $("exam-overview").replaceChildren(certBack(), el("p", "exam-ov-h", "問題データを読み込めませんでした。通信を確認して、資格を選びなおしてください。"));
  });
}
/* 追加問題を読み込んだら、出題対象と回答履歴に加えて表示し直す */
window.addEventListener("pool-ready", (e) => {
  const { code, list } = e.detail;
  list.forEach((q) => { questionMap.set(q.id, q); allQuestions.push(q); });
  const back = retiredAttempts.filter((a) => questionMap.has(a.id));
  if (back.length) {
    retiredAttempts = retiredAttempts.filter((a) => !questionMap.has(a.id));
    attempts = [...attempts, ...back].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    back.forEach(indexAttempt);
    updateSvcMarks();
  }
  if (!session.length) {
    if (kind === "pool" && ($("quiz-cert").value === code || !examByCode.has($("quiz-cert").value))) { fillDomains(); renderOverview(); syncKind(); }
    renderKindProgress();
    updatePool();
    if (back.length) stats();
    renderFavs();
    renderPaused();
  } else setupDirty = true;
});
/* ---------- 実試験と同じ問題数 ---------- */
/** 選択中の試験の実試験の問題数(すべての資格のときは 65 問) */
function realCount() {
  const code = $("quiz-cert").value;
  return examByCode.get(code === "goal" ? goalsWithQs()[0] : code)?.real?.[0] || 65;
}
/** 選択中の試験の本番の試験時間(分)。すべての資格のときは 130 分 */
function realMinutes() {
  const code = $("quiz-cert").value;
  return examByCode.get(code === "goal" ? goalsWithQs()[0] : code)?.real?.[1] || 130;
}
function syncReal() {
  const o = $("quiz-limit").querySelector('option[value="real"]');
  if (!o) return;
  const ex = examByCode.get($("quiz-cert").value);
  o.textContent = ex?.real ? `本番形式 · ${ex.real[0]}問・制限時間 ${ex.real[1]}分(解説は終了後)` : "本番形式 · 65問・制限時間 130分(資格を選ぶとその試験の問題数)";
  o.hidden = o.disabled = kind !== "exam";
  if (kind !== "exam" && $("quiz-limit").value === "real") $("quiz-limit").value = "10";
}
/** 実試験の形式: 試験全体なら分野の配点に合わせて各分野から、ほかは範囲内からランダムに選ぶ */
function pickReal(cands, n) {
  const code = $("quiz-cert").value;
  const ex = examByCode.get(code);
  if (!ex || $("quiz-domain").value !== "all" || presetIds || cands.length <= n) return cands.slice(0, n);
  if (UPPER.includes(code) && $("quiz-difficulty").value === "all" && $("quiz-mode").value === "all") {
    const plan=mixedPlan(cands,ex,n);
    if(plan.selected.length) return plan.selected;
  }
  const raw = ex.domains.map(([, w], i) => ({ d: i + 1, x: (n * w) / 100 }));
  const total = ex.domains.reduce((a, [, w]) => a + w, 0);
  raw.forEach((r) => (r.x = (r.x * 100) / total));
  raw.forEach((r) => (r.q = Math.floor(r.x)));
  let left = n - raw.reduce((a, r) => a + r.q, 0);
  [...raw].sort((a, b) => (b.x % 1) - (a.x % 1)).forEach((r) => left-- > 0 && r.q++);
  const out = [];
  raw.forEach(({ d, q }) => out.push(...cands.filter((c) => c.exams[code]?.[0] === d).slice(0, q)));
  for (const c of cands) if (out.length < n && !out.includes(c)) out.push(c);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
/* ---------- 演習の種類(資格試験 / サービス知識) ---------- */
function syncKind() {
  const svc = kind === "service";
  document.querySelectorAll("#quiz-kind [data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
  const code = $("quiz-cert").value;
  $("practice-exam-pill").textContent = svc ? "サービス知識(試験外)" : code === "all" ? "全資格対応" : code === "goal" ? "目標の資格" : code;
  const list = svc || code === "all" || code === "goal" ? bankQ() : qsOf(code);
  // 出題形式(選ぶ数)ごとの問題数
  const byCount = new Map();
  list.forEach((q) => byCount.set(formatOf(q), (byCount.get(formatOf(q)) || 0) + 1));
  const fmtName = (n) => n === "matching" ? "対応付け" : n === "ordering" ? "並べ替え" : n === "1" ? "単一" : `${n}つ選択`;
  const types = [...byCount.keys()].sort().map((n) => `${fmtName(n)}${byCount.get(n)}問`).join(" / ");
  $("practice-type-pill").textContent = svc ? `サービス知識 ${list.length}問` : kind === "expert" ? `上級チャレンジ ${list.length}問` : kind === "pool" ? `追加問題 ${poolCodes().reduce((n, c) => n + POOL_COUNT[c], 0).toLocaleString()}問` : types;
  syncReal();
}
document.querySelectorAll("#quiz-kind [data-kind]").forEach((b) =>
  b.addEventListener("click", () => {
    if (kind === b.dataset.kind) return;
    kind = b.dataset.kind;
    presetIds = null;
    $("quiz-difficulty").value = "all";
    fillDomains();
    renderOverview();
    syncKind();
    updatePool();
    needPool();
  }),
);
renderKindProgress();
fillDomains();
renderOverview();
syncKind();
["quiz-cert", "quiz-domain", "quiz-difficulty", "quiz-mode", "quiz-limit"].forEach((id) =>
  $(id)?.addEventListener("change", updatePool),
);
// 出題方式は次に開いたときも引き継ぐ
$("quiz-method").value = readRounds().on ? "round" : "random";
$("quiz-method").addEventListener("change", () => {
  store.set(ROUND_KEY, { ...readRounds(), on: $("quiz-method").value === "round" });
  updatePool();
});
updatePool();
// ノートなどから「このサービスの問題」を出題する
window.addEventListener("practice-preset", (e) => {
  const ids = e.detail?.ids || [];
  presetIds = ids.length ? new Set(ids) : null;
  svcFilter = null;
  if ($("quiz-svc")) $("quiz-svc").value = "";
  $("preset-label").textContent = e.detail?.label || "";
  ["quiz-cert", "quiz-difficulty", "quiz-mode"].forEach((id) => ($(id).value = "all"));
  if (!$("quiz-cert").value) $("quiz-cert").value = defaultCert(); // 目標に集中しているときは「すべて」が無い
  fillDomains();
  renderOverview();
  $("quiz-limit").value = "1000";
  settings();
});
$("preset-clear")?.addEventListener("click", () => {
  presetIds = null;
  updatePool();
});

/* ---------- セッション ---------- */
let sessionReadiness = null, deferredMock = false, finalizedMock = false;
// 結果画面の「誤答を復習する」で開いたとき、前後の移動を今回間違えた問題だけに絞る
let reviewWrong = null; // { s: 対象のセッション, ids: 間違えた問題の番号 }
const wrongNav = () => (finished && reviewWrong && reviewWrong.s === session ? reviewWrong.ids : null);
const privateReadiness = () => sessionReadiness?.type === "reserved" || isDedicated(sessionReadiness?.type);
let session = [], // 問題
  states = [], // { sel:Set, submitted, correct, visited, order } sel は元の選択肢番号。order は表示順(表示位置 → 元の番号)
  position = 0,
  maxVisited = -1, // 表示したことのある最も後ろの問題
  sessionId = 0, // 演習を始めるたびに増やす(番号ボタンの作り直しの判定)
  selections = new Set(),
  submitted = false,
  results = [],
  finished = false;
function cur() {
  return states[position];
}
/** 選択肢の表示順。まだ無ければ毎回ランダムに作る(回答後は保持して並びを変えない) */
function orderOf(q, s) {
  if (!Array.isArray(s.order) || s.order.length !== q.choices.length || ![...s.order].sort((a, b) => a - b).every((v, i) => v === i)) s.order = shuffledOrder(q.choices.length);
  return s.order;
}
function statusOf(i) {
  const s = states[i];
  if (s.submitted) return hideAnswers() ? "done" : s.correct ? "ok" : "ng";
  if (i === position) return "todo";
  return s.visited || i < maxVisited ? "miss" : "todo";
}
function counts() {
  let ok = 0, ng = 0, skip = 0, todo = 0;
  states.forEach((_, i) => {
    const st = statusOf(i);
    if (st === "ok" || st === "done") ok++;
    else if (st === "ng") ng++;
    else if (st === "miss") skip++;
    else todo++;
  });
  return { ok, ng, skip, todo, unanswered: states.filter((s) => !s.submitted).length };
}
function activeAssessmentSection() {
  if(finished||sessionReadiness?.examOperation||!isDedicated(sessionReadiness?.type)||!(sessionReadiness.mockVersion>=3))return {start:0,end:session.length,index:0,active:false};
  return assessmentSection(sessionReadiness.boundaries,sessionReadiness.assessmentFloor,session.length);
}
function renderMap() {
  const map = $("quiz-map");
  if (!map) return;
  const n = session.length;
  // 誤答の復習中は、間違えた問題の番号だけを並べる(正解した問題は出さない)
  const wl = wrongNav();
  const shown = wl ? wl.length : n;
  const two = shown > (matchMedia("(max-width:760px)").matches ? 10 : 20);
  map.classList.toggle("two", two);
  map.style.setProperty("--cols", two ? Math.ceil(shown / 2) : shown);
  // 問題数が同じなら番号ボタンを作り直さず、状態だけ更新する
  const reuse = map.childElementCount === n && map.dataset.session === String(sessionId);
  if (!reuse) {
    map.dataset.session = String(sessionId);
    map.replaceChildren(
      ...session.map((q, i) => {
        const b = el("button");
        b.type = "button";
        b.dataset.jump = i;
        b.append(el("span", "", String(i + 1)));
        return b;
      }),
    );
  }
  const buttons = map.children, section=activeAssessmentSection();
  for (let i = 0; i < n; i++) {
    const st = statusOf(i);
    const b = buttons[i];
    b.hidden = !!wl && !wl.includes(i);
    b.disabled=section.active&&(i<section.start||i>=section.end);
    const cls = `qm ${st}${i === position ? " current" : ""}${states[i].flagged?" flagged":""}`;
    if (b.className === cls) continue;
    b.className = cls;
    const label = { ok: "正解", ng: "不正解", done: "回答済み", miss: "未回答", todo: "これから" }[st];
    b.setAttribute("aria-label", `問${i + 1} ${label}${i === position ? "（表示中）" : ""}`);
    b.title = `問${i + 1}：${label}${states[i].flagged?"（見直し）":""}`;
    b.firstElementChild.textContent=String(i+1)+(states[i].flagged?"⚑":"");
    if(states[i].flagged)b.setAttribute("aria-label",b.getAttribute("aria-label")+"・見直し");
  }
  const c = counts();
  if (wl) {
    $("quiz-flag").hidden=true; $("quiz-flag-jump").hidden=true;
    $("quiz-tally").replaceChildren(el("span", "t ng", `誤答 ${wl.length}問を復習中`));
    $("quiz-miss").hidden = true;
    return;
  }
  $("quiz-tally").replaceChildren(
    ...(hideAnswers() ? [el("span", "t done", `回答済み ${c.ok}`)] : [el("span", "t ok", `正解 ${c.ok}`), el("span", "t ng", `不正解 ${c.ng}`)]),
    el("span", "t miss", `未回答 ${c.skip}`),
    el("span", "t todo", `残り ${c.todo}`),
  );
  const miss = $("quiz-miss");
  const availableMiss=states.filter((_,i)=>i>=section.start&&i<section.end&&statusOf(i)==="miss").length;
  miss.hidden = !availableMiss;
  miss.querySelector("b").textContent = availableMiss;
  const op=!!sessionReadiness?.examOperation&&!finished;
  $("quiz-flag").hidden=!op; $("quiz-flag").textContent=cur()?.flagged?"⚑ 見直し解除":"⚐ 見直しにマーク"; $("quiz-flag").setAttribute("aria-pressed",String(!!cur()?.flagged));
  $("quiz-flag-jump").hidden=!op; const flagged=states.filter(s=>s.flagged).length; $("quiz-flag-jump").disabled=!flagged; $("quiz-flag-jump").textContent="見直し "+flagged+"問へ";
}
function renderChoiceMarks(q) {
  if (q.format) return;
  const s = cur();
  const order = orderOf(q, s);
  $("quiz-choices").querySelectorAll(".choice").forEach((label, pos) => {
    const i = order[pos];
    label.classList.remove("is-right", "is-wrong", "is-missed");
    const txt = label.querySelector(".choice-text");
    const c = q.choices[i];
    txt.replaceChildren();
    if (s.submitted && !hideAnswers() && !c.correct && c.marks?.length) markedText(c.text, c.marks, txt);
    else txt.textContent = c.text;
    if ((!s.submitted && !finished) || hideAnswers()) return;
    const chosen = s.sel.has(i);
    if (q.choices[i].correct) label.classList.add(chosen ? "is-right" : "is-missed");
    else if (chosen) label.classList.add("is-wrong");
  });
}
/* ---------- 技術的要件との関連 ---------- */
// 問題文の条件(根拠ライン)と、各選択肢の理由を「要件の種類」で結び付ける。キーワードは要件の種類ごとの言い回し
const REQ_CATS = [
  ["性能", /性能|遅延|レイテンシ|応答|スループット|高速|ミリ秒|秒以内|分以内|時間以内|待ち|処理時間|同時実行|スロットリング/],
  ["可用性", /可用性|障害|フェイルオーバー|冗長|停止|ダウンタイム|RTO|RPO|復旧|耐久|災害|リージョン障害|AZ/],
  ["セキュリティ", /セキュリティ|暗号|権限|認可|認証|アクセス許可|漏え|公開|機密|最小権限|キー|鍵|監査|コンプライアンス|個人情報|改ざん/],
  ["運用", /運用|手作業|手動|管理の手間|オーバーヘッド|保守|自動|開発工数|労力|カスタムコード|コードの/],
  ["コスト", /コスト|費用|料金|安価|課金|節約|低価格|最も安/],
  ["規模", /規模|大量|数百万|数千|スケール|拡張|増加|急増|ピーク/],
  ["既存環境", /既存|オンプレ|移行|変更せず|改修|そのまま|互換/],
  ["整合性・順序", /整合性|順序|重複|冪等|一貫/],
];
const KIND_CAT = { "性能・時間の条件": "性能", "可用性の条件": "可用性", "セキュリティの条件": "セキュリティ", "運用の条件": "運用", "コストの条件": "コスト", "規模の条件": "規模", "既存環境の条件": "既存環境" };
function catsOf(text) {
  return REQ_CATS.filter(([, re]) => re.test(text || "")).map(([c]) => c);
}
/** 問題文の要件(根拠ライン)ごとの種類。[{ i, kind, quote, cats }] */
function reqLines(q) {
  return (q.lines || [])
    .map(([a, b, kind], i) => {
      const quote = q.prompt.slice(a, b);
      const cats = new Set(catsOf(quote));
      if (KIND_CAT[kind]) cats.add(KIND_CAT[kind]);
      return { i, kind, quote, cats: [...cats] };
    })
    .filter((r) => r.kind !== "手掛かり" || r.cats.length);
}
/** 不正解の理由が触れている要件(問題文の該当箇所)を最大 2 つ */
function missedReqs(q, choice, reqs) {
  const cats = catsOf(`${choice.explanation || ""} ${choice.badReason || ""}`);
  if (!cats.length) return [];
  const hit = reqs.filter((r) => r.cats.some((c) => cats.includes(c)));
  return hit.sort((x, y) => y.cats.filter((c) => cats.includes(c)).length - x.cats.filter((c) => cats.includes(c)).length).slice(0, 2);
}
// Amazon Bedrock Agents は現在 Agents Classic に名称が変わり、新規の申し込みを受け付けていない
const BEDROCK_AGENTS = /Bedrock Agents|Bedrock のエージェント|Bedrock エージェント|Agents for Amazon Bedrock/;
function appendOperationDetails(box, q) {
  const text = [q.prompt, q.explanation, ...(q.slots || []), ...(q.reasons || []),
    ...q.choices.flatMap(({ text, explanation }) => [text, explanation])].join("\n");
  const ids = new Set(relatedOperationIds(q.id, q.sourceIds));
  for (const { id } of findTerms(text)) if (termById.get(id)?.words || termById.get(id)?.shard !== undefined) ids.add(id);
  if (!ids.size) return;
  const section = el("section", "question-operations");
  const links = el("div");
  for (const id of ids) links.append(termButton(id, termById.get(id).term));
  section.append(el("h4", "", "AWS 操作・設定の詳細解説"), links);
  box.append(section);
}
function feedback(q) {
  const s = cur();
  const box = $("quiz-feedback");
  box.replaceChildren();
  box.hidden = (!s.submitted && !finished) || hideAnswers();
  if (box.hidden) return;
  if (q.format) {
    const head=el("div", `feedback-head ${s.correct?"good":"bad"}`);
    head.append(el("h3",s.correct?"feedback-correct":"feedback-wrong",s.correct?"✓ 正解です":"すべての位置・対応が正しい場合に正解です"),masteryBadge(q.id));
    box.append(head);
    q.slots.forEach((slot,i)=>{
      const user=slotChoice(q,s.sel,i), right=q.key[i];
      const card=el("div",user===right?"explanation is-correct":"explanation is-chosen");
      card.append(el("strong","",slot),el("p","",`正解：${q.choices[right].text}`),el("p","",`あなたの回答：${user<0?"未回答":q.choices[user].text}`),el("p","",q.reasons[i]));
      box.append(card);
    });
    appendOperationDetails(box, q);
    { const sc = specChangeBox(q); if (sc) box.append(sc); }
    box.append(contentMeta(q));
    return;
  }
  const order = orderOf(q, s);
  const L = labelsFor(order, LETTERS); // 元の番号 → 表示ラベル
  const head = el("div", `feedback-head ${s.correct ? "good" : "bad"}`);
  head.append(
    el("h3", s.correct ? "feedback-correct" : "feedback-wrong", s.correct ? "✓ 正解です" : "もう一度、考え方を整理しましょう"),
    el(
      "p",
      "",
      `正解：${order.filter((i) => q.choices[i].correct).map((i) => L[i]).join("・")}` +
        (s.correct ? "" : `　／　あなたの回答：${order.filter((i) => s.sel.has(i)).map((i) => L[i]).join("・")}`),
    ),
  );
  // 選んだ不正解の選択肢が「危険」「不適切」だったとき
  if (!s.correct) head.append(chosenAlert(q, s.sel, L));
  if (!isSvc(q)) head.append(masteryBadge(q.id));
  box.append(head);
  // 論点・トピック
  if (q.concept) {
    const c = el("p", "fb-concept");
    c.append(el("b", "", "論点"), document.createTextNode(q.concept), el("span", "muted", ` · ${q.topic}`));
    box.append(c);
  }
  // 正解したときは、根拠と解説を閉じた状態で置く(「解説を見る」で開いて確認できる)。不正解のときは開いたまま表示する
  let body = box;
  if (s.correct) {
    body = el("details", "fb-collapse");
    body.append(el("summary", "fb-collapse-h", "解説を見る(正解したので閉じています)"));
    box.append(body);
  }
  // 根拠ライン: 問題文のどこから正解が導けるか
  const exS = sentencesOf(q.explanation || "");
  if (q.lines?.length) {
    const card = el("section", "evidence-card");
    card.append(el("p", "eyebrow", "REQUIREMENTS · 技術的要件と正解の関係(問題文のこの条件から正解が決まります)"));
    card.append(linedText(q.prompt, q.lines, el("p", "ev-text"), true));
    const ol = el("ol", "ev-list");
    q.lines.forEach(([a, b, kind, ei], i) => {
      const li = el("li", `ev-${i % 4}`);
      const top = el("div", "ev-row");
      top.append(el("span", "ev-num", NUM[i] || String(i + 1)), el("span", "ev-kind", kind), el("q", "ev-quote", q.prompt.slice(a, b)));
      li.dataset.req = String(i);
      li.append(top);
      if (exS[ei]) {
        const why = el("p", "ev-why");
        why.append(el("span", "ev-arrow", "→ "));
        linkify(exS[ei], why);
        li.append(why);
      }
      ol.append(li);
    });
    card.append(ol);
    body.append(card);
  }
  // 解説(サービス名は図鑑へのリンク)
  const exp = el("div", "explanations");
  if (q.explanation) {
    exp.append(el("p", "eyebrow", "EXPLANATION · 解説"));
    const lead = el("div", "fb-explanation");
    lead.append(...textBlocks(textRows(q.explanation, false, true), (tag, t) => linkify(t, el(tag))));
    exp.append(lead);
  }
  if (BEDROCK_AGENTS.test([q.prompt, q.explanation, ...q.choices.map((c) => c.text)].join(" "))) {
    const n = el("p", "fb-note-renamed");
    n.append(el("b", "", "補足：名称と提供状況の変更"), document.createTextNode("Amazon Bedrock Agents は現在「Agents Classic」に名称が変わり、新規の利用申し込みは受け付けていません(すでに使っている場合は引き続き利用できます)。新しくエージェントを構築する場合は Amazon Bedrock AgentCore を使います。エージェントにツールやナレッジベースを組み合わせるという設計の考え方は、この問題と同じです。"));
    exp.append(n);
  }
  exp.append(el("p", "eyebrow", q.choices.some((c) => c.explanation) ? "ALL CHOICES · 選択肢ごとの理由" : "CHOICES · 選択肢"));
  exp.append(rateSummary(q));
  // 判断軸・比較表(と、構成図付きで解くモードなら選択肢ごとの構成図)を、読み込めたら差し込む(qx.js)
  const qxTop = el("div", "qx-top"), qxEnd = el("div", "qx-end"), qxSlots = [];
  const reqs = reqLines(q);
  exp.append(qxTop);
  order.forEach((i) => {
    const choice = q.choices[i];
    const row = el("div", choice.correct ? "explanation is-correct" : s.sel.has(i) ? "explanation is-chosen" : "explanation");
    row.append(el("strong", "", `${L[i]} · ${choice.correct ? "正解" : "不正解"}${s.sel.has(i) ? " / あなたの回答" : ""}`));
    row.append(choice.correct ? linkify(choice.text, el("p", "choice-recap")) : markedText(choice.text, choice.marks, el("p", "choice-recap"), true));
    // why: 4 段落型の解説があれば qx.js が中身を差し替える(無い選択肢は空のまま隠しておく)
    const why = el(choice.correct ? "p" : "div", choice.correct ? "" : "why-text");
    if (choice.explanation) {
      if (choice.correct) linkify(choice.explanation, why);
      else why.append(el("span", "why-label", "なぜ間違い"), linkify(choice.explanation, el("span", "why-body")));
    } else why.hidden = true;
    row.append(why);
    const evidenceNote=TECHNICAL_REVIEWS[q.id]?.optionNotes[i];
    if(evidenceNote)row.append(el("p","why-text","公式資料との照合："+evidenceNote));
    if (!choice.correct) {
      const miss = missedReqs(q, choice, reqs);
      if (miss.length) {
        const r = el("p", "req-miss");
        r.append(el("span", "req-miss-h", "合わない要件"));
        miss.forEach((m) => {
          const chip = el("span", "req-chip", `${NUM[m.i] || m.i + 1} ${m.kind}「${m.quote.length > 28 ? m.quote.slice(0, 28) + "…" : m.quote}」`);
          r.append(chip);
        });
        row.append(r);
      }
    } else if (reqs.length && q.selectCount === 1) {
      const r = el("p", "req-ok");
      r.append(el("span", "req-miss-h", "満たす要件"), el("span", "req-chip ok", reqs.map((m) => NUM[m.i] || m.i + 1).join(" ") + " のすべて"));
      row.append(r);
    }
    if (!choice.correct) row.append(rateTag(q, i));
    const slot = el("div", "qx-slot");
    row.append(slot);
    qxSlots.push([i, slot, why]);
    exp.append(row);
  });
  exp.append(qxEnd);
  if (!isSvc(q)) fillQx(q, { top: qxTop, slots: qxSlots, end: qxEnd, order, labels: L, sel: s.sel });
  body.append(exp);
  // 問題に登場したサービス → 図鑑
  const rel = servicesIn(q.prompt, ...q.choices.map((c) => c.text), q.explanation || "");
  if (q.service && !rel.includes(q.service)) rel.unshift(q.service);
  const foot = el("div", "feedback-links");
  if (rel.length) {
    foot.append(el("span", "muted", "登場したサービスを図鑑で確認:"));
    rel.slice(0, 10).forEach((id) => {
      const a = el("a", "note-chip svc-link", svcById.get(id)?.name || id);
      a.href = `#services/${id}`;
      a.dataset.svc = id;
      foot.append(a);
    });
  }
  // 苦手克服: 同じ資格の範囲で、登場したサービスの関連問題を解く
  if (kind === "exam" && !isSvc(q) && rel.length && !sessionReadiness?.examOperation) {
    const code = examFor(q);
    const same = code ? examQs.get(code) || [] : [];
    const row = el("div", "svc-drill");
    row.append(el("span", "muted", `${code} の関連問題で演習:`));
    rel.slice(0, 6).forEach((id) => {
      const n = same.filter((x) => x.id !== q.id && svcIdsOf(x).has(id)).length;
      if (!n) return;
      const b = el("button", "note-chip svc-drill-btn", svcName(id));
      b.type = "button";
      b.append(el("small", "", ` ${n}問`));
      b.title = `${code} の範囲で ${svcName(id)} が登場する問題に絞り込んで演習を準備します`;
      b.addEventListener("click", () => focusService(id, code));
      row.append(b);
    });
    if (row.children.length > 1) foot.append(row);
  }
  const docId = (q.service && svcById.get(q.service)?.doc && q.service) || servicesIn(...q.choices.filter((c) => c.correct).map((c) => c.text), q.explanation || "").find((id) => svcById.get(id)?.doc) || rel.find((id) => svcById.get(id)?.doc);
  const docUrl = q.source || (docId && svcById.get(docId).doc);
  if (docUrl) {
    const source = el("a", "source-link", `公式ドキュメントで確認${!q.source && docId ? `(${svcById.get(docId).name})` : ""} ↗`);
    source.href = docUrl;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    foot.append(source);
  }
  appendOperationDetails(box, q);
  box.append(foot);
  { const sc = specChangeBox(q); if (sc) box.append(sc); }
  box.append(contentMeta(q));
}
function syncButtons() {
  const q = session[position],
    s = cur();
  $("quiz-submit").hidden = !q.format || s.submitted || finished || deferredMock; // 新形式は明示的に確定
  $("quiz-submit").disabled = !complete(q,selections);
  $("quiz-next").hidden = !s.submitted && !finished && !sessionReadiness?.examOperation;
  const wl = wrongNav();
  const last = wl ? position >= wl[wl.length - 1] : position === session.length - 1;
  $("quiz-next").textContent = last ? "結果を見る →" : wl ? "次の誤答へ →" : "次の問題へ →";
  const section=activeAssessmentSection();
  $("quiz-prev").disabled = wl ? position <= wl[0] : position === section.start;
  if (wl) $("quiz-prev").textContent = "← 前の誤答";
  else $("quiz-prev").textContent = "← 前の問題";
  if(section.active&&position===section.end-1&&section.end<session.length)$("quiz-next").textContent="次の評価区分へ →";
  $("quiz-skip").hidden = s.submitted || last || finished || !!sessionReadiness?.examOperation;
  $("quiz-finish").hidden = finished;
  // 結果画面から見直し・誤答の復習を開いているときは、画面上部（ツールバー先頭）にも「結果に戻る」を出す
  let backTop = $("quiz-back-result");
  if (!backTop && finished) {
    backTop = el("button", "quiz-back-result primary", "← 結果に戻る");
    backTop.id = "quiz-back-result";
    backTop.type = "button";
    backTop.addEventListener("click", () => showResult());
    $("quiz-position").before(backTop);
  }
  if (backTop) backTop.hidden = !finished;
  $("quiz-selected").textContent = s.submitted
    ? (deferredMock && !finished ? "回答済み・終了前は変更できます" : "")
    : q.format ? `${selections.size} / ${q.selectCount} 入力済み（同じ候補は一度だけ使用）`
    : q.selectCount === 1
      ? selections.size
        ? `${labelsFor(orderOf(q, s), LETTERS)[[...selections][0]]} を選択`
        : "選択肢を選んでください（キー 1〜" + LETTERS[q.choices.length - 1] + "）"
      : `${selections.size} / ${q.selectCount} 選択 · あと ${q.selectCount - selections.size} つ${deferredMock ? "選択" : "選ぶと採点します"}`;
}
// ネイティブselectを使い、タッチ・キーボード・画面読み上げの全てで回答できる。
function renderStructured(q,s) {
  const box=$("quiz-choices"), order=orderOf(q,s), controls=[];
  box.append(el("legend","",q.format==="ordering"?"必要な手順を実行順に選んでください":"各項目に対応する候補を選んでください"));
  box.append(el("p","muted","同じ候補は一度だけ選択できます。全項目の一致で正解になります。"));
  q.slots.forEach((slot,i)=>{
    const label=el("label","choice");
    label.style.display="grid";
    label.append(el("span","choice-text",slot));
    const select=el("select");
    select.style.width="100%";select.style.maxWidth="100%";
    const empty=el("option","","選択してください");empty.value="";select.append(empty);
    for(const c of order){const o=el("option","",q.choices[c].text);o.value=String(c);select.append(o);}
    const chosen=slotChoice(q,selections,i);select.value=chosen<0?"":String(chosen);
    select.disabled=finished||(s.submitted&&!deferredMock);
    select.addEventListener("change",()=>{
      if(finished||(s.submitted&&!deferredMock))return;
      const next=select.value===""?-1:Number(select.value);
      for(const token of [...selections]){
        const slotIndex=Math.floor(token/q.choices.length);
        if(slotIndex===i || (next>=0 && token%q.choices.length===next))selections.delete(token);
      }
      if(next>=0)selections.add(slotToken(q,i,next));
      s.sel=new Set(selections);
      controls.forEach((ctl,j)=>{const c=slotChoice(q,selections,j);ctl.value=c<0?"":String(c);});
      if(deferredMock){s.submitted=complete(q,selections);s.correct=grade(q,selections);submitted=s.submitted;}
      $("quiz-progress").value=states.filter(x=>x.submitted).length;
      syncButtons();renderMap();if(sessionReadiness)savePaused();
    });
    controls.push(select);label.append(select);box.append(label);
  });
}
function render() {
  loadExplanations();
  loadExpertExplanations();
  loadWhy(); // 問題を表示したら、選択肢ごとの理由の読み込みを始める(1 回だけ)
  const q = session[position];
  $("quiz-question-number").textContent = questionNumber(q.id);
  const s = cur();
  s.visited = true;
  if (!finished) recordExposure([q]);
  if (position > maxVisited) maxVisited = position;
  selections = new Set(s.sel);
  submitted = s.submitted;
  const section=activeAssessmentSection();
  const wl = wrongNav();
  if (wl) {
    // 誤答の復習中は、間違えた問題の中で何問目かを出す
    $("quiz-position").textContent = `誤答の復習 ${Math.max(1, wl.indexOf(position) + 1)} / ${wl.length}（問${position + 1}）`;
    $("quiz-progress").max = wl.length;
    $("quiz-progress").value = Math.max(1, wl.indexOf(position) + 1);
  } else {
  $("quiz-position").textContent = `QUESTION ${String(position + 1).padStart(2, "0")} / ${session.length}`+(section.active?` · ${["独立ケース","重複判断なし","関連演習"][section.index]} ${position-section.start+1}/${section.end-section.start}`:"");
  $("quiz-progress").max = session.length;
  $("quiz-progress").value = states.filter((x) => x.submitted).length;
  }
  const code = examFor(q);
  const ex = examByCode.get(code);
  const [d, tier] = q.exams[code] || [];
  const p = probability(q, code);
  const others = Object.keys(q.exams).filter((c) => c !== code);
  paintFav(q.id);
  $("quiz-fav").hidden = hideAnswers() || q.kind === "reserved";
  $("quiz-diagram-toggle").hidden = hideAnswers() || !!q.format;
  if (isSvc(q)) $("quiz-domain-label").textContent = `サービス知識(試験外)· ${q.domain}`;
  else $("quiz-domain-label").textContent = `${code} · 分野${d} ${ex?.domains[d - 1]?.[0] || q.domain}${others.length ? ` · ほか ${others.join(" / ")}` : ""}`;
  let meta = $("quiz-meta2");
  if (!meta) {
    meta = el("span", "quiz-meta2");
    meta.id = "quiz-meta2";
    $("quiz-type").after(meta);
  }
  const band = probBand(p);
  const imp = importanceOf(q, code);
  const pr = el("span", `pill prob-pill importance-pill band-${band} imp-${imp}`, `学習重要度 ${imp || "—"}`);
  pr.title = importanceReason(q, code);
  const lv = el("span", `pill diff-pill lv${q.difficulty}`, isPool(q) ? `難易度 ${diffName(q)}` : `難易度 ${"★".repeat(q.difficulty)}${"☆".repeat(Math.max(0, 3 - q.difficulty))} ${DIFFICULTY[q.difficulty]}`);
  lv.title = diffName(q);
  const tp = el("span", "pill topic-pill", q.topic || "");
  // この問題の正答率: 演習を始めた時点までの全回答(今回の演習中の回答は含めない)から計算する
  const pv = prevResults.get(q.id);
  let times = 0, hits = 0;
  if (pv) for (const a of attempts) if (a && a.id === q.id && a.at <= pv.at) { times++; if (a.correct) hits++; }
  const rate = times ? Math.round((hits / times) * 100) : 0;
  const prev = pv && times
    ? el("span", `pill prev-pill ${rate >= 80 ? "ok" : rate < 50 ? "ng" : "mid"}`, `正答率 ${rate}% · ${hits}/${times} 回正解`)
    : el("span", "pill prev-pill new", "初めての問題");
  if (pv && times) prev.title = `これまでにこの問題を ${times} 回解き、${hits} 回正解しています(前回は ${new Date(pv.at).toLocaleString("ja-JP")} に${pv.correct ? "正解" : "不正解"})。今回の演習中の回答は、次の演習から反映されます。`;
  tp.hidden = !q.topic;
  if (isSvc(q)) {
    const kp = el("span", "pill svc-pill", "サービス知識 · 試験外");
    kp.title = "サービス図鑑の内容から作成した知識確認問題です。資格試験の問題とは別枠で記録されます。";
    meta.replaceChildren(prev, kp, lv, tp);
  } else if (q.mockSet) {
    const difficulty=q.mockVersion>=3?el("span","pill diff-pill","難度未校正"):lv;
    meta.replaceChildren(el("span","pill expert-pill","上級専用模試 "+(q.mockVersion===MOCK_VERSION?"改訂版":"旧版")+" 第"+q.mockSet+"回"),difficulty,tp);
  } else if (isExpert(q)) {
    const specialist=q.id.includes("-SPECIALIST-");
    const xp = el("span", "pill expert-pill", specialist?"専門実務演習 · 難度未校正":"上級チャレンジ · 試験より難しい");
    xp.title = q.why ? `難しいポイント：${q.why}` : specialist?"公式資料候補を付けた実務判断の演習。難度・技術査読未完。":"試験の想定レベルを超える専門的な問題です。";
    const xl = el("span", "pill diff-pill lvx", specialist?"設計・実装・障害分析":"難易度 ★★★★ 上級");
    const why = el("span", "pill why-pill", q.why ? `ポイント：${q.why}` : "");
    why.hidden = !q.why;
    meta.replaceChildren(prev, xp, xl, tp, why);
  } else if (isPool(q)) {
    const np = el("span", "pill expert-pill pool-pill", "追加問題");
    np.title = "追加問題(AI 作成・独立した査読の前)。資格ごとの実施数には含めません。";
    meta.replaceChildren(prev, np, lv, tp);
  } else meta.replaceChildren(prev, pr, lv, tp);
  if (hideAnswers()) { meta.replaceChildren(); $("quiz-domain-label").textContent = `${code || "試験"} · 本番形式`; }
  $("quiz-type").textContent = formatLabel(q);
  $("quiz-prompt").replaceChildren();
  if (hideAnswers()) $("quiz-prompt").textContent = q.prompt;
  else if (s.submitted && q.lines?.length) linedText(q.prompt, q.lines, $("quiz-prompt"), false);
  else termify(q.prompt, $("quiz-prompt"), EVERY_TIME); // 問題文の専門用語はクリックで解説を開ける
  $("quiz-choices").replaceChildren();
  if (q.format) renderStructured(q,s);
  else {
  $("quiz-choices").append(el("legend", "", q.selectCount === 1 ? "1つ選んでください" : `${q.selectCount}つ選んでください`));
  orderOf(q, s).forEach((i, pos) => {
    const choice = q.choices[i];
    const label = el("label", "choice");
    const input = el("input");
    input.type = q.selectCount === 1 ? "radio" : "checkbox";
    input.name = "answer";
    input.value = i;
    input.checked = selections.has(i);
    input.disabled = finished || (s.submitted && !deferredMock);
    input.addEventListener("change", () => {
      if (finished || (cur().submitted && !deferredMock)) return;
      if (q.selectCount === 1) selections.clear();
      if (input.checked) selections.add(i);
      else selections.delete(i);
      if (deferredMock && selections.size > q.selectCount) { selections.delete(i); input.checked = false; return; }
      cur().sel = new Set(selections);
      if (deferredMock) {
        s.submitted = selections.size === q.selectCount;
        s.correct = grade(q,selections);
        submitted = s.submitted;
         $("quiz-progress").value = states.filter(x=>x.submitted).length;
        syncButtons(); renderMap();
        if (sessionReadiness) savePaused();
        return;
      }
      syncButtons();
      // 規定数を選んだ時点で採点する(単一選択は選んだ直後、複数選択は指定数がそろった時点)
      if (selections.size === q.selectCount) $("answer-form").requestSubmit();
    });
    label.append(input, el("span", "choice-letter", LETTERS[pos]), el("span", "choice-text", choice.text));
    $("quiz-choices").append(label);
  });
  }
  renderChoiceMarks(q);
  feedback(q);
  syncButtons();
  renderMap();
  $("quiz-workspace").classList.toggle("reviewing", finished);
}
function step(d) {
  const list = wrongNav();
  if (!list) return goTo(position + d);
  const k = list.indexOf(position);
  const t = k >= 0 ? list[k + d] : d > 0 ? list.find((i) => i > position) : [...list].reverse().find((i) => i < position);
  if (t === undefined) {
    if (d > 0) showResult();
    return;
  }
  goTo(t);
}
function goTo(i, focus = true) {
  if (i < 0 || i >= session.length) return;
  const section=activeAssessmentSection();
  if(section.active&&i<section.start)return;
  if(section.active&&i>=section.end){
    if(section.end>=session.length)return;
    const id=sessionId, boundary=section.end;
    confirmBox("次の評価区分に進むと、これまでの区分に戻れなくなります。後半の類題から解答を推測することを防ぐためです。未回答は不正解として集計されます。","次の区分へ進む","現在の区分に戻る").then(ok=>{
      if(!ok||finished||sessionId!==id||activeAssessmentSection().end!==boundary)return;
      sessionReadiness.assessmentFloor=boundary;
      goTo(boundary,focus);
    });
    return;
  }
  position = i;
  // 未回答の問題は表示するたびに選択肢の並びを変える(回答済み・結果の確認中は並びを保つ)
  if (!states[i].submitted && !finished && !deferredMock) states[i].order = null;
  render();
  if (sessionReadiness && !finished) savePaused();
  scrollToQuiz(matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
  if (focus) $("quiz-prompt").focus({ preventScroll: true });
}
/* ---------- 構成図付きで解くモードの切り替え ---------- */
function renderDiagramSwitch() {
  syncToggle($("quiz-diagram-toggle"));
}
$("quiz-diagram-toggle")?.addEventListener("click", () => setDiagram(!diagramOn()));
window.addEventListener("qdiagram-change", () => {
  renderDiagramSwitch();
  if (!$("quiz-workspace").hidden && session.length) render();
});
renderDiagramSwitch();
let lastJump = -1;
function jumpMissing() {
  const section=activeAssessmentSection();
  const list = states.map((s, i) => (statusOf(i) === "miss" ? i : -1)).filter((i) => i >= section.start&&i<section.end);
  if (!list.length) return;
  const t = list.find((i) => i > lastJump) ?? list[0];
  lastJump = t;
  goTo(t);
}
function beginPractice(candidates, { mode, label, lookup = false, count = null }) {
  prevResults = new Map(latest());
  if (!lookup) candidates.sort((a, b) => Number(prevResults.has(a.id)) - Number(prevResults.has(b.id)));
  const selected = lookup ? candidates : mode === "mock" ? pickReal(candidates, realCount()) : candidates.slice(0, count ?? Number($("quiz-limit").value));
  if (!selected.length) return;
  session = selected;
  sessionLookup = lookup;
  sessionReadiness = null;
  finalizedMock = false;
  sessionLabel = label;
  states = session.map((q) => ({ sel: new Set(), submitted: false, correct: false, visited: false, first: !prevResults.has(q.id) }));
  sessionMode = mode;
  deferredMock = sessionMode === "mock";
  mockDeadline = sessionMode === "mock" ? Date.now() + realMinutes() * 60000 : null;
  position = 0;
  maxVisited = -1;
  sessionId++;
  results = [];
  finished = false;
  lastJump = -1;
  $("practice-setup").hidden = true;
  $("quiz-result").hidden = true;
  $("quiz-workspace").hidden = false;
  $("quiz-pause").hidden = lookup;
  document.body.classList.add("in-quiz");
  render();
  startTimer();
  $("quiz-prompt").setAttribute("tabindex", "-1");
  $("quiz-prompt").focus({ preventScroll: true });
  scrollToQuiz("instant");
}
$("quiz-start").addEventListener("click", async () => {
  if (kind === "pool" && !presetIds && poolCodes().some((c) => !poolLoaded.has(c))) {
    const b = $("quiz-start"), label = b.textContent;
    b.disabled = true;
    b.textContent = "読み込み中…";
    try { await Promise.all(poolCodes().map(loadPool)); } catch (err) {
      console.error(err);
      window.dispatchEvent(new CustomEvent("toast", { detail: "問題データを読み込めませんでした。通信を確認してください。" }));
      return;
    } finally { b.textContent = label; b.disabled = false; }
    updatePool();
    if (!pool().length) return;
  }
  if (readPaused()?.readiness) { window.dispatchEvent(new CustomEvent("toast",{detail:"中断中の専用・初回診断を先に再開または破棄してください。"})); return; }
  const candidates = pool();
  if (roundOn() && candidates.length) startRound();
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const label = presetIds ? $("preset-label").textContent : [$("quiz-cert").selectedOptions[0]?.textContent.replace(/ · .*$/, ""), $("quiz-domain").value !== "all" ? $("quiz-domain").selectedOptions[0]?.textContent.replace(/ · .*$/, "") : ""].filter(Boolean).join(" / ");
  beginPractice(candidates, { mode: $("quiz-limit").value === "real" ? "mock" : "study", label });
});

$("question-lookup").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("question-number-input");
  const button = event.currentTarget.querySelector("button");
  const status = $("question-lookup-status");
  const value = input.value;
  const number = normalizeQuestionNumber(value);
  status.textContent = "";
  const route = otherQuestionRoutes.get(number);
  if (route) {
    location.hash = route;
    return;
  }
  const find = () => questionMap.get(number) || [...questionMap.values()].find((q) => q.id.toUpperCase() === number);
  let question = find();
  if (!question && isPoolId(number)) {
    status.textContent = "問題データを読み込み中…";
    await loadPool(number.slice(0, 7)).catch((err) => console.error(err));
    question = find();
  }
  if (!question) {
    status.textContent = "その番号の問題が見つかりません。問題番号を確認してください。";
    return;
  }
  if (question.kind==="reserved" && question.id.includes("-MOCK-V4-01-") && ["DEA","MLA"].includes(question.certification) && !exposed().has(question.id)) {
    status.textContent="未受験の初回専用問題です。初回本番形式から受験してください。";return;
  }
  if (readPaused()?.readiness) {
    status.textContent = "中断中の専用模試・初回診断を再開するか、終了してから問題を開いてください。";
    return;
  }
  status.textContent = "";
  input.value = questionNumber(question.id);
  beginPractice([question], { mode: "study", label: questionNumber(question.id), lookup: true });
});
$("answer-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!session.length || finished) return;
  const s = cur();
  if (s.submitted || deferredMock) return;
  const q = session[position];
  if (!complete(q,selections)) return;
  s.submitted = true;
  submitted = true;
  s.sel = new Set(selections);
  const correct = grade(q,selections);
  s.correct = correct;
  // dayFirst: その日(端末の現地日付)にこの問題を最初に解いた回答か。翌日の復習は、その日の 1 回目に不正解だった問題を中心に作る(review.js)
  const now = new Date();
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayFirst = !attempts.some((a) => a && a.id === q.id && Date.parse(a.at) >= day0);
  const attempt = { id: q.id, correct, chosen: [...selections], at: now.toISOString(), exam: examFor(q), mode: sessionMode, firstTime: s.first !== false, dayFirst };
  attempts.push(attempt);
  indexAttempt(attempt);
  setupDirty = true;
  results.push(attempt);
  try {
    saveAttempts();
  } catch {
    $("storage-warning").hidden = false;
  }
  updateSvcMarks();
  window.dispatchEvent(new Event("learning-update"));
  render();
  if (hideAnswers()) return void $("quiz-next").focus({ preventScroll: true });
  // 回答後に解説の位置へ自動でスクロールはしない(画面はその場に留める)
  $("quiz-next").focus({ preventScroll: true });
  // 成績・間違えた問題の一覧・出題数は設定画面に戻ったときにまとめて更新する(回答ごとの再描画をしない)
});
let setupDirty = false;
let sessionMode = "study"; // 演習モード: study = 学習 / mock = 模擬(実試験と同じ問題数)
let sessionLookup = false; // 番号検索で開いた1問は、別の中断セッションに触れない。
/* ---------- 本番形式(実試験と同じ問題数)の制限時間 ---------- */
// 本番の試験時間から数える。止める機能はない(一時中断しても時間は進み、0 になると自動で採点する)
let mockDeadline = null, timerId = 0;
/** 本番形式で、まだ結果を見ていないあいだは正誤と解説を表示しない */
function hideAnswers() {
  return sessionMode === "mock" && !finished;
}
function stopTimer() {
  clearInterval(timerId);
  timerId = 0;
  const t = $("quiz-timer");
  if (t) t.hidden = true;
}
function tickTimer() {
  const t = $("quiz-timer");
  if (!t || sessionMode !== "mock" || !mockDeadline || finished || !session.length) return stopTimer();
  const left = Math.max(0, mockDeadline - Date.now());
  const sec = Math.ceil(left / 1000);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
  t.hidden = false;
  t.querySelector("b").textContent = `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(ss).padStart(2, "0")}`;
  t.classList.toggle("low", left <= 5 * 60000);
  t.setAttribute("aria-label", `残り時間 ${h ? `${h}時間` : ""}${m}分`);
  if (left <= 0) {
    stopTimer();
    timeUp = true;
    showResult();
  }
}
let timeUp = false;
function startTimer() {
  clearInterval(timerId);
  timeUp = false;
  if (sessionMode !== "mock" || !mockDeadline) return stopTimer();
  tickTimer();
  if (!finished) timerId = setInterval(tickTimer, 1000);
}
function settings() {
  stopTimer();
  $("quiz-workspace").hidden = true;
  $("quiz-pause").hidden = false;
  $("quiz-result").hidden = true;
  $("practice-setup").hidden = false;
  document.body.classList.remove("in-quiz");
  session = [];
  states = [];
  results = [];
  finished = false;
  sessionReadiness = null;
  sessionLookup = false;
  deferredMock = false;
  finalizedMock = false;
  if (setupDirty) {
    setupDirty = false;
    stats();
  }
  updatePool();
  renderReadiness();
}
/* ---------- 一時中断と再開 ---------- */
// 途中の演習(出題順・選んだ選択肢・回答済み・現在位置)を aaa.practice.paused.v1 に保存する(アカウント同期)。
// 「一時中断」のほか、演習中にページを閉じた・別のタブへ移ったときも自動で保存し、設定画面の「続きから」で再開できる。
const PAUSE_KEY = "aaa.practice.paused.v1";
let sessionLabel = "";
function readPaused() {
  const p = store.get(PAUSE_KEY, null);
  if (!p || !Array.isArray(p.ids) || !Array.isArray(p.states) || p.ids.length !== p.states.length) return null;
  if (!p.ids.every((id) => questionMap.has(id))) return null;
  return p;
}
function savePaused() {
  if (!session.length || finished || sessionLookup) return false;
  store.set(PAUSE_KEY, {
    at: new Date().toISOString(),
    label: sessionLabel,
    ids: session.map((q) => q.id),
    position,
    maxVisited,
    mode: sessionMode,
    deadline: mockDeadline,
    readiness: sessionReadiness, deferredMock,
    states: states.map((s) => ({ sel: [...s.sel], submitted: s.submitted, correct: s.correct, visited: s.visited, order: s.order || null, ms: s.ms ?? null, first: s.first !== false, flagged: !!s.flagged })),
  });
  return true;
}
function clearPaused() {
  if (store.get(PAUSE_KEY, null)) store.set(PAUSE_KEY, null);
  renderPaused();
  renderReadiness();
}
function resumePaused() {
  const p = readPaused();
  if (!p) return renderPaused();
  session = p.ids.map((id) => questionMap.get(id));
  states = p.states.map((s) => ({ sel: new Set(s.sel || []), submitted: !!s.submitted, correct: !!s.correct, visited: !!s.visited, order: Array.isArray(s.order) ? s.order : null, ms: Number.isFinite(s.ms) ? s.ms : undefined, first: s.first !== false, flagged: !!s.flagged }));
  sessionMode = p.mode === "mock" ? "mock" : "study";
  deferredMock = sessionMode === "mock" && p.deferredMock === true;
  finalizedMock = false;
  sessionReadiness = deferredMock && p.readiness && readinessCodes.includes(p.readiness.exam) ? p.readiness : null;
  mockDeadline = sessionMode === "mock" && Number.isFinite(p.deadline) ? p.deadline : null;
  position = Math.min(session.length - 1, Math.max(0, p.position || 0));
  finished=false;
  const restoredSection=activeAssessmentSection();
  if(restoredSection.active&&(position<restoredSection.start||position>=restoredSection.end))position=restoredSection.start;
  maxVisited = p.maxVisited ?? -1;
  sessionLabel = p.label || "";
  prevResults = new Map(latest());
  sessionId++;
  results = [];
  finished = false;
  lastJump = -1;
  store.set(PAUSE_KEY, null);
  $("practice-setup").hidden = true;
  $("quiz-result").hidden = true;
  $("quiz-workspace").hidden = false;
  $("quiz-pause").hidden = false;
  document.body.classList.add("in-quiz");
  // 未回答の問題から再開する
  if (states[position]?.submitted && !sessionReadiness?.examOperation) {
    const section=activeAssessmentSection();
    const next = states.findIndex((s,i) => !s.submitted&&i>=section.start&&i<section.end);
    if (next >= 0) position = next;
  }
  render();
  startTimer();
  $("quiz-prompt").setAttribute("tabindex", "-1");
  $("quiz-prompt").focus({ preventScroll: true });
  scrollToQuiz("instant");
}
function renderPaused() {
  const box = $("paused-box");
  if (!box) return;
  box.replaceChildren();
  const p = readPaused();
  if (!p) return;
  const done = p.states.filter((s) => s.submitted), ok = done.filter((s) => s.correct).length;
  const d = new Date(p.at);
  const card = el("div", "paused-card");
  const txt = el("div", "paused-txt");
  txt.append(
    el("b", "", `⏸ 中断中の演習${p.label ? `：${p.label}` : ""}`),
    el("small", "", `${p.ids.length} 問中 ${done.length} 問に回答${p.mode === "mock" ? "" : `（正解 ${ok}）`}・ ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} に中断`),
  );
  const go = el("button", "primary", "続きから解く");
  go.type = "button";
  go.addEventListener("click", resumePaused);
  const drop = el("button", "", "破棄");
  drop.type = "button";
  drop.addEventListener("click", () => {
    confirmBox("中断中の演習を破棄しますか？（採点前の本番形式の回答は保存されません。通常演習の回答記録は残ります）", "破棄する", "キャンセル").then((yes) => yes && clearPaused());
  });
  card.append(txt, go, drop);
  box.append(card);
}
$("quiz-pause").addEventListener("click", () => {
  if (!savePaused()) return;
  settings();
  renderPaused();
  window.dispatchEvent(new CustomEvent("toast", { detail: sessionMode === "mock" ? "一時中断しました。本番形式の制限時間は中断中も進みます" : "演習を一時中断しました。「続きから解く」で再開できます" }));
});
// ページを閉じる・別のタブへ移るときは自動で保存
const autoPause = () => session.length && !finished && !$("quiz-workspace").hidden && savePaused();
window.addEventListener("pagehide", autoPause);
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && autoPause());
window.addEventListener("route-change", (e) => {
  if (e.detail?.page === "practice") { renderPaused(); renderReadiness(); }
});
/* ---------- 前回(1 回前)の演習 ---------- */
// 演習を終えたとき(結果を見た・終了した)に、出題した問題と結果を aaa.practice.last.v1 に保存する(新しい順に 5 回分、アカウント同期)。
const LAST_KEY = "aaa.practice.last.v1";
// 本番形式の結果(日ごとの記録に、その日のいちばん高い点数を出す)。新しい順に 200 回分、アカウント同期
const MOCK_KEY = "aaa.practice.mocks.v1";
/* ---------- お気に入り ---------- */
// 問題画面の ☆ で登録した問題(新しい順、アカウント同期)。問題演習の画面(設定の下)に一覧を出し、個別に開く・まとめて解ける。
function readFavs() {
  const l = store.get("aaa.practice.favs.v1", []);
  return (Array.isArray(l) ? l : []).filter((x) => x && questionMap.has(x.id));
}
function favSet() {
  return new Set(readFavs().map((x) => x.id));
}
function toggleFav(id) {
  const raw = store.get("aaa.practice.favs.v1", []);
  const l = Array.isArray(raw) ? raw.filter((x) => x?.id) : []; // 出題から外した問題の登録も消さずに残す
  const on = l.some((x) => x.id === id);
  store.set("aaa.practice.favs.v1", on ? l.filter((x) => x.id !== id) : [{ id, at: new Date().toISOString() }, ...l]);
  return !on;
}
function paintFav(id) {
  const b = $("quiz-fav");
  if (!b) return;
  const on = favSet().has(id);
  b.textContent = on ? "★ お気に入り済み" : "☆ お気に入り";
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.title = on ? "もう一度押すとお気に入りから外します" : "この問題をお気に入りに登録します(問題演習の画面の「お気に入りの問題」に表示されます)";
}
$("quiz-fav")?.addEventListener("click", () => {
  const q = session[position];
  if (!q || hideAnswers() || q.kind === "reserved") return;
  toggleFav(q.id);
  paintFav(q.id);
  renderFavs();
});
function renderFavs() {
  const box = $("fav-box");
  if (!box) return;
  box.replaceChildren();
  const list = readFavs();
  // 問題演習の設定の下(余白)に、お気に入りの問題をいつも一覧で出す。0 件のときは登録の方法を案内する
  const card = el("section", "fav-panel");
  card.setAttribute("aria-label", "お気に入りの問題");
  const head = el("div", "fav-head");
  const txt = el("span", "last-txt");
  txt.append(el("b", "", list.length ? `★ お気に入りの問題 · ${list.length} 問` : "★ お気に入りの問題"), el("small", "", "問題画面の ☆ で登録した問題です。押すとその問題を開きます"));
  head.append(txt);
  if (list.length) {
    const all = el("button", "primary", `まとめて解く(${list.length})`);
    all.type = "button";
    all.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("practice-preset", { detail: { ids: list.map((x) => x.id), label: "お気に入りの問題" } }));
      $("quiz-start").click();
    });
    head.append(all);
  }
  card.append(head);
  if (!list.length) {
    card.append(el("p", "fav-empty", "まだお気に入りはありません。演習中に問題の上にある「☆ お気に入り」を押すと、ここに表示されます。"));
    box.append(card);
    return;
  }
  const ul = el("ol", "last-qs fav-qs");
  list.forEach((it) => {
    const q = questionMap.get(it.id);
    const li = el("li", "");
    const code = examFor(q);
    li.append(el("span", "fav-code", isSvc(q) ? "知識" : q.kind === "expert" ? `${code} 上級` : q.kind === "pool" ? `${code} 新規` : code || ""));
    const b = el("button", "last-q", (q.concept || q.topic ? `${q.concept || q.topic} — ` : "") + q.prompt.replace(/\s+/g, " ").slice(0, 80));
    b.type = "button";
    b.title = q.prompt.slice(0, 140);
    b.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("practice-preset", { detail: { ids: [it.id], label: "お気に入りの問題" } }));
      $("quiz-start").click();
    });
    const rm = el("button", "fav-rm", "外す");
    rm.type = "button";
    rm.title = "お気に入りから外す";
    rm.addEventListener("click", () => {
      toggleFav(it.id);
      renderFavs();
    });
    li.append(b, rm);
    ul.append(li);
  });
  card.append(ul);
  box.append(card);
}
// 別のタブでお気に入りを変えたときも一覧を更新する
window.addEventListener("storage", () => renderFavs());
window.addEventListener("route-change", (e) => e.detail?.page === "practice" && renderFavs());
let mockSaved = -1;
function saveMock() {
  if (mockSaved === sessionId) return;
  mockSaved = sessionId;
  const correct = states.filter((s) => s.submitted && s.correct).length;
  const list = store.get(MOCK_KEY, []);
  const code = session[0] ? examFor(session[0]) : "";
  store.set(MOCK_KEY, [{ at: new Date().toISOString(), exam: code, label: sessionLabel, correct, total: session.length, answered: states.filter((s) => s.submitted).length }, ...(Array.isArray(list) ? list : [])].slice(0, 200));
}
function readLast() {
  const v = store.get(LAST_KEY, []);
  return (Array.isArray(v) ? v : []).filter((x) => x && Array.isArray(x.items) && x.items.length && x.items.every((it) => questionMap.has(it.id)));
}
function saveLast() {
  if (privateReadiness()) return;
  const items = session.map((q, i) => ({ id: q.id, done: states[i].submitted, ok: states[i].submitted && states[i].correct }));
  if (!items.some((it) => it.done)) return;
  const list = readLast().slice(0, 4);
  store.set(LAST_KEY, [{ at: new Date().toISOString(), label: sessionLabel, items }, ...list]);
}
renderFavs();
renderPaused();
$("quiz-exit").addEventListener("click", () => {
  const answered = states.filter((s) => s.submitted).length;
  finalizeDeferred();
  saveLast();
  // 「終了」は中断の保存をしない(自動保存された分も消す)
  if (!sessionLookup && store.get(PAUSE_KEY, null)) store.set(PAUSE_KEY, null);
  settings();
  renderPaused();
  if (answered) window.dispatchEvent(new CustomEvent("toast", { detail: "演習を終了しました。診断結果は採点完了時のみ保存されます。" }));
});
$("quiz-prev").addEventListener("click", () => step(-1));
$("quiz-skip").addEventListener("click", () => step(1));
$("quiz-miss").addEventListener("click", jumpMissing);
$("quiz-flag").addEventListener("click",()=>{if(!sessionReadiness?.examOperation||finished)return;cur().flagged=!cur().flagged;renderMap();savePaused();});
$("quiz-flag-jump").addEventListener("click",()=>{if(!sessionReadiness?.examOperation||finished)return;const i=states.findIndex((s,j)=>j>position&&s.flagged);const target=i>=0?i:states.findIndex(s=>s.flagged);if(target>=0)goTo(target);});
$("quiz-map").addEventListener("click", (e) => {
  const b = e.target.closest("[data-jump]");
  if (b) goTo(Number(b.dataset.jump));
});
$("quiz-finish").addEventListener("click", () => tryFinish());
function tryFinish() {
  const left = states.map((s, i) => (!s.submitted ? i : -1)).filter((i) => i >= 0);
  if (!left.length && !sessionReadiness?.examOperation) return showResult();
  confirmBox(`未回答 ${left.length}問${sessionReadiness?.examOperation?"・見直しマーク "+states.filter(s=>s.flagged).length+"問":""}。${sessionMode === "mock" ? "本番形式では未回答も不正解として集計します。" : "未回答は記録されません。"}`, "このまま結果を見る", sessionReadiness?.examOperation?"受験に戻る":"未回答へ移動").then((ok) => {
    if (ok) showResult();
    else {const section=activeAssessmentSection();const target=left.find(i=>i>=section.start&&i<section.end);if(target!==undefined)goTo(target);else if(sessionReadiness?.examOperation){const i=states.findIndex(s=>s.flagged);if(i>=0)goTo(i);}}
  });
}
$("quiz-next").addEventListener("click", () => {
  if (finished) {
    if (wrongNav()) step(1);
    else if (position < session.length - 1) goTo(position + 1);
    else showResult();
    return;
  }
  if(sessionReadiness?.examOperation){if(position<session.length-1)return goTo(position+1);return tryFinish();}
  if (!cur().submitted) return;
  const nextOpen = states.findIndex((s, i) => i > position && !s.submitted);
  if (position < session.length - 1) {
    goTo(nextOpen >= 0 ? nextOpen : position + 1);
    return;
  }
  tryFinish();
});
function showResult() {
  finished = true;
  reviewWrong = null;
  stopTimer();
  finalizeDeferred();
  if (sessionMode === "mock" && !privateReadiness()) saveMock();
  if (!sessionLookup && store.get(PAUSE_KEY, null)) store.set(PAUSE_KEY, null);
  saveLast();
  $("quiz-workspace").hidden = true;
  document.body.classList.remove("in-quiz");
  const box = $("quiz-result");
  box.hidden = false;
  box.replaceChildren();
  const done = states.filter((s) => s.submitted);
  const correct = done.filter((s) => s.correct).length;
  const denominator = sessionMode === "mock" ? session.length : done.length;
  const rate = denominator ? Math.round((correct / denominator) * 100) : 0;
  const ring = el("div", "result-ring");
  ring.style.setProperty("--p", rate);
  ring.append(el("div", "result-score", `${correct} / ${session.length}`), el("small", "", `正答率 ${rate}%`));
  // AWS uses scaled scoring; raw practice accuracy is not a pass/fail result.
  const mockBlock = sessionMode === "mock" ? [el("p","score-note","本番形式の正答率は学習の目安です。AWSの尺度スコア・合格点への換算はできません。")] : [];
  if (sessionMode === "mock" && !sessionReadiness) {
    // 実試験と同じく、採点対象外の問題を模擬して除いた成績も示す(どれが対象外かは終了後まで分からない)
    const mc = $("quiz-cert").value, mex = examByCode.get(mc === "goal" ? goalsWithQs()[0] : mc);
    if (mex?.scored && session.length === mex.real[0] && session.every((q) => q.exams?.[mex.code])) {
      const sim = simulationScore(session, states, chooseScored(session, mex));
      if (sim) mockBlock.push(el("p", "score-note", "採点対象外の " + sim.unscored + " 問を模擬して除いた参考結果：" + sim.correct + "/" + sim.scored + " 問(" + Math.round(sim.correct / sim.scored * 100) + "%)。実試験でも採点対象外の問題は区別できません。"));
    }
    mockBlock.push(el("p", "score-note", "この回の初見の回答は「合格判定」に反映され、次回以降は判定が当たっていたかの検証にも使います。"));
  }
  box.append(
    el("p", "eyebrow", "SESSION COMPLETE"),
    el("h2", "", correct === session.length ? "全問正解。設計の判断がしっかり身についています。" : "今日の一歩、おつかれさまでした。"),
    ring,
    ...mockBlock,
    ...(timeUp ? [el("p", "time-up", "制限時間になったため、自動で採点しました。")] : []),
    el(
      "p",
      "muted",
      `回答 ${done.length}問 · 未回答 ${session.length - done.length}問 — このセッションの正答率です。AWS 公式試験のスコアではありません。`,
    ),
  );
  if (sessionReadiness) renderDiagnosis(box);
  const list = el("ul", "session-summary");
  session.forEach((q, i) => {
    const s = states[i];
    const item = el("li", s.submitted ? (s.correct ? "ok" : "ng") : "miss");
    const btn = el("button", "summary-row");
    btn.type = "button";
    btn.append(
      el("span", "mark", s.submitted ? (s.correct ? "✓" : "×") : "—"),
      el("span", "q", `${String(i + 1).padStart(2, "0")}. ${questionNumber(q.id)} · ${q.prompt}`),
      isSvc(q)
        ? el("span", "sum-tag", `サービス知識 · ${q.domain} · ${DIFFICULTY[q.difficulty]}`)
        : isPool(q)
        ? el("span", "sum-tag", `${examFor(q)} · 追加問題 · 難易度 ${diffName(q)}`)
        : Object.assign(el("span", `sum-tag band-${probBand(probability(q, examFor(q)))}`, `${examFor(q)} · ${q.mockVersion>=3?"難度未校正":DIFFICULTY[q.difficulty]} · 重要度 ${importanceOf(q, examFor(q)) || "—"}`), { title: importanceReason(q, examFor(q)) }),
      el("span", "go", "見直す →"),
    );
    btn.addEventListener("click", () => {
      reviewWrong = null;
      box.hidden = true;
      $("quiz-workspace").hidden = false;
      document.body.classList.add("in-quiz");
      goTo(i);
    });
    item.append(btn);
    list.append(item);
  });
  box.append(list);
  const actions = el("div", "result-actions");
  const back = el("button", "primary", "戻る");
  back.title = "設定に戻って学習を続ける";
  back.addEventListener("click", settings);
  actions.append(back);
  const wrongIds = session.filter((q, i) => states[i].submitted && !states[i].correct).map((q) => q.id);
  if (wrongIds.length && !privateReadiness() && !sessionLookup) {
    const review = el("button", "", "解き直し");
    review.title = `間違えた${wrongIds.length}問をもう一度解く`;
    review.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("practice-preset", { detail: { ids: wrongIds, label: "前回間違えた問題" } }));
      $("quiz-start").click();
    });
    actions.append(review);
  }
  // 誤答を復習する: 今回間違えた問題だけを、解説付きの見直し画面で 1 問目から順に開く
  const wrongIdx = session.map((q, i) => (states[i].submitted && !states[i].correct ? i : -1)).filter((i) => i >= 0);
  if (wrongIdx.length && !privateReadiness()) {
    const review2 = el("button", "", "見直し");
    review2.title = `誤答${wrongIdx.length}問を解説付きで見直す`;
    review2.addEventListener("click", () => {
      reviewWrong = { s: session, ids: wrongIdx };
      box.hidden = true;
      $("quiz-workspace").hidden = false;
      document.body.classList.add("in-quiz");
      goTo(wrongIdx[0]);
      window.dispatchEvent(new CustomEvent("toast", { detail: `間違えた ${wrongIdx.length} 問だけを順に表示します。上部の「← 結果に戻る」でいつでも結果に戻れます。` }));
    });
    actions.append(review2);
  }
  box.append(actions);
  box.setAttribute("tabindex", "-1");
  box.focus();
  window.dispatchEvent(new CustomEvent("toast", { detail: `結果：${correct} / ${session.length}（正答率 ${rate}%）` }));
}

/* ---------- 確認ダイアログ ---------- */
function confirmBox(msg, okLabel, noLabel) {
  return new Promise((res) => {
    const ov = el("div", "uic");
    const box = el("div", "uic-box");
    box.setAttribute("role", "alertdialog");
    box.setAttribute("aria-modal", "true");
    const p = el("p", "", msg);
    const row = el("div", "uic-row");
    const no = el("button", "", noLabel || "キャンセル");
    const ok = el("button", "primary", okLabel || "続ける");
    row.append(no, ok);
    box.append(p, row);
    ov.append(box);
    const done = (v) => {
      ov.remove();
      document.removeEventListener("keydown", kd, true);
      res(v);
    };
    const kd = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      }
    };
    no.addEventListener("click", () => done(false));
    ok.addEventListener("click", () => done(true));
    ov.addEventListener("click", (e) => e.target === ov && done(false));
    document.addEventListener("keydown", kd, true);
    document.body.append(ov);
    ok.focus();
  });
}
export { confirmBox };

/* ---------- 解説 ⇄ サービス図鑑の行き来 ---------- */
// 解説のサービス名から図鑑へ移ったら、図鑑の画面に「演習へ戻る」ボタンを出し、同じ問題・同じ位置に戻す。
let returnCtx = null;
const backBar = el("div", "practice-back");
backBar.hidden = true;
const backBtn = el("button", "primary", "");
backBtn.type = "button";
const backClose = el("button", "practice-back-x", "×");
backClose.type = "button";
backClose.setAttribute("aria-label", "戻るボタンを閉じる");
backBar.append(backBtn, backClose);
document.body.append(backBar);
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-svc]");
  if (!a || !a.closest("#practice")) return;
  const inResult = !$("quiz-result").hidden;
  returnCtx = { position, scroll: scrollY, inResult, label: inResult ? "結果" : `問${position + 1}の解説` };
});
backBtn.addEventListener("click", () => {
  location.hash = "practice";
});
backClose.addEventListener("click", () => {
  returnCtx = null;
  backBar.hidden = true;
});
window.addEventListener("route-change", (e) => {
  const page = e.detail?.page;
  if (page === "services" && returnCtx && session.length) {
    backBtn.textContent = `← 演習に戻る(${returnCtx.label})`;
    backBar.hidden = false;
  } else backBar.hidden = true;
  if (page === "practice" && returnCtx && session.length) {
    const ctx = returnCtx;
    returnCtx = null;
    // ページ切り替え時の先頭スクロールの後に、元の位置へ戻す
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!ctx.inResult && !$("quiz-workspace").hidden && ctx.position !== position) goTo(ctx.position, false);
        scrollTo({ top: ctx.scroll, behavior: "instant" });
      }),
    );
  }
});

/* ---------- キーボード操作 ---------- */
document.addEventListener("keydown", (e) => {
  if ($("quiz-workspace").hidden || location.hash.split("/")[0] !== "#practice") return;
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(".uic")) return;
  const tag = document.activeElement?.tagName;
  if (tag === "TEXTAREA" || (tag === "INPUT" && !["radio", "checkbox"].includes(document.activeElement.type)) || tag === "SELECT") return;
  const q = session[position];
  if (!q) return;
  const idx = /^[1-8]$/.test(e.key) ? Number(e.key) - 1 : -1;
  if (!q.format && idx >= 0 && idx < q.choices.length && (!cur().submitted || deferredMock) && !finished) {
    e.preventDefault();
    const input = $("quiz-choices").querySelectorAll("input")[idx];
    if (q.selectCount === 1) input.checked = true;
    else input.checked = !input.checked;
    input.dispatchEvent(new Event("change"));
    input.focus({ preventScroll: true });
    return;
  }
  if (e.key === "Enter") {
    if (tag === "SUMMARY") return; // 「その他」メニューの開閉はブラウザに任せる
    if (!cur().submitted && !finished) {
      if (complete(q,selections) && !deferredMock) {
        e.preventDefault();
        $("answer-form").requestSubmit();
      }
    } else if (document.activeElement?.tagName !== "BUTTON" && document.activeElement?.tagName !== "A") {
      e.preventDefault();
      $("quiz-next").click();
    }
    return;
  }
  if (e.key === "ArrowRight" && tag !== "INPUT") {
    e.preventDefault();
    step(1);
  } else if (e.key === "ArrowLeft" && tag !== "INPUT") {
    e.preventDefault();
    step(-1);
  }
});
// リサイズ中は 1 フレームに 1 回だけ描き直す(連続した resize イベントで問題マップを作り直し続けない)
let mapResizeQueued = false;
window.addEventListener("resize", () => {
  if (mapResizeQueued || !session.length) return;
  mapResizeQueued = true;
  requestAnimationFrame(() => { mapResizeQueued = false; if (session.length) renderMap(); });
}, { passive: true });
// 演習中の上部(問題番号・正誤の集計・問題マップ)を、画面上部に固定されたヘッダーの真下に固定する。
// ヘッダーの高さは画面幅で変わるため実測して CSS 変数に入れる(横長のバーだけを数え、PC の縦型サイドバーは除く)
function dockOffset() {
  let bottom = 0;
  for (const sel of [".topbar", ".sidebar"]) {
    const n = document.querySelector(sel);
    if (!n) continue;
    const cs = getComputedStyle(n);
    if (cs.position !== "sticky" && cs.position !== "fixed") continue;
    const r = n.getBoundingClientRect();
    if (r.width < innerWidth * 0.6 || r.height <= 0) continue;
    if (r.height > innerHeight * 0.4) continue; // スマホの引き出し式メニュー(画面の高さいっぱい)はヘッダーではない
    bottom = Math.max(bottom, (parseFloat(cs.top) || 0) + r.height);
  }
  return Math.round(bottom);
}
/** 演習欄の先頭(問題番号の欄)が画面の上に来るまで戻す。固定した欄に問題文の冒頭が隠れないようにする */
function scrollToQuiz(behavior) {
  const top = $("quiz-workspace").getBoundingClientRect().top + scrollY - 8 - dockOffset();
  if (scrollY > top) scrollTo({ top, behavior });
}
function syncDockTop() {
  const root = document.documentElement.style;
  root.setProperty("--quiz-dock-top", dockOffset() + "px");
  const dock = $("quiz-dock");
  if (dock && dock.offsetHeight) root.setProperty("--quiz-dock-h", dock.offsetHeight + "px");
}
window.addEventListener("resize", syncDockTop);
if ("ResizeObserver" in window) {
  const ro = new ResizeObserver(syncDockTop);
  for (const sel of [".topbar", ".sidebar", "#quiz-dock"]) { const n = document.querySelector(sel); if (n) ro.observe(n); }
}

/* ---------- 演習中ツールバー: 「その他」メニューと問題一覧の開閉 ---------- */
(() => {
  const more = $("quiz-more"), list = more?.querySelector(".quiz-more-list"), marks = $("quiz-more-marks");
  if (more && list) {
    const close = (focus) => { if (!more.open) return; more.open = false; if (focus) more.querySelector("summary")?.focus({ preventScroll: true }); };
    // 中のボタンの表示状態に合わせて、メニュー自体の表示と「見直し・お気に入り」などの印を更新する
    const sync = () => {
      const btns = [...list.querySelectorAll("button")];
      more.hidden = btns.every((b) => b.hidden);
      if (more.hidden) more.open = false;
      if (marks) {
        const on = [["quiz-flag", "⚑"], ["quiz-fav", "★"], ["quiz-diagram-toggle", "🗺"]]
          .filter(([id]) => { const b = $(id); return b && !b.hidden && b.getAttribute("aria-pressed") === "true"; })
          .map(([, m]) => m).join("");
        marks.textContent = on ? " " + on : "";
      }
    };
    new MutationObserver(sync).observe(list, { subtree: true, attributes: true, attributeFilter: ["hidden", "aria-pressed"] });
    sync();
    // 中のボタンを押したら閉じる(各ボタン自身の処理が先に動く)
    list.addEventListener("click", (e) => { if (e.target.closest("button")) close(false); });
    document.addEventListener("click", (e) => { if (more.open && !more.contains(e.target)) close(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && more.open) { e.preventDefault(); close(true); } });
  }
  const mapBtn = $("quiz-map-toggle"), dock = $("quiz-dock");
  if (mapBtn && dock) {
    const KEY = "academy.quizMapOpen";
    const wide = matchMedia("(min-width: 900px)");
    const saved = () => { try { const v = localStorage.getItem(KEY); return v === "1" ? true : v === "0" ? false : null; } catch { return null; } };
    const apply = (open) => {
      dock.classList.toggle("map-closed", !open);
      mapBtn.setAttribute("aria-expanded", String(open));
      mapBtn.textContent = open ? "問題一覧 ▴" : "問題一覧 ▾";
      mapBtn.title = open ? "問題一覧を隠す" : "問題一覧を表示";
      syncDockTop();
    };
    apply(saved() ?? wide.matches);
    // 自分で開閉を選ぶまでは、画面幅に合わせて切り替える
    wide.addEventListener?.("change", (e) => { if (saved() === null) apply(e.matches); });
    mapBtn.addEventListener("click", () => {
      const open = dock.classList.contains("map-closed");
      try { localStorage.setItem(KEY, open ? "1" : "0"); } catch {}
      apply(open);
    });
  }
})();

/* ---------- 上位資格：初回本番形式・専用診断 ---------- */
const RD_KEY = "aaa.practice.readiness.v1";
let rdCode = UPPER[0];
function readinessRecord() {
  const r = store.get(RD_KEY, {});
  return { seen: Array.isArray(r?.seen) ? r.seen : [], history: Array.isArray(r?.history) ? r.history : [] };
}
function exposed() {
  const r = readinessRecord(), seen = new Set(r.seen);
  for (const a of attempts) { seen.add(a.id); for (const id of questionMap.get(a.id)?.sourceIds || []) seen.add(id); }
  for (const id of favSet()) seen.add(id);
  for (const last of readLast()) for (const item of last.items) seen.add(item.id);
  const pause = readPaused();
  if (pause) pause.ids.forEach((id,i)=>{ if (pause.states[i]?.visited || pause.states[i]?.submitted || pause.readiness) seen.add(id); });
  return seen;
}
function recordExposure(qs) {
  // Always read the latest account snapshot; write only when a new ID was shown.
  const r = readinessRecord(), set = new Set(r.seen), size = set.size;
  for (const q of qs) {
    if (!isSvc(q) && !isExpert(q) && !isPool(q)) set.add(q.id);
    for (const id of q.sourceIds || []) set.add(id);
  }
  if(set.size!==size) store.set(RD_KEY,{...r,seen:[...set]});
}
function finalizeDeferred() {
  if (!deferredMock || finalizedMock) return;
  finalizedMock = true;
  if (privateReadiness()) return;
  const now = new Date(), day0 = new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  for (const [i,q] of session.entries()) {
    const s = states[i];
    if (!s.submitted) continue;
    const dayFirst = !attempts.some(a=>a.id===q.id && Date.parse(a.at)>=day0);
    const a = { id:q.id, correct:s.correct, chosen:[...s.sel], at:now.toISOString(), exam:examFor(q), mode:"mock", firstTime:s.first!==false, dayFirst };
    attempts.push(a); indexAttempt(a); results.push(a);
  }
  if (results.length) { saveAttempts(); updateSvcMarks(); setupDirty=true; window.dispatchEvent(new Event("learning-update")); }
}
function renderValidationExport(box,history) {
  const panel=el("details","rd-history");panel.append(el("summary","","難易度・合格実績の検証データ（任意）"));
  panel.append(el("p","muted","初回模試を完了すると、問題ID・正誤・所要秒数の検証用記録が学習履歴に残ります。氏名、メール、実試験の問題、回答原文は出力しません。出力は端末へのJSON保存のみで自動送信されません。提供する場合はご自身の判断で管理者へ共有してください。"));
  const eligible=history.filter(r=>isCurrentDedicated(r)&&r.type==="dedicated-first"&&!r.priorRelated&&r.validation?.items?.length);
  panel.append(el("p","", "検証対象の初回完了記録："+eligible.length+" / "+dedicatedSets[rdCode].length+"回（公開済み）。実受験結果の比較は学習方法・受験時期が確認できる記録を使用します。"));
  if(!eligible.length){panel.append(el("p","score-note","記録がまだありません。検証目的で模試を開始する必要はありません。通常学習は引き続き利用できます。"));box.append(panel);return;}
  const field=(name,input)=>{const label=el("label","");label.append(el("span","",name),input);panel.append(label);return input;};
  const selectField=(name,options)=>{const input=el("select");for(const [v,t] of options){const o=el("option","",t);o.value=v;input.append(o);}return field(name,input);};
  const candidate=el("input");candidate.type="text";candidate.autocomplete="off";candidate.setAttribute("aria-label","検証用匿名コード");
  const storageKey="aaa.mock.validation.anonymous-id";
  try{candidate.value=localStorage.getItem(storageKey)||crypto.randomUUID();}catch{candidate.value=crypto.randomUUID();}
  field("ランダム匿名コード（同じ資格の報告には同一コードを使用）",candidate);
  const actual=selectField("実試験の結果（自己申告）",[["unknown","未報告"],["not-taken","未受験"],["passed","合格"],["failed","不合格"]]);
  const prep=selectField("受験に向けた学習方法（自己申告）",[["unknown","未報告"],["only-site","このサイトのみで試験対策"],["other-materials","その他教材・学習サービスも利用"]]);
  const formChoice=selectField("公式教材と比較するサイト初回模試",[["all","比較対象を選択"],...eligible.map(r=>[String(r.set),"第"+r.set+"回のみ"])]);
  const officialKind=selectField("AWS公式教材の受験結果（任意）",[["none","未受験・未報告"],["exam-percent","公式模試・正答率（%表示がある場合のみ）"],["exam-scaled","公式模試・尺度スコア（数値表示がある場合のみ）"],["exam-pass","公式模試・合否のみ"],["questions-percent","公式20問セット・正答率（模試とは別集計）"]]);
  const official=el("input");official.type="number";official.step="any";official.placeholder="成績に表示された数値";field("正答率または尺度スコア（換算しない）",official);
  const officialPass=selectField("公式模試の合否（合否のみの場合）",[["unknown","未報告"],["passed","合格"],["failed","不合格"]]);
  const officialOrder=selectField("公式教材の受験時期",[["unknown","不明"],["before","サイト初回模試より前"],["after","サイト初回模試より後"]]);
  const officialDays=el("input");officialDays.type="number";officialDays.min="0";officialDays.max="365";officialDays.step="1";field("両教材の受験間隔（日、同日なら0）",officialDays);
  const officialFirst=el("input");officialFirst.type="checkbox";field("同じ試験コードの公式教材を初回・時間制限内に受験した",officialFirst);
  const officialStudy=el("input");officialStudy.type="checkbox";field("両教材の受験間に追加学習・解説閲覧を行っていない",officialStudy);
  const officialLink=el("a","source-link","AWS公式試験対策・模試 ↗");officialLink.href="https://aws.amazon.com/certification/certification-prep/";officialLink.target="_blank";officialLink.rel="noopener noreferrer";panel.append(officialLink);
  const updateKind=()=>{const k=officialKind.value;official.disabled=!["exam-percent","exam-scaled","questions-percent"].includes(k);official.max=k==="exam-scaled"?"1000":"100";official.min=k==="exam-scaled"?"100":"0";officialPass.disabled=k!=="exam-pass";[formChoice,officialOrder,officialDays,officialFirst,officialStudy].forEach(x=>x.disabled=k==="none");};officialKind.addEventListener("change",updateKind);updateKind();
  const after=el("input");after.type="checkbox";field("実試験は、出力する初回模試すべての受験後に受けた",after);
  const consent=el("input");consent.type="checkbox";field("上記の匿名化した検証用データを端末へ出力することに同意する",consent);
  const message=el("p","score-note");message.setAttribute("role","status");
  const download=el("button","primary","検証用JSONをダウンロード");download.type="button";download.disabled=true;
  consent.addEventListener("change",()=>{download.disabled=!consent.checked;});
  download.addEventListener("click",()=>{
   try{
    if(officialKind.value!=="none"&&formChoice.value==="all"&&eligible.length>1)throw Error("公式模試と比較する初回記録を1回選んでください。");
    const payload=makeExport(candidate.value.trim(),eligible,{actual:actual.value,prep:prep.value,officialPracticePercent:null,officialBenchmark:officialKind.value==="none"?null:{kind:officialKind.value,value:officialKind.value==="exam-pass"?officialPass.value:official.valueAsNumber,form:formChoice.value==="all"?null:Number(formChoice.value),order:officialOrder.value,days:officialDays.value===""?null:officialDays.valueAsNumber,firstTimed:officialFirst.checked,noStudyBetween:officialStudy.checked},afterMocks:after.checked},consent.checked);
    try{localStorage.setItem(storageKey,payload.candidateId);}catch{}
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"})),a=el("a");a.href=url;a.download="academy-validation-"+payload.exam+"-v"+payload.version+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    message.textContent="JSONを作成しました。自動送信は行っていません。";
   }catch(e){message.textContent=e.message;}
  });
  panel.append(download,message);box.append(panel);
}

/* ---------- 合格判定(全資格・サイト内の根拠に基づく推定) ---------- */
let pjCode = "";
function renderPassJudgment() {
  const box = $("pass-judgment");
  if (!box) return;
  box.replaceChildren();
  const codes = EXAMS.map((e) => e.code).filter((c) => examQs.get(c)?.length);
  if (!codes.length) return;
  const cert = $("quiz-cert")?.value;
  if (!codes.includes(pjCode)) pjCode = codes.includes(cert) ? cert : (goalsWithQs().find((c) => codes.includes(c)) || codes[0]);
  const ex = examByCode.get(pjCode);
  const qs = (examQs.get(pjCode) || []).filter((q) => !isSvc(q) && !isExpert(q));
  const mocks = readinessRecord().history.filter((r) => r.exam === pjCode && r.type === "dedicated-first" && !r.priorRelated && Array.isArray(r.domains));
  const j = judgePass({ exam: ex, questions: qs, attempts, mocks, mockAvailable: readinessCodes.includes(pjCode) });
  box.append(el("p", "eyebrow orange", "PASS CHECK · 全資格"), el("h2", "", "合格判定"));
  const label = el("label", "", "対象資格");
  const select = el("select"); select.setAttribute("aria-label", "合格判定の資格");
  for (const c of codes) { const o = el("option", "", c + " · " + examByCode.get(c).name); o.value = c; select.append(o); }
  select.value = pjCode; select.addEventListener("change", () => { pjCode = select.value; renderPassJudgment(); });
  label.append(select); box.append(label);
  const card = el("div", "rd-card pj-card pj-" + j.verdict);
  card.append(el("h3", "", j.label + (j.verdict === "hold" ? "" : " · 判定の確からしさ " + j.confidence)));
  if (j.estimate !== null) card.append(el("p", "", "推定正答率 " + judgePct(j.estimate) + "(95% の下限 " + judgePct(j.interval.lower) + "〜上限 " + judgePct(j.interval.upper) + ")/ 目標 " + judgePct(j.target)));
  card.append(el("p", "muted", "初見の回答 " + j.first[0] + "/" + j.first[1] + " 問 · 初回本番形式 " + j.mockForms + " 回(" + j.mockTotal[0] + "/" + j.mockTotal[1] + " 問)· 出題範囲の消化 " + judgePct(j.coverage) + (j.retention === null ? "" : " · 直近 30 日の定着 " + judgePct(j.retention))));
  const rows = el("ul", "rd-domain");
  for (const d of j.domains) rows.append(el("li", "", d.name + "(配点 " + d.weight + "%):" + (d.estimate === null ? "未回答" : judgePct(d.estimate) + " · 消化 " + judgePct(d.coverage)) + (d.estimate !== null && d.estimate < j.target - 0.08 ? " · 要復習" : "")));
  card.append(rows);
  const why = el("ul", "pj-reasons"); for (const r of j.reasons) why.append(el("li", "", r)); card.append(el("p", "", "判定の理由"), why);
  if (j.actions.length) { const next = el("ul", "pj-actions"); for (const a of j.actions) next.append(el("li", "", a)); card.append(el("p", "", "次にやること"), next); }
  const bt = backtestJudgment({ exam: ex, questions: qs, attempts, mocks, mockAvailable: readinessCodes.includes(pjCode) });
  card.append(el("p", "muted", bt.n ? "判定の検証:過去の本番形式 " + bt.n + " 回で、事前の推定と実際の初見の正答率の差は平均 " + Math.round(bt.mae * 100) + " ポイント(" + (bt.bias >= 0 ? "実際が高め " : "実際が低め ") + Math.abs(Math.round(bt.bias * 100)) + " ポイント)、推定の範囲に入った回 " + bt.inside + "/" + bt.n + " 回。" : "判定の検証:本番形式(実試験と同じ問題数・制限時間)を受けると、事前の推定が当たっていたかをここに表示します。"));
  box.append(card);
  box.append(specChangeLog());
  box.append(el("p", "score-note", "各問の最初の回答(覚えた答えではない初見の力)と専用模試の初回成績を、試験ガイドの配点比率で重み付けして推定します。合格圏は、推定の下限が目標を上回り、目標を大きく下回る分野がなく、出題範囲の消化と定着も十分なときだけ表示します。目標は AWS の合格スコア(700/720/750)より余裕を持たせたサイトの基準で、尺度スコアへの換算ではありません。"));
}
function renderReadiness() {
  renderPassJudgment();
  const box = $("readiness-panel");
  if (!box) return;
  box.replaceChildren();
  const ex = examByCode.get(rdCode), seen=exposed();
  const reserved=reservedQuestions.filter(q=>q.exams[rdCode]);
  const reserveReady=reserved.every(q=>!seen.has(q.id));
  const record=readinessRecord(), history=record.history.filter(r=>r.exam===rdCode);
  const blocked=!!readPaused();
  box.append(el("p","eyebrow orange","EXAM READINESS · 上位資格"),el("h2","","初見力・受験準備診断"));
  box.append(el("p","muted","正答を覚えた結果と初回の判断力を分けます。通常演習の条件には影響しません。"));
  const label=el("label","","対象資格");
  const select=el("select"); select.setAttribute("aria-label","受験準備診断の資格");
  for(const code of readinessCodes){ const o=el("option","",code+" · "+examByCode.get(code).name);o.value=code;select.append(o); }
  select.value=rdCode;select.addEventListener("change",()=>{rdCode=select.value;renderReadiness();});label.append(select);box.append(label);
  const cards=el("div","rd-cards");
  const full=el("div","rd-card"), mini=el("div","rd-card");
  const sets=dedicatedSets[rdCode];
  const audit=auditMock(ex,sets,expertQuestions);
  const pilot=sets[0].pilot;
  full.append(el("h3","",pilot?"初回本番形式 · 専用模試（新規パイロット）":"初回本番形式 · 上級専用模試 V4"),el("p","",ex.real[0]+"問 / "+ex.real[1]+"分 × "+sets.length+"回 · "+(pilot?"1/5回公開・技術査読・難度校正待ち":"高難度設計・比較検証中")));
  const status=sets.map(set=>mockSetStatus(set,seen,history));
  full.append(el("p","muted","初回受験可能 "+status.filter(s=>!s.started).length+" / "+sets.length+"回（改訂版・通常問題集とは別枠）"));
  const rows=el("ul","rd-domain");
  sets.forEach((set,i)=>{
    const st=status[i], row=el("li","");
    const score=r=>r.correct+"/"+r.total+"（"+Math.round(100*r.correct/r.total)+"%）";
    row.append(el("strong","","第"+set.number+"回 · "+(!st.started?"未受験":st.first?"初回終了":"着手済み・初回成績なし")));
    if(st.first){row.append(el("p","muted",(st.first.priorRelated?"改訂版初回・参考成績 ":"改訂版初回成績 ")+score(st.first)));if(st.first.slices)row.append(el("p","muted","独立ケース "+score(st.first.slices.strict)+" · 判断非重複 "+score(st.first.slices.decisionCore)));}
    const fa=audit.formAudit[i];row.append(el("p","muted","独立ケース "+fa.independent+"問・判断非重複（独立ケース含む）"+fa.core+"問・関連演習 "+(fa.n-fa.core)+"問"));
    if(st.priorRelated)row.append(el("p","score-note","旧専用模試の関連問題に接触済み。初回のスコアは参考値とし、未接触の初回診断とは区別します。"));
    if(st.retry)row.append(el("p","muted","最新再受験 "+score(st.retry)));
    const go=el("button","primary","第"+set.number+"回 "+(st.started?"再受験":"初回受験（改訂版）"));go.type="button";go.disabled=blocked;
    go.addEventListener("click",()=>startReadiness("dedicated",set.number));row.append(go);
    const operation=el("button","","本番操作で受験"+(fa.n>fa.independent?"（参考成績）":""));operation.type="button";operation.disabled=blocked;operation.addEventListener("click",async()=>{if(!st.started&&fa.n>fa.independent){const ok=await confirmBox("自由移動では関連問題から答えを推測できるため、未受験の回を消費し初見力診断は参考成績になります。厳密な初回診断は通常の初回受験を選んでください。","本番操作で受験","戻る");if(!ok)return;}startReadiness("dedicated",set.number,true);});row.append(operation);rows.append(row);
  });
  full.append(rows,el("p","muted",pilot?"新規65問は通常演習に出さない専用バンク。第2〜5回は未作成です。":"全25回・1775問を維持。V3の関連演習から個別作成ケース130問を新たに置換（累計260問追加）。最初にシナリオ群が重複しない区分、次に判断キーが重複しない区分、最後に関連演習を実施します。各区分を確定後は前の区分に戻れません（初見評価のためのサイト独自仕様）。"));
  full.append(el("p","score-note",pilot?"個別に作成した専用問題ですが、意味的な重複・技術の正確性・難度を独立査読していません。":"完全独立への置換は未完了です。関連演習は独立診断に算入しません。別回でも共通のAWS技術論点や異なる問題間の意味的な類似は残ります。"));
  full.append(el("p","muted","本番操作モード：全問の自由移動、見直しマーク、時間制限、終了まで解説非表示。採点対象外の模擬抽出は終了後だけ表示します。関連演習のある回は初見力の厳密な診断に算入しません。"));
  const quality=el("details","rd-history");
  quality.append(el("summary","","試験ガイド照合・上級問題との構造比較"));
  quality.append(el("p","",(audit.blueprint||pilot&&audit.formAudit.every(f=>f.blueprint)&&!audit.formatViolations)?"公開済み各回の問題数・制限時間・分野配分・許容形式の照合済み（配点比率は総問題数へ按分）":"試験ガイド照合：確認が必要です。"));
  quality.append(el("p","muted","初回専用 "+audit.metric.n+"問／上級チャレンジ "+audit.challenge.n+"問。問題文中央値 "+audit.metric.medianPrompt+"文字／"+audit.challenge.medianPrompt+"文字、選択肢総文字数中央値 "+audit.metric.medianOptions+"文字／"+audit.challenge.medianOptions+"文字。"));
  quality.append(el("p","muted","独立ケース "+audit.strict+"問、判断キー非重複の評価対象 "+(audit.roles.standalone+audit.roles["decision-core"])+"問、関連演習 "+audit.roles.related+"問。評価区分内の判断キー重複 "+audit.duplicateCoreKeys+"件・独立区分の同一シナリオ群重複 "+audit.duplicateStrictFamilies+"件。"));
  quality.append(el("p","score-note","構造比較では難しいほど長いとは限りません。AIによる選択肢別の公式資料照合："+sets.flatMap(s=>s.questions).filter(q=>TECHNICAL_REVIEWS[q.id]).length+"/"+audit.metric.n+"問。第三者技術査読：0/"+audit.metric.n+"問（提出記録なし）。初回受験者データ・本試験結果による難易度校正も未実施。合格確率は算出しません。AWSの出題形式の割合は非公開で、ANS/SCSの概要ページと詳細ガイドの形式表記には差があります。"));
  const guide=el("a","source-link","AWS公式試験ガイド ↗");guide.href=ex.guide;guide.target="_blank";guide.rel="noopener noreferrer";quality.append(guide);full.append(quality);
  mini.append(el("h3","","専用・未見実務ケース診断"),el("p","",reserved.length?reserved.length+"問 / "+(reserved.length*3)+"分 · 通常問題集に含まれない独立ケース。全分野を1問ずつ評価します。":"この資格の短時間専用診断は未提供です。初回専用模試をご利用ください。"));
  mini.append(el("p","muted", !reserved.length?"":reserveReady?"初回のみ利用可能。短い診断なので合否の判定には使用しません。":"出題済み：初回専用セットは再受験できません。"));
  const go2=el("button","primary","専用診断を開始");go2.type="button";go2.disabled=blocked||!reserveReady||!reserved.length;go2.addEventListener("click",()=>startReadiness("reserved"));mini.append(go2);
  cards.append(full,mini);box.append(cards);
  const specialist=specialistQuestions.filter(q=>q.exams[rdCode]);
  if(specialist.length){const panel=el("div","rd-card");panel.append(el("h3","","専門実務演習（ログ・設定・設計）"),el("p","muted",specialist.length+"問 · 初回専用模試とは別の反復可能な問題。公式資料候補と解説付・難度未校正。"));const b=el("button","primary","専門実務演習を開始");b.type="button";b.disabled=blocked;b.addEventListener("click",()=>{if(readPaused()||!$("quiz-workspace").hidden)return;beginPractice(shuffle(specialist),{mode:"study",label:rdCode+" · 専門実務演習",count:specialist.length});});panel.append(b);box.append(panel);}
  if(blocked) box.append(el("p","score-note","中断中の演習を先に再開・終了してください。診断の開始で既存の中断データを上書きしません。"));
  box.append(el("h3","","受験準備の目安（参考）"));
  const clean=history.filter(r=>isCurrentDedicated(r)&&r.type==="dedicated-first"&&!r.priorRelated&&r.slices);
  const evidence=readinessEvidence(clean,ex,questionMap);
  if(evidence.forms){box.append(el("p","","独立ケース初回 "+evidence.forms+"回 · "+evidence.total+"問 · 正答率 "+evidence.accuracy+"% · 各回最低/最高 "+evidence.min+"% / "+evidence.max+"% · 平均所要 "+(evidence.meanMinutes??"未記録")+"分"));const dl=el("ul","rd-domain");for(const d of evidence.domains)dl.append(el("li","",d.name+"："+(d.n?d.correct+"/"+d.n+"（"+d.percent+"%）":"未評価")));box.append(dl);}
  box.append(el("p","",clean.length<3?"判定保留（初回3回分の独立区分が必要。公開回数不足の場合は追加公開待ち）":"独立区分の初回成績を確認できます。問題数が限られ、難易度未校正のため合否判定は行いません。"));
  renderValidationExport(box,history);
  for(const r of history.slice(0,4)){
    box.append(el("p","muted",new Date(r.at).toLocaleDateString("ja-JP")+" · "+(isDedicated(r.type)?(isCurrentDedicated(r)?"改訂版 ":"旧版 ")+"第"+r.set+"回 "+(r.type==="dedicated-first"?(r.priorRelated?"初回・参考":"初回本番形式"):"再受験"):r.type==="unseen"?"旧初回形式":"専用診断")+"："+r.correct+"/"+r.total+"（"+Math.round(100*r.correct/r.total)+"%）・回答 "+r.answered+"問"));
    const detail=el("details","rd-history");detail.append(el("summary","","分野・形式別の内訳"));
    appendDiagnosis(detail,r);box.append(detail);
  }
  box.append(el("p","score-note","改訂版ではシナリオ独立区分・判断非重複区分・関連演習の成績を別に記録します。いずれもサイト独自の参考値であり、AWSの合格点・合格確率ではありません。導入前の未回答閲覧・別アカウント・外部閲覧は判別できません。受験開始後はその回を中断終了しても初回受験済みとして扱います。再受験の成績は初回成績とは別に保存します。"));
}
function startReadiness(type,setNo,examOperation=false) {
  if(readPaused() || !$("quiz-workspace").hidden) return;
  const ex=examByCode.get(rdCode), seen=exposed();
  let priorRelated=false,boundaries=null,scoredIds=null;
  if(type==="reserved") {
    const list=reservedQuestions.filter(q=>q.exams[rdCode]);
    if(!list.length||list.some(q=>seen.has(q.id))) return renderReadiness();
    session=shuffle(list);
  } else if(type==="dedicated") {
    const set=dedicatedSets[rdCode]?.find(s=>s.number===setNo);
    if(!set)return renderReadiness();
    const st=mockSetStatus(set,seen,readinessRecord().history);
    type=st.started?"dedicated-retry":"dedicated-first";
    priorRelated=st.priorRelated || (examOperation&&set.questions.some(q=>!q.scenarioIndependent));
    if(examOperation){session=shuffle(set.questions);scoredIds=chooseScored(session,ex);}else{const partition=partitionSession(set.questions,shuffle);session=partition.questions;boundaries=partition.boundaries;}
  } else return;
  sessionReadiness={type,exam:rdCode,...(isDedicated(type)?{set:setNo,mockVersion:MOCK_VERSION,priorRelated,boundaries,assessmentFloor:0,examOperation,scoredIds}:{}),id:crypto.randomUUID?.()||String(Date.now())};
  sessionLabel=rdCode+" · "+(type==="reserved"?"専用実務診断":(examOperation?"本番操作模試":"専用模試 V4")+" 第"+setNo+"回（"+(type==="dedicated-first"?(priorRelated?"初回・参考評価":"初回"):"再受験")+"）");
  sessionMode="mock"; deferredMock=true; finalizedMock=false;
  mockDeadline=Date.now()+(type==="reserved"?session.length*3:ex.real[1])*60000;
  prevResults=new Map(latest());
  states=session.map(()=>({sel:new Set(),submitted:false,correct:false,visited:false,first:type!=="dedicated-retry"}));
  position=0;maxVisited=-1;sessionId++;results=[];finished=false;lastJump=-1;
  recordExposure(session);
  $("practice-setup").hidden=true;$("quiz-result").hidden=true;$("quiz-workspace").hidden=false;document.body.classList.add("in-quiz");
  render();savePaused();startTimer();$("quiz-prompt").setAttribute("tabindex","-1");$("quiz-prompt").focus({preventScroll:true});scrollToQuiz("instant");
}
function appendDiagnosis(parent,r){
  const rows=el("ul","rd-domain");
  for(const d of [...r.domains,...r.formats]){
    if(!d.n)continue;
    const pct=Math.round(d.correct/d.n*100);
    rows.append(el("li","",d.name+"： "+d.correct+"/"+d.n+"（"+pct+"%）・回答 "+d.answered+"問"+(pct<70?" · 要復習":"")));
  }
  parent.append(rows);
  if(r.slices){for(const [name,key] of [["独立ケース","strict"],["判断非重複（独立ケース含む）","decisionCore"],["関連演習","related"]]){const x=r.slices[key];if(x?.total)parent.append(el("p","muted",name+"："+x.correct+"/"+x.total+"（"+Math.round(x.correct/x.total*100)+"%）・回答 "+x.answered+"問"));}}
}
function renderDiagnosis(box) {
  const ex=examByCode.get(sessionReadiness.exam);
  const score=diagnose(session,states,ex);
  const r={...score,...sessionReadiness,...(isCurrentDedicated(sessionReadiness)?{slices:diagnosticSlices(session,states),...(sessionReadiness.type==="dedicated-first"&&!sessionReadiness.priorRelated?{validation:buildObservation(session,states,mockDeadline,ex.real[1])}:{})}:{}),at:new Date().toISOString()};
  const rec=readinessRecord();
  if(!rec.history.some(x=>x.id===r.id)){
    const list=[r,...rec.history], first=list.filter(x=>x.type==="dedicated-first"), rest=list.filter(x=>x.type!=="dedicated-first").slice(0,Math.max(0,100-first.length));
    store.set(RD_KEY,{...rec,history:[...first,...rest].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))});
  }
  const diag=el("section","rd-card");
  diag.append(el("h3","","分野別・形式別の弱点診断"),el("p","muted",r.type==="reserved"?"専用ケースは各分野1問のため、参考値に留めてください。":"未回答も分母に含めた正答率です。70%未満の分野を優先して復習しましょう。"));
  if(isDedicated(r.type))diag.append(el("p","",(isCurrentDedicated(r)?"改訂版 ":"旧版 ")+"第"+r.set+"回 · "+(r.type==="dedicated-first"?(r.priorRelated?"初回参考成績（関連問題への接触または本番操作）":"初回成績"):"再受験成績（初回の診断には含めない）")+" · 実試験スコアへの換算なし"));
  const simulated=r.examOperation?simulationScore(session,states,r.scoredIds):null;
  if(simulated)diag.append(el("p","score-note","採点対象外を模擬した参考結果："+simulated.correct+"/"+simulated.scored+"問（対象外 "+simulated.unscored+"問）。AWS尺度スコアへの換算・合否判定はしません。全問の成績は別に表示します。"));
  appendDiagnosis(diag,r);box.append(diag);
}

syncDockTop();
stats();
updatePool();
renderReadiness();

/* ---------- サービス図鑑のマーク(✗ 不正解 / ○ 正解)を回答履歴から作り直す(svc-marks.js) ---------- */
function updateSvcMarks() {
  try {
    rebuildMarks(attempts, (id) => {
      const q = questionMap.get(id);
      return q ? svcIdsOf(q) : null;
    });
  } catch (err) {
    console.error(err);
  }
}
/* 解説は画面を出したあとに読み込み、続けてサービス名の照合(全問題で数百ミリ秒)を手の空いた時間に少しずつ進める */
{
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 500 }) : (f) => setTimeout(f, 30);
  const warm = (list, done) => {
    let i = 0;
    const step = () => {
      const end = performance.now() + 12;
      while (i < list.length && performance.now() < end) svcIdsOf(list[i++]);
      if (i < list.length) idle(step); else done();
    };
    idle(step);
  };
  // 通信に失敗しても、解説を除いた範囲で集計を出す(解説は問題を表示したときに読み込み直す)
  Promise.all([loadExplanations(), loadExpertExplanations()]).then(() => {
    svcIdCache = new WeakMap();
    warm([...questions], () => {
      svcReady = true;
      updatePool();
      updateSvcMarks();
      warm([...expertQuestions], () => {});
      // 追加問題を解いた記録・お気に入り・中断中の演習があれば、その資格の問題も読み込んで一覧や集計に出す
      const used = [retiredAttempts, store.get("aaa.practice.favs.v1", []), (store.get(PAUSE_KEY, null)?.ids || []).map((id) => ({ id }))].flat();
      new Set(used.filter((x) => x && isPoolId(String(x.id)) && !questionMap.has(x.id)).map((x) => x.id.slice(0, 7))).forEach((c) => loadPool(c).catch((err) => console.error(err)));
    });
  });
}
// 選択肢ごとの理由は最初の問題を表示したときに読み込む。回答済みの問題を表示中なら、読み終えたときに表示し直す
for (const type of ["why-ready", "exp-ready"]) window.addEventListener(type, () => {
  if (!$("quiz-workspace")?.hidden && session[position] && cur()?.submitted) render();
});
