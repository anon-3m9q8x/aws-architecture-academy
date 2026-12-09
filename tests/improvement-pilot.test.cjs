const test=require("node:test"),assert=require("node:assert/strict");
test("DEA/MLA pilot banks: disjoint from V4, exact official blueprint, correct answer and hidden simulation",async()=>{
 const {associateSets,associateQuestions}=await import("../data/mock/associate-pilot.js");
 const {dedicatedQuestions:original}=await import("../data/dedicated-mocks.js");
 const {dedicatedSets,mockSetStatus}=await import("../data/mock/current-forms.js");
 const {specialistQuestions}=await import("../data/mock/specialist-cases.js");
 const {examByCode}=await import("../data/exams.js");
 const {auditMock}=await import("../data/mock/audit.js");
 const {grade}=await import("../data/question-formats.js");
 const {chooseScored,simulationScore}=await import("../data/mock/exam-operation.js");
 const ids=[...original,...associateQuestions,...specialistQuestions].map(q=>q.id);
 assert.equal(new Set(ids).size,ids.length);
 assert.equal(new Set(associateQuestions.map(q=>q.prompt)).size,130);
 assert.equal(specialistQuestions.length,30);
 for(const [code,sets] of Object.entries(associateSets)){
  const ex=examByCode.get(code),s=sets[0],audit=auditMock(ex,sets);
  assert.equal(sets.length,1);assert.equal(audit.blueprint,false);assert.equal(audit.formAudit[0].blueprint,true);
  assert.equal(audit.strict,65);assert.equal(audit.formatViolations,0);
  assert.ok(audit.metric.formats.multi>=26&&audit.metric.formats.single>=26);
  assert.equal(dedicatedSets[code][0],s);assert.equal(mockSetStatus(s,new Set(),[]).started,false);
  assert.equal(mockSetStatus(s,new Set([s.questions[0].id]),[]).started,true);
  const scored=chooseScored(s.questions,ex,()=>.41);
  assert.equal(new Set(scored).size,50);
  const states=s.questions.map(q=>({submitted:true,correct:scored.includes(q.id)}));
  assert.deepEqual(simulationScore(s.questions,states,scored),{scored:50,unscored:15,correct:50});
  assert.equal(simulationScore(s.questions,states,["unknown"]),null);
 }
 for(const q of [...associateQuestions,...specialistQuestions]){
  const right=q.choices.flatMap((c,i)=>c.correct?[i]:[]);
  assert.equal(right.length,q.selectCount);assert.ok(grade(q,new Set(right)));assert.ok(!grade(q,new Set(right.slice(1))));
  assert.ok(q.choices.every(c=>c.explanation));assert.ok(q.source.startsWith("https://docs.aws.amazon.com/"));
 }
});
test("exam simulation and readiness evidence never mix related exams or retakes",async()=>{
 const {dedicatedSets}=await import("../data/mock/current-forms.js"),{examByCode}=await import("../data/exams.js"),{chooseScored,readinessEvidence}=await import("../data/mock/exam-operation.js");
 for(const [code,sets] of Object.entries(dedicatedSets)){
  const ex=examByCode.get(code);
  for(const s of sets)assert.equal(chooseScored(s.questions,ex).length,ex.scored);
 }
 const code="DEA-C01",ex=examByCode.get(code),qs=dedicatedSets[code][0].questions;
 const map=new Map(qs.map(q=>[q.id,q]));
 const record={exam:code,type:"dedicated-first",priorRelated:false,slices:{strict:{total:65,correct:52}},validation:{elapsedSeconds:6000,items:qs.map((q,i)=>({id:q.id,result:i<52?"correct":"incorrect"}))}};
 const e=readinessEvidence([record,{...record,priorRelated:true},{...record,type:"dedicated-retry"}],ex,map);
 assert.equal(e.forms,1);assert.equal(e.accuracy,80);assert.equal(e.total,65);assert.equal(e.meanMinutes,100);
 assert.equal(e.domains.reduce((n,d)=>n+d.correct,0),52);
 assert.equal(readinessEvidence([],ex,map).accuracy,null);
});
