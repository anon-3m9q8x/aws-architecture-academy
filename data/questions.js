// 資格問題演習の問題: AWS 全資格 オリジナル問題集 v2(13 資格・3320 問。うち「3 つ選択」70 問は bank の verified に照合した公式 URL を持つ)。
// 問題データは data/bank/<試験コード>.js(tools/build-questions.mjs で生成)。ここで演習画面の形式に展開する。
import { makeQualityQuestions } from "./quality-questions.js";
// 画面用に解説を分けた data/bank-web(tools/build-web-data.mjs で生成)を読む。解説は loadExplanations() で後から書き込む。
import { RAW, loadExp } from "./bank-web/index.js?v=20261222split";
import { ADVANCED_WHY, withAdvancedBank } from "./bank/advanced-readiness.js";
// 選択肢ごとの「なぜ間違い」(data/why、約 5MB)は回答後にしか使わないため、起動時には読み込まない。
// loadWhy() で後から読み込み、作成済みの選択肢に書き込む(先に回答した場合は why-ready で表示し直す)。
const WHY = { ...ADVANCED_WHY };

// 成績表示・「すべての資格」での分野の絞り込みに使う学習領域(試験 × トピック → 領域)
const AREA = {
  "AIB-C01": { "リスク分類とガバナンス": "AI ガバナンス", "バイアス監視と公平性": "AI ガバナンス", "人間による監督": "AI ガバナンス", "AI基礎と活用判断": "AI・機械学習", "AIツール分類とプロンプト管理": "AI・機械学習", "*": "AI 戦略" },
  "AIF-C01": { "責任あるAIの実装": "AI ガバナンス", "透明性と説明可能性": "AI ガバナンス", "AIシステムの保護": "セキュリティ", "ガバナンスとコンプライアンス": "ガバナンス", "*": "AI・機械学習" },
  "AIP-C01": { "アクセス制御・テナント分離": "セキュリティ", "セキュリティ・監査": "セキュリティ", "ガードレール・安全性": "AI ガバナンス", "公平性・透明性・評価": "AI ガバナンス", "コスト・運用監視": "運用・管理", "トラブルシューティング": "運用・管理", "レイテンシー・キャッシュ最適化": "パフォーマンス", "推論パフォーマンス": "パフォーマンス", "*": "AI・機械学習" },
  "ANS-C01": { "ネットワークセキュリティサービス": "セキュリティ", "データ保護と暗号化": "セキュリティ", "ガバナンスとコンプライアンス": "ガバナンス", "*": "ネットワーク" },
  "CLF-C02": {
    "クラウドの利点とグローバル構成": "クラウドの概念", "クラウドエコノミクス": "クラウドの概念", "設計原則とWell-Architected": "クラウドの概念", "移行の戦略と手法": "移行",
    "責任共有モデル": "セキュリティ", "アクセス管理": "セキュリティ", "セキュリティサービス": "セキュリティ", "ガバナンスとコンプライアンス": "ガバナンス",
    "コンピューティング": "コンピューティング", "ストレージ": "ストレージ", "データベース": "データベース", "ネットワーク": "ネットワーク", "分析とAI/ML": "分析",
    "デプロイ運用とグローバルインフラ": "運用・管理", "その他のサービスカテゴリ": "アプリ統合", "*": "請求・サポート",
  },
  "DEA-C01": { "データストアの選択": "データベース", "データモデルとスキーマ進化": "データベース", "プログラミングの概念": "開発・デプロイ", "認証メカニズム": "セキュリティ", "認可メカニズム": "セキュリティ", "暗号化とマスキング": "セキュリティ", "監査ログとデータガバナンス": "ガバナンス", "*": "分析" },
  "DOP-C02": {
    "マルチアカウント環境の管理": "ガバナンス", "大規模環境の自動化": "運用・管理", "高可用性の実装": "高可用性", "スケーラビリティの実装": "高可用性", "自動復旧とRTO/RPO": "高可用性",
    "ログとメトリクスの収集": "運用・管理", "監査とログ分析": "運用・管理", "モニタリングとイベント管理の自動化": "運用・管理", "イベントソースの管理": "運用・管理", "設定変更と障害対応": "運用・管理",
    "大規模環境のIAM": "セキュリティ", "セキュリティコントロールの自動化": "セキュリティ", "セキュリティモニタリングと監査": "セキュリティ", "*": "開発・デプロイ",
  },
  "DVA-C03": { "Lambdaの開発": "コンピューティング", "データストアの利用": "データベース", "認証と認可": "セキュリティ", "暗号化と機密データの管理": "セキュリティ", "AIサービス利用時のセキュリティ": "セキュリティ", "根本原因分析": "運用・管理", "ログと監視とオブザーバビリティ": "運用・管理", "アプリケーションの最適化": "パフォーマンス", "*": "開発・デプロイ" },
  "MLA-C02": { "セキュリティとアクセス制御": "セキュリティ", "*": "AI・機械学習" },
  "SAA-C03": {
    "スケーラブルで疎結合なアーキテクチャ": "アプリ統合", "高可用性とフォールトトレランス": "高可用性", "高パフォーマンスなストレージ": "ストレージ", "伸縮性のあるコンピューティング": "コンピューティング",
    "高パフォーマンスなデータベース": "データベース", "スケーラブルなネットワーク": "ネットワーク", "データ取り込みと変換": "分析",
    "コスト最適化ストレージ": "コスト最適化", "コスト最適化コンピューティング": "コスト最適化", "コスト最適化データベース": "コスト最適化", "コスト最適化ネットワーク": "コスト最適化", "*": "セキュリティ",
  },
  "SAP-C03": {
    "クラウド向けアーキテクチャ設計": "アプリ統合", "ネットワークアーキテクチャ": "ネットワーク", "ハイブリッドクラウド連携": "ネットワーク", "データ・ストレージ・データベース設計": "データベース", "AI/MLサービスの統合": "AI・機械学習",
    "アイデンティティのセキュリティ": "セキュリティ", "暗号化とキー管理": "セキュリティ", "セキュリティと責任あるAI": "セキュリティ", "マルチアカウントのガバナンス": "ガバナンス", "コンプライアンス要件": "ガバナンス",
    "事業継続とレジリエンス": "高可用性", "災害対策": "高可用性", "移行戦略": "移行", "CI/CDとDevSecOps": "開発・デプロイ", "Infrastructure as Code": "開発・デプロイ",
    "オブザーバビリティと監視": "運用・管理", "運用の自動化": "運用・管理", "*": "コスト最適化",
  },
  "SCS-C03": { "アカウントの一元管理": "ガバナンス", "リソースのコンプライアンス評価": "ガバナンス", "*": "セキュリティ" },
  "SOA-C03": {
    "パフォーマンス最適化": "パフォーマンス", "スケーラビリティと伸縮性": "高可用性", "可用性とレジリエンス": "高可用性", "バックアップと復元": "高可用性",
    "セキュリティとコンプライアンスのポリシー": "セキュリティ", "データとインフラストラクチャの保護": "セキュリティ", "ネットワーク機能と接続": "ネットワーク", "DNSとコンテンツ配信": "ネットワーク",
    "ネットワーク接続のトラブルシューティング": "ネットワーク", "*": "運用・管理",
  },
};
const FAMILY = (code) => code.split("-")[0];
/** 試験 × トピック → 学習領域 */
export const areaOf = (code, topic) => AREA[code]?.[topic] || AREA[code]?.["*"] || "その他";
// 旧版の試験にも出題する(分野の並びが同じもの): DVA-C02 は DVA-C03 と同じ分野構成
const ALSO = { "DVA-C03": ["DVA-C02"] };
const REVIEW = "AWS 全資格 オリジナル問題集 v2(公式試験ガイドの分野・比重に準拠 / 実際の試験問題ではありません)";
export const DIFFICULTY = ["", "基礎", "標準", "応用", "高難度"];
// 新規の高難度問題(data/added → bank の added)。AI が作成し公式ドキュメントで要点を確認したもので、独立した査読の前
const ADDED_STATUS = "高難度の新規問題(AI 作成・AWS 公式ドキュメントで要点を確認 / 独立した査読の前。本番より難しいことは未校正)";

