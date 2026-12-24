// クラウドの利用モデル(IaaS・PaaS・SaaS)と管理範囲の分担。「クラウドコンピューティング」の解説で図と表にする。
// LAYERS は上(利用者側)から下(基盤側)の順。own は上から何層までを自分で管理するか。
export const LAYERS = ["データ・ユーザー設定", "アプリ", "ミドルウェア・実行環境", "OS", "仮想化基盤", "物理サーバー"];
export const MODELS = [
  { name: "IaaS", own: 4, self: "OS・ミドルウェア・アプリ", aws: "物理サーバー・仮想化基盤", examples: [["EC2", "ec2"], ["VPC", "vpc"]] },
  { name: "PaaS", own: 2, self: "アプリ・データ", aws: "OS・実行環境・基盤", examples: [["Lambda", "lambda"], ["RDS", "rds"], ["Elastic Beanstalk", "beanstalk"]] },
  { name: "SaaS", own: 1, self: "ユーザー設定・データのみ", aws: "アプリ本体含むすべて", examples: [["WorkSpaces", "workspaces"], ["QuickSight", "quicksight"], ["Connect", "connect"]] },
];
