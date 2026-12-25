// AWS基礎知識の図解: AWSアカウント・責任共有モデル・マネージドサービス。
// 責任の色は共通: 黄 = 自分、しま = 選ぶのは自分で作業は AWS、緑 = AWS。
import { el } from "./ui.js";
import { drawFigure } from "./kind-figures.js";
import { FOUNDATION_FIGURES } from "./data/foundation-figures.js";
import { byId } from "./services.js";

const box = (title, cls = "") => {
  const b = el("div", `ex-box wide cf ${cls}`);
  b.append(el("h3", "", title));
  return b;
};
const link = (label, id, cls = "") => {
  if (!byId.has(id)) return el("span", cls, label);
  const a = el("a", cls, label);
  a.href = `#services/${id}`;
  return a;
};
const WHO = { self: "自分", pick: "選ぶだけ", aws: "AWS", none: "なし" };
const legend = (keys) => {
  const text = { self: "自分が担当", pick: "自分は設定を選ぶだけ（作業はAWS）", aws: "AWSが担当" };
  const p = el("p", "cf-key");
  keys.forEach((k) => p.append(el("span", `cf-${k}`, text[k])));
  return p;
};
// 担当の表: rows = [作業, [担当 | [担当, 補足]] ...]
function matrix(heads, rows, caption) {
  const t = el("table", "cf-matrix");
  t.style.setProperty("--cols", heads.length);
  t.append(el("caption", "sr-only", caption));
  const hr = el("tr"), thead = el("thead"), tbody = el("tbody");
  const corner = el("th", "", "作業");
  corner.scope = "col";
  hr.append(corner);
  heads.forEach(([label, id, sub]) => {
    const th = el("th");
    th.scope = "col";
    th.append(link(label, id), el("small", "", sub));
    hr.append(th);
  });
  thead.append(hr);
  rows.forEach(([name, cells]) => {
    const tr = el("tr"), th = el("th", "", name);
    th.scope = "row";
    tr.append(th);
    cells.forEach((c) => {
      const [who, note] = Array.isArray(c) ? c : [c];
      const td = el("td", `cf-${who}`);
      td.append(el("b", "", WHO[who]));
      if (note) td.append(el("small", "", note));
      tr.append(td);
    });
    tbody.append(tr);
  });
  t.append(thead, tbody);
  return t;
}
const more = (text, label, id) => {
  const p = el("p", "cf-more", text);
  p.append(link(label, id));
  return p;
};

