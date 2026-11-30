// レビュー済みシナリオの検査: 参照整合性・向き・種類・状態遷移(異常の解除)・メトリクス
// 使い方: node tools/check-scenes.mjs
import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { validateScene } from "../arch-adapter.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "scenes");
let bad = 0;
const ids = new Set();
for (const f of readdirSync(dir).filter((f) => f.endsWith(".js") && f !== "index.js")) {
  const { SCENE } = await import(pathToFileURL(join(dir, f)).href);
  const errs = validateScene(SCENE);
  if (ids.has(SCENE.id)) errs.push(`id ${SCENE.id} が重複`);
  ids.add(SCENE.id);
  if (!SCENE.reviewed) errs.push("reviewed(照合日)が無い");
  if (!(SCENE.sources || []).length) errs.push("sources(公式資料)が無い");
  if (!(SCENE.services || []).length) errs.push("services が無い");
  console.log(`${errs.length ? "NG" : "OK"} ${f} (${SCENE.steps.length} ステップ)`);
  errs.forEach((e) => console.log("   - " + e));
  bad += errs.length;
}
process.exit(bad ? 1 : 0);
