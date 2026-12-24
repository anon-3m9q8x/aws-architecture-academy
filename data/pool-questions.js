// 「新規問題」タブの問題(SAA・SAP・SOA・AIP・SCS)。資格ごとに、必要になったときだけ data/pool-web から読み込む。
import { expandBank } from "./questions.js?v=20261222pooltab";
import { POOL } from "./pool-web/index.js?v=20261222pooltab";

/** 新規問題の数 { 資格: 問題数 } */
export const POOL_COUNT = Object.fromEntries(Object.entries(POOL).map(([c, p]) => [c, p.n]));
export const isPoolId = (id) => /^((SAA|SAP|SOA|SCS)-C03|AIP-C01)-[SAX]\d{3}$/.test(id);
/** 読み込み済みの新規問題 { 資格: 問題の配列 } */
export const poolLoaded = new Map();
const loading = new Map();
/** 資格の新規問題を読み込む。読み終えたら window に pool-ready({ code, list })を送る */
export function loadPool(code) {
  if (!POOL[code]) return Promise.resolve([]);
  if (!loading.has(code)) loading.set(code, POOL[code].load().then(({ default: { bank, why } }) => {
    const list = expandBank([bank], false).map((q) => ({
      ...q, kind: "pool",
      choices: q.choices.map((c, i) => ({ ...c, explanation: why[q.id]?.[i]?.[0] || "", marks: why[q.id]?.[i]?.[1] || [] })),
    }));
    poolLoaded.set(code, list);
    globalThis.window?.dispatchEvent(new CustomEvent("pool-ready", { detail: { code, list } }));
    return list;
  }).catch((err) => { loading.delete(code); throw err; }));
  return loading.get(code);
}
