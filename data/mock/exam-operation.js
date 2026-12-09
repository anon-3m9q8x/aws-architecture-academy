import {quotas,shuffle} from "../../readiness-engine.js";
// Training-only hidden unscored selection. Never use the simulated subset for
// calibration or represent the resulting raw proportion as a scaled AWS score.
export function chooseScored(questions,ex,random=Math.random){
 const counts=quotas(ex.domains,ex.scored);
 return counts.flatMap((n,i)=>shuffle(questions.filter(q=>q.exams[ex.code][0]===i+1),random).slice(0,n).map(q=>q.id));
}
export function simulationScore(questions,states,scoredIds){
 if(!Array.isArray(scoredIds)||!scoredIds.length||new Set(scoredIds).size!==scoredIds.length)return null;
 const keys=new Set(scoredIds);
 if(scoredIds.some(id=>!questions.some(q=>q.id===id)))return null;
 return {scored:scoredIds.length,unscored:questions.length-scoredIds.length,
  correct:questions.filter((q,i)=>keys.has(q.id)&&states[i]?.submitted&&states[i]?.correct).length};
}
// Only clean observed standalone results, not labels or a pass-probability model.
export function readinessEvidence(records,exam,questionMap){
 const usable=records.filter(r=>r.type==="dedicated-first"&&!r.priorRelated&&r.exam===exam.code&&r.validation?.items?.length&&r.slices?.strict?.total);
 const rates=[],times=[],domain=exam.domains.map(([name])=>({name,n:0,correct:0}));
 let total=0,correct=0;
 for(const r of usable){
  const s=r.slices.strict;total+=s.total;correct+=s.correct;rates.push(100*s.correct/s.total);
  if(Number.isFinite(r.validation.elapsedSeconds))times.push(r.validation.elapsedSeconds);
  for(const {id,result} of r.validation.items){
   const q=questionMap.get(id);if(!q?.scenarioIndependent)continue;
   const d=domain[q.exams[exam.code][0]-1];if(d){d.n++;if(result==="correct")d.correct++;}
  }
 }
 const pct=(a,b)=>b?Math.round(a/b*100):null;
 return {forms:usable.length,total,accuracy:pct(correct,total),min:rates.length?Math.round(Math.min(...rates)):null,
  max:rates.length?Math.round(Math.max(...rates)):null,meanMinutes:times.length?Math.round(times.reduce((a,b)=>a+b,0)/times.length/60):null,
  domains:domain.map(d=>({...d,percent:pct(d.correct,d.n)}))};
}