/* ---------- AWSアカウント ---------- */
const IDENTITIES = [
  ["ルートユーザー", "", "アカウント作成時のメールアドレスで入る、すべてを操作できる持ち主。", "持ち主だけに許された手続きをする", "MFAを付けて保管し、普段は使わない"],
  ["IAM Identity Centerのユーザー", "sso", "社員1人に1つ。1回のログインで複数のアカウントに入れる。", "人が毎日の作業をする", "人のログインは、まずこれを選ぶ"],
  ["IAMユーザー", "iam", "1つのアカウントの中に作る、長く使える認証情報を持つ利用者。", "ロールを使えない古いツールなどをつなぐ", "鍵が漏れると悪用されるため、できるだけ減らす"],
  ["IAMグループ", "iam", "IAMユーザーをまとめる入れ物。グループ自体ではログインできない。", "同じ仕事の人へ、同じ権限をまとめて渡す", "人の異動は、入れるグループを変えるだけ"],
  ["IAMロール", "iam-role", "必要なときだけ借りる権限。借りた認証情報は期限が切れる。", "EC2・Lambdaや別のアカウントに権限を貸す", "プログラムには鍵を置かず、ロールを使う"],
];
const UNITS = [
  ["管理アカウント", "orgs", "組織を作ったアカウント。1つの組織に1つだけ。", "請求をまとめ、アカウントの作成や規則を管理する", "SCPで制限されないため、業務のシステムは置かない"],
  ["メンバーアカウント", "orgs", "組織に入っている、管理アカウント以外のアカウント。", "本番・開発などを分け、事故の影響と費用を切り分ける", "業務のシステムはこちらに置く"],
  ["OU（組織単位）", "orgs", "アカウントをまとめるフォルダ。", "同じ種類のアカウントに、同じ規則をまとめてかける", "本番用・開発用のように、守る規則で分ける"],
];
function cards(list) {
  const g = el("div", "cf-cards");
  list.forEach(([name, id, what, aim, tip]) => {
    const c = el("article", "cf-card");
    const h = el("h4");
    h.append(id ? link(name, id) : name);
    const dl = el("dl");
    dl.append(el("dt", "", "目的"), el("dd", "", aim), el("dt", "", "ポイント"), el("dd", "", tip));
    c.append(h, el("p", "", what), dl);
    g.append(c);
  });
  return g;
}
const chip = (name, note, cls = "") => {
  const c = el("div", `cf-chip ${cls}`);
  c.append(el("b", "", name), el("small", "", note));
  return c;
};
const frame = (title, cls, ...kids) => {
  const f = el("div", `cf-frame ${cls}`);
  f.append(el("b", "cf-frame-t", title), ...kids);
  return f;
};
const row = (...kids) => {
  const r = el("div", "cf-row");
  r.append(...kids);
  return r;
};
function accountFigures() {
  const inside = box("1つのアカウントの中：誰が、どう入る？");
  inside.append(
    frame("AWSアカウント（12桁の番号で区別）", "is-account",
      chip("ルートユーザー", "すべて操作できる持ち主。普段は使わない", "is-root"),
      row(
        frame("人が使う", "", chip("Identity Centerのユーザー", "社員が毎日使う入口"), frame("IAMグループ（例：開発者）", "is-group", chip("IAMユーザー", "長く使える鍵を持つ"))),
        frame("プログラムが使う", "", chip("EC2・Lambda", "処理を動かす側"), el("span", "cf-down", "↓ 必要なときだけ借りる"), chip("IAMロール", "期限つきの権限")),
      ),
    ),
    cards(IDENTITIES),
  );

  const root = box("ルートユーザー：使うとき・使わないとき");
  const cols = el("div", "cf-row");
  const list = (title, cls, items) => {
    const c = el("div", `cf-list ${cls}`), ul = el("ul");
    items.forEach((x) => ul.append(el("li", "", x)));
    c.append(el("b", "", title), ul);
    return c;
  };
  cols.append(
    list("最初にやる", "is-first", ["MFA（2つ目の本人確認）を付ける", "アクセスキーは作らない", "普段用の管理者を別に作る"]),
    list("ルートで行う手続きの例", "is-ok", ["単独アカウントのメールアドレス変更・解約", "唯一の管理者が失った権限を戻す", "IAMの利用者に請求画面を見せる設定"]),
    list("普段の作業には使わない", "is-ng", ["EC2やS3を作る・直す", "チームで共有してログインする", "プログラムからAWSを操作する"]),
  );
  root.append(cols, el("p", "cf-note", "組織のメンバーアカウントは、管理アカウントからルートの認証情報をまとめて管理・削除できます。"));

  const org = box("アカウントを分ける：組織の中の単位");
  org.append(
    frame("組織（AWS Organizations）", "is-org",
      chip("管理アカウント", "請求と規則をまとめる", "is-root"),
      el("span", "cf-down", "↓ まとめて管理"),
      row(
        frame("OU：本番", "is-group", chip("ショップ本番", "メンバーアカウント"), chip("決済本番", "メンバーアカウント")),
        frame("OU：開発", "is-group", chip("開発", "メンバーアカウント"), chip("検証", "メンバーアカウント")),
      ),
    ),
    el("p", "cf-note", "開発アカウントで間違えて消しても、本番アカウントのリソースには原則として影響しません。"),
    cards(UNITS),
  );
  return [inside, root, org];
}

