// レビュー済みシナリオ(公式ドキュメントと照合した教材)。スキーマ: data/scenes/SCHEMA.md、検査: node tools/check-scenes.mjs
import { SCENE as asg } from "./asg.js?v=20261130g";
import { SCENE as sqs } from "./sqs.js?v=20261130g";
import { SCENE as cloudfront } from "./cloudfront.js?v=20261130g";
import { SCENE as rdsMultiAz } from "./rds-multiaz.js?v=20261130g";
import { SCENE as aurora } from "./aurora.js?v=20261130g";
import { SCENE as sgNacl } from "./sg-nacl.js?v=20261130g";
import { SCENE as iamSts } from "./iam-sts.js?v=20261130g";
import { SCENE as vpcRouting } from "./vpc-routing.js?v=20261130g";
import { SCENE as stepfn } from "./stepfn.js?v=20261130g";
import { SCENE as route53 } from "./route53.js?v=20261130g";
import { SCENE as vpce } from "./vpce.js?v=20261130g";

export const SCENES = [asg, sqs, cloudfront, rdsMultiAz, aurora, sgNacl, iamSts, vpcRouting, stepfn, route53, vpce];
