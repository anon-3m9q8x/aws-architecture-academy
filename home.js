import { store } from "./storage.js";
// ホーム(学習の続き・今週の回答数・おすすめ)、全体検索。(「連携を調べる」ページは 2026-12-11 に廃止)
// 旧・学習ノートのページは廃止し、内容はサービス図鑑に統合した(メモは memo.js)。
import { notebook } from "./data/notebook.js";
import { questions } from "./data/questions.js?v=20261211audit";
import { BUILD } from "./data/build.js";
import { SERVICES, serviceCount } from "./services.js";
import { memo } from "./memo.js";
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const byId = new Map(notebook.services.map((s) => [s.id, s]));
function noteLink(id, label) {
  const a = el("a", "", label || byId.get(id).name);
  a.href = `#services/${id}`;
  return a;
}
function readJson(key, fallback) {
  try {
    return store.get(key, fallback);
  } catch {
    return fallback;
  }
}
function updateDashboard() {
  const sceneHistory = readJson("aaa.step1.progress.v1", []),
    raw = readJson("aaa.practice.attempts.v1", []),
    build = readJson("aaa.build.v1", {});
  const attempts = Array.isArray(raw)
    ? raw.filter((a) => a && Number.isFinite(Date.parse(a.at)))
    : [];
  const answered = new Set(attempts.map((a) => a.id));
  const solved = Object.values(build || {}).filter((r) => r && r.ok).length;
  const rawViewed = readJson("aaa.ex.viewed", []);
  const viewed = new Set(Array.isArray(rawViewed) ? rawViewed : []);
  const actualServices = SERVICES.filter(s=>s.cat !== "一般概念");
  const tracks = [
    ["連携を動きで見る、サービス図鑑", `${serviceCount} サービス・連携アニメーション`, actualServices.filter(s=>viewed.has(s.id)).length, serviceCount, "#services", "animation"],
    ["要件から組み立てる、構築問題", `${BUILD.length} 問・置いてつないで採点`, solved, BUILD.length, "#build", "notes"],
    ["問題で確かめる、資格問題演習", `${questions.length} 問・全 13 資格`, answered.size, questions.length, "#practice", "practice"],
    ["学習済みにしたサービス", `図鑑でメモと学習済みを記録`, actualServices.filter(s=>memo.isDone(s.id)).length, serviceCount, "#services", "animation"],
  ];
  void sceneHistory;
  const box = $("learning-tracks");
  box.replaceChildren(
    ...tracks.map((t) => {
      const row = el("article", "learning-track");
      const thumb = el("div", `track-thumb ${t[5]}`);
      thumb.append(
        el(
          "span",
          "",
          t[5] === "notes" ? "⬡" : t[5] === "animation" ? "▷" : "✓",
        ),
      );
      const title = el("div", "track-title");
      title.append(el("h3", "", t[0]), el("p", "", t[1]));
      const progress = el("div", "track-progress");
      const bar = el("progress");
      bar.max = t[3];
      bar.value = t[2];
      bar.setAttribute("aria-label", t[0] + "の進捗");
      progress.append(bar, el("small", "", `${t[2]} / ${t[3]}`));
      const a = el("a", "continue-button", "学習する");
      a.href = t[4];
      row.append(thumb, title, progress, a);
      return row;
    }),
  );
}
// ホームが表示されていないときは集計・再描画を後回しにし、ホームを開いたときにまとめて更新する
let dashboardDirty = false;
window.addEventListener("learning-update", () => {
  if ($("home")?.hidden) dashboardDirty = true;
  else updateDashboard();
});
window.addEventListener("route-change", (e) => {
  if (e.detail?.page === "home" && dashboardDirty) {
    dashboardDirty = false;
    updateDashboard();
  }
});
updateDashboard();
