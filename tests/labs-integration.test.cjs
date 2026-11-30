// ラボ・障害対応の統合テスト: 一覧の整合、既定値での実行、決定性、trace が図の経路だけを使うこと、障害ケースの採点の形
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const load = (f) => import(pathToFileURL(path.join(root, f)).href);

test('全ラボ: 既定値で実行でき、同じ seed なら同じ結果(決定性)', async () => {
  const { LABS } = await load('engine/index.js');
  const { validateParams } = await load('engine/sim-engine.js');
  assert.ok(LABS.length >= 6);
  for (const lab of LABS) {
    const v = Object.fromEntries(lab.params.map((d) => [d.key, d.default]));
    assert.deepEqual(validateParams(lab.params, v), [], `${lab.id}: 既定値が検証に通る`);
    assert.deepEqual(lab.validate ? lab.validate(v) : [], [], `${lab.id}: 既定値が依存関係の検証に通る`);
    const a = lab.run(v, { seed: 7 }), b = lab.run(v, { seed: 7 });
    assert.equal(JSON.stringify(a), JSON.stringify(b), `${lab.id}: 決定性`);
    assert.equal(typeof a.ok, 'boolean');
    assert.ok(Array.isArray(a.trace) && Array.isArray(a.logs), `${lab.id}: trace と logs`);
    assert.ok((lab.limitations || []).length && (lab.sources || []).length, `${lab.id}: 簡略化と出典`);
  }
});

test('全ラボ: trace から作る再生用シナリオが構造検証に通る(図に無いノードを使わない)', async () => {
  const { LABS } = await load('engine/index.js');
  const { traceToScene } = await load('components/lab-panel.js');
  const { validateScene } = await load('arch-adapter.js');
  for (const lab of LABS) {
    const v = Object.fromEntries(lab.params.map((d) => [d.key, d.default]));
    const r = lab.run(v, { seed: 1 });
    const ids = new Set(lab.diagram.nodes.map((n) => n.id));
    for (const t of r.trace) assert.ok(ids.has(t.from) && ids.has(t.to), `${lab.id}: trace ${t.from}→${t.to} が図にある`);
    const sc = traceToScene(lab, r);
    assert.deepEqual(validateScene(sc), [], lab.id);
  }
});

test('全障害ケース: ラボが存在し、障害設定では失敗し、採点が 100 点満点の形', async () => {
  const { FAULTS, labById } = await load('engine/index.js');
  assert.ok(FAULTS.length >= 6);
  for (const cs of FAULTS) {
    const lab = labById.get(cs.lab);
    assert.ok(lab, `${cs.id}: ラボ ${cs.lab}`);
    const v = { ...Object.fromEntries(lab.params.map((d) => [d.key, d.default])), ...cs.broken };
    const r = lab.run(v, { seed: 1 });
    const sc = cs.score(v, r, cs.broken);
    assert.equal(sc.pass, false, `${cs.id}: 障害のままでは不合格`);
    assert.ok(sc.items.reduce((s, i) => s + i.max, 0) === 100, `${cs.id}: 配点合計 100`);
    assert.ok(Array.isArray(cs.investigate(v, r)), `${cs.id}: 調査パネル`);
    assert.ok(cs.report && cs.explanation?.cause, `${cs.id}: 障害報告と解説`);
  }
});
