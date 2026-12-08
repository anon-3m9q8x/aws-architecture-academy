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
export function unseenPlan(bank,ex,seen,random=Math.random) {
 const targets=quotas(ex.domains,ex.real[0]);
 const available=targets.map((_,i)=>bank.filter(q=>q.exams?.[ex.code]?.[0]===i+1&&!seen.has(q.id)));
 const shortages=targets.map((n,i)=>Math.max(0,n-available[i].length));
 const selected=shortages.some(Boolean)?[]:shuffle(available.flatMap((qs,i)=>shuffle(qs,random).slice(0,targets[i])),random);
 return {targets,available:available.map(a=>a.length),shortages,selected};
}
export function diagnose(session,states,ex) {
 const domains=ex.domains.map(([name,weight],i)=>({name,weight,n:0,answered:0,correct:0}));
 const formats=[{name:"単一選択",n:0,answered:0,correct:0},{name:"複数選択",n:0,answered:0,correct:0}];
 session.forEach((q,i)=>{const s=states[i];for(const bucket of [domains[q.exams[ex.code][0]-1],formats[q.selectCount===1?0:1]]){
 bucket.n++;if(s.submitted){bucket.answered++;if(s.correct)bucket.correct++;}
 }});
 return {total:session.length,answered:domains.reduce((a,b)=>a+b.answered,0),correct:domains.reduce((a,b)=>a+b.correct,0),domains,formats};
}
export function readinessStatus(history) {
 const full=history.filter(r=>r.type==="unseen").slice(0,3);
 if(full.length<3)return "判定保留（初回本番形式を3回分実施）";
 return full.every(r=>r.correct/r.total>=.8&&r.domains.every(d=>d.n>0&&d.correct/d.n>=.7))?"サイト内の受験準備目安を達成":"要復習（3回とも全体80%・各分野70%が目安）";
}
