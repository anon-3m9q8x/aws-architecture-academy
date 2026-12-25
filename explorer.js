// サービス図鑑: 一覧 → タップでサービスの解説ページへ。連携アニメーション・解説・連携・SAP 設計パターンを 1 ページに統合。
import { TERMS, renderGlossary, openTerm, termById } from "./glossary.js?v=20261224detail";
import { conceptFigures, pointsOf } from "./concept-figures.js";
import { kindFigures, vsFigure, featureFigures } from "./kind-figures.js";
import { overviewBullets, sentences } from "./overview-bullets.js";
import { textRows } from "./text-lists.js?v=20261225lists";
import { compareBullets } from "./compare-bullets.js";
import { LAYERS, MODELS } from "./data/service-models.js";
import { VARIANT_PART, SERVICES, CATS, byId, relsOf, linkReason, compsOf, extOf, metaOf, serviceCount, patternsOf, groupsOf, COMPARE, trustOf } from "./services.js";
import { LEARNING_STAGES, LEARNING_ORDER, LEARNING_POSITION } from "./data/encyclopedia-learning.js?v=20261209learning";
import { memo } from "./memo.js";
import { readMarks, marksStale, ngLevel, isGood, rateOf, GOOD_MIN, GOOD_RATE } from "./svc-marks.js?v=20261218marks";
import { normalizeScene, serviceScene } from "./flow.js";
import { ArchPlayer } from "./arch-player.js?v=20261224ver2";
import { sceneToArch, prepArch, sceneToPlayer, toReference, EDGE_KIND } from "./arch-adapter.js?v=20261224ver2";
import { SCENES as REVIEWED } from "./data/scenes/index.js?v=20261202b";
import { ARCHITECTURES } from "./data/architectures.js?v=20261224ver2";
import { PRACTICE } from "./data/practice/index.js?v=20261204c";
const svcDesc = (id) => byId.get(id)?.summary || "";
const apMeta = (id) => ({ ...(metaOf(id) || {}), cat: byId.get(id)?.cat });
const toArch = (sc) => sceneToArch(sc, svcDesc);
import { BUILD } from "./data/build.js";
import { PATTERNS, EXERCISES, patternScene } from "./data/sap-patterns.js";
import { $, el, slider, store, searchClear, animFold } from "./ui.js";

let scenes = [];
let scenesReady = false;
// 上部バーの高さ(スマホでは 2 段になる)を CSS 変数に反映し、固定表示のタブが上部バーの下に隠れないようにする
{
  const bar = document.querySelector(".topbar");
  const setH = () => document.documentElement.style.setProperty("--topbar-h", (bar?.offsetHeight ?? 82) + "px");
  setH();
  if (bar) new ResizeObserver(setH).observe(bar);
}
let player = null;
let patPlayer = null; // 詳細ページの「設計パターン」専用(連携アニメーションとは別に再生する)
function dropPlayers() {
  player?.destroy();
  patPlayer?.destroy();
  player = patPlayer = null;
}
let mode = "list"; // list | learning | patterns | compare | scenes | terms
let cat = "all";
let query = "";
// 演習のマーク順に並べる: std = 標準 / ng = ✗ が多い順 / good = 正答率が高い順
let markSort = ["ng", "good"].includes(store.get("aaa.ex.markSort", "std")) ? store.get("aaa.ex.markSort", "std") : "std";
let marks = readMarks();
const host = $("services");

/* ---------- 共通部品 ---------- */
function glyph(s, big) {
  const g = el("span", `svc-glyph c-${s.color}${big ? " big" : ""}`, s.abbr);
  g.setAttribute("aria-hidden", "true");
  if (s.abbr.length > 3) g.classList.add("long");
  return g;
}

/* ---------- 一覧 ---------- */
const view = el("div", "ex-view");
const head = el("div", "page-heading ex-head ws-head");
const ht = el("div");
ht.append(el("h1", "sr-only", "サービス図鑑"));
const modeSeg = el("div", "seg ex-mode");
modeSeg.setAttribute("role", "tablist");
for (const [v, t] of [["list", "サービス一覧"], ["learning", "推奨学習順"], ["compare", `類似・関連サービス比較 ${COMPARE.length}`], ["patterns", `設計パターン ${PATTERNS.length}`], ["scenes", "連携シナリオ"], ["terms", `詳細解説 ${TERMS.length}`]]) {
  // 末尾の件数は <small> に分けて、数字だけ大きく見せられるようにする
  const [, lab, num] = t.match(/^(.*?)(?: (\d+))?$/);
  const b = el("button", "seg-btn", lab);
  if (num) b.append(" ", el("small", "", num));
  b.type = "button";
  b.dataset.v = v;
  b.setAttribute("role", "tab");
  modeSeg.append(b);
}
head.append(ht, modeSeg);
const tools = el("div", "ex-tools");
const search = el("input");
search.type = "search";
search.placeholder = "サービス名・用途で検索(例: キュー、DNS、Kubernetes)";
search.setAttribute("aria-label", "サービスを検索");
const chips = el("div", "ex-cats");
chips.setAttribute("role", "group");
chips.setAttribute("aria-label", "カテゴリ");
const catCount = Object.fromEntries(CATS.map(([c]) => [c, SERVICES.filter((s) => s.cat === c).length]));
[["all", "すべて", SERVICES.length], ["foundation", "AWS基礎知識", SERVICES.filter(s=>s.foundation).length, "gray"], ...CATS.filter(([c]) => catCount[c]).map(([c, col]) => [c, c, catCount[c], col])].forEach(([v, t, n, col]) => {
  const b = el("button", "ex-cat");
  b.type = "button";
  b.dataset.v = v;
  if (col) b.append(el("i", `dot c-${col}`));
  b.append(document.createTextNode(t), el("small", "", String(n)));
  chips.append(b);
});
// 資格問題演習のマーク(✗ 不正解 / ◎ 正答率がよい)の凡例と並び替え
const markBar = el("div", "ex-markbar");
const markLegend = el("p", "ex-mark-legend");
const markSeg = el("div", "ex-mark-sort");
markSeg.setAttribute("role", "group");
markSeg.setAttribute("aria-label", "演習のマークで並び替え");
[["std", "標準の並び"], ["ng", "✗ が多い順"], ["good", "正答率が高い順"]].forEach(([v, t]) => {
  const b = el("button", "ex-mark-sort-btn", t);
  b.type = "button";
  b.dataset.v = v;
  markSeg.append(b);
});
markSeg.addEventListener("click", (e) => {
  const b = e.target.closest(".ex-mark-sort-btn");
  if (!b) return;
  markSort = b.dataset.v;
  store.set("aaa.ex.markSort", markSort);
  renderList();
});
markBar.append(markLegend, markSeg);
tools.append(search, chips, markBar);
searchClear(search);
const countLine = el("p", "ex-count muted");
countLine.setAttribute("role", "status");
const grid = el("div", "ex-grid");
const sceneGrid = el("div", "ex-scenes");
const patGrid = el("div", "ex-patterns");
const cmpGrid = el("div", "cmp-grid");
const glossGrid = el("div", "gl-view");
const learningGrid = el("div", "ex-learning");
const intro = el("div", "ex-learning-intro");
const introText = el("div");
introText.append(el("h2", "", "学習を補助するサービス図鑑"), el("p", "", "初めてならAWSの基礎知識から、次に主要サービスへ。資格演習や構築問題で分からない項目が出たときは辞書として活用してください。すべてのサービスの暗記は必要ありません。"));
const guideLink = el("a", "button", "推奨学習順を見る →");
guideLink.href = "#services/learning";
intro.append(introText, guideLink);

// メモのバックアップ(旧・学習ノートの機能)
const backup = el("details", "panel memo-backup");
{
  backup.append(el("summary", "", "メモと学習済みのバックアップ"));
  const row = el("div", "memo-backup-row");
  const exp = el("button", "", "バックアップを保存 ↓");
  exp.type = "button";
  exp.addEventListener("click", () => memo.exportFile());
  const lab = el("label", "memo-import");
  const inp = el("input");
  inp.type = "file";
  inp.accept = "application/json,.json";
  lab.append(document.createTextNode("バックアップを取り込む "), inp);
  const st = el("span", "muted");
  st.setAttribute("role", "status");
  inp.addEventListener("change", async () => {
    const f = inp.files[0];
    if (!f) return;
    try {
      const n = await memo.importFile(f);
      st.textContent = `取り込みました(メモ ${n} 件)。既存のメモは残しています。`;
      renderList();
    } catch (e) {
      st.textContent = `取り込めませんでした:${e.message}`;
    } finally {
      inp.value = "";
    }
  });
  row.append(exp, lab, st);
  backup.append(row, el("p", "muted", "メモはこのブラウザにだけ保存されます。旧・学習ノートのメモもそのまま引き継いでいます。"));
}
// 見出し・切替・検索・件数は1枚のノート紙(ex-top)にまとめ、カードはその下の机に並べる
const topSheet = el("section", "ex-top");
topSheet.append(head, intro, tools, countLine);
view.append(topSheet, grid, learningGrid, cmpGrid, patGrid, sceneGrid, glossGrid, backup);
const detail = el("div", "ex-detail");
host.replaceChildren(view, detail);

const modeSlide = slider(modeSeg, ".seg-btn", (b) => b.dataset.v === mode);
const catSlide = slider(chips, ".ex-cat", (b) => b.dataset.v === cat);

