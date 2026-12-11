// Keep V4 IDs and historic sets intact; associate pilot sets are separate banks.
import {dedicatedSets as v4Sets,dedicatedQuestions as v4Questions,MOCK_VERSION,mockSetStatus as v4Status} from "../dedicated-mocks.js?v=20261211audit";
import {associateSets,associateQuestions} from "./associate-pilot.js?v=20261211audit";
export {MOCK_VERSION} from "../dedicated-mocks.js?v=20261211audit";
export const dedicatedSets={...v4Sets,...associateSets};
export const dedicatedQuestions=[...v4Questions,...associateQuestions];
export const readinessCodes=Object.keys(dedicatedSets);
export function mockSetStatus(set,seen,history){
 if(!set.pilot)return v4Status(set,seen,history);
 const records=history.filter(r=>r.exam===set.exam&&r.set===set.number&&r.mockVersion===MOCK_VERSION);
 return {started:!!records.length||set.questions.some(q=>seen.has(q.id)),first:records.find(r=>r.type==="dedicated-first"),retry:records.find(r=>r.type==="dedicated-retry"),priorRelated:false};
}
