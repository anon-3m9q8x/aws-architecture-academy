// engine/labs/db-failover.js — RDS Multi-AZ DB インスタンス / Aurora のフェイルオーバーとアプリの再接続を試すラボ(教育用の簡略モデル)
import { createSim, validateParams } from "../sim-engine.js";

const modeOpts = [
  { value: "multiaz", label: "RDS Multi-AZ DB インスタンス(スタンバイ 1 台)" },
  { value: "aurora", label: "Aurora クラスター(ライター + リーダー)" },
  { value: "single", label: "シングル AZ(冗長化なし)" },
];
const endpointOpts = [
  { value: "cluster", label: "クラスターエンドポイント(Aurora: 常に現在のライター)" },
  { value: "reader", label: "リーダーエンドポイント(Aurora: 読み取り専用)" },
  { value: "instance", label: "インスタンスエンドポイント直指定" },
];

const PARAMS = [
  { key: "mode", label: "冗長方式", type: "select", options: modeOpts, default: "aurora", group: "DB", help: "Multi-AZ インスタンスは同期レプリケーションのスタンバイに切り替え、Aurora はリーダーをライターに昇格します。" },
  { key: "failure", label: "ライター(プライマリ)に障害を発生させる", type: "bool", default: true, group: "DB", help: "仮想時刻 t=10 秒にプライマリが応答しなくなります。" },
  { key: "readers", label: "Aurora のリーダー数", type: "int", min: 0, max: 15, default: 1, group: "Aurora", help: "0 台だとフェイルオーバー先が無く、新しいライターの作成を待つことになります(Aurora のみ有効)。" },
  { key: "readerTier", label: "リーダー 1 の昇格優先度(ティア 0〜15)", type: "int", min: 0, max: 15, default: 0, group: "Aurora", help: "数字が小さいほど優先して昇格します。このラボではリーダー 2 以降のティアを 1 に固定しています。" },
  { key: "endpoint", label: "アプリの接続先", type: "select", options: endpointOpts, default: "cluster", group: "アプリ", help: "Multi-AZ インスタンス / シングル AZ にはインスタンスエンドポイント(DB のエンドポイント)だけがあります。" },
  { key: "dnsTtl", label: "アプリの DNS キャッシュ TTL(秒)", type: "int", min: 0, max: 3600, default: 5, group: "アプリ", help: "アプリ(JVM など)が名前解決の結果を保持する秒数。長いとフェイルオーバー後も古い IP に接続し続けます。" },
  { key: "reconnect", label: "接続断のあとに再接続する(再試行あり)", type: "bool", default: true, group: "アプリ", help: "接続が切れたら 5 秒ごとに再接続を試みます。無効だと切れた接続のまま失敗し続けます。" },
  { key: "sgAllowApp", label: "DB の SG でアプリの SG から TCP 3306 を許可", type: "bool", default: true, group: "セキュリティグループ", help: "送信元にアプリのセキュリティグループを指定するのが最小権限の書き方です。" },
  { key: "sgWorld", label: "DB の SG で 0.0.0.0/0 から TCP 3306 を許可", type: "bool", default: false, group: "セキュリティグループ", help: "通信は通りますが、DB を不特定の送信元に開くことになります(推奨しません)。" },
];
const DEFAULTS = Object.fromEntries(PARAMS.map((p) => [p.key, p.default]));

export const FAIL_AT = 10_000;      // 障害発生(仮想ミリ秒)
export const DURATION = 900_000;    // 観測時間 900 秒
const WRITE_EVERY = 1000;           // 1 秒ごとに 1 件書き込む
const RETRY_EVERY = 5000;           // 再接続の間隔