function card(s) {
  const a = el("a", `ex-card c-${s.color}`);
  a.href = `#services/${s.id}`;
  const top = el("div", "ex-card-top");
  top.append(glyph(s), el("span", "ex-card-cat", s.foundation ? "AWS基礎知識 · 概念" : s.cat));
  if (memo.isDone(s.id)) top.append(el("span", "ex-done", "✓ 学習済み"));
  else if (memo.get(s.id)) top.append(el("span", "ex-done memo", "✎ メモ"));
  // 資格問題演習のマーク: ✗ は不正解だった回答の数(多いほど濃く・太く)、◎ は正答率のよいサービス
  const m = marks[s.id];
  if (m) {
    const lv = ngLevel(m.ng);
    const row = el("span", "ex-marks");
    if (lv) {
      a.classList.add("has-ng", `ng-${lv}`);
      const ng = el("span", `ex-mark ex-mark-ng ng-${lv}`, `✗ ${m.ng}`);
      ng.title = `資格問題演習で、このサービスが登場する問題を ${m.ng} 回間違えました(正解 ${m.ok} 回・正答率 ${rateOf(m)}%)`;
      row.append(ng);
    }
    if (isGood(m)) {
      a.classList.add("is-good");
      const good = el("span", "ex-mark ex-mark-good", `◎ ${rateOf(m)}%`);
      good.title = `資格問題演習で、このサービスが登場する問題の正答率 ${rateOf(m)}%(正解 ${m.ok} 回・不正解 ${m.ng} 回)`;
      row.append(good);
    }
    if (row.childElementCount) a.append(row);
  }
  a.append(top, el("h3", "", s.name), el("p", "", s.purpose || s.summary));
  const n = relsOf(s.id).length;
  const np = patternsOf(s.id).length;
  const foot = el("span", "ex-card-foot");
  foot.append("連携 ", el("b", "", String(n)), " 件");
  if (np) foot.append("  ·  設計パターン ", el("b", "", String(np)));
  if (s.foundation) { foot.replaceChildren("基礎概念 · 関連項目へ"); }
  else foot.append("  ·  ▶ アニメーション");
  a.append(foot);
  return a;
}
function renderLearning() {
  const core = LEARNING_STAGES.filter(st=>st.core);
  const coreIds = core.flatMap(st=>st.ids);
  const completed = coreIds.filter(id=>memo.isDone(id)).length;
  const nextId = coreIds.find(id=>!memo.isDone(id));
  const overview = el("div", "ex-box ex-learning-overview");
  overview.append(el("h2", "", "基本ルート（まずここから）"), el("p", "", "以下は理解の前提を考慮した推奨順であり、資格ごとの公式カリキュラムではありません。既に理解している項目は飛ばせます。各解説を読み、アニメーションや演習で確かめてから「学習済みにする」を押してください。"));
  const progress = el("progress", "ex-learning-progress");
  progress.max = coreIds.length; progress.value = completed;
  progress.setAttribute("aria-label", "基本ルートの学習済み項目");
  overview.append(el("b", "", `基本ルート ${completed} / ${coreIds.length} 項目 学習済み`), progress);
  if (nextId) {
    const start = el("a", "button", `次の未学習：${byId.get(nextId).name} →`);
    start.href = "#services/"+nextId; overview.append(start);
  } else overview.append(el("p", "", "基本ルートを完了しました。資格演習や発展項目に進みましょう。"));
  const fragment = document.createDocumentFragment();
  fragment.append(overview);
  let extendedHeading = false;
  for (const [i, st] of LEARNING_STAGES.entries()) {
    if (!st.core && !extendedHeading) {
      extendedHeading = true;
      const h = el("div", "ex-learning-extra");
      h.append(el("h2", "", "目的別の発展ルート（必要に応じて）"), el("p", "muted", "基本ルートの後は、資格の出題範囲や業務に合わせて関連分野を参照してください。"));
      fragment.append(h);
    }
    const group = el("details", "ex-learning-stage");
    group.open = st.core && (st.ids.includes(nextId) || (!nextId && i === 0));
    const title = el("summary", "ex-learning-summary");
    const n = st.ids.filter(id=>memo.isDone(id)).length;
    title.append(el("span", "ex-learning-number", st.core ? `STEP ${i+1}` : "発展"), el("strong", "", st.title), el("small", n === st.ids.length ? "is-done" : "", `${n === st.ids.length ? "✓ " : ""}${n}/${st.ids.length} 学習済み`));
    group.append(title, el("p", "ex-learning-objective", st.objective));
    const items = el("ol", "ex-learning-items");
    for (const id of st.ids) {
      const svc=byId.get(id);
      const li=el("li");
      const a=el("a", `ex-learning-item${memo.isDone(id) ? " is-done" : ""}`);
      a.href="#services/"+id;
      a.append(el("span", "ex-learning-index", String(LEARNING_POSITION.get(id)+1).padStart(2,"0")), glyph(svc), el("span", "ex-learning-name", svc.name), el("span", "ex-learning-status", memo.isDone(id) ? "学習済み" : svc.foundation ? "基礎知識" : "未学習"));
      li.append(a);items.append(li);
    }
    group.append(items); fragment.append(group);
  }
  learningGrid.replaceChildren(fragment);
}

/** マークの凡例と並び替えボタン(マークがまだ無いときは説明だけ) */
function paintMarkBar() {
  const any = Object.keys(marks).length > 0;
  markSeg.hidden = !any;
  markSeg.querySelectorAll(".ex-mark-sort-btn").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === markSort)));
  markLegend.replaceChildren();
  if (!any) {
    markLegend.append("資格問題演習で問題を解くと、問題に登場したサービスにマークが付きます(", el("span", "ex-mark ex-mark-ng ng-1", "✗"), " 間違えた回数 / ", el("span", "ex-mark ex-mark-good", "◎"), " 正答率がよい)。");
    return;
  }
  const svcs = Object.values(marks);
  const nNg = svcs.filter((m) => m.ng).length, nGood = svcs.filter(isGood).length;
  markLegend.append(
    "演習のマーク: ",
    el("span", "ex-mark ex-mark-ng ng-1", "✗ 1〜2"), " ", el("span", "ex-mark ex-mark-ng ng-2", "✗ 3〜5"), " ", el("span", "ex-mark ex-mark-ng ng-3", "✗ 6〜9"), " ", el("span", "ex-mark ex-mark-ng ng-4", "✗ 10〜"),
    ` 間違えた回数(${nNg} サービス) · `,
    el("span", "ex-mark ex-mark-good", "◎"), ` 正答率 ${Math.round(GOOD_RATE * 100)}% 以上・${GOOD_MIN} 回以上(${nGood} サービス)`,
  );
  if (marksStale()) markLegend.append(el("small", "ex-mark-stale", " ※ 別の端末で解いた回答は、資格問題演習を開くとマークに反映されます"));
}
const refreshMarks = () => {
  marks = readMarks();
  if (mode === "list" && !grid.hidden && location.hash.split("/")[0] === "#services" && !location.hash.split("/")[1]) renderList();
};
window.addEventListener("svc-marks-change", refreshMarks);
window.addEventListener("learning-update", refreshMarks);
function renderList() {
  marks = readMarks();
  modeSeg.querySelectorAll(".seg-btn").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === mode)));
  modeSlide();
  intro.hidden = mode !== "list";
  tools.hidden = mode !== "list";
  learningGrid.hidden = mode !== "learning";
  grid.hidden = mode !== "list";
  sceneGrid.hidden = mode !== "scenes";
  patGrid.hidden = mode !== "patterns";
  cmpGrid.hidden = mode !== "compare";
  glossGrid.hidden = mode !== "terms";
  if (mode === "learning") {
    countLine.textContent = `図鑑の全${LEARNING_ORDER.length}項目を理解の順番に整理しています。基本ルート＋目的別の発展ルートです。`;
    renderLearning();
    return;
  }
  if (mode === "terms") {
    countLine.textContent = `詳細解説：問題文や解説に出てくる専門用語 ${TERMS.length} 語。クリックすると、画面の前面に詳しい解説・構成する用語・関係するサービスを表示します。演習中も、点線の付いた用語をクリックすると同じ詳細解説が開きます。`;
    if (!glossGrid.childElementCount) renderGlossary(glossGrid);
    return;
  }
  if (mode === "compare") {
    countLine.textContent = `似ているサービスを ${COMPARE.length} のグループで比較。用途ごとにどれを選ぶか、得意なこと・選ばないときを整理しています(AWS Decision Guides を基に作成)。`;
    return;
  }
  if (mode === "scenes") {
    countLine.textContent = `${scenes.length} の連携シナリオ。複数サービスがつながる流れを、ステップごとに再生します。`;
    return;
  }
  if (mode === "patterns") {
    countLine.textContent = `SAP 正解構成図 90 枚から整理した ${PATTERNS.length} の設計パターン。接続の理由・成立条件・典型的な障害をまとめ、流れを再生できます。`;
    return;
  }
  chips.querySelectorAll(".ex-cat").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === cat)));
  catSlide();
  const q = query.trim().toLowerCase();
  const list = SERVICES.filter((s) => (cat === "all" || (cat === "foundation" ? s.foundation : s.cat === cat)) && (!q || [s.name, s.full, s.abbr, s.cat, s.foundation ? "AWS基礎知識" : "", s.purpose, s.summary, s.useCases, ...(s.featureWords || []), ...(s.cues?.words || []), ...s.variants.map((v) => v[0])].join(" ").toLowerCase().includes(q)));
  // 件数は「サービス」の数で表示(一般概念は別に数える)。ワークスペースの表示と揃える
  const nSvc = list.filter((s) => s.cat !== "一般概念").length, nGen = list.length - nSvc;
  countLine.textContent = list.length
    ? (nSvc ? `${nSvc} サービス` : "") + (nGen ? `${nSvc ? " + " : ""}一般概念 ${nGen} 件` : "")
    : "0 件 — キーワードやカテゴリを変えてみてください。";
  // 件数の数字だけ <b> で囲む(文言は数字と固定文のみ)
  countLine.innerHTML = countLine.textContent.replace(/\d+/g, "<b>$&</b>");
  let ordered = [...list.filter(s=>s.foundation).sort((a,b)=>LEARNING_POSITION.get(a.id)-LEARNING_POSITION.get(b.id)), ...list.filter(s=>!s.foundation)];
  paintMarkBar();
  if (markSort === "ng") ordered = ordered.map((s, i) => [s, i]).sort(([a, i], [b, j]) => (marks[b.id]?.ng || 0) - (marks[a.id]?.ng || 0) || i - j).map(([s]) => s);
  else if (markSort === "good") {
    // 回答のあるサービスを正答率の高い順(同率なら回答の多い順)、回答のないサービスは後ろに元の順で
    const key = (s) => { const m = marks[s.id]; const n = m ? m.ok + m.ng : 0; return n ? [1, m.ok / n, n] : [0, 0, 0]; };
    ordered = ordered.map((s, i) => [s, i, key(s)]).sort(([, i, a], [, j, b]) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2] || i - j).map(([s]) => s);
  }
  grid.replaceChildren(...ordered.map(card));
}
modeSeg.addEventListener("click", (e) => {
  const b = e.target.closest(".seg-btn");
  if (!b) return;
  mode = b.dataset.v;
  store.set("aaa.ex.mode", mode);
  if (mode === "learning") { if (location.hash !== "#services/learning") location.hash = "#services/learning"; else renderList(); }
  else if (location.hash === "#services/learning") location.hash = "#services";
  else renderList();
});
chips.addEventListener("click", (e) => {
  const b = e.target.closest(".ex-cat");
  if (!b) return;
  cat = b.dataset.v;
  renderList();
});
search.addEventListener("input", () => {
  query = search.value;
  renderList();
});
mode = ["scenes", "patterns", "compare", "terms", "learning"].includes(store.get("aaa.ex.mode", "list")) ? store.get("aaa.ex.mode", "list") : "list";
window.addEventListener("explorer-search", (e) => {
  mode = "list";
  cat = "all";
  query = search.value = e.detail || "";
  store.set("aaa.ex.mode", mode);
  if (location.hash === "#services/learning") location.hash = "#services";
  else renderList();
});

