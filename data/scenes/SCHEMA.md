# レビュー済みシナリオ(data/scenes/*.js)のスキーマ

1 ファイル = 1 シナリオ。`export const SCENE = { ... }`(依存なしの ES モジュール、データのみ)。
プレーヤー: arch-player.js。検査: `node tools/check-scenes.mjs`。

```js
export const SCENE = {
  id: "asg-scale",                 // 一意
  services: ["asg", "ec2"],        // この教材を図鑑で表示するサービス ID(services.js の ID)。先頭が主役
  title: "Auto Scaling：…",
  objective: "この教材で分かること(1文)",
  assumptions: ["前提・簡略化(例: 評価期間・ウォームアップは省略)"],
  reviewed: "2026-11-30",          // 公式ドキュメントと照合した日
  sources: [{ title: "Amazon EC2 Auto Scaling ユーザーガイド: …", url: "https://docs.aws.amazon.com/..." }],
  canvas: { width: 900, height: 480 },      // 流れは基本 左 → 右 に配置(狭い画面ではプレーヤーが縦に並べ替える)
  zones: [{ x, y, width, height, label: "VPC" | "Availability Zone A" | "Public subnet" | "Auto Scaling group" ... }],
  nodes: [{
    id: "a", name: "EC2 A", svc: "ec2", x: 600, y: 160,   // svc は services.js の ID(user / internet / onprem 可)
    description: "役割(短く)",
    state: "running",              // 初期状態(省略可): running | pending | stopped | unhealthy | standby | absent(図に出さない)
  }],
  edges: [{
    id: "alb-a", from: "alb", to: "a",
    kind: "request",               // request | response | event | poll | metric | control | replication | association
    protocol: "HTTP",              // 任意
    why: "なぜこの接続があるか(1文)",
    requirements: "成立条件(任意。例: SG で ALB からの 80 番を許可)",
  }],
  // association = 論理的な関係(管理・所属)。粒子は流さず点線で描くだけ。ステップから参照してはいけない
  metrics: [{ key: "healthy", label: "正常なインスタンス", initial: 2, unit: "台" }],  // 任意
  steps: [{
    edge: "alb-a",                 // 通信ステップ: edges の id(向きは edge の from → to)。association は不可
    // node: "asg",                // または ノード内の処理ステップ(edge の代わりに node)
    title: "正常なターゲットへ転送",   // 20 字程度まで
    operation: "HTTP",             // パケットのラベル(短く)
    description: "説明(80〜140 字)。何が起きて、なぜそうなるか",
    duration_ms: 1600,             // 任意
    states: [{ node: "b", state: "unhealthy" }],          // 任意: このステップの到着時にノードの状態を変える
    metrics: [{ key: "healthy", op: "add", value: -1 }],  // 任意: op は set | add
    badge: "miss",                 // 任意: 到着先に大きく出す判定 hit | miss | allow | deny | fail | ok | retry
  }],
};
```

ルール
- 通信(粒子)は edges に定義した向きにしか流れない。逆向きの応答は別の edge(kind: response)として定義する。
- 状態・メトリクスは「初期値 + そのステップまでの差分」で決まる(シーク・巻き戻しで一致させるため)。異常にしたノードは復旧ステップで必ず running などに戻す。
- 制御面(ASG・CloudWatch アラームなど)は kind: control / metric で表し、ユーザーのリクエストを中継させない。
- 正常系 → 異常・条件変更 → 復旧 の順で 8〜14 ステップ程度。