/** フェイルオーバーの所要時間(簡易値、ミリ秒)。null はフェイルオーバーしない */
export function failoverMs(v) {
  if (v.mode === "multiaz") return 60_000;
  if (v.mode === "aurora") return Number(v.readers) > 0 ? 30_000 : 600_000;
  return null;
}
/** Aurora で昇格するインスタンス(ティアが小さい順、同じならリーダー番号の小さい順) */
export function promotedReader(v) {
  const n = Number(v.readers);
  if (v.mode !== "aurora" || n < 1) return null;
  const list = Array.from({ length: n }, (_, i) => ({ id: `reader-${i + 1}`, tier: i === 0 ? Number(v.readerTier) : 1 }));
  list.sort((a, b) => a.tier - b.tier);
  return list[0];
}
const sgOk = (v) => !!(v.sgAllowApp || v.sgWorld);

export const LAB = {
  id: "db-failover",
  title: "RDS / Aurora のフェイルオーバーとアプリの再接続",
  services: ["rds", "aurora", "route53"],
  summary: "冗長方式・接続先エンドポイント・DNS キャッシュ・再接続処理を変えて、障害時の接続断の時間と失敗した書き込み数を確かめる。",
  limitations: [
    "フェイルオーバーの所要時間は簡易値です(Multi-AZ インスタンス 60 秒、Aurora リーダーあり 30 秒、リーダーなし 600 秒)。実際の時間はワークロード・インスタンスクラス・リカバリ量で変わります。",
    "エンドポイントの DNS はフェイルオーバー完了と同時に更新されるとしています。AWS 側の DNS の伝播時間や TTL は省略しています。",
    "Aurora で旧ライターはフェイルオーバー完了の 30 秒後にリーダーとして戻るとしています。Multi-AZ インスタンスの旧プライマリは観測時間内には戻りません。",
    "シングル AZ では観測時間(900 秒)内に復旧しないとしています。実際は自動復旧やスナップショットからの復元に時間がかかります。",
    "昇格優先度はリーダー 1 のティアだけを変更でき、リーダー 2 以降はティア 1 に固定しています。同じティアならリーダー番号の小さい順に昇格します(実際は同じティアならサイズの大きいインスタンスが優先されます)。",
    "アプリは 1 秒に 1 件書き込み、接続断のあとは 5 秒ごとに再接続します。コネクションプール・トランザクションの再実行・RDS Proxy は扱いません。",
    "ログは教育用の簡略ログです。",
  ],
  sources: [
    { title: "Amazon RDS ユーザーガイド: Amazon RDS のマルチ AZ DB インスタンスのデプロイ", url: "https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html" },
    { title: "Amazon Aurora ユーザーガイド: Amazon Aurora 接続の管理(エンドポイントの種類)", url: "https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Overview.Endpoints.html" },
    { title: "Amazon Aurora ユーザーガイド: Aurora DB クラスターの高可用性(フェイルオーバーと昇格ティア)", url: "https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html" },
    { title: "Amazon RDS ユーザーガイド: セキュリティグループによるアクセス制御", url: "https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.RDSSecurityGroups.html" },
  ],
  params: PARAMS,
  presets: [
    { label: "正しい設定(Aurora + クラスターエンドポイント)", values: { ...DEFAULTS } },
    { label: "インスタンスエンドポイント直指定", values: { ...DEFAULTS, endpoint: "instance" } },
    { label: "DNS キャッシュが長い(300 秒)", values: { ...DEFAULTS, dnsTtl: 300 } },
    { label: "再接続処理なし", values: { ...DEFAULTS, reconnect: false } },
    { label: "Multi-AZ DB インスタンス", values: { ...DEFAULTS, mode: "multiaz", endpoint: "instance" } },
    { label: "シングル AZ", values: { ...DEFAULTS, mode: "single", endpoint: "instance" } },
  ],
  validate(v) {
    const errs = [];
    if (v.mode !== "aurora" && v.endpoint !== "instance") errs.push("アプリの接続先: Multi-AZ DB インスタンスとシングル AZ にはクラスター / リーダーエンドポイントがありません。インスタンスエンドポイントを選んでください");
    if (v.mode === "aurora" && v.endpoint === "reader" && Number(v.readers) < 1) errs.push("アプリの接続先: リーダーが 0 台のときリーダーエンドポイントはライターを指しますが、このラボでは対象外です。リーダーを 1 台以上にしてください");
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...DEFAULTS, ...values };
    const errs = [...validateParams(PARAMS, v), ...LAB.validate(v)];
    if (errs.length) return { ok: false, summary: "設定に誤りがあるため実行できません。", reason: errs.join(" / "), blockedAt: null, metrics: {}, series: [], logs: [], trace: [], errors: errs };
    const ttl = Number(v.dnsTtl) * 1000;
    const fo = failoverMs(v);
    const promoted = promotedReader(v);
    // IP は教育用の架空値。db1 = 最初のライター(AZ-a)、db2 = スタンバイ / 昇格するリーダー(AZ-b)
    const IP = { db1: "10.0.11.21", db2: "10.0.12.22" };
    const endpointName = v.endpoint === "cluster" ? "app-cluster.cluster-xxxx" : v.endpoint === "reader" ? "app-cluster.cluster-ro-xxxx" : v.mode === "aurora" ? "writer-1.xxxx(インスタンス)" : "app-db.xxxx";
    const sim = createSim({
      seed,
      state: {
        role: { db1: "writer", db2: v.mode === "single" ? "none" : v.mode === "multiaz" ? "standby" : "reader" },
        up: { db1: true, db2: v.mode !== "single" },
        dns: null, cachedIp: null, cachedAt: -Infinity,
        conn: null,           // 接続中のノード id
        broken: false,        // 接続が切れて再接続待ち
        failedWrites: 0, okWrites: 0, firstFailAt: null, recoveredAt: null, lastFailAt: null,
        readOnlyErrors: 0, timeouts: 0, stuck: false,
      },
      handlers: {
        start(sim) {
          sim.state.dns = resolveTarget(sim.state);
          resolve(sim, "起動時");
          connect(sim);
        },
        write(sim) {
          const s = sim.state;
          let ok = false; let why = "";
          if (!s.conn) { why = "接続なし"; }
          else if (!s.up[s.conn]) { why = "接続先が応答しない"; s.timeouts++; }
          else if (s.role[s.conn] !== "writer") { why = "read-only(書き込み不可のインスタンス)"; s.readOnlyErrors++; }
          else ok = true;
          if (ok) {
            s.okWrites++;
            if (s.firstFailAt != null && s.recoveredAt == null && sim.time > FAIL_AT) {
              s.recoveredAt = sim.time;
              sim.log("info", "app", `書き込みが再開しました(接続断 ${(sim.time - s.firstFailAt) / 1000} 秒)`);
              sim.emit({ from: "app", to: s.conn, kind: "request", label: "INSERT 再開", ok: true, note: `現在のライター(${s.conn})に書き込めた` });
            }
          } else {
            s.failedWrites++;
            if (s.firstFailAt == null) { s.firstFailAt = sim.time; sim.log("error", "app", `書き込み失敗: ${why}`); }
            if (s.recoveredAt != null) { s.recoveredAt = null; }
            s.lastFailAt = sim.time;
            if (why.startsWith("read-only") && s.readOnlyErrors === 1) {
              sim.log("error", "app", "ERROR 1290: --read-only オプションのため実行できません(書き込み先がライターではない)");
              sim.emit({ from: "app", to: s.conn, kind: "request", label: "INSERT → read-only エラー", ok: false, note: "接続はできているが、接続先がライターではない" });
            }
          }
          // read-only エラーを受けたら、再接続処理がある場合はドライバーが接続を捨てて再接続する(リーダーエンドポイントは捨てても同じ)
          if (!ok && why.startsWith("read-only") && v.reconnect && v.endpoint !== "reader") { s.conn = null; scheduleRetry(sim); }
          if (sim.time % 10_000 === 0) sim.metric("failedWrites", s.failedWrites);
          if (sim.time + WRITE_EVERY < DURATION) sim.schedule(WRITE_EVERY, { type: "write" });
        },
        fail(sim) {
          const s = sim.state;
          s.up.db1 = false;
          sim.log("error", "rds", "db1(AZ-a)のプライマリが応答しなくなりました");
          sim.emit({ from: "db1", to: "db1", kind: "process", label: "障害発生(プライマリ停止)", ok: false, note: "t=10 秒" });
          sim.metric("db1Up", 0);
          if (s.conn === "db1") { s.conn = null; s.broken = true; sim.emit({ from: "app", to: "db1", kind: "request", label: "接続断", ok: false, note: "TCP 接続が切れた" }); if (v.reconnect) scheduleRetry(sim); else { s.stuck = true; sim.log("warn", "app", "再接続処理がないため、切れた接続のまま失敗を続けます"); } }
          if (fo == null) { sim.log("error", "rds", "スタンバイがないためフェイルオーバーできません"); sim.emit({ from: "db1", to: "db1", kind: "process", label: "フェイルオーバー先なし", ok: false, note: "シングル AZ は冗長化されていない" }); return; }
          sim.schedule(fo, { type: "failoverDone" });
        },
        failoverDone(sim) {
          const s = sim.state;
          s.role.db1 = "down"; s.role.db2 = "writer"; s.up.db2 = true;
          s.dns = resolveTarget(s);
          const what = v.mode === "multiaz" ? "スタンバイ(AZ-b)をプライマリに切り替え" : `${promoted ? promoted.id : "新しいインスタンス"}(ティア ${promoted ? promoted.tier : "-"})をライターに昇格`;
          sim.log("info", "rds", `フェイルオーバー完了: ${what}(${fo / 1000} 秒)`);
          sim.emit({ from: "db2", to: "db2", kind: "process", label: v.mode === "multiaz" ? "スタンバイ → プライマリ" : "リーダー → ライターに昇格", ok: true, note: what });
          sim.emit({ from: "db2", to: "dns", kind: "request", label: "DNS レコード更新", ok: true, note: v.endpoint === "instance" && v.mode === "aurora" ? "インスタンスエンドポイントは旧ライター(db1)を指したまま" : `${endpointName} → ${IP[s.dns] || "なし"}` });
          sim.metric("db2Writer", 1);
          if (v.mode === "aurora") sim.schedule(30_000, { type: "oldBack" });
        },
        oldBack(sim) {
          sim.state.up.db1 = true; sim.state.role.db1 = "reader";
          sim.state.dns = resolveTarget(sim.state);
          sim.log("info", "rds", "旧ライター db1 がリーダーとして復帰しました");
          sim.emit({ from: "db1", to: "db1", kind: "process", label: "旧ライターがリーダーで復帰", ok: true, note: "書き込みはできない" });
        },
        retry(sim) {
          const s = sim.state;
          s.retryPending = false;
          if (sim.time - s.cachedAt >= ttl) resolve(sim, "再接続時");
          connect(sim);
          if (!s.conn) scheduleRetry(sim);
        },
      },
    });
    function scheduleRetry(sim) {
      if (sim.state.retryPending) return;
      sim.state.retryPending = true;
      sim.schedule(RETRY_EVERY, { type: "retry" });
    }
    function resolveTarget(s) {
      // Aurora のインスタンスエンドポイントは特定のインスタンス(writer-1 = db1)を指し続ける。Multi-AZ の DB エンドポイントはプライマリに追従する
      if (v.endpoint === "instance") return v.mode === "aurora" || s.role.db1 === "writer" ? "db1" : s.role.db2 === "writer" ? "db2" : "db1";
      if (v.endpoint === "reader") return s.role.db2 === "reader" ? "db2" : s.role.db1 === "reader" ? "db1" : "db2";
      return s.role.db1 === "writer" ? "db1" : "db2";
    }
    function resolve(sim, when) {
      const s = sim.state;
      const before = s.cachedIp;
      s.cachedIp = s.dns; s.cachedAt = sim.time;
      s.resolves = (s.resolves || 0) + 1;
      if (s.resolves <= 2 || before !== s.cachedIp) sim.emit({ from: "app", to: "dns", kind: "request", label: `名前解決(${when})`, ok: true, note: `${endpointName} → ${IP[s.cachedIp]}${before && before !== s.cachedIp ? "(新しい IP)" : ""}` });
      if (s.resolves <= 3 || before !== s.cachedIp) sim.log("info", "app", `resolve ${endpointName} → ${IP[s.cachedIp]}(TTL ${v.dnsTtl} 秒キャッシュ)`);
    }
    function connect(sim) {
      const s = sim.state;
      const target = s.cachedIp;
      if (!sgOk(v)) {
        sim.emit({ from: "sg", to: "sg", kind: "process", label: "DB の SG: 3306 の許可なし", ok: false, note: "アプリの SG からの TCP 3306 が許可されていない" });
        sim.emit({ from: "app", to: target, kind: "request", label: "TCP 3306 接続", ok: false, note: "SG で破棄されタイムアウト" });
        sim.log("error", "app", `connect ${IP[target]}:3306 timed out`);
        s.sgBlocked = true; s.conn = null; return;
      }
      if (!s.up[target]) {
        s.timeouts++;
        if (s.timeouts <= 3 || sim.time % 60_000 < RETRY_EVERY) sim.log("warn", "app", `connect ${IP[target]}:3306 failed(キャッシュした IP の接続先が応答しない)`);
        if (s.timeouts === 1 || (s.timeouts % 12 === 0)) sim.emit({ from: "app", to: target, kind: "request", label: "再接続(キャッシュした IP)", ok: false, note: sim.time - s.cachedAt < ttl ? `DNS キャッシュが残っており古い IP(${IP[target]})に接続` : "接続先が応答しない" });
        s.conn = null; return;
      }
      s.conn = target; s.broken = false;
      s.connects = (s.connects || 0) + 1;
      const changed = s.lastTarget !== target; s.lastTarget = target;
      if (s.connects > 2 && !changed) return;
      sim.emit({ from: "sg", to: "sg", kind: "process", label: v.sgWorld && !v.sgAllowApp ? "DB の SG: 0.0.0.0/0 で許可" : "DB の SG: アプリの SG から 3306 を許可", ok: true, note: v.sgWorld ? "0.0.0.0/0 は広すぎる許可" : "最小権限" });
      sim.emit({ from: "app", to: target, kind: "request", label: `TCP 3306 接続(${target})`, ok: true, note: `${IP[target]} の ${s.role[target] === "writer" ? "ライター" : s.role[target] === "reader" ? "リーダー" : s.role[target]}` });
    }
    sim.metric("failedWrites", 0);
    sim.schedule(0, { type: "start" });
    sim.schedule(0, { type: "write" });
    if (v.failure) sim.schedule(FAIL_AT, { type: "fail" });
    sim.run(DURATION);
    const s = sim.state;
    sim.metric("failedWrites", s.failedWrites);
    const failed = s.failedWrites;
    const recovered = failed === 0 || s.recoveredAt != null;
    const downtimeSec = failed === 0 ? 0 : s.recoveredAt != null ? (s.recoveredAt - s.firstFailAt) / 1000 : (DURATION - s.firstFailAt) / 1000;
    let blockedAt = null; let reason = "";
    if (s.sgBlocked && !sgOk(v)) { blockedAt = "sg"; reason = "DB のセキュリティグループでアプリの SG からの TCP 3306 が許可されておらず、最初から接続できません。"; }
    else if (v.endpoint === "reader") { blockedAt = s.conn || "db2"; reason = "書き込みにリーダーエンドポイント(読み取り専用のリーダーに接続)を使っているため、書き込みが read-only エラーになります。書き込みはクラスターエンドポイントに送ります。"; }
    else if (!recovered) {
      if (v.mode === "single") { blockedAt = "db1"; reason = "シングル AZ ではフェイルオーバー先がなく、観測時間内に復旧しませんでした。"; }
      else if (!v.reconnect) { blockedAt = "app"; reason = "再接続処理がないため、フェイルオーバーが完了しても切れた接続のまま書き込みに失敗し続けました。"; }
      else if (v.endpoint === "instance" && v.mode === "aurora") { blockedAt = "db1"; reason = "インスタンスエンドポイント(旧ライター)を直接指定しているため、昇格後も旧インスタンスに接続し続け、復帰後はリーダーなので read-only エラーになりました。"; }
      else { blockedAt = "app"; reason = `DNS キャッシュ(TTL ${v.dnsTtl} 秒)が切れるまで古い IP に接続し続け、観測時間内に復旧しませんでした。`; }
    } else if (failed > 0 && ttl > 30_000 && downtimeSec * 1000 > (fo || 0) + 30_000) {
      reason = `復旧はしましたが、DNS キャッシュ(TTL ${v.dnsTtl} 秒)のため再接続がフェイルオーバー完了より遅れました。`;
    }
    const ok = !blockedAt && recovered;
    return {
      ok,
      summary: !v.failure && ok ? "障害なし: すべての書き込みが成功しました。" : ok ? `フェイルオーバー後に書き込みが再開しました(接続断 ${downtimeSec} 秒、失敗した書き込み ${failed} 件)。` : `書き込みが復旧しませんでした(失敗した書き込み ${failed} 件)。`,
      reason,
      blockedAt,
      metrics: { recovered: ok, downtimeSec, failedWrites: failed, okWrites: s.okWrites, failoverSec: fo == null ? null : fo / 1000, promoted: v.mode === "aurora" ? (promoted ? promoted.id : "新規作成") : v.mode === "multiaz" ? "standby" : null, readOnlyErrors: s.readOnlyErrors, finalTarget: s.conn, endpoint: endpointName },
      series: sim.series,
      logs: sim.logs.map((l) => ({ ...l, msg: `[教育用の簡略ログ] ${l.msg}` })),
      trace: sim.trace,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [
      { kind: "vpc", x: 200, y: 20, width: 690, height: 390, label: "VPC" },
      { kind: "subnet", x: 600, y: 50, width: 270, height: 150, label: "DB サブネット(AZ-a)" },
      { kind: "subnet", x: 600, y: 230, width: 270, height: 150, label: "DB サブネット(AZ-b)" },
    ],
    nodes: [
      { id: "app", name: "アプリ(EC2)", svc: "ec2", x: 290, y: 210, description: "1 秒ごとに書き込む。DNS の結果を TTL の間キャッシュし、切断時は再接続する" },
      { id: "dns", name: "エンドポイントの DNS", svc: "route53", x: 290, y: 70, description: "クラスター / リーダー / インスタンスエンドポイントの名前解決。フェイルオーバーで向き先が変わる" },
      { id: "sg", name: "DB のセキュリティグループ", svc: "vpc", x: 480, y: 210, description: "アプリの SG から TCP 3306 を許可する論理フィルター" },
      { id: "db1", name: "DB インスタンス 1(最初のライター)", svc: "aurora", x: 735, y: 125, description: "最初のライター / プライマリ。t=10 秒に障害を起こす" },
      { id: "db2", name: "DB インスタンス 2(スタンバイ / リーダー)", svc: "aurora", x: 735, y: 305, description: "Multi-AZ のスタンバイ、または Aurora のリーダー。フェイルオーバーで書き込み先になる" },
    ],
  },
};
