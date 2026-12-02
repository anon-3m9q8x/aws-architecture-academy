// data/scenes/*.js のうち検査に合格したシナリオを data/scenes/index.js に登録する(既存の並びは維持し、新規を末尾に追加)。
// 使い方: node tools/register-scenes.mjs [キャッシュ更新用の版 例: 20261202a]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { validateScene } from "../arch-adapter.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "scenes");
const ver = process.argv[2] || new Date().toISOString().slice(0, 10).replace(/-/g, "") + "a";
const idx = join(dir, "index.js");
let src = readFileSync(idx, "utf8");
const have = new Set([...src.matchAll(/from "\.\/([\w-]+)\.js/g)].map((m) => m[1]));
const add = [], skip = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith(".js") && f !== "index.js").sort()) {
  const name = f.slice(0, -3);
  if (have.has(name)) continue;
  try {
    const { SCENE } = await import(pathToFileURL(join(dir, f)).href);
    const errs = validateScene(SCENE);
    if (!SCENE.reviewed) errs.push("reviewed が無い");
    if (!(SCENE.sources || []).length) errs.push("sources が無い");
    if (errs.length) skip.push(`${f}: ${errs[0]}`); else add.push(name);
  } catch (e) { skip.push(`${f}: ${e.message}`); }
}
const v = (n) => n.replace(/-(\w)/g, (_, c) => c.toUpperCase()).replace(/^(\d)/, "_$1") + "Scene";
if (add.length) {
  const imports = add.map((n) => `import { SCENE as ${v(n)} } from "./${n}.js?v=${ver}";`).join("\n");
  src = src.replace(/\nexport const SCENES = \[(.*)\];/s, (_, list) => `${imports}\n\nexport const SCENES = [${list}, ${add.map(v).join(", ")}];`);
  writeFileSync(idx, src);
}
console.log(`登録 ${add.length} 本: ${add.join(" ")}`);
skip.forEach((s) => console.log("保留 " + s));
