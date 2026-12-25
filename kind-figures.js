// 詳しい解説(ダイアログ)のうち、図で説明する項目。キーは「サービス ID/項目名」。
import { el, animFold } from "./ui.js";
import { FEATURE_PART } from "./data/feature-figures/index.js?v=20261225a";

const box = (title) => {
  const b = el("div", "ex-box wide kf");
  b.append(el("h3", "", title));
  return b;
};
const add = (parent, ...kids) => { parent.append(...kids); return parent; };
const item = (tag, cls, main, sub) => add(el(tag, cls), el("b", "", main), ...(sub ? [el("small", "", sub)] : []));

function stsFigures() {
  // 1. やりとりの流れ。列 = 登場するもの、行 = 時間の順
  const flow = box("流れ：AssumeRole で頼むと、STS が発行する");
  const seq = el("ol", "kf-seq");
  const step = (cls, no, main, sub, extra) => {
    const li = item("li", `kf-step ${cls}`, `${no} ${main}`, sub);
    if (extra) li.append(extra);
    return li;
  };
  const keys = el("span", "kf-keys");
  ["アクセスキー ID", "シークレットアクセスキー", "セッショントークン"].forEach((k) => keys.append(el("span", "", k)));
  const lanes = add(el("div", "kf-lanes"),
    item("div", "kf-lane", "呼び出し側", "来客（EC2・別アカウントなど）"),
    item("div", "kf-lane is-sts", "AWS STS", "受付"),
    item("div", "kf-lane", "S3 など", "入りたい部屋"));
  seq.append(
    step("is-right a-12", "①", "AssumeRole で頼む", "「このロールの権限を貸して」＝ 申請書"),
    step("a-2", "②", "許可を確認", "貸してよい相手か"),
    step("is-left is-pass a-12", "③", "3点セットを返す", "期限つきの入館証", keys),
    step("is-right is-pass a-13", "④", "3点セットで操作する", "ロールに許可された範囲だけ"),
    step("is-right is-ng a-13", "⑤", "期限が切れると ✕", "続けるなら、もう一度①から"),
  );
  const mis = add(el("div", "kf-mis"),
    item("p", "is-ng", "✕ 逆の順番", "STS で作った認証情報を、AssumeRole に渡して使う"),
    item("p", "is-ok", "◯ 正しい順番", "AssumeRole を呼び出すと、STS から認証情報が返ってくる"));
  add(flow, lanes, seq, mis);

  // 2. ② の確認の中身
  const gate = box("②の確認：両側の許可がそろうと発行");
  add(gate,
    add(el("div", "kf-gate"),
      add(item("div", "kf-side", "呼び出し側のポリシー", "「借りに行ってよい」"), el("code", "", "sts:AssumeRole を許可")),
      el("span", "kf-op", "＋"),
      add(item("div", "kf-side", "ロールの信頼ポリシー", "「この相手に貸してよい」"), el("code", "", "Principal に呼び出し側を指定")),
      el("span", "kf-op", "＝"),
      item("div", "kf-side is-pass", "発行", "3点セット")),
    el("p", "kf-note", "別のアカウントのロールでは、必ず両方が必要です。同じアカウントで、信頼ポリシーに相手のユーザーやロールを直接指定した場合は、信頼ポリシーだけでも借りられます。SCP などで拒否されていれば発行されません。"));

  // 3. 頼み方(API)の違い
  const api = box("主な頼み方：誰が頼むかで選ぶ");
  const list = el("div", "kf-apis"), cols = ["頼む人", "使う API", "もらえる権限"];
  list.append(colHead(cols));
  [
    ["AWS の中のユーザー・ロール", "別アカウントの操作など", "AssumeRole", true],
    ["社内 AD などの利用者", "SAML で認証", "AssumeRoleWithSAML", true],
    ["GitHub Actions・Kubernetes", "OIDC で認証", "AssumeRoleWithWebIdentity", true],
    ["IAM ユーザー本人", "MFA 済みの証明がほしい", "GetSessionToken", false],
  ].forEach(([who, why, name, changes]) => list.append(labeled(add(el("div", "kf-api"),
    item("div", "kf-who", who, why),
    el("code", "", name),
    item("div", `kf-res ${changes ? "is-pass" : "is-same"}`, changes ? "ロールの権限に変わる" : "本人のまま")), cols)));
  api.append(list);

  // 4. 漏えいしたとき
  const leak = box("漏えいしたとき：古いセッションをまとめて拒否");
  const bar = (label, cls, text) => add(el("div", "kf-bar-row"), el("span", "", label), el("div", `kf-bar ${cls}`, text));
  add(leak,
    add(el("div", "kf-time"),
      add(el("div", "kf-bar-row kf-now"), el("span"), el("div", "", "▼ 10:30 ロールに Deny を付ける")),
      bar("10:00 に発行（漏えい）", "is-cut", "使える"),
      bar("10:10 に発行（正規の利用）", "is-cut is-late", "使える"),
      bar("10:40 に発行し直し", "is-new", "使える")),
    el("p", "kf-note", "「10:30 より前に発行されたものは拒否」という条件（aws:TokenIssueTime）を使います。正規の利用者も止まりますが、もう一度ロールを引き受ければ続けられます。"));
  return [flow, gate, api, leak];
}

