const test=require("node:test"),assert=require("node:assert/strict");
test("初回本番形式は配点と問題数を厳守し、既出を補わない",async()=>{
 const {quotas,unseenPlan}=await import("../readiness-engine.js");
 const {EXAMS}=await import("../data/exams.js");
 const {questions}=await import("../data/questions.js");
 for(const ex of EXAMS.filter(e=>["SAP-C03","DOP-C02","AIP-C01","ANS-C01","SCS-C03"].includes(e.code))){
  const target=quotas(ex.domains,ex.real[0]);assert.equal(target.reduce((a,b)=>a+b,0),ex.real[0]);
  const first=unseenPlan(questions,ex,new Set());assert.equal(first.selected.length,ex.real[0],ex.code);
  assert.equal(new Set(first.selected.map(q=>q.id)).size,ex.real[0]);
  for(let i=0;i<target.length;i++)assert.equal(first.selected.filter(q=>q.exams[ex.code][0]===i+1).length,target[i]);
  const excluded=new Set(first.selected.map(q=>q.id));const next=unseenPlan(questions,ex,excluded);
  assert.ok(next.selected.every(q=>!excluded.has(q.id)));
  if(next.shortages.some(Boolean))assert.equal(next.selected.length,0);
  const blocked=new Set(questions.filter(q=>q.exams[ex.code]?.[0]===1).map(q=>q.id));assert.equal(unseenPlan(questions,ex,blocked).selected.length,0);
 }
});
test("専用ケースは通常問題と独立し、各分野をカバー",async()=>{
 const {reservedQuestions}=await import("../data/readiness-cases.js"),{questions}=await import("../data/questions.js"),{EXAMS}=await import("../data/exams.js");
 const ids=new Set(questions.map(q=>q.id)),prompts=new Set(questions.map(q=>q.prompt));
 assert.equal(reservedQuestions.length,26);assert.equal(new Set(reservedQuestions.map(q=>q.id)).size,26);
 for(const q of reservedQuestions){
 assert.ok(!ids.has(q.id)&&!prompts.has(q.prompt));assert.equal(q.choices.filter(c=>c.correct).length,q.selectCount);assert.equal(q.choices.length,q.selectCount+3);
 assert.ok(q.choices.every(c=>c.explanation));assert.ok(q.sources.every(s=>new URL(s).hostname==="docs.aws.amazon.com"));
 }
 for(const ex of EXAMS.filter(e=>reservedQuestions.some(q=>q.exams[e.code])))assert.deepEqual(reservedQuestions.filter(q=>q.exams[ex.code]).map(q=>q.exams[ex.code][0]).sort((a,b)=>a-b),ex.domains.map((_,i)=>i+1));
});
test("採点は未回答を含め、短い診断を本番形式の合格目安に数えない",async()=>{
 const {diagnose,readinessStatus}=await import("../readiness-engine.js");
 const {reservedQuestions}=await import("../data/readiness-cases.js");
 const {EXAMS}=await import("../data/exams.js");
 const ex=EXAMS.find(e=>e.code==="SAP-C03"),session=reservedQuestions.filter(q=>q.exams[ex.code]);
 const r=diagnose(session,session.map((q,i)=>({submitted:i===0,correct:i===0})),ex);
 assert.equal(r.total,5);assert.equal(r.correct,1);assert.equal(r.answered,1);assert.equal(r.domains.length,5);
 assert.match(readinessStatus([{...r,type:"reserved"},{...r,type:"reserved"},{...r,type:"reserved"}]),/保留/);
 assert.match(readinessStatus(Array(3).fill({...r,type:"unseen"})),/要復習/);
});
