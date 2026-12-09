// 推奨順は資格シラバスの代替ではない。まず基本ルート、残りは目的別の発展項目。
// 一意に全項目を割り当て、新規サービスもカテゴリ別発展に入る。
import { SERVICES, CATS } from "../services.js";
const stages = [
  ["クラウドの土台","まずAWSとは何か、どこに置くか、誰が管理するかを理解する。","cloud-basics onprem internet user region az edge-location resource-scope aws-account shared-responsibility managed-service serverless cost-basics"],
  ["アクセスと通信の土台","アカウント・権限・ネットワークを先に理解してから、公開入口を作る。","iam iam-policy iam-role sts arn tag vpc cidr subnet route-table public-private-subnet security-group network-acl igw natgw vpce route53 acm"],
  ["計算とデータ保存","アプリを動かす場所と、ファイル・データベースの保存方法を区別する。","ec2 ebs s3 efs glacier rds aurora dynamodb elasticache"],
  ["公開・負荷分散・障害対策","複数のサーバーを公開し、負荷や障害に備える設計を理解する。","alb nlb scaling asg multi-az cloudfront waf shield kms secrets backup rto-rpo multi-region dr-strategies arc"],
  ["サーバーレス・コンテナ・非同期処理","基本構成を別の実行方式に発展させ、サービス間の役割を比較する。","lambda apigw sqs sns eventbridge stepfn ecr ecs fargate eks cognito rdsproxy"],
  ["運用・自動化・コスト","動かすだけでなく、監視・監査・更新・費用確認と組織管理を学ぶ。","cloudwatch cwlogs cloudtrail config ssm cfn cdk codebuild codedeploy codepipeline bluegreen billing pricingcalc budgets ce servicequotas orgs sso controltower watool"],
  ["ネットワーク・移行・分析の発展","複数拠点の接続、データ移行、データ活用の代表例を学ぶ。","vpcpeer tgw vpn dx globalacc dms datasync mgn storagegw edrs athena glue kinesis firehose redshift quicksight bedrock sagemaker"],
];
export function makeLearningStages(services = SERVICES) {
  const all = new Set(services.map(s=>s.id)), used = new Set();
  const core = stages.map(([title,objective,ids])=>{
    const entries=ids.split(" ").filter(id=>all.has(id)&&!used.has(id));
    entries.forEach(id=>used.add(id));
    return {title,objective,ids:entries,core:true};
  }).filter(x=>x.ids.length);
  const extended = CATS.map(([cat])=>{
    const ids=services.filter(s=>s.cat===cat&&!used.has(s.id)).map(s=>s.id);
    ids.forEach(id=>used.add(id));
    return {title:cat+"の発展",objective:"必要な分野から追加で参照する。基本ルートの完了に必須ではない。",ids,core:false};
  }).filter(x=>x.ids.length);
  const remaining=services.filter(s=>!used.has(s.id)).map(s=>s.id);
  if(remaining.length) extended.push({title:"その他の発展項目",objective:"目的に応じて参照する。",ids:remaining,core:false});
  return [...core,...extended];
}
export const LEARNING_STAGES = makeLearningStages();
export const LEARNING_ORDER = LEARNING_STAGES.flatMap(stage=>stage.ids);
export const LEARNING_POSITION = new Map(LEARNING_ORDER.map((id,i)=>[id,i]));
