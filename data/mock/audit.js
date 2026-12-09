// Structure audit only: none of these metrics measure psychometric difficulty.
import {quotas} from "../../readiness-engine.js";
const avg=(nums)=>nums.length?Math.round(nums.reduce((a,b)=>a+b,0)/nums.length):0;
const median=values=>{const xs=[...values].sort((a,b)=>a-b);return xs.length?Math.round((xs[Math.floor((xs.length-1)/2)]+xs[Math.floor(xs.length/2)])/2):0;};
export function questionMetrics(qs){
 const formats={single:0,multi:0,matching:0,ordering:0};
 for(const q of qs)formats[q.format|| (q.selectCount===1?"single":"multi")]++;
 return {n:qs.length,formats,medianPrompt:median(qs.map(q=>q.prompt.length)),medianOptions:median(qs.map(q=>q.choices.reduce((n,c)=>n+c.text.length,0))),meanOptions:avg(qs.map(q=>q.choices.length))};
}
// Official guide structure as checked 2026-12-08. Distribution of formats is NOT published.
export const GUIDE_SPECS={
 "DEA-C01":{total:65,minutes:130,scored:50,weights:[34,26,22,18],formats:["single","multi"]},
 "MLA-C02":{total:65,minutes:130,scored:50,weights:[28,24,24,24],formats:["single","multi"]},
 "SAP-C03":{total:75,minutes:180,scored:65,weights:[25,25,15,15,20],formats:["single","multi"]},
 "DOP-C02":{total:75,minutes:180,scored:65,weights:[22,17,15,15,14,17],formats:["single","multi"]},
 "AIP-C01":{total:75,minutes:180,scored:65,weights:[31,26,20,12,11],formats:["single","multi"]},
 "ANS-C01":{total:65,minutes:170,scored:50,weights:[30,26,20,24],formats:["single","multi","matching"]},
 "SCS-C03":{total:65,minutes:170,scored:50,weights:[16,14,18,20,18,14],formats:["single","multi","matching","ordering"]}
};
export function auditMock(ex,sets,expert=[]){
 const guide=GUIDE_SPECS[ex.code];
 const qs=sets.flatMap(s=>s.questions), metric=questionMetrics(qs);
 const challenge=questionMetrics(expert.filter(q=>q.exams?.[ex.code]));
 const roles={standalone:0,"decision-core":0,related:0}, coreKeys=new Set(), repetitions=new Map();
 let duplicateCoreKeys=0, duplicateStrictFamilies=0, formatViolations=0;
 const formAudit=sets.map(set=>{
  const families=new Set(), keys=new Set();
  for(const q of set.questions){
   const role=q.assessmentRole;
   if(role in roles)roles[role]++;
   const f=q.format||(q.selectCount===1?"single":"multi");
   if(!guide.formats.includes(f))formatViolations++;
   if(q.scenarioIndependent&&q.scenarioFamily!==undefined){
    if(families.has(q.scenarioFamily))duplicateStrictFamilies++;
    families.add(q.scenarioFamily);
   }
   for(const k of q.decisionKeys||[]){
    repetitions.set(k,(repetitions.get(k)||0)+1);
    if(role!=="related"){
     if(keys.has(k)||coreKeys.has(k))duplicateCoreKeys++;
     keys.add(k);coreKeys.add(k);
    }
   }
  }
  const domainCounts=ex.domains.map((_,i)=>set.questions.filter(q=>q.exams[ex.code][0]===i+1).length);
  const target=quotas(guide.weights.map((w,i)=>[String(i),w]),guide.total);
  return {number:set.number,n:set.questions.length,domainCounts,target,
   independent:set.questions.filter(q=>q.scenarioIndependent).length,
   core:set.questions.filter(q=>q.assessmentRole!=="related").length,
   standalone:set.questions.filter(q=>q.assessmentRole==="standalone").length,
   blueprint:domainCounts.every((n,i)=>n===target[i])&&set.questions.length===guide.total};
 });
 return {metric,challenge,roles,formAudit,duplicateCoreKeys,duplicateStrictFamilies,formatViolations,
  strict:formAudit.reduce((n,f)=>n+f.independent,0),coreKeys:coreKeys.size,
  repeatAppearances:[...repetitions.values()].reduce((n,v)=>n+Math.max(0,v-1),0),
  blueprint:ex.real[0]===guide.total&&ex.real[1]===guide.minutes&&sets.length===5&&formAudit.every(f=>f.blueprint)&&!formatViolations,
  difficultyCalibrated:false};
}
export function diagnosticSlices(session,states){
 const score=filter=>{
  const ids=session.flatMap((q,i)=>filter(q)?[i]:[]);
  return {total:ids.length,answered:ids.filter(i=>states[i]?.submitted).length,correct:ids.filter(i=>states[i]?.submitted&&states[i]?.correct).length};
 };
 return {strict:score(q=>q.scenarioIndependent),decisionCore:score(q=>q.assessmentRole!=="related"),related:score(q=>q.assessmentRole==="related")};
}
// Immutable sections prevent later related questions from cueing earlier scores.
export function partitionSession(session,shuffle){
 const slices=[
  session.filter(q=>q.scenarioIndependent),
  session.filter(q=>!q.scenarioIndependent&&q.assessmentRole!=="related"),
  session.filter(q=>q.assessmentRole==="related")
 ];
 return {questions:slices.flatMap(qs=>shuffle(qs)),boundaries:[slices[0].length,slices[0].length+slices[1].length,session.length]};
}
export function assessmentSection(boundaries,floor,n){
 const valid=[0,...(Array.isArray(boundaries)?boundaries:[])].filter(x=>Number.isInteger(x)&&x>=0&&x<=n);
 if(valid.length!==4||valid[0]!==0||valid[3]!==n||valid.some((x,i)=>i>0&&x<=valid[i-1])||!valid.slice(0,3).includes(floor))return {start:0,end:n,index:0,active:false};
 const index=valid.indexOf(floor);
 return {start:floor,end:valid[index+1],index,active:true};
}
