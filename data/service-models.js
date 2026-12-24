// クラウドの利用モデル(IaaS・PaaS・SaaS)と管理範囲の分担。「クラウドコンピューティング」の解説で図にする。
// LAYERS は上(利用者側)から下(基盤側)の順。own は上から何層までを自分で管理するか。
export const LAYERS = ["データ・ユーザー設定", "アプリ", "ミドルウェア・実行環境", "OS", "仮想化基盤", "物理サーバー"];
export const MODELS = [
  { name: "IaaS", full: "Infrastructure as a Service", use: "OSから自由に構成したいとき", cases: "既存システムの移行、独自のサーバー構築", own: 4, examples: [["EC2", "ec2"], ["VPC", "vpc"]] },
  { name: "PaaS", full: "Platform as a Service", use: "サーバー管理を任せ、開発に集中したいとき", cases: "WebアプリやAPIの開発・実行", own: 2, examples: [["Lambda", "lambda"], ["RDS", "rds"], ["Elastic Beanstalk", "beanstalk"]] },
  { name: "SaaS", full: "Software as a Service", use: "完成したソフトをすぐ使いたいとき", cases: "データ分析、コールセンター、業務環境の利用", own: 1, examples: [["WorkSpaces", "workspaces"], ["QuickSight", "quicksight"], ["Connect", "connect"]] },
];