function renderScenes() {
  sceneGrid.replaceChildren(
    ...scenes.map((sc, i) => {
      const a = el("a", "ex-scene");
      a.href = `#services/scene:${sc.id}`;
      const svcs = [...new Set(sc.nodes.map((n) => n.svc).filter((x) => x && byId.has(x)))];
      const row = el("div", "ex-scene-svcs");
      svcs.slice(0, 5).forEach((id) => row.append(glyph(byId.get(id))));
      a.append(el("span", "ex-scene-n", String(i + 1).padStart(2, "0")), el("h3", "", sc.title), el("p", "", sc.objective || ""), row);
      return a;
    }),
  );
}

function chain(p, small) {
  const row = el("div", `pt-chain${small ? " small" : ""}`);
  const seen = new Set();
  p.n.forEach(([id, label], i) => {
    const sv = byId.get(id);
    if (seen.has(id + label)) return;
    seen.add(id + label);
    if (row.children.length) row.append(el("i", "pt-arrow", "→"));
    const c = el("span", `pt-node c-${sv?.color || "gray"}`);
    if (sv) c.append(glyph(sv));
    c.append(el("span", "", small ? (sv?.name || label) : label));
    row.append(c);
  });
  return row;
}
function renderPatterns() {
  const groups = new Map();
  PATTERNS.forEach((p) => groups.set(p.f, [...(groups.get(p.f) || []), p]));
  const out = [];
  groups.forEach((list, f) => {
    const g = el("section", "pt-group");
    g.append(el("h2", "pt-group-h", `${f}  ·  ${list.length}`));
    const wrap = el("div", "pt-cards");
    list.forEach((p) => {
      const a = el("a", "pt-card");
      a.href = `#services/pattern:${p.id}`;
      const top = el("div", "pt-card-top");
      top.append(el("b", "pt-id", p.id), el("span", "muted", `構成図 ${p.d.length} 枚`));
      a.append(top, el("h3", "", p.t), chain(p, true), el("p", "", p.why));
      wrap.append(a);
    });
    g.append(wrap);
    out.push(g);
  });
  patGrid.replaceChildren(...out);
}
renderPatterns();
function patternFacts(p, opts = {}) {
  const box = el("div", "pt-facts");
  for (const [k, t, cls] of [["why", "採用理由", "tip"], ["need", "成立条件(設定・権限・経路)", ""], ["fail", "典型的な障害・検証事項", "warn"], ["trap", "混同しやすい点", "warn"]]) {
    if (!p[k]) continue;
    const b = el("div", `ex-box ${cls}`);
    b.append(el("h3", "", t), el("p", "", p[k]));
    box.append(b);
  }
  if (opts.full) {
    const ex = el("div", "ex-box wide");
    ex.append(el("h3", "", "関連演習で問われること"));
    const ul = el("ul", "pt-ex");
    p.ex.forEach((id) => {
      const e = EXERCISES[id];
      if (!e) return;
      const li = el("li");
      li.append(el("b", `pt-ex-id ${id[0] === "S" ? "sim" : "ts"}`, id), el("span", "", e[0]), el("small", "", e[1]));
      ul.append(li);
    });
    ex.append(ul, el("p", "muted pt-src", `参照構成図: ${p.d.map((x) => "SAP-" + x).join(" / ")}  ·  S = 構成シミュレーション / T = トラブルシューティング`));
    box.append(ex);
  }
  return box;
}
function buildsFor(ids) {
  return BUILD.filter((pb) => pb.pattern && ids.some((x) => pb.pattern.includes(x)));
}

/* ---------- 類似・関連サービス比較 ---------- */
/* ---------- 類似サービスの説明で重要な箇所に下線(マーカー)を引く ---------- */
// 文を「、」「。」で区切り、違いを決める言い回し(だけ・特化・できない・数値・〜なら など)を含む部分を選んで <mark> で囲む
const KEY_STRONG = /だけ|のみ|特化|専用|ではなく|できない|できません|使えない|使わない|向かない|向いていない|不向き|苦手|対象外|不可|唯一|必須|しかない/;
const KEY_NUM = /\d[\d,.]*\s*(ミリ秒|ms|秒|分|時間|日|か月|年|GB|TB|PB|MB|KB|%|％|リージョン|AZ|台|件|回|倍|Gbps|Mbps)/;
const KEY_COND = /なら|場合は|ときは|には/;
const KEY_MID = /必要|不要|自動|サーバーレス|低遅延|高速|安価|安い|無制限|リアルタイム|非同期|同期|グローバル|マルチリージョン|書き込み|読み取り/;
function keyScore(t) {
  return (KEY_STRONG.test(t) ? 3 : 0) + (KEY_NUM.test(t) ? 2 : 0) + (KEY_COND.test(t) ? 2 : 0) + (KEY_MID.test(t) ? 1 : 0);
}
// 説明文を「、。」で区切り、黄色で目立たせる部分の番号を選ぶ
function keyParts(str) {
  const parts = str.match(/[^、。]+[、。]?/g) || [str];
  const scored = parts.map((p, i) => ({ i, sc: keyScore(p), len: p.length }));
  const many = parts.length > 1;
  const max = str.length > 90 ? 2 : 1;
  let pick = new Set(scored.filter((x) => x.sc >= (many ? 2 : 3) && x.len >= 4).sort((a, b) => b.sc - a.sc || a.i - b.i).slice(0, max).map((x) => x.i));
  // 長い説明で何も選ばれなかったときは、いちばん要点らしい部分を 1 つ選ぶ
  if (!pick.size && many && str.length > 60) {
    const best = scored.filter((x) => x.sc >= 1 && x.len >= 6).sort((a, b) => b.sc - a.sc || a.i - b.i)[0];
    if (best) pick = new Set([best.i]);
  }
  return { parts, pick };
}
function markKey(text, tag = "span", cls = "") {
  const node = el(tag, cls);
  const { parts, pick } = keyParts(String(text || ""));
  parts.forEach((p, i) => {
    if (!pick.has(i)) { node.append(p); return; }
    const m = p.match(/^(.*?)([、。]?)$/s);
    node.append(el("mark", "ex-key", m[1]), m[2]);
  });
  return node;
}
// 見出しつきの箇条書き
function termList(items) {
  const ul = el("ul", "cmp-points");
  items.forEach(({ term, text }) => {
    const li = el("li");
    li.append(el("b", "cmp-term", term), text);
    ul.append(li);
  });
  return ul;
}
// 比較の説明文を箇条書きにする。目立たせる部分は、文章全体から選んだものだけ(項目ごとに増やさない)
function bulletList(text, items) {
  const { parts, pick } = keyParts(String(text || ""));
  const keys = [...pick].map((i) => parts[i].replace(/[、。]$/, ""));
  const ul = el("ul", "cmp-points");
  items.forEach(({ term, text: t }) => {
    const li = el("li");
    if (term) li.append(el("b", "cmp-term", term));
    const body = el("span", "");
    // サービス名を見出しに出した項目は、残りの文で照合する
    const hit = keys.map((k) => (t.includes(k) ? k : k.includes(t) ? t : term && t.length > 6 ? [k.replace(/^.*?は\s?/, "")].find((x) => x.length > 5 && t.includes(x)) : "")).find(Boolean);
    if (hit) {
      const at = t.indexOf(hit);
      body.append(t.slice(0, at), el("mark", "ex-key", hit), t.slice(at + hit.length));
    } else body.append(t);
    li.append(body);
    ul.append(li);
  });
  return ul;
}
function compareBlock(g, hl, compact) {
  const box = el("section", "panel cmp-block");
  const h = el("div", "cmp-head");
  const t = el("a", "cmp-title", g.title);
  t.href = `#services/compare:${g.id}`;
  h.append(t);
  if (g.ref) {
    const r = el("a", "cmp-ref", "Decision Guide ↗");
    r.href = g.ref;
    r.target = "_blank";
    r.rel = "noopener noreferrer";
    h.append(r);
  }
  box.append(h, markKey(g.intro, "p", "muted cmp-intro"));
  // 各サービスの得意なこと / 選ばないとき
  const tbl = el("div", "cmp-table");
  const hd = el("div", "cmp-row cmp-th");
  hd.append(el("span", "", "サービス"), el("span", "", "得意なこと・向いている用途"), el("span", "", "選ばないとき・注意"));
  tbl.append(hd);
  Object.entries(g.pts).forEach(([id, [good, bad]]) => {
    const sv = byId.get(id);
    const row = el("div", `cmp-row${id === hl ? " hl" : ""}`);
    const n = el("a", "ex-rel-name");
    n.href = `#services/${id}`;
    n.append(glyph(sv), el("b", "", sv.name));
    row.append(n, markKey(good, "span", "cmp-good"), markKey(bad, "span", "cmp-bad"));
    tbl.append(row);
  });
  box.append(tbl);
  // 用途 → 選ぶサービス
  const cs = el("div", "cmp-cases");
  cs.append(el("h3", "", "用途ごとに選ぶなら"));
  g.cases.forEach(([use, id, why]) => {
    const sv = byId.get(id);
    const row = el("div", `cmp-case${id === hl ? " hl" : ""}`);
    const n = el("a", "ex-rel-name");
    n.href = `#services/${id}`;
    n.append(glyph(sv), el("b", "", sv.name));
    row.append(el("span", "cmp-use", use), el("i", "pt-arrow", "→"), n, markKey(why, "small", "muted"));
    cs.append(row);
  });
  box.append(cs);
  if (compact && hl) box.classList.add("compact");
  return box;
}
function renderCompareGrid() {
  cmpGrid.replaceChildren(
    ...COMPARE.map((g) => {
      const a = el("a", "pt-card cmp-card");
      a.href = `#services/compare:${g.id}`;
      const row = el("div", "ex-scene-svcs");
      Object.keys(g.pts).slice(0, 8).forEach((id) => row.append(glyph(byId.get(id))));
      a.append(el("h3", "", g.title), el("p", "", g.intro), row, el("span", "muted", `${Object.keys(g.pts).length} サービス · 用途 ${g.cases.length} 件`));
      return a;
    }),
  );
}
renderCompareGrid();
function openCompare(g) {
  dropPlayers();
  view.hidden = true;
  detail.hidden = false;
  detail._spy?.disconnect();
  const back = el("a", "ex-back", "← 類似・関連サービス比較の一覧へ");
  back.href = "#services";
  back.addEventListener("click", () => { mode = "compare"; store.set("aaa.ex.mode", mode); });
  const i = COMPARE.indexOf(g);
  const pn = el("nav", "ex-pn");
  for (const [o, lab] of [[COMPARE[i - 1], "前の比較"], [COMPARE[i + 1], "次の比較"]]) {
    if (!o) { pn.append(el("span")); continue; }
    const a = el("a", "ex-pn-a");
    a.href = `#services/compare:${o.id}`;
    a.append(el("small", "", lab), el("b", "", o.title));
    pn.append(a);
  }
  const hero = el("header", "ex-hero c-teal");
  const t = el("div");
  t.append(el("p", "eyebrow", "類似・関連サービス比較"), el("h1", "", g.title));
  hero.append(t);
  detail.replaceChildren(back, hero, compareBlock(g, null, false), el("p", "study-notice", "AWS Decision Guides と各サービスのドキュメントを基にした学習用の整理です。要件によっては別の選択が正しい場合もあります。"), pn);
  detail.classList.remove("enter");
  void detail.offsetWidth;
  detail.classList.add("enter");
  window.scrollTo({ top: 0, behavior: "instant" });
  document.title = `${g.title} | 類似・関連サービス比較 | AWS Architecture Academy`;
  $("page-label").textContent = `サービス図鑑 / ${g.title}`;
}

