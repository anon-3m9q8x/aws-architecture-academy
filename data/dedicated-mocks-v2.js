import {RAW} from "./mock/scenarios.js";
import {EXTRA} from "./mock/scenarios-v2.js";
import {CONTRASTS} from "./mock/contrasts.js";
import {extraEvidence} from "./mock/case-evidence-extra.js";
import {evidenceCases} from "./mock/case-evidence.js";
import {ordering} from "./mock/ordering.js";
import {dedicatedQuestions as legacyQuestions} from "./dedicated-mocks-legacy.js";
import {examByCode} from "./exams.js";
import {UPPER,quotas,shuffle} from "../readiness-engine.js";

export const MOCK_VERSION=2;
export {legacyQuestions};
const decks=[...RAW,...EXTRA].map((raw,index)=>{
 const [head,...body]=raw.split("\n");
 const [family,domain,context,src]=head.split("|");
 const cards=body.map((line,i)=>{
   const [req,action,reason,bad=CONTRASTS[index]?.[i]?.[0],whyBad=CONTRASTS[index]?.[i]?.[1]]=line.split("=>");
   if(!req||!action||!reason||!bad||!whyBad||bad===action)throw Error("Invalid scenario "+index+" "+i);
   return {req,action,reason,bad,whyBad};
 });
 if(cards.length!==6)throw Error("Invalid scenario length "+index);
 return {family,domain:+domain,context,src,cards,index};
});
function combinations(n,r,start=0,path=[]){
 if(r===0)return [path];
 return Array.from({length:n-start-r+1},(_,i)=>i+start).flatMap(i=>combinations(n,r-1,i+1,[...path,i]));
}
function seeded(seed){
 let x=seed>>>0;
 return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
}
const choice=(text,correct,explanation)=>({text,correct,explanation,marks:[]});
const summarize=cards=>cards.map(c=>c.req+"："+c.reason).join("\n");
// A wrong plan uses a deliberately plausible, independently authored near miss for one or more SAME requirements.
function question(deck,ids,bundle,random){
 const {domain,context,cards,src,index}=deck;
 const selected=ids.map(i=>cards[i]), conditions=selected.map((c,i)=>"【条件"+(i+1)+"】"+c.req).join("\n");
 const explain=summarize(selected);
 let choices;
 if(bundle){
  const variants=Array.from({length:2**ids.length-1},(_,i)=>i+1);
  // Ensure three distinct failure patterns. Assign alternatives independent of option order.
  const patterns=[0,...shuffle(variants,random).slice(0,3)];
  choices=patterns.map(mask=>{
   const parts=selected.map((c,i)=>mask&(1<<i)?c.bad:c.action);
   const failures=selected.flatMap((c,i)=>mask&(1<<i)?["条件"+(i+1)+"： "+c.whyBad]:[]);
   return choice(parts.join(" ＋ "),mask===0,mask===0?explain:failures.join("\n"));
  });
 }else{
  choices=selected.flatMap(c=>[choice(c.action,true,c.reason),choice(c.bad,false,c.whyBad)]);
  if(ids.length===2){
    // One additional credible but unrequested action is retained for a five-option multiple response.
    const extra=shuffle(cards.filter((_,i)=>!ids.includes(i)),random).find(c=>!choices.some(v=>v.text===c.action));
    if(extra)choices.push(choice(extra.action,false,"この案自体は「"+extra.req+"」への対策だが、今回指定された条件に必要な対策ではない。"));
  }
 }
 return {domain,topic:bundle?"代替設計案の比較":"複数条件の対策評価",src,scenarioFamily:index,decisionKeys:ids.map(i=>index+":"+i),contrastCount:bundle?3:ids.length,prompt:context+"\n"+conditions+"\n"+(bundle?"提示された全条件を満たす実装案を1つ選べ。各案の一部は妥当でも、全条件が成立するかを判断すること。":"指定された各条件を満たす最適な対策を"+ids.length+"つ選べ。既存の他要件は変更しない。"),choices:shuffle(choices,random),selectCount:bundle?1:ids.length,explanation:explain};
}
function matching(deck,random){
 const {domain,context,cards,src,index}=deck;
 const selected=shuffle(cards,random).slice(0,4);
 // Two near misses are plausible for particular rows, not unrelated actions.
 const distractors=shuffle(selected,random).slice(0,2);
 const choices=shuffle([...selected.map(c=>choice(c.action,false,c.reason)),...distractors.map(c=>choice(c.bad,false,c.whyBad))],random);
 return {domain,topic:"要件と実装の対応判定",src,scenarioFamily:index,decisionKeys:selected.map(c=>index+":"+cards.indexOf(c)),contrastCount:2,format:"matching",selectCount:4,slots:selected.map(c=>c.req),key:selected.map(c=>choices.findIndex(x=>x.text===c.action)),choices,reasons:selected.map(c=>c.reason),prompt:context+"\n次の4要件に対し、実装候補6個からそれぞれ最適なものを1つずつ対応付けよ。余分な2候補は使用しない。\n"+selected.map(c=>"・"+c.req).join("\n"),explanation:summarize(selected)};
}
function build(code){
 const ex=examByCode.get(code),family=ex.family,random=seeded(20261209+UPPER.indexOf(code)*73);
 const pool=decks.filter(d=>d.family===family);
 // Five form-exclusive scenario groups per domain. No group or decision-key is allowed to cross forms.
 const domainPools=ex.domains.map((_,i)=>{
   const p=shuffle(pool.filter(d=>d.domain===i+1),random);
   if(p.length!==5)throw Error("Need exactly five separate families "+code+" "+(i+1));
   return p;
 });
 const sets=[];
 for(let number=1;number<=5;number++){
  const allocated=domainPools.map(p=>p[number-1]);
  const items=[...evidenceCases(code,number),...extraEvidence(code,number)].map(q=>({...q,choices:shuffle(q.choices,random)}));
  if(family==="ANS"||family==="SCS"){
    // Rotate domains so matching covers different domains over the forms.
    const matchDomains=[(number-1)%allocated.length,number%allocated.length];
    items.push(...matchDomains.map(i=>matching(allocated[i],random)));
  }
  if(family==="SCS")items.push(...ordering(number).map(q=>({...q,workflowCase:code+"-"+number+"-"+q.topic})));
  const targets=quotas(ex.domains,ex.real[0]);
  for(let d=0;d<targets.length;d++){
   const deck=allocated[d],remaining=targets[d]-items.filter(q=>q.domain===d+1).length;
   if(remaining<0)throw Error("Evidence exceeds domain quota "+code+" "+d);
   const pairs=shuffle(combinations(6,2),random),triples=shuffle(combinations(6,3),random);
   // Near-equal single/multiple selection. Prefer 2- and 3-condition questions in rotation.
   for(let i=0;i<remaining;i++){
    const bundle=(i+number+d)%2===0,prefer=(i%3===0?"triples":"pairs");
    const ids=(prefer==="triples"?(triples.length?triples:pairs):(pairs.length?pairs:triples)).pop();
    if(!ids)throw Error("No unique combination "+code+" "+d);
    items.push(question(deck,ids,bundle,random));
   }
  }
  const questions=shuffle(items,random).map((q,i)=>({...q,id:code+"-MOCK-V2-"+String(number).padStart(2,"0")+"-"+String(i+1).padStart(3,"0"),kind:"reserved",mockSet:number,mockVersion:MOCK_VERSION,difficulty:4,domain:ex.domains[q.domain-1][0],exams:{[code]:[q.domain,"common"]},source:"https://docs.aws.amazon.com/"+q.src,sources:[{title:"参考AWS公式資料",url:"https://docs.aws.amazon.com/"+q.src},{title:"試験ガイド",url:ex.guide}],verification:{status:"高難度設計・個別技術査読対象",note:"別回に同一シナリオ群を再利用しない。回内の関連判断と共通技術論点は残る。実試験との難易度比較は未校正。"}}));
  sets.push({exam:code,number,version:MOCK_VERSION,scenarioFamilies:allocated.map(d=>d.index),questions});
 }
 return sets;
}
export const dedicatedSets=Object.fromEntries(UPPER.map(code=>[code,build(code)]));
export const dedicatedQuestions=Object.values(dedicatedSets).flatMap(sets=>sets.flatMap(s=>s.questions));
export const isDedicated=type=>type==="dedicated-first"||type==="dedicated-retry";
export const isCurrentDedicated=r=>isDedicated(r?.type)&&r?.mockVersion===MOCK_VERSION;
const legacyFamilyById=new Map(legacyQuestions.filter(q=>q.scenarioFamily!==undefined).map(q=>[q.id,q.scenarioFamily]));
export function mockSetStatus(set,seen,history){
 const records=history.filter(r=>r.exam===set.exam&&r.set===set.number&&isCurrentDedicated(r));
 const first=records.find(r=>r.type==="dedicated-first");
 const retry=records.find(r=>r.type==="dedicated-retry");
 // A v1 completion/abandonment may have exposed related question families. Do not mislabel this as a clean first score.
 const families=new Set(set.scenarioFamilies);
 const priorRelated=[...seen].some(id=>families.has(legacyFamilyById.get(id)));
 return {started:!!records.length||set.questions.some(q=>seen.has(q.id)),first,retry,priorRelated};
}
export const scenarioCount=decks.length;
export const decisionCount=decks.reduce((n,d)=>n+d.cards.length,0);
