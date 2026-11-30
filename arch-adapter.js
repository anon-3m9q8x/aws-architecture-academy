// AWS Architecture Academy — 既存の連携シーン(flow.js 形式)を、新しい通信アニメーション形式(arch-player.js)に変換する
// 新形式: { id, title, canvas, zones, nodes:[{id,name,x,y,description,svc}], steps:[{order,source,target,title,operation,duration_ms,packet_color,edge_color,description,via}], extra_connections, notes }
const W = 760, H = 440;
const OUTSIDE = new Set(["user", "internet", "onprem"]);
const KIND = {
  request: { op: "リクエスト", p: "#ffb347", e: "#ed922b" },
  response: { op: "応答", p: "#7cc8ff", e: "#3a9ad9" },
  process: { op: "処理", p: "#c9a2ff", e: "#9b6bea" },
  decision: { op: "判定", p: "#c9a2ff", e: "#9b6bea" },
  status: { op: "状態", p: "#c9a2ff", e: "#9b6bea" },
  setup: { op: "設定", p: "#7be0a6", e: "#2fb36b" },
  addon: { op: "機能を追加", p: "#5fe0d0", e: "#1fa99a" },
  probe: { op: "ヘルスチェック", p: "#b8e06b", e: "#86b52e" },
  healthChange: { op: "状態変化", p: "#ff8a8a", e: "#e05252" },
};

/** flow.js 形式のシーン → 新形式。desc(svcId) はノードの説明文を返す関数 */
export function sceneToArch(sc, desc = () => "") {
  const pos = (n) => ({ x: Math.round(70 + (n.x / 100) * (W - 140)), y: Math.round(56 + (n.y / 100) * (H - 112)) });
  const nodes = sc.nodes.map((n) => ({ id: n.id, name: n.label || n.id, ...pos(n), description: (n.svc && desc(n.svc)) || "", svc: n.svc || null }));
  const inside = nodes.filter((n) => !OUTSIDE.has(n.svc || n.id));
  const zones = [];
  if (inside.length && inside.length < nodes.length) {
    const xs = inside.map((n) => n.x), ys = inside.map((n) => n.y);
    const x0 = Math.max(6, Math.min(...xs) - 80), x1 = Math.min(W - 6, Math.max(...xs) + 80);
    const y0 = Math.max(6, Math.min(...ys) - 56), y1 = Math.min(H - 6, Math.max(...ys) + 48);
    zones.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, label: "AWS Cloud" });
  }
  const ids = new Set(nodes.map((n) => n.id));
  const used = new Set();
  const steps = [];
  (sc.steps || []).forEach((t) => {
    const k = KIND[t.type] || KIND.request;
    const src = ids.has(t.source) ? t.source : ids.has(t.target) ? t.target : null;
    if (!src) return;
    const tgt = t.target && ids.has(t.target) ? t.target : t.chipOn && ids.has(t.chipOn) ? t.chipOn : src;
    const via = (t.via || []).filter((v) => ids.has(v));
    if (src !== tgt) [src, ...via, tgt].forEach((v, i, a) => i && used.add([a[i - 1], v].sort().join("|")));
    const chips = Array.isArray(t.chips) && t.chips.length ? t.chips.join("・") : "";
    steps.push({
      order: steps.length + 1, source: src, target: tgt, via,
      title: t.label || k.op, operation: chips || k.op,
      description: t.narration || "", duration_ms: Math.max(1200, Math.min(2600, t.dur || 1900)),
      packet_color: k.p, edge_color: k.e,
      // 状態変化は明示的な状態(t.state)を優先し、無い古い教材だけラベルから判断する。復旧で異常を解除する
      states: t.type === "healthChange" ? [{ node: src, state: t.state || (/unhealthy|異常|停止|障害|失敗/.test(t.label || "") ? "unhealthy" : "running") }] : [],
    });
  });
  const extra_connections = (sc.edges || [])
    .filter((e) => ids.has(e.from) && ids.has(e.to) && !used.has([e.from, e.to].sort().join("|")))
    .map((e) => ({ source: e.from, target: e.to, kind: e.kind === "response" ? "応答経路" : "関連付け", label: e.label || "" }));
  const notes = [sc.objective, sc.rule, sc.note].filter((x) => typeof x === "string" && x.trim());
  return { id: sc.id, title: sc.title || "", canvas: { width: W, height: H }, zones, nodes, steps, extra_connections, notes };
}

