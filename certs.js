// 資格ガイド(#certs): AWS 認定の各資格の方向性(どんな役割に向けた資格か)と意義(取ると何を示せるか)をまとめる。
// 対象者の経験の目安は各試験ガイドの「対象となる受験者」と照合した(CHECKED の時点)。試験の一覧と分野は data/exams.js。
import { EXAMS, LEVELS, examByCode } from "./data/exams.js";
import { goalCodes, goalDate, haveCodes, setGoal, openGoalDialog, MAX_GOALS } from "./goal.js?v=20261117c";

const CHECKED = "2026-12-04";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const LEVEL_INFO = {
  Foundational: ["基礎", "クラウドや AI の全体像を理解していることを示す入口。技術職以外も対象。"],
  Business: ["ビジネス", "技術を作る側ではなく、AI をどう事業に使うかを判断する立場向け。"],
  Associate: ["アソシエイト", "AWS で実際に設計・構築・運用できる実務者であることを示す中核の資格。"],
  Professional: ["プロフェッショナル", "大規模・複雑な環境で設計や自動化を主導できる上級者向け。"],
  Specialty: ["専門知識", "ネットワークやセキュリティなど 1 つの分野を深く扱う専門家向け。"],
};

// 方向性(role / dir)・意義(why)・経験の目安(exp)・向いている人(fit)・次の一歩(next)
const INFO = {
  "CLF-C02": {
    role: "クラウドの共通言語", dir: "AWS の基本概念・主要サービス・セキュリティの責任分担・料金とサポートを、技術の深掘りなしに広く押さえる。",
    why: "営業・企画・管理職も含めて「AWS の話が通じる」ことを示せる。チーム全体の底上げや、技術系の資格に進む前の地図づくりに役立つ。",
    exp: "AWS クラウドに触れた期間が最大 6 か月程度(IT の実務経験は問わない)", fit: "クラウド初学者、非エンジニア、新入社員", next: ["SAA-C03", "AIF-C01"],
  },
  "AIF-C01": {
    role: "AI・生成 AI のリテラシー", dir: "AI / ML と生成 AI の基本、基盤モデルの使い方(プロンプト・RAG・ファインチューニング)、責任ある AI とガバナンスを理解する。",
    why: "モデルを作る人でなくても、生成 AI を正しく選び・使い・リスクを説明できることを示せる。AI 活用の企画や社内展開で信頼されやすい。",
    exp: "AWS 上の AI / ML 技術に触れた期間が最大 6 か月程度", fit: "AI 活用を進める企画職・PM・エンジニアの入口", next: ["MLA-C02", "AIP-C01", "AIB-C01"],
  },
  "AIB-C01": {
    role: "AI を事業にする判断者", dir: "AI の基礎知識に加え、AI 戦略の立て方、投資対効果、ガバナンス、組織の変革の進め方を扱う。",
    why: "技術実装ではなく「どの業務に AI を使い、どう価値とリスクを管理するか」を判断できる人材であることを示せる。",
    exp: "AI を導入するチームと一緒に働いた経験が 6 か月程度(コーディングや AWS での実装経験は不要)", beta: true, fit: "経営企画、事業責任者、DX 推進、コンサルタント", next: ["AIF-C01"],
  },
  "SAA-C03": {
    role: "設計の標準資格", dir: "要件から、セキュア・回復性・高性能・コスト最適の 4 観点でサービスを組み合わせた構成を選ぶ。Well-Architected の考え方が土台。",
    why: "知名度が高く、「AWS で一通りの構成を設計できる」ことの証明として求人や案件の要件に挙がりやすい。",
    exp: "AWS のサービスを使ってクラウドの仕組みを設計した実務経験 1 年以上", fit: "インフラ・アプリのエンジニア、SIer、設計に関わるすべての人", next: ["SAP-C03", "SOA-C03", "DVA-C03"],
  },
  "SOA-C03": {
    role: "運用・SRE の実務", dir: "監視とログ、障害からの復旧、自動化されたデプロイ、セキュリティとネットワークの運用など、動いているシステムを安定させ続ける力を問う。",
    why: "作ったあとの「運用で困らない」力を示せる。旧 SysOps Administrator を引き継いだ資格で、運用設計や SRE 職との相性が良い。",
    exp: "AWS でのデプロイ・管理・トラブルシューティングの経験 1 年と、システム管理者など運用職の経験 1 年以上", fit: "運用・保守エンジニア、SRE、クラウド基盤の担当者", next: ["DOP-C02", "SCS-C03"],
  },
  "DEA-C01": {
    role: "データ基盤の構築", dir: "データの取り込みと変換、データストアの選び方、パイプラインの運用、データのセキュリティとガバナンスを扱う。",
    why: "分析や AI の前提となるデータ基盤を、AWS で設計・運用できることを示せる。データエンジニアという職種の専門性を客観的に伝えられる。",
    exp: "データエンジニアリングの実務 2〜3 年相当と、AWS の実務 1〜2 年以上", fit: "データエンジニア、分析基盤の担当者、BI エンジニア", next: ["MLA-C02", "SAP-C03"],
  },
  "DVA-C03": {
    role: "クラウドで作る開発者", dir: "SDK / API を使ったアプリ開発、サーバーレス、認証と権限、CI/CD とテスト、トラブルシューティングを扱う。",
    why: "インフラ担当に頼らず、AWS のサービスを組み込んだアプリを作って届けられることを示せる。サーバーレス開発の基礎力の証明になる。",
    exp: "AWS を使ったアプリケーションの開発・保守の実務経験 1 年以上", fit: "アプリ開発者、バックエンドエンジニア、サーバーレス開発者", next: ["DOP-C02", "AIP-C01"],
  },
  "MLA-C02": {
    role: "ML を本番で動かす", dir: "データ準備、モデルと基盤モデルの開発、デプロイとオーケストレーション、監視と保護まで、ML / AI を本番運用に乗せる工程を扱う。",
    why: "モデルを作るだけでなく、SageMaker などで ML を運用まで持っていける MLOps の力を示せる。",
    exp: "SageMaker AI や Bedrock などを使った ML エンジニアリングの経験 1 年以上と、バックエンド・DevOps・データ系など関連職の経験 1 年以上", fit: "ML エンジニア、データサイエンティスト、MLOps 担当", next: ["AIP-C01"],
  },
  "SAP-C03": {
    role: "大規模設計の上級資格", dir: "複数アカウント・ハイブリッド・移行・事業継続・コスト・ガバナンスが絡む、組織規模の複雑な要件から最適な設計を選ぶ。",
    why: "AWS 資格の最難関の一つで、アーキテクトとして設計を主導できる上級者の証明になる。合格すると SAA の有効期限も更新される。",
    exp: "AWS でのソリューション設計・実装の実務経験 2 年以上", fit: "ソリューションアーキテクト、テックリード、移行プロジェクトのリーダー", next: ["ANS-C01", "SCS-C03"],
  },
  "DOP-C02": {
    role: "自動化と DevOps の上級資格", dir: "CI/CD、IaC、回復性の設計、監視とログ、インシデント対応、セキュリティの自動化を、組織の仕組みとして作る。",
    why: "開発と運用の両方を理解し、リリースと運用を自動化で回せる上級者であることを示せる。合格すると SOA と DVA の有効期限も更新される。",
    exp: "AWS 環境のプロビジョニング・運用・管理の実務経験 2 年以上と、開発ライフサイクルやスクリプトの経験", fit: "DevOps エンジニア、SRE、プラットフォームエンジニア", next: ["SAP-C03", "SCS-C03"],
  },
  "AIP-C01": {
    role: "生成 AI アプリの上級開発", dir: "基盤モデルの選択と統合、RAG やエージェントの実装、安全性とガバナンス、コストと性能の最適化、評価とトラブルシューティングを扱う。",
    why: "Amazon Bedrock などで生成 AI を本番品質のアプリとして作れることを示す、比較的新しい上級資格。需要が伸びている分野の専門性を示せる。",
    exp: "本番アプリ開発の経験 2 年以上と、生成 AI を実際に扱った経験 1 年", fit: "生成 AI アプリの開発者、AI エンジニア", next: ["SCS-C03"],
  },
  "ANS-C01": {
    role: "ネットワークの専門家", dir: "VPC の設計、オンプレミスとのハイブリッド接続(Direct Connect・VPN)、DNS、マルチアカウントのネットワーク、運用とセキュリティを深く扱う。",
    why: "クラウドとオンプレミスをつなぐ大規模ネットワークを任せられる専門家であることを示せる。資格の中でも難度が高い。",
    exp: "ネットワークの実務経験 5 年以上(うちクラウド・ハイブリッドのネットワーク 2 年以上)", note: "公式の試験一覧では 2026-12-31 に提供終了と案内されています。受験予定なら早めに日程を確認してください。", fit: "ネットワークエンジニア、インフラアーキテクト", next: ["SCS-C03", "SAP-C03"],
  },
  "SCS-C03": {
    role: "セキュリティの専門家", dir: "脅威の検出、インシデント対応、インフラ保護、ID とアクセス管理、データ保護(暗号化・鍵管理)、ガバナンスを深く扱う。",
    why: "AWS 環境のセキュリティを設計・運用・監査できる専門家であることを示せる。どの職種でも評価されやすく、上位資格と組み合わせる人が多い。",
    exp: "クラウドのソリューションを保護する実務 3〜5 年相当", fit: "セキュリティエンジニア、クラウドセキュリティ担当、監査・ガバナンス担当", next: ["SAP-C03", "ANS-C01"],
  },
};

