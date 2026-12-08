export const UPPER = ["SAP-C03","DOP-C02","AIP-C01","ANS-C01","SCS-C03"];
export function shuffle(a, random=Math.random) {
 const out=[...a]; for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];} return out;
}
export function quotas(domains,n) {
 const parts=domains.map(([,w],i)=>({i,v:n*w/100}));
 const targets=parts.map(p=>Math.floor(p.v)); let left=n-targets.reduce((a,b)=>a+b,0);
 for(const p of [...parts].sort((a,b)=>(b.v%1)-(a.v%1)||a.i-b.i)) if(left>0){targets[p.i]++;left--;}
 return targets;
}
// Site training quotas, not published AWS format ratios. Exact domain quotas are retained.
const fmt=q=>q.format || (q.selectCount>1?"multi":"single");
const minima=(ex,n)=>UPPER.includes(ex.code)?[
 ["matching",ex.code==="ANS-C01"||ex.code==="SCS-C03"?2:0],
 ["ordering",ex.code==="SCS-C03"?2:0],
 ["multi",Math.ceil(n*.35)]
].filter(([,v])=>v>0):[];
export function mixedPlan(bank,ex,n=ex.real[0],random=Math.random) {
 const targets=quotas(ex.domains,n);
 const available=targets.map((_,i)=>shuffle(bank.filter(q=>q.exams?.[ex.code]?.[0]===i+1 && q.eligibleForBlindMock!==false && q.kind!=="composite"),random));
 const shortages=targets.map((v,i)=>Math.max(0,v-available[i].length));
 const required=minima(ex,n), formatShortages=[];
 // Allocate reserved formats via augmenting paths, respecting each domain's remaining capacity.
 const demand=required.flatMap(([f,k])=>Array(k).fill(f));
 const owned=targets.map(()=>[]), allocation=Array(demand.length).fill(-1);
 function place(i,visited) {
   const f=demand[i];
   const capacity=d=>available[d].filter(q=>fmt(q)===f).length-owned[d].filter(j=>demand[j]===f).length;
   const domains=targets.map((_,d)=>d).sort((a,b)=>capacity(b)/Math.max(1,targets[b])-capacity(a)/Math.max(1,targets[a]));
   for(const d of domains){
     if(visited.has(d))continue;
     const same=owned[d].filter(j=>demand[j]===f).length;
     if(same>=available[d].filter(q=>fmt(q)===f).length)continue;
     visited.add(d);
     if(owned[d].length<targets[d]){owned[d].push(i);allocation[i]=d;return true;}
     for(const j of [...owned[d]]) if(place(j,visited)){
       owned[d].splice(owned[d].indexOf(j),1,i);allocation[i]=d;return true;
     }
   }
   return false;
 }
 for(let i=0;i<demand.length;i++) if(!place(i,new Set())) break;
 for(const [f,k] of required){
   const got=demand.filter((x,i)=>x===f&&allocation[i]>=0).length;
   if(got<k)formatShortages.push(({"matching":"対応付け","ordering":"並べ替え","multi":"複数選択"}[f])+": "+got+"/"+k+"問");
 }
 let selected=[];
 if(!shortages.some(Boolean)&&!formatShortages.length){
   for(let d=0;d<targets.length;d++){
     const chosen=[];
     for(const j of owned[d])chosen.push(available[d].find(q=>fmt(q)===demand[j]&&!chosen.includes(q)));
     // Keep rare formats available for later independent sets.
     for(const q of [...available[d]].sort((a,b)=>Number(fmt(a)!=="single")-Number(fmt(b)!=="single") || Number(!!a.format)-Number(!!b.format))) if(chosen.length<targets[d]&&!chosen.includes(q))chosen.push(q);
     selected.push(...chosen);
   }
   selected=shuffle(selected,random);
 }
 return {targets,available:available.map(a=>a.length),shortages,formatShortages,selected};
}
export function unseenPlan(bank,ex,seen,random=Math.random) {
 const eligible=bank.filter(q=>!seen.has(q.id));
 const first=mixedPlan(eligible,ex,ex.real[0],random);
 // Count actual constructible disjoint sets with the same constraints.
 let remaining=eligible, plan=first,sets=0;
 while(plan.selected.length){sets++;const ids=new Set(plan.selected.map(q=>q.id));remaining=remaining.filter(q=>!ids.has(q.id));plan=mixedPlan(remaining,ex,ex.real[0],random);}
 return {...first,sets};
}
export function diagnose(session,states,ex) {
 const domains=ex.domains.map(([name,weight],i)=>({name,weight,n:0,answered:0,correct:0}));
 const formats=["単一選択","複数選択","対応付け","並べ替え"].map(name=>({name,n:0,answered:0,correct:0}));
 session.forEach((q,i)=>{const s=states[i];for(const bucket of [domains[q.exams[ex.code][0]-1],formats[q.format==="matching"?2:q.format==="ordering"?3:q.selectCount===1?0:1]]){
 bucket.n++;if(s.submitted){bucket.answered++;if(s.correct)bucket.correct++;}
 }});
 return {total:session.length,answered:domains.reduce((a,b)=>a+b.answered,0),correct:domains.reduce((a,b)=>a+b.correct,0),domains,formats:formats.filter(f=>f.n)};
}
export function readinessStatus(history) {
 const full=history.filter(r=>(r.type==="unseen"||r.type==="dedicated-first")).slice(0,3);
 if(full.length<3)return "判定保留（初回本番形式を3回分実施）";
 return full.every(r=>r.correct/r.total>=.8&&r.domains.every(d=>d.n>0&&d.correct/d.n>=.7))?"サイト内の受験準備目安を達成":"要復習（3回とも全体80%・各分野70%が目安）";
}