/* ---------- 責任共有モデル ---------- */
const CASES = {
  self: [
    ["S3", "s3", "ファイルを誤って全世界に公開した", "ブロックパブリックアクセスを有効のままにする"],
    ["EC2", "ec2", "OSの更新を忘れ、弱点から侵入された", "Patch Managerで更新を続ける"],
    ["IAM", "iam", "アクセスキーをGitHubに載せてしまった", "鍵を置かず、IAMロールを使う"],
    ["SG", "security-group", "DBを誰でも接続できる設定にした", "必要な通信元だけを許可する"],
  ],
  aws: [
    ["施設", "", "データセンターに不審者が入ろうとする", "入館の管理と監視"],
    ["機器", "", "サーバーのディスクが壊れる", "機器の交換と、安全な廃棄"],
    ["仮想化", "", "EC2を動かす仮想化基盤に弱点が見つかる", "基盤の修正"],
    ["RDS", "rds", "RDSのサーバーのOSに弱点が見つかる", "OSの更新"],
  ],
};
function responsibilityFigures() {
  const ex = box("具体例：これは誰が防ぐ？");
  ex.append(legend(["self", "aws"]));
  const zone = (who, title) => {
    const z = el("div", `cf-zone is-${who}`), g = el("div", "cf-cases");
    CASES[who].forEach(([tag, id, event, action]) => {
      const c = el("div", "cf-case");
      c.append(link(tag, id, "cf-tag"), el("p", "cf-event", event), el("span", "cf-down", "↓ 防ぐ・直す"), el("p", "cf-action", action));
      g.append(c);
    });
    z.append(el("b", "cf-zone-t", title), g);
    return z;
  };
  ex.append(zone("self", "自分の責任：クラウドの「中」に置いたもの・設定"), el("p", "cf-border", "▲ 自分　──　責任の境界　──　AWS ▼"), zone("aws", "AWSの責任：クラウドを動かす「土台」"));

  const m = box("使うサービスで、境界が動く");
  m.append(legend(["self", "aws"]), matrix(
    [["EC2", "ec2", "サーバーを借りる"], ["RDS", "rds", "DBを借りる"], ["Lambda", "lambda", "コードだけ置く"], ["S3", "s3", "ファイルだけ置く"]],
    [
      ["データを守る", ["self", "self", "self", "self"]],
      ["アクセス権限", ["self", "self", "self", "self"]],
      ["通信・公開の設定", ["self", "self", "self", "self"]],
      ["アプリのコード", ["self", "none", "self", "none"]],
      ["DBソフト・実行環境の更新", ["self", "aws", "aws", "aws"]],
      ["OSの更新", ["self", "aws", "aws", "aws"]],
      ["機器・施設", ["aws", "aws", "aws", "aws"]],
    ], "サービスごとの責任の分担"),
  el("p", "cf-note", "データ・権限・公開の設定は、どのサービスでも自分の責任です。RDSの更新の時間帯や版、Lambdaで使う言語の版は自分で選びます。"),
  more("AWSに任せる範囲を広げたサービス → ", "マネージドサービス", "managed-service"));
  return [ex, m];
}

