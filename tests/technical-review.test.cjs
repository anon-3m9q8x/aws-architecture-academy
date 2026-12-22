const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
test("all active item families inventoried; evidence hashes and option notes match",async()=>{
 const {inventory,audit,isOfficial}=await import("../tools/review-all-content.mjs");
 const hashes=JSON.parse(fs.readFileSync(new URL("../data/technical-review-digests.json",require("node:url").pathToFileURL(__filename))));
 const items=await inventory(),r=audit(items,hashes);
 assert.equal(r.total,7863);assert.equal(r.stats.qualification.total,3900);assert.equal(r.stats.build.total,39);assert.equal(r.stats.command.total,88);
 assert.equal(r.stats.mock.total,1905);assert.equal(r.stats.mock.aiReviewed,11);assert.equal(r.stats.composite,undefined);
 assert.equal(r.aiReviewed,66);assert.equal(r.pending,r.total-66);assert.equal(r.stats.reserved.aiReviewed,26);assert.equal(r.stats.reserved.pending,0);assert.equal(r.stats.service.aiReviewed,14);assert.equal(r.stats.qualification.aiReviewed,15);assert.equal(r.independentlyReviewed,0);
 assert.deepEqual(r.invalid,[]);assert.ok(Object.values(r.stats).every(s=>s.invalidAnswer===0));
 assert.ok(r.stats.qualification.referenceCandidateOnly>0);
 assert.equal(isOfficial("https://docs.aws.amazon.com.evil.example/foo"),false);
 const changed={...hashes,[Object.keys(hashes)[0]]:"stale"};
 assert.equal(audit(items,changed).invalid.length,1);
});
test("typed official benchmark never converts scales, guards pairing and small samples",async()=>{
 const {normalizeBenchmark,makeExport}=await import("../data/mock/validation.js");
 const {analyze}=await import("../tools/calibrate-mocks.mjs");
 const {dedicatedSets,MOCK_VERSION}=await import("../data/dedicated-mocks.js");
 const s=dedicatedSets["SAP-C03"][0],b={kind:"exam-scaled",value:800,days:2,order:"after",firstTimed:true,noStudyBetween:true};
 assert.equal(normalizeBenchmark(b).value,800);
 assert.throws(()=>normalizeBenchmark({...b,kind:"exam-percent"}));assert.throws(()=>normalizeBenchmark({...b,value:NaN}));
 const r={exam:s.exam,mockVersion:MOCK_VERSION,set:s.number,type:"dedicated-first",validation:{elapsedSeconds:1234,items:s.questions.map(q=>({id:q.id,result:"correct"}))}};
 const build=(i,benchmark=b)=>makeExport("00000000-0000-4000-8000-"+String(i).padStart(12,"0"),[r],{actual:"unknown",prep:"unknown",officialPracticePercent:null,officialBenchmark:benchmark,afterMocks:false},true);
 const result=rows=>analyze(rows).results["SAP-C03"].officialBenchmark;
 assert.equal(result([]).groups["exam-scaled"].n,0);
 assert.equal(result([build(1)]).groups["exam-scaled"].officialMedian,null);
 const rows=Array.from({length:30},(_,i)=>build(i+1));
 assert.equal(result(rows).groups["exam-scaled"].officialMedian,800);
 assert.equal(result(rows).groups["exam-scaled"].pairedDifferencePercentagePoints,null);
 assert.equal(result([build(1,{...b,days:8})]).excluded,1);
 assert.equal(result([build(1,{...b,kind:"questions-percent",value:70})]).groups["exam-percent"].n,0);
 assert.equal(result([build(1,{...b,kind:"questions-percent",value:70})]).groups["questions-percent"].n,1);
});

test("reviewed corrections preserve grading and distinguish AWS edge cases",async()=>{
 const {questions}=await import("../data/questions.js"),{reservedQuestions}=await import("../data/readiness-cases.js"),{serviceQuestions}=await import("../data/service-questions.js");
 const get=(a,id)=>a.find(q=>q.id===id);
 const sqs=get(questions,"SAP-C03-007"),billing=get(questions,"SAP-C03-010");
 assert.equal(sqs.choices.findIndex(c=>c.correct),3);assert.match(sqs.choices[3].text,/永続的な冪等/);
 assert.equal(billing.choices.findIndex(c=>c.correct),3);assert.match(billing.prompt,/決済代行APIは同じ冪等キー/);assert.match(billing.explanation,/未課金/);
 assert.match(get(reservedQuestions,"AIP-C01-RD-013").choices[0].text,/RETURN_CONTROL/);
 assert.match(get(serviceQuestions,"SVC-sqs-variant2").explanation,/再処理/);
 assert.match(get(serviceQuestions,"SVC-kms-variant4").explanation,/ReplicaKmsKeyID/);
 assert.match(get(serviceQuestions,"SVC-kms-variant5").explanation,/期限は自動設定されず/);
});
