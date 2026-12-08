const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const {resolve, extname, sep} = require('node:path');
const key = c => [c.a,c.b].sort().join('|');

test('encyclopedia: all existing pair decisions, complete records and valid bidirectional comparison links', async () => {
  const {SERVICES, byId, compsOf, groupsOf, COMPARE, extOf} = await import('../services.js');
  const {notebook} = await import('../data/notebook.js');
  const {SIMILAR_PAIRS} = await import('../data/similar.js');
  const {RELATION_TYPES} = await import('../data/comparison-review.js');
  const {REVIEW_PAIRS} = await import('../data/comparison-additions.js');
  const original = [...notebook.comparisons, ...SIMILAR_PAIRS];
  assert.deepEqual(new Set(Object.keys(RELATION_TYPES)), new Set(original.map(key)));
  assert.equal(new Set(REVIEW_PAIRS.map(key)).size, REVIEW_PAIRS.length);
  assert.equal(SERVICES.length, byId.size);
  for(const s of SERVICES) {
    for(const f of ['id','name','summary','purpose','tip']) assert.ok(s[f], s.id+' '+f);
    if (s.cat !== '一般概念') assert.match(s.doc,/^https:\/\//,s.id);
    assert.equal(s.features.length,s.featureDetails.length,s.id);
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

test('encyclopedia: browser displays every service and separates blue/green comparisons', {timeout:180000}, async () => {
  const {chromium} = require('playwright');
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
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
    const page = await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.ACADEMY_CONFIG={enabled:false};'}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/#services/bluegreen');
    await page.waitForSelector('#sec-similar',{timeout:30000});
    const sec=page.locator('#sec-similar');
    for(const title of ['類似・代替機能','実装手段','関連サービス','Weighted alias','Instance Refresh']) assert.ok((await sec.innerText()).includes(title),title);
    for(const s of SERVICES){
      await page.evaluate(id=>location.hash='#services/'+id,s.id);
      await page.waitForFunction(name=>document.querySelector('.ex-hero h1')?.textContent===name,s.name);
      assert.ok(await page.locator('#sec-about').isVisible(),s.id);
    }
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await new Promise(r=>server.close(r));
  }
});