/* ---------- 詳細(サービスの解説ページ) ---------- */
function section(id, title, eyebrow) {
  const sec = el("section", "ex-sec");
  sec.id = `sec-${id}`;
  sec.dataset.sec = id;
  const h = el("div", "ex-sec-h");
  h.append(el("p", "eyebrow", eyebrow), el("h2", "", title));
  sec.append(h);
  return sec;
}
function animsFor(s) {
  const list = [];
  const rels = relsOf(s.id);
  // 公式ドキュメントと照合したレビュー済みシナリオ(仕組み・状態・異常と復旧まで描く)を最優先で先頭に
  REVIEWED.filter((sc) => sc.services.includes(s.id)).forEach((sc) => list.push({ key: "rv-" + sc.id, label: `✓ 仕組み: ${sc.title.replace(/[:：].*$/, "")}`, arch: true, reviewed: sc, scene: () => sceneToPlayer(sc, svcDesc) }));
  // 資料(サービス間通信アニメーション)の構成に登場するサービスは、その構成を次に置く
  ARCHITECTURES.filter((a) => a.nodes.some((n) => n.svc === s.id)).forEach((a) => list.push({ key: "arch-" + a.id, label: `通信: ${a.title}`, arch: true, scene: () => prepArch(a, svcDesc) }));
  // 関連データから自動で並べた参考図(実際の通信経路とは限らない)
  // 通信は再生せず、無向の関係線だけを描く(P2-01: 参考図と通信教材の分離)
  if (rels.length) list.push({ key: "auto", label: `${s.name} の関連図`, arch: true, ref: true, scene: (focus) => toReference(sceneToArch(serviceScene(s, rels, metaOf, focus), svcDesc)) });
  scenes.filter((sc) => sc.nodes.some((n) => n.svc === s.id)).forEach((sc) => list.push({ key: sc.id, label: sc.title, scene: () => sc }));
  // 設計パターンはここに混ぜない(SAP 設計パターンは「設計パターン」の各カードの下、構築問題の模範解答は構築問題のページで再生する)
  return list;
}
// 公式資料との照合結果(data/verification.js)。量があるので、使うときに読み込む
const checks = () => (checks.p ??= import("./data/verification.js"));
const srcLinks = (urls) => urls.map((u, i) => {
  const a = el("a", "", `公式資料${urls.length > 1 ? i + 1 : ""} ↗`);
  a.href = u.replace(/^~/, "https://docs.aws.amazon.com/");
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
});
// 通信アニメーション・設計パターンの照合結果。id が無いものは何も出さない
function sceneCheck(id) {
  const box = el("p", "ap-reviewed");
  checks().then(({ VERIFIED_SCENES: V, CHECKED_ON }) => {
    const v = V[id];
    if (!v) return;
    box.append(el("b", "", v[0] ? `✓ 公式資料と照合済み(${CHECKED_ON})` : `△ 一部を除き公式資料と照合済み(${CHECKED_ON})`));
    if (v[2]) box.append(el("span", "", `確かめられなかった点: ${v[2]}`));
    box.append(...srcLinks(v[1]));
  }).catch(() => {});
  return box;
}
function trustPanel(s) {
  const t = trustOf(s);
  const box = el("aside", "trust-panel");
  box.setAttribute("aria-label", "教材情報");
  box.append(el("h2", "trust-h", "教材情報"));
  const dl = el("dl", "trust-dl");
  const row = (k, v) => { const dd = el("dd"); dd.append(v); dl.append(el("dt", "", k), dd); };
  row("教材ID", el("code", "", t.id));
  const status = el("span", "", "照合結果を読み込み中…"), scope = el("span", "", t.scope);
  row("検証ステータス", status);
  row("提供範囲", scope);
  const link = (href, text, cls = "") => {
    const a = el("a", cls, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  };
  const src = el("span", "trust-links");
  if (t.docUrl) src.append(link(t.docUrl, "公式ドキュメント"), " ");
  src.append(link(t.searchUrl, "公式ドキュメントで確認"), " ", link(t.pricingUrl, "料金ページ"));
  row("公式出典", src);
  checks().then(({ VERIFIED: V, CHECKED_ON }) => {
    const v = V[s.id];
    status.className = v?.[0] ? "trust-ok" : "trust-warn";
    status.textContent = !v ? t.status : v[0] ? `✓ 主要な事実を公式資料と照合済み(${CHECKED_ON}、AI による照合)` : `△ 一部を除き公式資料と照合済み(${CHECKED_ON}、AI による照合)`;
    if (!v) return;
    if (v[1]) scope.textContent = v[1];
    if (v[3]) row("確かめられなかった点", v[3]);
    const used = el("span", "trust-links");
    used.append(...srcLinks(v[2]));
    row("照合に使った資料", used);
  }).catch(() => { status.className = "trust-warn"; status.textContent = "照合結果を読み込めませんでした"; });
  box.append(dl);
  const foot = el("div", "trust-foot");
  foot.append(el("p", "trust-note", "本サイトの説明は学習用の要約です。最新仕様は公式ドキュメントを優先してください。"), link(t.reportUrl, "誤りを報告", "trust-report"));
  box.append(foot);
  return box;
}
// 見出し: 語の途中で改行しないよう、区切り(／・（)でだけ折り返し、いちばん長い語が 1 行に入る大きさにする
function heroTitle(name) {
  const h = el("h1");
  const parts = name.split(/(?<=[／・\s])|(?=[（(])/);
  parts.forEach((x, i) => h.append(...(i ? [document.createElement("wbr"), x] : [x])));
  const units = (x) => [...x.trim()].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 0.66 : 1.02), 0);
  return { h, units: Math.max(1, ...parts.map(units)).toFixed(2) };
}
// IaaS・PaaS・SaaS の管理範囲: 積み重ねの図と用途・代表例
function serviceModels() {
  const box = el("div", "ex-box wide ex-models");
  box.append(el("h3", "", "IaaS・PaaS・SaaS：どこまで自分で管理する？"));
  const key = el("p", "ex-model-key");
  key.append(el("span", "is-self", "自分で管理"), el("span", "is-aws", "AWSが管理"));
  const fig = el("div", "ex-model-fig");
  MODELS.forEach((m) => {
    const col = el("div", "ex-model");
    col.append(el("b", "ex-model-name", m.name), el("span", "ex-model-full", m.full));
    const ul = el("ul");
    LAYERS.forEach((x, i) => {
      const li = el("li", i < m.own ? "is-self" : "is-aws", x);
      li.append(el("span", "sr-only", i < m.own ? "：自分で管理" : "：AWSが管理"));
      ul.append(li);
    });
    col.append(ul);
    fig.append(col);
  });
  // 図の各列の下に、用途と代表例を置く(スマホでは縦に並べ、モデル名を付ける)
  const uses = el("div", "ex-model-uses");
  MODELS.forEach((m) => {
    const card = el("div", "ex-model-use");
    const head = el("p", "ex-model-head");
    head.append(el("b", "", m.name), el("span", "", m.full));
    const ex = el("p", "ex-model-ex");
    m.examples.forEach(([label, id]) => {
      if (!byId.has(id)) return ex.append(el("span", "", label));
      const a = el("a", "", label);
      a.href = `#services/${id}`;
      ex.append(a);
    });
    card.append(head, el("b", "ex-model-label", "用途"), el("p", "ex-model-when", m.use), el("p", "", m.cases), el("b", "ex-model-label", "代表例"), ex);
    uses.append(card);
  });
  box.append(key, fig, uses);
  return box;
}
function openDetail(s) {
  const seen = store.get("aaa.ex.viewed", []);
  if (Array.isArray(seen) && !seen.includes(s.id)) {
    store.set("aaa.ex.viewed", [...seen, s.id]);
    window.dispatchEvent(new Event("learning-update"));
  }
  dropPlayers();
  view.hidden = true;
  detail.hidden = false;
  const idx = LEARNING_POSITION.get(s.id);
  const learningStage = LEARNING_STAGES.find(st=>st.ids.includes(s.id));
  const back = el("a", "ex-back", "← サービス図鑑へ戻る");
  back.href = "#services";
  // 見出し
  const hero = el("header", `ex-hero c-${s.color}`);
  const hl = el("div", "ex-hero-main");
  hl.append(glyph(s, true));
  const ttl = el("div", "ex-hero-ttl");
  const title = heroTitle(s.name);
  ttl.style.setProperty("--units", title.units);
  ttl.append(el("p", "eyebrow", s.foundation ? "AWS基礎知識 · 一般概念" : s.cat), title.h, el("p", "ex-full", s.full));
  hl.append(ttl);
  const sum = el("p", "ex-sum", s.summary);
  const links = el("div", "ex-hero-links");
  if (s.doc) {
    const d = el("a", "button", "AWS 公式ドキュメント ↗");
    d.href = s.doc;
    d.target = "_blank";
    d.rel = "noopener noreferrer";
    links.append(d);
  }
  const done = el("button", "button ghost ex-done-btn");
  done.type = "button";
  const paintDone = () => {
    const on = memo.isDone(s.id);
    done.textContent = on ? "✓ 学習済み" : "学習済みにする";
    done.setAttribute("aria-pressed", String(on));
  };
  paintDone();
  done.addEventListener("click", () => {
    memo.toggleDone(s.id);
    paintDone();
  });
  // 読み終えてから押すボタンなので、ページの一番下に置く
  const doneRow = el("div", "ex-hero-links ex-done-end");
  doneRow.append(done);
  const learningLink = el("a", "ex-learning-position", `推奨学習順 ${idx+1}/${LEARNING_ORDER.length} · ${learningStage?.title || ""} →`);
  learningLink.href = "#services/learning";
  hero.append(hl, sum, learningLink, ...(links.childElementCount ? [links] : []));
  // セクションの切り替えタブ(スクロール位置と連動してスライド)
  const tabs = el("nav", "ex-tabs");
  tabs.setAttribute("aria-label", "このページの内容");
  const pats = patternsOf(s.id);
  const groups = groupsOf(s.id);
  const comps = compsOf(s.id);
  const exts = extOf(s.id);
  const secs = s.foundation ? [["about", "解説"], ["memo", "メモ"]] : [["about", "解説"], ...(kindItems(s).length ? [["kinds", "種類・発展形"]] : []), ...(groups.length || comps.length || exts.length ? [["similar", "類似・関連サービス"]] : []), ["links", "連携"], ["design", "設計パターン"], ["memo", "メモ"]];
  secs.forEach(([k, t]) => {
    const a = el("a", "ex-tab", t);
    a.href = `#sec-${k}`;
    a.dataset.k = k;
    tabs.append(a);
  });
  let cur = "about";
  const tabSlide = slider(tabs, ".ex-tab", (a) => a.dataset.k === cur);
  // タブのクリック: 選択を即座に確定し、スクロールが終わるまでスクロール連動を止める(途中のセクションで選択が揺れない)
  let lock = null; // { k, until }
  let picked = null; // クリックで選んだセクション(ページ末尾で基準線まで上がれない短いセクション用)
  // 基準線 = 固定表示されたタブの下端。タブがまだ固定位置に来ていない(ページ上部)ときも、固定後の位置で計算する
  const tabLine = () => {
    const top = parseFloat(getComputedStyle(tabs).top) || 0;
    return Math.max(top, 0) + tabs.offsetHeight + 16;
  };
  tabs.addEventListener("click", (e) => {
    const a = e.target.closest(".ex-tab");
    if (!a) return;
    e.preventDefault();
    const k = a.dataset.k;
    const target = document.getElementById(`sec-${k}`);
    if (!target) return;
    cur = k;
    tabSlide();
    // 見出しがタブの下にちょうど来る位置へ(固定ヘッダーとタブの高さは画面幅で変わるため毎回計算)
    const y = window.scrollY + target.getBoundingClientRect().top - (tabLine() - 4);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    lock = { k, until: performance.now() + (smooth ? 1500 : 100) };
    picked = k;
    window.scrollTo({ top: Math.max(0, Math.min(y, max)), behavior: smooth ? "smooth" : "auto" });
  });

  // 1. アニメーション
  const secA = el("div", "ex-link-anim"); // 「連携」の先頭に置く
  secA.append(el("h3", "ex-link-h", "アニメーションで見る"));
  const anims = animsFor(s);
  const pick = el("div", "ex-anims");
  pick.setAttribute("role", "tablist");
  let curAnim = anims[0]?.key;
  anims.forEach((a) => {
    const b = el("button", "ex-anim", a.label);
    b.type = "button";
    b.dataset.k = a.key;
    pick.append(b);
  });
  const animSlide = slider(pick, ".ex-anim", (b) => b.dataset.k === curAnim);
  const stage = el("div", "ex-player");
  const animNote = el("p", "muted ex-anim-note");
  const animBox = animFold([pick, stage, animNote], { onOpen: () => loadAnim(curAnim, true), onClose: () => player?.pause() });
  secA.append(anims.length ? animBox.box : el("p", "muted", "このサービスの連携アニメーションはまだありません。"));
  function loadAnim(k, auto, focus) {
    const a = anims.find((x) => x.key === k);
    if (!a) return;
    curAnim = k;
    if (auto) patPlayer?.pause();
    pick.querySelectorAll(".ex-anim").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.k === k)));
    animSlide();
    if (!player) player = new ArchPlayer(stage, { autoView: true, kinds: EDGE_KIND, meta: apMeta, onNode: (id) => id !== s.id && byId.has(id) && (location.hash = `services/${id}`) });
    const arch = a.arch ? a.scene(focus) : toArch(a.scene());
    const fr = focus && relsOf(s.id).find((r) => r.id === focus);
    // 選んだ連携先は、図の字幕に関連する理由を出し、選択状態で目立たせる
    if (fr) arch.caption = [`${s.name} と ${byId.get(focus).name}`, linkReason(s.id, focus) || fr.label];
    player.load(arch, { autoplay: auto });
    if (fr) player.pick(focus);
    if (a.reviewed) {
      const r = a.reviewed;
      animNote.textContent = "";
      const box = el("span", "ap-reviewed");
      box.append(el("b", "", `✓ 公式ドキュメントと照合済み(${r.reviewed})`), el("span", "", r.objective || ""));
      (r.sources || []).forEach((src) => {
        const l = el("a", "", `${src.title} ↗`);
        l.href = src.url;
        l.target = "_blank";
        l.rel = "noopener noreferrer";
        box.append(l);
      });
      animNote.append(box);
      return;
    }
    animNote.textContent = a.ref
      ? "連携データから自動で並べた図です。1 つ 1 つの連携は公式資料と照合していますが、線は関連があることだけを表し、通信の向き・経路・順序は表しません。通信の流れは「✓ 仕組み」や「通信:」の教材で確認してください。"
      : a.key === "auto"
      ? "利用者側から奥へ、連携を一連の流れとして再生します。つなぐ前に必要な設定は「＋」のチップで、IAM・KMS・監視などはあとから追加する機能として登場します。ノードをタップするとそのサービスの解説へ移動します。"
      : a.arch ? "【簡略モデル】実際の通信の順番どおりに、送信元から宛先へパケットが移動します。ステップで 1 つずつ進められ、ノードを押すと役割を確認できます。"
      : (a.scene().rule || "");
    if (!a.ref && a.key !== "auto") animNote.append(sceneCheck(a.key.replace(/^arch-/, "")));
  }
  pick.addEventListener("click", (e) => {
    const b = e.target.closest(".ex-anim");
    if (b) loadAnim(b.dataset.k, true);
  });

  // 2. 解説
  const secB = section("about", "サービスの解説", "OVERVIEW");
  const grid2 = el("div", "ex-about kf-page");
  // 概要(s.summary)はサービス名の下に出しているため、ここでは繰り返さない
  if (s.notice) {
    const notice = el("div", "ex-box wide");
    notice.append(el("h3", "", "最新仕様・提供状況の注意"), ...textBlocks(s.notice[0]));
    const a = el("a", "cmp-ref", "公式ドキュメント ↗");
    a.href = s.notice[1];
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    notice.append(a);
    grid2.append(notice);
  }
  const beginner = el("div", "ex-box wide ex-beginner");
  beginner.append(el("h3", "", "初学者向け：イメージで理解する"), el("p", "ex-beginner-example", s.example), el("p", "muted ex-beginner-note", "イメージをつかむための比喩・利用例です。正確な仕様や制限はサービス名の下の説明・公式資料を確認してください。"));
  grid2.append(beginner);
  if (s.id === "cloud-basics") grid2.append(serviceModels());
  grid2.append(...conceptFigures(s.id));
  if (s.foundation) {
    if (["region","az","resource-scope","subnet","multi-az"].includes(s.id)) {
      const illustration = el("div", "ex-box wide ex-foundation-illustration");
      illustration.append(el("h3", "", "構成イメージ：リージョンとAZ、VPC、サブネット"));
      const region = el("div", "ex-geo-region");
      region.append(el("strong", "", "リージョン（例：東京）"));
      const azs = el("div", "ex-geo-azs");
      for (const name of ["AZ A", "AZ B"]) {
        const zone = el("div", "ex-geo-az");
        zone.append(el("b", "", name), el("span", "ex-geo-subnet", "同じVPCのサブネット ①"), el("span", "ex-geo-subnet", "同じVPCのサブネット ②"));
        azs.append(zone);
      }
      region.append(el("span", "ex-geo-vpc", "1つのVPCが複数AZにまたがる（青い区画）"), azs); illustration.append(region, el("p", "muted", "簡略図：AZはVPCに属する設備ではなく、VPCが複数AZにまたがります。各サブネットは1つのAZに配置されます。図は2つのAZを抜粋。"));
      grid2.append(illustration);
    }
    const related = el("div", "ex-box wide");
    related.append(el("h3", "", "次に理解したい関連項目"));
    const row = el("div", "ex-foundation-links");
    for (const id of s.related) {
      const other = byId.get(id);
      if (!other) continue;
      const a = el("a", "button ghost", other.name + " →");
      a.href = "#services/"+id; row.append(a);
    }
    related.append(row); grid2.append(related);
  }
  // 現場での使われ方: なぜ必要か・実際の運用での使われ方・運用の注意(data/practice)
  const pr = PRACTICE[s.id];
  if (pr) {
    const b = el("div", "ex-box wide ex-practice");
    b.append(el("h3", "", "なぜ必要か"), ...textBlocks(pr.need));
    b.append(el("h3", "", "現場での使われ方"));
    const ul = el("ul", "ex-scenes");
    pr.scenes.forEach((x) => { const li = el("li"); li.append(el("b", "", x.who), el("p", "", x.how)); ul.append(li); });
    b.append(ul, el("h3", "", "運用で気をつけること"), ...textBlocks(pr.ops), el("p", "ex-practice-note", "学習用に一般的な利用例をまとめたものです。仕様や料金は公式ドキュメントで確認してください。"));
    grid2.append(b);
  }
  // 目的・使いどころは画面に出さない(データは検索・一覧の説明・問題作成で使う)
  if (s.tip) {
    const b = el("div", "ex-box tip wide");
    const pts = pointsOf(s.id);
    b.append(el("h3", "", "試験・設計のポイント"), pts ? termList(pts.map(([term, text]) => ({ term, text }))) : "", ...(pts ? [] : textBlocks(s.tip)));
    grid2.append(b);
  }
  if (s.cues) {
    const b = el("div", "ex-box");
    const w = el("div", "ex-words");
    s.cues.words.forEach((x) => w.append(el("span", "ex-word", x)));
    b.append(el("h3", "", "問題文にこの言葉が出たら"), w);
    grid2.append(b);
    if (s.cues.not) {
      const n = el("div", "ex-box warn");
      n.append(el("h3", "", "選ばないとき"), ...textBlocks(s.cues.not));
      grid2.append(n);
    }
  }
  secB.append(grid2);

  // 2-2. 主な機能と種類・発展形(例: EBS のボリュームタイプ)
  let secK = null;
  const kinds = kindItems(s);
  if (kinds.length) {
    secK = section("kinds", `種類・発展形・関連機能(${kinds.length})`, "VARIANTS");
    const order = ["主要", "種類", "機能", "発展"];
    const label = { 主要: "主な機能 · まず押さえる基本", 種類: "種類 · 同じサービス内の選択肢", 機能: "機能 · 押さえておく関連機能", 発展: "発展形 · 上位版・派生サービス" };
    const wrapK = el("div", "kind-groups");
    order.forEach((k) => {
      const items = kinds.filter((v) => v[1] === k);
      if (!items.length) return;
      const g = el("div", `kind-group k-${k}`);
      g.append(el("h3", "", label[k]));
      const ul = el("div", "kind-list");
      items.forEach((v) => {
        const it = el("button", "kind-item");
        it.type = "button";
        it.setAttribute("aria-haspopup", "dialog");
        it.append(el("b", "", v[0]), ...(v[2] ? [el("p", "", plainMarks(v[2]))] : []), ...(v[6]?.length || k === "主要" ? [el("p", "kind-excerpt", plainMarks(v[3]))] : []), el("span", "kind-more", v[6]?.length || k === "主要" ? "詳しく(図解・違い) ›" : "詳しく ›"));
        it.addEventListener("click", () => openKind(s, kinds.indexOf(v)));
        ul.append(it);
      });
      g.append(ul);
      wrapK.append(g);
    });
    secK.append(wrapK, el("p", "muted ex-anim-note", "カードをクリック(タップ)すると詳しい解説を表示します。上限値や提供状況は変わることがあります。公式ドキュメントで最新の内容を確認してください。"));
  }

  // 2-3. 類似サービスとの違い(用途ごと)
  let secS = null;
  if (groups.length || comps.length || exts.length) {
    secS = section("similar", "類似機能・関連サービスの使い分け", "COMPARE");
    secS.append(el("p", "muted", "同じ要求に対する選択肢と、組み合わせて使う役割・実装手段を分けて表示します。用途別グループには補完関係も含まれます。"));
    for (const [relation, title] of [
      ["alternative", "類似・代替機能（要件に応じた選択肢）"],
      ["implementation", "実装手段（組み合わせて使用）"],
      ["role", "関連サービス（役割・対象・工程の違い）"],
    ]) {
      const entries = comps.filter((c) => c.relation === relation);
      if (!entries.length) continue;
      const b = el("div", "ex-box wide");
      b.append(el("h3", "", title));
      entries.forEach((c) => {
        const other = byId.get(c.a === s.id ? c.b : c.a);
        if (!other) return;
        const pair = [byId.get(c.a), byId.get(c.b)];
        const row = el("div", "ex-cmp");
        const a = el("a", "ex-rel-name");
        a.href = `#services/${other.id}`;
        const pairTitle = c.feature
          ? (s.id === c.a ? `${s.name} vs ${other.name} — ${c.feature}` : `${s.name} — ${c.feature} vs ${other.name}`)
          : `${s.name} vs ${other.name}`;
        a.append(glyph(other), el("b", "", pairTitle));
        row.append(a);
        if (other.notice && /受付を終了|サポート終了/.test(other.notice[0])) {
          row.append(el("p", "muted ex-anim-note", other.notice[0]));
        }
        if (c.same || c.diff) {
          // 補充分の比較: 共通点・違い・選び方
          const dl = el("dl", "ex-cmp-dl");
          for (const [k2, t] of [["same", "共通点"], ["diff", "違い"], ["choose", relation === "alternative" ? "選び方" : "使い分け・組み合わせ方"]]) if (c[k2]) {
            const dd = el("dd");
            dd.append(bulletList(c[k2], compareBullets(c[k2], pair, k2)));
            const dt = el("dt");
            // 長い見出しは「・」の後ろで 2 行にする
            t.split(/(?<=・)/).forEach((x, i) => dt.append(...(i ? [el("br")] : []), x));
            dl.append(dt, dd);
          }
          row.append(dl);
        } else row.append(bulletList(c.text, compareBullets(c.text, pair, "text")));
        if (c.ref) {
          const ref = el("a", "cmp-ref", "公式ドキュメント ↗");
          ref.href = c.ref;
          ref.target = "_blank";
          ref.rel = "noopener noreferrer";
          row.append(ref);
        }
        b.append(row);
      });
      secS.append(b);
    }
    groups.forEach((g) => secS.append(compareBlock(g, s.id, true)));
    if (exts.length) {
      const b = el("div", "ex-box wide");
      b.append(el("h3", "", "AWS 以外の類似・関連技術（他社クラウド・OSS）"));
      exts.forEach(([name, vendor, text]) => {
        const row = el("div", "ex-cmp ex-cmp-ext");
        const h = el("p", "ex-ext-h");
        h.append(el("b", "", name), el("span", "muted", ` · ${vendor}`));
        row.append(h, bulletList(text, sentences(text).map((t) => ({ term: "", text: t }))));
        b.append(row);
      });
      b.append(el("p", "muted ex-anim-note", "AWS 以外の技術には代替製品のほか、基盤 OSS・規格・実装ツールも含まれます。すべてが代替できるわけではありません。機能や提供形態は各社の情報を確認してください。"));
      secS.append(b);
    }
  }

  // 3. 連携
  const rels = relsOf(s.id);
  const secC = section("links", `他サービスとの連携(${rels.length} 件)`, "CONNECTIONS");
  const rl = el("div", "ex-rels");
  rels.forEach((r) => {
    const o = byId.get(r.id);
    const c = el("article", `ex-rel c-${o.color}${r.detail ? " rich" : ""}`);
    const top = el("div", "ex-rel-top");
    const nm = el("a", "ex-rel-name");
    nm.href = `#services/${o.id}`;
    nm.append(glyph(o), el("b", "", o.name));
    const dir = el("span", "ex-dir", r.dir === "in" ? `${o.name} → ${s.name}` : `${s.name} → ${o.name}`);
    top.append(nm, dir);
    c.append(top, el("p", "ex-rel-label", r.label));
    const why = linkReason(s.id, r.id);
    if (why) {
      const w = el("p", "ex-rel-why");
      // つながずに使い分ける組み合わせ(比較)は、見出しを変える
      const versus = /(選ぶ|選び分ける|役割を見分ける|違うことを知る)ため。$/.test(why);
      w.append(el("b", "", versus ? "関連する理由" : "なぜつなぐ？"), el("span", "", why));
      c.append(w);
    }
    if (r.detail) {
      const dl = el("dl", "ex-rel-dl");
      for (const [k2, t] of [["how", "つながり方"], ["need", "必要な設定・権限"], ["exam", "試験の視点"]]) {
        if (!r.detail[k2]) continue;
        dl.append(el("dt", "", t), el("dd", "", r.detail[k2]));
      }
      c.append(dl);
      if (r.detail.p?.length) {
        const pr = el("div", "pt-tags");
        r.detail.p.forEach((pid) => {
          const a = el("a", "pt-tag", pid);
          a.href = `#services/pattern:${pid}`;
          a.title = PATTERNS.find((x) => x.id === pid)?.t || pid;
          pr.append(a);
        });
        c.append(pr);
      }
    }
    // 自動で並べた連携は順序を持たないため、通信としては再生せず関連図を開く。図にはこの連携先を必ず入れる
    const play = el("button", "ex-play", "▦ 関連図で見る");
    play.type = "button";
    play.setAttribute("aria-label", `${o.name} を関連図で見る`);
    play.addEventListener("click", () => {
      animBox.show();
      loadAnim("auto", false, r.id);
      secA.style.scrollMarginTop = `${tabLine()}px`;
      secA.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    c.append(play);
    rl.append(c);
  });
  secC.append(secA, el("h3", "ex-link-h", "つながるサービスと理由"), rl);

  // 4. 設計パターン(SAP 正解構成図から整理した既習パターン)
  const secD = section("design", `SAP 設計パターン(${pats.length} 件)`, "DESIGN PATTERNS");
  const dz = el("div", "pt-list");
  // アニメーションは選んだパターンのカードの中(説明の下)に出す。再生枠は 1 つを使い回す。
  // 最初は閉じておき、ボタンで開閉する
  const patStage = el("div", "ex-player");
  const patBtns = new Map();
  let openPat = null;
  const paintPat = () => patBtns.forEach((b, id) => {
    b.textContent = id === openPat ? "✕ アニメーションを閉じる" : "▶ この流れを再生";
    b.setAttribute("aria-expanded", String(id === openPat));
  });
  function togglePattern(p) {
    if (openPat === p.id) {
      patPlayer?.destroy();
      patPlayer = null;
      patStage.remove();
      openPat = null;
      return paintPat();
    }
    openPat = p.id;
    const btn = patBtns.get(p.id);
    const before = btn.getBoundingClientRect().top;
    btn.closest(".pt-item").append(patStage);
    paintPat();
    if (!patPlayer) patPlayer = new ArchPlayer(patStage, { kinds: EDGE_KIND, meta: apMeta, onNode: (id) => id !== s.id && byId.has(id) && (location.hash = `services/${id}`) });
    player?.pause();
    patPlayer.load(toArch(patternScene(p, metaOf)), { autoplay: true });
    // 上のカードから枠が移っても、押したボタンの位置を画面内で動かさない
    window.scrollBy({ top: btn.getBoundingClientRect().top - before, behavior: "instant" });
    patStage.style.scrollMarginTop = `${tabLine()}px`; // 固定タブの下に隠さない
    patStage.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }
  pats.forEach((p) => {
    const c = el("article", "panel pt-item");
    const top = el("div", "pt-card-top");
    const ttl = el("a", "pt-title");
    ttl.href = `#services/pattern:${p.id}`;
    ttl.append(el("b", "pt-id", p.id), el("span", "", p.t));
    top.append(ttl, el("span", "muted", p.f));
    const play = el("button", "ex-play", "▶ この流れを再生");
    play.type = "button";
    play.setAttribute("aria-expanded", "false");
    patBtns.set(p.id, play);
    play.addEventListener("click", () => togglePattern(p));
    c.append(top, chain(p), patternFacts(p), sceneCheck(p.id), play);
    dz.append(c);
  });
  if (!pats.length) dz.append(el("p", "muted", "このサービスが主役になる SAP 設計パターンはまだありません。上の「連携」の組み合わせから学べます。"));
  secD.append(dz);

  // 6. メモ(旧・学習ノート)
  const secM = section("memo", "自分のメモ", "MY NOTES");
  {
    const ta = el("textarea", "memo-text");
    ta.value = memo.get(s.id);
    ta.placeholder = "覚えたいこと、間違えた理由、試験での見分け方など。ログイン中はアカウントに同期されます。";
    ta.setAttribute("aria-label", `${s.name} のメモ`);
    const st = el("p", "muted memo-status");
    st.setAttribute("role", "status");
    ta.addEventListener("input", () => {
      memo.set(s.id, ta.value);
      st.textContent = memo.stored() ? "端末に保存しました。同期状態は画面上部を確認してください。" : "このタブ内にだけ保持しています(ブラウザに保存できません)";
    });
    secM.append(ta, st);
  }

  // 教材情報(信頼性パネル): 教材ID・検証ステータス・提供範囲・公式出典・誤りの報告
  const trust = trustPanel(s);

  // 前後のサービス
  // 前後の項目への移動(ページの上と下に同じものを置く)
  const pn = el("nav", "ex-pn");
  pn.setAttribute("aria-label", "前後の項目(ページの下)");
  for (const [o, t] of [[byId.get(LEARNING_ORDER[idx - 1]), "←"], [byId.get(LEARNING_ORDER[idx + 1]), "→"]]) {
    if (!o) { pn.append(el("span")); continue; }
    const a = el("a", "ex-pn-a");
    a.href = `#services/${o.id}`;
    a.append(el("small", "", t === "←" ? "推奨順：前の項目" : "推奨順：次の項目"), el("b", "", `${t === "←" ? "← " : ""}${o.name}${t === "→" ? " →" : ""}`));
    pn.append(a);
  }
  const pnTop = pn.cloneNode(true);
  pnTop.classList.add("ex-pn-top");
  pnTop.setAttribute("aria-label", "前後の項目(ページの上)");
  detail.replaceChildren(...(s.foundation ? [back, pnTop, hero, tabs, secB, secM, trust, pn, doneRow] : [back, pnTop, hero, tabs, secB, secK, secS, secC, secD, secM, trust, pn, doneRow]).filter(Boolean));
  detail.classList.remove("enter");
  void detail.offsetWidth;
  detail.classList.add("enter");
  requestAnimationFrame(() => tabSlide(true));
  // スクロールに合わせてタブの選択を移動。
  // ・基準線(タブの下端)より上に見出しが来た最後のセクションを選ぶ(速くスクロールしても、その時点の位置から必ず決まる)
  // ・ページの最下部に達したら最後のセクションを選ぶ(短いセクションでも選ばれる)
  // ・タブのクリックで動いている間は、到着するまで選択を固定する(利用者がホイール等で操作したら解除)
  const secEls = (s.foundation ? [secB, secM] : [secB, secK, secS, secC, secD, secM]).filter(Boolean);
  const activeByScroll = () => {
    const doc = document.documentElement;
    if (window.scrollY + window.innerHeight >= doc.scrollHeight - 4) return secEls[secEls.length - 1].dataset.sec;
    const line = tabLine();
    let k = secEls[0].dataset.sec;
    for (const x of secEls) {
      if (x.getBoundingClientRect().top <= line) k = x.dataset.sec;
      else break;
    }
    return k;
  };
  let raf = 0;
  const sync = () => {
    raf = 0;
    if (host.hidden || detail.hidden || !tabs.isConnected) return;
    if (lock) {
      if (performance.now() < lock.until) return;
      lock = null;
    }
    let k = activeByScroll();
    // クリックで選んだセクションが画面内に見えている間は、その選択を保つ
    if (picked) {
      const r = document.getElementById(`sec-${picked}`)?.getBoundingClientRect();
      if (r && r.top >= 0 && r.top < window.innerHeight - 40) k = picked;
      else picked = null;
    }
    if (k !== cur) {
      cur = k;
      tabSlide();
    }
  };
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(sync); };
  const onEnd = () => { lock = null; onScroll(); };
  const onUser = (e) => {
    if (e.type === "keydown" && e.target.closest?.("input, textarea, select")) return;
    picked = null;
    if (lock) { lock = null; onScroll(); }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("scrollend", onEnd);
  window.addEventListener("resize", onScroll);
  for (const ev of ["wheel", "touchstart", "keydown"]) window.addEventListener(ev, onUser, { passive: true });
  detail._spy?.disconnect();
  detail._spy = {
    disconnect() {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onEnd);
      window.removeEventListener("resize", onScroll);
      for (const ev of ["wheel", "touchstart", "keydown"]) window.removeEventListener(ev, onUser);
      cancelAnimationFrame(raf);
    },
  };
  window.scrollTo({ top: 0, behavior: "instant" });
  document.title = `${s.name} | サービス図鑑 | AWS Architecture Academy`;
  $("page-label").textContent = `サービス図鑑 / ${s.name}`;
}

