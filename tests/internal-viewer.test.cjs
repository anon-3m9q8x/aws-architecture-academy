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
  assert.deepEqual(INTERNAL_KINDS, ['queue','cache','capacity','replication','iam','route','workflow']);
  const ops = [{op:'send',id:'x'},{op:'receive',id:'x'},{op:'timeout',id:'x'},{op:'receive',id:'x'}];
  const before = JSON.stringify(ops);
  assert.deepEqual(computeInternal('queue', ops), computeInternal('queue', ops));
  assert.equal(JSON.stringify(ops), before);
  const cops = [{op:'miss',key:'k'},{op:'store',key:'k',ttl:5},{op:'hit',key:'k'}];
  assert.deepEqual(computeInternal('cache', cops), computeInternal('cache', cops));
});

test('iam: explicit Deny wins, guards need Allow, otherwise implicit deny', async () => {
  const {computeInternal, evaluateIam} = await load();
  const req = {op:'request',principal:'role/app',action:'s3:GetObject',resource:'arn:aws:s3:::b/k'};
  let s = computeInternal('iam', [req,
    {op:'check',policy:'AppPolicy',type:'identity',effect:'allow'},
    {op:'check',policy:'BucketPolicy',type:'resource',effect:'deny',reason:'VPC 外'},
    {op:'decide'}]);
  assert.equal(s.decision, 'explicitDeny');
  assert.equal(s.request.principal, 'role/app');
  s = computeInternal('iam', [req, {op:'check',policy:'Other',type:'identity',effect:'none'}, {op:'decide'}]);
  assert.equal(s.decision, 'implicitDeny');
  assert.equal(evaluateIam([{type:'identity',effect:'allow'},{type:'scp',effect:'none'}]), 'implicitDeny');
  assert.equal(evaluateIam([{type:'identity',effect:'allow'},{type:'scp',effect:'allow'}]), 'allow');
  assert.equal(evaluateIam([{type:'scp',effect:'allow'},{type:'boundary',effect:'deny'},{type:'identity',effect:'allow'}]), 'explicitDeny');
  s = computeInternal('iam', [req]);
  assert.equal(s.decision, null);
  s = computeInternal('iam', [req, {op:'decide',result:'allow'}, {op:'assume',role:'Admin',expires:'1h'}]);
  assert.equal(s.decision, 'allow');
  assert.deepEqual(s.credentials, [{role:'Admin',expires:'1h'}]);
});

test('route: longest prefix match, nat, drop', async () => {
  const {computeInternal, cidrContains} = await load();
  const table = {op:'table',id:'rtb-1',routes:[{dest:'0.0.0.0/0',target:'igw'},{dest:'10.0.0.0/8',target:'tgw'},{dest:'10.1.0.0/16',target:'local'},{dest:'192.168.0.0/16',target:'vgw'}]};
  let s = computeInternal('route', [table, {op:'lookup',table:'rtb-1',dest:'10.1.2.3'}]);
  assert.equal(s.lookup.best.dest, '10.1.0.0/16');
  assert.equal(s.lookup.best.target, 'local');
  assert.deepEqual(s.lookup.rows.map(r => r.result), ['shorter','shorter','best','nomatch']);
  s = computeInternal('route', [table, {op:'lookup',table:'rtb-1',dest:'10.9.9.9'}]);
  assert.equal(s.lookup.best.dest, '10.0.0.0/8');
  s = computeInternal('route', [table, {op:'lookup',table:'rtb-1',dest:'8.8.8.8'},{op:'nat',from:'10.1.2.3:5000',to:'203.0.113.5:61000'},{op:'forward',target:'igw'}]);
  assert.equal(s.lookup.best.target, 'igw');
  assert.deepEqual(s.nat, [{from:'10.1.2.3:5000',to:'203.0.113.5:61000'}]);
  assert.deepEqual([s.packet.state, s.packet.target], ['forwarded','igw']);
  s = computeInternal('route', [{op:'table',id:'t',routes:[{dest:'10.0.0.0/16',target:'local'}]},{op:'lookup',table:'t',dest:'172.16.0.1'},{op:'drop',reason:'ルートなし'}]);
  assert.equal(s.lookup.best, null);
  assert.deepEqual([s.packet.state, s.packet.reason], ['dropped','ルートなし']);
  assert.equal(cidrContains('10.1.0.0/16', '10.2.0.1'), false);
  assert.equal(cidrContains('255.255.255.255/32', '255.255.255.255'), true);
  assert.equal(cidrContains('10.0.0.0/8', 'bad'), false);
});

test('workflow: retry→catch→end, choice, parallel', async () => {
  const {computeInternal} = await load();
  let s = computeInternal('workflow', [
    {op:'start',execution:'exec-1'},{op:'enter',state:'Charge',type:'Task'},
    {op:'fail',state:'Charge',error:'Timeout'},{op:'retry',state:'Charge',attempt:1},{op:'retry',state:'Charge',attempt:2},
    {op:'fail',state:'Charge',error:'Timeout'},{op:'catch',state:'Charge',next:'Notify'},
    {op:'enter',state:'Notify',type:'Task'},{op:'succeed',state:'Notify'}]);
  assert.equal(s.status, 'Running');
  const c = s.states.find(x => x.name === 'Charge');
  assert.deepEqual([c.status, c.retries, c.next, c.error], ['caught', 2, 'Notify', 'Timeout']);
  s = computeInternal('workflow', [{op:'start',execution:'e'},{op:'enter',state:'X'},{op:'fail',state:'X',error:'E'},{op:'end',status:'failed'}]);
  assert.equal(s.status, 'Failed');
  s = computeInternal('workflow', [{op:'start',execution:'e'},{op:'enter',state:'Check',type:'Choice'},{op:'branch',state:'Check',choice:'Big'},
    {op:'enter',state:'Fan',type:'Parallel'},{op:'parallel',state:'Fan',branches:['A','B']},{op:'succeed',state:'Fan'},{op:'end',status:'Succeeded'}]);
  assert.equal(s.states[0].choice, 'Big');
  assert.deepEqual(s.states[1].branches, ['A','B']);
  assert.equal(s.status, 'Succeeded');
});

test('new kinds: deterministic, no input mutation, render does not throw', async () => {
  const {computeInternal, renderInternal, diffInternal} = await load();
  const cases = {
    iam: [{op:'request',principal:'p',action:'a',resource:'r'},{op:'check',policy:'x',type:'scp',effect:'allow'},{op:'decide'}],
    route: [{op:'table',id:'t',routes:[{dest:'10.0.0.0/8',target:'a'}]},{op:'lookup',table:'t',dest:'10.0.0.1'}],
    workflow: [{op:'start',execution:'e'},{op:'parallel',state:'P',branches:['a']}],
  };
  for (const [k, ops] of Object.entries(cases)) {
    const before = JSON.stringify(ops);
    assert.deepEqual(computeInternal(k, ops), computeInternal(k, ops));
    assert.equal(JSON.stringify(ops), before);
    const host = {innerHTML: '', textContent: ''};
    const snap = computeInternal(k, ops);
    renderInternal(host, k, snap, {changed: diffInternal(k, computeInternal(k, ops.slice(0, -1)), snap)});
    assert.match(host.innerHTML, /論理モデル/);
    assert.match(host.innerHTML, /iv-changed/);
  }
});