const NOTE_KEYS = { alternate_route: "代替経路", association: "関連付け" };
/** 資料データ(data/architectures.js)の extra_connections の種類を日本語にそろえる */
export function prepArch(a, desc = () => "") {
  return {
    ...a,
    nodes: a.nodes.map((n) => ({ ...n, description: n.description || desc(n.svc) || "" })),
    extra_connections: (a.extra_connections || []).map((c) => ({ ...c, kind: NOTE_KEYS[c.kind] || c.kind })),
  };
}

/* ---------- レビュー済みシナリオ(data/scenes/*.js、スキーマは data/scenes/SCHEMA.md。v1 / v2 対応) ---------- */
// 接続の種類: 色に加えて線種(dash)でも区別する(色だけに頼らない)
export const EDGE_KIND = {
  request: { label: "リクエスト", p: "#ffb347", e: "#ed922b", dash: "" },
  response: { label: "応答", p: "#7cc8ff", e: "#3a9ad9", dash: "10 4" },
  event: { label: "イベント", p: "#f7a1cf", e: "#d9468f", dash: "2 5" },
  poll: { label: "ポーリング(取りに行く)", p: "#c9a2ff", e: "#8b5cf6", dash: "12 4 2 4" },
  metric: { label: "メトリクス・監視", p: "#5fe0d0", e: "#0f9f8f", dash: "1 4" },
  control: { label: "制御(管理操作)", p: "#a8b3c4", e: "#526178", dash: "6 3" },
  replication: { label: "レプリケーション", p: "#7be0a6", e: "#16a34a", dash: "14 3 3 3" },
  dns: { label: "DNS 名前解決", p: "#ffd66b", e: "#c99a06", dash: "4 3" },
  healthCheck: { label: "ヘルスチェック", p: "#b8e06b", e: "#6f9a1f", dash: "3 3" },
  association: { label: "論理的な関係(通信なし)", p: "#9ca3af", e: "#9ca3af", dash: "2 4" },
};
// 処理イベント(通信とは別。認証・暗号化・遮断などはノード内の処理として表す)
export const PROCESS_KIND = {
  evaluate: "ルール評価", authenticate: "認証", authorize: "認可", encrypt: "暗号化", decrypt: "復号", block: "遮断",
  cache: "キャッシュ判定", replicate: "複製", promote: "昇格", launch: "起動", terminate: "終了", register: "登録",
  deregister: "登録解除", healthCheck: "ヘルスチェック", resolve: "名前解決", process: "処理",
};
// 状態の軸と取りうる値(Running と Healthy を別の軸で管理する)
export const STATE_AXES = {
  lifecycle: { label: "インスタンス", values: { absent: "未作成", pending: "起動中", running: "実行中", stopping: "停止中", stopped: "停止", "shutting-down": "終了処理中", terminated: "終了" } },
  asg: { label: "ASG", values: { pending: "Pending", inservice: "InService", terminating: "Terminating", detached: "Detached" } },
  health: { label: "ターゲット", values: { initial: "initial", healthy: "healthy", unhealthy: "unhealthy", draining: "draining", unused: "unused" } },
  app: { label: "アプリ", values: { listening: "待受中", "not-listening": "待受なし", error: "エラー" } },
  role: { label: "役割", values: { primary: "プライマリ", standby: "スタンバイ", writer: "Writer", reader: "Reader", none: "—" } },
  status: { label: "状態", values: { available: "利用可能", unavailable: "利用不可", failover: "フェイルオーバー中", pending: "準備中" } },
};
// v1 の state(単一値)→ v2 の軸。v1 教材の互換用
const V1_AXIS = { running: ["lifecycle", "running"], pending: ["lifecycle", "pending"], stopped: ["lifecycle", "shutting-down"], absent: ["lifecycle", "absent"], unhealthy: ["health", "unhealthy"], standby: ["role", "standby"] };
const DOWN = new Set(["absent", "stopped", "terminated"]);
export const ZONE_KINDS = ["cloud", "account", "region", "az", "vpc", "subnet", "onprem", "edge", "group"];