// データで書いた図(data/kind-figures/part-NN.js)を組み立てる。書き方は tools/check-kind-figures.mjs の先頭を参照
const TONE = { ok: "is-pass", ng: "is-ng", self: "is-self", aws: "is-aws", key: "is-key", off: "is-same" };
const tone = (t) => TONE[t] || "";
// 3 列の図の見出し。広い画面では一番上に 1 行、スマホでは各欄の左に出す(data-label)
const colHead = (cols) => add(el("div", "kf-cols"), ...cols.map((c) => el("span", "", c)));
const labeled = (row, cols) => { [...row.children].forEach((x, i) => (x.dataset.label = cols[i])); return row; };
const NO = "①②③④⑤⑥⑦⑧";
const RENDER = {
  // 登場するものの間のやりとりを、時間の順に並べる
  flow({ lanes, steps }) {
    const n = lanes.length;
    const head = el("div", "kf-lanes"), seq = el("ol", "kf-seq");
    [head, seq].forEach((x) => (x.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`));
    lanes.forEach(([a, b, t]) => head.append(item("div", `kf-lane ${tone(t)}`, a, b)));
    seq.style.background = lanes.map((_, i) => `linear-gradient(#17201c, #17201c) ${((i + 0.5) / n) * 100}% 0 / 2px 100% no-repeat`).join(",");
    steps.forEach(([from, to, main, sub, t], i) => {
      const li = item("li", `kf-step ${from < to ? "is-right" : from > to ? "is-left" : ""} ${tone(t)}`, `${NO[i]} ${main}`, sub);
      li.style.gridColumn = `${Math.min(from, to)} / ${Math.max(from, to) + 1}`;
      seq.append(li);
    });
    return [head, seq];
  },
  // A ＋ B ＝ 結果
  sum({ parts, op = "＋", result }) {
    const g = el("div", "kf-sum");
    parts.forEach(([a, b, code], i) => {
      if (i) g.append(el("span", "kf-op", op));
      g.append(add(item("div", "kf-side", a, b), ...(code ? [el("code", "", code)] : [])));
    });
    g.append(el("span", "kf-op", "＝"), item("div", `kf-side ${tone(result[2] || "ok")}`, result[0], result[1]));
    return [g];
  },
  // 条件 → 選ぶもの → 結果。cols は 3 列の見出し
  pick({ rows, cols }) {
    const g = add(el("div", "kf-apis"), colHead(cols));
    rows.forEach(([who, why, name, res, t]) => g.append(labeled(add(el("div", "kf-api"),
      item("div", "kf-who", who, why), el("strong", "kf-name", name), item("div", `kf-res ${tone(t || "ok")}`, res)), cols)));
    return [g];
  },
  // 2 つの場合を上下に並べ、箱のつながりの違いを見せる
  ab({ a, b }) {
    return [a, b].map(([label, chain, end, t]) => {
      const row = el("div", "kf-chain");
      chain.forEach((c, i) => {
        const [m, sub, ct] = Array.isArray(c) ? c : [c];
        if (i) row.append(el("span", "kf-arrow", "→"));
        row.append(item("div", `kf-node ${tone(ct)}`, m, sub));
      });
      return add(el("div", `kf-case ${t === "ng" ? "is-bad" : "is-good"}`), el("b", "kf-case-t", label), row, el("p", "kf-end", end));
    });
  },
  // 時間の帯。位置は 0〜100
  time({ bars, mark }) {
    const g = el("div", "kf-tl");
    if (mark) {
      const m = add(el("div", "kf-tl-track kf-tl-mark"), el("div", "", `▼ ${mark[1]}`));
      m.firstChild.style.cssText = mark[0] > 50 ? `right:${100 - mark[0]}%;text-align:right` : `left:${mark[0]}%`;
      g.append(el("span"), m);
    }
    bars.forEach(([label, segs]) => {
      const tr = el("div", "kf-tl-track");
      segs.forEach(([x, y, text, t]) => {
        const s = el("div", `kf-tl-seg ${tone(t)}`, text);
        s.style.cssText = `left:${x}%;width:${y - x}%`;
        tr.append(s);
      });
      g.append(el("span", "kf-tl-l", label), tr);
    });
    return [g];
  },
  // 入れ子の箱で、何が何の中にあるかを見せる
  nest({ root }) {
    const make = ([a, b, kids, t]) => {
      const n = item("div", `kf-nest ${tone(t)}`, a, b);
      if (kids?.length) n.append(add(el("div", "kf-nest-kids"), ...kids.map(make)));
      return n;
    };
    return [make(root)];
  },
  // VPC の構成。ゲートウェイは VPC の枠線の上、サブネットは VPC の中、相手は VPC の外に描く
  net({ cases }) {
    const LINK = { both: ["⇄", "双方向"], out: ["→", "外向きだけ"], none: ["✕", "道なし"] };
    const arrow = ([mark, text], cls = "") => { const s = el("span", `kf-arrow ${cls}`, mark); s.setAttribute("role", "img"); s.setAttribute("aria-label", text); return s; };
    return cases.map(([label, subnets, gate, out, link, end, t]) => {
      const row = el("div", "kf-vpc-row");
      subnets.forEach(([name, nodes, routes, st], i) => {
        if (i) row.append(arrow(link === "both" ? LINK.both : LINK.out));
        const rt = add(el("div", "kf-rt"), el("b", "", "ルートテーブル"));
        routes.forEach(([dest, target, rtone]) => rt.append(add(el("div", `kf-rt-row ${tone(rtone)}`), el("span", "", dest), el("span", "", rtone === "off" ? target : `→ ${target}`))));
        row.append(add(el("div", "kf-vpc-col"),
          add(el("div", `kf-subnet ${tone(st)}`), el("b", "", name), ...nodes.map(([a, b, nt]) => item("div", `kf-node ${tone(nt)}`, a, b))), rt));
      });
      row.append(arrow(LINK[link], link === "none" ? "is-cut" : ""));
      const vpc = add(el("div", "kf-vpc"), el("b", "kf-vpc-t", "VPC"), row, item("div", `kf-node kf-vpc-gate ${tone(gate[2])}`, gate[0], gate[1]));
      return add(el("div", `kf-case ${t === "ng" ? "is-bad" : "is-good"}`), el("b", "kf-case-t", label),
        add(el("div", "kf-net"), vpc, arrow(link === "none" ? LINK.both : LINK[link]), item("div", `kf-node kf-out ${tone(out[2])}`, out[0], out[1])), el("p", "kf-end", end));
    });
  },
  // AZ が 1 つ止まったときの違い。上は通信が途中で止まり、下は残った AZ へ集まる(動きそのものに差をつける)
  az({ from, azs, nodes, a, b }) {
    return [a, b].map(([label, end], two) => {
      const lanes = add(el("div", "kf-az-lanes"), ...azs.map((name, i) => {
        const empty = i > 0 && !two, road = el("div", "kf-az-road");
        if (!empty) for (let d = 0; d < 2; d++) { const dot = el("i", "kf-az-dot"); dot.setAttribute("aria-hidden", "true"); road.append(dot); }
        const zone = add(el("div", "kf-az-zone"), el("b", "", name));
        if (empty) zone.append(el("small", "", "何も置いていない"));
        else zone.append(add(el("div", "kf-az-nodes"), ...nodes.map(([m, s]) => item("div", "kf-node", m, s))));
        if (!i) zone.append(el("span", "kf-az-down", "✕ 停止"));
        return add(el("div", `kf-az-lane ${empty ? "is-empty" : i ? "is-live" : "is-down"}`), road, zone);
      }));
      return add(el("div", `kf-case ${two ? "is-good" : "is-bad"}`), el("b", "kf-case-t", label),
        add(el("div", "kf-az"), item("div", "kf-node kf-az-from", from[0], from[1]), lanes), el("p", "kf-end", end));
    });
  },
  // 大きさ・量の比較。値は 0〜100 の目安
  bars({ rows }) {
    const g = el("div", "kf-tl");
    rows.forEach(([label, value, text, t]) => {
      const s = el("div", `kf-tl-seg ${tone(t)}`);
      s.style.cssText = `left:0;width:${value}%`;
      g.append(el("span", "kf-tl-l", label), add(el("div", "kf-meter"), add(el("div", "kf-tl-track"), s), el("span", "", text)));
    });
    return [g];
  },
};
export function drawFigure(f) {
  const b = box(f.h);
  const body = RENDER[f.t](f);
  b.append(...(f.t === "az" ? [animFold(body).box] : body)); // 動く図は閉じておく
  if (f.why) b.append(add(el("div", "kf-why"), el("b", "kf-why-t", f.why.h), add(el("ul"), ...f.why.items.map(([a, c]) => item("li", "", a, c)))));
  if (f.note) b.append(el("p", "kf-note", f.note));
  return b;
}

// 「混同しやすいもの・違い」に足す比較。値が 1 つの行は、両方に共通(横につなげて見せる)
const VS = {
  "iam/一時的な認証情報(AWS STS)": {
    h: "SAML と WebIdentity の違い：同じ流れで、渡す「証拠」が違う",
    heads: ["AssumeRoleWith\u200bSAML", "AssumeRoleWith\u200bWebIdentity"],
    rows: [
      ["主に使うのは", ["人（社員など）", "社内 AD・Entra ID・Okta で認証し、AWS コンソールへ"], ["プログラム・アプリ", "GitHub Actions・Kubernetes（EKS の IRSA）・モバイルアプリ"]],
      ["① 本人確認", ["AWS の外の IdP が確認する", "IdP ＝ 利用者を認証するサービス"]],
      ["認証の規格", ["SAML 2.0", ""], ["OIDC", "OpenID Connect"]],
      ["② 渡す証拠", ["SAML アサーション", "XML 形式"], ["ID トークン", "JWT 形式"]],
      ["③ 結果", ["ロールの権限に変わる", "一時認証情報の 3 点セットを受け取る"]],
    ],
  },
  "sts/AssumeRoleWithSAML / AssumeRoleWithWebIdentity": {
    h: "動きの違い：人がログインするか、プログラムが自動で替えるか",
    // 上は人のログインを待って 1 回だけ進み、下は人なしで実行のたびに進む(動きそのものに差をつける)
    runs: [
      { cls: "is-saml", name: "AssumeRoleWith\u200bSAML", proof: "XML", nodes: [["社員", "ログインする"], ["社内の IdP", "証明を発行"], ["STS", "証明を確認"], ["AWS", "画面で操作"]], end: "人がログインしたときに 1 回替える" },
      { cls: "is-web", name: "AssumeRoleWith\u200bWebIdentity", proof: "JWT", nodes: [["GitHub など", "処理が始まる"], ["OIDC の IdP", "証明を発行"], ["STS", "証明を確認"], ["AWS", "API で操作"]], end: "人の操作なしで、実行のたびに替える" },
    ],
    th: "見分けるポイント",
    heads: ["AssumeRoleWith\u200bSAML", "AssumeRoleWith\u200bWebIdentity"],
    rows: [
      ["使うのは", ["人", "社員が会社の ID でサインイン"], ["プログラム", "GitHub Actions・EKS（IRSA）"]],
      ["渡す証拠", ["SAML アサーション", "XML 形式"], ["OIDC の ID トークン", "JWT 形式"]],
      ["IAM に登録", ["SAML プロバイダー", "IdP のメタデータ（XML）を登録"], ["OIDC プロバイダー", "発行元の URL を登録"]],
      ["信頼ポリシーで絞る", ["SAML:aud など", "例：AWS へのサインイン用だけ"], ["aud・sub", "例：特定のリポジトリだけ"]],
      ["両方に共通", ["AWS のアクセスキーなしで呼べる", "期限つきの 3 点セットを受け取る（既定は 1 時間）"]],
    ],
    pick: { h: "直接呼ばずに、別のサービスを選ぶ場面", cols: ["場面", "選ぶサービス", "できること"], rows: [
      ["社員が複数アカウントを使う", "シングルサインオン", "IAM Identity Center", "割り当てを一括管理"],
      ["スマホアプリの利用者", "Google などでログイン", "Cognito ID プール", "認証情報を配る"],
    ] },
  },
};
export function vsFigure(serviceId, name) {
  const f = VS[`${serviceId}/${name}`];
  if (!f) return [];
  const out = [el("h4", "kf-vs-h", f.h)];
  if (f.runs) {
    out.push(animFold([add(el("div", "kf-runs"), ...f.runs.map((r) => {
      const road = el("div", "kf-road");
      r.nodes.forEach(([a, b]) => road.append(item("div", "kf-stop", a, b)));
      // 証明(XML / JWT)は STS まで。STS で 3 点セットに替わって AWS へ進む
      [["is-proof", r.proof], ["is-cred", "3点セット"]].forEach(([c, text]) => {
        const token = el("span", `kf-token ${c}`, text);
        token.setAttribute("aria-hidden", "true");
        road.append(token);
      });
      return add(el("div", `kf-run ${r.cls}`), el("b", "kf-run-t", r.name), road, el("p", "kf-run-end", r.end));
    }))]).box);
  }
  if (f.th) out.push(el("h4", "kf-vs-h", f.th));
  const t = el("table", "kf-vs");
  const head = el("tr");
  head.append(el("td"), ...f.heads.map((h) => Object.assign(el("th", "", h), { scope: "col" })));
  t.append(add(el("thead"), head));
  const body = el("tbody");
  f.rows.forEach(([label, ...cells]) => {
    const tr = add(el("tr"), Object.assign(el("th", "", label), { scope: "row" }));
    cells.forEach(([a, b]) => {
      const td = item("td", cells.length === 1 ? "is-same" : "", a, b);
      if (cells.length === 1) td.colSpan = 2;
      tr.append(td);
    });
    body.append(tr);
  });
  t.append(body);
  out.push(t);
  if (f.pick) out.push(el("h4", "kf-vs-h", f.pick.h), add(el("div", "kf"), ...RENDER.pick(f.pick)));
  return out;
}

const FIGURES = { "iam/一時的な認証情報(AWS STS)": stsFigures };
// 図のデータは、開いた項目のある part だけを読み込む
export async function kindFigures(serviceId, name, part) {
  const own = FIGURES[`${serviceId}/${name}`];
  if (own) return own();
  if (!part) return [];
  const { FIGS } = await import(`./data/kind-figures/part-${part}.js?v=20261225net`);
  return (FIGS[serviceId]?.[name] || []).map(drawFigure);
}
// 主な機能の図と「混同しやすいもの・違い」(data/feature-figures/part-NN.js)
export async function featureFigures(serviceId, name) {
  const part = FEATURE_PART[serviceId];
  if (!part) return { figs: [] };
  const { FF } = await import(`./data/feature-figures/part-${part}.js?v=20261225a`);
  const v = FF[serviceId]?.[name];
  return { figs: (v?.figs || []).map(drawFigure), vs: v?.vs };
}
