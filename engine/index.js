// 操作型ラボ(Phase 4)と障害対応ケース(Phase 5)の一覧。仕様: engine/LAB-SPEC.md
import { LAB as sgNacl } from "./labs/sg-nacl.js?v=20261130h";
import { LAB as vpcRoute } from "./labs/vpc-route.js?v=20261130h";
import { LAB as asg } from "./labs/asg.js?v=20261130h";
import { LAB as sqs } from "./labs/sqs.js?v=20261130h";
import { LAB as cloudfront } from "./labs/cloudfront.js?v=20261130h";
import { LAB as iam } from "./labs/iam.js?v=20261130h";
import { LAB as alb } from "./labs/alb.js?v=20261130h";
import { LAB as lambda } from "./labs/lambda.js?v=20261130h";
import { LAB as dbFailover } from "./labs/db-failover.js?v=20261130h";
import { LAB as vpce } from "./labs/vpce.js?v=20261130h";
import { LAB as route53 } from "./labs/route53.js?v=20261130h";
import { LAB as kms } from "./labs/kms.js?v=20261130h";
import { LAB as dynamodb } from "./labs/dynamodb.js?v=20261130h";
import { CASE as F01 } from "./faults/F01.js?v=20261130h";
import { CASE as F02 } from "./faults/F02.js?v=20261130h";
import { CASE as F03 } from "./faults/F03.js?v=20261130h";
import { CASE as F04 } from "./faults/F04.js?v=20261130h";
import { CASE as F05 } from "./faults/F05.js?v=20261130h";
import { CASE as F06 } from "./faults/F06.js?v=20261130h";
import { CASE as F07 } from "./faults/F07.js?v=20261130h";
import { CASE as F08 } from "./faults/F08.js?v=20261130h";
import { CASE as F09 } from "./faults/F09.js?v=20261130h";
import { CASE as F10 } from "./faults/F10.js?v=20261130h";
import { CASE as F11 } from "./faults/F11.js?v=20261130h";
import { CASE as F12 } from "./faults/F12.js?v=20261130h";
import { CASE as F13 } from "./faults/F13.js?v=20261130h";

export const LABS = [sgNacl, vpcRoute, asg, sqs, cloudfront, iam, alb, lambda, dbFailover, vpce, route53, kms, dynamodb];
export const FAULTS = [F01, F02, F03, F04, F05, F06, F07, F08, F09, F10, F11, F12, F13];
export const labById = new Map(LABS.map((l) => [l.id, l]));
/** このサービスで使えるラボと障害対応ケース */
export function labsFor(svc) {
  const labs = LABS.filter((l) => (l.services || []).includes(svc));
  const faults = FAULTS.filter((f) => (labById.get(f.lab)?.services || []).includes(svc) || (f.services || []).includes(svc));
  return { labs, faults };
}
