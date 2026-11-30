// レビュー済みシナリオ(公式ドキュメントと照合した教材)。スキーマ: data/scenes/SCHEMA.md、検査: node tools/check-scenes.mjs
import { SCENE as asg } from "./asg.js?v=20261130k";
import { SCENE as sqs } from "./sqs.js?v=20261130k";
import { SCENE as cloudfront } from "./cloudfront.js?v=20261130k";
import { SCENE as rdsMultiAz } from "./rds-multiaz.js?v=20261130k";
import { SCENE as aurora } from "./aurora.js?v=20261130k";
import { SCENE as sgNacl } from "./sg-nacl.js?v=20261130k";
import { SCENE as iamSts } from "./iam-sts.js?v=20261130k";
import { SCENE as vpcRouting } from "./vpc-routing.js?v=20261130k";
import { SCENE as stepfn } from "./stepfn.js?v=20261130k";
import { SCENE as route53 } from "./route53.js?v=20261130k";
import { SCENE as vpce } from "./vpce.js?v=20261130k";

import { SCENE as snsFanout } from "./sns-fanout.js?v=20261130k";
import { SCENE as eventbridge } from "./eventbridge.js?v=20261130k";
import { SCENE as cwAlarm } from "./cloudwatch-alarm.js?v=20261130k";
import { SCENE as tgw } from "./tgw.js?v=20261130k";
import { SCENE as s3Repl } from "./s3-replication.js?v=20261130k";
import { SCENE as ddbPartition } from "./dynamodb-partition.js?v=20261130k";
import { SCENE as kmsEnvelope } from "./kms-envelope.js?v=20261130k";
import { SCENE as albRouting } from "./alb-routing.js?v=20261130k";
import { SCENE as ec2Lifecycle } from "./ec2-lifecycle.js?v=20261130k";
import { SCENE as lambdaConc } from "./lambda-concurrency.js?v=20261130k";
import { SCENE as nlb } from "./nlb.js?v=20261130k";
import { SCENE as ebsEfs } from "./ebs-efs.js?v=20261130k";

export const SCENES = [asg, sqs, cloudfront, rdsMultiAz, aurora, sgNacl, iamSts, vpcRouting, stepfn, route53, vpce, snsFanout, eventbridge, cwAlarm, tgw, s3Repl, ddbPartition, kmsEnvelope, albRouting, ec2Lifecycle, lambdaConc, nlb, ebsEfs];
