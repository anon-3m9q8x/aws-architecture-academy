// Run on the repository: node tools/audit-mocks.mjs [--json]
// Similarity is lexical and cannot establish semantic independence or difficulty.
import {dedicatedSets} from "../data/dedicated-mocks.js";
import {dedicatedSets as previous} from "../data/dedicated-mocks-v3.js";
import {examByCode} from "../data/exams.js";
import {auditMock, questionMetrics} from "../data/mock/audit.js";
import expertRaw from "../data/expert/all.js";
const expert=expertRaw.map(q=>({...q,exams:{[q.id.split("-").slice(0,2).join("-")]:[q.domain]}}));
function grams(s){
 s=s.normalize("NFKC").toLowerCase().replace(/最も適切な対策を2つ選択してください。|提示された全条件を満たす実装案を1つ選べ。各案の一部は妥当でも、全条件が成立するかを判断すること。|指定された各条件を満たす最適な対策を[23]つ選べ。既存の他要件は変更しない。/g,"").replace(/[\s\p{P}]/gu,"");
 return new Set([...s].slice(2).map((_,i)=>s.slice(i,i+3)));
}
function near(qs){
 const g=qs.map(q=>grams(q.prompt)), out={pairs:0,threshold:0.65};
 for(let i=0;i<g.length;i++)for(let j=i+1;j<g.length;j++){
  const a=g[i],b=g[j];if(Math.min(a.size,b.size)<0.65*Math.max(a.size,b.size))continue;
  let common=0;for(const k of a)if(b.has(k))common++;
  if(common/(a.size+b.size-common)>=0.65)out.pairs++;
 }
 return out;
}
const results={};
for(const [code,sets] of Object.entries(dedicatedSets)){
 const q=sets.flatMap(s=>s.questions),old=previous[code].flatMap(s=>s.questions);
 const audit=auditMock(examByCode.get(code),sets,expert);
 const strict=q.filter(q=>q.scenarioIndependent);
 results[code]={...audit,prior:questionMetrics(old),lexicalNearPairs:{previous:near(old),full:near(q),strict:near(strict)}};
}
const report={version:4,method:"2026-12-08: blueprint, choice counts, median character lengths, disjoint metadata, normalized prompt trigram Jaccard >= 0.65. Does not measure semantic equivalence or difficulty.",results};
console.log(JSON.stringify(report,null,2));
if(Object.values(results).some(r=>!r.blueprint||r.duplicateCoreKeys||r.duplicateStrictFamilies))process.exitCode=1;