// 目的別のおすすめの順番
const PATHS = [
  ["設計(アーキテクト)", ["CLF-C02", "SAA-C03", "SAP-C03"]],
  ["運用・SRE", ["CLF-C02", "SOA-C03", "DOP-C02"]],
  ["アプリ開発", ["SAA-C03", "DVA-C03", "DOP-C02"]],
  ["データ・ML", ["DEA-C01", "MLA-C02", "AIP-C01"]],
  ["生成 AI", ["AIF-C01", "DVA-C03", "AIP-C01"]],
  ["セキュリティ・ネットワーク", ["SAA-C03", "SCS-C03", "ANS-C01"]],
  ["ビジネス・企画", ["CLF-C02", "AIF-C01", "AIB-C01"]],
];

const COMMON = [
  ["有効期間", "AWS 認定は 3 年間有効です。最新版の同じ試験に再合格すると更新できるほか、上位の試験でも更新されます(例: Associate か Professional のどれかで CLF、SAP-C03 で SAA、DOP-C02 で SOA と DVA、MLA-C02 か AIP-C01 で AIF)。"],
  ["前提条件", "どの試験にも受験の前提資格はありません。いきなりプロフェッショナルを受けることもできますが、範囲が重なるアソシエイトから進めると効率的です。"],
  ["合格の特典", "デジタルバッジ(Credly で発行され、名刺や SNS で提示できる)、次の試験や再認定に使える 50% 割引クーポン、re:Invent などのイベントでの認定者ラウンジの利用などがあります。"],
];

