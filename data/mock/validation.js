// Opt-in research export: no account identifier, response text, timestamps or AWS exam questions.
// Export is a local file only. Research participation is not necessary for normal study.
export const VALIDATION_SCHEMA=1;
export function buildObservation(session,states,deadline,minutes,now=Date.now()){
 const max=minutes*60;
 return {elapsedSeconds:Number.isFinite(deadline)?Math.min(max,Math.max(0,Math.round(max-(deadline-now)/1000))):null,
  items:session.map((q,i)=>({id:q.id,result:states[i]?.submitted?(states[i].correct?"correct":"incorrect"):"unanswered"}))};
}
export function makeExport(candidateId,records,outcome,consent){
 if(!consent)throw Error("検証データ出力への同意が必要です。");
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(candidateId))throw Error("匿名コードはランダムUUIDを使用してください。");
 if(!records.length)throw Error("評価対象の初回記録がありません。");
 const attempts=records.filter(r=>r.type==="dedicated-first"&&!r.priorRelated&&r.validation?.items?.length).map(r=>({exam:r.exam,version:r.mockVersion,form:r.set,elapsedSeconds:r.validation.elapsedSeconds,items:r.validation.items.map(({id,result})=>({id,result}))}));
 if(!attempts.length)throw Error("未接触の初回記録がありません。");
 if(!["unknown","passed","failed","not-taken"].includes(outcome.actual)||!["unknown","only-site","other-materials"].includes(outcome.prep))throw Error("受験結果または学習方法が不正です。");
 if(outcome.officialPracticePercent!==null&&(!Number.isFinite(outcome.officialPracticePercent)||outcome.officialPracticePercent<0||outcome.officialPracticePercent>100))throw Error("公式模試正答率は0〜100の値です。");
 if(outcome.actual!=="unknown"&&outcome.actual!=="not-taken"&&outcome.afterMocks!==true)throw Error("本試験が含めた模試の後であることを確認してください。");
 const exam=attempts[0].exam,version=attempts[0].version;
 if(attempts.some(a=>a.exam!==exam||a.version!==version)||new Set(attempts.map(a=>a.form)).size!==attempts.length)throw Error("同じ資格・版の初回記録のみ出力してください。");
 return {schema:VALIDATION_SCHEMA,candidateId,exam,version,consent:true,attempts,outcome:{actual:outcome.actual,prep:outcome.prep,officialPracticePercent:outcome.officialPracticePercent,afterMocks:outcome.afterMocks===true}};
}
