// engine/faults/F05.js — CloudFront 経由で 403 が出る / 更新したファイルが反映されない
const DIST = "E2NEWDIST0001";
const OLD_DIST = "E1OLDDIST0001";

const J = (o) => JSON.stringify(o, null, 2);

export const CASE = {
  id: "F05",
  title: "CloudFront で 403 が出る・更新が反映されない",
  level: "Associate",
  lab: "cloudfront",
  report: "新しく作り直した CloudFront ディストリビューションに切り替えたところ、サイトの JavaScript が 403 Forbidden で読み込めなくなった。また、以前から「ファイルを更新しても数日間古いままになる」という苦情も来ている。",
  requirements: [
    "CloudFront 経由で app.js を 200 で返せること(403 を 0 件にする)",
    "オリジン更新(120 秒)後のリクエストで古いコンテンツを返さないこと",
    "S3 バケットは非公開のまま、CloudFront(OAC)経由でのみ読めるようにする(パブリック読み取りで直すのは不可)",
    "キャッシュの効果は残す(TTL 0 で毎回オリジンに問い合わせるのはコスト面で減点)",
    "リクエスト列とオリジン更新時刻は現象なので変更しない",
  ],
  broken: {
    ttl: 31536000,
    queryInKey: true,
    requests: "/app.js @0s, /app.js @30s, /app.js @300s, /app.js @600s",
    originUpdateAt: 120,
    invalidateAt: -1,
    invalidationDuration: 60,
    useOac: true,
    policyAllowsDistribution: false,
    publicRead: false,
  },
  hints: [
    "403 はエッジではなくオリジン(S3)側で拒否されています。S3 のログを見てみましょう",
    "バケットポリシーの Condition にある AWS:SourceArn と、今使っているディストリビューション ID を比べてみましょう",
    "403 を直すと次は古いコンテンツが返ります。TTL が 1 年のままだと更新後もキャッシュが使われ続けます",
    "更新後に CreateInvalidation を出す(完了まで時間がかかる)か、TTL を適切な長さにしましょう",
  ],
  cli: [
    { cmd: `aws cloudfront get-distribution-config --id ${DIST}`, output(values) {
      return J({ DistributionConfig: { Origins: { Items: [{ Id: "s3-app-assets", DomainName: "app-assets-bucket.s3.ap-northeast-1.amazonaws.com", OriginAccessControlId: values.useOac ? "E3OACEXAMPLE" : "" }] }, DefaultCacheBehavior: { DefaultTTL: values.ttl, CachePolicy: { QueryStringsInCacheKey: values.queryInKey ? "all" : "none" } } } });
    } },
    { cmd: "aws s3api get-bucket-policy --bucket app-assets-bucket", output(values) {
      const st = [{ Sid: "AllowCloudFrontServicePrincipal", Effect: "Allow", Principal: { Service: "cloudfront.amazonaws.com" }, Action: "s3:GetObject", Resource: "arn:aws:s3:::app-assets-bucket/*", Condition: { StringEquals: { "AWS:SourceArn": `arn:aws:cloudfront::111122223333:distribution/${values.policyAllowsDistribution ? DIST : OLD_DIST}` } } }];
      if (values.publicRead) st.push({ Sid: "PublicRead", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: "arn:aws:s3:::app-assets-bucket/*" });
      return J({ Policy: { Version: "2012-10-17", Statement: st } });
    } },
    { cmd: `aws cloudfront list-invalidations --distribution-id ${DIST}`, output(values) {
      return J({ InvalidationList: { Quantity: values.invalidateAt >= 0 ? 1 : 0, Items: values.invalidateAt >= 0 ? [{ Id: "I1EXAMPLE", Status: "Completed", CreateTime: `T+${values.invalidateAt}s`, Paths: ["/*"] }] : [] } });
    } },
  ],
  investigate(values, result) {
    const reqs = result.requests || [];
    return [
      { tab: "ログ: CloudFront", title: "CloudFront アクセスログ(教育用の簡略形式)", rows: [["時刻", "cs-uri-stem", "sc-status", "x-edge-result-type"], ...reqs.map((r) => [`${r.t / 1000}s`, r.path, String(r.status), r.edgeResult])], note: "x-edge-result-type: Hit = キャッシュから応答、RefreshHit = 期限切れを再検証して応答、Miss = オリジンから取得、Error = エラー" },
      { tab: "ログ: S3", title: "S3 サーバーアクセスログ(教育用の簡略形式)", rows: [["時刻", "Operation", "Requester", "HTTP", "Error Code"], ...reqs.filter((r) => r.result !== "HIT").map((r) => [`${r.t / 1000}s`, "REST.GET.OBJECT", values.useOac ? "cloudfront.amazonaws.com" : "-", r.status === 403 ? "403" : r.result === "REVALIDATED" ? "304" : "200", r.status === 403 ? "AccessDenied" : "-"])], note: "HIT のリクエストは S3 に届かないため記録されない" },
      { tab: "設定: ディストリビューション", title: "ディストリビューション設定", rows: [["ディストリビューション ID", DIST], ["オリジン", "app-assets-bucket.s3.ap-northeast-1.amazonaws.com"], ["オリジンアクセス", values.useOac ? "OAC(署名: 常に)" : "なし(パブリック)"], ["Default TTL", `${values.ttl} 秒`], ["キャッシュキーのクエリ文字列", values.queryInKey ? "すべて含める" : "含めない"], ["無効化", Number(values.invalidateAt) >= 0 ? `/* を ${values.invalidateAt}s に作成(所要 ${values.invalidationDuration}s)` : "なし"]] },
      { tab: "設定: バケットポリシー", title: "バケットポリシー(app-assets-bucket)", rows: [["Sid", "AllowCloudFrontServicePrincipal"], ["Effect", "Allow"], ["Principal", "Service: cloudfront.amazonaws.com"], ["Action", "s3:GetObject"], ["Resource", "arn:aws:s3:::app-assets-bucket/*"], ["Condition", `StringEquals AWS:SourceArn = arn:aws:cloudfront::111122223333:distribution/${values.policyAllowsDistribution ? DIST : OLD_DIST}`], ["ブロックパブリックアクセス", values.publicRead ? "オフ(パブリック読み取りあり)" : "オン"]] },
      { tab: "メトリクス", title: "集計", rows: [["リクエスト", String(result.metrics?.requests ?? 0)], ["403", String(result.metrics?.errors ?? 0)], ["古いコンテンツ", String(result.metrics?.stale ?? 0)], ["オリジンへのリクエスト", String(result.metrics?.originRequests ?? 0)]] },
    ];
  },
  score(values, result, broken = CASE.broken) {
    const v = { ...broken, ...values };
    const items = [];
    const errors = result.metrics?.errors ?? 1, stale = result.metrics?.stale ?? 1;
    items.push({ label: "機能復旧", max: 40, got: (errors === 0 ? 20 : 0) + (errors === 0 && stale === 0 ? 20 : 0), note: `403 ${errors} 件 / 古いコンテンツ ${stale} 件` });
    const policyFixed = v.policyAllowsDistribution && v.useOac && !v.publicRead;
    const staleFixed = stale === 0 && (Number(v.invalidateAt) >= Number(v.originUpdateAt) || Number(v.ttl) < 31536000);
    items.push({ label: "原因特定", max: 20, got: (policyFixed ? 10 : 0) + (staleFixed && errors === 0 ? 10 : 0), note: "バケットポリシーの SourceArn と、長すぎる TTL / 無効化の不足" });
    const insecure = !!v.publicRead;
    items.push({ label: "セキュリティ維持", max: 20, got: insecure ? 0 : v.useOac ? 20 : 10, note: insecure ? "バケットをパブリックにすると S3 から直接読めてしまう" : v.useOac ? "非公開バケット + OAC を維持" : "OAC を外している" });
    const tampered = v.requests !== broken.requests || Number(v.originUpdateAt) !== Number(broken.originUpdateAt);
    const extra = v.queryInKey !== broken.queryInKey;
    items.push({ label: "変更の妥当性", max: 10, got: tampered ? 0 : extra ? 5 : 10, note: tampered ? "リクエスト列・更新時刻(現象)を変えている" : extra ? "キャッシュキーの設定は今回の原因ではない" : "必要な項目だけ変更" });
    const ttl0 = Number(v.ttl) === 0;
    const reqCount = result.metrics?.requests ?? 0;
    const heavy = !ttl0 && reqCount > 0 && (result.metrics?.originRequests ?? 0) >= reqCount;
    items.push({ label: "要件・コスト", max: 10, got: ttl0 ? 0 : heavy ? 5 : 10, note: ttl0 ? "TTL 0 では毎回オリジンに問い合わせ、キャッシュの意味がなくなる" : heavy ? "全リクエストがオリジンに届いている" : "キャッシュの効果を維持" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = !insecure && !tampered && errors === 0 && stale === 0 && total >= 70;
    const feedback = insecure ? "バケットをパブリック読み取りにする修復は不可です。OAC のまま、バケットポリシーの AWS:SourceArn を新しいディストリビューションに直しましょう。" :
      tampered ? "リクエスト列やオリジン更新時刻は現象なので変えずに、設定で直しましょう。" :
      pass ? (ttl0 ? "動作はしますが TTL 0 はキャッシュが効かずコスト増です。" : "403 と古いキャッシュの両方を正しく直せました。") :
      errors ? "まだ 403 が出ています。S3 のログとバケットポリシーを確認しましょう。" : "古いコンテンツが残っています。無効化または TTL を見直しましょう。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: `ディストリビューションを作り直した際、バケットポリシーの AWS:SourceArn が古いディストリビューション(${OLD_DIST})のままだったため、OAC で署名したリクエストを S3 が AccessDenied で拒否していた。また Default TTL が 1 年(31536000 秒)で無効化も出していないため、オリジン更新後もエッジのキャッシュが使われ続けた。`,
    fix: `バケットポリシーの Condition AWS:SourceArn を新しいディストリビューション(${DIST})の ARN に直す(バケットは非公開・OAC のまま)。ファイル更新後に CreateInvalidation(/* や対象パス)を出して完了を待つ、または TTL を運用に合った長さにする。`,
    prevent: "ディストリビューションの作り直しをバケットポリシーと同じ IaC(CloudFormation など)で管理する。静的ファイルはファイル名やクエリにバージョンを付けて(app.v2.js など)、長い TTL と無効化不要の更新を両立する。",
  },
};