const SOURCES = [
  ["AWS 認定(公式)", "https://aws.amazon.com/jp/certification/"],
  ["AWS 認定の試験ガイド(対象となる受験者)", "https://docs.aws.amazon.com/aws-certification/latest/examguides/aws-certification-exam-guides.html"],
  ["再認定(有効期間と更新)", "https://aws.amazon.com/jp/certification/recertification/"],
  ["AWS 認定の特典", "https://aws.amazon.com/jp/certification/benefits/"],
];

const PASS = { Foundational: 700, Business: 700, Associate: 720, Professional: 750, Specialty: 750 };
const current = () => EXAMS.filter((e) => !e.retire && INFO[e.code]);

function card(e, goals, have) {
  const i = INFO[e.code];
  const tag = goals.includes(e.code) ? '<span class="cg-tag goal">🎯 目標</span>' : have.includes(e.code) ? '<span class="cg-tag have">✅ 取得済み</span>' : "";
  return `<article class="cg-card lv-${e.level}" id="cert-${e.code}">
    <header><span class="cg-code">${e.code}</span>${i.beta ? '<span class="cg-tag beta">ベータ</span>' : ""}${tag}<h3>${esc(e.name)}</h3><p class="cg-role">${esc(i.role)}</p></header>
    <dl>
      <dt>方向性</dt><dd>${esc(i.dir)}</dd>
      <dt>意義</dt><dd>${esc(i.why)}</dd>
      <dt>経験の目安</dt><dd>${esc(i.exp)}</dd>
      ${i.note ? `<dt>注意</dt><dd class="cg-note">${esc(i.note)}</dd>` : ""}
      <dt>向いている人</dt><dd>${esc(i.fit)}</dd>
      <dt>試験の分野</dt><dd><ul class="cg-dom">${e.domains.map(([d, w]) => `<li><span>${esc(d)}</span><b>${w}%</b></li>`).join("")}</ul></dd>
      <dt>次の一歩</dt><dd class="cg-next">${i.next.map((c) => `<a href="#certs" data-jump="${c}">${c}</a>`).join("")}</dd>
    </dl>
    <footer><span>${e.real[0]} 問 · ${e.real[1]} 分 · 合格 ${PASS[e.level]} / 1000</span><a href="${e.guide}" target="_blank" rel="noopener">公式の試験ガイド ↗</a></footer>
  </article>`;
}

