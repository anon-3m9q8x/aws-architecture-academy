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

---

# スキーマ v2(Phase 2〜3 仕様対応。`schemaVersion: 2`)

v1 の項目はそのまま有効。v2 では次を追加・変更する(プレーヤー・検証器は v1 / v2 の両方を扱う)。

## 1. 状態の多軸化(P2-04)
ノードの状態を軸ごとに別管理する。Running と Healthy を同一視しない。
```js
nodes: [{ id: "c", ..., states: { lifecycle: "absent" } }],          // 初期状態(軸 → 値)
steps: [{ ..., states: [{ node: "c", axis: "lifecycle", state: "pending" }] }],
```
軸と値(これ以外は検証エラー):
- `lifecycle`(EC2 などのインスタンス): absent | pending | running | stopping | stopped | shutting-down | terminated
- `asg`(ASG の中のライフサイクル): pending | inservice | terminating | detached
- `health`(ALB ターゲット / ヘルスチェック): initial | healthy | unhealthy | draining | unused
- `app`(アプリの待受・稼働): listening | not-listening | error
- `role`(DB の役割): primary | standby | writer | reader | none
- `status`(その他のサービス全般): available | unavailable | failover | pending
v1 の `state: "running"` は `lifecycle` / `health` の簡易表記として引き続き使える(混在させない)。
**absent / terminated / stopped のノードへは通常の通信ステップを流さない**。意図した失敗(届かない通信)は step に `expect: "fail"` を付ける。

## 2. 処理イベント(P2-03)
通信と別に、ノード内の処理を種類付きで表す(ノード内ステップの `process`):
`evaluate`(ルール評価) | `authenticate` | `authorize` | `encrypt` | `decrypt` | `block`(遮断) | `cache`(キャッシュ判定) | `replicate` | `promote`(昇格) | `launch` | `terminate` | `register` | `deregister` | `healthCheck` | `resolve`(DNS 解決) | `process`(一般)
```js
{ node: "sg", process: "evaluate", title: "...", badge: "deny", ... }
```
edge の kind に `dns`(名前解決)と `healthCheck` を追加。

## 3. 領域(P2-05)
zones に `kind` を付ける: `cloud | account | region | az | vpc | subnet | onprem | edge | group`(ASG などの論理グループ)。DNS 名・SG を物理的な中継機器のように通信経路の途中に置かない(SG/NACL はノードとして置く場合も「判定」の process で表し、ラベルで論理的な仕組みと明記)。

## 4. 内部ビュー(P3-01〜04)
図の下に、サービス内部の論理モデルを状態スナップショットから描く。ステップの `internal` 操作を 0〜現在ステップまで順に適用して求める(独自タイマーで架空の状態を作らない)。
```js
internalView: { kind: "queue", title: "キューの中身(論理モデル)" },   // kind: queue | cache | capacity | replication | iam | route | workflow
steps: [{ ..., internal: [{ op: "send", id: "msg-1" }] }],
```
- queue: `send {id}` / `receive {id}`(受信回数+1・不可視・受信ハンドル発行) / `delete {id}` / `timeout {id}`(再可視化) / `toDlq {id}` / `duplicate {id}`(標準キューの重複配信)
- cache: `miss {key}` / `store {key, ttl}` / `hit {key}` / `expire {key}` / `revalidate {key}`(条件付きリクエスト・304) / `invalidateStart {key}` / `invalidateDone {key}`
- capacity: `set {min, max, desired}` / `launch {id}` / `inService {id}` / `terminate {id}` / `remove {id}`
- replication: `write {target}` / `copy {from, to, sync: true|false}` / `role {node, role}` / `fail {node}` / `recover {node}` / `dns {name, to}`
- iam(ポリシー評価): `request {principal, action, resource}` / `check {policy, type: identity|resource|scp|boundary|session|trust, effect: allow|deny|none, reason}` / `decide {result: allow|implicitDeny|explicitDeny}` / `assume {role, expires}`(STS の一時認証情報)
- route(経路選択): `table {id, routes: [{ dest: CIDR, target }]}` / `lookup {table, dest: IP}`(最長一致で選ばれたルートを計算して強調) / `nat {from, to}`(送信元アドレス・ポート変換) / `forward {target}` / `drop {reason}`
- workflow(Step Functions): `start {execution}` / `enter {state, type}` / `succeed {state}` / `fail {state, error}` / `retry {state, attempt}` / `catch {state, next}` / `branch {state, choice}` / `parallel {state, branches: [..]}` / `end {status}`

## 5. 期待結果(assertions)
異常状態を最後まで残すかどうかは教材の意図で決める。最終状態を宣言し、検証器が照合する。
```js
assertions: { final: { states: [{ node: "b", axis: "lifecycle", state: "terminated" }], metrics: { healthy: 3 } } },
```
メトリクスには範囲 `min` / `max` を付けられる(例: 台数は 0 以上、ASG の max 以下)。

## 6. 並行処理・同期 / 非同期・制御 / データプレーン(レビュー 2026-11-30 対応)
- **並行ステップ**: `edges: ["e1", "e2", "e3"]`(edge の代わり)で、複数の通信を**同時に**流す(SNS の複数宛先への独立配信、EventBridge で一致した複数ルールのターゲット、Step Functions の Parallel など)。そのうち失敗するものは `failEdges: ["e2"]`(途中で止まる)。同時に描いても**完了時刻が一致する意味ではない**ことを description で補う。
- edge に `mode: "sync" | "async"`(同期 = 呼び出し元が応答を待つ / 非同期 = 送ったら待たない)を付けられる。線の矢印と凡例で区別される。
- edge に `plane: "data" | "control"`(データプレーン = 利用者のデータが流れる / 制御プレーン = 管理操作・設定・起動命令)を付けられる。省略時は kind が control / metric なら control、それ以外は data。
- アニメーションの時間は説明用の縮尺で、実測のレイテンシではない(プレーヤーが常に注記する)。
