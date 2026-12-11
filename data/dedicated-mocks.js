// V4 keeps old forms intact as history, then replaces one related multi-response
// per domain per form with an individually authored case. Never call related
// combinations independent or mark empirical difficulty from labels.
import {dedicatedSets as v3Sets,dedicatedQuestions as v3Questions,legacyQuestions as v3Legacy,scenarioCount,decisionCount,isDedicated,mockSetStatus as oldStatus} from "./dedicated-mocks-v3.js?v=20261211audit";
import {newCases} from "./mock/standalone-v4.js?v=20261211audit";
import {examByCode} from "./exams.js";
export {scenarioCount,decisionCount,isDedicated};
export const MOCK_VERSION=4;
export const legacyQuestions=[...v3Legacy,...v3Questions];
export const isCurrentDedicated=r=>isDedicated(r?.type)&&r?.mockVersion===MOCK_VERSION;
function mix(choices,seed){
 const out=[...choices];let x=seed>>>0;
 for(let i=out.length-1;i>0;i--){x=(Math.imul(x,1664525)+1013904223)>>>0;const j=x%(i+1);[out[i],out[j]]=[out[j],out[i]];}
 return out;
}
function rebuild(code,old){
 const ex=examByCode.get(code),questions=[...old.questions];
 for(const q of newCases(code,old.number)){
  const i=questions.findIndex(x=>x.assessmentRole==="related"&&!x.format&&x.selectCount>1&&x.exams[code][0]===q.domain);
  if(i<0)throw Error("No replaceable question "+code+" "+old.number+" "+q.domain);
  questions[i]={...q,domain:ex.domains[q.domain-1][0],choices:mix(q.choices,391+old.number*127+i*31),kind:"reserved",mockSet:old.number,difficulty:4,exams:{[code]:[q.domain,"common"]},source:"https://docs.aws.amazon.com/"+q.src,sources:[{title:"参考AWS公式資料",url:"https://docs.aws.amazon.com/"+q.src},{title:"試験ガイド",url:ex.guide}],verification:{status:"個別新規・第三者査読待ち",note:"現段階では出典候補の付与・構造検査のみ。技術査読と難度実測は未確定。"}};
 }
 return {...old,version:MOCK_VERSION,questions:questions.map((q,i)=>({...q,id:code+"-MOCK-V4-"+String(old.number).padStart(2,"0")+"-"+String(i+1).padStart(3,"0"),mockVersion:MOCK_VERSION}))};
}
export const dedicatedSets=Object.fromEntries(Object.entries(v3Sets).map(([code,sets])=>[code,sets.map(s=>rebuild(code,s))]));
export const dedicatedQuestions=Object.values(dedicatedSets).flatMap(sets=>sets.flatMap(s=>s.questions));
const oldForms=new Map(v3Questions.map(q=>[q.id,Object.keys(q.exams)[0]+":"+q.mockSet]));
export function mockSetStatus(set,seen,history){
 const records=history.filter(r=>r.exam===set.exam&&r.set===set.number&&isCurrentDedicated(r));
 const first=records.find(r=>r.type==="dedicated-first"),retry=records.find(r=>r.type==="dedicated-retry");
 const old=oldStatus(set,seen,history.filter(r=>r.mockVersion!==MOCK_VERSION));
 const priorRelated=old.priorRelated||old.started||[...seen].some(id=>oldForms.get(id)===set.exam+":"+set.number);
 return {started:!!records.length||set.questions.some(q=>seen.has(q.id)),first,retry,priorRelated};
}