// シナリオ・設計パターンのページのアニメーション。開いたときに読み込んで再生する
function pagePlayer(stage, arch, canOpen) {
  return animFold([stage], {
    onOpen: () => {
      if (!player) player = new ArchPlayer(stage, { meta: apMeta, onNode: (id) => canOpen(id) && (location.hash = `services/${id}`) });
      player.load(arch(), { autoplay: true });
    },
    onClose: () => player?.pause(),
  }).box;
}
function openScene(sc) {
  dropPlayers();
  view.hidden = true;
  detail.hidden = false;
  const back = el("a", "ex-back", "← 連携シナリオの一覧へ");
  back.href = "#services";
  back.addEventListener("click", () => { mode = "scenes"; store.set("aaa.ex.mode", mode); });
  const hero = el("header", "ex-hero c-blue");
  const t = el("div");
  t.append(el("p", "eyebrow", "連携シナリオ"), el("h1", "", sc.title), el("p", "ex-sum", sc.objective || ""));
  hero.append(t);
  const stage = el("div", "ex-player");
  const svcs = [...new Set(sc.nodes.map((n) => n.svc).filter((x) => x && byId.has(x)))];
  const row = el("div", "ex-scene-links");
  row.append(el("span", "muted", "登場するサービス:"));
  svcs.forEach((id) => {
    const a = el("a", "ex-rel-name");
    a.href = `#services/${id}`;
    a.append(glyph(byId.get(id)), el("b", "", byId.get(id).name));
    row.append(a);
  });
  const note = el("div", "ex-box tip");
  note.append(el("h3", "", "この構成を選ぶ場面"), el("p", "", sc.rule || ""), el("p", "muted", sc.note || ""));
  detail.replaceChildren(back, hero, pagePlayer(stage, () => toArch(sc), (id) => byId.has(id)), row, note);
  detail.classList.remove("enter");
  void detail.offsetWidth;
  detail.classList.add("enter");
  store.set("aaa.resume.scene", sc.id);
  window.scrollTo({ top: 0, behavior: "instant" });
}

