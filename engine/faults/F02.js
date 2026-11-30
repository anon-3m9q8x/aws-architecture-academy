// engine/faults/F02.js — ALB のターゲットが unhealthy(LAB-SPEC 準拠)。ラボ alb のモデルを使う。
import { parseMatcher, sgAllows, effectiveHcPort, appServes } from "../labs/alb.js";

const BROKEN = {
  listenerPort: 80, rulePath: "/app/*", defaultAction: "fixed-404", requestPath: "/app/index.html",
  tgPort: 8080, targets: 2, hcPath: "/health", hcPort: "traffic-port", hcMatcher: "200",
  healthyThreshold: 3, unhealthyThreshold: 2, hcInterval: 10, hcTimeout: 5,
  sgSource: "alb-sg", sgPortFrom: 80, sgPortTo: 80, appPort: 8080, appPaths: "/app/*,/healthz", durationSec: 300,
};
// アプリ・リスナー・ターゲットの構成は変えずに直す
const FIXED_KEYS = ["listenerPort", "rulePath", "defaultAction", "requestPath", "tgPort", "targets", "appPort", "durationSec"];
const num = (x) => Number(x);
const str = (x) => String(x ?? "").trim();
const TG_ARN = "arn:aws:elasticloadbalancing:ap-northeast-1:123456789012:targetgroup/web-tg/6d0ecf831eec9f09";
const ALB_SG = "sg-0a1b2c3d4e5f60001", TARGET_SG = "sg-0a1b2c3d4e5f60002";

function healthDesc(t) {
  if (t.state === "healthy") return null;
  if (t.reason === "Target.Timeout") return "Request timed out";
  if (t.reason === "Target.ResponseCodeMismatch") return `Health checks failed with these codes: [${t.lastCode}]`;
  if (t.reason === "Target.FailedHealthChecks") return "Health checks failed";
  return "Target registration is in progress";
}
/** 成功コードに 4xx を含めて異常を隠していないか */
const hides4xx = (m) => (parseMatcher(m) || []).some(([, hi]) => hi >= 400);

