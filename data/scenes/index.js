// レビュー済みシナリオ(公式ドキュメントと照合した教材)。スキーマ: data/scenes/SCHEMA.md、検査: node tools/check-scenes.mjs
import { SCENE as asg } from "./asg.js?v=20261130e";
import { SCENE as sqs } from "./sqs.js?v=20261130e";
import { SCENE as cloudfront } from "./cloudfront.js?v=20261130e";
import { SCENE as rdsMultiAz } from "./rds-multiaz.js?v=20261130e";
import { SCENE as aurora } from "./aurora.js?v=20261130e";
import { SCENE as sgNacl } from "./sg-nacl.js?v=20261130e";

export const SCENES = [asg, sqs, cloudfront, rdsMultiAz, aurora, sgNacl];