// Keep root-cause highlight offsets aligned when reviewed prompt text is edited.
function replacePrompt(q,from,to){
  const start=q.prompt.indexOf(from);
  if(start<0)throw Error("Reviewed prompt drift: "+q.id);
  const end=start+from.length,delta=to.length-from.length;
  const lines=q.lines.map(([a,b,...rest])=>[
    a>=end?a+delta:a>start?start:a,
    b>=end?b+delta:b>start?start+to.length:b,
    ...rest
  ]);
  return {...q,prompt:q.prompt.replace(from,to),lines};
}
/** 問題データ(bank の配列)を演習画面の形式に展開する */
export const expandBank = (BANK) => [...BANK.flatMap(({ code, topics, q, sources, verified, partial, added, revised, advanced }) =>
  q.map(([id, d, ti, lv, concept, prompt, options, answer, explanation, lines]) => {
    const topic = topics[ti];
    // 論点の重み(出題確率の推定に使う): 基礎・標準は中心の論点、応用は標準の論点
    const tier = lv <= 2 ? "core" : "common";
    const exams = { [code]: [d, tier] };
    for (const c of ALSO[code] || []) exams[c] = [d, tier];
    return {
      id, prompt, topic, concept, explanation, lines,
      domain: AREA[code]?.[topic] || AREA[code]?.["*"] || "その他",
      difficulty: advanced?.[id]?.lv || added?.[id]?.lv || lv,
      exams,
      certification: FAMILY(code),
      certifications: [FAMILY(code)],
      selectCount: answer.length,
      choices: options.map((text, i) => ({ text, correct: answer.includes(i), explanation: WHY[id]?.[i]?.[0] || "", marks: WHY[id]?.[i]?.[1] || [] })),
      reviewStatus: added?.[id] ? ADDED_STATUS : REVIEW,
      ...(added?.[id] ? { source: added[id].src[0], sources: added[id].src, isNew: true, verification: { status: "AI 作成・AWS 公式ドキュメントで要点を確認(独立した査読の前)", date: added[id].date ?? "2026-12-07" } } : {}),
      // 公式ドキュメントと照合済みの問題だけ、出典と検証ステータスを持つ(bank の sources / verified)
      ...(verified?.[id] ? { source: sources?.[id] || verified[id][0], sources: verified[id], verification: { status: partial?.[id] ? "AWS 公式ドキュメントと照合(一部の記述は未確認)" : "AWS 公式ドキュメントと照合済み", date: "2026-12-02" } } : {}),
      // 改良した既存問題(data/revise): 以前の照合は改良前の本文に対するものなので、改良版として表示し直す
      ...(revised?.[id] ? { ...(revised[id].src.length ? { source: revised[id].src[0], sources: revised[id].src } : {}), verification: { status: "改良版(AI 作成・独立した査読の前)", date: "2026-12-07" } } : {}),
      ...(advanced?.[id] ? { source: advanced[id].src[0], sources: advanced[id].src, isNew: true, reviewStatus: "上位資格の実務判断シナリオ（AI作成・公式資料の要点を確認、独立査読前）", verification: { status: "公式資料の要点を確認・独立査読前", date: "2026-12-08" } } : {}),
      ...(id === "SAP-C03-395" ? { verification: { status: "技術的な曖昧さを修正・独立査読前", date: "2026-12-08" } } : {}),
    };
  }),
), ...makeQualityQuestions(BANK, areaOf)].map(q=>{
  // Clarify three reviewed SAP cases without changing IDs or answer positions.
  // Verified follow-up: preserve IDs and answer positions; revise only affected items.
  if(q.id==="SAP-C03-006") return {...replacePrompt(q,"チームごとの分離も確保する必要があります。","チームごとの論理的な分離も確保する必要があります（相互に信頼する社内チームであり、物理的な強分離は不要です）。"),choices:q.choices.map(c=>c.correct?{...c,text:c.text+" Pod Identity等でワークロードのAWS権限も分け、ネットワークポリシー機能を有効にします。"}:c),explanation:q.explanation+" 名前空間だけは強いセキュリティ境界ではなく、AWS APIの権限はPod Identity等で分離する。Kubernetesのメジャー・マイナーバージョン更新計画や互換性確認は利用者側にも残る。"};
  if(q.id==="SAP-C03-007") return {...replacePrompt(q,"同じ顧客の注文イベントは必ず発生した順序どおりに処理しなければならず","送信側は顧客ごとに発生順で送信でき、同じ顧客の注文イベントはその順序どおりに処理しなければならず"),choices:q.choices.map(c=>c.correct?{...c,text:c.text+" 消費側もイベントIDによる永続的な冪等処理を実装し、処理結果と重複判定を整合させます。"}:c),explanation:"SQS FIFOは同一MessageGroupIdで送信順序を維持し、グループ間は並列化できる。バッチ内でも同一グループを順に処理する。MessageDeduplicationIdは5分以内の重複送信を抑止するが、期限後の再送や消費側の障害・可視性タイムアウト後の再受信はあり得る。イベントIDによる冪等な業務処理と処理後の削除が必要。高スループットモードの性能はリージョン、グループの分布、バッチ利用による。SNS/SQS Standardは順序を保証しない。"};
  if(q.id==="SAP-C03-008") return {...q,explanation:q.explanation+" Service Connectの名前・ポートを使うよう設定ファイルを変更し、対象サービスを再デプロイする必要がある。プロキシ用CPU・メモリを確保し、通信プロトコルに応じたメトリクスとタイムアウトを確認する。"};
  if(q.id==="SAP-C03-009") return {...q,explanation:q.explanation+" 強い整合性はトランザクションのスナップショット時点での整合性であり、開始済みトランザクションが後からコミットされた値を必ず読むという意味ではない。対応リージョンの組合せ・PostgreSQL機能差・競合時の再試行を検証する。"};
  if(q.id==="SAP-C03-010") return {...replacePrompt(q,"同じ課金要求が複数回届いても、請求が確実に 1 回だけ行われるようにするには","決済代行APIは同じ冪等キーの再送に対し二重課金せず、結果の照会にも対応しています。障害からの再試行も含め、同じ課金要求が複数回届いても二重課金を避けるには"),choices:q.choices.map(c=>c.correct?{...c,text:"顧客IDと請求月から一意の冪等キーを生成し、DynamoDBの条件付き操作で処理状態を管理します。決済APIへ毎回同じ冪等キーを渡し、成功結果を記録します。不明な結果は照会または同じキーで安全に再試行し、完了後にのみメッセージ処理を成功とします。"}:c.text.includes("最大受信数を 1")?{...c,explanation:"保持期間を短縮しても重複を防げず、最大受信数1では一時障害でもDLQへ移る可能性があり、復旧や再処理が必要になる。"}:c),explanation:"SQS StandardとLambdaイベントソースは少なくとも1回の処理であり、重複はあり得る。DynamoDBにIN_PROGRESS/COMPLETE等の状態を条件付きで管理し、処理中の再実行を制御する。外部決済とDynamoDBを単一トランザクションにはできないため、決済API側にも同じ業務冪等キーを渡し、タイムアウト後は結果を照会または安全に再試行する。完了を記録した後でメッセージを成功処理する。処理前にキーを記録しただけで以後全てスキップすると、記録後の障害で未課金が発生し得る。決済側の冪等性・保持期限・復旧手順が前提となる。"};
  if(q.id==="SAP-C03-021") return {...q,choices:q.choices.map(c=>c.correct?{...c,text:c.text+" スポーク宛てCIDRをブラックホールに設定し、エグレス側のTGWルートテーブルには戻り経路を設定します。"}:c),explanation:q.explanation.replace("ワークロード VPC どうしは互いの経路を持たず通信できません。","直接の経路は作られません。ただしデフォルト経路による迂回も防ぐためスポーク宛てブラックホールルートとセキュリティ統制を設けます。エグレス側の別TGWルートテーブルには戻り経路が必要です。")};
  if(q.id==="SAP-C03-022") return {...replacePrompt(q,"チームごとに AWS アカウントを分けて","同じAWS Organizationsの組織内でチームごとに AWS アカウントを分けて"),explanation:q.explanation+" サブネット共有は同じOrganizationsの組織内が前提で、RAMの組織共有を有効にする必要がある。共有ネットワーク自体の費用と参加者リソースの費用は区別する。"};
  if(q.id==="SAP-C03-023") return {...q,explanation:q.explanation+" 既存のVPC直接関連付けや複数Profilesの優先順位、リージョン、適用対象を確認する。プロファイルへの関連付けは新規VPCの作成フローに組み込む。"};
  if(q.id==="SAP-C03-024") return {...replacePrompt(q,"自社の共有サービス VPC にある社内 API を呼び出す必要があります。","自社の共有サービス VPC も10.0.0.0/16を持ちますが、社内APIは重複しないセカンダリCIDRに公開されており、そのAPIへ既存TGW経由で接続する必要があります。"),choices:q.choices.map((c,i)=>i===0?{...c,explanation:"既存VPCと重複するCIDRの新規アタッチメントの経路はTGWルートテーブルに自動伝播されず、重複アドレスをそのまま使う通信は成立しない。"}:c.correct?{...c,text:c.text+" 変換後の非重複CIDRへの静的な戻り経路をTGWと共有サービスVPCに設定します。"}:i===2?{...c,explanation:"VPCピアリングはCIDRが一つでも重複するVPC同士では作成できない。"}:c),explanation:q.explanation.replace("重複する範囲をそのまま伝播させると経路が競合し","TGWでは既存アタッチメントと重複する新規CIDRの経路は自動伝播されず、変換後の非重複CIDRへの静的戻り経路が必要です").replace("必要です、VPC","必要です。VPC")} ;
  if(q.id==="SAP-C03-025") return {...replacePrompt(q,"新しい VPC のインスタンスへ通信できません。","新しい VPC のインスタンスのIPv4アドレスへ通信できません。"),explanation:q.explanation+" 戻り方向のTGWルートテーブルにも相手の経路が必要である。双方の通信元AZにアタッチメントを持ち、アタッチメント用サブネットのルートも確認する。"};
  if(q.id==="SAP-C03-001") return {...replacePrompt(q,"処理全体を停止させたい","Map Runを失敗させたい（判定後も進行中の子処理がしばらく継続することは許容する）"),explanation:q.explanation.replace("実行全体を失敗させられ","Map Runを失敗させられます（しきい値超過直後にすべての子処理を停止する保証はありません）。さらに")};
  if(q.id==="SAP-C03-004") return {...q,explanation:q.explanation.replace("実行時間の上限もなく","Lambdaの15分のようなタスク実行時間制限はなく").replace("処理がない日は費用もかかりません","タスクを起動していない間のFargateコンピューティング料金を避けられます（ECRやS3などの料金は別途発生し得ます）")};
  if(q.id==="SAP-C03-005") return {...replacePrompt(q,"注文確定の可用性を高めるとともに","業務上は注文の受付後に在庫引き当て等を非同期処理し、失敗時は注文状態を補償処理することが許容されています。注文受付の可用性を高めるとともに"),choices:q.choices.map(c=>c.correct?{...c,text:c.text.replace("注文確定時に","注文受付時に").replace("注文確定のイベント","注文受付のイベント")}:c),explanation:q.explanation.replace("注文確定の応答","注文受付の応答")+" なお、受付と確定を区別し、イベント発行失敗（PutEventsの部分失敗等）への再試行・必要な補償・冪等処理を設計します。"};
  return q;
});

