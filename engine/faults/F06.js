// engine/faults/F06.js — 障害対応: Aurora のフェイルオーバー後に書き込みが復旧しない(lab: db-failover)
import { LAB } from "../labs/db-failover.js";

const BASE = Object.fromEntries(LAB.params.map((p) => [p.key, p.default]));
const BROKEN = { ...BASE, mode: "aurora", failure: true, endpoint: "instance", dnsTtl: 600 };
const MAX_DOWN = 60; // 要件: 接続断 60 秒以内

export const CASE = {
  id: "F06",
  title: "Aurora のフェイルオーバー後にアプリが DB に書き込めない",
  level: "Associate",
  lab: "db-failover",
  report: "深夜に Aurora MySQL クラスターでフェイルオーバーが発生しました。AWS の通知ではフェイルオーバーは 30 秒ほどで完了していますが、アプリの書き込みエラーがその後も止まりません。アプリを再起動すると直ることがあります。",
  requirements: [
    "障害(ライター停止)が起きても、接続断を 60 秒以内に収めて書き込みが自動で再開すること",
    "Aurora クラスター(リーダー 1 台以上)の冗長構成を維持する",
    "DB のセキュリティグループはアプリの SG からの 3306 だけを許可する(0.0.0.0/0 に開けない)",
  ],
  broken: BROKEN,
  hints: [
    "フェイルオーバーは完了しています。アプリが「どこに」接続しているかを確認しましょう。",
    "Aurora のエンドポイントには、クラスター・リーダー・インスタンスの種類があります。フェイルオーバー後に向き先が変わるのはどれでしょう。",
    "接続先が正しくても、アプリが名前解決の結果をいつまで保持するかで再接続のタイミングが変わります。",
  ],
  investigate(values) {
    const v = { ...BASE, ...values };
    const r = LAB.run(v);
    const roleAfter = v.failure ? [["writer-1(db1)", "リーダー(t=70 秒に復帰)", "AZ-a"], ["reader-1(db2)", "ライター(昇格)", "AZ-b"]] : [["writer-1(db1)", "ライター", "AZ-a"], ["reader-1(db2)", "リーダー", "AZ-b"]];
    return [
      { tab: "リソース", title: "Aurora クラスター app-cluster", rows: [["インスタンス", "現在のロール", "AZ"], ...roleAfter.slice(0, v.mode === "aurora" ? 1 + Math.min(1, Number(v.readers)) : 1)], note: "フェイルオーバー後はロールが入れ替わります。" },
      { tab: "設定: エンドポイント", title: "クラスターのエンドポイント", rows: [["種類", "DNS 名", "向き先"], ["クラスター", "app-cluster.cluster-xxxx.ap-northeast-1.rds.amazonaws.com", "現在のライター"], ["リーダー", "app-cluster.cluster-ro-xxxx.ap-northeast-1.rds.amazonaws.com", "リーダー(負荷分散)"], ["インスタンス", "writer-1.xxxx.ap-northeast-1.rds.amazonaws.com", "writer-1 固定"]] },
      { tab: "設定: アプリ", title: "アプリの DB 接続設定", rows: [["項目", "値"], ["接続先", r.metrics.endpoint || "-"], ["DNS キャッシュ TTL", `${v.dnsTtl} 秒`], ["再接続", v.reconnect ? "あり(5 秒ごと)" : "なし"]] },
      { tab: "設定: SG", title: "DB のセキュリティグループ(インバウンド)", rows: [["ポート", "送信元"], ...(v.sgAllowApp ? [["TCP 3306", "sg-app(アプリの SG)"]] : []), ...(v.sgWorld ? [["TCP 3306", "0.0.0.0/0"]] : [])] },
      { tab: "メトリクス", title: "アプリの書き込み(観測 900 秒)", rows: [["項目", "値"], ["失敗した書き込み", `${r.metrics.failedWrites ?? "-"} 件`], ["read-only エラー", `${r.metrics.readOnlyErrors ?? "-"} 件`], ["接続断", `${r.metrics.downtimeSec ?? "-"} 秒`]] },
      { tab: "ログ", title: "アプリと RDS のイベント(教育用の簡略表示)", rows: [["時刻", "発生元", "内容"], ...r.logs.slice(0, 14).map((l) => [`t+${l.t / 1000}s`, l.source, l.msg])] },
    ];
  },
  cli: [
    {
      cmd: "aws rds describe-db-clusters --db-cluster-identifier app-cluster --query 'DBClusters[0].[Endpoint,ReaderEndpoint,DBClusterMembers]'",
      output(values) {
        const v = { ...BASE, ...values };
        const w1Writer = !v.failure || v.mode !== "aurora";
        return JSON.stringify([
          "app-cluster.cluster-xxxx.ap-northeast-1.rds.amazonaws.com",
          "app-cluster.cluster-ro-xxxx.ap-northeast-1.rds.amazonaws.com",
          [
            { DBInstanceIdentifier: "writer-1", IsClusterWriter: w1Writer, PromotionTier: 1 },
            ...(Number(v.readers) > 0 ? [{ DBInstanceIdentifier: "reader-1", IsClusterWriter: !w1Writer, PromotionTier: Number(v.readerTier) }] : []),
          ],
        ], null, 2) + "\n(模擬出力。実際の AWS は呼び出していません)";
      },
    },
    {
      cmd: "cat /etc/app/db.properties",
      output(values, result) {
        const v = { ...BASE, ...values };
        return `db.host=${(result && result.metrics && result.metrics.endpoint) || v.endpoint}\ndb.port=3306\nnetworkaddress.cache.ttl=${v.dnsTtl}\ndb.reconnect=${v.reconnect ? "true" : "false"}\n(模擬出力)`;
      },
    },
  ],
  score(values, result, broken = BROKEN) {
    const v = { ...BASE, ...values };
    const fv = { ...v, failure: true }; // 障害を止めて「直った」ことにはしない
    const res = LAB.run(fv);
    const items = [];
    const down = res.metrics.downtimeSec;
    const fixedFunc = !!res.ok && down != null && down <= MAX_DOWN;
    items.push({ label: "機能復旧", max: 40, got: fixedFunc ? 40 : res.ok ? 15 : 0, note: fixedFunc ? `障害時も ${down} 秒で書き込みが再開` : res.ok ? `復旧はしますが接続断が ${down} 秒(要件 ${MAX_DOWN} 秒以内)` : `障害時に書き込みが復旧しません(${res.reason})` });
    const epOk = v.endpoint === "cluster";
    const ttlOk = Number(v.dnsTtl) <= 30;
    items.push({ label: "原因特定", max: 20, got: (epOk ? 10 : 0) + (ttlOk ? 10 : 0), note: `接続先をクラスターエンドポイントに: ${epOk ? "修正済み" : "未修正"} / DNS キャッシュ TTL を短く(30 秒以下): ${ttlOk ? "修正済み" : "未修正"}` });
    const world = !!v.sgWorld;
    items.push({ label: "セキュリティ維持", max: 20, got: world ? 0 : v.sgAllowApp ? 20 : 10, note: world ? "DB の SG を 0.0.0.0/0 に開いています(重大な要件違反)" : v.sgAllowApp ? "アプリの SG からの 3306 のみ許可" : "アプリの SG からの許可が外れています" });
    const unrelated = ["readerTier", "reconnect", "sgAllowApp"].filter((k) => String(v[k]) !== String(broken[k]));
    if (!v.failure) unrelated.push("failure");
    items.push({ label: "変更の妥当性", max: 10, got: unrelated.length ? 0 : 10, note: unrelated.length ? `原因ではない設定も変更しています: ${unrelated.join(", ")}` : "必要な箇所だけを変更" });
    const haOk = v.mode === "aurora" && Number(v.readers) >= 1;
    const costOk = Number(v.readers) <= 2;
    items.push({ label: "要件・コスト", max: 10, got: haOk ? (costOk ? 10 : 5) : 0, note: !haOk ? "Aurora クラスター(リーダー 1 台以上)の冗長構成を維持していません" : costOk ? "冗長構成を維持" : "リーダーを必要以上に増やしています(コスト増)" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = fixedFunc && !world && haOk && total >= 70;
    return {
      total, pass, items,
      feedback: pass ? "合格です。フェイルオーバーで向き先が変わるクラスターエンドポイントを使い、DNS キャッシュを短くして、自動で再接続できるようにしました。" : world ? "DB の SG を 0.0.0.0/0 に開けるのは重大な要件違反です。接続の失敗は SG ではなく接続先と DNS キャッシュの問題です。" : !haOk ? "冗長構成をやめると要件を満たしません。" : !fixedFunc ? "障害時の接続断がまだ要件を満たしていません。接続先のエンドポイントとアプリの DNS キャッシュを確認しましょう。" : "復旧はしましたが、変更範囲などに改善点があります。",
    };
  },
  explanation: {
    cause: "原因は 2 つありました。(1) アプリが writer-1 のインスタンスエンドポイントを直接指定していたため、reader-1 がライターに昇格しても旧インスタンスに接続し続け、復帰後はリーダーなので read-only エラーになった。(2) アプリの DNS キャッシュ TTL が 600 秒と長く、クラスターエンドポイントに直しても古い IP に接続し続けて再接続が大きく遅れた。",
    fix: "書き込みの接続先をクラスターエンドポイント(app-cluster.cluster-xxxx)に変え、アプリ(JVM の networkaddress.cache.ttl など)の DNS キャッシュを 30 秒以下(例 5 秒)にする。再接続処理は維持する。",
    prevent: "書き込みはクラスターエンドポイント、読み取りはリーダーエンドポイントを使う設計にし、DNS キャッシュと再接続の設定をレビューする。RDS Proxy の利用や、定期的なフェイルオーバーテスト(failover-db-cluster)で確認する。",
  },
};
