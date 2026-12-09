// Opt-in research export: no account identifier, response text, timestamps or AWS exam questions.
// Export is a local file only. Research participation is not necessary for normal study.
export const VALIDATION_SCHEMA=1;
export function buildObservation(session,states,deadline,minutes,now=Date.now()){
 const max=minutes*60;
 return {elapsedSeconds:Number.isFinite(deadline)?Math.min(max,Math.max(0,Math.round(max-(deadline-now)/1000))):null,
  items:session.map((q,i)=>({id:q.id,result:states[i]?.submitted?(states[i].correct?"correct":"incorrect"):"unanswered"}))};
}
// Keep the original schema readable. Benchmark is an optional, typed extension.
export function normalizeBenchmark(b){
 if(b==null)return null;
 const kinds=["exam-percent","exam-scaled","exam-pass","questions-percent"];
 if(!kinds.includes(b.kind)||!["unknown","before","after"].includes(b.order)||!(b.days===null||Number.isInteger(b.days)&&b.days>=0&&b.days<=365)||!(b.form==null||Number.isInteger(b.form)&&b.form>=1&&b.form<=5)||typeof b.firstTimed!=="boolean"||typeof b.noStudyBetween!=="boolean")throw Error("公式教材の受験条件が不正です。");
 const valid=b.kind==="exam-pass"?["passed","failed"].includes(b.value):Number.isFinite(b.value)&&b.value>=(b.kind==="exam-scaled"?100:0)&&b.value<=(b.kind==="exam-scaled"?1000:100);
 if(!valid)throw Error("公式教材の成績を表示どおり入力してください。尺度スコアを正答率に換算しないでください。");
 return {kind:b.kind,value:b.value,order:b.order,days:b.days,form:b.form??null,firstTimed:b.firstTimed,noStudyBetween:b.noStudyBetween};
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
 const benchmark=normalizeBenchmark(outcome.officialBenchmark);
 if(benchmark&&!(benchmark.form===null?attempts.length===1:attempts.some(a=>a.form===benchmark.form)))throw Error("公式教材と比較する初回記録を指定してください。");
 return {schema:VALIDATION_SCHEMA,candidateId,exam,version,consent:true,attempts,outcome:{actual:outcome.actual,prep:outcome.prep,officialPracticePercent:outcome.officialPracticePercent,officialBenchmark:benchmark,afterMocks:outcome.afterMocks===true}};
}
