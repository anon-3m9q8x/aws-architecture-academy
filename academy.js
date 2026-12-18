// AWS Architecture Academy: 画面全体の操作感(ナビのスライド表示・サイドバー開閉・検索候補・通知・続きから)
import { SERVICES, byId as svcById } from "./services.js";
import { store } from "./storage.js";
import { searchClear } from "./ui.js";
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- 通知(トースト) ---------- */
const toast = el("div", "toast");
toast.setAttribute("role", "status");
toast.hidden = true;
document.body.append(toast);
let toastT = 0;
window.addEventListener("toast", (e) => {
  toast.textContent = e.detail;
  toast.hidden = false;
  toast.classList.remove("show");
  void toast.offsetWidth;
  toast.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => (toast.hidden = true), 250);
  }, 3200);
});

/* ---------- サイドバー: スライドする選択表示 ---------- */
const nav = document.querySelector(".sidebar nav");
nav.classList.add("pill-nav");
const pill = el("span", "nav-pill");
pill.setAttribute("aria-hidden", "true");
nav.prepend(pill);
function movePill(instant) {
  const a = nav.querySelector('a[aria-current="page"]');
  if (!a) {
    pill.style.opacity = "0";
    return;
  }
  nav.classList.add("pill-ready");
  if (instant || reduce()) pill.style.transition = "none";
  pill.style.transform = `translate(${a.offsetLeft}px,${a.offsetTop}px)`;
  pill.style.width = a.offsetWidth + "px";
  pill.style.height = a.offsetHeight + "px";
  pill.style.opacity = "1";
  if (instant || reduce()) {
    pill.getBoundingClientRect();
    pill.style.transition = "";
  }
  // 横スクロール(スマホ)のときは選択項目を見える位置へ
  if (nav.scrollWidth > nav.clientWidth + 2) {
    const l = a.offsetLeft - nav.scrollLeft;
    if (l < 0 || l + a.offsetWidth > nav.clientWidth)
      nav.scrollTo({ left: a.offsetLeft - nav.clientWidth / 2 + a.offsetWidth / 2, behavior: instant || reduce() ? "auto" : "smooth" });
  }
}
let firstMove = true;
window.addEventListener("route-change", () => {
  requestAnimationFrame(() => {
    movePill(firstMove);
    firstMove = false;
  });
});
window.addEventListener("resize", () => movePill(true));
requestAnimationFrame(() => movePill(true));

/* ---------- サイドバーの開閉(PC) ---------- */
const topbar = document.querySelector(".topbar");
// 上部バーの高さを CSS 変数に(固定表示のサイドバー・タブの位置に使う)
{
  const setH = () => document.documentElement.style.setProperty("--topbar-h", topbar.offsetHeight + "px");
  setH();
  new ResizeObserver(setH).observe(topbar);
}
// スクロールしたら上部バーに薄いガラスを付ける(最上部では透過)
{
  const onScroll = () => document.body.classList.toggle("page-scrolled", window.scrollY > 4);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}
// ワークスペース(サイドバー)は常に開いた状態で表示する(開閉のハンバーガーメニューは廃止)
const shell = document.querySelector(".shell");
const sidebar = shell.querySelector(".sidebar");
// サイドバーの上にサイトのロゴ、その下に「WORKSPACE」の見出しを置く(スマホでは上部バーのロゴを使う)
const sideHead = el("div", "side-head");
const sideLabel = sidebar.querySelector(":scope > .eyebrow");
const sideBrand = topbar.querySelector(".brand").cloneNode(true);
sideBrand.classList.add("side-brand");
sideHead.append(sideBrand);
sidebar.prepend(sideHead);
if (sideLabel) sideHead.after(sideLabel);
// ロゴと検索欄を、ページ本文の左端にそろえる(サイドバーの幅・開閉に合わせて追従)
{
  const main = document.querySelector("main");
  const align = () => {
    const root = document.documentElement.style;
    // ワークスペースは画面の最上部まで伸ばし、上部バーはその右から始める
    root.setProperty("--side-w", Math.round(sidebar.getBoundingClientRect().width) + "px");
    root.setProperty("--sidebar-h", sidebar.offsetHeight + "px");
    root.setProperty("--content-left", Math.round(parseFloat(getComputedStyle(main).paddingLeft || 0)) + "px");
  };
  align();
  new ResizeObserver(align).observe(main);
  new ResizeObserver(align).observe(sidebar);
  window.addEventListener("resize", align);
}
// スマホ: メニュー(サイドバー)は上部バーの「☰ メニュー」で左から引き出す。項目を選ぶ・外側を押す・Esc で閉じる
{
  const btn = topbar.querySelector(".mnav-btn");
  const mobile = matchMedia("(max-width: 760px)");
  const setOpen = (on) => {
    document.body.classList.toggle("mnav-open", on);
    btn?.setAttribute("aria-expanded", String(on));
    btn?.setAttribute("aria-label", on ? "メニューを閉じる" : "メニューを開く");
    if (on) sidebar.querySelector("nav a[aria-current='page'], nav a")?.focus({ preventScroll: true });
  };
  btn?.addEventListener("click", () => setOpen(!document.body.classList.contains("mnav-open")));
  sidebar.addEventListener("click", (e) => e.target.closest("nav a, .side-book") && setOpen(false));
  document.addEventListener("pointerdown", (e) => {
    if (!document.body.classList.contains("mnav-open") || sidebar.contains(e.target) || btn?.contains(e.target)) return;
    if (e.target.closest(".account-menu, dialog")) return;
    setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("mnav-open")) {
      setOpen(false);
      btn?.focus();
    }
  });
  window.addEventListener("route-change", () => setOpen(false));
  mobile.addEventListener("change", () => setOpen(false));
}
// 以前は「☰」でサイドバーを閉じられたが廃止した。閉じた状態が保存されていても常に開いて表示する
shell.classList.remove("side-collapsed");
document.body.classList.remove("side-collapsed");
store.set("aaa.ui.sidebar", "open");

window.addEventListener("route-change", (e) => {
  const { page, id } = e.detail;
  document.body.dataset.page = page;
  if (page !== "practice") document.body.classList.remove("in-quiz");
  else if (!$("quiz-workspace").hidden) document.body.classList.add("in-quiz");
});