// 上位の試験に合格すると更新される資格(公式「再認定」ページ)。キー = 更新される資格、値 = 更新に使える上位の試験
const RENEWED_BY = {
  "CLF-C02": ["SAA-C03", "SOA-C03", "DEA-C01", "DVA-C03", "MLA-C02", "SAP-C03", "DOP-C02", "AIP-C01"],
  "AIF-C01": ["MLA-C02", "AIP-C01"],
  "SAA-C03": ["SAP-C03"],
  "DVA-C03": ["DOP-C02"],
  "SOA-C03": ["DOP-C02"],
  "DEA-C01": ["AIP-C01"],
  "MLA-C02": ["AIP-C01"],
};
const LV_RANK = { Foundational: 0, Business: 0, Associate: 1, Professional: 2, Specialty: 2 };
/** 取得済みの資格(旧版を含む)を、同じ系統の現行の試験コードに置き換える */
function heldCurrent(have) {
  const out = new Map(); // 現行コード → 登録した資格コード(旧版ならそのコード)
  for (const c of have) {
    const fam = examByCode.get(c)?.family;
    const cur = EXAMS.find((e) => e.family === fam && !e.retire);
    if (cur && (!out.has(cur.code) || c === cur.code)) out.set(cur.code, c);
  }
  return out;
}
/** 取得済みの資格から、次に受けられる資格の候補と理由を作る */
function options(have) {
  const held = heldCurrent(have);
  const map = new Map();
  const add = (c, kind, text) => {
    if (held.has(c) || !INFO[c]) return;
    if (!map.has(c)) map.set(c, { code: c, score: 0, reasons: [], renew: [] });
    const o = map.get(c);
    if (kind === "renew") o.renew.push(text);
    else o.reasons.push(text);
    o.score += kind === "next" ? 3 : kind === "path" ? 2 : 1;
  };
  for (const h of held.keys()) for (const n of INFO[h]?.next || []) add(n, "next", `${held.get(h)} の次の一歩`);
  for (const [t, cs] of PATHS) {
    const got = cs.filter((c) => held.has(c)).length;
    if (!got) continue;
    const nx = cs.find((c) => !held.has(c));
    if (nx) add(nx, "path", `「${t}」の道 ${got}/${cs.length}`);
  }
  for (const [lower, uppers] of Object.entries(RENEWED_BY)) if (held.has(lower)) for (const u of uppers) if (map.has(u)) add(u, "renew", held.get(lower));
  const top = Math.max(-1, ...[...held.keys()].map((c) => LV_RANK[examByCode.get(c).level]));
  const list = [...map.values()].sort((a, b) => b.score - a.score || LV_RANK[examByCode.get(a.code).level] - LV_RANK[examByCode.get(b.code).level]);
  // まだ手を付けていない分野(同じレベル以上で、候補に出ていないもの)
  const other = EXAMS.filter((e) => !e.retire && INFO[e.code] && !held.has(e.code) && !map.has(e.code) && LV_RANK[e.level] >= Math.min(top, 1));
  return { held, list, other, top };
}