// 新規問題(data/pool の SAA・SAP・SOA。ID 末尾が S/A/X + 3 桁)は、資格試験の問題とは別枠で出題する(kind: "pool")
const bankQuestions = expandBank(RAW.map(withAdvancedBank));
export const isPoolId = (id) => /^(SAA|SAP|SOA)-C03-[SAX]\d{3}$/.test(id);
export const questions = bankQuestions.filter((q) => !isPoolId(q.id));
export const poolQuestions = bankQuestions.filter((q) => isPoolId(q.id)).map((q) => ({ ...q, kind: "pool" }));

let expLoad = null;
/** 解説(data/bank-web/*.exp.js、約 2MB)を読み込み、問題に書き込む。読み終えたら window に exp-ready を送る */
export function loadExplanations() {
  return (expLoad ||= loadExp().then((exp) => {
    const byId = new Map([...questions, ...poolQuestions].map((q) => [q.id, q]));
    // 個別の補足(expandBank の中の追記・置き換え)も含めて同じ手順で展開し直し、解説だけを写す
    const full = RAW.map((b) => withAdvancedBank({ ...b, q: b.q.map((r) => [...r.slice(0, 8), exp[r[0]] || "", ...r.slice(9)]) }));
    for (const q of expandBank(full)) { const t = byId.get(q.id); if (t) t.explanation = q.explanation; }
    globalThis.window?.dispatchEvent(new CustomEvent("exp-ready"));
  }).catch((err) => { expLoad = null; console.error(err); }));
}
let whyLoad = null;
/** 選択肢ごとの理由(data/why)を読み込み、問題の選択肢に書き込む。読み終えたら window に why-ready を送る */
export function loadWhy() {
  return (whyLoad ||= import("./why/index.js?v=20261217pool").then(({ default: base }) => {
    for (const q of [...questions, ...poolQuestions]) {
      const w = base[q.id];
      if (!w || ADVANCED_WHY[q.id]) continue;
      q.choices.forEach((c, i) => {
        if (!w[i]) return;
        if (!c.explanation) c.explanation = w[i][0] || "";
        if (!c.marks?.length) c.marks = w[i][1] || [];
      });
    }
    globalThis.window?.dispatchEvent(new CustomEvent("why-ready"));
  }).catch((err) => { whyLoad = null; console.error(err); }));
}
// ブラウザ以外(Node のツール・テスト)では、従来どおり読み込み時点で理由を揃えておく
if (typeof window === "undefined") await Promise.all([loadWhy(), loadExplanations()]);
