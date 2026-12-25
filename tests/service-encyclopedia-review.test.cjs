const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const {resolve, extname, sep} = require('node:path');
const key = c => [c.a,c.b].sort().join('|');

test('encyclopedia: all existing pair decisions, complete records and valid bidirectional comparison links', async () => {
  const {SERVICES, byId, compsOf, groupsOf, COMPARE, extOf, serviceCount} = await import('../services.js');
  const {notebook} = await import('../data/notebook.js');
  const {SIMILAR_PAIRS} = await import('../data/similar.js');
  const {RELATION_TYPES} = await import('../data/comparison-review.js');
  const {REVIEW_PAIRS} = await import('../data/comparison-additions.js');
  const original = [...notebook.comparisons, ...SIMILAR_PAIRS];
  assert.deepEqual(new Set(Object.keys(RELATION_TYPES)), new Set(original.map(key)));
  assert.equal(new Set(REVIEW_PAIRS.map(key)).size, REVIEW_PAIRS.length);
  assert.equal(SERVICES.length, byId.size);
  const {FOUNDATIONS} = await import('../data/foundations.js');
  assert.ok(FOUNDATIONS.length >= 25);
  assert.equal(serviceCount,SERVICES.filter(s=>s.cat!=='一般概念').length);
  for (const s of FOUNDATIONS) {
    assert.equal(byId.get(s.id)?.foundation,true,s.id);
    assert.equal(s.cat,'一般概念',s.id);
    assert.match(s.doc,/^https:\/\/(?:docs\.)?aws\.amazon\.com\//,s.id);
    assert.ok(s.related.length && s.related.every(id=>byId.has(id)),s.id);
  }
  const {BEGINNER_EXAMPLES} = await import('../data/beginner-examples.js');
  for (const s of SERVICES) {
    assert.ok(s.example?.length>=30,s.id+' beginner explanation');
    if(!s.foundation) assert.equal(s.example, BEGINNER_EXAMPLES[s.id],s.id);
  }
  assert.equal(new Set(SERVICES.map(s=>s.example)).size,SERVICES.length);
  const {FEATURES_MERGED} = await import('../data/features-merged.js');
  for(const id of Object.keys(FEATURES_MERGED)) assert.ok(byId.has(id),id);
  const {LEARNING_STAGES,LEARNING_ORDER,LEARNING_POSITION} = await import('../data/encyclopedia-learning.js');
  assert.equal(LEARNING_ORDER.length,SERVICES.length);
  assert.deepEqual(new Set(LEARNING_ORDER),new Set(byId.keys()));
  assert.equal(LEARNING_STAGES.filter(s=>s.core).length,7);
  assert.ok(LEARNING_STAGES.some(s=>!s.core));
  for(const [a,b] of [['region','az'],['az','subnet'],['vpc','subnet'],['iam','iam-role'],['ec2','asg'],['s3','cloudfront'],['rto-rpo','dr-strategies'],['ecr','ecs']]) assert.ok(LEARNING_POSITION.get(a)<LEARNING_POSITION.get(b),a+' before '+b);
  for(const s of SERVICES) {
    for(const f of ['id','name','summary','purpose','tip']) assert.ok(s[f], s.id+' '+f);
    if (s.cat !== '一般概念') assert.match(s.doc,/^https:\/\//,s.id);
    assert.equal(s.features.length,s.featureDetails.length,s.id);
    // 種類・発展形と重複する主な機能は画面に出さず、検索の言葉には残す
    for (const [f,v] of Object.entries(FEATURES_MERGED[s.id]||{})) {
      assert.ok(s.variants[v],s.id+' '+v);
      assert.ok(s.featureWords[f] && !s.features.includes(s.featureWords[f]),s.id+' '+f);
    }
    assert.equal(new Set(compsOf(s.id).map(key)).size,compsOf(s.id).length,s.id);
    for (const c of compsOf(s.id)) {
      assert.ok(byId.has(c.a) && byId.has(c.b) && c.a!==c.b,key(c));
      assert.ok(['alternative','role','implementation'].includes(c.relation),key(c));
      assert.ok(c.text || (c.same && c.diff && c.choose),key(c));
      assert.ok(compsOf(c.a===s.id?c.b:c.a).includes(c),key(c));
    }
    for (const g of groupsOf(s.id)) assert.ok(g.pts[s.id]);
    for (const e of extOf(s.id)) assert.ok(e.length === 3 && e.every(Boolean),s.id);
  }
  for (const g of COMPARE) {
    for(const id of Object.keys(g.pts)) assert.ok(byId.has(id),g.id+' '+id);
    for(const [,id] of g.cases) assert.ok(g.pts[id],g.id+' '+id);
  }
  const blueGreen = compsOf('bluegreen');
  for(const id of ['ecs','beanstalk','codedeploy','lambda','apigw','cloudfront','asg','eks','cfn','sagemaker']) {
    const c=blueGreen.find(p=>p.b===id);
    assert.equal(c?.relation,'alternative',id);
    assert.ok(c.feature && c.ref,id);
  }
  for(const id of ['rds','aurora','route53','alb']) assert.equal(blueGreen.find(c=>c.b===id)?.relation,'implementation',id);
  assert.equal(blueGreen.find(c=>c.b==='appconfig')?.relation,'role');
  for(const [a,b] of [['asg','alb'],['codepipeline','codebuild'],['rds','rdsproxy'],['dynamodb','dax'],['ecs','fargate']]) {
    assert.equal(compsOf(a).find(c=>key(c)===key({a,b}))?.relation,'role',a+' '+b);
  }
  assert.ok(!compsOf('location').some(c=>c.a==='route53'||c.b==='route53'));
});

test('encyclopedia: every main feature has figures and a comparison', async () => {
  const {SERVICES} = await import('../services.js');
  const {FEATURE_PART} = await import('../data/feature-figures/index.js');
  for (const s of SERVICES) for (const name of s.features.filter(Boolean)) {
    const {FF} = await import(`../data/feature-figures/part-${FEATURE_PART[s.id]}.js`);
    assert.ok(FF[s.id]?.[name]?.figs.length && FF[s.id][name].vs, `${s.id}/${name}`);
  }
});

test('encyclopedia: explanations split into rows keep every marked phrase and balanced marks', async () => {
  const {textRows} = await import('../text-lists.js');
  const {SERVICES} = await import('../services.js');
  const plain = (t) => t.replace(/==|!!|[\s、。]/g, '');
  for (const s of SERVICES) for (const [t, compare] of [...s.variants.flatMap((v) => [[v[5], false], [v[7], true]]), ...s.featureDetails.filter(Boolean).map((d) => [d[2], false])]) {
    if (!t) continue;
    const rows = textRows(t, compare), parts = rows.flatMap((r) => r.t === 'pair' ? [...r.cues, r.ans] : r.rows ? r.rows.flat() : [r.text]);
    for (const x of parts) for (const m of ['==', '!!']) assert.equal((x.split(m).length - 1) % 2, 0, `${s.id}: ${x}`);
    const all = plain(parts.join(''));
    for (const m of t.matchAll(/(==|!!)(.+?)\1/g)) for (const w of m[2].split(/[、→]|なら|は/)) assert.ok(all.includes(plain(w).replace(/(です|で|の)$/, '')), `${s.id}: ${w} / ${t}`);
    assert.ok(all.length >= plain(t).length * 0.8, `${s.id}: ${t}`);
  }
  assert.deepEqual(textRows('「A」「B」→ ==C==。'), [{t: 'pair', cues: ['「A」', '「B」'], ans: '==C=='}]);
  assert.deepEqual(textRows('X は速い方式、Y は安い方式です。Z なら W を選びます。', true).map((r) => r.t), ['vs', 'if']);
});

test('terms: every explanation splits into rows without losing text or breaking marks', async () => {
  const {textRows} = await import('../text-lists.js');
  const D = (await import('../data/glossary-data.js')).default, M = (await import('../data/glossary-marks.js')).default;
  const plain = (t) => t.replace(/==|!!|[\s、。]/g, '');
  for (const t of D) for (const [key, compare] of [['body', false], ['example', false], ['exam', true]]) {
    let text = t[key] || '';
    for (const p of M[t.id]?.[key] || []) if (!text.includes('==')) text = text.replace(p, (x) => `==${x}==`);
    if (!text) continue;
    const parts = textRows(text, compare, true).flatMap((r) => r.t === 'pair' ? [...r.cues, r.ans] : r.rows ? r.rows.flat() : r.steps ? [r.head, ...r.steps] : [(r.label || '') + r.text]);
    for (const x of parts) assert.equal((x.split('==').length - 1) % 2, 0, `${t.id}: ${x}`);
    assert.ok(plain(parts.join('')).length >= plain(text).length * 0.6, `${t.id}/${key}: ${parts}`);
  }
  assert.deepEqual(textRows('構成は、集める→変換する→保存する、という流れです。', false, true), [{t: 'flow', head: '構成', steps: ['集める', '変換する', '保存する']}]);
  assert.equal(textRows('たとえば S3 です。', false, true)[0].label, '例');
});

test('encyclopedia: browser displays every service and separates blue/green comparisons', {timeout:180000}, async () => {
  const {launchChromium} = require('./helpers/browser.cjs');
  const {SERVICES} = await import('../services.js');
  const root = resolve(__dirname,'..');
  const server = createServer(async (req,res)=>{
    try {
      const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      const file = resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
      if (!file.startsWith(root+sep)) return res.writeHead(403).end();
      const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
      res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});
      res.end(await readFile(file));
    } catch {res.writeHead(404).end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let browser;
  try {
    browser = await launchChromium();
    const page = await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.ACADEMY_CONFIG={enabled:false};'}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/#services/bluegreen');
    await page.waitForSelector('#sec-similar',{timeout:30000});
    const direct=await browser.newPage();
    await direct.goto('http://127.0.0.1:'+server.address().port+'/#services/scene:HC-01');
    await direct.waitForFunction(()=>document.querySelector('.ex-hero h1')?.textContent.includes('Probe'));
    assert.ok(direct.url().endsWith('#services/scene:HC-01'));
    await direct.close();
    const sec=page.locator('#sec-similar');
    for(const title of ['類似・代替機能','実装手段','関連サービス','Weighted alias','Instance Refresh']) assert.ok((await sec.innerText()).includes(title),title);
    for(const s of SERVICES){
      await page.evaluate(id=>location.hash='#services/'+id,s.id);
      await page.waitForFunction(name=>document.querySelector('.ex-hero h1')?.textContent===name,s.name);
      assert.ok(await page.locator('#sec-about').isVisible(),s.id);
      assert.equal(await page.locator('.ex-beginner-example').textContent(),s.example,s.id);
      assert.equal(await page.locator('.ex-hero .ex-sum').textContent(),s.summary,s.id);
      assert.equal(await page.locator('#sec-about h3').filter({hasText:'公式ドキュメントでの位置づけ'}).count(),0,s.id);
      if(s.foundation) assert.equal(await page.locator('.ex-player').count(),0,s.id);
      assert.equal(await page.locator('.ex-player:visible').count(),0,'アニメーションは最初は閉じておく: '+s.id);
    }
    await page.evaluate(()=>location.hash='#services/s3');
    await page.waitForFunction(()=>document.querySelector('.ex-hero h1')?.textContent.includes('S3'));
    await page.locator('#sec-kinds .kind-item').filter({hasText:'Transfer Acceleration / マルチパートアップロード'}).click();
    const transfer = page.locator('.kind-dialog[open]');
    assert.ok(await transfer.isVisible());
    const transferText = await transfer.innerText();
    for(const phrase of ['250 MB','東京リージョン','米国リージョン','両方の併用','100 MB','アップロード・ダウンロード','転送経路の改善','転送方法の改善','失敗したパートだけ再送','効果が小さい場合']) assert.ok(transferText.includes(phrase),phrase);
    await transfer.getByRole('button',{name:'閉じる'}).click();
    assert.equal(await transfer.count(),0);
    await page.setViewportSize({width:320,height:800});
    await page.evaluate(()=>location.hash='#services/learning');
    await page.waitForSelector('.ex-learning-overview');
    assert.equal(await page.locator('.ex-learning-item').count(),SERVICES.length);
    assert.match(await page.locator('.ex-learning-overview').innerText(),/基本ルート 0 \/ /);
    const first = page.locator('.ex-learning-overview a');
    assert.equal(await first.getAttribute('href'),'#services/cloud-basics');
    await first.click();
    await page.waitForSelector('.ex-hero h1');
    assert.equal(await page.locator('.ex-hero h1').innerText(),'クラウドコンピューティング');
    await page.locator('.ex-done-btn').click();
    assert.equal(await page.locator('.ex-done-btn').getAttribute('aria-pressed'),'true');
    await page.locator('.ex-learning-position').click();
    await page.waitForSelector('.ex-learning-overview');
    assert.match(await page.locator('.ex-learning-overview').innerText(),/基本ルート 1 \/ /);
    assert.equal(await first.getAttribute('href'),'#services/onprem');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'learning route mobile overflow');
    await page.locator('[data-v="list"].seg-btn').click();
    await page.waitForSelector('.ex-cats');
    await page.locator('.ex-cat[data-v="foundation"]').click();
    assert.equal(await page.locator('.ex-grid .ex-card').count(),SERVICES.filter(s=>s.foundation).length);
    await page.locator('input[aria-label="サービスを検索"]').fill('リージョン');
    assert.ok(await page.locator('.ex-grid a[href="#services/region"]').isVisible());
    await page.locator('.ex-grid a[href="#services/region"]').click();
    await page.waitForSelector('.ex-geo-region');
    assert.equal(await page.locator('.ex-geo-az').count(),2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'foundation detail mobile overflow');
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await new Promise(r=>server.close(r));
  }
});
