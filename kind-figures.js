// 詳しい解説(ダイアログ)のうち、図で説明する項目。キーは「サービス ID/項目名」。
import { el } from "./ui.js";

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
  const list = el("div", "kf-apis");
  [
    ["AWS の中のユーザー・ロール", "別アカウントの操作など", "AssumeRole", true],
    ["社内 AD などの利用者", "SAML で認証", "AssumeRoleWithSAML", true],
    ["GitHub Actions・Kubernetes", "OIDC で認証", "AssumeRoleWithWebIdentity", true],
    ["IAM ユーザー本人", "MFA 済みの証明がほしい", "GetSessionToken", false],
  ].forEach(([who, why, name, changes]) => list.append(add(el("div", "kf-api"),
    item("div", "kf-who", who, why),
    el("code", "", name),
    item("div", `kf-res ${changes ? "is-pass" : "is-same"}`, changes ? "ロールの権限に変わる" : "本人のまま"))));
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

const FIGURES = { "iam/一時的な認証情報(AWS STS)": stsFigures };
export const kindFigures = (serviceId, name) => FIGURES[`${serviceId}/${name}`]?.() || [];
