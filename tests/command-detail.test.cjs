const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const dir = path.join(__dirname, "../data/command-detail");
test("操作・設定の用語すべてに、機能の解説と図がある", async () => {
  const { AWS_COMMAND_REFERENCE: terms } = await import("../data/aws-command-reference.js");
  const shards = new Map();
  const read = (n) => shards.get(n) || shards.set(n, JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), "utf8"))).get(n);
  for (const t of terms) {
    const d = read(t.shard).find((x) => x.term === t.term);
    assert.ok(d, `${t.term}: ${t.shard}.json に解説がない`);
    assert.ok(t.short && d.body.length >= 90 && d.when && d.warn && d.words.length, `${t.term}: 解説が足りない`);
    assert.doesNotMatch(d.body, /などで使われる(項目名|値)です。|リファレンスを確認します/, `${t.term}: 定型文`);
    assert.ok(Array.isArray(d.values) && typeof d.code === "string", t.term);
    assert.ok(d.fig.lanes.length >= 1 && d.fig.lanes.length <= 3, `${t.term}: 図`);
    for (const l of d.fig.lanes) {
      assert.ok(l.label && l.result && l.path.length >= 3 && l.path.length % 2 === 1, `${t.term}: 図のレーン`);
      l.path.forEach((p, i) => assert.equal(/^[→✕↔]/.test(p), i % 2 === 1, `${t.term}: 箱と矢印の順 ${p}`));
    }
  }
  assert.equal([...shards.values()].flat().length, terms.length);
  assert.equal(fs.readdirSync(dir).length, shards.size);
});
