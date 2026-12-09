// AWS Architecture Academy — テーマ・ルーティング・ホーム
// ページ単位のスクリプトには ?v= を付け、公開更新のたびに index.html の script.js?v= と一緒に上げる(古いキャッシュとの混在で動かなくなるのを防ぐ)
import { SERVICES, serviceCount } from "./services.js";
import { BUILD } from "./data/build.js";
import "./practice.js?v=20261209commands";
import "./home.js?v=20261209learning";
import "./explorer.js?v=20261209commands";
import "./command-lab.js?v=20261209lookup";
import { refreshRec } from "./build.js?v=20261209lookup";
import "./academy.js?v=20261205a";
import "./memopad.js?v=20261209e";
import "./plan.js?v=20261209review2";
import "./certs.js?v=20261205a";
import "./exam-info.js?v=20261203b";
import { store } from "./storage.js";
const $ = (id) => document.getElementById(id);
// タブが裏に回っている間は CSS アニメーションを止める(style.css の html.is-hidden)
const syncHidden = () => document.documentElement.classList.toggle("is-hidden", document.hidden);
document.addEventListener("visibilitychange", syncHidden);
syncHidden();
const labels = {
  home: "ホーム・学習計画",
  services: "サービス図鑑",
  build: "構築問題",
  practice: "資格問題演習",
  "command-lab": "コマンド・ポリシー演習",
  connections: "連携を調べる",
  memo: "メモ",
  certs: "資格ガイド",
  exam: "試験の予約・受験料",
};
// 旧ページの URL は統合先へ転送
// 学習ノートは図鑑に統合: #notebook/<id> は #services/<id> へ
const MOVED = { animation: "services", favorites: "services", notebook: "services", roadmap: "home", plan: "home", progress: "practice" };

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

/* ---------- ホーム ---------- */
document.querySelectorAll("[data-service-count]").forEach((x) => (x.textContent = serviceCount));
document.querySelectorAll("[data-build-count]").forEach((x) => (x.textContent = BUILD.length));
// 構築問題の記録はアカウント同期で入れ替わるので読み直す
window.addEventListener("learning-update", refreshRec);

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
export { SERVICES };
