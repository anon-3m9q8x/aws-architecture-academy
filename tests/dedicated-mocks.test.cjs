const test=require("node:test"),assert=require("node:assert/strict");
test("上級専用25回・1775問: 分野、形式、固有ID、採点",async()=>{
 const {dedicatedSets,dedicatedQuestions,scenarioCount}=await import("../data/dedicated-mocks.js");
 const {examByCode}=await import("../data/exams.js");
 const {quotas}=await import("../readiness-engine.js");
 const {grade,slotToken}=await import("../data/question-formats.js");
 assert.equal(dedicatedQuestions.length,1775);
 assert.equal(new Set(dedicatedQuestions.map(q=>q.id)).size,1775);
 assert.equal(new Set(dedicatedQuestions.map(q=>q.prompt)).size,1775);
 assert.equal(scenarioCount,65);
 for(const [code,sets] of Object.entries(dedicatedSets)){
  assert.equal(sets.length,5);
  const ex=examByCode.get(code);
  for(const set of sets){
   const qs=set.questions;
   assert.equal(qs.length,ex.real[0]);
   assert.deepEqual(ex.domains.map((_,i)=>qs.filter(q=>q.exams[code][0]===i+1).length),quotas(ex.domains,ex.real[0]));
   assert.ok(qs.filter(q=>!q.format&&q.selectCount>1).length>=Math.ceil(qs.length*.35));
   assert.equal(qs.filter(q=>q.format==="matching").length,["ANS-C01","SCS-C03"].includes(code)?2:0);
   assert.equal(qs.filter(q=>q.format==="ordering").length,code==="SCS-C03"?2:0);
   for(const q of qs){
    assert.equal(q.difficulty,4,q.id);assert.equal(q.kind,"reserved");assert.equal(q.mockSet,set.number);
    assert.equal(new Set(q.choices.map(c=>c.text)).size,q.choices.length,q.id);
    assert.ok(q.explanation&&q.source&&q.verification,q.id);
    const right=q.format?q.key.map((v,i)=>slotToken(q,i,v)):q.choices.flatMap((c,i)=>c.correct?[i]:[]);
    assert.equal(right.length,q.selectCount,q.id);
    assert.ok(grade(q,new Set(right)),q.id);
    assert.ok(!grade(q,new Set(right.slice(1))),q.id);
    if(q.format){assert.equal(new Set(q.key).size,q.key.length,q.id);assert.ok(q.key.every(i=>i>=0&&i<q.choices.length),q.id);assert.equal(q.reasons.length,q.slots.length);}
    else {assert.ok(q.choices.every(c=>c.explanation),q.id);const wrong=q.choices.findIndex(c=>!c.correct);assert.ok(wrong>=0);assert.equal(grade(q,new Set([...right.slice(1),wrong])),false);}
   }
  }
 }
});
test("専用模試は初回着手と再受験成績を分離",async()=>{
 const {dedicatedSets,mockSetStatus}=await import("../data/dedicated-mocks.js");
 const set=dedicatedSets["SAP-C03"][0];
 assert.equal(mockSetStatus(set,new Set(),[]).started,false);
 assert.equal(mockSetStatus(set,new Set([set.questions[0].id]),[]).started,true);
 const first={exam:set.exam,set:set.number,type:"dedicated-first",correct:48},retry={...first,type:"dedicated-retry",correct:75};
 const state=mockSetStatus(set,new Set(),[retry,first]);
 assert.equal(state.first.correct,48);assert.equal(state.retry.correct,75);
 assert.equal(mockSetStatus(dedicatedSets["SAP-C03"][1],new Set(),[retry,first]).started,false);
});
