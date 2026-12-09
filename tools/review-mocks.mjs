// Reviewer packet for ALL questions, including related training.
// node tools/review-mocks.mjs export > review-packet.json
// node tools/review-mocks.mjs verify reviews.json [more.json ...]
// Independent reviewers must independently verify every correct AND incorrect
// option against authoritative sources; the tool validates records, not identity.
import {createHash} from "node:crypto";
import fs from "node:fs";
import {pathToFileURL} from "node:url";
import {dedicatedQuestions,MOCK_VERSION} from "../data/mock/current-forms.js";
import {grade,slotToken} from "../data/question-formats.js";
const criteria=["answerAccuracy","distractorValidity","singleBestOrExactCount","clarity","currentServiceLimits","examDomain","independenceClassification","advancedReasoning"];
const official=url=>{try{return ["docs.aws.amazon.com","aws.amazon.com","repost.aws"].includes(new URL(url).hostname)&&new URL(url).protocol==="https:";}catch{return false;}};
export function itemDigest(q){
 return createHash("sha256").update(JSON.stringify([q.id,q.prompt,q.choices.map(c=>[c.text,c.correct,c.explanation]),q.selectCount,q.format,q.slots,q.key,q.reasons,q.explanation,q.source,q.exams,q.scenarioFamily,q.decisionKeys,q.assessmentRole])).digest("hex");
}
export function lint(q){
 const flags=[];
 const correct=q.format?q.key?.map((v,i)=>slotToken(q,i,v)):q.choices.flatMap((c,i)=>c.correct?[i]:[]);
 if(!q.prompt||!q.explanation||!q.choices?.length||!correct||correct.length!==q.selectCount||!grade(q,new Set(correct)))flags.push("invalid-key");
 if(!q.format&&q.choices.some(c=>!c.explanation||!c.text))flags.push("missing-choice-explanation");
 if(q.format&&(!q.reasons||q.reasons.length!==q.slots?.length))flags.push("missing-slot-explanation");
 if(new Set(q.choices.map(c=>c.text)).size!==q.choices.length)flags.push("duplicate-choice");
 if(!official(q.source))flags.push("non-official-source-url");
 if(q.assessmentRole==="related")flags.push("related-not-independent");
 if(!q.scenarioIndependent)flags.push("scenario-independence-unconfirmed");
 return flags;
}
export function packet(){
 return {version:MOCK_VERSION,instructions:"Review each item without relying on supplied correct flags. Verify every option with official AWS documentation and exact service conditions; flag ambiguous or duplicate items. Reviewer must not be the item author. A second independent reviewer must also approve. This file contains answers; keep outside learner-facing practice.",
 criteria,items:dedicatedQuestions.map(q=>({id:q.id,digest:itemDigest(q),qualification:Object.keys(q.exams)[0],form:q.mockSet,domain:q.domain,role:q.assessmentRole,scenarioIndependent:!!q.scenarioIndependent,scenarioFamily:q.scenarioFamily,decisionKeys:q.decisionKeys??[],prompt:q.prompt,choices:q.choices,format:q.format??null,selectCount:q.selectCount,slots:q.slots??null,key:q.key??null,reasons:q.reasons??null,explanation:q.explanation,source:q.source,flags:lint(q),reviewTemplate:{id:q.id,digest:itemDigest(q),reviewerId:"",independentOfAuthor:false,reviewedAt:"",decision:"pending",checks:Object.fromEntries(criteria.map(k=>[k,false])),evidence:[],notes:""}}))};
}
export function verify(submissions){
 const items=new Map(dedicatedQuestions.map(q=>[q.id,q])), reviews=new Map(),invalid=[];
 for(const list of submissions){
  if(!Array.isArray(list))throw Error("Review file must be a JSON array of records");
  for(const r of list){
   if(!r||typeof r!=="object"){invalid.push({reason:"invalid record"});continue;}
   const q=items.get(r.id),k=r.id+":"+r.reviewerId;
   if(!q||r.digest!==itemDigest(q)||typeof r.reviewerId!=="string"||!/^[A-Za-z0-9_-]{3,64}$/.test(r.reviewerId)||r.independentOfAuthor!==true||!/^\d{4}-\d{2}-\d{2}$/.test(r.reviewedAt)||!["approved","revise","reject"].includes(r.decision)||!Array.isArray(r.evidence)||!r.evidence.length||r.evidence.some(url=>!official(url))||typeof r.notes!=="string"||!r.notes.trim()||!r.checks||criteria.some(c=>typeof r.checks[c]!=="boolean")||r.decision==="approved"&&criteria.some(c=>r.checks[c]!==true)||reviews.has(k)){
    invalid.push({id:r.id,reviewerId:r.reviewerId,reason:"invalid, stale, duplicate or incomplete record"});continue;
   }
   reviews.set(k,r);
  }
 }
 const status=dedicatedQuestions.map(q=>{
  const rs=[...reviews.values()].filter(r=>r.id===q.id);
  const reject=rs.some(r=>r.decision!=="approved");
  return {id:q.id,digest:itemDigest(q),status:reject?"changes-required":rs.length>=2?"two-reviewer-approved":rs.length===1?"one-reviewer-approved":"pending",reviewerCount:rs.length,flags:lint(q)};
 });
 return {version:MOCK_VERSION,invalid,status,counts:Object.fromEntries(["pending","one-reviewer-approved","two-reviewer-approved","changes-required"].map(k=>[k,status.filter(s=>s.status===k).length])),warning:"Submission validation does not authenticate reviewer identity or prove technical accuracy. Any content change invalidates its hash; no automatic claims of independent review."};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
 const [mode,...files]=process.argv.slice(2);
 if(mode==="export")console.log(JSON.stringify(packet(),null,2));
 else if(mode==="verify"){const result=verify(files.map(file=>JSON.parse(fs.readFileSync(file,"utf8"))));console.log(JSON.stringify(result,null,2));if(result.invalid.length)process.exitCode=1;}
 else throw Error("Use export or verify");
 }catch(e){console.error(e.message);process.exitCode=1;}
}
