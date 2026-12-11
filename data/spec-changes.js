// AWS の仕様変更の記録。AWS の仕様が新しくなるたびに、ここへ 1 件追記する(運用ルール)。
// 解答後の解説に「仕様変更」として表示し、演習設定の「仕様変更の記録」に一覧を出す。
//   date: 変更日(AWS の発表日) / service: サービス / before: 旧仕様 / after: 現在の仕様
//   exam: 試験での扱い(旧仕様を前提にした問題が残る可能性など) / source: 公式の出典
//   match: 問題文・選択肢・解説の全文に対する条件(all の正規表現がすべて一致したら表示)
export const SPEC_CHANGES = [
  {
    id: "lambda-timeout-30min",
    date: "2026-11-19",
    service: "AWS Lambda",
    title: "関数のタイムアウトの上限が 15 分から 30 分に",
    before: "タイムアウトの上限は 15 分（900 秒）。",
    after: "オンデマンドの関数(同期・非同期・イベントソースマッピング)は最大 30 分（1,800 秒）。Lambda Managed Instances の非同期・イベントソースマッピングは最大 90 分。",
    exam: "試験では「Lambda は最大 15 分」を前提にした問題がしばらく出る可能性があります。選択肢の「15 分」「900 秒」は旧仕様として読み替え、処理時間が上限を超えるかどうかで判断してください。",
    source: "https://aws.amazon.com/blogs/compute/announcing-30-minute-timeout-for-on-demand-aws-lambda-event-functions/",
    match: { all: ["Lambda", "(タイムアウト|実行時間|実行の時間|15 ?分|900 ?秒|30 ?分|1,800 ?秒)"] },
  },
  {
    id: "xray-sdk-maintenance",
    date: "2026-02-25",
    service: "AWS X-Ray",
    title: "X-Ray SDK とデーモンがメンテナンスモードに",
    before: "X-Ray SDK と X-Ray デーモンでアプリケーションを計装する。",
    after: "X-Ray SDK とデーモンはセキュリティ修正のみのメンテナンスモード。新しい計装は OpenTelemetry(AWS Distro for OpenTelemetry)を推奨。注釈・サンプリングの考え方は同じ。",
    exam: "試験では X-Ray SDK を使う選択肢が正解の問題が残る可能性があります。注釈・メタデータ・サンプリングの違いはどちらでも同じです。",
    source: "https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-daemon-timeline.html",
    match: { all: ["X-Ray", "(SDK|デーモン|daemon)"] },
  },
  {
    id: "bedrock-claude3-haiku-eol",
    date: "2026-09-10",
    service: "Amazon Bedrock",
    title: "Claude 3 Haiku の提供終了",
    before: "Claude 3 Haiku を低コスト・高速なモデルとして利用できる。",
    after: "Claude 3 Haiku は提供終了(主要なリージョン)。後継の Claude Haiku 系のモデルへの移行が必要。",
    exam: "モデル名ではなく、「小型で高速・低コストのモデルを選ぶ」という判断の軸で考えてください。",
    source: "https://docs.aws.amazon.com/bedrock/latest/userguide/model-lifecycle-legacy.html",
    match: { all: ["Claude 3 Haiku"] },
  },
  {
    id: "bedrock-nova-canvas-eol",
    date: "2026-09-30",
    service: "Amazon Bedrock",
    title: "Amazon Nova Canvas の提供終了",
    before: "Amazon Nova Canvas で画像を生成・編集できる。",
    after: "Nova Canvas は提供終了(自動移行なし)。画像の生成・編集ができる Nova 2 Omni はプレビューとして発表(2025-12)。",
    exam: "画像生成モデルの機能(透かし・編集・条件付き生成)を問う問題では、モデル名よりも機能の判断を優先してください。",
    source: "https://docs.aws.amazon.com/bedrock/latest/userguide/model-lifecycle-legacy.html",
    match: { all: ["(Nova Canvas|Titan Image Generator)"] },
  },
  {
    id: "snowball-edge-new-customers",
    date: "2025-11-07",
    service: "AWS Snowball Edge",
    title: "Snowball Edge の新規受付の終了",
    before: "Snowball Edge でオフラインのデータ移行やエッジでの処理を行う。",
    after: "Snowball Edge(Compute Optimized / Storage Optimized)は新規の受付を終了。オンライン転送は DataSync、オフライン転送は Data Transfer Terminal やパートナー、エッジの処理は Outposts を推奨。",
    exam: "試験ではオフラインの大容量移行の正解として Snowball Edge が出る可能性があります。ネットワークの帯域と期限から判断する考え方は同じです。",
    source: "https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html",
    match: { all: ["Snowball"] },
  },
];

const compiled = SPEC_CHANGES.map((c) => ({ ...c, re: c.match.all.map((p) => new RegExp(p)) }));
/** 問題の全文(問題文・選択肢・解説)に関係する仕様変更を、新しい順に返す */
export function specChangesFor(text) {
  const t = String(text || "");
  return compiled.filter((c) => c.re.every((r) => r.test(t))).sort((a, b) => b.date.localeCompare(a.date));
}
export const specChangesByDate = () => [...SPEC_CHANGES].sort((a, b) => b.date.localeCompare(a.date));