function openPattern(p) {
  dropPlayers();
  view.hidden = true;
  detail.hidden = false;
  detail._spy?.disconnect();
  const i = PATTERNS.indexOf(p);
  const back = el("a", "ex-back", "← 設計パターンの一覧へ");
  back.href = "#services";
  back.addEventListener("click", () => { mode = "patterns"; store.set("aaa.ex.mode", mode); });
  const hero = el("header", "ex-hero c-violet");
  const t = el("div");
  t.append(el("p", "eyebrow", `SAP 設計パターン · ${p.f}`), el("h1", "", `${p.id} ${p.t}`), el("p", "ex-sum", p.why));
  hero.append(t);
  const stage = el("div", "ex-player");
  const steps = el("ol", "pt-steps");
  p.s.forEach(([a, b, label, nar]) => {
    const li = el("li");
    li.append(el("b", "", `${p.n[a][1]} → ${p.n[b][1]}`), el("span", "", `${label}${nar ? " — " + nar : ""}`));
    steps.append(li);
  });
  const flowBox = el("div", "ex-box wide");
  flowBox.append(el("h3", "", "接続の流れと理由"), steps);
  const svcs = [...new Set(p.n.map(([id]) => id).filter((x) => byId.has(x) && !["user", "onprem", "internet"].includes(x)))];
  const row = el("div", "ex-scene-links");
  row.append(el("span", "muted", "登場するサービス:"));
  svcs.forEach((id) => {
    const a = el("a", "ex-rel-name");
    a.href = `#services/${id}`;
    a.append(glyph(byId.get(id)), el("b", "", byId.get(id).name));
    row.append(a);
  });
  const extra = [];
  const pbs = buildsFor([p.id]);
  if (pbs.length) {
    const b = el("div", "ex-box wide");
    b.append(el("h3", "", "このパターンの構築問題"));
    const ul = el("div", "ex-pbs");
    pbs.forEach((pb) => {
      const a = el("a", "ex-pb", `${pb.mode === "fix" ? "障害対応" : "構築"} · ${pb.title} →`);
      a.href = `#build/${pb.id}`;
      ul.append(a);
    });
    b.append(ul);
    extra.push(b);
  }
  const note = el("p", "study-notice", "ユーザー提供の学習マスター(正解構成図 90 枚・演習 70 問)から整理した学習用の要約です。構成図の記載と現行の AWS 仕様は別物です。提供状況・料金・制約は公式ドキュメントで確認してください。");
  const pn = el("nav", "ex-pn");
  for (const [o, lab] of [[PATTERNS[i - 1], "前のパターン"], [PATTERNS[i + 1], "次のパターン"]]) {
    if (!o) { pn.append(el("span")); continue; }
    const a = el("a", "ex-pn-a");
    a.href = `#services/pattern:${o.id}`;
    a.append(el("small", "", lab), el("b", "", `${o.id} ${o.t}`));
    pn.append(a);
  }
  detail.replaceChildren(back, hero, pagePlayer(stage, () => toArch(patternScene(p, metaOf)), (id) => byId.has(id) && !["user", "onprem", "internet"].includes(id)), sceneCheck(p.id), row, flowBox, patternFacts(p, { full: true }), ...extra, note, pn);
  detail.classList.remove("enter");
  void detail.offsetWidth;
  detail.classList.add("enter");
  window.scrollTo({ top: 0, behavior: "instant" });
  document.title = `${p.id} ${p.t} | 設計パターン | AWS Architecture Academy`;
  $("page-label").textContent = `サービス図鑑 / ${p.id} ${p.t}`;
}