/* ---------- マネージドサービス ---------- */
const SWAPS = [
  ["プログラムを動かす", "EC2", "ec2", "Lambda", "lambda", "サーバーの用意・OS更新・台数の調整"],
  ["コンテナを動かす", "EC2でECS", "ecs", "Fargate", "fargate", "コンテナを載せるサーバーの管理"],
  ["ファイルを保存する", "EC2＋EBS", "ebs", "S3", "s3", "容量の追加・ディスク故障への備え"],
  ["処理の順番待ちを作る", "EC2にRabbitMQ", "ec2", "SQS", "sqs", "サーバーの冗長化・ソフトの更新"],
];
function managedFigures() {
  const db = box("具体例：同じ「DB」でも、任せられる範囲が違う");
  db.append(legend(["self", "pick", "aws"]), matrix(
    [["EC2にMySQL", "ec2", "自分で管理"], ["RDS", "rds", "マネージド"], ["DynamoDB", "dynamodb", "フルマネージド"]],
    [
      ["データとアクセス権限", ["self", "self", "self"]],
      ["バックアップ", ["self", ["pick", "保存する日数"], ["pick", "PITRを有効に"]]],
      ["性能・容量の調整", ["self", ["pick", "サーバーの大きさ"], ["aws", "オンデマンドの場合"]]],
      ["故障時の切り替え", ["self", ["pick", "マルチAZにする"], "aws"]],
      ["DBソフトの更新", ["self", ["pick", "版と時間帯"], "aws"]],
      ["OSの更新", ["self", "aws", "aws"]],
      ["機器・施設", ["aws", "aws", "aws"]],
    ], "DBの運用作業の分担"),
  el("p", "cf-note", "右へ行くほど緑が増え、自分の作業が減ります。ただし、データとアクセス権限は最後まで自分の責任です。DynamoDBはRDSと違う種類のDBなので、そのまま置き換えられるとは限りません。"));

  const sw = box("フルマネージドに変えると、何を任せられる？");
  const g = el("div", "cf-swaps");
  SWAPS.forEach(([job, a, aid, b, bid, gone]) => {
    const r = el("div", "cf-swap");
    const flow = el("div", "cf-swap-flow");
    flow.append(link(a, aid, "cf-self"), el("span", "cf-arrow", "→"), link(b, bid, "cf-aws"));
    const p = el("p");
    p.append(el("b", "", "AWSに任せる作業"), el("span", "", gone));
    r.append(el("b", "cf-swap-t", job), flow, p);
    g.append(r);
  });
  sw.append(g);

  const keep = box("責任共有モデルで見ると：任せても残る責任");
  const fig = el("div", "cf-row");
  [["S3", "s3", "公開範囲の設定", "ファイルを誤って公開"], ["Lambda", "lambda", "コードと実行ロール", "弱点のあるコード・強すぎる権限"], ["DynamoDB", "dynamodb", "データとアクセス権限", "誰でも読める権限・消したデータ"]].forEach(([n, id, own, risk]) => {
    const c = el("div", "cf-keep");
    const top = el("div", "cf-self");
    top.append(el("small", "", "自分に残る"), el("b", "", own));
    const bottom = el("div", "cf-aws");
    bottom.append(el("small", "", "AWSに任せる"), el("b", "", "サーバー・OS・機器"));
    c.append(link(n, id, "cf-keep-t"), top, bottom, el("p", "", `自分で防ぐ事故：${risk}`));
    fig.append(c);
  });
  keep.append(fig, more("分担の考え方をくわしく → ", "責任共有モデル", "shared-responsibility"));
  return [db, sw, keep];
}

