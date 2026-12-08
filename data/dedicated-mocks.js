import {RAW} from "./mock/scenarios.js";
import {calculated} from "./mock/calculation.js";
import {ordering} from "./mock/ordering.js";
import {examByCode} from "./exams.js";
import {UPPER,quotas,shuffle} from "../readiness-engine.js";

const decks=RAW.map((raw,index)=>{
 const [head,...body]=raw.split("\n");
 const [family,domain,context,src]=head.split("|");
 const cards=body.map(line=>{const [req,action,reason]=line.split("=>");if(!req||!action||!reason)throw Error("Invalid scenario "+index);return {req,action,reason};});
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
function question(deck,ids,bundle,random){
 const {domain,context,cards,src,index}=deck;
 const conditions=ids.map((id,i)=>"【条件"+(i+1)+"】"+cards[id].req).join("\n");
 const reasons=ids.map(id=>cards[id].req+"："+cards[id].reason);
 const other=cards.map((_,i)=>i).filter(i=>!ids.includes(i));
 const explain=reasons.join("\n");
 let choices;
 if(bundle){
  const sets=[ids,...shuffle(other,random).slice(0,3).map((x,i)=>ids.map((id,j)=>j===i%ids.length?x:id).sort((a,b)=>a-b))];
  choices=sets.map((set,i)=>choice(set.map(id=>cards[id].action).join(" ＋ "),i===0,i===0?explain:"不足する条件："+ids.filter(id=>!set.includes(id)).map(id=>cards[id].req).join("・")+"。追加した対策は「"+cards[set.find(id=>!ids.includes(id))].req+"」向け。"));
 }else{
  choices=cards.map((c,i)=>choice(c.action,ids.includes(i),ids.includes(i)?c.reason:"別の要件（"+c.req+"）への対策。今回指定された条件に必要な対策ではない。"));
 }
 return {domain,topic:bundle?"複数制約の統合設計":"複数制約の設計判断",src,scenarioFamily:index,prompt:context+"\n"+conditions+"\n"+(bundle?"提示された全条件を過不足なく満たす対策の組み合わせを1つ選べ。":"提示された条件に必要な対策を"+ids.length+"つ選べ。他の既存要件は変更しない。"),choices:shuffle(choices,random),selectCount:bundle?1:ids.length,explanation:explain};
}
function matching(deck,random){
 const {domain,context,cards,src,index}=deck;
 const selected=shuffle(cards,random).slice(0,4);
 const choices=shuffle(cards,random).map(c=>choice(c.action,false,c.reason));
 return {domain,topic:"要件と実装の対応判定",src,scenarioFamily:index,format:"matching",selectCount:4,slots:selected.map(c=>c.req),key:selected.map(c=>choices.findIndex(x=>x.text===c.action)),choices,reasons:selected.map(c=>c.reason),prompt:context+"\n次の4要件に対し、実装候補6個からそれぞれ最適なものを1つずつ対応付けよ。余分な2候補は使用しない。\n"+selected.map(c=>"・"+c.req).join("\n"),explanation:selected.map(c=>c.req+"："+c.reason).join("\n")};
}
function build(code){
 const ex=examByCode.get(code),family=ex.family,random=seeded(20261208+UPPER.indexOf(code)*73);
 const pool=decks.filter(d=>d.family===family);
 const domainPools=ex.domains.map((_,i)=>pool.filter(d=>d.domain===i+1).map(deck=>({deck,pairs:shuffle(combinations(6,2),random),triples:shuffle(combinations(6,3),random),used:0})));
 const formats=["bundle","two","three","bundle","two","three","bundle","two","three","two"];
 const sets=[];
 for(let number=1;number<=5;number++){
  const items=calculated(code,number);
  if(family==="ANS"||family==="SCS")items.push(...pool.slice((number-1)*2,number*2).map(d=>matching(d,random)));
  if(family==="SCS")items.push(...ordering(number));
  const targets=quotas(ex.domains,ex.real[0]);
  for(let d=0;d<targets.length;d++){
   const p=domainPools[d],remaining=targets[d]-items.filter(q=>q.domain===d+1).length;
   for(let i=0;i<remaining;i++){
    const fmt=formats[(i+d+number)%formats.length],prefer=fmt==="three"?"triples":fmt==="two"?"pairs":(i%2?"pairs":"triples");
    const candidates=p.filter(x=>x[prefer].length).sort((a,b)=>a.used-b.used);
    const card=candidates[0]||p.filter(x=>x.pairs.length||x.triples.length).sort((a,b)=>a.used-b.used)[0];
    if(!card)throw Error("No unique scenario combinations "+code+" "+d);
    const ids=(card[prefer].length?card[prefer]:card[prefer==="pairs"?"triples":"pairs"]).pop();
    card.used++;
    items.push(question(card.deck,ids,fmt==="bundle",random));
   }
  }
  const questions=shuffle(items,random).map((q,i)=>({...q,id:code+"-MOCK-"+String(number).padStart(2,"0")+"-"+String(i+1).padStart(3,"0"),kind:"reserved",mockSet:number,difficulty:4,domain:ex.domains[q.domain-1][0],exams:{[code]:[q.domain,"common"]},source:"https://docs.aws.amazon.com/"+q.src,sources:[{title:"参考AWS公式資料",url:"https://docs.aws.amazon.com/"+q.src},{title:"試験ガイド",url:ex.guide}],verification:{status:"AI作成・独立技術査読前",note:"高難度を狙った専用問題。実試験との難易度比較は未校正。"}}));
  sets.push({exam:code,number,questions});
 }
 return sets;
}
export const dedicatedSets=Object.fromEntries(UPPER.map(code=>[code,build(code)]));
export const dedicatedQuestions=Object.values(dedicatedSets).flatMap(sets=>sets.flatMap(s=>s.questions));
export const isDedicated=type=>type==="dedicated-first"||type==="dedicated-retry";
export function mockSetStatus(set,seen,history){
 const records=history.filter(r=>r.exam===set.exam&&r.set===set.number&&isDedicated(r.type));
 const first=records.find(r=>r.type==="dedicated-first");
 const retry=records.find(r=>r.type==="dedicated-retry");
 return {started:!!records.length||set.questions.some(q=>seen.has(q.id)),first,retry};
}
export const scenarioCount=decks.length;
