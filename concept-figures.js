// AWS基礎知識の図解: AWSアカウント・責任共有モデル・マネージドサービス。
// 責任の色は共通: 黄 = 自分、しま = 選ぶのは自分で作業は AWS、緑 = AWS。
import { el } from "./ui.js";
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

export const conceptFigures = (id) => ({ "aws-account": accountFigures, "shared-responsibility": responsibilityFigures, "managed-service": managedFigures })[id]?.() || [];
