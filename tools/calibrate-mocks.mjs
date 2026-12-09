// Read local opt-in exports. No network, no raw response texts, no score conversion.
// node tools/calibrate-mocks.mjs [file1.json ...] 
// Reports descriptive estimates + Wilson intervals, not guaranteed pass probability.
import fs from "node:fs";
import {pathToFileURL} from "node:url";
import {dedicatedSets,MOCK_VERSION} from "../data/mock/current-forms.js";
import {examByCode} from "../data/exams.js";
import {VALIDATION_SCHEMA,normalizeBenchmark} from "../data/mock/validation.js";
const key=(c,f)=>c+":"+f;
const forms=new Map(Object.entries(dedicatedSets).flatMap(([code,sets])=>sets.map(s=>[key(code,s.number),s])));
const statuses=new Set(["correct","incorrect","unanswered"]);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const ratio=(k,n)=>n?k/n:null;
const wilson=(k,n)=>{if(!n)return null;const z=1.95996398454,p=k/n,d=1+z*z/n,m=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [Math.max(0,m-h),Math.min(1,m+h)];};
const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return s.length?(s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2:null;};
const mean=xs=>xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:null;
function pearson(xs,ys){
 if(xs.length<3||xs.length!==ys.length)return null;const a=mean(xs),b=mean(ys);
 const vx=xs.reduce((s,x)=>s+(x-a)**2,0),vy=ys.reduce((s,y)=>s+(y-b)**2,0);
 return vx&&vy?xs.reduce((s,x,i)=>s+(x-a)*(ys[i]-b),0)/Math.sqrt(vx*vy):null;
}
function validate(obj){
 if(obj?.schema!==VALIDATION_SCHEMA||obj.consent!==true||!uuid.test(obj.candidateId)||obj.version!==MOCK_VERSION||!dedicatedSets[obj.exam]||!Array.isArray(obj.attempts)||!obj.attempts.length)throw Error("schema/consent/version/candidate/exam invalid");
 const o=obj.outcome;
 if(!o||!["unknown","passed","failed","not-taken"].includes(o.actual)||!["unknown","only-site","other-materials"].includes(o.prep)||(("passed"===o.actual||"failed"===o.actual)&&o.afterMocks!==true)||!(o.officialPracticePercent===null||typeof o.officialPracticePercent==="number"&&Number.isFinite(o.officialPracticePercent)&&o.officialPracticePercent>=0&&o.officialPracticePercent<=100))throw Error("outcome invalid");
 const seen=new Set();
 const attempts=obj.attempts.map(a=>{
  const form=forms.get(key(obj.exam,a.form));if(!form||a.exam!==obj.exam||a.version!==obj.version||seen.has(a.form)||!Array.isArray(a.items)||a.items.length!==form.questions.length||a.elapsedSeconds!==null&&(!Number.isInteger(a.elapsedSeconds)||a.elapsedSeconds<0||a.elapsedSeconds>examByCode.get(obj.exam).real[1]*60))throw Error("attempt invalid");
  seen.add(a.form); const items=new Map(a.items.map(i=>[i.id,i.result]));
  if(items.size!==form.questions.length||form.questions.some(q=>!statuses.has(items.get(q.id))))throw Error("item mismatch");
  const strict=form.questions.filter(q=>q.scenarioIndependent), core=form.questions.filter(q=>q.assessmentRole!=="related");
  const stat=qs=>({correct:qs.filter(q=>items.get(q.id)==="correct").length,total:qs.length,answered:qs.filter(q=>items.get(q.id)!=="unanswered").length});
  return {form:a.form,elapsed:a.elapsedSeconds,items,strict:stat(strict),core:stat(core),all:stat(form.questions),formDef:form};
 });
 return {id:obj.candidateId.toLowerCase(),exam:obj.exam,version:obj.version,outcome:{...o,officialBenchmark:normalizeBenchmark(o.officialBenchmark)},attempts};
}
export function analyze(raw){
 // Each anonymous candidate contributes once per qualification. Merged/conflicting
 // submissions are rejected rather than double-counted; use one final export.
 const people=raw.map(validate),seen=new Set();
 for(const p of people){const k=p.id+":"+p.exam;if(seen.has(k))throw Error("Duplicate participant/exam, use one final export");seen.add(k);}
 const results={};
 for(const code of Object.keys(dedicatedSets)){
  const ps=people.filter(p=>p.exam===code),items=new Map(),elapsed=[];
  const candidateScores=ps.map(p=>{
    let correct=0,total=0,answered=0;
    for(const a of p.attempts){
      if(a.elapsed!==null)elapsed.push(a.elapsed);
      correct+=a.strict.correct;total+=a.strict.total;answered+=a.strict.answered;
      for(const q of a.formDef.questions){
        if(!q.scenarioIndependent)continue;
        const ys=items.get(q.id)||[];
        const r=a.items.get(q.id),other=a.strict.correct-(r==="correct"?1:0);
        ys.push({score:Number(r==="correct"),answered:r!=="unanswered",rest:a.strict.total>1?other/(a.strict.total-1):0});items.set(q.id,ys);
      }
    }
    return {p,score:ratio(correct,total),answered:ratio(answered,total)};
  });
  const itemStats=Object.fromEntries([...items].map(([id,rs])=>[id,{n:rs.length,correct:rs.reduce((n,r)=>n+r.score,0),unanswered:rs.filter(r=>!r.answered).length,difficulty:ratio(rs.reduce((n,r)=>n+r.score,0),rs.length),correctedItemTotalCorrelation:rs.length>=30?pearson(rs.map(r=>r.score),rs.map(r=>r.rest)):null,interval95:wilson(rs.reduce((n,r)=>n+r.score,0),rs.length)}]));
  const eligible=candidateScores.filter(x=>x.p.outcome.afterMocks&&["passed","failed"].includes(x.p.outcome.actual)&&x.p.outcome.prep==="only-site"&&x.p.attempts.length>=3);
  const pass=eligible.filter(x=>x.p.outcome.actual==="passed").length;
  const scoreBands=[[0,.6],[.6,.7],[.7,.8],[.8,.9],[.9,1.01]].map(([lo,hi])=>{
   const group=eligible.filter(x=>x.score>=lo&&x.score<hi),wins=group.filter(x=>x.p.outcome.actual==="passed").length,n=group.length;
   return {lowerInclusive:lo,upperExclusive:Math.min(hi,1),includesPerfect:hi>1,n,pass:wins,observedRate:n>=30?ratio(wins,n):null,interval95:n>=30?wilson(wins,n):null};
  });
  const paired=candidateScores.filter(x=>x.p.outcome.officialPracticePercent!==null);
  // Compare only same-code, first timed attempts within 7 days without intervening study.
  // The site score is the independent-scenario section of the specified site form,
  // not the cumulative score from several forms. The timing/conditions are self-reported.
  const benchmarkRows=candidateScores.flatMap(x=>{
    const b=x.p.outcome.officialBenchmark;if(!b)return [];
    const a=b.form===null?(x.p.attempts.length===1?x.p.attempts[0]:null):x.p.attempts.find(a=>a.form===b.form);
    if(!a||!b.firstTimed||!b.noStudyBetween||b.order==="unknown"||b.days===null||b.days>7||a.elapsed===null||!a.strict.total)return [];
    return [{...b,score:ratio(a.strict.correct,a.strict.total)}];
  });
  const benchmark=Object.fromEntries(["exam-percent","exam-scaled","exam-pass","questions-percent"].map(kind=>{
    const rows=benchmarkRows.filter(b=>b.kind===kind),n=rows.length,ready=n>=30;
    const values=rows.map(b=>kind==="exam-pass"?Number(b.value==="passed"):b.value);
    return [kind,{n,minimumSample:30,siteIndependentMedian:ready?median(rows.map(b=>b.score)):null,officialMedian:ready&&kind!=="exam-pass"?median(values):null,pearson:ready?pearson(rows.map(b=>b.score),values):null,pairedDifferencePercentagePoints:ready&&kind==="exam-percent"?mean(rows.map(b=>100*b.score-b.value)):null,officialPassRate:ready&&kind==="exam-pass"?mean(values):null}];
  }));
  results[code]={participants:ps.length,attempts:ps.reduce((n,p)=>n+p.attempts.length,0),formsWithData:new Set(ps.flatMap(p=>p.attempts.map(a=>a.form))).size,strictScoreMedian:median(candidateScores.map(x=>x.score)),strictAnsweredMedian:median(candidateScores.map(x=>x.answered)),elapsedSecondsMedian:median(elapsed),
   officialBenchmark:{groups:benchmark,excluded:candidateScores.filter(x=>x.p.outcome.officialBenchmark).length-benchmarkRows.length,criteria:"same exam code, specified eligible first site form, first timed official attempt, within 7 days, no intervening study, known order; self-reported. Question set and exam scores separate. No raw/scale conversion or equivalence claim."},
   officialPractice:{legacyUncontrolled:true,n:paired.length,pearson:paired.length>=30?pearson(paired.map(x=>x.score),paired.map(x=>x.p.outcome.officialPracticePercent)):null},
   outcome:{n:eligible.length,pass,fail:eligible.length-pass,observedRate:eligible.length>=30?ratio(pass,eligible.length):null,interval95:eligible.length>=30?wilson(pass,eligible.length):null,scorePassCorrelation:eligible.length>=30?pearson(eligible.map(x=>x.score),eligible.map(x=>Number(x.p.outcome.actual==="passed"))):null,minimumSampleForDescriptiveRate:30,scoreBands},
   itemsWithData:items.size,itemsWith30Responses:[...items.values()].filter(rs=>rs.length>=30).length,itemStats,calibrated:false,
   caveat:"Self-reported, non-random study sample; selection bias, confounders, form differences. At least three first forms, site-only self-report, real exam after mocks. Observed rate and Wilson interval are not an individualized probability or proof of equivalence."};
 }
 return {schema:VALIDATION_SCHEMA,version:MOCK_VERSION,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2);
 try{console.log(JSON.stringify(analyze(args.map(p=>JSON.parse(fs.readFileSync(p,"utf8")))),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
