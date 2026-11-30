// 操作型ラボ(Phase 4)と障害対応ケース(Phase 5)の一覧。仕様: engine/LAB-SPEC.md
import { LAB as sgNacl } from "./labs/sg-nacl.js?v=20261130g";
import { LAB as vpcRoute } from "./labs/vpc-route.js?v=20261130g";
import { LAB as asg } from "./labs/asg.js?v=20261130g";
import { LAB as sqs } from "./labs/sqs.js?v=20261130g";
import { LAB as cloudfront } from "./labs/cloudfront.js?v=20261130g";
import { LAB as iam } from "./labs/iam.js?v=20261130g";
import { CASE as F01 } from "./faults/F01.js?v=20261130g";
import { CASE as F03 } from "./faults/F03.js?v=20261130g";
import { CASE as F04 } from "./faults/F04.js?v=20261130g";
import { CASE as F05 } from "./faults/F05.js?v=20261130g";
import { CASE as F07 } from "./faults/F07.js?v=20261130g";
import { CASE as F10 } from "./faults/F10.js?v=20261130g";

export const LABS = [sgNacl, vpcRoute, asg, sqs, cloudfront, iam];
export const FAULTS = [F01, F03, F04, F05, F07, F10];
export const labById = new Map(LABS.map((l) => [l.id, l]));
/** このサービスで使えるラボと障害対応ケース */
export function labsFor(svc) {
  const labs = LABS.filter((l) => (l.services || []).includes(svc));
  const faults = FAULTS.filter((f) => (labById.get(f.lab)?.services || []).includes(svc) || (f.services || []).includes(svc));
  return { labs, faults };
}