function mine(goals, have) {
  const { held, list, other, top } = options(have);
  const full = goals.length >= MAX_GOALS;
  const goalBtn = (c) => goals.includes(c) ? '<span class="cg-tag goal">🎯 目標に設定済み</span>' : `<button type="button" class="cg-goal" data-goal="${c}" ${full ? `disabled title="目標は ${MAX_GOALS} つまでです"` : ""}>🎯 目標にする</button>`;
  const row = (o) => {
    const e = examByCode.get(o.code), i = INFO[o.code];
    return `<li class="cg-opt lv-${e.level}"><div class="cg-opt-h"><a href="#certs" data-jump="${o.code}" class="cg-opt-code">${o.code}</a><b>${esc(e.name)}</b><small>${LEVEL_INFO[e.level][0]}</small></div>
      <p class="cg-opt-role">${esc(i.role)} ── ${esc(i.dir)}</p>
      <p class="cg-opt-why">${o.reasons.map((r) => `<span>${esc(r)}</span>`).join("")}${o.renew.length ? `<span class="renew">合格すると ${o.renew.join("・")} も更新</span>` : ""}</p>
      <div class="cg-opt-acts">${goalBtn(o.code)}</div></li>`;
  };
  const haveChips = have.length ? have.map((c) => `<span class="cg-have-chip" title="${esc(examByCode.get(c)?.name || c)}">✅ ${c}</span>`).join("") : '<span class="cg-none">まだ登録されていません</span>';
  let body;
  if (!held.size) {
    const starts = [["CLF-C02", "クラウドが初めてなら"], ["AIF-C01", "AI・生成 AI から入るなら"], ["SAA-C03", "実務で AWS を触っているなら"], ["AIB-C01", "ビジネス側の立場なら"]];
    body = `<p class="cg-mine-lead">取得済みの資格を登録すると、そこから進める資格を理由つきで示します。まだない場合は、立場に合わせて次の入口から選べます。</p>
      <ol class="cg-opts">${starts.map(([c, why]) => row({ code: c, reasons: [why], renew: [] })).join("")}</ol>`;
  } else {
    const levelMsg = top >= 2 ? "上級(プロフェッショナル/専門知識)まで取得済みです。別の分野へ広げるか、専門を深める段階です。" : top === 1 ? "アソシエイトを取得済みです。同じ分野の上級に進むか、隣の分野のアソシエイトで幅を広げられます。" : "基礎を取得済みです。実務の役割に合わせてアソシエイトに進むのが次の段階です。";
    body = `<p class="cg-mine-lead">${levelMsg}</p>
      <h3>おすすめの次の資格</h3>
      <ol class="cg-opts">${list.slice(0, 6).map(row).join("")}</ol>
      ${other.length ? `<details class="cg-other"><summary>そのほかの選択肢(${other.length})</summary><ol class="cg-opts">${other.map((e) => row({ code: e.code, reasons: [LEVEL_INFO[e.level][0] + "・新しい分野"], renew: [] })).join("")}</ol></details>` : ""}`;
  }
  return `<section class="cg-mine panel" aria-labelledby="cg-mine-t">
      <div class="cg-mine-top"><h2 id="cg-mine-t">あなたの次の選択肢</h2><button type="button" class="cg-edit">取得済み・目標を登録/変更</button></div>
      <p class="cg-have"><b>取得済み</b>${haveChips}</p>
      ${goals.length ? `<p class="cg-have"><b>目標</b>${goals.map((c) => `<span class="cg-have-chip goal">🎯 ${c}</span>`).join("")}</p>` : ""}
      ${body}
    </section>`;
}

