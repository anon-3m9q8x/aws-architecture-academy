// AWS Architecture Academy — テーマ・ルーティング・ホーム
// ページ単位のスクリプトには ?v= を付け、公開更新のたびに index.html の script.js?v= と一緒に上げる(古いキャッシュとの混在で動かなくなるのを防ぐ)
import "./academy.js?v=20261218lazy";
import "./memopad.js?v=20261218zoom";
import "./home.js?v=20261221notitle";
import "./certs.js?v=20261205a";
import "./exam-info.js?v=20261203b";
import { store } from "./storage.js";
import practiceModules from "./data/practice-modules.js?v=20261224detail";
const $ = (id) => document.getElementById(id);
// タブが裏に回っている間は CSS アニメーションを止める(style.css の html.is-hidden)
const syncHidden = () => document.documentElement.classList.toggle("is-hidden", document.hidden);
document.addEventListener("visibilitychange", syncHidden);
syncHidden();
const labels = {
  home: "ホーム",
  services: "サービス図鑑",
  build: "構築問題",
  practice: "資格問題演習",
  "command-lab": "コマンド・ポリシー演習",
  memo: "メモ",
  certs: "資格ガイド",
  exam: "試験の予約・受験料",
};
// 旧ページの URL は統合先へ転送
// 学習ノートは図鑑に統合: #notebook/<id> は #services/<id> へ
const MOVED = { animation: "services", favorites: "services", notebook: "services", roadmap: "home", plan: "home", progress: "practice", connections: "services" };

const read = store.get, save = store.set;
const uiKey = "aaa.ui.preferences.v1";
let preferences = read(uiKey, {});
if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) preferences = {};
// ダークモードは廃止。常にライト表示にし、以前保存したテーマ設定は消す。
document.documentElement.dataset.theme = "light";
if ("theme" in preferences) {
  delete preferences.theme;
  save(uiKey, preferences);
}


/* ---------- ルーティング ---------- */
let lastPage = null;
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
function route() {
  let [requested, id] = location.hash.slice(1).split("/");
  if (MOVED[requested]) {
    location.replace(`#${MOVED[requested]}${requested === "animation" && id ? `/scene:${id}` : requested === "notebook" && id ? `/${id}` : ""}`);
    return;
  }
  const page = Object.hasOwn(labels, requested) ? requested : "home";
  // ページ ID と同じハッシュによるブラウザの自動スクロールを打ち消し、先頭から表示する
  if (page !== lastPage) {
    window.scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }
  lastPage = page;
  document.body.dataset.route = page; // ページごとの表示切り替え(アカウント同期の表示はホームだけ など)
  document.querySelectorAll(".page").forEach((el) => {
    const show = el.id === page;
    if (show && el.hidden) {
      el.hidden = false;
      el.classList.remove("page-enter");
      void el.offsetWidth;
      el.classList.add("page-enter");
    } else if (!show) el.hidden = true;
  });
  document.querySelectorAll("[data-page]").forEach((el) => {
    if (el.dataset.page === page) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
  $("page-label").textContent = labels[page];
  document.title = `${labels[page]} | AWS Architecture Academy`;
  window.dispatchEvent(new CustomEvent("route-change", { detail: { page, id } }));
}
/* 資格問題演習(practice.js)は問題データが約 40MB と大きいため、起動時には読み込まない。
 * 演習のページを開いたとき(またはメニューの「資格問題演習」に触れたとき)に読み込み、読み終えたら今のページを知らせ直す。 */
let practiceLoad = null;
function loadPractice() {
  if (practiceLoad) return practiceLoad;
  const sec = $("practice");
  sec?.classList.add("is-loading");
  sec?.setAttribute("aria-busy", "true");
  // import を 1 段ずつたどって待つのを避けるため、使うモジュールを最初にまとめて先読みする(一覧は tools/build-web-data.mjs で生成)
  for (const href of practiceModules) {
    const l = document.createElement("link");
    l.rel = "modulepreload";
    l.href = href;
    document.head.append(l);
  }
  practiceLoad = import("./practice.js?v=20261224detail")
    .then(() => {
      sec?.classList.remove("is-loading");
      sec?.removeAttribute("aria-busy");
      // practice.js は読み込み後に route-change を待ち受けるので、いま演習のページなら改めて知らせる
      if (lastPage === "practice") window.dispatchEvent(new CustomEvent("route-change", { detail: { page: "practice", id: location.hash.slice(1).split("/")[1] } }));
    })
    .catch((err) => {
      practiceLoad = null;
      sec?.classList.remove("is-loading");
      sec?.removeAttribute("aria-busy");
      console.error(err);
      window.dispatchEvent(new CustomEvent("toast", { detail: "問題データを読み込めませんでした。通信状況を確認して、もう一度開いてください" }));
    });
  return practiceLoad;
}
window.addEventListener("route-change", (e) => e.detail?.page === "practice" && loadPractice());
/* サービス図鑑・構築問題・コマンド演習も、データが合わせて数 MB あるため、そのページを開いたときに読み込む(スマホでの初回表示を軽くする)。
 * 読み込み後は各モジュールが route-change を待ち受けるので、いまそのページなら改めて知らせる。 */
const LAZY = {
  services: () => import("./explorer.js?v=20261224nopurpose"),
  build: () => import("./build.js?v=20261218lazy").then((m) => window.addEventListener("learning-update", m.refreshRec)),
  "command-lab": () => import("./command-lab.js?v=20261211layout"),
};
const lazyLoad = {};
function loadPage(page) {
  if (!LAZY[page]) return;
  if (lazyLoad[page]) return lazyLoad[page];
  const sec = $(page);
  sec?.classList.add("is-loading");
  sec?.setAttribute("aria-busy", "true");
  const done = () => { sec?.classList.remove("is-loading"); sec?.removeAttribute("aria-busy"); };
  return (lazyLoad[page] = LAZY[page]()
    .then(() => {
      done();
      if (lastPage === page) window.dispatchEvent(new CustomEvent("route-change", { detail: { page, id: location.hash.slice(1).split("/")[1] } }));
    })
    .catch((err) => {
      delete lazyLoad[page];
      done();
      console.error(err);
      window.dispatchEvent(new CustomEvent("toast", { detail: "データを読み込めませんでした。通信状況を確認して、もう一度開いてください" }));
    }));
}
window.addEventListener("route-change", (e) => loadPage(e.detail?.page));
for (const type of ["pointerenter", "touchstart", "focusin"])
  document.addEventListener(type, (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    if (!a) return;
    const page = a.getAttribute("href").slice(1).split("/")[0];
    if (page === "practice") loadPractice();
    else loadPage(page);
  }, { capture: true, passive: true });
window.addEventListener("hashchange", route);
route();
// 初回表示: URL の #ページ名 と同じ id の要素へ、ブラウザが読み込み完了の直後に自動スクロールすることがある。
// 利用者が操作する前に起きたものだけを打ち消し、先頭から表示する(#services/ec2 のような詳細ページは対象外)。
{
  let touched = false;
  const mark = () => (touched = true);
  for (const ev of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(ev, mark, { once: true, passive: true });
  const reset = () => { if (!touched && window.scrollY > 0 && document.getElementById(location.hash.slice(1))) window.scrollTo({ top: 0, behavior: "instant" }); };
  const later = () => { reset(); requestAnimationFrame(reset); setTimeout(reset, 150); setTimeout(reset, 450); };
  if (document.readyState === "complete") later(); else window.addEventListener("load", later, { once: true });
}
