// 自動生成: tools/build-web-data.mjs(直接編集しない)
import e0 from "./AIB-C01.js?v=2e2c73a435";
import e1 from "./AIF-C01.js?v=0da01547fa";
import e2 from "./AIP-C01.js?v=5adb25f1a2";
import e3 from "./ANS-C01.js?v=fcad610ce4";
import e4 from "./CLF-C02.js?v=6aba33ed2b";
import e5 from "./DEA-C01.js?v=abc4aac865";
import e6 from "./DOP-C02.js?v=aef6eab684";
import e7 from "./DVA-C03.js?v=93d3f1684a";
import e8 from "./MLA-C02.js?v=07e746548a";
import e9 from "./SAA-C03.js?v=d6fb716118";
import e10 from "./SAP-C03.js?v=53700fb7e5";
import e11 from "./SCS-C03.js?v=336f62a009";
import e12 from "./SOA-C03.js?v=92cb9ff63d";
export { default as expertRaw } from "./expert.js?v=906b56eaa4";
export const RAW = [e0, e1, e2, e3, e4, e5, e6, e7, e8, e9, e10, e11, e12];
/** 解説 { 問題id: 解説 }。上級チャレンジは { 問題id: [解説, 選択肢ごとの理由] } */
export const loadExp = () => Promise.all([
  import("./AIB-C01.exp.js?v=5d8c3e4a68"),
  import("./AIF-C01.exp.js?v=50789354fe"),
  import("./AIP-C01.exp.js?v=deef61ee53"),
  import("./ANS-C01.exp.js?v=32a990ccbb"),
  import("./CLF-C02.exp.js?v=0a61bede7b"),
  import("./DEA-C01.exp.js?v=c1798ad4e4"),
  import("./DOP-C02.exp.js?v=1c7609aa09"),
  import("./DVA-C03.exp.js?v=3b62aefa23"),
  import("./MLA-C02.exp.js?v=7d3c159193"),
  import("./SAA-C03.exp.js?v=59a009559e"),
  import("./SAP-C03.exp.js?v=6f81ff9980"),
  import("./SCS-C03.exp.js?v=5e1a401af2"),
  import("./SOA-C03.exp.js?v=1ddcd0b302"),
]).then((m) => Object.assign({}, ...m.map((x) => x.default)));
export const loadExpertExp = () => import("./expert.exp.js?v=d0c8260e80").then((m) => m.default);
