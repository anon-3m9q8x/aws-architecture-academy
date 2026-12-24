// 「類似・関連サービス」の比較文を、箇条書きの項目 [{ term: 見出しにするサービス名, text }] に分ける。
import { sentences } from "./overview-bullets.js";

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 文の中でサービスを指す書き方(正式名・略した名前・データの ID)→ 画面に出す名前
function aliases(services) {
  const map = new Map();
  for (const s of services) {
    const short = s.name.replace(/\s*[(（].*?[)）]/g, "").replace(/^(Amazon|AWS)\s+/, "");
    const base = short.replace(/^(Elemental|Elastic|IoT)\s+/, "");
    for (const n of [s.name, short, base, `Amazon ${short}`, `AWS ${short}`, `AWS ${base}`, s.id, ...(s.id === "bluegreen" ? ["Blue/Green"] : [])]) if (n && !map.has(n)) map.set(n, s.name);
  }
  return map;
}
const PAREN = "(?:\\s?[(（][^)）]*[)）])?";

/** kind: "same" | "diff" | "choose" | "text"。services は比べている 2 つのサービス */
export function compareBullets(text, services, kind) {
  const map = aliases(services);
  // 「〜なら a、〜なら b」と記号のまま書かれたデータは、比べている順のサービス名に読み替える
  if (kind === "choose") ["a", "b"].forEach((k, i) => services[i] && map.set(k, services[i].name));
  const names = [...map.keys()].sort((a, b) => b.length - a.length).map(esc).join("|");
  const show = (n) => map.get(n) || n;
  // 「A は…、B は…」と 1 文で並べているときは、B の前で分ける
  const split = new RegExp(`、(?=(?:${names})${PAREN}\\s?は)`);
  const head = new RegExp(`^(${names})(${PAREN})\\s?は[、\\s]*`);
  const out = [];
  for (const s of sentences(String(text || ""))) {
    if (kind === "choose") {
      const c = choices(s, names, show);
      if (c) { out.push(...c); continue; }
    }
    for (const p of kind === "same" ? [s] : s.split(split)) {
      const m = kind === "same" ? null : p.match(head);
      const rest = m ? p.slice(m[0].length) : "";
      out.push(m && rest.length > 3 ? { term: show(m[1]) + m[2].trim(), text: rest } : { term: "", text: p });
    }
  }
  return out;
}

// 「X なら A、Y なら B を選びます。」→ [A] X / [B] Y。形が違う文は null(そのまま 1 項目にする)
function choices(s, names, show) {
  const end = "(?:\\s?を(?:選び|使い|選択し|利用し|検討し)ます|\\s?(?:を選ぶ|を使う|です|が向いています|が適しています|が候補です))?([(（][^)）]*[)）])?(?:、|。|$)";
  // 比べている 2 つの名前を優先し、無ければ短い名詞(Rolling、Instance Refresh など)も見出しにする
  const re = new RegExp(`(.+?)(?:なら|場合は|ときは|には)[、\\s]*(?:後継の\\s?)?(?:(${names})(${PAREN})|([^、。をはがにで]{2,30}))${end}`, "gy");
  const out = [];
  let m, last = 0;
  while ((m = re.exec(s))) { out.push({ term: m[2] ? show(m[2]) + m[3].trim() : m[4].trim(), text: m[1] }); if (m[5]) out.push({ term: "", text: m[5].slice(1, -1) }); last = re.lastIndex; }
  return out.length && last === s.length ? out : null;
}