/** ノードの初期状態 → { axis: value } */
export function initialStates(n) {
  if (n.states && typeof n.states === "object") return { ...n.states };
  if (n.state && V1_AXIS[n.state]) { const [ax, v] = V1_AXIS[n.state]; return { [ax]: v }; }
  return {};
}
/** ステップの状態変更 → [{ node, axis, state }] */
export function stateChanges(st) {
  return (st.states || []).map((c) => (c.axis ? c : V1_AXIS[c.state] ? { node: c.node, axis: V1_AXIS[c.state][0], state: V1_AXIS[c.state][1] } : { node: c.node, axis: "status", state: c.state }));
}
/** 初期値 + ステップ 0〜upto-1 の差分 → 状態とメトリクスのスナップショット(シーク・巻き戻しはこれを使う) */
export function snapshotAt(sc, upto) {
  const states = new Map((sc.nodes || []).map((n) => [n.id, initialStates(n)]));
  const metrics = new Map((sc.metrics || []).map((m) => [m.key, typeof m.initial === "string" && isNaN(+m.initial) ? m.initial : +m.initial || 0]));
  const internal = [];
  for (let k = 0; k < Math.min(upto, (sc.steps || []).length); k++) {
    const st = sc.steps[k];
    for (const c of stateChanges(st)) { if (!states.has(c.node)) states.set(c.node, {}); states.get(c.node)[c.axis] = c.state; }
    for (const m of st.metrics || []) metrics.set(m.key, m.op === "set" ? (typeof m.value === "number" ? m.value : isNaN(+m.value) ? m.value : +m.value) : (metrics.get(m.key) || 0) + (+m.value || 0));
    for (const op of st.internal || []) internal.push(op);
  }
  return { states, metrics, internal };
}
const isDown = (axes) => DOWN.has(axes?.lifecycle);

