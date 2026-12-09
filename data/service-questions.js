// サービス知識問題(資格試験の問題とは別枠)。データは data/bank/SERVICE.js(tools/build-service-questions.mjs で生成)。
import bank from "./bank/SERVICE.js";

export const SERVICE_KINDS = bank.kinds;
export const serviceQuestions = bank.q.map(([id, cat, kind, lv, concept, prompt, options, answer, explanation, lines, whys, service]) => ({
  id, prompt, concept, explanation, lines, service,
  kind: "service",
  topic: concept,
  domain: cat,
  difficulty: lv,
  exams: {},
  certification: "SERVICE",
  certifications: [],
  selectCount: answer.length,
  // サービス名の選択肢は、名前そのものが間違いの決め手なので選択肢全体に下線を引く
  choices: options.map((text, i) => ({ text, correct: answer.includes(i), explanation: whys[i] || "", marks: answer.includes(i) ? [] : [text] })),
  reviewStatus: "サービス図鑑の内容から作成した知識確認問題(資格試験の問題とは別枠)",
})).map(q=>{
  const fix=(from,to)=>({...q,explanation:q.explanation.replaceAll(from,to),choices:q.choices.map(c=>({...c,text:c.text.replaceAll(from,to),explanation:c.explanation.replaceAll(from,to),marks:c.marks.map(m=>m.replaceAll(from,to))}))});
  if(q.id.startsWith("SVC-sqs-variant")){
    q=fix("順序と重複排除を保証","グループ内の送信順と5分間の送信重複排除");
    if(q.id==="SVC-sqs-variant2")q={...q,explanation:q.explanation.replace("「順序保証」「1 回だけ処理」→ FIFO。","「グループ内順序」「送信時の重複排除」→ FIFO。消費側の再処理はあり得るため冪等性を設計する。")};
    if(q.id==="SVC-sqs-variant3")q={...q,explanation:q.explanation+" FIFOのDLQ利用では元の厳密な処理順が崩れる場合がある。"};
    if(q.id==="SVC-sqs-variant4")q=fix("最大 20 秒待ってから応答し","メッセージがあれば直ちに応答し、なければ最大20秒待ち");
  }
  if(q.id.startsWith("SVC-tgw-variant")){
    q=fix("リージョン間の TGW を接続","同一・異なるリージョンの TGW を接続");
    if(q.id==="SVC-tgw-variant2")q=fix("異なるリージョンの Transit Gateway 同士をつなぎます。","同一または異なるリージョンの Transit Gateway 同士をつなぎます。");
    if(q.id==="SVC-tgw-variant3")q=fix("通信の往復が同じ AZ のアプライアンスを通るように固定します。","検査VPCのアタッチメントでフロー中のAZを固定します。往復のルート設計、装置への振り分けも別途必要です。");
  }
  if(q.id==="SVC-kms-variant3")q=fix("暗号文には暗号化に使ったキー ID が埋め込まれていて","対称KMS Encryptで生成する暗号文には暗号化に使ったキー ID が埋め込まれていて");
  if(q.id==="SVC-kms-variant4"){
    q=fix("データを直接暗号化することもありません。","このエンベロープ暗号化方式ではデータキーを暗号化します（KMS Encrypt APIは別途、対称キーで最大4096バイトの直接暗号化が可能です）。");
    q=fix("宛先リージョンで復号するには マルチリージョンキーが必要。","宛先リージョンのKMSだけで低遅延に復号したい場合は関連マルチリージョンキーが有用です。元リージョンのKMSへアクセスして復号する方式も可能です。");
    q=fix("SSE-KMS の CRR では、S3 は関連するマルチリージョンキーでも単一リージョンキーとして扱い、宛先のキーで復号・再暗号化する。","SSE-KMSのCRRは宛先キーで再暗号化します。マルチリージョンキー解決を有効にすれば、宛先リージョンの関連キーを自動選択でき、単一リージョンキー用のReplicaKmsKeyIDも併用できます。");
  }
  if(q.id==="SVC-kms-variant5")q=fix("特定の操作を一時的・プログラム的に委任します。","特定の操作をプログラム的に委任します。期限は自動設定されず、不要になればretire/revokeします。");
  if(q.id==="SVC-kms-variant6")q=fix("専用の HSM(FIPS 140-3 レベル 3)でキーを管理します。","専用のHSMでキーを管理します（FIPS認証はHSMの種類・構成によって確認）。");
  return q;
});
