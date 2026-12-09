// Inventory of current learner-facing questions. A URL is never proof of accuracy.
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import fs from "node:fs";
import {questions} from "../data/questions.js";
import {serviceQuestions} from "../data/service-questions.js";
import {specialistQuestions} from "../data/mock/specialist-cases.js";
import {expertQuestions} from "../data/expert-questions.js";
import {reservedQuestions} from "../data/readiness-cases.js";
import {dedicatedQuestions} from "../data/mock/current-forms.js";
import {loadComposite,COMPOSITE_COUNTS} from "../data/composite-questions.js";
import {BUILD} from "../data/build.js";

import {LAB_QUESTIONS} from "../data/command-lab/index.js";
import {byId} from "../services.js";
import {servicesIn} from "../data/service-terms.js";
import {grade,slotToken} from "../data/question-formats.js";
import {TECHNICAL_REVIEWS} from "../data/technical-review.js";
export const digest=q=>createHash("sha256").update(JSON.stringify(q)).digest("hex");
export function isOfficial(u){try{const x=new URL(u);return x.protocol==="https:"&&["docs.aws.amazon.com","aws.amazon.com","repost.aws"].includes(x.hostname)&&!x.username&&!x.password;}catch{return false;}}
const urls=xs=>[...new Set(xs.flat(Infinity).map(x=>typeof x==="string"?x:x?.url).filter(isOfficial))];
export async function inventory(){
 const composite=(await Promise.all(Object.keys(COMPOSITE_COUNTS).map(loadComposite))).flat();
 const groups={qualification:questions,service:serviceQuestions,expert:[...expertQuestions,...specialistQuestions],reserved:reservedQuestions,mock:dedicatedQuestions,composite,build:BUILD,command:LAB_QUESTIONS};
 const ids=new Set(),items=[];
 for(const [group,qs] of Object.entries(groups))for(const q of qs){
  if(ids.has(q.id))throw Error("duplicate ID "+q.id);ids.add(q.id);
  const references=urls([q.source,q.sources,q.refs,q.references]);
  const mentioned=servicesIn(q.prompt||q.scenario||"",...(group!=="command"&&Array.isArray(q.choices)?q.choices.map(c=>c.text||""):[]),q.explanation||"");
  const candidates=urls([references,byId.get(q.service)?.doc,...mentioned.map(id=>byId.get(id)?.doc)]);
  const flags=[];
  if(q.choices&&group!=="command"&&group!=="build"){
   const answers=q.format?q.key?.map((v,i)=>slotToken(q,i,v)):q.choices.flatMap((c,i)=>c.correct?[i]:[]);
   if(!q.prompt||!q.explanation||!answers||answers.length!==q.selectCount||!grade(q,new Set(answers)))flags.push("answer-structure");
   if(!q.format&&q.choices.some(c=>!c.correct&&!c.explanation?.trim()))flags.push("missing-distractor-reason");
   if(!q.format&&q.choices.some(c=>c.correct&&!c.explanation?.trim()))flags.push("missing-explicit-correct-choice-reason");
   if(q.format&&(!q.reasons||q.reasons.length!==q.slots?.length))flags.push("missing-slot-reason");
  }
  const review=TECHNICAL_REVIEWS[q.id];
  items.push({id:q.id,group,exam:Object.keys(q.exams||{}),digest:digest(q),references,candidates,flags,review:review||null,question:q});
 }
 return items;
}
export function audit(items,hashes){
 const invalid=[],stats={};
 for(const i of items){
  const s=stats[i.group]??={total:0,officialReference:0,referenceCandidateOnly:0,aiReviewed:0,pending:0,missingDistractorReason:0,missingExplicitCorrectReason:0,invalidAnswer:0};
  s.total++;if(i.references.length)s.officialReference++;else if(i.candidates.length)s.referenceCandidateOnly++;
  if(i.flags.includes("missing-distractor-reason"))s.missingDistractorReason++;
  if(i.flags.includes("missing-explicit-correct-choice-reason"))s.missingExplicitCorrectReason++;
  if(i.flags.includes("answer-structure"))s.invalidAnswer++;
  if(i.review){
   const r=i.review;
   if(hashes[i.id]!==i.digest||!r.sources.length||r.sources.some(u=>!isOfficial(u))||!r.note||r.optionNotes.length!==i.question.choices?.length||r.optionNotes.some(n=>!n.trim()))invalid.push(i.id);
   else s.aiReviewed++;
  }else s.pending++;
 }
 for(const id of Object.keys(hashes))if(!items.some(i=>i.id===id&&i.review))invalid.push(id);
 return {stats,invalid,total:items.length,aiReviewed:Object.values(stats).reduce((n,s)=>n+s.aiReviewed,0),pending:Object.values(stats).reduce((n,s)=>n+s.pending,0),independentlyReviewed:0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const items=await inventory(),hashes=JSON.parse(fs.readFileSync(new URL("../data/technical-review-digests.json",import.meta.url),"utf8")),report=audit(items,hashes);
 const mode=process.argv[2]||"summary";
 if(mode==="summary")console.log(JSON.stringify(report,null,2));
 else if(mode==="export")console.log(JSON.stringify({report,items},null,2));
 else throw Error("Use summary or export");
 if(report.invalid.length)process.exitCode=1;
}
