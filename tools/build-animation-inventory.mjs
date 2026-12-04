// サービス図鑑の全項目とレビュー済みシナリオ(data/scenes)を突き合わせ、docs/reports/animation-inventory.csv を作る。
// 使い方: node tools/build-animation-inventory.mjs   (集計を標準出力に表示)
// status: complete = そのサービスが主役(services 先頭)の教材がある / partial = 関連サービスとして登場するだけ
//         reference_only = 専用教材なし(参考図のみ) / exempt = 教材化の対象外(理由を reason に記載)
import { readdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { validateScene } from "../arch-adapter.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { SERVICES } = await import(pathToFileURL(join(root, "services.js")).href);
const dir = join(root, "data", "scenes");
const scenes = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith(".js") && f !== "index.js")) scenes.push((await import(pathToFileURL(join(dir, f)).href)).SCENE);

// 教材化の対象外(AWS のサービスではない図示用の項目)
const EXEMPT = { user: "利用者を表す図示用の項目", internet: "インターネットを表す図示用の項目", onprem: "オンプレミス環境を表す図示用の項目" };
let sha = "";
try { sha = execSync("git rev-parse --short HEAD", { cwd: root }).toString().trim(); } catch {}
const today = new Date().toISOString().slice(0, 10);
const esc = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const head = ["service_id", "name", "category", "url", "scene_ids", "primary_scene_ids", "legacy_ids", "status", "reason", "priority", "planned_scene", "source_urls", "reviewed_at", "commit_sha", "test_result"];
const count = {};
const rows = SERVICES.map((s) => {
  const rel = scenes.filter((sc) => (sc.services || []).includes(s.id));
  const pri = rel.filter((sc) => sc.services[0] === s.id);
  let status, reason = "";
  if (EXEMPT[s.id]) { status = "exempt"; reason = EXEMPT[s.id]; }
  else if (pri.length) status = "complete";
  else if (rel.length) { status = "partial"; reason = "関連サービスとして登場するだけで、主役の教材が無い"; }
  else { status = "reference_only"; reason = "専用教材なし(参考図のみ)"; }
  const ok = pri.every((sc) => validateScene(sc).length === 0 && sc.reviewed && (sc.sources || []).length);
  count[status] = (count[status] || 0) + 1;
  return [s.id, s.name, s.cat || "", `#services/${s.id}`, rel.map((x) => x.id).join(" "), pri.map((x) => x.id).join(" "), "", status, reason, "", "",
    pri.flatMap((x) => (x.sources || []).map((y) => y.url)).join(" "), pri.map((x) => x.reviewed).filter(Boolean).sort().pop() || "", sha, pri.length ? (ok ? "pass" : "fail") : ""].map(esc).join(",");
});
writeFileSync(join(root, "docs", "reports", "animation-inventory.csv"), "﻿" + head.join(",") + "\n" + rows.join("\n") + "\n");
const target = SERVICES.length - (count.exempt || 0);
console.log(`サービス ${SERVICES.length} 件 / 対象 ${target} 件 / シナリオ ${scenes.length} 本`);
console.log(Object.entries(count).map(([k, v]) => `${k}: ${v}`).join(" / "));
console.log(`完成率(主役の教材あり): ${((count.complete || 0) / target * 100).toFixed(1)}%`);