/** シナリオの構造・意味検証。問題の一覧(文字列)を返す。空なら OK */
export function validateScene(sc) {
  const errs = [];
  const dup = (list, what) => { const seen = new Set(); for (const x of list || []) { if (seen.has(x.id)) errs.push(`${what} ${x.id} が重複`); seen.add(x.id); } };
  dup(sc.nodes, "node"); dup(sc.edges, "edge");
  const nodes = new Map((sc.nodes || []).map((n) => [n.id, n]));
  const edges = new Map((sc.edges || []).map((e) => [e.id, e]));
  const metricDef = new Map((sc.metrics || []).map((m) => [m.key, m]));
  for (const e of sc.edges || []) {
    if (e.mode && !["sync", "async"].includes(e.mode)) errs.push(`edge ${e.id}: mode ${e.mode} が不正`);
    if (e.plane && !["data", "control"].includes(e.plane)) errs.push(`edge ${e.id}: plane ${e.plane} が不正`);
    if (!nodes.has(e.from) || !nodes.has(e.to)) errs.push(`edge ${e.id}: 未定義のノード`);
    if (!EDGE_KIND[e.kind]) errs.push(`edge ${e.id}: 種類 ${e.kind} が不正`);
    if (e.from === e.to) errs.push(`edge ${e.id}: 始点と終点が同じ`);
  }
  for (const z of sc.zones || []) if (z.kind && !ZONE_KINDS.includes(z.kind)) errs.push(`zone ${z.label}: kind ${z.kind} が不正`);
  const checkAxis = (where, axis, v) => {
    if (!STATE_AXES[axis]) errs.push(`${where}: 状態の軸 ${axis} が不正`);
    else if (!(v in STATE_AXES[axis].values)) errs.push(`${where}: ${axis} の値 ${v} が不正`);
  };
  for (const n of sc.nodes || []) for (const [ax, v] of Object.entries(initialStates(n))) checkAxis(`node ${n.id}`, ax, v);
  const steps = sc.steps || [];
  steps.forEach((st, i) => {
    const at = `step ${i + 1}`;
    const snap = snapshotAt(sc, i);
    // 並行ステップ: edges の各通信を同じ規則で検査する
    if (Array.isArray(st.edges)) {
      if (!st.edges.length) errs.push(`${at}: edges が空`);
      for (const id of st.edges) {
        const e = edges.get(id);
        if (!e) { errs.push(`${at}: 未定義の edge ${id}`); continue; }
        if (e.kind === "association") errs.push(`${at}: association(論理関係)に通信を流している`);
        const fail = (st.failEdges || []).includes(id) || st.expect === "fail";
        const down = [e.from, e.to].filter((n) => isDown(snap.states.get(n)) && !(e.kind === "control" && n === e.to && snap.states.get(n)?.lifecycle === "absent"));
        if (down.length && !fail) errs.push(`${at}: 未作成・停止・終了済みの ${down.join(",")} と通信している(意図した失敗なら failEdges)`);
      }
      for (const id of st.failEdges || []) if (!st.edges.includes(id)) errs.push(`${at}: failEdges の ${id} が edges に無い`);
    } else if (st.edge) {
      const e = edges.get(st.edge);
      if (!e) errs.push(`${at}: 未定義の edge ${st.edge}`);
      else {
        if (e.kind === "association") errs.push(`${at}: association(論理関係)に通信を流している`);
        // 未作成・終了済みのノードとの通常通信は禁止(意図した失敗は expect: "fail")
        // ただし制御(起動命令など)で未作成のノードを作るのは可
        const down = [e.from, e.to].filter((id) => isDown(snap.states.get(id)) && !(e.kind === "control" && id === e.to && snap.states.get(id)?.lifecycle === "absent"));
        if (down.length && st.expect !== "fail") errs.push(`${at}: 未作成・停止・終了済みの ${down.join(",")} と通信している(意図した失敗なら expect: "fail")`);
      }
    } else if (!nodes.has(st.node)) errs.push(`${at}: edge も node も無い`);
    if (st.process && !PROCESS_KIND[st.process]) errs.push(`${at}: process ${st.process} が不正`);
    for (const c of stateChanges(st)) {
      if (!nodes.has(c.node)) errs.push(`${at}: states の未定義ノード ${c.node}`);
      else checkAxis(at, c.axis, c.state);
    }
    for (const m of st.metrics || []) if (!metricDef.has(m.key)) errs.push(`${at}: 未定義のメトリクス ${m.key}`);
    // メトリクスの範囲
    const after = snapshotAt(sc, i + 1);
    for (const [k, v] of after.metrics) {
      const d = metricDef.get(k);
      if (d && d.min != null && v < d.min) errs.push(`${at}: メトリクス ${k}=${v} が最小値 ${d.min} 未満`);
      if (d && d.max != null && v > d.max) errs.push(`${at}: メトリクス ${k}=${v} が最大値 ${d.max} 超過`);
    }
  });
  // 期待結果(assertions)。宣言が無い v1 教材は「異常のまま終わらない」ことを確認する
  const fin = snapshotAt(sc, steps.length);
  const a = sc.assertions?.final;
  if (a) {
    for (const c of a.states || []) {
      const v = fin.states.get(c.node)?.[c.axis];
      if (v !== c.state) errs.push(`assertions: ${c.node}.${c.axis} は ${c.state} のはずが ${v ?? "未設定"}`);
    }
    for (const [k, v] of Object.entries(a.metrics || {})) if (fin.metrics.get(k) !== v) errs.push(`assertions: メトリクス ${k} は ${v} のはずが ${fin.metrics.get(k)}`);
  } else {
    for (const [id, ax] of fin.states) if (ax.health === "unhealthy") errs.push(`ノード ${id} の異常状態が最後まで残っている(意図的なら assertions で宣言)`);
  }
  return errs;
}

