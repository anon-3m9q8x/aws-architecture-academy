// 自動生成: tools/build-web-data.mjs(直接編集しない)
import e0 from "./AIB-C01.js?v=922281af1f";
import e1 from "./AIF-C01.js?v=096799c091";
import e2 from "./AIP-C01.js?v=6435ada6fb";
import e3 from "./ANS-C01.js?v=8ca6916fbf";
import e4 from "./CLF-C02.js?v=8f207f8469";
import e5 from "./DEA-C01.js?v=d0478da543";
import e6 from "./DOP-C02.js?v=ecc4ae7e9a";
import e7 from "./DVA-C03.js?v=12db5dda1d";
import e8 from "./MLA-C02.js?v=71c3b96ab1";
import e9 from "./SAA-C03.js?v=f49aae5e23";
import e10 from "./SAP-C03.js?v=841b1b8f00";
import e11 from "./SCS-C03.js?v=fb0d34cb3d";
import e12 from "./SOA-C03.js?v=f1dd8d4d35";
export { default as expertRaw } from "./expert.js?v=2adf4ddf87";
export const RAW = [e0, e1, e2, e3, e4, e5, e6, e7, e8, e9, e10, e11, e12];
/** 解説 { 問題id: 解説 }。上級チャレンジは { 問題id: [解説, 選択肢ごとの理由] } */
export const loadExp = () => Promise.all([
  import("./AIB-C01.exp.js?v=92642cf048"),
  import("./AIF-C01.exp.js?v=e2b80fb3a1"),
  import("./AIP-C01.exp.js?v=cf06d19fb7"),
  import("./ANS-C01.exp.js?v=e6d7cb1fb0"),
  import("./CLF-C02.exp.js?v=73253b79f0"),
  import("./DEA-C01.exp.js?v=29c21411b5"),
  import("./DOP-C02.exp.js?v=ace80957bf"),
  import("./DVA-C03.exp.js?v=80b4c2dabb"),
  import("./MLA-C02.exp.js?v=ea21b1942c"),
  import("./SAA-C03.exp.js?v=0cfe64f74d"),
  import("./SAP-C03.exp.js?v=5187cd5eec"),
  import("./SCS-C03.exp.js?v=fd35a76d5f"),
  import("./SOA-C03.exp.js?v=35d8551508"),
]).then((m) => Object.assign({}, ...m.map((x) => x.default)));
export const loadExpertExp = () => import("./expert.exp.js?v=ffd81521f5").then((m) => m.default);
