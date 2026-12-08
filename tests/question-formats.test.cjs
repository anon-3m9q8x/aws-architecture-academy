const test=require("node:test"),assert=require("node:assert/strict");
test("新規独立問題: ID、分野、説明、形式、出典、全問の採点",async()=>{
 const {questions}=await import("../data/questions.js");
 const {grade,complete,slotToken,slotChoice}=await import("../data/question-formats.js");
 const {BANK}=await import("../data/bank/index.js");
 const all=questions.filter(q=>q.id.includes("-Q26-"));
 assert.equal(all.length,51);
 assert.equal(new Set(questions.map(q=>q.id)).size,questions.length);
 const normal=s=>s.normalize("NFKC").replace(/[\s、。，．,.「」『』（）()・:：!?！？]/g,"").toLowerCase();
 const old=new Set(questions.filter(q=>!q.id.includes("-Q26-")).map(q=>normal(q.prompt)));
 for(const q of all){
  assert.ok(!old.has(normal(q.prompt)),q.id);old.add(normal(q.prompt));
  const code=Object.keys(q.exams)[0], b=BANK.find(b=>b.code===code);
  assert.ok(b.q.some(r=>r[1]===q.exams[code][0]&&b.topics[r[2]]===q.topic),q.id);
  assert.ok(q.explanation&&q.sources.every(s=>new URL(s).hostname==="docs.aws.amazon.com"));
  assert.equal(new Set(q.choices.map(c=>c.text)).size,q.choices.length);
  let key;
  if(q.format){
   assert.ok(["matching","ordering"].includes(q.format));assert.equal(q.slots.length,q.key.length);
   assert.equal(q.reasons.length,q.key.length);assert.ok(q.reasons.every(Boolean));
   assert.ok(q.key.every(k=>Number.isInteger(k)&&k>=0&&k<q.choices.length));
   assert.equal(new Set(q.key).size,q.key.length);
   key=q.key.map((c,i)=>slotToken(q,i,c));
   const wrong=[...key];wrong[0]=slotToken(q,0,q.key[1]);wrong[1]=slotToken(q,1,q.key[0]);
   assert.equal(grade(q,new Set(wrong)),false,q.id);
   assert.equal(complete(q,new Set([slotToken(q,0,q.key[1]),...key.slice(1)])),false,q.id);
   assert.deepEqual(q.slots.map((_,i)=>slotChoice(q,new Set(JSON.parse(JSON.stringify(key))),i)),q.key);
  }else{
   key=q.choices.flatMap((c,i)=>c.correct?[i]:[]);
   assert.equal(key.length,q.selectCount);assert.equal(q.choices.length,q.selectCount+3);
   assert.ok(q.choices.every(c=>c.explanation));assert.match(q.prompt,new RegExp(q.selectCount+"つ選択"));
  }
  assert.equal(complete(q,new Set(key)),true,q.id);assert.equal(grade(q,new Set(key)),true,q.id);
  assert.equal(grade(q,new Set(key.slice(1))),false,q.id);
 }
 assert.equal(all.filter(q=>q.format==="matching").length,12);
 assert.equal(all.filter(q=>q.format==="ordering").length,7);
});
test("上位資格模試は分野を厳守し、複数回答と新形式を確保する",async()=>{
 const {questions}=await import("../data/questions.js");
 const {UPPER,unseenPlan,diagnose}=await import("../readiness-engine.js");
 const {examByCode}=await import("../data/exams.js");
 for(const code of UPPER){
  const ex=examByCode.get(code),seen=new Set(),p=unseenPlan(questions,ex,seen);
  assert.equal(p.selected.length,ex.real[0],code);
  assert.ok(p.selected.filter(q=>!q.format&&q.selectCount>1).length>=Math.ceil(ex.real[0]*.35),code);
  if(code==="ANS-C01"||code==="SCS-C03")assert.equal(p.selected.filter(q=>q.format==="matching").length,2,code);
  if(code==="SCS-C03")assert.equal(p.selected.filter(q=>q.format==="ordering").length,2,code);
  assert.deepEqual(ex.domains.map((_,i)=>p.selected.filter(q=>q.exams[code][0]===i+1).length),p.targets);
  p.selected.forEach(q=>seen.add(q.id));
  const next=unseenPlan(questions,ex,seen);assert.ok(next.selected.every(q=>!seen.has(q.id)));
  const r=diagnose(p.selected,p.selected.map(q=>({submitted:true,correct:!!q.format})),ex);
  assert.equal(r.correct,p.selected.filter(q=>q.format).length);
 }
 const ex=examByCode.get("SCS-C03");
 const noOrdering=questions.filter(q=>q.format!=="ordering");
 assert.ok(unseenPlan(noOrdering,ex,new Set()).formatShortages.some(s=>s.includes("並べ替え")));
 assert.equal(unseenPlan(noOrdering,ex,new Set()).selected.length,0);
});
