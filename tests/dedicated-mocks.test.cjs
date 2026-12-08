const test=require("node:test"),assert=require("node:assert/strict");
test("上級専用25回・1775問: 分野、形式、固有ID、採点",async()=>{
 const {dedicatedSets,dedicatedQuestions,scenarioCount,decisionCount,legacyQuestions,MOCK_VERSION}=await import("../data/dedicated-mocks.js");
 const {examByCode}=await import("../data/exams.js");
 const {quotas}=await import("../readiness-engine.js");
 const {grade,slotToken}=await import("../data/question-formats.js");
 assert.equal(dedicatedQuestions.length,1775);
 assert.equal(new Set(dedicatedQuestions.map(q=>q.id)).size,1775);
 assert.equal(new Set(dedicatedQuestions.map(q=>q.prompt)).size,1775);
 assert.equal(scenarioCount,130);
 assert.equal(decisionCount,780);
 assert.equal(dedicatedQuestions.filter(q=>q.evidenceCase).length,360);
 assert.equal(new Set(dedicatedQuestions.filter(q=>q.evidenceCase).map(q=>q.evidenceCase)).size,360);
 assert.equal(legacyQuestions.length,5325);
 const legacyIds=new Set(legacyQuestions.map(q=>q.id));
 assert.ok(dedicatedQuestions.every(q=>!legacyIds.has(q.id)));
 const familyForm=new Map(), decisionForm=new Map();
 for(const [code,sets] of Object.entries(dedicatedSets)){
  assert.equal(sets.length,5);
  const ex=examByCode.get(code);
  for(const set of sets){
   const qs=set.questions;
   assert.equal(qs.length,ex.real[0]);
   assert.equal(set.version,MOCK_VERSION);
   assert.equal(qs.filter(q=>q.evidenceCase).length,4+2*ex.domains.length);
   assert.equal(set.scenarioFamilies.length,ex.domains.length);
   for(const id of set.scenarioFamilies){assert.ok(!familyForm.has(id),"cross-form family "+id);familyForm.set(id,code+":"+set.number);}
   const coreKeys=new Set(), strictFamilies=new Set();
   for(const q of qs){
    if(q.scenarioFamily!==undefined){
     assert.ok(set.scenarioFamilies.includes(q.scenarioFamily),q.id);
     assert.ok(q.contrastCount>=2,q.id);
     assert.ok(q.decisionKeys.length>=2,q.id);
     if(q.scenarioIndependent){assert.ok(!strictFamilies.has(q.scenarioFamily));strictFamilies.add(q.scenarioFamily);}
     for(const key of q.decisionKeys){
      if(q.assessmentRole!=="related"){assert.ok(!coreKeys.has(key),"duplicate core key "+key);coreKeys.add(key);}
      if(decisionForm.has(key))assert.equal(decisionForm.get(key),code+":"+set.number,"cross-form decision "+key);
      else decisionForm.set(key,code+":"+set.number);
     }
    }
   }
   const single=qs.filter(q=>!q.format&&q.selectCount===1).length,multi=qs.filter(q=>!q.format&&q.selectCount>1).length;
   assert.ok(single/(single+multi)>=.4&&single/(single+multi)<=.6);
   assert.deepEqual(ex.domains.map((_,i)=>qs.filter(q=>q.exams[code][0]===i+1).length),quotas(ex.domains,ex.real[0]));
   assert.ok(qs.filter(q=>!q.format&&q.selectCount>1).length>=Math.ceil(qs.length*.35));
   assert.equal(coreKeys.size,6*ex.domains.length);
   assert.equal(qs.filter(q=>q.format==="matching").length,["ANS-C01","SCS-C03"].includes(code)?2:0);
   assert.equal(qs.filter(q=>q.format==="ordering").length,code==="SCS-C03"?2:0);
   for(const q of qs){
    assert.equal(q.difficulty,4,q.id);assert.equal(q.kind,"reserved");assert.equal(q.mockSet,set.number);assert.equal(q.mockVersion,MOCK_VERSION);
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
 const {dedicatedSets,mockSetStatus,legacyQuestions,MOCK_VERSION,isCurrentDedicated}=await import("../data/dedicated-mocks.js");
 const set=dedicatedSets["SAP-C03"][0];
 assert.equal(mockSetStatus(set,new Set(),[]).started,false);
 assert.equal(mockSetStatus(set,new Set([set.questions[0].id]),[]).started,true);
 const first={exam:set.exam,set:set.number,type:"dedicated-first",mockVersion:MOCK_VERSION,correct:48},retry={...first,type:"dedicated-retry",correct:75};
 const state=mockSetStatus(set,new Set(),[retry,first]);
 assert.equal(state.first.correct,48);assert.equal(state.retry.correct,75);
 assert.equal(mockSetStatus(dedicatedSets["SAP-C03"][1],new Set(),[retry,first]).started,false);
 const old=legacyQuestions.find(q=>set.scenarioFamilies.includes(q.scenarioFamily));
 assert.ok(old);
 const oldFirst={...first,mockVersion:undefined};
 const prior=mockSetStatus(set,new Set([old.id]),[oldFirst]);
 assert.equal(prior.started,false);
 assert.equal(prior.first,undefined);
 assert.equal(prior.priorRelated,true);
 assert.equal(isCurrentDedicated(oldFirst),false);
 assert.equal(isCurrentDedicated(first),true);
 const oldV3=legacyQuestions.find(q=>q.mockVersion===3&&q.mockSet===set.number&&q.exams[set.exam]);
 assert.ok(oldV3);assert.equal(mockSetStatus(set,new Set([oldV3.id]),[]).priorRelated,true);
});

test("V4区分・公式ガイド照合・復元時の境界",async()=>{
 const {dedicatedSets,legacyQuestions,mockSetStatus}=await import("../data/dedicated-mocks.js");
 const {auditMock,diagnosticSlices,partitionSession,assessmentSection}=await import("../data/mock/audit.js");
 const {examByCode}=await import("../data/exams.js");
 let strict=0,core=0,related=0;
 for(const [code,sets] of Object.entries(dedicatedSets)){
  const audit=auditMock(examByCode.get(code),sets);
  assert.equal(audit.blueprint,true);
  assert.equal(audit.duplicateCoreKeys,0);
  assert.equal(audit.duplicateStrictFamilies,0);
  assert.equal(audit.difficultyCalibrated,false);
  strict+=audit.strict;core+=audit.roles.standalone+audit.roles["decision-core"];related+=audit.roles.related;
  for(const set of sets){
   const p=partitionSession(set.questions,x=>x);
   const [a,b,c]=p.boundaries;
   assert.equal(c,set.questions.length);
   assert.equal(new Set(p.questions.map(q=>q.id)).size,c);
   assert.ok(p.questions.slice(0,a).every(q=>q.scenarioIndependent));
   assert.ok(p.questions.slice(a,b).every(q=>q.assessmentRole==="decision-core"&&!q.scenarioIndependent));
   assert.ok(p.questions.slice(b,c).every(q=>q.assessmentRole==="related"));
   assert.deepEqual(assessmentSection(p.boundaries,0,c),{start:0,end:a,index:0,active:true});
   assert.deepEqual(assessmentSection(p.boundaries,a,c),{start:a,end:b,index:1,active:true});
   assert.deepEqual(assessmentSection(p.boundaries,b,c),{start:b,end:c,index:2,active:true});
   const scores=diagnosticSlices(p.questions,p.questions.map((_,i)=>({submitted:i<b,correct:i<a})));
   assert.deepEqual(scores.strict,{total:a,answered:a,correct:a});
   assert.deepEqual(scores.decisionCore,{total:b,answered:b,correct:a});
   assert.deepEqual(scores.related,{total:c-b,answered:0,correct:0});
   const old=legacyQuestions.find(q=>q.mockVersion===2&&q.mockSet===set.number&&q.exams[code]&&q.evidenceCase);
   assert.ok(old);
   assert.equal(mockSetStatus(set,new Set([old.id]),[]).priorRelated,true);
  }
 }
 assert.equal(strict,500);assert.equal(core,740);assert.equal(related,1035);
});
