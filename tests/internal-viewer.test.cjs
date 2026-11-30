const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../components/internal-viewer.js');

test('queue: send→receive→timeout→receive→DLQ, receive alone does not remove', async () => {
  const {computeInternal} = await load();
  let s = computeInternal('queue', [{op:'send',id:'m1'},{op:'receive',id:'m1'}]);
  assert.equal(s.messages.length, 1);
  assert.deepEqual([s.messages[0].state, s.messages[0].receiveCount, s.messages[0].handle], ['inflight', 1, 'rh-m1-1']);
  s = computeInternal('queue', [{op:'send',id:'m1'},{op:'receive',id:'m1'},{op:'timeout',id:'m1'}]);
  assert.equal(s.messages[0].state, 'visible');
  assert.equal(s.messages[0].receiveCount, 1);
  const ops = [{op:'send',id:'m1'},{op:'receive',id:'m1'},{op:'timeout',id:'m1'},{op:'receive',id:'m1'}];
  s = computeInternal('queue', ops);
  assert.equal(s.messages[0].handle, 'rh-m1-2');
  s = computeInternal('queue', [...ops, {op:'toDlq',id:'m1'}]);
  assert.equal(s.messages.length, 0);
  assert.equal(s.dlq[0].id, 'm1');
  assert.equal(s.dlq[0].state, 'dlq');
  s = computeInternal('queue', [{op:'send',id:'a'},{op:'receive',id:'a'},{op:'duplicate',id:'a'},{op:'delete',id:'a'}]);
  assert.equal(s.messages[0].receiveCount, 2);
  assert.equal(s.messages[0].state, 'deleted');
});

test('cache: MISS→store→HIT does not hit origin; expire→revalidate; invalidateStart is not empty', async () => {
  const {computeInternal} = await load();
  let s = computeInternal('cache', [{op:'miss',key:'/a'},{op:'store',key:'/a',ttl:60},{op:'hit',key:'/a'},{op:'hit',key:'/a'}]);
  assert.equal(s.originRequests, 1);
  assert.deepEqual([s.entries[0].state, s.entries[0].hits, s.entries[0].ttl], ['fresh', 2, 60]);
  s = computeInternal('cache', [{op:'miss',key:'/a'},{op:'store',key:'/a',ttl:60},{op:'expire',key:'/a'}]);
  assert.equal(s.entries[0].state, 'stale');
  s = computeInternal('cache', [{op:'miss',key:'/a'},{op:'store',key:'/a',ttl:60},{op:'expire',key:'/a'},{op:'revalidate',key:'/a'}]);
  assert.equal(s.entries[0].state, 'fresh');
  assert.equal(s.originRequests, 2);
  assert.match(s.entries[0].note, /304/);
  const base = [{op:'miss',key:'/a'},{op:'store',key:'/a',ttl:60},{op:'invalidateStart',key:'/a'}];
  assert.equal(computeInternal('cache', base).entries[0].state, 'invalidating');
  assert.equal(computeInternal('cache', [...base, {op:'invalidateDone',key:'/a'}]).entries[0].state, 'empty');
});

test('capacity: desired vs actual, max limit', async () => {
  const {computeInternal} = await load();
  let s = computeInternal('capacity', [{op:'set',min:1,max:3,desired:2},{op:'launch',id:'i-1'},{op:'inService',id:'i-1'},{op:'launch',id:'i-2'}]);
  assert.deepEqual([s.running, s.inService, s.gap, s.atMax], [2, 1, 0, false]);
  s = computeInternal('capacity', [{op:'set',min:1,max:3,desired:3},{op:'launch',id:'i-1'},{op:'terminate',id:'i-1'},{op:'remove',id:'i-1'}]);
  assert.equal(s.instances[0].state, 'removed');
  assert.equal(s.running, 0);
  assert.equal(s.gap, 3);
  assert.equal(s.atMax, true);
});

test('replication: roles, copies, failover dns', async () => {
  const {computeInternal} = await load();
  const s = computeInternal('replication', [
    {op:'role',node:'db-a',role:'primary'},{op:'role',node:'db-b',role:'standby'},
    {op:'dns',name:'db.example',to:'db-a'},{op:'write',target:'db-a'},
    {op:'copy',from:'db-a',to:'db-b',sync:true},{op:'copy',from:'db-a',to:'rr-1',sync:false},
    {op:'fail',node:'db-a'},{op:'write',target:'db-a'},
    {op:'role',node:'db-b',role:'primary'},{op:'dns',name:'db.example',to:'db-b'},{op:'write',target:'db-b'},
  ]);
  assert.equal(s.nodes['db-a'].failed, true);
  assert.equal(s.nodes['db-b'].role, 'primary');
  assert.equal(s.dns['db.example'], 'db-b');
  assert.equal(s.writes, 2);
  assert.deepEqual(s.copies.map(c => c.sync), [true, false]);
});

test('deterministic and does not mutate input', async () => {
  const {computeInternal, INTERNAL_KINDS} = await load();
  assert.deepEqual(INTERNAL_KINDS, ['queue','cache','capacity','replication']);
  const ops = [{op:'send',id:'x'},{op:'receive',id:'x'},{op:'timeout',id:'x'},{op:'receive',id:'x'}];
  const before = JSON.stringify(ops);
  assert.deepEqual(computeInternal('queue', ops), computeInternal('queue', ops));
  assert.equal(JSON.stringify(ops), before);
  const cops = [{op:'miss',key:'k'},{op:'store',key:'k',ttl:5},{op:'hit',key:'k'}];
  assert.deepEqual(computeInternal('cache', cops), computeInternal('cache', cops));
});
