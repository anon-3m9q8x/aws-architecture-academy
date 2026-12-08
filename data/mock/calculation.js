// Exercise-specific numerical data are hypothetical; costs and capacities are NOT AWS prices/quotas.
// Each set changes input and correct outcome. No original-bank prompts are used.
const pick=(i,a)=>a[(i-1)%a.length];
const distinct=(a)=>[...new Set(a)];
function q(domain,topic,prompt,answer,alternatives,reason,src){
 const options=distinct([String(answer),...alternatives.map(String)]).slice(0,4);
 if(options.length!==4)throw Error(topic+" insufficient numerical alternatives");
 return {domain,topic,prompt,choices:options.map((text,i)=>({text,correct:i===0,explanation:i===0?reason:"提示された数値・条件で計算または評価すると一致しないため。",marks:[]})),selectCount:1,explanation:reason,src};
}
export function calculated(code,k){
 const f=code.split("-")[0],list=[];
 if(f==="SAP"){
  const a=pick(k,[36,28,52,45,64]), b=pick(k,[24,42,18,36,21]),unit=pick(k,[3,4,2,5,3]),net=pick(k,[17,11,28,20,18]);
  const x=a*unit+net+2*18,y=b*unit+net+30+2*9;
  list.push(q(3,"可用性制約下の費用比較",`DR要件により2系統の待機系が必須。分析処理の候補Aは月${a}時間、処理単価${unit}、待機系1系統18単位。候補Bは月${b}時間、同じ単価、共有の固定費30単位、待機系1系統9単位。両候補で転送費${net}単位が発生し、処理費は稼働系のみ。性能とRTOは同一。待機系を2つ維持する最安の構成と月額は？`,x<=y?`A：${x}`:`B：${y}`,[`A：${x-18}`,`B：${y-9}`,x<=y?`B：${y}`:`A：${x}`],`A=${a}×${unit}+${net}+36=${x}、B=${b}×${unit}+${net}+30+18=${y}。2系統の待機費用を省略しない。`,"wellarchitected/latest/cost-optimization-pillar/welcome.html"));
  const r=pick(k,[14,22,18,34,28]), restore=pick(k,[19,28,35,10,16]), validate=pick(k,[12,8,12,16,21]),rto=pick(k,[47,45,70,52,69]), network=pick(k,[35,19,42,28,26]), lag=pick(k,[2,8,3,6,4]),rpo=5;
  const total=Math.max(r+restore,network)+validate, ok=total<=rto&&lag<=rpo;
  list.push(q(4,"並列復旧のクリティカルパスとRPO",`DR訓練で環境作成${r}分→DB復元${restore}分の順に実施。同時にネットワーク/DNS準備${network}分を別班が行う。両方完了後に整合性検証・切替${validate}分。障害時の最終復元点は障害発生${lag}分前。契約RTO ${rto}分・RPO ${rpo}分。復旧時間と両目標の評価を選べ。`,`${total}分・${ok?"両目標達成":"いずれか未達"}`,[`${total}分・${ok?"いずれか未達":"両目標達成"}`,`${r+restore+network+validate}分・両目標達成`,`${Math.max(r+restore,network)}分・両目標達成`],`両班の合流時刻はmax(${r}+${restore},${network})、さらに検証${validate}分で${total}分。RPOは${lag}分で評価。両方を満たす必要がある。`,"wellarchitected/latest/reliability-pillar/plan-for-disaster-recovery-dr.html"));

 }
 if(f==="DOP"){
  const old=pick(k,[900,800,950,750,600]), next=1000-old, oe=pick(k,[9,16,19,15,6]), ne=pick(k,[12,20,8,25,12]),limit=pick(k,[3,5,6,8,4]);
  const nr=100*ne/next, all=100*(oe+ne)/1000;
  list.push(q(1,"カナリアの版別エラー率",`CodeDeployの段階切替中、旧版は${old}リクエスト中${oe}エラー、新版は${next}リクエスト中${ne}エラー。本番ゲートは新版エラー率が${limit}%を超えたらrollback。全体エラー率でなく新版を使う条件で、どの評価が正しいか。`,`新版${nr.toFixed(2)}%・${nr>limit?"rollback":"継続"}`,[`新版${all.toFixed(2)}%・${all>limit?"rollback":"継続"}`,`新版${(oe/old*100).toFixed(2)}%・${oe/old*100>limit?"rollback":"継続"}`,`新版${nr.toFixed(2)}%・${nr>limit?"継続":"rollback"}`],`新版の分子${ne}と分母${next}から${nr.toFixed(2)}%。全体${all.toFixed(2)}%とは異なる。ゲートを新版に適用する。`,"codedeploy/latest/userguide/deployments-rollback-and-redeploy.html"));
  const backlog=pick(k,[7200,6300,8400,9600,5400]),arrival=pick(k,[80,70,100,120,40]),per=pick(k,[12,15,14,16,10]),duration=pick(k,[90,60,120,80,90]), n=Math.ceil((arrival+backlog/duration)/per);
  list.push(q(3,"バックログ解消と容量",`SQSに未処理${backlog}件があり、毎秒${arrival}件で新規到着。各ワーカーは毎秒${per}件を定常処理できる。これ以外のボトルネックなし、${duration}秒以内に現在のバックログを解消する最小ワーカー数はどれか。`,n,[n-1,Math.ceil(arrival/per),n+2],`必要処理率=${arrival}+${backlog}/${duration}件/秒。これを1ワーカーの${per}で割り切り上げて${n}。到着分だけの容量では滞留を解消できない。`,"autoscaling/ec2/userguide/as-using-sqs-queue.html"));
 }
 if(f==="AIP"){
  const inp=pick(k,[4800,3500,5100,6300,2400]),out=pick(k,[750,500,900,600,850]),count=pick(k,[8000,11000,7500,9000,15000]),iRate=2,oRate=9;
  const total=count*(inp*iRate+out*oRate)/1000000, input=count*inp*iRate/1000000, output=count*out*oRate/1000000;
  list.push(q(4,"トークン費用",`あるモデルの仮定料金は入力100万トークン当たり${iRate}単位、出力100万トークン当たり${oRate}単位。月${count}リクエスト、各入力${inp}・出力${out}トークン。キャッシュ・その他費用なし。月額の推論費はいくらか。`,total.toFixed(2),[input.toFixed(2),output.toFixed(2),(count*(inp+out)*iRate/1000000).toFixed(2)],`入力${input.toFixed(2)}+出力${output.toFixed(2)}=${total.toFixed(2)}単位。入力・出力で別の単価を使う。`,"bedrock/latest/userguide/monitoring.html"));
  const a=pick(k,[87,92,94,84,96]), b=pick(k,[97,94,96,92,91]), fail=pick(k,[3,1,4,0,2]), base=pick(k,[1,1,2,1,0]);
  const pass=a>=90&&b>=90&&fail<=base;
  list.push(q(5,"重大ケースの品質ゲート",`固定評価集合で新モデルの一般QA正答率${a}%、重要QA正答率${b}%、重大な誤開示${fail}件。旧版は重大誤開示${base}件。両QAが90%以上かつ重大誤開示が旧版以下の場合のみ配信可能。どの判断が要件を満たすか。`,`各基準を個別評価して${pass?"配信可":"配信不可"}`,[`各基準を個別評価して${pass?"配信不可":"配信可"}`,`平均QA正答率${((a+b)/2).toFixed(1)}%だけで判断`,`重要QA${b}%だけで判断`],`一般${a}>=90、重要${b}>=90、重大${fail}<=${base}のAND条件。重大指標を平均で相殺しない。`,"bedrock/latest/userguide/model-evaluation.html"));
 }
 if(f==="ANS"){
  const h=pick(k,[4,8,12,16,20]), b=pick(k,[2,3,6,1,5]), dst=pick(k,[1,3,5,7,9]), oct=h+dst;
  // /20 blocks must start on multiples of 16; use distinct overlapping /16, /24, /25 routes.
  const host=pick(k,[30,200,80,180,127]), best=host<128?"VPN /25":"DX /24";
  list.push(q(2,"最長一致と経路優先順位",`TGWに10.${h}.0.0/16 static、10.${h}.${b}.0/24 DX伝播、10.${h}.${b}.0/25 VPN伝播、10.${h}.${b}.0/24 VPN伝播が存在する。宛先10.${h}.${b}.${host}に選ばれる経路はどれか。すべて有効である。`,best,["static /16","VPN /24",best==="VPN /25"?"DX /24":"VPN /25"],`宛先${host}は${host<128?"前半/25内なのでVPN /25":"前半/25外なので/24。同CIDRではDX伝播が通常VPN伝播より優先"}。静的経路はより長い一致を上書きしない。`,"vpc/latest/tgw/how-transit-gateways-work.html"));
  const p=pick(k,[26,27,25,28,24]), usable=2**(32-p)-5, req=pick(k,[50,27,115,13,245]),fixed=pick(k,[7,4,10,3,8]), capacity=2*(usable-fixed), fit=capacity>=req;
  list.push(q(1,"AZ喪失時のサブネット実効容量",`3AZに均等な容量のIPv4サブネット/${p}を1つずつ用意する。各サブネットでAWS予約5個に加えインフラENIが${fixed}個のプライベートIPを使用する。1AZ全損時に残る2AZでアプリ用ENI計${req}個を配置できる必要がある。アプリをAZ間で自由に再配分できる前提で、残存アプリ向けIP合計と要求の達否は？`,`${capacity}個・${fit?"達成":"未達"}`,[`${capacity}個・${fit?"未達":"達成"}`,`${3*(usable-fixed)}個・${3*(usable-fixed)>=req?"達成":"未達"}`,`${2*usable}個・${2*usable>=req?"達成":"未達"}`],`各AZは2^(32-${p})-5-${fixed}=${usable-fixed}個。喪失後は2AZのため${capacity}個。通常時3AZの容量では判断しない。`,"vpc/latest/userguide/subnet-sizing.html"));

 }
 if(f==="SCS"){
  const vars=[[true,true,false,false],[true,false,false,false],[true,true,true,false],[false,true,false,false],[true,true,false,true]], [allow,boundary,deny,scpDeny]=vars[k-1];
  const ok=allow&&boundary&&!deny&&!scpDeny;
  list.push(q(4,"IAM有効権限の論理",`メンバーアカウント内のロールによる直接S3 API操作。identity policyに当該Allowは${allow?"ある":"ない"}。permissions boundaryの当該Allowは${boundary?"ある":"ない"}。identity policyに明示Denyが${deny?"ある":"ない"}。SCPには全体Allowがあるが当該明示Denyが${scpDeny?"ある":"ない"}。リソースポリシー・セッションポリシーはない。この操作は？`,ok?"許可：必要なAllowがあり明示Denyなし":"拒否：Allowの共通部分不足または明示Deny", [ok?"拒否：境界が存在するだけで拒否":"許可：identity policyのAllowだけで十分","許可：SCPが直接権限を付与","許可：明示Denyを他のAllowで上書き"],`この条件ではidentity policyと境界とSCPの共通部分が必要。明示Denyがあれば拒否される。結果は${ok?"許可":"拒否"}。`,"IAM/latest/UserGuide/reference_policies_evaluation-logic.html"));
  const source=pick(k,["vpce-a","vpce-b","vpce-a","vpce-c","vpce-a"]), tls=pick(k,[true,true,false,true,true]), owner=pick(k,[true,true,true,true,false]), pass=source==="vpce-a"&&tls&&owner;
  list.push(q(5,"S3の条件付きDeny",`S3 bucket policyは非TLSの要求とSourceVpceがvpce-a以外の要求を別々の明示Denyで拒否する。対象ロールにはGetObject Allowがあり、KMSキーポリシー・IAMのDecrypt認可は${owner?"両方満たす":"満たさない"}。SSE-KMSのオブジェクトをTLS=${tls}、SourceVpce=${source}で取得するときの結果は？`,pass?"取得成功：経路・TLS・復号認可が成立":"取得失敗：バケット拒否またはKMS認可不足",[pass?"取得失敗：SSE-KMSは常に拒否":"取得成功：GetObject Allowで十分","取得成功：TLSと経路のどちらかだけ成立すればよい","取得成功：暗号鍵の権限は独立評価されない"],`両Deny条件を避けるためTLSかつvpce-aが必要。さらにKMS認可が必要。結果は${pass?"成功":"失敗"}。`,"AmazonS3/latest/userguide/UsingKMSEncryption.html"));
 }
 return list;
}