function render() {
  const page = $("certs");
  if (!page) return;
  const goals = goalCodes(), have = haveCodes();
  const list = current();
  page.innerHTML = `<header class="cg-head">
      <p class="eyebrow">CERTIFICATION GUIDE</p>
      <h1>資格ガイド</h1>
      <p>AWS 認定 ${list.length} 資格の方向性(どんな役割に向けた資格か)と意義(取ると何を示せるか)をまとめました。経験の目安は各試験ガイドの「対象となる受験者」を元にしています。</p>
    </header>
    ${mine(goals, have)}
    <section class="cg-paths panel" aria-label="目的別のおすすめの順番">
      <h2>目的別のおすすめの順番</h2>
      <ol>${PATHS.map(([t, cs]) => `<li><b>${t}</b><span>${cs.map((c) => `<a href="#certs" data-jump="${c}">${c}</a>`).join('<i aria-hidden="true">→</i>')}</span></li>`).join("")}</ol>
    </section>
    ${LEVELS.map((lv) => {
      const ex = list.filter((e) => e.level === lv);
      if (!ex.length) return "";
      return `<section class="cg-level" aria-labelledby="cg-${lv}"><div class="cg-level-h"><h2 id="cg-${lv}">${LEVEL_INFO[lv][0]}<small>${lv}</small></h2><p>${LEVEL_INFO[lv][1]}</p></div>
        <div class="cg-grid">${ex.map((e) => card(e, goals, have)).join("")}</div></section>`;
    }).join("")}
    <section class="cg-common panel"><h2>すべての資格に共通すること</h2><dl>${COMMON.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join("")}</dl></section>
    <p class="cg-src">確認日 ${CHECKED} ・ 出典: ${SOURCES.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(" / ")}。経験の目安は推奨であり受験資格ではありません。受験料と予約は「<a href="#exam">試験の予約・受験料</a>」へ。</p>`;
  page.querySelector(".cg-edit")?.addEventListener("click", openGoalDialog);
  page.querySelectorAll("[data-goal]").forEach((b) =>
    b.addEventListener("click", () => {
      const cur = goalCodes();
      if (cur.length >= MAX_GOALS || cur.includes(b.dataset.goal)) return;
      setGoal({ exams: [...cur, b.dataset.goal], date: goalDate(), have: haveCodes() });
    }),
  );
  page.querySelectorAll("[data-jump]").forEach((a) =>
    a.addEventListener("click", (ev) => {
      ev.preventDefault();
      const t = $("cert-" + a.dataset.jump);
      if (!t) return;
      t.scrollIntoView({ behavior: "smooth", block: "start" });
      t.classList.remove("flash");
      void t.offsetWidth;
      t.classList.add("flash");
    }),
  );
}

let dirty = true;
const onChange = () => {
  if ($("certs") && !$("certs").hidden) render();
  else dirty = true;
};
window.addEventListener("goal-change", onChange);
window.addEventListener("route-change", (e) => {
  if (e.detail?.page === "certs" && dirty) {
    dirty = false;
    render();
  }
});
if (location.hash.startsWith("#certs")) {
  dirty = false;
  render();
}
