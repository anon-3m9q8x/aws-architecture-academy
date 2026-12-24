const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {resolve} = require('node:path');

// 教材の品質検証(tools/validate-content.mjs)が重大エラーなしで終わること
test('content: validate-content has no errors', {timeout:30000}, () => {
  const r = spawnSync(process.execPath, [resolve(__dirname, '..', 'tools', 'validate-content.mjs'), '--quiet'], {encoding:'utf8'});
  assert.equal(r.status, 0, `validate-content failed:\n${r.stdout}\n${r.stderr}`);
});

// 連携カードの「なぜつなぐ？」が、すべての連携にあること
test('content: every service link has a reason', async () => {
  const {SERVICES, relsOf, linkReason} = await import('../services.js');
  const missing = SERVICES.flatMap((s) => relsOf(s.id).filter((r) => !linkReason(s.id, r.id)).map((r) => `${s.id}|${r.id}`));
  assert.deepEqual(missing, []);
});