/* ---------- IAM ポリシーと最小権限 / IAM ロールと一時認証情報 ---------- */
const POLICY_JSON = `{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::my-app-logs/*",
    "Condition": { "Bool": { "aws:SecureTransport": "true" } }
  }]
}`;
function policyFigures() {
  const parts = drawFigure({ t: "pick", h: "ポリシーは「誰が・何を・どれに・いつ」の文", cols: ["決めること", "書く項目", "例"], rows: [
    ["許す？ 禁じる？", "必ず書く", "Effect", "Allow ＝ 許可", "ok"],
    ["どの操作？", "必ず書く", "Action", "s3:GetObject", "off"],
    ["どのリソース？", "権限のポリシーで書く", "Resource", "my-app-logs の中身", "off"],
    ["どんなとき？", "書かなくてもよい", "Condition", "HTTPS のときだけ", "off"],
    ["誰が？", "リソース側に付けるとき", "Principal", "AppRole", "key"],
  ], note: "人やロールに付けるポリシーには Principal を書きません。付けた相手が「誰が」になるためです。" });
  const d = el("details", "kf-json");
  d.append(el("summary", "", "実際の JSON を見る（ログの読み取りだけを許可）"), el("pre", "", POLICY_JSON));
  parts.append(d);
  return [
    drawFigure({ t: "flow", h: "認証は「本人か」、認可は「してよいか」", lanes: [["利用者", "社員"], ["認証", "社員証を確認"], ["認可", "IAMポリシー", "key"], ["S3", "倉庫"]], steps: [
      [1, 2, "ログインする", "または一時認証情報を使う"], [2, 3, "本人と確認", "ここではまだ何もできない"], [3, 4, "読む：許可", "s3:GetObject", "ok"], [3, 3, "消す：拒否", "許可がない", "ng"]] }),
    parts,
    drawFigure({ t: "pick", h: "判定は上から：Deny がいちばん強い", cols: ["当てはまる条件", "調べる順番", "結果"], rows: [
      ["1 か所でも Deny", "ほかの Allow より強い", "① Deny を探す", "✕ 拒否", "ng"],
      ["上限の外", "Allow があっても使えない", "② SCP・境界を調べる", "✕ 拒否", "ng"],
      ["Allow がある", "書いてある操作だけ", "③ Allow を探す", "◯ 許可", "ok"],
      ["何も書いていない", "はじめの状態", "④ 暗黙の拒否", "✕ 拒否", "ng"],
    ] }),
    drawFigure({ t: "sum", h: "別のアカウントへは、両側の許可が必要", parts: [["呼び出し側", "IDベースのポリシー", "S3 を読んでよい"], ["受け側", "リソースベースのポリシー", "この相手に見せてよい"]], result: ["使える", "片方だけなら拒否"],
      note: "同じアカウントの中なら、原則どちらか一方の許可で使えます。KMS キーとロールの信頼ポリシーは例外で、受け側の許可が欠かせません。" }),
    drawFigure({ t: "pick", h: "ポリシーは「与える」と「上限だけ」に分かれる", cols: ["付ける相手", "ポリシーの種類", "役割"], rows: [
      ["人・アプリに付ける", "ユーザー・グループ・ロール", "IDベース", "許可を与える", "ok"],
      ["モノに付ける", "S3・KMS・SQS など", "リソースベース", "許可を与える", "ok"],
      ["組織に付ける", "アカウント・OU", "SCP", "上限を決めるだけ", "self"],
      ["1 人・1 ロールに付ける", "ロール作成を任せるとき", "アクセス許可の境界", "上限を決めるだけ", "self"],
    ] }),
    drawFigure({ t: "ab", h: "最小権限なら、漏れても被害が小さい", a: ["広すぎる：Action も Resource も *", [["鍵が漏れる", "", "ng"], ["全部のデータ", "読む・消す", "ng"], ["全サービス", "作る・止める", "ng"]], "被害がアカウント全体に広がる", "ng"], b: ["必要な分だけ", [["鍵が漏れる", "", "ng"], ["reports の中", "読むだけ", "ok"], ["ほかは拒否", "", "ok"]], "操作と場所を絞り、必要なら IP や HTTPS の条件も足す", "ok"] }),
    drawFigure({ t: "flow", h: "使いながら、余分な権限を削る", lanes: [["ポリシー", "自分が直す"], ["Access Analyzer", "点検する", "key"]], steps: [
      [1, 1, "小さく始める", "必要と思う分だけ"], [2, 1, "外部への公開を知らせる", "外部アクセスの分析（無料）"], [2, 1, "使っていない権限を知らせる", "未使用アクセスの分析（有料）"], [2, 1, "使った分だけの案を作る", "CloudTrail の履歴から生成"], [1, 1, "余分を削る", "これをくり返す", "ok"]] }),
  ];
}
function roleFigures() {
  return [
    drawFigure({ t: "ab", h: "鍵を埋め込まず、必要なときに借りる", a: ["アクセスキーを埋め込む", [["コードに鍵"], ["GitHub へ", "うっかり公開", "ng"], ["悪用される", "", "ng"]], "止めるまで、ずっと使えてしまう", "ng"], b: ["ロールを渡す", [["EC2"], ["ロール", "期限つきの入館証", "key"], ["S3 を読む", "", "ok"]], "コードに鍵が無い。期限が来れば自動で交換", "ok"] }),
    drawFigure({ t: "sum", h: "ロールには 2 種類のポリシーが要る", parts: [["信頼ポリシー", "誰が借りてよいか", "ec2.amazonaws.com"], ["許可ポリシー", "借りて何をしてよいか", "s3:GetObject"]], result: ["S3 を読める", "片方だけでは不可"] }),
    drawFigure({ t: "flow", h: "借りるたびに、STS が新しい鍵を出す", lanes: [["借りる側", "EC2・人など"], ["AWS STS", "受付", "key"], ["S3 など", "使いたいもの"]], steps: [
      [1, 2, "ロールを借りたい", "AssumeRole"], [2, 2, "信頼ポリシーを確認", "貸してよい相手か"], [2, 1, "3点セットを返す", "キーID・シークレット・トークン", "ok"], [1, 3, "操作する", "許可ポリシーの範囲だけ", "ok"], [1, 3, "期限が切れると使えない", "続けるなら①から", "ng"]],
      note: "EC2 や Lambda では、この受け取りと交換を AWS が自動で行います。" }),
    drawFigure({ t: "time", h: "漏れたあと、いつまで使えるか", mark: [30, "漏えい"], bars: [["ユーザーの鍵", [[0, 30, "正規の利用", "ok"], [30, 100, "人が止めるまで使える", "ng"]]], ["ロールの鍵", [[0, 30, "正規の利用", "ok"], [30, 55, "使える", "ng"], [55, 100, "期限切れで無効", "off"]]]], note: "ロールの鍵も、期限までは使えます。漏えいに気づいたら、期限を待たずにセッションを無効にします。" }),
    drawFigure({ t: "pick", h: "借りる相手で、渡し方が変わる", cols: ["借りる相手", "渡し方", "特徴"], rows: [
      ["EC2 のアプリ", "", "インスタンスプロファイル", "鍵を置かない", "ok"],
      ["Lambda の関数", "", "実行ロール", "鍵を置かない", "ok"],
      ["別アカウントの人", "読み取り専用など", "AssumeRole で切り替え", "両側の許可が必要", "key"],
      ["社内 AD・GitHub Actions", "SAML・OIDC で本人確認", "フェデレーション", "AWS に利用者を作らない", "ok"],
      ["AWS のサービス自身", "", "サービスにリンクされたロール", "AWS が中身を決める", "off"],
    ], note: "IAM ユーザーの長期の鍵は、ロールを使えない古いツールなど、例外だけにします。" }),
    drawFigure({ t: "ab", h: "外部の会社に貸すなら、合言葉も確認する", a: ["外部 ID なし", [["悪い利用者", "", "ng"], ["SaaS の会社", "頼まれて動く"], ["あなたのロール", "", "ng"]], "ロールの ARN を知られると、他人の依頼で使われうる", "ng"], b: ["外部 ID あり", [["悪い利用者", "", "ng"], ["SaaS の会社", "別の合言葉"], ["✕ 拒否", "sts:ExternalId", "ok"]], "信頼ポリシーの条件と合わないので借りられない", "ok"], note: "この問題を「混乱した代理（Confused Deputy）」と呼びます。" }),
  ];
}
// 「試験・設計のポイント」を箇条書きで出す項目: [見出し, 文]
const conceptPoints = {
  "iam-policy": [
    ["認証と認可は別", "誰がログインしたかと、どの操作を許すかを分けて設計する。"],
    ["Deny が最優先", "例外なく禁止したい操作（CloudTrail の停止、HTTPS 以外の通信など）は Deny で縛る。"],
    ["別アカウントは両側", "許可を付けたのに使えないときは、受け側のポリシーやロールの信頼ポリシーを確認する。"],
  ],
  "iam-role": [
    ["鍵を置かない", "「アクセスキーを埋め込まない」「ローテーションの手間をなくす」とあれば、IAMロールと一時認証情報。"],
    ["別アカウントは両側", "呼び出し側の sts:AssumeRole の許可と、受け側ロールの信頼ポリシーの両方が必要。"],
    ["時間も権限も最小に", "セッションの有効時間は用途に合わせて短くし、許可ポリシーの操作と対象も絞る。"],
    ["外部の会社には外部 ID", "SaaS などに貸すロールは、信頼ポリシーの条件に sts:ExternalId を入れる。"],
  ],
};
export const conceptFigures = (id) => ({ "aws-account": accountFigures, "shared-responsibility": responsibilityFigures, "managed-service": managedFigures, "iam-policy": policyFigures, "iam-role": roleFigures })[id]?.() || (FOUNDATION_FIGURES[id]?.figs || []).map(drawFigure);
export const pointsOf = (id) => conceptPoints[id] || FOUNDATION_FIGURES[id]?.points;