function route(id) {
  if (!id) {
    dropPlayers();
    detail._spy?.disconnect();
    detail.hidden = true;
    view.hidden = false;
    renderList();
    requestAnimationFrame(() => { modeSlide(true); catSlide(true); });
    return;
  }
  if (id === "learning") {
    mode = "learning";
    store.set("aaa.ex.mode", mode);
    route("");
    $("page-label").textContent = "サービス図鑑 / 推奨学習順";
    return;
  }
  if (id.startsWith("term:")) {
    // 用語集を開いて、その用語の解説を表示する
    mode = "terms";
    route("");
    if (termById.has(id.slice(5))) openTerm(id.slice(5));
    return;
  }
  if (id.startsWith("compare:")) {
    const g = COMPARE.find((x) => x.id === id.slice(8));
    if (g) return openCompare(g);
  }
  if (id.startsWith("pattern:")) {
    const p = PATTERNS.find((x) => x.id === id.slice(8));
    if (p) return openPattern(p);
  }
  if (id.startsWith("scene:")) {
    const sc = scenes.find((x) => x.id === id.slice(6));
    if (sc) return openScene(sc);
    if (!scenesReady) return; // 読み込み中。終わると load() がもう一度 route を呼ぶ
  }
  const s = byId.get(id);
  if (s) openDetail(s);
  else location.hash = "services";
}
const NONE = Symbol("none");
let lastId = NONE;
const autoSidebar = (collapse) => window.dispatchEvent(new CustomEvent("sidebar-auto", { detail: { collapse } }));
window.addEventListener("route-change", (e) => {
  const { page, id } = e.detail;
  if (page !== "services") {
    player?.pause();
    patPlayer?.pause();
    lastId = NONE;
    autoSidebar(false);
    return;
  }
  // 解説ページ(サービス・設計パターン・比較・シナリオ)ではサイドバーを閉じ、一覧では開く
  autoSidebar(!!id && id !== "learning");
  if (id === lastId) return;
  lastId = id;
  route(id);
});