/** シナリオ → プレーヤー形式。通信は定義した edge の向きにだけ流す */
export function sceneToPlayer(sc, desc = () => "") {
  const edges = new Map((sc.edges || []).map((e) => [e.id, e]));
  const planeOf = (e) => e.plane || (e.kind === "control" || e.kind === "metric" ? "control" : "data");
  const steps = (sc.steps || []).map((st, i) => {
    const par = Array.isArray(st.edges) ? st.edges.map((id) => edges.get(id)).filter(Boolean) : null;
    const e = par ? par[0] : st.edge ? edges.get(st.edge) : null;
    const k = EDGE_KIND[e?.kind] || EDGE_KIND.control;
    const proc = st.process ? PROCESS_KIND[st.process] : "";
    return {
      order: i + 1, source: e ? e.from : st.node, target: e ? e.to : st.node, title: st.title || "",
      operation: st.operation || e?.protocol || proc || "",
      description: st.description || "", duration_ms: st.duration_ms || 1600,
      packet_color: e ? k.p : "#c9a2ff", edge_color: e ? k.e : "#9b6bea", kind: e?.kind || "process", dash: e ? k.dash : "",
      process: proc, expect: st.expect || null,
      states: stateChanges(st), metrics: st.metrics || [], internal: st.internal || [],
      badge: st.badge || (st.expect === "fail" ? "fail" : null), why: e?.why || "", requirements: e?.requirements || "",
      mode: e?.mode || null, plane: e ? planeOf(e) : null,
      // 並行ステップ: 同時に流す通信の一覧(先頭は source / target と同じ)
      par: par && par.length > 1 ? par.map((x) => {
        const kk = EDGE_KIND[x.kind] || EDGE_KIND.request;
        return { source: x.from, target: x.to, via: [], packet_color: kk.p, edge_color: kk.e, dash: kk.dash, mode: x.mode || null, plane: planeOf(x), expect: (st.failEdges || []).includes(x.id) || st.expect === "fail" ? "fail" : null, operation: x.protocol || "" };
      }) : null,
    };
  });
  return {
    id: sc.id, title: sc.title, canvas: sc.canvas || { width: 900, height: 480 }, zones: sc.zones || [],
    nodes: (sc.nodes || []).map((n) => ({ ...n, states: initialStates(n), state: undefined, description: n.description || desc(n.svc) || "" })),
    steps,
    links: (sc.edges || []).filter((e) => e.kind !== "association").map((e) => [e.from, e.to]),
    extra_connections: (sc.edges || []).filter((e) => e.kind === "association").map((e) => ({ source: e.from, target: e.to, kind: "論理的な関係", label: e.why || "" })),
    metrics: sc.metrics || [],
    kinds: [...new Set((sc.edges || []).map((e) => e.kind))].filter((k) => EDGE_KIND[k]),
    modes: [...new Set((sc.edges || []).map((e) => e.mode).filter(Boolean))],
    planes: [...new Set((sc.edges || []).filter((e) => e.kind !== "association").map(planeOf))],
    internalView: sc.internalView || null,
    notes: [sc.objective, ...(sc.assumptions || []).map((a) => `前提: ${a}`), ...(sc.limitations || []).map((a) => `簡略化: ${a}`)].filter(Boolean),
    reviewed: sc.reviewed || sc.reviewedAt, sources: sc.sources || [],
  };
}

/** 参考図: 関連データから並べた図を、通信を流さない「無向の関係図」に変える(P2-01) */
export function toReference(arch) {
  const seen = new Set();
  const rel = [];
  for (const st of arch.steps || []) {
    const ids = [st.source, ...(st.via || []), st.target];
    for (let i = 1; i < ids.length; i++) {
      const [a, b] = [ids[i - 1], ids[i]];
      const k = [a, b].sort().join("|");
      if (a === b || seen.has(k)) continue;
      seen.add(k);
      rel.push({ source: a, target: b, kind: "関連", label: "" });
    }
  }
  for (const c of arch.extra_connections || []) { const k = [c.source, c.target].sort().join("|"); if (!seen.has(k)) { seen.add(k); rel.push({ ...c, kind: "関連" }); } }
  return { ...arch, steps: [], links: [], extra_connections: rel, reference: true, notes: ["未検証の参考図: 関連データから自動で並べた図です。線は「関連がある」ことだけを表し、通信の向き・経路・順序を示すものではありません。", ...(arch.notes || [])] };
}
