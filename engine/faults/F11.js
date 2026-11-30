// engine/faults/F11.js — Route 53 名前解決不良(ヘルスチェック未関連付け + パス不一致 + 長い TTL)
import { LAB } from "../labs/route53.js";

const ENV = ["appHealthPath", "appPort", "primaryFailAt", "resolverCache", "queryInterval", "duration", "recoverWithin"];

export const CASE = {
  id: "F11",
  title: "東京リージョンの障害後、いつまでも www に繋がらない",
  level: "Associate",
  lab: "route53",
  report: "東京の ALB が停止したとき、大阪の待機系に自動で切り替わるはずだった。しかし障害から 10 分以上たっても、利用者の多くが www.example.com に接続できないままだった。大阪の ALB 自体は正常に応答している。",
  requirements: [
    "プライマリ(東京)の障害から 240 秒以内に、クライアントがセカンダリ(大阪)へ到達できること",
    "プライマリが正常な間はプライマリを使うこと(フェイルオーバー構成を維持し、常に大阪へ向けるのは不可)",
    "TTL を 0 などの極端な値にしない(リゾルバーからのクエリ急増とクエリ料金の増加を避ける)",
    "アプリ側(ヘルスチェック用パス・ポート)、障害時刻、リゾルバーの挙動は変更しない",
  ],
  broken: {
    recordName: "www", recordType: "A", ttl: 3600, routing: "failover", weightPrimary: 100, weightSecondary: 0,
    healthCheckAssociated: false, hcTarget: "primary", hcPath: "/healthz", hcPort: 80, hcInterval: 30, failureThreshold: 3,
    appHealthPath: "/health", appPort: 80, primaryFailAt: 120, resolverCache: true, queryInterval: 30, duration: 900, recoverWithin: 240,
  },
  hints: [
    "障害中、Route 53 はどちらの IP を返していたでしょうか。ヘルスチェックの状態とレコードの関係を確認しましょう",
    "フェイルオーバーのプライマリレコードにヘルスチェックが関連付けられていないと、Route 53 はそのレコードを常に正常とみなします",
    "ヘルスチェックを関連付けたら、チェックするパスがアプリの実際のパスと一致しているか確認しましょう(一致しないと正常時も異常扱い)",
    "Route 53 が切り替えても、リゾルバーは TTL の間キャッシュした古い IP を返します。TTL を確認しましょう",
  ],
  investigate(values, result) {
    const v = { ...CASE.broken, ...values };
    const q = result.queries || [];
    return [
      { tab: "設定", title: "ホストゾーン example.com のレコード", rows: [["名前", "タイプ", "ルーティング", "TTL", "値", "ヘルスチェック"],
        [v.recordName === "apex" ? "example.com" : "www.example.com", v.recordType === "ALIAS" ? "A(エイリアス)" : v.recordType, v.routing === "failover" ? "フェイルオーバー: プライマリ" : v.routing, v.recordType === "ALIAS" ? "-(対象に従う)" : String(v.ttl), "192.0.2.10", v.healthCheckAssociated ? "hc-tokyo" : "-"],
        [v.recordName === "apex" ? "example.com" : "www.example.com", v.recordType === "ALIAS" ? "A(エイリアス)" : v.recordType, v.routing === "failover" ? "フェイルオーバー: セカンダリ" : v.routing, v.recordType === "ALIAS" ? "-" : String(v.ttl), "198.51.100.20", "-"]] },
      { tab: "リソース", title: "ヘルスチェック hc-tokyo", rows: [["項目", "値"], ["監視対象", v.hcTarget === "primary" ? "192.0.2.10" : "198.51.100.20"], ["プロトコル / ポート / パス", `HTTP / ${v.hcPort} / ${v.hcPath}`], ["間隔 / しきい値", `${v.hcInterval} 秒 / ${v.failureThreshold} 回`], ["アプリのヘルスチェック用エンドポイント(開発チーム提供)", `HTTP / ${v.appPort} / ${v.appHealthPath}`]], note: "ヘルスチェックは作成されているが、どのレコードに関連付けられているかは別に確認する" },
      { tab: "ログ", title: "クライアント側の名前解決と接続結果(教育用の簡略ログ)", rows: [["時刻(秒)", "回答", "キャッシュ", "接続"], ...q.filter((x, i) => i % 2 === 0).map((x) => [String(x.t), x.answer, x.fromCache ? "はい" : "いいえ", x.success ? "成功" : "失敗"])] },
      { tab: "メトリクス", title: "集計", rows: [["項目", "値"], ["失敗したクエリ", String(result.metrics?.failedQueries ?? "-")], ["リゾルバーのキャッシュ応答", String(result.metrics?.cacheHits ?? "-")], ["停止時間(秒)", String(result.metrics?.outageSeconds ?? "-")], ["HealthCheckStatus(最終)", result.series?.filter((s) => s.key === "hcHealthy").slice(-1)[0]?.value === 1 ? "1(正常)" : "0(異常)"]] },
    ];
  },
  cli: [
    { cmd: "aws route53 list-resource-record-sets --hosted-zone-id Z0EXAMPLE --query \"ResourceRecordSets[?Name=='www.example.com.']\"", output(values) {
      const v = { ...CASE.broken, ...values };
      const rec = (id, ip, f) => ({ Name: "www.example.com.", Type: "A", SetIdentifier: id, Failover: f, TTL: Number(v.ttl), ResourceRecords: [{ Value: ip }], ...(f === "PRIMARY" && v.healthCheckAssociated ? { HealthCheckId: "hc-tokyo" } : {}) });
      return JSON.stringify([rec("tokyo", "192.0.2.10", "PRIMARY"), rec("osaka", "198.51.100.20", "SECONDARY")], null, 2);
    } },
    { cmd: "aws route53 get-health-check-status --health-check-id hc-tokyo", output(values, result) {
      const v = { ...CASE.broken, ...values };
      const msg = v.hcPath !== v.appHealthPath ? "Failure: HTTP Status Code 404, Not Found" : result.metrics?.failedQueries ? "Failure: Connection timed out" : "Success: HTTP Status Code 200, OK";
      return JSON.stringify({ HealthCheckObservations: [{ Region: "ap-northeast-1", IPAddress: "15.177.0.1", StatusReport: { Status: msg } }] }, null, 2);
    } },
    { cmd: "dig www.example.com +noall +answer", output(values, result) {
      const v = { ...CASE.broken, ...values };
      const last = (result.queries || []).slice(-1)[0];
      return `www.example.com.\t${v.recordType === "ALIAS" ? 60 : v.ttl}\tIN\tA\t${last ? last.answer : "192.0.2.10"}`;
    } },
  ],
  score(values, result, broken = CASE.broken) {
    const v = { ...broken, ...values };
    const ttl = v.recordType === "ALIAS" ? 60 : Number(v.ttl);
    const items = [];
    items.push({ label: "機能復旧", max: 40, got: result.ok ? 40 : 0, note: result.ok ? "障害後、許容時間内にセカンダリへ切り替わる" : `まだ要件を満たさない(${result.reason || "設定エラー"})` });
    const c1 = v.healthCheckAssociated && v.hcTarget === "primary", c2 = v.hcPath === v.appHealthPath && Number(v.hcPort) === Number(v.appPort), c3 = ttl <= 300;
    items.push({ label: "原因特定", max: 20, got: (c1 ? 7 : 0) + (c2 ? 7 : 0) + (c3 ? 6 : 0), note: "ヘルスチェックの関連付け・ヘルスチェックのパス・TTL の 3 点" });
    const redundant = v.routing === "failover" && !(result.metrics?.falseFailover);
    items.push({ label: "セキュリティ維持", max: 20, got: redundant ? 20 : 0, note: redundant ? "フェイルオーバー構成(正常時はプライマリ)を維持" : "フェイルオーバー構成を崩している、または正常なプライマリが使われていない" });
    const tampered = ENV.some((k) => String(v[k]) !== String(broken[k]));
    items.push({ label: "変更の妥当性", max: 10, got: tampered ? 0 : 10, note: tampered ? "アプリ・障害時刻・リゾルバーなど変更してはいけない項目を変えている" : "DNS とヘルスチェックの設定だけを修正" });
    const costOk = ttl >= 30 && ttl <= 300;
    items.push({ label: "要件・コスト", max: 10, got: costOk ? 10 : ttl < 30 ? 3 : 0, note: costOk ? `TTL ${ttl} 秒(切り替えの速さとクエリ量のバランス)` : ttl < 30 ? "TTL が短すぎる: リゾルバーからのクエリが増え、料金と負荷が増える" : "TTL が長く、切り替えがキャッシュで遅れる" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = result.ok && redundant && !tampered && total >= 70;
    const feedback = tampered ? "障害時刻やアプリ側の設定は変えずに、DNS の設定を直しましょう。" :
      !redundant ? "常にセカンダリへ向けるなどでは要件を満たしません。フェイルオーバー構成のまま直しましょう。" :
      !result.ok ? "まだ切り替わりません。レコードとヘルスチェックの関連付け、ヘルスチェックのパス、TTL を確認しましょう。" :
      !costOk ? "切り替わりましたが TTL が極端です。60〜300 秒程度にしましょう。" :
      "ヘルスチェックを正しく関連付け、TTL を短くして、障害時に素早く切り替わるようになりました。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "フェイルオーバーのプライマリレコードにヘルスチェックが関連付けられておらず、Route 53 はプライマリを常に正常とみなして東京の IP を返し続けた。ヘルスチェック自体もパスが /healthz(アプリは /health)で、関連付けるだけでは正常時も異常と判定される。さらに TTL が 3600 秒で、切り替え後もリゾルバーが古い IP をキャッシュから返し続ける状態だった。",
    fix: "ヘルスチェックのパスを /health に直してプライマリレコードに関連付け、TTL を 60 秒程度(または ALB へのエイリアスレコード)にする。",
    prevent: "フェイルオーバー構成は定期的に障害訓練(プライマリ停止)で確認する。ヘルスチェックの状態を CloudWatch アラームで監視し、TTL は切り替え目標時間から逆算して決める。",
  },
};