async function load() {
  try {
    const r = await fetch("data/scenes.json");
    const d = await r.json();
    scenes = d.scenes.map(normalizeScene);
  } catch {
    scenes = [];
  }
  scenesReady = true;
  renderScenes();
  window.dispatchEvent(new CustomEvent("scenes-ready", { detail: scenes }));
  if (location.hash.startsWith("#services")) {
    const id = location.hash.split("/")[1];
    lastId = id;
    route(id);
  }
}
renderList();
detail.hidden = true;
load();
export { scenes };

// 種類・発展形・関連機能の詳しい解説(画面の前面に表示するダイアログ)
const KIND_LABEL = { 種類: "種類", 機能: "関連機能", 発展: "発展形", 主要: "主な機能" };
// 解説文の強調記法: ==重要== は黄色のマーカー、!!注意!! はひっかけ・制限の赤下線(data/variants.js 参照)
function plainMarks(t = "") { return t.replace(/==([^=]+?)==|!!([^!]+?)!!/g, "$1$2"); }
function richMarks(tag, t = "") {
  const p = el(tag, "");
  t.split(/(==[^=]+?==|!![^!]+?!!)/).forEach((part) => {
    if (!part) return;
    if (part.startsWith("==") && part.endsWith("==") && part.length > 4) p.append(el("mark", "kmark", part.slice(2, -2)));
    else if (part.startsWith("!!") && part.endsWith("!!") && part.length > 4) p.append(el("strong", "kwarn", part.slice(2, -2)));
    else p.append(part);
  });
  return p;
}
// 解説の文章を、見て分かる形の部品にする(分け方は text-lists.js)。続けて出る同じ種類の行は 1 つの表・箇条書きにまとめる
//   pair: 問題文の言葉 → 選ぶもの / vs: 名前 | 説明 の対比 / if: 条件 なら → 選ぶもの / warn・text: 箇条書き
function textBlocks(t, compare = false) {
  const list = textRows(t, compare);
  if (list.length === 1 && list[0].t === "text") return [richMarks("p", t)];
  const out = [];
  let now = "", box = null;
  const start = (kind, tag, cls, head) => {
    if (now === kind) return;
    now = kind;
    box = el(tag, cls);
    if (head) {
      const h = el("div", "tx-row tx-head");
      h.append(...head.map((x) => el("span", "", x)));
      box.append(h);
    }
    out.push(box);
  };
  const row = (a, b) => {
    const r = el("div", "tx-row");
    r.append(a, b);
    box.append(r);
  };
  list.forEach((x) => {
    if (x.t === "pair") {
      start("pair", "div", "tx tx-pair", ["問題文の言葉", "選ぶもの"]);
      const cues = el("div", "tx-cues");
      cues.append(...x.cues.map((c) => richMarks("span", c)));
      const ans = richMarks("div", x.ans);
      ans.className = "tx-ans";
      row(cues, ans);
    } else if (x.rows) {
      if (x.t === "vs") now = ""; // 対比は文ごとに別の表にする
      start(x.t, "div", `tx tx-${x.t}`);
      x.rows.forEach(([a, b]) => {
        const name = richMarks("div", a);
        name.className = "tx-name";
        if (x.t === "if") name.append(el("small", "", " なら"));
        const text = richMarks("div", b);
        text.className = x.t === "if" ? "tx-ans" : "tx-text";
        row(name, text);
      });
    } else {
      start("list", "ul", "kind-points");
      const li = richMarks("li", x.text);
      if (x.t === "warn") li.className = "is-warn";
      box.append(li);
    }
  });
  return out;
}
// 背景(ダイアログの枠の外)を 1 回押しただけで閉じる。click は Safari で 1 回目のタップが届かないことがあるため、
// 押した位置と離した位置がどちらも枠の外のとき、指・マウスを離した時点で閉じる。
function lightDismiss(d) {
  d.setAttribute("closedby", "any"); // 対応ブラウザでは標準の「外側で閉じる」も有効にする
  const outside = (e) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let downOut = false;
  d.addEventListener("pointerdown", (e) => (downOut = e.target === d && outside(e)));
  d.addEventListener("pointerup", (e) => {
    if (downOut && e.target === d && outside(e) && d.open) d.close();
    downOut = false;
  });
  d.addEventListener("pointercancel", () => (downOut = false));
}
let kindDlg = null;
function kindDialog() {
  if (kindDlg) return kindDlg;
  const d = el("dialog", "kind-dialog");
  d.setAttribute("aria-labelledby", "kind-dlg-title");
  lightDismiss(d); // 背景を 1 回押せば閉じる
  d.addEventListener("close", () => { document.documentElement.classList.remove("kind-open"); kindDlg.ret?.focus?.({ preventScroll: true }); });
  document.body.append(d);
  return (kindDlg = d);
}
// 「種類・発展形」の欄に並べる項目。主な機能も同じ形 [名前, 区分, 一言, 詳しい説明, 使いどころ, ポイント] にそろえて先頭に置く
const kindItems = (s) => [...s.features.map((f, i) => [f, "主要", "", ...s.featureDetails[i]]), ...s.variants]; // 主な機能の一言は概要と重複するので空
// 提供終了・新規受付終了を知らせる行だけを取り出す(ほかの欄に書いてあるときは繰り返さない)
const RETIRE = /(受付|受け付け|サポート|提供|プラグイン|コンソール|連携する方式).{0,16}(終了|終え)|日に(サポート|提供|新規|終了|廃止)|終了予定|既存の利用者/;
const retireNotes = (specs, rest) => (RETIRE.test(rest) ? [] : (specs || []).filter((t) => RETIRE.test(t)));
function openKind(s, i) {
  const list = kindItems(s);
  const v = list[i];
  if (!v) return;
  const [name, kind, short, detail, use, point, specs, vs] = v;
  const d = kindDialog();
  if (!d.open) d.ret = document.activeElement;
  const box = el("div", "kind-dlg-body");
  const head = el("header", "kind-dlg-head");
  const crumb = el("p", "kind-dlg-crumb");
  crumb.append(glyph(s), el("span", "", s.name), el("span", `kind-badge k-${kind}`, KIND_LABEL[kind]));
  const title = el("h2", "", name);
  title.id = "kind-dlg-title";
  const close = el("button", "kind-dlg-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "閉じる");
  close.addEventListener("click", () => d.close());
  head.append(crumb, title, ...(short ? [el("p", "kind-dlg-lead", plainMarks(short))] : []), close);
  const legend = el("p", "kind-legend");
  [["mark", "kmark", "重要", "試験で問われる要点"], ["strong", "kwarn", "注意", "ひっかけ・制限・費用"]].forEach(([tag, cls, chip, text]) => {
    const item = el("span", "kind-legend-item");
    item.append(el(tag, cls, chip), el("span", "", text));
    legend.append(item);
  });
  const grid = el("div", "ex-about");
  const ov = el("div", "ex-box wide");
  // 概要は、分けられるものを箇条書きにし、最後に使いどころ(と提供終了の知らせ)を続ける
  const { lead, items } = overviewBullets(name, detail);
  ov.append(el("h3", "", "概要"));
  if (lead) ov.append(richMarks("p", lead));
  const notes = retireNotes(specs, detail + use + point + (vs || ""));
  const ul = el("ul", "kind-points");
  [...items, { term: "使いどころ", text: use }, ...notes.map((text) => ({ term: "提供状況", text }))].forEach(({ term, text }) => {
    const li = richMarks("li", text);
    if (term) li.prepend(el("b", "kind-term", term));
    ul.append(li);
  });
  ov.append(ul);
  const pt = el("div", "ex-box tip wide");
  pt.append(el("h3", "", "試験・設計のポイント"), ...textBlocks(point));
  grid.append(ov);
  // 図が読めなくても文章は読める
  if (kind !== "主要") kindFigures(s.id, name, VARIANT_PART[s.id]).then((figs) => ov.isConnected && ov.after(...figs)).catch(() => {});
  else featureFigures(s.id, name).then(({ figs, vs: diff }) => {
    if (!ov.isConnected) return;
    ov.after(...figs);
    if (!diff) return;
    const cf = el("div", "ex-box wide kind-vs");
    cf.append(el("h3", "", "混同しやすいもの・違い"), ...textBlocks(diff, true));
    grid.append(cf);
    if (/==|!!/.test(diff) && !legend.isConnected) head.append(legend);
  }).catch(() => {});
  grid.append(pt);
  if (vs) {
    const cf = el("div", "ex-box wide kind-vs");
    cf.append(el("h3", "", "混同しやすいもの・違い"), ...textBlocks(vs, true), ...vsFigure(s.id, name));
    grid.append(cf);
  }
  if (/==|!!/.test(detail + use + point + (vs || "") + notes.join(""))) head.append(legend);
  const foot = el("footer", "kind-dlg-foot");
  const prev = el("button", "button secondary", "‹ 前へ");
  const next = el("button", "button secondary", "次へ ›");
  [prev, next].forEach((b) => (b.type = "button"));
  const step = (d) => { let j = i + d; while (j >= 0 && j < list.length && !list[j]) j += d; return list[j] ? j : -1; };
  const pi = step(-1), ni = step(1);
  prev.disabled = pi < 0;
  next.disabled = ni < 0;
  prev.addEventListener("click", () => openKind(s, pi));
  next.addEventListener("click", () => openKind(s, ni));
  const pos = el("span", "kind-dlg-pos", `${i + 1} / ${list.length}`);
  foot.append(prev, pos, next);
  if (s.doc) {
    const a = el("a", "kind-dlg-doc", "公式ドキュメント ↗");
    a.href = s.doc;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    foot.append(a);
  }
  box.append(head, grid, foot);
  d.replaceChildren(box);
  if (!d.open) d.showModal();
  document.documentElement.classList.add("kind-open");
  box.scrollTop = 0;
  close.focus({ preventScroll: true });
}
window.addEventListener("hashchange", () => { if (kindDlg?.open) kindDlg.close(); });
