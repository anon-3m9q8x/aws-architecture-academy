# 操作型ラボ(Phase 4)と障害対応(Phase 5)の共通仕様

教育用の模擬モデル。実際の AWS API は呼ばない・課金しない。AWS の実際のアルゴリズムと異なる簡略化は `limitations` に必ず書く。
コア: `engine/sim-engine.js`(createSim / mulberry32 / validateParams / parseCidr / parseIp / cidrContains)。教材の文字列を eval しない。

## ラボ: `engine/labs/<id>.js` → `export const LAB = {...}`
```js
export const LAB = {
  id: "sg-nacl", title: "…", services: ["vpc", "ec2"],      // services: 図鑑で表示するサービス ID
  summary: "何を試せるか(1 文)",
  limitations: ["簡略化…"],
  sources: [{ title, url }],                                  // docs.aws.amazon.com
  params: [                                                   // 設定編集(P4-02)。type: int | number | select | bool | text | cidr
    { key: "sgPort", label: "SG で許可するポート", type: "int", min: 1, max: 65535, default: 443, group: "セキュリティグループ", help: "…" },
  ],
  presets: [{ label: "正しい設定", values: { … } }],          // 任意
  validate(values) { return [/* 依存関係のエラー文。型・範囲は validateParams が先に検査 */]; },
  run(values, { seed = 1 } = {}) {                            // 決定的: 同じ values と seed なら同じ結果
    // createSim で仮想時刻のイベントを処理し、結果を返す
    return {
      ok: true,                       // 期待した通信・処理が成功したか
      summary: "結果の要約(1〜2 文)",
      reason: "失敗の理由(失敗時)。どの規則で止まったか",
      blockedAt: "nacl",              // 失敗したノード id(任意)
      metrics: { … },                 // 最終値
      series: [{ t, key, value }],    // 時系列(sim.series)
      logs: [{ t, level, source, msg }],   // sim.logs(教育用の簡略ログと明記)
      trace: [{ t, from, to, kind, label, ok, note }],   // 描画用。from/to は diagram の node id。kind は SCHEMA の edge kind か "process"
    };
  },
  // 結果をアニメーションで見せるための図(data/scenes の nodes / zones と同じ形。edges は不要: trace から作る)
  diagram: { canvas: { width: 900, height: 420 }, zones: [...], nodes: [{ id, name, svc, x, y, description }] },
};
```
trace の from === to はノード内の処理。ok: false の通信は途中で止まる(失敗)として描く。

## 障害対応ケース: `engine/faults/<id>.js` → `export const CASE = {...}`
```js
export const CASE = {
  id: "F01", title: "EC2 に HTTPS で接続できない", level: "Associate",   // Beginner | Associate | Professional | Expert
  lab: "sg-nacl",                    // 使うラボの id(障害はラボのモデルに実際に反映される)
  report: "利用者からの障害報告(症状だけ。原因は書かない)",
  requirements: ["満たすべき要件(例: 443 のみ公開し、0.0.0.0/0 からの全ポート許可はしない)"],
  broken: { … },                     // 障害が入った設定値(ラボの params の key)
  hints: ["段階的なヒント(弱い順)"],
  investigate(values, result) {      // 調査パネル(P5-02)。初期状態で答えを明示しない
    return [{ tab: "リソース" | "ログ" | "メトリクス" | "経路" | "設定", title: "…", rows: [["項目", "値"], …], note: "…" }];
  },
  score(values, result, broken) {    // 採点(P5-04)。全許可などの安易な復旧は満点にしない
    return { total: 0〜100, pass: bool, items: [{ label: "機能復旧", max: 40, got: 40, note: "…" }, …], feedback: "…" };
  },
  explanation: { cause: "原因", fix: "正しい修復例", prevent: "再発防止" },
};
```
採点の目安: 機能復旧 40、原因特定(壊れていた項目を直したか)20、セキュリティ維持 20、変更の妥当性(不要な変更をしていない)10、要件・コスト 10。重大なセキュリティ要件違反は pass: false。
