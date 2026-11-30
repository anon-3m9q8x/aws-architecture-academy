// レビュー済みシナリオの構造・意味検証と、仕様書の受入基準(誤学習防止)のテスト
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const load = (f) => import(pathToFileURL(path.join(root, f)).href);
const scenes = async () => {
  const dir = path.join(root, 'data', 'scenes');
  const out = [];
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js')) out.push((await load(`data/scenes/${f}`)).SCENE);
  return out;
};
const byId = (list, prefix) => list.find((s) => s.id.startsWith(prefix));
const edgeOf = (sc, st) => sc.edges.find((e) => e.id === st.edge);

test('全シナリオが構造・意味検証に合格し、照合日と出典を持つ', async () => {
  const { validateScene } = await load('arch-adapter.js');
  for (const sc of await scenes()) {
    assert.deepEqual(validateScene(sc), [], sc.id);
    assert.ok(sc.reviewed || sc.reviewedAt, `${sc.id}: 照合日`);
    assert.ok(sc.sources?.length, `${sc.id}: 出典`);
  }
});

test('検証器: 未定義 edge・association への通信・終了済みノードへの通信を検出する', async () => {
  const { validateScene } = await load('arch-adapter.js');
  const base = { nodes: [{ id: 'a' }, { id: 'b', states: { lifecycle: 'terminated' } }], edges: [{ id: 'ab', from: 'a', to: 'b', kind: 'request' }, { id: 'as', from: 'a', to: 'b', kind: 'association' }] };
  assert.ok(validateScene({ ...base, steps: [{ edge: 'zz' }] }).some((e) => e.includes('未定義の edge')));
  assert.ok(validateScene({ ...base, steps: [{ edge: 'as' }] }).some((e) => e.includes('association')));
  assert.ok(validateScene({ ...base, steps: [{ edge: 'ab' }] }).some((e) => e.includes('終了済み')));
  assert.deepEqual(validateScene({ ...base, steps: [{ edge: 'ab', expect: 'fail' }] }), []);
  assert.ok(validateScene({ nodes: [{ id: 'a' }, { id: 'a' }], edges: [], steps: [] }).some((e) => e.includes('重複')));
});

test('ASG: ユーザー通信を中継しない(ASG への request/response が無い)', async () => {
  const sc = byId(await scenes(), 'asg');
  const asgIds = sc.nodes.filter((n) => n.svc === 'asg').map((n) => n.id);
  for (const e of sc.edges) if (asgIds.includes(e.to) || asgIds.includes(e.from)) assert.ok(!['request', 'response'].includes(e.kind), e.id);
});

test('SQS: ReceiveMessage はコンシューマー側から(SQS → コンシューマーの request/event が無い)', async () => {
  const sc = byId(await scenes(), 'sqs');
  const q = new Set(sc.nodes.filter((n) => n.svc === 'sqs').map((n) => n.id));
  const polls = sc.edges.filter((e) => e.kind === 'poll');
  assert.ok(polls.length && polls.every((e) => q.has(e.to)), 'poll はキューに向かう');
  for (const e of sc.edges) if (q.has(e.from) && !q.has(e.to)) assert.ok(['response'].includes(e.kind), `${e.id}: キューから push していない`);
});

test('CloudFront: HIT のステップの直後にオリジンへの通信が無い', async () => {
  const sc = byId(await scenes(), 'cloudfront');
  const origin = new Set(sc.nodes.filter((n) => n.svc === 's3').map((n) => n.id));
  sc.steps.forEach((st, i) => {
    if (st.badge !== 'hit') return;
    // HIT から次のユーザーへの応答まで(同じリクエスト内)にオリジン通信が無いこと
    for (let k = i + 1; k < sc.steps.length; k++) {
      const e = edgeOf(sc, sc.steps[k]);
      if (!e) continue;
      assert.ok(!origin.has(e.to) && !origin.has(e.from), `step ${k + 1}: HIT 後のオリジン通信`);
      if (e.kind === 'response') break;
    }
  });
});

test('再生整合性: スナップショットは何度計算しても同じ(シーク・巻き戻しで一致)', async () => {
  const { snapshotAt } = await load('arch-adapter.js');
  for (const sc of await scenes()) for (let i = 0; i <= sc.steps.length; i++) {
    const a = snapshotAt(sc, i), b = snapshotAt(sc, i);
    assert.deepEqual([...a.metrics], [...b.metrics]);
    assert.deepEqual(JSON.stringify([...a.states]), JSON.stringify([...b.states]));
  }
});

test('参考図は通信ステップを持たない', async () => {
  const { toReference } = await load('arch-adapter.js');
  const r = toReference({ nodes: [{ id: 'a' }, { id: 'b' }], steps: [{ source: 'a', target: 'b' }] });
  assert.equal(r.steps.length, 0);
  assert.equal(r.reference, true);
  assert.equal(r.extra_connections.length, 1);
});

test('並行ステップ: edges の参照・failEdges・終了済みノードへの通信・mode / plane を検査し、プレーヤー形式に par を出す', async () => {
  const { validateScene, sceneToPlayer } = await load('arch-adapter.js');
  const base = {
    nodes: [{ id: 'p' }, { id: 'a' }, { id: 'b' }, { id: 'c', states: { lifecycle: 'terminated' } }],
    edges: [
      { id: 'pa', from: 'p', to: 'a', kind: 'event', mode: 'async' },
      { id: 'pb', from: 'p', to: 'b', kind: 'event', mode: 'async', plane: 'data' },
      { id: 'pc', from: 'p', to: 'c', kind: 'event' },
    ],
  };
  assert.deepEqual(validateScene({ ...base, steps: [{ edges: ['pa', 'pb'] }] }), []);
  assert.ok(validateScene({ ...base, steps: [{ edges: ['pa', 'zz'] }] }).some((e) => e.includes('未定義の edge')));
  assert.ok(validateScene({ ...base, steps: [{ edges: ['pa', 'pc'] }] }).some((e) => e.includes('終了済み')));
  assert.deepEqual(validateScene({ ...base, steps: [{ edges: ['pa', 'pc'], failEdges: ['pc'] }] }), []);
  assert.ok(validateScene({ ...base, steps: [{ edges: ['pa'], failEdges: ['pb'] }] }).some((e) => e.includes('failEdges')));
  assert.ok(validateScene({ ...base, edges: [...base.edges, { id: 'x', from: 'a', to: 'b', kind: 'request', mode: 'fast' }], steps: [] }).some((e) => e.includes('mode')));
  const pl = sceneToPlayer({ ...base, steps: [{ edges: ['pa', 'pc'], failEdges: ['pc'] }] });
  assert.equal(pl.steps[0].par.length, 2);
  assert.equal(pl.steps[0].par[1].expect, 'fail');
  assert.equal(pl.steps[0].par[0].mode, 'async');
  assert.deepEqual(pl.modes, ['async']);
});