export const CASE = {
  id: "F02",
  title: "ALB の背後の Web アプリにつながらない",
  level: "Associate",
  lab: "alb",
  report: "新しく構築した Web アプリに ALB 経由でアクセスすると、しばらく待たされたあとエラー(504 Gateway Timeout)になります。EC2 上ではアプリが起動していて、インスタンス内からは応答があると開発者は言っています。",
  requirements: [
    "全ターゲットが healthy になり、/app/ 以下へのリクエストがすべて 200 で返る",
    "ターゲットの SG は ALB の SG からの必要なポートだけを許可する(0.0.0.0/0 や全ポートの許可は不合格)",
    "ヘルスチェックの成功コードに 4xx を含めて異常を隠さない(不合格)",
    "リスナー・転送ルール・ターゲットグループのポート・アプリの構成は変えない",
    "障害を早く検知できるよう、ヘルスチェック間隔は 30 秒以下、非正常のしきい値は 5 以下にする",
  ],
  broken: BROKEN,
  hints: [
    "ターゲットグループのターゲットの状態と、その理由(Reason)を見てみましょう",
    "Target.Timeout は「ALB からの接続に応答がない」、ResponseCodeMismatch は「応答はあるがコードが成功コードに含まれない」ことを示します。原因が 1 つとは限りません",
    "ターゲットの SG が許可しているポートはターゲットグループのポート (8080) と同じですか。ヘルスチェックのパスはアプリに実在しますか(インスタンス内で curl してみましょう)",
  ],
  cli: [
    {
      cmd: `aws elbv2 describe-target-health --target-group-arn ${TG_ARN}`,
      output(values, result) {
        const th = result?.metrics?.targetHealth || [];
        const port = num(values.tgPort);
        const items = th.map((t) => {
          const d = healthDesc(t);
          return `        {\n            "Target": { "Id": "${t.id.replace("i-", "i-0abc")}", "Port": ${port} },\n            "HealthCheckPort": "${result?.metrics?.hcPort ?? port}",\n            "TargetHealth": {\n                "State": "${t.state}"${t.reason ? `,\n                "Reason": "${t.reason}"` : ""}${d ? `,\n                "Description": "${d}"` : ""}\n            }\n        }`;
        });
        return `{\n    "TargetHealthDescriptions": [\n${items.join(",\n")}\n    ]\n}`;
      },
    },
    {
      cmd: `aws elbv2 describe-target-groups --target-group-arns ${TG_ARN} --query "TargetGroups[0]"`,
      output(values) {
        return `{\n    "TargetGroupName": "web-tg",\n    "Protocol": "HTTP",\n    "Port": ${num(values.tgPort)},\n    "HealthCheckProtocol": "HTTP",\n    "HealthCheckPort": "${str(values.hcPort)}",\n    "HealthCheckPath": "${str(values.hcPath)}",\n    "HealthCheckIntervalSeconds": ${num(values.hcInterval)},\n    "HealthCheckTimeoutSeconds": ${num(values.hcTimeout)},\n    "HealthyThresholdCount": ${num(values.healthyThreshold)},\n    "UnhealthyThresholdCount": ${num(values.unhealthyThreshold)},\n    "Matcher": { "HttpCode": "${str(values.hcMatcher)}" },\n    "TargetType": "instance"\n}`;
      },
    },
    {
      cmd: `aws ec2 describe-security-groups --group-ids ${TARGET_SG} --query "SecurityGroups[0].IpPermissions"`,
      output(values) {
        if (values.sgSource === "none") return "[]";
        const src = values.sgSource === "alb-sg" ? `"UserIdGroupPairs": [ { "GroupId": "${ALB_SG}", "Description": "from ALB" } ],\n        "IpRanges": []` : `"UserIdGroupPairs": [],\n        "IpRanges": [ { "CidrIp": "0.0.0.0/0" } ]`;
        return `[\n    {\n        "IpProtocol": "tcp",\n        "FromPort": ${num(values.sgPortFrom)},\n        "ToPort": ${num(values.sgPortTo)},\n        ${src}\n    }\n]`;
      },
    },
    {
      cmd: `curl -s -o /dev/null -w "%{http_code}\\n" http://localhost:8080/health   # インスタンス内で実行(Session Manager)`,
      output(values) {
        if (num(values.appPort) !== 8080) return "000\ncurl: (7) Failed to connect to localhost port 8080: Connection refused";
        return appServes(values, "/health") ? "200" : "404";
      },
    },
  ],
  investigate(values, result) {
    const th = result?.metrics?.targetHealth || [];
    const logs = (result?.logs || []).filter((l) => l.source !== "alb" || /ヘルスチェック失敗/.test(l.msg));
    const s = result?.series || [];
    const pick = (k) => s.filter((x) => x.key === k && x.t % 30000 === 0);
    const healthy = pick("healthy"), unhealthy = pick("unhealthy");
    const codes = result?.metrics?.codes || {};
    return [
      { tab: "リソース", title: "ターゲットグループ web-tg のターゲット", rows: [["ターゲット", "ポート", "状態", "理由"], ...th.map((t) => [t.id, String(values.tgPort), t.state, t.reason || "-"])], note: "理由(Reason)の意味はドキュメントの「ヘルスチェックの理由コード」を参照" },
      { tab: "設定", title: "リスナー・ターゲットグループ・ヘルスチェック", rows: [["項目", "値"], ["リスナー", `HTTP :${values.listenerPort}`], ["ルール", `パス ${values.rulePath} → web-tg / それ以外: ${values.defaultAction === "forward" ? "web-tg へ転送" : "固定 404"}`], ["ターゲットグループのポート", String(values.tgPort)], ["ヘルスチェック", `HTTP GET ${values.hcPath}(ポート ${values.hcPort})`], ["成功コード", str(values.hcMatcher)], ["しきい値(正常 / 非正常)", `${values.healthyThreshold} / ${values.unhealthyThreshold}`], ["間隔 / タイムアウト", `${values.hcInterval} 秒 / ${values.hcTimeout} 秒`]] },
      { tab: "経路", title: "ALB → ターゲットの経路とセキュリティグループ", rows: [["区間", "内容"], ["1. 利用者 → ALB", "ALB の SG: 0.0.0.0/0 から TCP 80 を許可(確認済み)"], ["2. ALB → ターゲット", `ターゲットの SG ${TARGET_SG} のインバウンド: ${values.sgSource === "none" ? "ルールなし" : `TCP ${values.sgPortFrom}${num(values.sgPortFrom) === num(values.sgPortTo) ? "" : `-${values.sgPortTo}`} / 送信元 ${values.sgSource === "alb-sg" ? `${ALB_SG}(ALB の SG)` : values.sgSource}`}`], ["3. ターゲット内", `アプリはポート ${values.appPort} で待ち受け`]], note: "ALB はリクエストとヘルスチェックの両方をターゲットグループのポート(またはヘルスチェック用ポート)に送ります" },
      { tab: "ログ", title: "ALB アクセスログ・ターゲットヘルスの変化(簡略)", rows: [["時刻 (秒)", "送信元", "内容"], ...logs.slice(0, 20).map((l) => [String(Math.round(l.t / 1000)), l.source, l.msg])], note: `応答コードの集計: ${Object.entries(codes).map(([k, n]) => `${k === "0" ? "接続失敗" : k}=${n}`).join(" / ") || "-"}。教育用の簡略ログです` },
      { tab: "メトリクス", title: "HealthyHostCount / UnHealthyHostCount(30 秒ごと)", rows: [["時刻 (秒)", "HealthyHostCount", "UnHealthyHostCount"], ...healthy.map((h, i) => [String(h.t / 1000), String(h.value), String(unhealthy[i]?.value ?? "")])] },
    ];
  },
  score(values, result, broken = BROKEN) {
    const m = result?.metrics || {};
    const items = [];
    const func = !!result?.ok;
    items.push({ label: "機能復旧", max: 40, got: func ? 40 : (m.successRate > 0 ? 15 : 0), note: `healthy ${m.healthy ?? "-"}/${m.targets ?? "-"} 台、後半の成功率 ${m.successRate ?? "-"}%` });
    const hcPort = effectiveHcPort(values);
    const pathFixed = appServes(values, values.hcPath);
    const sgFixed = sgAllows(values, num(values.tgPort)) && sgAllows(values, hcPort);
    items.push({ label: "原因特定", max: 20, got: (pathFixed ? 10 : 0) + (sgFixed ? 10 : 0), note: `ヘルスチェックのパス ${pathFixed ? "はアプリに存在" : "がアプリにない (404)"}・SG ${sgFixed ? "で ALB からのポートを許可" : "がターゲットのポートを許可していない"}` });
    const width = num(values.sgPortTo) - num(values.sgPortFrom) + 1;
    const openWorld = values.sgSource === "0.0.0.0/0";
    const wide = width > 10;
    const secure = !openWorld && !wide;
    items.push({ label: "セキュリティ維持", max: 20, got: secure ? 20 : 0, note: openWorld ? "ターゲットの SG を 0.0.0.0/0 に開放しています(ALB を経由しない直接アクセスを許してしまう)" : wide ? `ポート範囲 ${values.sgPortFrom}-${values.sgPortTo} が広すぎます(必要なポートだけを許可)` : "送信元を ALB の SG に限定し、必要なポートだけを許可" });
    const changed = FIXED_KEYS.filter((k) => str(values[k]) !== str(broken[k]));
    items.push({ label: "変更の妥当性", max: 10, got: changed.length ? 0 : 10, note: changed.length ? `変えてはいけない構成を変更: ${changed.join(", ")}` : "リスナー・ルール・ポート・アプリの構成は維持" });
    const hides = hides4xx(values.hcMatcher);
    const detectOk = num(values.hcInterval) <= 30 && num(values.unhealthyThreshold) <= 5;
    items.push({ label: "要件・コスト", max: 10, got: (hides ? 0 : 5) + (detectOk ? 5 : 0), note: `${hides ? `成功コード ${values.hcMatcher} は 4xx を含み異常を隠します` : "成功コードは 2xx/3xx のみ"}・${detectOk ? "検知の速さも要件内" : "間隔または非正常のしきい値が大きく、障害の検知が遅れます"}` });
    const total = items.reduce((a, i) => a + i.got, 0);
    const pass = func && total >= 70 && secure && !hides && changed.length === 0;
    const feedback = pass ? "合格です。ヘルスチェックのパスをアプリに実在するものに直し、ターゲットの SG で ALB の SG から 8080 を許可しました。"
      : !secure ? "SG を 0.0.0.0/0 や広いポート範囲に開けるのは修復ではありません。送信元を ALB の SG にし、ターゲットのポートだけを許可しましょう。"
      : hides ? "成功コードに 404 などの 4xx を含めると、アプリが壊れていても healthy に見えてしまいます。ヘルスチェックのパスを直しましょう。"
      : changed.length ? "アプリやリスナーの構成を変えずに直しましょう。"
      : !func ? "まだターゲットが healthy になっていないか、リクエストが失敗しています。ターゲットの状態の理由を確認しましょう。"
      : "改善していますが、要件を満たしていない項目があります。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "原因は 2 つありました。(1) ターゲットの SG が ALB の SG から TCP 80 だけを許可しており、ターゲットグループのポート 8080 へのリクエストとヘルスチェックが届かずタイムアウト(Target.Timeout / 504)していました。(2) ヘルスチェックのパス /health がアプリに存在せず 404 を返すため、SG を直しても ResponseCodeMismatch で unhealthy のままでした(全台 unhealthy のフェイルオープンでリクエストだけ通ることもあります)。",
    fix: "ターゲットの SG のインバウンドを「TCP 8080 / 送信元 ALB の SG」に修正し、ヘルスチェックのパスをアプリに実在する /healthz に変更する(成功コードは 200 のまま)。",
    prevent: "ヘルスチェック用のエンドポイントをアプリの仕様として定め、IaC で SG(SG 参照)とターゲットグループを一緒に管理する。UnHealthyHostCount の CloudWatch アラームで異常を通知する。",
  },
};
