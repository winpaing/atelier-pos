/* Atelier POS — Supabase auth + sync layer.
   Login required (Google or email). Signed-in owner syncs core entities
   to the pos_* tables (RLS shop-scoped); cached session/profile allow
   offline work after first login. Publishable key is public by design. */
"use strict";
const SB_URL="https://tvmfszkhdcgvqlbwptuk.supabase.co";
const SB_KEY="sb_publishable_BSHZImCwQHKZEL8I93W05w_1HDb1IK4";
let sb=null, sbUser=null, sbProfile=null, sbShop=null, sbBusy=false, sbTimer=null;
let sbInviteBlock="", sbAuthRun=null, sbAuthQueued=false;
let sbMeta={}; try{sbMeta=JSON.parse(localStorage.getItem("posSyncMeta")||"{}")}catch(e){sbMeta={}}
sbMeta.map=sbMeta.map||{};Object.defineProperty(window,"sbMeta",{get:()=>sbMeta});
const sbSaveMeta=()=>localStorage.setItem("posSyncMeta",JSON.stringify(sbMeta));
const sbUuid=()=>crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)});
const isUuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s||"");
function sbId(type,local){ if(isUuid(local))return local; const k=type+":"+local;
  if(!sbMeta.map[k]){sbMeta.map[k]=sbUuid();sbSaveMeta()} return sbMeta.map[k]; }
const SB_STATUS={New:"new",new:"new",Pending:"new",pending:"new",Cutting:"cutting",cutting:"cutting",Sewing:"sewing",sewing:"sewing","In Progress":"sewing",in_progress:"sewing",Fitting:"fitting",fitting:"fitting",Alteration:"alteration",alteration:"alteration",QC:"qc",qc:"qc",Ready:"ready",ready:"ready",Delivered:"delivered",delivered:"delivered",Done:"delivered",done:"delivered","On Hold":"on_hold",on_hold:"on_hold",Hold:"on_hold",Rework:"rework",rework:"rework",Cancelled:"cancelled",cancelled:"cancelled",Canceled:"cancelled"};
const SB_STATUS_REV=Object.fromEntries(Object.entries(SB_STATUS).map(([k,v])=>[v,k]));
const SB_METHOD={Cash:"cash",cash:"cash",PromptPay:"promptpay",promptpay:"promptpay","Bank Transfer":"bank_transfer",bank_transfer:"bank_transfer",Transfer:"bank_transfer",Card:"card",card:"card",Other:"other",other:"other"};
const SB_METHOD_REV={cash:"Cash",promptpay:"PromptPay",bank_transfer:"Bank Transfer",card:"Card",other:"Cash"};
const SB_MEAS=[["shoulder","shoulder"],["bust","bust"],["waist","waist"],["hip","hip"],["armhole","armhole"],["sleeve","sleeve_length"],["wrist","wrist"],["bodyLength","body_length"],["dressLength","dress_length"],["neck","neck"],["backWidth","back_width"]];
const num=v=>{const n=Number(v);return isFinite(n)?n:0};
const dateOrNull=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||"")?d:null;
const nn=v=>Math.min(9999999999,Math.max(0,num(v)));
const tsOrNow=v=>{const d=v?new Date(v):null;return d&&isFinite(d)?d.toISOString():new Date().toISOString()};
let sbPushErrors=[];
function sbErrShort(table,error){
 const m=String((error&&error.message)||error||"sync error");
 if(/fabric_source|pos_order_garments_check/i.test(m))return table+": ပိတ်စ record မရှိ";
 if(/duplicate key|unique/i.test(m))return table+": နံပါတ် ထပ်နေတယ်";
 if(/foreign key/i.test(m))return table+": ဆက်စပ် data မရှိ";
 if(/jwt expired|token.*expired|PGRST301/i.test(m)||(error&&error.code==="PGRST301"))
   return "Session ကုန်ပြီ — ပြန် sign in ဝင်ပါ";
 if(/row-level security|permission|policy/i.test(m)||(error&&error.code==="42501"))
   return table+": ခွင့်မပြုပါ (RLS)";
 if(/check constraint/i.test(m))return table+": data မမှန်ပါ";
 if(/Failed to fetch|NetworkError|network/i.test(m))return "Internet မရ";
 return table+(error&&error.code?" "+error.code:"")+": "+m.slice(0,90);
}
function sbCollect(table,error,id){if(error)sbPushErrors.push({table,
  code:(error&&error.code)||"",message:String((error&&error.message)||error).slice(0,300),
  details:String((error&&error.details)||"").slice(0,300),
  hint:String((error&&error.hint)||"").slice(0,200),
  short:sbErrShort(table,error),id:id||""})}
async function sbStep(table,fn){try{await fn()}catch(e){sbCollect(table,e)}}
/* --- v70 cross-check hardening (Claude+Gemini reviews) --- */
const SB_COLUMNS={
 pos_shops:"id name slug currency timezone phone address line_id promptpay_id promptpay_name tax_id vat_enabled vat_rate receipt_footer settings is_active".split(" "),
 pos_customers:"id shop_id name phone line_id email address note vip_level pdpa_consent_at pdpa_consent_method created_by".split(" "),
 pos_measurements:"id shop_id customer_id measured_at unit shoulder bust waist hip armhole sleeve_length wrist body_length dress_length neck back_width note created_by".split(" "),
 pos_products:"id shop_id sku name category description base_price cost_price photo_path low_stock_threshold is_active".split(" "),
 pos_product_variants:"id shop_id product_id size color sku barcode price_override cost_override stock_qty low_stock_threshold is_active".split(" "),
 pos_fabrics:"id shop_id sku name fabric_type color stock_meters cost_per_meter price_per_meter supplier low_stock_meters photo_path is_active".split(" "),
 pos_stock_moves:"id shop_id variant_id fabric_id qty_change qty_before qty_after reason ref_type ref_id note created_by".split(" "),
 pos_orders:"id shop_id order_no client_txn_id customer_id measurement_id measurement_snapshot production_status payment_status quotation_total quotation_approved_at subtotal discount_amount total_amount deposit_due amount_paid fitting_date delivery_date note created_by".split(" "),
 pos_order_garments:"id shop_id order_id sort_order garment_type description design_spec status fabric_source fabric_id fabric_meters customer_fabric_received_meters customer_fabric_returned_meters tailoring_fee fabric_charge accessories_charge material_cost labour_cost alteration_history qc_checklist".split(" "),
 pos_cash_sessions:"id shop_id status opened_by opened_at opening_cash closed_by closed_at expected_cash counted_cash note".split(" "),
 pos_sales:"id shop_id sale_no client_txn_id customer_id cashier_id cash_session_id status subtotal discount_amount vat_amount total_amount payment_method sold_at note".split(" "),
 pos_sale_items:"id shop_id sale_id product_id variant_id name_snapshot size_snapshot color_snapshot qty unit_price unit_cost discount_amount".split(" "),
 pos_payments:"id shop_id client_txn_id order_id sale_id cash_session_id amount method status bank_ref note received_by verified_by verified_at paid_at".split(" "),
 pos_refunds:"id shop_id client_txn_id order_id sale_id payment_id amount method reason status restock requested_by approved_by approved_at processed_by processed_at note".split(" "),
 pos_audit_log:"id shop_id actor_staff_id actor_auth_user_id action table_name record_id old_values new_values reason created_at".split(" ")};
/* UUID-validate ONLY real PK/FK columns (schema audit). Text identity
   fields line_id/promptpay_id/tax_id/client_txn_id/sku/barcode/bank_ref
   are NOT UUIDs — validating them quarantined every customer with a
   LINE ID (v70 bug: "pos_customers BADFK: line_id not UUID/null"). */
const SB_UUID_FIELDS=new Set(("id shop_id customer_id measurement_id product_id variant_id fabric_id garment_id order_id sale_id payment_id cash_session_id cashier_id staff_id tailor_id assigned_tailor_id actor_staff_id actor_auth_user_id auth_user_id record_id ref_id created_by opened_by closed_by received_by verified_by requested_by approved_by processed_by invited_by qc_checked_by voided_by uploaded_by").split(" "));
const SB_TEXT_ID_FIELDS=new Set(["line_id","promptpay_id","tax_id","national_id","facebook_id","external_id","client_txn_id"]);
/* Quarantine repair migration: old quarantine entries must be
   revalidated against the CURRENT validator on load + every push, or
   a fixed bug (v70 line_id BADFK) blocks records forever on the phone.
   Bump SB_REPAIR_VERSION whenever validation/repair rules change. */
const SB_REPAIR_VERSION=77;
function sbBadFkField(row){
  for(const[k,v]of Object.entries(row||{}))
    if(SB_UUID_FIELDS.has(k)&&v!=null&&!isUuid(v))return k;
  return null;
}
const sbStaleSyncError=(table,code,msg)=>
  code==="BLOCKED"||
  (code==="BADFK"&&[...SB_TEXT_ID_FIELDS].some(f=>String(msg||"").startsWith(f+" ")))||
  (table==="pos_payments"&&(code==="23505"||/client_txn_id/.test(String(msg||""))))||
  (table==="pos_orders"&&(code==="23505"||/order_no/.test(String(msg||""))));
function sbRevalidateQuarantine(){
  let changed=false;
  if(Array.isArray(sbMeta.quarantine)&&sbMeta.quarantine.length){
    const before=sbMeta.quarantine.length;
    sbMeta.quarantine=sbMeta.quarantine.filter(q=>{
      const code=q.error&&q.error.code,msg=String((q.error&&q.error.message)||"");
      if(sbStaleSyncError(q.table,code,msg))return false;
      /* payload passes current validator now -> requeue, don't persist */
      if(code==="BADFK"&&!sbBadFkField(q.payload))return false;
      return true});
    if(sbMeta.quarantine.length!==before)changed=true;
  }
  if(Array.isArray(sbMeta.failed)&&sbMeta.failed.length){
    const before=sbMeta.failed.length;
    sbMeta.failed=sbMeta.failed.filter(f=>!sbStaleSyncError(f.table,f.code,f.message));
    if(sbMeta.failed.length!==before)changed=true;
    if(changed&&!sbMeta.failed.length&&sbMeta.lastError){
      sbMeta.lastError="";sbMeta.pending=true; /* retry with fixed rules */
    }
  }
  if(sbMeta.repairVersion!==SB_REPAIR_VERSION){
    sbMeta.repairVersion=SB_REPAIR_VERSION;changed=true;
    if(sbMeta.lastError)sbMeta.pending=true;
  }
  if(changed)sbSaveMeta();
}
function sbRequeueTextIdQuarantine(){sbRevalidateQuarantine()}
sbRevalidateQuarantine();
let sbFailed={},sbBadOrders=new Set(),sbBadSales=new Set();
function sbCleanRow(table,row){
  const cols=SB_COLUMNS[table]; if(!cols)return{...row};
  const o={}; for(const k of cols)if(k in row)o[k]=row[k]; return o;
}
function sbQuarantine(table,row,error,blockedBy){
  sbMeta.quarantine=Array.isArray(sbMeta.quarantine)?sbMeta.quarantine:[];
  const id=(row&&row.id)||"";
  const payload={}; for(const[k,v]of Object.entries(row||{}))
    payload[k]=(typeof v==="string"&&v.length>2000)?v.slice(0,2000)+"…[truncated]":v;
  const entry={key:table+":"+(id||JSON.stringify(payload).slice(0,80)),table,id,
    payload,blocked_by_parent:blockedBy||null,
    error:{code:(error&&error.code)||"",message:String((error&&error.message)||error||"").slice(0,300),
      details:String((error&&error.details)||"").slice(0,300),
      hint:String((error&&error.hint)||"").slice(0,200),
      constraint:String((error&&error.constraint)||"").slice(0,120)},
    at:new Date().toISOString()};
  const ix=sbMeta.quarantine.findIndex(q=>q.key===entry.key);
  entry.attempts=(ix>=0?(sbMeta.quarantine[ix].attempts||0):0)+1;
  if(ix>=0)sbMeta.quarantine[ix]=entry;else sbMeta.quarantine.push(entry);
  sbMeta.quarantine=sbMeta.quarantine.slice(-200); sbSaveMeta();
  sbOutbox(table,row,blockedBy?"blocked_by_parent":
    (error&&error.code==="AMBIGUOUS"?"needs_review":"quarantined"),error);
  (sbFailed[table]=sbFailed[table]||new Set()).add(id);
}
function sbClearQuarantine(table,ids){
  if(!Array.isArray(sbMeta.quarantine)||!ids.length)return;
  const set=new Set(ids.map(String));
  const before=sbMeta.quarantine.length;
  sbMeta.quarantine=sbMeta.quarantine.filter(q=>!(q.table===table&&set.has(String(q.id))));
  if(sbMeta.quarantine.length!==before)sbSaveMeta();
}
/* UPDATE with RETURNING: RLS can silently match 0 rows — that is failure */
async function sbUpdateChecked(table,values,build,id){
  try{
    const {data,error}=await build(sb.from(table).update(sbCleanRow(table,values))).select("id");
    if(error){sbCollect(table,error,id);sbQuarantine(table,{id:id||"",...values},error);return false}
    if(!data||!data.length){
      const e={code:"0ROWS",message:"update matched 0 rows (RLS or missing row)"};
      sbCollect(table,e,id);sbQuarantine(table,{id:id||"",...values},e);return false}
    sbClearQuarantine(table,data.map(r=>r.id));
    data.forEach(r=>sbOutbox(table,{id:r.id,...values},"synced")); return true;
  }catch(e){sbCollect(table,e,id);sbQuarantine(table,{id:id||"",...values},e);return false}
}
function sbParseJson(v){
  let x=v;
  for(let i=0;i<2&&typeof x==="string";i++){try{x=JSON.parse(x)}catch(e){return null}}
  return x&&typeof x==="object"?x:null;
}
const sbEntryTime=e=>Date.parse(e&&(e.updatedAt||e.at||e.createdAt||e.date))||0;
function sbMergeEntries(local,cloud){
  const m=new Map();
  const put=e=>{if(!e||typeof e!=="object")return;
    const k=e.id||JSON.stringify(e);
    if(!m.has(k)){m.set(k,e);return}
    const cur=m.get(k);
    if(JSON.stringify(cur)===JSON.stringify(e))return;
    const tc=sbEntryTime(cur),te=sbEntryTime(e);
    if(te>tc){m.set(k,e);return}
    if(te<tc)return;
    const term=x=>["done","expired","released","cancelled","converted"].includes(x.status)?1:0;
    if(term(e)>term(cur))m.set(k,e);
    else if(term(e)===term(cur)&&(e._v||0)>(cur._v||0))m.set(k,e);
  };
  (cloud||[]).forEach(put); (local||[]).forEach(put);
  return[...m.values()];
}
const sbMoneyBad=v=>v!=null&&v!==""&&!isFinite(Number(String(v).replace(/,/g,"")));
/* durable per-record outbox: pending/syncing/synced/retry_wait/
   blocked_by_parent/quarantined/needs_review. Synced only for the exact
   payload hash acknowledged; an edit during upload changes the hash on
   next push and stays dirty. */
const sbHash=v=>{const t=JSON.stringify(v);let h=5381;
  for(let i=0;i<t.length;i++)h=((h<<5)+h+t.charCodeAt(i))>>>0;return h.toString(36)};
function sbOutbox(table,row,state,error){
  if(!row||!row.id)return;
  sbMeta.outbox=sbMeta.outbox&&typeof sbMeta.outbox==="object"?sbMeta.outbox:{};
  const k=table+":"+row.id,cur=sbMeta.outbox[k]||{};
  sbMeta.outbox[k]={state,hash:sbHash(row),
    attempts:(cur.attempts||0)+(state==="syncing"?1:0),
    error:error?{code:error.code||"",message:String(error.message||error).slice(0,200),
      details:String(error.details||"").slice(0,200),
      hint:String(error.hint||"").slice(0,120)}:null,
    at:new Date().toISOString()};
  const keys=Object.keys(sbMeta.outbox);
  if(keys.length>2000)keys.slice(0,keys.length-2000)
    .forEach(x=>{if(sbMeta.outbox[x].state==="synced")delete sbMeta.outbox[x]});
  sbSaveMeta();
}
const sbSystemic=e=>{const c=String((e&&e.code)||"");
  return ["PGRST204","PGRST301","42P01","42501","401","403"].includes(c)||
    /jwt expired|failed to fetch|networkerror|schema cache|does not exist/i
      .test(String((e&&e.message)||e||""))};
let sbPushLock=false;

const sbClamp=(v,max)=>Math.min(max,Math.max(0,num(v)));
function sbStripPhotos(v){if(Array.isArray(v))return v.map(sbStripPhotos);
  if(v&&typeof v==="object"){const o={};for(const[k,x]of Object.entries(v)){
    if(/photo|image|dataurl/i.test(k)&&typeof x==="string"&&x.length>500)continue;
    o[k]=sbStripPhotos(x)}return o}return v}
/* Auto-repair poison records before push: duplicate numbers/ids/txn ids,
   missing names/ids, out-of-range numerics, invalid dates. Never deletes
   shop data; renumbers only later duplicates. */
function sbSanitize(){
  const _before=JSON.stringify(db);
  sbBadOrders=new Set();sbBadSales=new Set();
  ["products","fabrics","customers","orders","sales","refunds","refundRequests",
   "cashSessions","stockMoves","audit","deletedItems","fittings","tryons","reservations"]
   .forEach(k=>{if(!Array.isArray(db[k]))db[k]=[]});
  const seenId=new Set();
  const fixId=o=>{if(!o.id||seenId.has(o.id))o.id=uid();seenId.add(o.id)};
  db.customers.forEach(c=>{fixId(c);c.name=String(c.name||"").trim()||"Customer";
    c.measurements=Array.isArray(c.measurements)?c.measurements:[];
    c.measurements.forEach(m=>{fixId(m);if(!dateOrNull(m.date))m.date=today()})});
  db.products.forEach(x=>{fixId(x);
    if(sbMoneyBad(x.price)||sbMoneyBad(x.cost))
      sbQuarantine("pos_products",{id:sbId("product",x.id),name:x.name,price:x.price,cost:x.cost},
        {code:"AMBIGUOUS",message:"product price/cost ambiguous — not zeroed"});
    x.name=String(x.name||"").trim()||"Item";
    x.variants=Array.isArray(x.variants)?x.variants:[]});
  db.fabrics.forEach(x=>{fixId(x);
    if(sbMoneyBad(x.meters)||sbMoneyBad(x.costPerMeter))
      sbQuarantine("pos_fabrics",{id:sbId("fabric",x.id),name:x.name,meters:x.meters},
        {code:"AMBIGUOUS",message:"fabric meters/cost ambiguous — not zeroed"});
    x.name=String(x.name||"").trim()||"Fabric"});
  const custIds=new Set(db.customers.map(c=>c.id));
  db.orders.forEach(o=>{fixId(o);
    if(!o.customerId||!custIds.has(o.customerId)){
      const c={id:o.customerId||uid(),name:"Customer",phone:"",measurements:[]};
      o.customerId=c.id;db.customers.push(c);custIds.add(c.id)}
    o.garments=Array.isArray(o.garments)&&o.garments.length?o.garments:[{type:"Garment",fee:0}];
    o.garments.forEach(g=>{fixId(g);g.type=String(g.type||"").trim()||"Garment"});
    o.payments=Array.isArray(o.payments)?o.payments:[];
    o.payments.forEach(x=>{fixId(x);if(!dateOrNull(x.date))x.date=today()});
    if(sbMoneyBad(o.total)||sbMoneyBad(o.discount)||sbMoneyBad(o.paid)||
       (o.status&&!SB_STATUS[o.status])||
       o.garments.some(g=>sbMoneyBad(g.fee)||sbMoneyBad(g.fabricCharge))||
       (o.alterations||[]).some(a=>sbMoneyBad(a.fee))){
      sbBadOrders.add(o.id);
      sbQuarantine("pos_orders",{id:sbId("order",o.id),order_no:o.no,total:o.total,
        discount:o.discount,paid:o.paid,status:o.status},
        {code:"AMBIGUOUS",message:"discount/alteration/total numeric or status ambiguous — not zeroed"});
    }
    o.total=sbClamp(o.total,9999999999);o.discount=sbClamp(o.discount,9999999999);
    o.subtotal=sbClamp(o.subtotal||o.total+o.discount,9999999999);
    if(o.discount>o.subtotal+o.total)o.discount=o.subtotal;
    o.paid=sbClamp(o.paid,9999999999)});
  db.sales.forEach(x=>{fixId(x);
    if(sbMoneyBad(x.total)||sbMoneyBad(x.discount)||
       (x.status&&!["completed","voided","refunded","partially_refunded","Completed","Voided"].includes(x.status))){
      sbBadSales.add(x.id);
      sbQuarantine("pos_sales",{id:sbId("sale",x.id),sale_no:x.no,total:x.total,discount:x.discount},
        {code:"AMBIGUOUS",message:"sale discount/total numeric ambiguous — not zeroed"});
    }
    x.items=Array.isArray(x.items)?x.items:[];
    x.items.forEach(i=>{i.name=String(i.name||"").trim()||"Item";
      i.qty=Math.max(1,Math.round(num(i.qty)))});});
  db.refunds.forEach(fixId);db.refundRequests.forEach(fixId);
  db.cashSessions.forEach(fixId);db.stockMoves.forEach(fixId);db.audit.forEach(fixId);
  /* duplicate human numbers / txn ids: keep first, renumber the rest */
  const renumber=(arr,prefix,counterKey)=>{
    const seen=new Set();let mx=0;
    arr.forEach(x=>{const n=parseInt(String(x.no||"").replace(prefix,""))||0;mx=Math.max(mx,n)});
    arr.forEach(x=>{if(!x.no||seen.has(x.no)){mx++;x.no=prefix+mx}seen.add(x.no)});
    if(counterKey)db.counters[counterKey]=Math.max(db.counters[counterKey]||0,mx)};
  db.counters=db.counters||{sale:2000,order:1000};
  renumber(db.orders,"ORD-","order");renumber(db.sales,"R-","sale");
  const seenTxn=new Set();
  [...db.orders,...db.sales,...db.refunds].forEach(x=>{
    if(x.clientTxnId&&seenTxn.has(x.clientTxnId))x.clientTxnId=x.clientTxnId+"-"+uid();
    if(x.clientTxnId)seenTxn.add(x.clientTxnId)});
  db.orders.forEach(o=>o.payments.forEach(x=>{
    if(x.clientTxnId&&seenTxn.has(x.clientTxnId))x.clientTxnId=x.clientTxnId+"-"+uid();
    if(x.clientTxnId)seenTxn.add(x.clientTxnId)}));
  /* sanitize mutations persist immediately but do NOT bump localRev:
     they are part of this sync, not a user edit during pull */
  const changed=JSON.stringify(db)!==_before;
  if(changed)try{localStorage.setItem("posFashionV1",JSON.stringify(db))}catch(e){}
  return changed;
}
/* ---- custody / revisions / refund-request cloud mapping (no migration) ----
   Custody: customer_fabric_received/returned_meters columns (tailor view
   includes them, no money) + required/used/note in design_spec._custody.
   Revisions: append-only pos_audit_log rows action=ORDER_REVISION
   (member insert, owner-only read — totals never leak to tailor view).
   Refund requests: pos_refunds pending rows (cashier insert own pending,
   owner updates to completed/rejected); condition/by/at in note JSON. */
function sbCustodySpec(g,fabricValid){
  const spec={...(g.spec||{})}; delete spec._custody; delete spec._shopFabric;
  /* Shop fabric priced by qty but no stock fabric record selected:
     DB check requires fabric_id when fabric_meters>0, so keep qty/price
     in design_spec and push fabric_meters=0 (see garment mapping). */
  if(g.fabricSource==="shop"&&!fabricValid)spec._shopFabric={
    meters:nn(g.fabricMeters),price:nn(g.fabricPrice),charge:nn(g.fabricCharge)};
  if(g.fabricSource==="customer"&&g.custody)spec._custody={
    receivedM:nn(g.custody.receivedM),requiredM:num(g.custody.requiredM),
    usedM:num(g.custody.usedM),returnedM:nn(g.custody.returnedM),
    note:g.custody.note||""};
  return spec;
}
function sbCustodyFromRow(row,old){
  const c=row.design_spec&&row.design_spec._custody;
  if(row.fabric_source!=="customer"&&!c&&row.customer_fabric_received_meters==null)
    return old||null;
  if(!c&&row.customer_fabric_received_meters==null&&old)return old;
  return{receivedM:num(row.customer_fabric_received_meters!=null?
      row.customer_fabric_received_meters:c&&c.receivedM),
    requiredM:num(c&&c.requiredM),usedM:num(c&&c.usedM),
    returnedM:num(row.customer_fabric_returned_meters!=null?
      row.customer_fabric_returned_meters:c&&c.returnedM),
    note:(c&&c.note)||""};
}
const sbRevKey=r=>[r.at||"",r.by||"",r.note||""].join("|");
function sbMergeRevisions(a,b){
  const m=new Map();
  [...(a||[]),...(b||[])].forEach(r=>{if(r&&r.note)m.set(sbRevKey(r),r)});
  return[...m.values()].sort((x,y)=>String(x.at)<String(y.at)?-1:1);
}
function sbRevisionAuditRows(orders,shop,staff,authUid){
  const rows=[];
  (orders||[]).forEach(o=>(o.revisions||[]).forEach(r=>rows.push({
    id:sbId("revision",o.id+"|"+sbRevKey(r)),shop_id:shop,
    actor_staff_id:staff,actor_auth_user_id:authUid,
    action:"ORDER_REVISION",table_name:"pos_orders",record_id:sbId("order",o.id),
    new_values:{at:r.at||null,by:r.by||"",note:r.note||"",
      oldTotal:r.oldTotal!=null?num(r.oldTotal):null,
      newTotal:r.newTotal!=null?num(r.newTotal):null,orderNo:o.no||""},
    reason:r.note||null,created_at:tsOrNow(r.at)})));
  return rows;
}
function sbRefundNote(r){return JSON.stringify({_req:1,condition:r.condition||"good",
  by:r.by||"",at:r.at||null,refNo:r.refNo||"",
  decidedBy:r.decidedBy||"",decidedAt:r.decidedAt||null})}
function sbParseRefundNote(note){
  try{const j=JSON.parse(note||"");return j&&j._req?j:null}catch(e){return null}}
function sbRefundRequestRow(r,shop,staff,sales,orders){
  const sale=(sales||[]).find(s=>s.id===r.saleId||s.no===r.refNo);
  const ord=!sale&&(orders||[]).find(o=>o.id===r.saleId||o.no===r.refNo);
  if((!sale&&!ord)||!(num(r.amount)>0))return null;
  return{id:sbId("refund",r.id),shop_id:shop,client_txn_id:"req-"+r.id,
    order_id:ord?sbId("order",ord.id):null,sale_id:sale?sbId("sale",sale.id):null,
    amount:num(r.amount),method:SB_METHOD[r.method]||"cash",
    reason:r.reason||"refund",status:"pending",
    restock:r.condition==="good",requested_by:staff,note:sbRefundNote(r),
    created_at:tsOrNow(r.at)};
}
function sbRefundRequestFromRow(row,sales,orders){
  const meta=sbParseRefundNote(row.note)||{};
  const sale=(sales||[]).find(s=>s.id===row.sale_id);
  const ord=(orders||[]).find(o=>o.id===row.order_id);
  return{id:row.id,saleId:row.sale_id||row.order_id,
    refNo:meta.refNo||(sale?sale.sale_no:ord?ord.order_no:""),
    amount:num(row.amount),method:SB_METHOD_REV[row.method]||"Cash",
    reason:row.reason,condition:meta.condition||(row.restock?"good":"none"),
    status:row.status==="completed"?"approved":row.status,
    by:meta.by||"",at:meta.at||row.created_at,
    decidedBy:meta.decidedBy||"",decidedAt:meta.decidedAt||row.approved_at||null};
}

let sbInited=false;
function sbInit(){ if(sbInited)return; sbInited=true;
  if(!window.supabase){sbGate("Supabase library တင်မရပါ — refresh လုပ်ပါ");sbRenderBox();return}
  sb=window.supabase.createClient(SB_URL,SB_KEY);
  sb.auth.onAuthStateChange((_e,session)=>{sbUser=session?session.user:null;sbAfterAuth()});
  sb.auth.getSession().then(({data})=>{sbUser=data.session?data.session.user:null;sbAfterAuth()});
  window.addEventListener("online",()=>{if(sbMeta.pending)sbSync(false)});
  document.addEventListener("visibilitychange",()=>{
    if(sbMeta.pending&&(document.hidden||document.visibilityState==="visible"))sbSync(false)});
  setInterval(()=>{if(sbMeta.pending&&!sbBusy&&navigator.onLine&&Date.now()>=(sbMeta.nextRetry||0))sbSync(false)},30000);
  /* hook save(): queue a debounced push after any local change */
  const prevSave=save;
  save=function(){prevSave(); if(sbUser&&sbProfile&&sbMeta.initializedShopId===sbProfile.shop_id){
    sbMeta.pending=true;sbMeta.lastError="";sbSaveMeta();clearTimeout(sbTimer);sbTimer=setTimeout(()=>sbSync(false),1200);sbRenderBox();}};
}

const GOOGLE_SVG='<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>';
let sbAuthBusy="", sbAuthNotice="";
const EYE_SVG='<svg class="duo" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" opacity=".20" stroke="none"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/></g><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></g></svg>';
function sbLangBar(){
  const cur=(typeof lang!=="undefined"&&lang)||"my";
  return `<div class="loginlang" role="group" aria-label="Language">${[["my","မြန်မာ"],["th","ไทย"],["en","EN"]].map(([v,t])=>
   `<button type="button" class="${cur===v?"sel":""}" aria-pressed="${cur===v}" onclick="sbSetLang('${v}')">${t}</button>`).join("")}</div>`;
}
function sbSetLang(l){ if(typeof setLang==="function")setLang(l); sbGate(); }
function sbTogglePw(btn){
  const inp=btn.parentElement.querySelector("input"); if(!inp)return;
  const show=inp.type==="password"; inp.type=show?"text":"password";
  btn.setAttribute("aria-pressed",show); btn.classList.toggle("on",show);
  btn.setAttribute("aria-label",show?"Password ဖျောက်ရန်":"Password ပြရန်"); inp.focus();
}
function sbGate(err){
  const root=document.getElementById("loginroot"); if(!root)return;
  if(sbUser&&sbProfile){document.body.classList.add("authed");root.innerHTML="";return}
  document.body.classList.remove("authed");
  const busy=!!sbAuthBusy;
  const hero=`<section class="loginhero"><div class="loginbrand"><div class="heromark">A</div><div><div class="herologo">Atelier<span>.</span></div><div class="herosub">Fashion Studio POS</div></div></div>${sbLangBar()}</section>`;
  const notice=sbAuthNotice?`<div class="loginnotice" role="status">${esc(sbAuthNotice)}</div>`:"";
  const errBox=err?`<div class="loginerr" role="alert">${esc(err)}</div>`:"";
  if(sbUser&&!sbProfile&&sbInviteBlock){
    root.innerHTML=`<div class="loginshell">${hero}<section class="loginpanel"><div class="inner">
     <h1>ဝန်ထမ်း ဖိတ်စာ</h1><div class="sub">${esc(sbUser.email||"")}</div>
     <div class="loginerr" role="alert">${esc(sbInviteBlock)}</div>
     <p class="sub" style="margin-top:10px">ဆိုင် အသစ် မဖွင့်ပါနဲ့ — ဖိတ်ထားတဲ့ ဆိုင်ထဲ ဝင်ဖို့ ပြန်ကြိုးစားပါ။ မရသေးရင် Owner ကို ဒီ error ပြပါ။</p>
     <button class="btn gold" ${busy?"disabled aria-busy=true":""} onclick="sbRetryClaim()">${busy?"စစ်ဆေးနေတယ်…":"ပြန်ကြိုးစားမယ်"}</button>
     <button class="btn ghost" style="margin-top:12px" ${busy?"disabled":""} onclick="sbSignOut()">ထွက်မယ်</button></div></section></div>`;
    return}
  if(sbUser&&!sbProfile){
    root.innerHTML=`<div class="loginshell">${hero}<section class="loginpanel"><div class="inner">
     <h1>ဆိုင်</h1><div class="sub">${esc(sbUser.email||"")}</div>
     ${errBox}${notice}
     <form onsubmit="return sbBootstrap(event)" aria-busy="${busy}">
      <div class="lfield"><label for="sb-shop">ဆိုင်နာမည်</label><input id="sb-shop" name="shop" value="${esc((db.settings&&db.settings.shopName)||"Atelier Fashion Studio")}" required ${busy?"disabled":""}></div>
      <div class="lfield"><label for="sb-name">သင့်နာမည်</label><input id="sb-name" name="name" value="${esc((sbUser.email||"").split("@")[0])}" required ${busy?"disabled":""}></div>
      <button class="btn gold" ${busy?"disabled aria-busy=true":""}>${busy?"စစ်ဆေးနေတယ်…":"စမယ်"}</button></form>
     <p class="sub" style="margin-top:10px">ဝန်ထမ်း ဖိတ်ထားရင် ဒီ email နဲ့ပဲ ဝင်ပါ — ဆိုင် အသစ် မဖွင့်ပါနဲ့။ မဝင်ရသေးရင် Owner ကို staff SQL run ခိုင်းပါ။</p>
     <button class="btn ghost" style="margin-top:12px" ${busy?"disabled":""} onclick="sbSignOut()">ထွက်မယ်</button></div></section></div>`;
    return}
  root.innerHTML=`<div class="loginshell">${hero}<section class="loginpanel"><div class="inner">
   <h1>Sign in</h1>
   ${errBox}${notice}
   <button class="googlebtn" ${busy?"disabled aria-busy=true":""} onclick="sbGoogleAuth()">${GOOGLE_SVG}${sbAuthBusy==="google"?"စစ်ဆေးနေတယ်…":"Google Sign in"}</button>
   <div class="ordiv">Email</div>
   <form onsubmit="return sbDoAuth(event)" aria-busy="${busy}">
    <div class="lfield"><label for="sb-email">Email</label><input id="sb-email" type="email" name="email" placeholder="name@example.com" required autocomplete="email" inputmode="email" ${busy?"disabled":""}></div>
    <div class="lfield"><label for="sb-password">Password</label><div class="pwwrap"><input id="sb-password" type="password" name="password" required minlength="8" autocomplete="current-password" ${busy?"disabled":""}><button type="button" class="pweye" aria-label="Password ပြရန်" aria-pressed="false" ${busy?"disabled":""} onclick="sbTogglePw(this)">${EYE_SVG}</button></div></div>
    <div class="loginrow"><button type="button" class="forgotlink" ${busy?"disabled":""} onclick="sbForgotPw()">Password မေ့သွားလား?</button></div>
    <button class="btn gold" name="mode" value="in" ${busy?"disabled aria-busy=true":""}>${sbAuthBusy==="in"?"စစ်ဆေးနေတယ်…":"Sign in"}</button>
    <button class="btn ghost" style="margin-top:12px" name="mode" value="up" formnovalidate ${busy?"disabled":""}>${sbAuthBusy==="up"?"စစ်ဆေးနေတယ်…":"Account အသစ်"}</button>
   </form>
   <p class="loginlinks"><a href="privacy.html">Privacy Policy</a> · <a href="terms.html">Terms</a></p></div></section></div>`;
}
function sbAccount(){
  if(!sbUser)return sbGate();
  openModal(`<h2>Account</h2>
   <p style="font-size:14.5px"><b>${esc((sbProfile&&sbProfile.display_name)||"")}</b><br>
   <span style="color:var(--muted)">${esc(sbUser.email||"")}</span></p>
   <p style="font-size:13.5px;color:var(--muted);margin:10px 0">${sbStatusText()}</p>
   ${sbProfile?`<button class="btn gold" style="width:100%;margin-bottom:10px" onclick="sbSync(true);closeModal()">Sync</button>`
     :`<button class="btn gold" style="width:100%;margin-bottom:10px" onclick="closeModal();sbGate()">ဆိုင် Setup</button>`}
   <button class="btn ghost" style="width:100%" onclick="closeModal();sbSignOut()">ထွက်မယ်</button>`);
}
async function sbAfterAuth(){
  /* Serialize: onAuthStateChange + getSession both fire on load. Two
     concurrent runs race the invite claim — the loser used to finish
     last with no profile and overwrite the winner with shop setup. */
  if(sbAuthRun){sbAuthQueued=true;return sbAuthRun}
  sbAuthRun=(async()=>{do{sbAuthQueued=false;await sbAfterAuthOnce()}while(sbAuthQueued)})()
    .finally(()=>{sbAuthRun=null});
  return sbAuthRun;
}
async function sbRetryClaim(){await sbAfterAuth()}
async function sbAfterAuthOnce(){
  sbProfile=null;sbShop=null;sbInviteBlock="";
  if(sbUser&&sb){
    try{
      const loadProfile=async()=>{
        const r=await sb.from("pos_staff_profiles").select("*")
          .eq("auth_user_id",sbUser.id).eq("is_active",true)
          .order("created_at").limit(1);
        if(r.error)throw r.error;
        return r.data||[];
      };
      let data=await loadProfile();
      if(!data.length){ /* invited staff: join owner's shop */
        const cl=await sb.rpc("pos_claim_staff_invite");
        if(cl.error){
          /* Never swallow this: a failed claim + shop setup would create
             a wrong second shop. Block setup and show the real error. */
          console.error("pos_claim_staff_invite failed",cl.error);
          sbInviteBlock="ဖိတ်စာ claim မရပါ: "+cl.error.message+
            (cl.error.code?" ("+cl.error.code+")":"");
        }else{
          /* Re-query even when claim returns empty: a concurrent claim
             may have just created the profile. */
          data=await loadProfile();
          if(!data.length){
            const pend=await sb.rpc("pos_pending_staff_invite");
            if(pend.error){
              console.error("pos_pending_staff_invite failed",pend.error);
              sbInviteBlock="ဖိတ်စာ စစ်မရပါ: "+pend.error.message+
                (pend.error.code?" ("+pend.error.code+")":"")+
                " — Owner ကို staff-invites.sql run ခိုင်းပါ။";
            }else if(pend.data&&pend.data.length){
              const inv=pend.data[0];
              sbInviteBlock="ဒီ email အတွက် "+(inv.staff_role||"staff")+
                " ဖိတ်စာ ရှိတယ်၊ ဒါပေမဲ့ claim မပြီးသေးဘူး"+
                (inv.expires_at&&new Date(inv.expires_at)<new Date()
                  ?" (ဖိတ်စာ သက်တမ်းကုန်ပြီ — Owner ကို အသစ် ဖိတ်ခိုင်းပါ)":"")+"။";
            }
          }
        }
      }
      if(data&&data.length){sbProfile=data[0];sbInviteBlock="";
        const sh=await sb.from("pos_shops").select("*").eq("id",sbProfile.shop_id).single();
        if(!sh.error)sbShop=sh.data;
        localStorage.setItem("posCachedProfile",JSON.stringify({profile:sbProfile,shop:sbShop,uid:sbUser.id}));
      }else localStorage.removeItem("posCachedProfile");
    }catch(e){ /* offline: use cached profile for this user */
      console.error("sbAfterAuth failed",e);
      try{const c=JSON.parse(localStorage.getItem("posCachedProfile")||"null");
        if(c&&c.uid===sbUser.id){sbProfile=c.profile;sbShop=c.shop}}catch(_){}
      if(!sbProfile&&!sbInviteBlock)
        sbInviteBlock="Account စစ်မရပါ: "+(e.message||e)+" — internet စစ်ပြီး ပြန်ကြိုးစားပါ။";
    }
    if(sbProfile){role=sbProfile.role;document.body.dataset.role=role;
      if(sbMeta.initializedShopId!==sbProfile.shop_id)sbSync(false);
      else if(sbMeta.pending)sbSync(false);}
  }
  sbGate(); sbRenderBox(); if(typeof renderHeaderAction==="function")renderHeaderAction(); render();
}
function sbStatusText(){
  if(!sb)return"Supabase library မရသေးပါ";
  if(!sbUser)return"Sign in";
  if(!sbProfile)return"Setup";
  const state=sbBusy?"☁️ Sync လုပ်နေတယ်…":sbMeta.lastError?("⚠ "+sbMeta.lastError):sbMeta.pending?"⏳ Sync စောင့်နေတယ်…":"✅ Cloud sync ပြီးပြီ";
  return `${state} · ${sbShop?esc(sbShop.name):""}`+
    (sbMeta.lastSync?` · ${new Date(sbMeta.lastSync).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}`:"")+
"";
}
function sbSyncDetail(){
  const failed=sbMeta.failed||[];
  const lines=failed.map(f=>f.table+(f.code?" "+f.code:"")+": "+f.message);
  openModal(`<h2>☁ Cloud Sync</h2>
   <p style="font-size:14px">${sbStatusText()}</p>
   ${failed.length?`<p style="color:var(--red);font-weight:600">⚠ မတက်တဲ့ record ${failed.length} ခု</p>
   <div style="font-size:13px;max-height:40vh;overflow:auto">${failed.map(f=>
     `<p style="color:var(--red);margin:6px 0">⚠ ${esc(f.short)}<br><span style="color:var(--muted)">${esc(f.message)}</span></p>`).join("")}</div>`
   :`<p style="font-size:13.5px;color:var(--muted)">Error မရှိပါ</p>`}
   <div style="display:flex;gap:8px;margin-top:12px">
   <button class="btn gold" style="flex:1" onclick="closeModal();sbSync(true)">↻ ပြန် Sync</button>
   ${failed.length?`<button class="btn ghost" style="flex:1" onclick="navigator.clipboard&&navigator.clipboard.writeText(${JSON.stringify(lines.join("\n"))});toast('Copy ပြီးပါပြီ')">Copy error</button>`:""}
   </div>`);
}
function sbRenderBox(){
  let dot=document.getElementById("syncdot");
  {const mb=document.querySelector(".mobilebrand");
   if(mb&&!dot){dot=document.createElement("span");dot.id="syncdot";dot.className="syncdot"}
   if(mb&&dot){const anchor=mb.querySelector(".bellbtn,#headAction,.gearbtn,.staffbtn");
     if(anchor&&dot.nextElementSibling!==anchor)mb.insertBefore(dot,anchor);
     else if(!anchor&&mb.lastElementChild!==dot)mb.appendChild(dot)}}
  if(dot){const cls="syncdot"+(sbBusy?" busy":sbMeta.lastError?" err":sbMeta.pending?" warn":"");
   if(dot.className!==cls)dot.className=cls;
   const st=sbStatusText();if(dot.title!==st){dot.title=st;dot.setAttribute("aria-label",st)}}
  let el=document.getElementById("sbBox");
  if(!el){el=document.createElement("div");el.id="sbBox";el.className="rolebox";
    const rb=document.getElementById("rolebox"); if(rb)rb.after(el); else return;}
  const _boxHtml=`<span style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#a3937d">Cloud Sync</span>
   <div style="font-size:13px;margin:4px 0">${sbStatusText()}</div>
   ${sbUser?`<div style="font-size:12px;color:#a3937d">${esc(sbUser.email||"")}</div>
     ${sbProfile?`<button onclick="sbSync(true)">Sync</button>`:`<button onclick="sbBootstrapForm()">ဆိုင် Setup</button>`}
     <button onclick="sbSignOut()">ထွက်မယ်</button>`
    :`<button onclick="sbAuthForm()">Sign in</button>`}`;
  if(el.innerHTML!==_boxHtml)el.innerHTML=_boxHtml;
}
function sbAuthForm(){sbGate()}
async function sbGoogleAuth(){
  if(!sb||sbAuthBusy)return sbGate("Supabase မချိတ်ရသေးပါ");
  sbAuthBusy="google";sbAuthNotice="";sbGate();
  const {error}=await sb.auth.signInWithOAuth({provider:"google",
    options:{redirectTo:window.location.origin+window.location.pathname}});
  if(error){sbAuthBusy="";sbGate("Google sign in မရပါ: "+error.message)}
}
async function sbForgotPw(){
  if(!sb||sbAuthBusy)return;
  const inp=document.getElementById("sb-email");
  const email=inp?inp.value.trim():"";
  if(!email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){
    sbGate("Email အရင် မှန်အောင် ထည့်ပါ");return}
  sbAuthBusy="forgot";sbAuthNotice="";sbGate();
  const {error}=await sb.auth.resetPasswordForEmail(email,
    {redirectTo:window.location.origin+window.location.pathname});
  sbAuthBusy="";
  if(error)return sbGate("Password reset မရပါ: "+error.message);
  sbAuthNotice="Password reset link ကို "+email+" သို့ ပို့ပြီးပါပြီ — email စစ်ပါ။";
  sbGate();
}
async function sbDoAuth(e){e.preventDefault();if(sbAuthBusy)return false;
  const f=new FormData(e.target);
  const email=f.get("email").trim(),password=f.get("password"),mode=e.submitter?e.submitter.value:"in";
  if(mode==="up"&&password.length<8)return sbGate("Password အနည်းဆုံး ၈ လုံး ထားပါ"),false;
  sbAuthBusy=mode;sbAuthNotice="";sbGate();
  try{
    const {data,error}=await (mode==="up"?sb.auth.signUp({email,password})
      :sb.auth.signInWithPassword({email,password}));
    sbAuthBusy="";
    if(error)return sbGate("မရပါ: "+error.message),false;
    if(mode==="up"&&!data.session){
      sbAuthNotice="Account ဖွင့်ပြီး — email ထဲက အတည်ပြု link နှိပ်ပြီး sign in ဝင်ပါ";
      sbGate();return false}
    toast("Sign in ဝင်ပြီး");return false;
  }catch(err){sbAuthBusy="";sbGate("မရပါ: "+(err.message||err));return false}}
function confirmLogout(){
 const cur=(typeof lang!=="undefined"&&lang)||"my";
 const msg=cur==="th"?"ออกจากระบบใช่ไหม?":cur==="en"?"Log out?":"ထွက်မှာ သေချာလား?";
 if(confirm(msg))sbSignOut();
}
async function sbSignOut(){
 if(sbMeta.pending&&!confirm("Sync မပြီးသေးတဲ့ data ရှိတယ်။ Sign out လုပ်ရင် ဒီ device က local data ရှင်းမယ် — ဆက်လုပ်မလား?"))return;
 try{await sb.auth.signOut()}catch(_){}
 sbUser=null;sbProfile=null;sbShop=null;sbInviteBlock="";sbMeta={map:{}};cart=[];role="owner";document.body.dataset.role="owner";
 ["posFashionV1","posFashionV1.bak","posSyncMeta","posCachedProfile","posLast","posOrderDraftV1"].forEach(k=>localStorage.removeItem(k));
 try{indexedDB.deleteDatabase("atelier-pos")}catch(_){}
 db=emptyDb();migrate();
 sbGate();sbRenderBox();if(typeof renderHeaderAction==="function")renderHeaderAction();render();toast("Sign out ပြီးပါပြီ — local data ရှင်းပြီး")}
function sbBootstrapForm(){
  openModal(`<h2>ဆိုင် Setup</h2>
  <p style="font-size:14px;color:var(--muted)"></p>
  <form onsubmit="return sbBootstrap(event)">
   <div class="field"><label>ဆိုင်နာမည်</label><input name="shop" value="${esc(db.settings.shopName||"Atelier Fashion Studio")}" required></div>
   <div class="field"><label>သင့်နာမည် (Owner)</label><input name="name" value="${esc((sbUser.email||"").split("@")[0])}" required></div>
   <button class="btn gold" style="width:100%;padding:13px">ဆိုင် ဖန်တီးမယ်</button></form>`);
}
async function sbBootstrap(e){e.preventDefault();if(sbAuthBusy)return false;
  if(sbInviteBlock){sbGate();return false} /* pending invite: never create a second shop */
  const f=new FormData(e.target);
  sbAuthBusy="setup";sbGate();
  const {data,error}=await sb.rpc("pos_bootstrap_shop",{p_shop_name:f.get("shop"),p_display_name:f.get("name")});
  sbAuthBusy="";
  if(error){
    openModal(`<h2>Setup SQL တစ်ကြိမ် run ရမယ်</h2>
    <p style="font-size:14px">RLS ကြောင့် app ကနေ ပထမဆုံး ဆိုင်/owner ကို တိုက်ရိုက် ဖန်တီးခွင့် မရှိဘူး။ Supabase Dashboard → SQL Editor မှာ <code>bootstrap-rpc.sql</code> file ထဲက SQL ကို တစ်ကြိမ် run ပေးပါ။ ပြီးရင် ဒီနေရာကနေ ပြန် setup လုပ်လို့ရမယ်။</p>
    <p style="font-size:13px;color:var(--muted)">Error: ${esc(error.message)}</p>
    <button class="btn gold" style="width:100%;padding:12px" onclick="closeModal()">နားလည်ပြီ</button>`);
    return false}
  toast("ဆိုင် setup ပြီးပါပြီ");closeModal();await sbAfterAuth();return false}

/* ---------- push ---------- */
async function sbUpsert(table,rows,opts={},refs=[]){
  const failed=[];
  try{
  rows=[...new Map((rows||[]).filter(r=>r&&r.id).map(r=>[r.id,sbCleanRow(table,r)])).values()];
  /* pre-network validation: UUID ids/FKs, blocked dependents */
  const ok=[];
  for(const row of rows){
    if(!isUuid(row.id)||(row.shop_id&&!isUuid(row.shop_id))){
      const e={code:"BADUUID",message:"id/shop_id not UUID"};
      sbCollect(table,e,row.id);sbQuarantine(table,row,e);failed.push(row.id);continue}
    let badFk=null;
    for(const[k,v]of Object.entries(row))
      if(SB_UUID_FIELDS.has(k)&&v!=null&&!isUuid(v))badFk=k;
    if(badFk){const e={code:"BADFK",message:badFk+" not UUID/null"};
      sbCollect(table,e,row.id);sbQuarantine(table,row,e);failed.push(row.id);continue}
    const blocked=refs.find(([pt,field])=>row[field]&&sbFailed[pt]&&sbFailed[pt].has(row[field]));
    if(blocked){
      const e={code:"BLOCKED",message:"blocked_by_parent "+blocked[0]+":"+row[blocked[1]]};
      sbCollect(table,e,row.id);sbQuarantine(table,row,e,blocked[0]+":"+row[blocked[1]]);
      failed.push(row.id);continue}
    ok.push(row);
  }
  rows=ok;
  if(!rows.length)return failed;
  /* group by shape: mixed-shape batches must not fill missing keys NULL */
  const groups=new Map();
  rows.forEach(r=>{const k=Object.keys(r).sort().join(",");
    if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)});
  for(const group of groups.values())
  for(let i=0;i<group.length;i+=200){
    const chunk=group.slice(i,i+200);
    chunk.forEach(r=>sbOutbox(table,r,"syncing"));
    const {error}=await sb.from(table).upsert(chunk,
      {onConflict:"id",defaultToNull:false,...opts});
    if(!error){sbClearQuarantine(table,chunk.map(r=>r.id));
      chunk.forEach(r=>sbOutbox(table,r,"synced"));continue}
    if(sbSystemic(error)){ /* auth/schema/network: stop bisecting */
      sbCollect(table,error,chunk[0].id);
      chunk.forEach(r=>{sbQuarantine(table,r,error);failed.push(r.id)});
      continue}
    /* one poison row must not block the rest: replay row by row */
    for(const row of chunk){
      const r=await sb.from(table).upsert([row],
        {onConflict:"id",defaultToNull:false,...opts});
      if(r.error){sbCollect(table,r.error,row.id);
        sbQuarantine(table,row,r.error);failed.push(row.id)}
      else{sbClearQuarantine(table,[row.id]);sbOutbox(table,row,"synced")}
    }
  }}catch(e){sbCollect(table,e)}
  return failed;
}
/* Payments: DB unique (shop_id, client_txn_id). A payment already on the
   server (other device / cleared cache -> different local id) must be
   ADOPTED, not error and never duplicated. Same txn + same amount/
   method/order/sale = synced; same txn + different content =
   needs_review quarantine. Local duplicates sharing client_txn_id are
   deduped before push. */
async function sbPushPayments(rows,shop){
  const refs=[["pos_orders","order_id"],["pos_sales","sale_id"]];
  const samePay=(a,b)=>Math.abs(num(a.amount)-num(b.amount))<0.01&&
    String(a.method||"")===String(b.method||"")&&
    (a.order_id||null)===(b.order_id||null)&&(a.sale_id||null)===(b.sale_id||null);
  const byTxn=new Map(),deduped=[];
  for(const row of rows||[]){
    if(!(row.amount>0))continue;
    const prev=byTxn.get(row.client_txn_id);
    if(prev){
      if(samePay(prev,row)){ /* identical local duplicate: one money row */
        sbClearQuarantine("pos_payments",[row.id]);
        sbOutbox("pos_payments",row,"synced");continue}
      const e={code:"AMBIGUOUS",
        message:"duplicate client_txn_id with different amount/method — needs review"};
      sbCollect("pos_payments",e,row.id);sbQuarantine("pos_payments",row,e);continue;
    }
    byTxn.set(row.client_txn_id,row);deduped.push(row);
  }
  let server=[];
  try{const sr=await sb.from("pos_payments")
    .select("id,client_txn_id,amount,method,order_id,sale_id,status")
    .eq("shop_id",shop).limit(5000);
    if(!sr.error)server=sr.data||[];
  }catch(e){/* fetch failed: fall through, constraint adopt below */}
  const srvByTxn=new Map(server.map(r=>[r.client_txn_id,r]));
  const fresh=[];
  for(const row of deduped){
    const srv=srvByTxn.get(row.client_txn_id);
    if(!srv){fresh.push(row);continue}
    if(samePay(row,srv)){
      if(row._localKey)sbMeta.map[row._localKey]=srv.id;
      sbClearQuarantine("pos_payments",[row.id,srv.id]);
      sbOutbox("pos_payments",{...row,id:srv.id},"synced");
    }else{
      const e={code:"AMBIGUOUS",
        message:"payment already on server with different amount/method — needs review"};
      sbCollect("pos_payments",e,row.id);sbQuarantine("pos_payments",row,e);
    }
  }
  if(fresh.length)await sbUpsert("pos_payments",fresh,{},refs);
  /* Race / RLS-hidden server row: 23505 on client_txn_id means the money
     is already recorded server-side and the DB prevented a duplicate.
     Adopt it instead of reporting sync failure. */
  const dupIds=new Set();
  sbPushErrors=sbPushErrors.filter(e=>{
    if(e.table==="pos_payments"&&e.code==="23505"&&/client_txn_id/.test(e.message)){
      dupIds.add(String(e.id));return false}
    return true});
  if(dupIds.size){
    sbClearQuarantine("pos_payments",[...dupIds]);
    deduped.filter(r=>dupIds.has(String(r.id)))
      .forEach(r=>sbOutbox("pos_payments",r,"synced"));
  }
  sbSaveMeta();
}
/* Variants are unique in DB by (shop, product, size, color), but the
   local variant id is device-mapped (sbMeta) — another device, a cleared
   cache, or duplicate size/color rows in the form produce a different id
   for the same variant, so upsert-on-id inserts and hits the composite
   unique constraint. Merge duplicates (stock summed) before push and
   upsert on the composite key without id, then use the DB's real ids. */
const sbVariantKey=(productId,size,color)=>[productId,
  String(size||"Free").trim().toLowerCase(),
  String(color||"").trim().toLowerCase()].join("|");
function sbMergeVariants(variants){
  const m=new Map();
  for(const v of variants||[]){
    const size=String(v.size||"Free").trim()||"Free", color=String(v.color||"").trim();
    const k=sbVariantKey("",size,color), stock=Math.max(0,Math.round(num(v.stock)));
    if(m.has(k)){const r=m.get(k);r.stock+=stock;
      if(!(num(r.price)>0)&&num(v.price)>0)r.price=num(v.price);}
    else m.set(k,{...v,size,color,stock});
  }
  return [...m.values()];
}
async function sbPush(){
  if(sbPushLock)return sbPushErrors; /* no overlapping runs */
  sbPushLock=true;
  try{return await sbPushInner()}finally{sbPushLock=false}
}
async function sbPushInner(){
  sbPushErrors=[];sbFailed={};
  sbRequeueTextIdQuarantine();
  sbSanitize();
  const shop=sbProfile.shop_id, staff=sbProfile.id, isTailor=sbProfile.role==="tailor", isOwner=sbProfile.role==="owner", isCashier=sbProfile.role==="cashier";
  /* RLS-scoped push: each role only writes what DB allows (see staff-invites.sql §7) */
  const custId=c=>sbId("customer",c), prodId=p=>sbId("product",p), fabId=f=>sbId("fabric",f);
  const varId=(p,v)=>sbId("variant",prodId(p.id)+"|"+v.size+"|"+v.color);
  db.products.forEach(p=>{p.variants=sbMergeVariants(p.variants)});
  const variantIds={};
  const resolveVarId=(p,v)=>variantIds[sbVariantKey(prodId(p.id),v.size,v.color)]||varId(p,v);
  const noteVariantIds=rows=>(rows||[]).forEach(r=>{
    variantIds[sbVariantKey(r.product_id,r.size,r.color)]=r.id});
  /* shop settings: merge fittings/tryons/reservations by entry id so an
     old blob never overwrites newer entries from another device */
  if(sbProfile.role==="owner"){
    let cloudSettings=sbParseJson(sbShop&&sbShop.settings)||{};
    try{const fresh=await sb.from("pos_shops").select("settings").eq("id",shop).single();
      if(!fresh.error&&fresh.data)cloudSettings=sbParseJson(fresh.data.settings)||cloudSettings;
    }catch(e){}
    const mergedFit=sbMergeEntries(db.fittings,cloudSettings.fittings);
    const mergedTry=sbMergeEntries(db.tryons,cloudSettings.tryons);
    const mergedRes=sbMergeEntries(db.reservations,cloudSettings.reservations);
    db.fittings=mergedFit;db.tryons=mergedTry;db.reservations=mergedRes;
    await sbUpdateChecked("pos_shops",{
      name:db.settings.shopName||"Atelier Fashion Studio",address:db.settings.address||null,
      tax_id:null,vat_rate:0,promptpay_id:db.settings.promptpayId||null,
      settings:{...cloudSettings,fabricUnit:fabricUnit(),currency:currency(),
        measureTemplates:(db.settings&&db.settings.measureTemplates)||[],
        reminders:!(db.settings&&db.settings.reminders===false),
        fittings:sbStripPhotos(mergedFit.slice(-300)),
        tryons:sbStripPhotos(mergedTry.slice(-200)),
        reservations:sbStripPhotos(mergedRes.slice(-200))}},
      q=>q.eq("id",shop),shop);
  }
  if(isOwner||isCashier)await sbUpsert("pos_customers",db.customers.map(c=>({id:custId(c.id),shop_id:shop,name:c.name,
    phone:c.phone||null,line_id:c.line||null,note:c.note||null,
    vip_level:c.vip==="VVIP"?"vvip":c.vip==="VIP"?"vip":"normal",
    pdpa_consent_at:c.consentAt||null,pdpa_consent_method:c.consentAt?"in_person":null})));
  if(isOwner||isTailor)await sbUpsert("pos_measurements",db.customers.filter(c=>isOwner||isUuid(c.id)).flatMap(c=>(c.measurements||[]).map(m=>{
    const r={id:sbId("measurement",m.id),shop_id:shop,customer_id:custId(c.id),
      measured_at:dateOrNull(m.date)||today(),unit:m.unit==="cm"?"cm":"inch",note:m.note||null};
    SB_MEAS.forEach(([k,col])=>r[col]=m[k]!=null?sbClamp(m[k],9999.99):null);return r})),
    {},[["pos_customers","customer_id"]]);
  if(isOwner&&(db.deletedItems||[]).length){
    const keepDeleted=[];
    for(const d of db.deletedItems){
      const table=d.kind==="ready"?"pos_products":"pos_fabrics";
      const rid=d.kind==="ready"?prodId(d.id):fabId(d.id);
      /* no-history hard delete; FK history on another device -> archive.
         0 rows on delete = already gone = success. */
      const del=await sb.from(table).delete().eq("id",rid).eq("shop_id",shop).select("id");
      if(!del.error){sbClearQuarantine(table,[rid]);continue}
      const archived=await sbUpdateChecked(table,{is_active:false},
        q=>q.eq("id",rid).eq("shop_id",shop),rid);
      if(!archived)keepDeleted.push(d); /* quarantine: retry next sync */
    }
    db.deletedItems=keepDeleted;
    localStorage.setItem("posFashionV1",JSON.stringify(db));
  }
  const _seenSku=new Set();
  if(isOwner){
    const prodRow=p=>({id:prodId(p.id),shop_id:shop,
      sku:(p.sku&&!_seenSku.has(String(p.sku).toLowerCase())&&_seenSku.add(String(p.sku).toLowerCase()))?p.sku:null,is_active:!p.archived,
      name:p.name,category:p.category==="Accessories"?"accessories":p.category==="Service"?"service":"ready_made",
      description:(((typeof prodAudience==="function"?prodAudience(p):p.audience)||"Unisex")+"|"+(p.category||"Ready-made")),
      base_price:nn(p.price),cost_price:nn(p.cost),photo_path:(p.photo&&p.photo.length<250000)?p.photo:null});
    await sbUpsert("pos_products",db.products.filter(p=>!p.archived).map(prodRow));
    for(const p of db.products.filter(p=>p.archived)){
      /* archive = UPDATE, never partial upsert (NOT NULL), never DELETE */
      const ok=await sbUpdateChecked("pos_products",{is_active:false},
        q=>q.eq("id",prodId(p.id)).eq("shop_id",shop),prodId(p.id));
      if(!ok&&!(sbFailed.pos_products&&sbFailed.pos_products.has(prodId(p.id))))
        await sbUpsert("pos_products",[prodRow(p)]);
      else if(!ok){ /* 0 rows: not in cloud yet -> full row once */
        const q=(sbMeta.quarantine||[]).find(x=>x.table==="pos_products"&&x.id===prodId(p.id));
        if(q&&q.error&&q.error.code==="0ROWS")await sbUpsert("pos_products",[prodRow(p)]);
      }
    }
  }
  if(isOwner||isCashier){ /* learn the DB's real variant ids first */
    const {data,error}=await sb.from("pos_product_variants")
      .select("id,product_id,size,color").eq("shop_id",shop).limit(2000);
    sbCollect("pos_product_variants",error);
    noteVariantIds(data);
  }
  if(isOwner){ /* no id: composite conflict updates in place, PK/FKs intact */
    const rows=db.products.flatMap(p=>p.variants.map(v=>({
      shop_id:shop,product_id:prodId(p.id),size:v.size||"Free",color:v.color||"",
      stock_qty:Math.max(0,Math.round(num(v.stock))),is_active:!p.archived,price_override:+v.price>0?num(v.price):null})));
    for(let i=0;i<rows.length;i+=200){
      const chunk=rows.slice(i,i+200);
      const {data,error}=await sb.from("pos_product_variants")
        .upsert(chunk,{onConflict:"shop_id,product_id,size,color",defaultToNull:false})
        .select("id,product_id,size,color");
      if(!error){noteVariantIds(data);continue}
      for(const row of chunk){
        const r=await sb.from("pos_product_variants")
          .upsert([row],{onConflict:"shop_id,product_id,size,color",defaultToNull:false})
          .select("id,product_id,size,color");
        if(r.error){sbCollect("pos_product_variants",r.error);
          sbQuarantine("pos_product_variants",
            {id:row.product_id+"|"+row.size+"|"+row.color,...row},r.error)}
        else{noteVariantIds(r.data);
          sbClearQuarantine("pos_product_variants",
            [row.product_id+"|"+row.size+"|"+row.color])}
      }
    }
  }
  if(isOwner){
    const fabRow=f=>({id:fabId(f.id),shop_id:shop,name:f.name,is_active:!f.archived,
      fabric_type:f.type||null,color:f.color||null,stock_meters:nn(f.meters),
      cost_per_meter:nn(f.costPerMeter)});
    await sbUpsert("pos_fabrics",db.fabrics.filter(f=>!f.archived).map(fabRow));
    for(const f of db.fabrics.filter(f=>f.archived)){
      const ok=await sbUpdateChecked("pos_fabrics",{is_active:false},
        q=>q.eq("id",fabId(f.id)).eq("shop_id",shop),fabId(f.id));
      if(!ok){const q=(sbMeta.quarantine||[]).find(x=>x.table==="pos_fabrics"&&x.id===fabId(f.id));
        if(q&&q.error&&q.error.code==="0ROWS")await sbUpsert("pos_fabrics",[fabRow(f)]);}
    }
  }
  /* Order-number duplicate repair (like payments client_txn adopt):
     fetch server orders first. Same id/content -> adopt synced.
     Different order holding our order_no -> renumber local to next
     free (old no kept in revision/audit), dependents requeue in this
     same push because garments/payments are built after this block. */
  if(isOwner||isCashier){
    try{
      const srv=await sb.from("pos_orders")
        .select("id,order_no,client_txn_id,customer_id,total_amount,amount_paid,delivery_date,production_status")
        .eq("shop_id",shop).limit(2000);
      if(srv.error)sbCollect("pos_orders",srv.error);
      else{
        const rows=srv.data||[];
        const byNo=new Map(rows.map(r=>[r.order_no,r]));
        const numOf=no=>parseInt(String(no||"").replace(/^ORD-/,""))||0;
        let mx=Math.max(db.counters.order||1000,
          ...rows.map(r=>numOf(r.order_no)),...db.orders.map(o=>numOf(o.no)));
        db.counters.order=mx; /* counter never resets below cloud max */
        const used=new Set([...rows.map(r=>r.order_no),...db.orders.map(o=>o.no)]);
        let changed=false;
        const clearBlocked=orderId=>{
          if(Array.isArray(sbMeta.quarantine)){
            const before=sbMeta.quarantine.length;
            sbMeta.quarantine=sbMeta.quarantine.filter(q=>
              !(q.blocked_by_parent&&String(q.blocked_by_parent).includes(orderId)));
            if(sbMeta.quarantine.length!==before)sbSaveMeta();}
        };
        for(const o of db.orders){
          if(sbBadOrders.has(o.id))continue;
          const hit=byNo.get(o.no); if(!hit)continue;
          const myId=sbId("order",o.id);
          if(hit.id===myId){sbClearQuarantine("pos_orders",[myId]);clearBlocked(myId);continue}
          const sameContent=(o.clientTxnId&&hit.client_txn_id===o.clientTxnId)||
            (hit.customer_id===custId(o.customerId)&&
             Math.abs(num(hit.total_amount)-num(o.total))<0.01&&
             Math.abs(num(hit.amount_paid)-num(o.paid))<0.01&&
             (hit.delivery_date||"")===(o.deliveryDate||""));
          if(sameContent){
            const oldLocalId=o.id;
            o.id=hit.id; changed=true;
            (db.fittings||[]).forEach(f=>{if(f.orderId===oldLocalId)f.orderId=hit.id});
            (db.refundRequests||[]).forEach(r=>{if(r.saleId===oldLocalId)r.saleId=hit.id});
            o.revisions=Array.isArray(o.revisions)?o.revisions:[];
            o.revisions.push({at:new Date().toISOString(),
              by:(sbProfile&&sbProfile.display_name)||"sync",
              note:"Cloud order "+o.no+" adopted (duplicate repair)",
              oldTotal:o.total,newTotal:o.total});
            sbClearQuarantine("pos_orders",[myId,hit.id]);clearBlocked(myId);clearBlocked(hit.id);
          }else{
            const oldNo=o.no;
            do{mx++;o.no="ORD-"+mx}while(used.has(o.no));
            used.add(o.no);db.counters.order=mx;changed=true;
            (db.refunds||[]).forEach(r=>{if(r.type==="order"&&r.refNo===oldNo)r.refNo=o.no});
            (db.refundRequests||[]).forEach(r=>{if(r.refNo===oldNo&&
              (r.saleId===o.id||r.saleId===myId))r.refNo=o.no});
            (db.fittings||[]).forEach(f=>{if(f.orderNo===oldNo)f.orderNo=o.no});
            o.revisions=Array.isArray(o.revisions)?o.revisions:[];
            o.revisions.push({at:new Date().toISOString(),
              by:(sbProfile&&sbProfile.display_name)||"sync",
              note:"Order no "+oldNo+" -> "+o.no+" (cloud duplicate)",
              oldTotal:o.total,newTotal:o.total});
            if(typeof audit==="function")audit("ORDER_RENUMBER",oldNo+" -> "+o.no);
            sbClearQuarantine("pos_orders",[myId]);clearBlocked(myId);
          }
        }
        if(changed)try{localStorage.setItem("posFashionV1",JSON.stringify(db))}catch(e){}
      }
    }catch(e){sbCollect("pos_orders",e)}
  }
  if(isOwner||isCashier)await sbUpsert("pos_orders",db.orders.filter(o=>!sbBadOrders.has(o.id)).map(o=>({id:sbId("order",o.id),shop_id:shop,
    order_no:o.no,client_txn_id:o.clientTxnId||("local-"+o.id),customer_id:custId(o.customerId),
    measurement_snapshot:{...(o.snapshot||{}),...(o.archived?{_archive:{at:o.archivedAt||new Date().toISOString(),by:o.archivedBy||"",source:o.archivedSource||"manual",reason:o.archivedReason||""}}:{})},production_status:SB_STATUS[o.status]||"new",
    payment_status:o.paymentStatus==="deposit"?"deposit_paid":o.paymentStatus==="paid"?"paid":
      o.paymentStatus==="refunded"?"refunded":"unpaid",
    quotation_total:nn(o.total),quotation_approved_at:o.approved?new Date().toISOString():null,
    subtotal:nn(o.subtotal||o.total+(+o.discount||0)),discount_amount:nn(o.discount),total_amount:nn(o.total),
    deposit_due:o.payments&&o.payments[0]?nn(o.payments[0].amount):0,
    amount_paid:nn(o.paid),fitting_date:dateOrNull(o.fittingDate),
    delivery_date:dateOrNull(o.deliveryDate),note:o.tailor?"Tailor: "+o.tailor:null,
    created_by:staff})),{},[["pos_customers","customer_id"]]);
  if(isOwner||isCashier)await sbUpsert("pos_order_garments",db.orders.filter(o=>!sbBadOrders.has(o.id)).flatMap(o=>o.garments.map((g,i)=>{const fabValid=g.fabricSource!=="customer"&&g.fabricId&&db.fabrics.some(f=>f.id===g.fabricId);return{
    id:sbId("garment",g.id),shop_id:shop,order_id:sbId("order",o.id),sort_order:i,
    garment_type:g.type||"Garment",design_spec:sbCustodySpec(g,fabValid),status:SB_STATUS[o.status]||"new",
    fabric_source:g.fabricSource==="customer"?"customer":"shop",
    fabric_id:fabValid?fabId(g.fabricId):null,
    fabric_meters:fabValid?nn(g.fabricMeters):0,
    customer_fabric_received_meters:g.fabricSource==="customer"&&g.custody?nn(g.custody.receivedM):null,
    customer_fabric_returned_meters:g.fabricSource==="customer"&&g.custody?nn(g.custody.returnedM):null,
    tailoring_fee:nn(g.fee),fabric_charge:nn(fabricCharge(g)),
    material_cost:nn(g.materialCost),labour_cost:nn(g.labourCost),
    alteration_history:o.alterations||[],qc_checklist:o.qc||{}}})),
    {},[["pos_orders","order_id"],["pos_fabrics","fabric_id"]]);
  if(isCashier){ /* stock deduction only (trigger-enforced) */
    for(const p of db.products)for(const v of p.variants){
      const vid=resolveVarId(p,v); if(!isUuid(p.id))continue;
      await sbUpdateChecked("pos_product_variants",
        {stock_qty:Math.max(0,Math.round(num(v.stock)))},
        q=>q.eq("id",vid).eq("shop_id",shop),vid);
    }
  }
  if(isTailor){ /* production status / QC / alterations only */
    for(const o of db.orders){ if(!isUuid(o.id))continue;
      await sbUpdateChecked("pos_orders",{
        production_status:SB_STATUS[o.status]||"new",
        fitting_date:dateOrNull(o.fittingDate),
        delivery_date:dateOrNull(o.deliveryDate)},
        q=>q.eq("id",o.id).eq("shop_id",shop),o.id);
      for(const g of o.garments){ if(!isUuid(g.id))continue;
        await sbUpdateChecked("pos_order_garments",{
          status:SB_STATUS[o.status]||"new",
          customer_fabric_received_meters:g.fabricSource==="customer"&&g.custody?nn(g.custody.receivedM):null,
          customer_fabric_returned_meters:g.fabricSource==="customer"&&g.custody?nn(g.custody.returnedM):null,
          alteration_history:o.alterations||[],qc_checklist:o.qc||{}},
          q=>q.eq("id",g.id).eq("shop_id",shop),g.id);
      }
    }
  }
  if(!isTailor){
    const _open=[...db.cashSessions].filter(x=>!x.closedAt)
      .sort((a,b)=>String(b.openedAt||"").localeCompare(String(a.openedAt||"")));
    const _keepOpen=_open.length?_open[0].id:null; /* DB: one open drawer */
    await sbUpsert("pos_cash_sessions",db.cashSessions.map(s=>{const closed=s.closedAt||(s.id!==_keepOpen?tsOrNow(s.openedAt):null);
      return{id:sbId("cash",s.id),shop_id:shop,
      status:closed?"closed":"open",opened_by:staff,opened_at:tsOrNow(s.openedAt),
      opening_cash:nn(s.openingFloat),closed_by:closed?staff:null,closed_at:closed,
      expected_cash:s.expected!=null?nn(s.expected):null,
      counted_cash:s.counted!=null?nn(s.counted):null,note:s.note||null}}));
    await sbUpsert("pos_sales",db.sales.filter(s=>!sbBadSales.has(s.id)).map(s=>({id:sbId("sale",s.id),shop_id:shop,sale_no:s.no,
      client_txn_id:s.clientTxnId||("local-"+s.id),cashier_id:staff,
      status:["completed","voided","refunded","partially_refunded"].includes(s.status)?s.status:"completed",
      subtotal:nn(s.subtotal||s.total+(+s.discount||0)),discount_amount:nn(s.discount),total_amount:nn(s.total),
      vat_amount:0,
      payment_method:SB_METHOD[s.method]||"cash",sold_at:tsOrNow(s.at||((s.date||today())+"T12:00:00+07:00")),
      note:[s.buyerName?"Buyer: "+s.buyerName:"",s.buyerTaxId?"TaxID: "+s.buyerTaxId:"",
        s.archived?"[ARCHIVED:"+(s.archivedAt||new Date().toISOString())+"]":""].filter(Boolean).join(" ")||null})));
    await sbUpsert("pos_sale_items",db.sales.filter(s=>!sbBadSales.has(s.id)).flatMap(s=>s.items.map((i,idx)=>{
      const p=db.products.find(x=>x.id===i.pid);
      const v=p?p.variants.find(x=>x.size===i.size&&x.color===i.color):null;
      const pOk=p&&(isOwner||isUuid(p.id));
      return{id:sbId("saleitem",s.id+"|"+idx),shop_id:shop,sale_id:sbId("sale",s.id),
        product_id:pOk?prodId(p.id):null,variant_id:(pOk&&v&&variantIds[sbVariantKey(prodId(p.id),v.size,v.color)])?resolveVarId(p,v):null,
        name_snapshot:i.name||"Item",size_snapshot:i.size||null,color_snapshot:i.color||null,
        qty:Math.max(1,Math.round(num(i.qty))),unit_price:nn(i.price),
        unit_cost:p?nn(p.cost):0}})),{},[["pos_sales","sale_id"],["pos_products","product_id"]]);
    const payments=[];
    db.orders.filter(o=>!sbBadOrders.has(o.id)).forEach(o=>(o.payments||[]).forEach(p=>payments.push({
      _localKey:"payment:"+p.id,
      id:sbId("payment",p.id),shop_id:shop,client_txn_id:p.clientTxnId||("local-"+p.id),
      order_id:sbId("order",o.id),sale_id:null,amount:nn(p.amount),
      method:SB_METHOD[p.method]||"cash",status:"verified",bank_ref:p.payRef||null,
      note:p.note||null,received_by:staff,verified_by:staff,
      verified_at:new Date().toISOString(),paid_at:tsOrNow((p.date||today())+"T12:00:00+07:00")})));
    db.sales.filter(s=>!sbBadSales.has(s.id)).forEach(s=>payments.push({
      _localKey:"payment:sale-"+s.id,
      id:sbId("payment","sale-"+s.id),shop_id:shop,client_txn_id:"sale-pay-"+(s.clientTxnId||s.id),
      order_id:null,sale_id:sbId("sale",s.id),amount:nn(s.total),
      method:SB_METHOD[s.method]||"cash",status:"verified",bank_ref:s.payRef||null,
      note:"POS sale",received_by:staff,verified_by:staff,
      verified_at:new Date().toISOString(),paid_at:tsOrNow(s.at||((s.date||today())+"T12:00:00+07:00"))}));
    await sbPushPayments(payments,shop);
    /* refunds: check server state first (replay-safe), cumulative
       completed+pending+new must never exceed amount paid */
    let serverRefunds=[];
    try{const sr=await sb.from("pos_refunds")
      .select("id,client_txn_id,status,amount,order_id,sale_id")
      .eq("shop_id",shop).limit(2000);
      if(sr.error)sbCollect("pos_refunds",sr.error);else serverRefunds=sr.data||[];
    }catch(e){sbCollect("pos_refunds",e)}
    const srvByTxn=new Map(serverRefunds.map(r=>[r.client_txn_id,r]));
    const srvById=new Map(serverRefunds.map(r=>[r.id,r]));
    const refundUsed={};
    serverRefunds.filter(r=>r.status==="completed"||r.status==="pending")
      .forEach(r=>{const k=r.order_id||r.sale_id;
        refundUsed[k]=(refundUsed[k]||0)+num(r.amount)});
    const refundCapOk=(row,paid)=>{
      const srv=srvByTxn.get(row.client_txn_id)||srvById.get(row.id);
      if(srv)return srv; /* already on server: replay is no-op */
      const k=row.order_id||row.sale_id;
      if((refundUsed[k]||0)+row.amount>paid+0.01){
        const e={code:"REFUNDCAP",message:"cumulative refund exceeds paid "+paid};
        sbCollect("pos_refunds",e,row.id);sbQuarantine("pos_refunds",row,e);
        return false}
      refundUsed[k]=(refundUsed[k]||0)+row.amount;return true;
    };
    const refunds=db.refunds.map(r=>{
      if(sbMoneyBad(r.amount)){
        sbQuarantine("pos_refunds",{id:sbId("refund",r.id),amount:r.amount},
          {code:"AMBIGUOUS",message:"refund amount ambiguous — not zeroed"});return null}
      const ord=r.type==="order"?db.orders.find(o=>o.no===r.refNo):null;
      const sale=r.type==="sale"?db.sales.find(s=>s.no===r.refNo):null;
      if(!ord&&!sale)return null;
      if((ord&&sbBadOrders.has(ord.id))||(sale&&sbBadSales.has(sale.id)))return null;
      const row={id:sbId("refund",r.id),shop_id:shop,client_txn_id:r.clientTxnId||("local-"+r.id),
        order_id:ord?sbId("order",ord.id):null,sale_id:sale?sbId("sale",sale.id):null,
        amount:nn(r.amount),method:SB_METHOD[r.method]||"cash",reason:r.reason||"refund",
        status:"pending",restock:!!r.restock,requested_by:staff};
      /* v83: ord.paid is already net of local cancel refunds, so cap
         against gross paid or legit cancel refunds quarantine (REFUNDCAP) */
      const ordGross=ord?num(ord.paid)+db.refunds.filter(x=>x.type==="order"&&x.refNo===ord.no)
        .reduce((a,x)=>a+num(x.amount),0):0;
      const srv=refundCapOk(row,ord?ordGross:num(sale.total));
      if(srv===false)return null;
      if(srv&&typeof srv==="object"){row.id=srv.id;row._srvStatus=srv.status}
      return row}).filter(r=>r&&r.amount>0);
    await sbUpsert("pos_refunds",refunds.map(({_srvStatus,...r})=>r),
      {ignoreDuplicates:true},[["pos_orders","order_id"],["pos_sales","sale_id"]]);
    if(sbProfile.role==="owner"){
      for(const r of refunds){
        if(r._srvStatus==="completed"||r._srvStatus==="rejected")continue;
        await sbUpdateChecked("pos_refunds",{status:"completed",approved_by:staff,
          approved_at:new Date().toISOString(),processed_by:staff,
          processed_at:new Date().toISOString()},
          q=>q.eq("id",r.id).eq("shop_id",shop).eq("status","pending"),r.id);
      }
    }
    /* cashier refund requests -> pending rows, insert-only */
    const reqRows=(db.refundRequests||[]).map(r=>{
      if(sbMoneyBad(r.amount)){
        sbQuarantine("pos_refunds",{id:sbId("refund",r.id),amount:r.amount},
          {code:"AMBIGUOUS",message:"refund request amount ambiguous"});return null}
      const row=sbRefundRequestRow(r,shop,staff,db.sales,db.orders);
      if(!row)return null;
      const ord=db.orders.find(o=>o.id===r.saleId||o.no===r.refNo);
      const sale=db.sales.find(s=>s.id===r.saleId||s.no===r.refNo);
      const ordGross2=ord?num(ord.paid)+db.refunds.filter(x=>x.type==="order"&&x.refNo===ord.no)
        .reduce((a,x)=>a+num(x.amount),0):0;
      const srv=refundCapOk(row,ord?ordGross2:sale?num(sale.total):0);
      if(srv===false)return null;
      if(srv&&typeof srv==="object")row.id=srv.id;
      return row}).filter(Boolean);
    await sbUpsert("pos_refunds",reqRows,{ignoreDuplicates:true},
      [["pos_orders","order_id"],["pos_sales","sale_id"]]);
    if(isOwner)for(const r of db.refundRequests||[]){
      if(r.status!=="approved"&&r.status!=="rejected")continue;
      const srv=srvByTxn.get("req-"+r.id)||srvById.get(sbId("refund",r.id));
      if(srv&&(srv.status==="completed"||srv.status==="rejected"))continue;
      await sbUpdateChecked("pos_refunds",{
        status:r.status==="approved"?"completed":"rejected",
        approved_by:staff,approved_at:r.decidedAt||new Date().toISOString(),
        processed_by:staff,processed_at:r.decidedAt||new Date().toISOString(),
        note:sbRefundNote(r)},
        q=>q.eq("id",srv?srv.id:sbId("refund",r.id)).eq("shop_id",shop).eq("status","pending"),
        sbId("refund",r.id));
    }
  }
  /* stock moves + audit: append-only, ignore duplicates */
  const moves=[];
  db.stockMoves.forEach(m=>{
    let variant_id=null,fabric_id=null;
    for(const p of db.products)for(const v of p.variants)
      if(m.item===`${p.name} ${v.size}/${v.color}`&&variantIds[sbVariantKey(prodId(p.id),v.size,v.color)])variant_id=resolveVarId(p,v);
    const fab=db.fabrics.find(f=>m.item==="ပိတ်စ "+f.name||m.item===f.name);
    if(fab)fabric_id=fabId(fab.id);
    if(!variant_id&&!fabric_id)return;
    if(variant_id&&fabric_id)fabric_id=null; /* DB: exactly one */
    const reason=/ရောင်း|sale/i.test(m.reason)?"sale":/refund/i.test(m.reason)?"refund_restock":
      /reserve|cut/i.test(m.reason)?"order_cutting":/cancel/i.test(m.reason)?"cancel_restock":"adjustment";
    moves.push({id:sbId("move",m.id),shop_id:shop,variant_id,fabric_id,
      qty_change:Math.max(-999999999,Math.min(999999999,num(m.change)||0.001)),reason,ref_type:"manual",note:m.reason+" · "+m.item,created_by:staff});
  });
  await sbUpsert("pos_stock_moves",moves.filter(m=>m.qty_change!==0),{ignoreDuplicates:true},[["pos_product_variants","variant_id"],["pos_fabrics","fabric_id"]]);
  await sbUpsert("pos_audit_log",db.audit.map(a=>({id:sbId("audit",a.id),shop_id:shop,
    actor_staff_id:staff,actor_auth_user_id:sbUser.id,action:a.action,table_name:"app",
    reason:a.detail||null,created_at:tsOrNow(a.at)})),{ignoreDuplicates:true});
  /* order revisions: append-only audit rows, deterministic id = idempotent */
  await sbUpsert("pos_audit_log",
    sbRevisionAuditRows(db.orders.filter(o=>!sbBadOrders.has(o.id)),shop,staff,sbUser.id),
    {ignoreDuplicates:true},[["pos_orders","record_id"]]);
  return sbPushErrors;
}
/* ---------- pull ---------- */
async function sbFetch(table){const {data,error}=await sb.from(table).select("*")
  .eq("shop_id",sbProfile.shop_id).limit(2000); if(error)throw new Error(table+": "+error.message); return data}
async function sbFetchView(view,fallback){try{return await sbFetch(view)}
  catch(e){return sbFetch(fallback)}} /* fallback only until staff SQL is run */
async function sbPull(expectedRev){
  /* baseline = revision at sync start: edits during push OR pull abort
     the overwrite; sanitize mutations don't bump localRev (see above) */
  const _revStart=expectedRev!=null?expectedRev:
    ((typeof localRev!=="undefined")?localRev:0);
  window.sbPullPreserved=false;
  const isTailor=sbProfile.role==="tailor", isOwner=sbProfile.role==="owner";
  /* staff read money/cost-free views; direct tables are owner-only in RLS */
  const [customers,measurements,products,variants,fabrics,orders,garments]=await Promise.all([
    sbFetch("pos_customers"),sbFetch("pos_measurements"),
    isOwner?sbFetch("pos_products"):sbFetchView("pos_products_staff","pos_products"),
    sbFetch("pos_product_variants"),
    isOwner?sbFetch("pos_fabrics"):sbFetchView("pos_fabrics_staff","pos_fabrics"),
    isTailor?sbFetchView("pos_orders_tailor","pos_orders"):sbFetch("pos_orders"),
    isTailor?sbFetchView("pos_order_garments_tailor","pos_order_garments"):sbFetch("pos_order_garments")]);
  if(!customers.length&&!products.length&&!orders.length)return false; /* cloud empty */
  let sales=[],items=[],payments=[],refunds=[],cash=[],moves=[],audit=[];
  if(!isTailor)[sales,items,payments,refunds,cash]=await Promise.all(
    ["pos_sales","pos_sale_items","pos_payments","pos_refunds","pos_cash_sessions"].map(sbFetch));
  try{moves=await sbFetch("pos_stock_moves")}catch(e){}
  if(sbProfile.role==="owner")try{audit=await sbFetch("pos_audit_log")}catch(e){}
  const oldProdPhotos={},oldProducts={},oldFabrics={},oldSales={},oldPayments={},oldMoves={},oldAuditById={};
  db.products.forEach(p=>{oldProducts[sbId("product",p.id)]=p;
    if(p.photo)oldProdPhotos[sbId("product",p.id)]=p.photo});
  db.fabrics.forEach(f=>oldFabrics[sbId("fabric",f.id)]=f);
  db.sales.forEach(x=>{oldSales[sbId("sale",x.id)]=x;if(x.clientTxnId)oldSales["txn:"+x.clientTxnId]=x});
  db.orders.forEach(o=>(o.payments||[]).forEach(x=>oldPayments[sbId("payment",x.id)]=x));
  db.stockMoves.forEach(m=>oldMoves[sbId("move",m.id)]=m);
  (db.audit||[]).forEach(a=>oldAuditById[sbId("audit",a.id)]=a);
  /* fabric reserved recomputed from active cloud orders, never 0 */
  const reservedByFabric={};
  garments.forEach(g=>{
    const ord=orders.find(o=>o.id===g.order_id);
    if(!ord||["delivered","cancelled"].includes(ord.production_status))return;
    if(g.fabric_source==="customer"||!g.fabric_id)return;
    const spec=g.design_spec||{},sf=spec._shopFabric||{};
    const meters=num(g.fabric_meters)||num(sf.meters);
    if(meters>0)reservedByFabric[g.fabric_id]=(reservedByFabric[g.fabric_id]||0)+meters;
  });
  const oldPhotos={};db.orders.forEach(o=>o.garments.forEach(g=>{if(g.photos&&g.photos.length)oldPhotos[sbId("garment",g.id)]=g.photos}));
  /* preserve local-only custody/revisions/requests/audit (pre-v61 data or
     offline edits): merged into pulled db, then re-pushed by sbSync */
  const oldCustody={},oldRevisions={},oldArchOrders={},oldArchSales={};
  db.orders.forEach(o=>{if(o.archived)oldArchOrders[sbId("order",o.id)]=o});
  db.sales.forEach(x=>{if(x.archived)oldArchSales[sbId("sale",x.id)]=x});
  db.orders.forEach(o=>{oldRevisions[sbId("order",o.id)]=o.revisions||[];
    o.garments.forEach(g=>{if(g.custody)oldCustody[sbId("garment",g.id)]=g.custody})});
  const oldRefundReqs=db.refundRequests||[],oldAudit=db.audit||[],oldDeleted=db.deletedItems||[];
  const tomb=new Set(oldDeleted.map(d=>d.kind+"|"+(d.kind==="ready"?sbId("product",d.id):sbId("fabric",d.id))));
  const cloudRevisions={};
  audit.filter(a=>a.action==="ORDER_REVISION"&&a.new_values).forEach(a=>{
    (cloudRevisions[a.record_id]=cloudRevisions[a.record_id]||[]).push(a.new_values)});
  let preservedLocal=false;
  const firstPull=sbMeta.initializedShopId!==sbProfile.shop_id;
  if(typeof localRev!=="undefined"&&localRev!==_revStart){/* local edit during pull: never overwrite */
    sbMeta.pending=true;sbSaveMeta();clearTimeout(sbTimer);sbTimer=setTimeout(()=>sbSync(false),1500);return false}
  const keepSettings=db.settings,keepCounters=db.counters;
  const _cloudSettings=sbParseJson(sbShop&&sbShop.settings);
  if(_cloudSettings){sbShop.settings=_cloudSettings;
    if(sbShop.settings.currency&&CURRENCIES[sbShop.settings.currency]){keepSettings.currency=sbShop.settings.currency;localStorage.setItem("posCurrency",sbShop.settings.currency)}
    if(sbShop.settings.fabricUnit){keepSettings.fabricUnit=normalizeFabricUnit(sbShop.settings.fabricUnit);
      localStorage.setItem("posFabricUnit",keepSettings.fabricUnit)}
    if(Array.isArray(sbShop.settings.measureTemplates)&&sbShop.settings.measureTemplates.length)
      keepSettings.measureTemplates=sbShop.settings.measureTemplates;
    if(typeof sbShop.settings.reminders==="boolean")keepSettings.reminders=sbShop.settings.reminders;
    window._sbFit={fittings:sbShop.settings.fittings,tryons:sbShop.settings.tryons,reservations:sbShop.settings.reservations}}
  db={
    settings:keepSettings,counters:keepCounters||{sale:2000,order:1000},
    fittings:sbMergeEntries(db.fittings,window._sbFit&&window._sbFit.fittings),
    tryons:sbMergeEntries(db.tryons,window._sbFit&&window._sbFit.tryons),
    reservations:sbMergeEntries(db.reservations,window._sbFit&&window._sbFit.reservations),
    deletedItems:oldDeleted,
    products:products.filter(p=>!tomb.has("ready|"+p.id)).map(p=>{const _d=String(p.description||"").split("|");
      const _aud=["Men","Women","Child","Unisex"].includes(_d[0])?_d[0]:"";
      return {id:p.id,name:p.name,sku:p.sku||"",audience:_aud,
      category:(_aud&&_d[1])?_d[1]:(p.category==="accessories"?"Accessories":"Ready-made"),
      price:num(p.base_price),cost:num(p.cost_price),archived:p.is_active===false,
      color:(oldProducts[p.id]&&oldProducts[p.id].color)||"#9d4e5a",
      lowStock:p.low_stock_threshold!=null?num(p.low_stock_threshold):
        (oldProducts[p.id]&&oldProducts[p.id].lowStock),
      photo:(p.photo_path&&/^(data:image\/|https:\/\/)/.test(p.photo_path))?p.photo_path:(oldProdPhotos[p.id]||""),
      variants:Object.values(variants.filter(v=>v.product_id===p.id).reduce((m,v)=>{const k=v.size+"|"+v.color;
        const r={size:v.size,color:v.color,stock:num(v.stock_qty),
          price:v.price_override!=null?num(v.price_override):0,
          cost:v.cost_override!=null?num(v.cost_override):undefined,
          sku:v.sku||"",barcode:v.barcode||"",
          lowStock:v.low_stock_threshold!=null?num(v.low_stock_threshold):undefined};
        if(!m[k]||r.stock>m[k].stock)m[k]=r;return m},{}))}}),
    fabrics:fabrics.filter(f=>!tomb.has("fabric|"+f.id)).map(f=>({id:f.id,name:f.name,type:f.fabric_type||"",color:f.color||"",
      meters:num(f.stock_meters),costPerMeter:num(f.cost_per_meter),
      pricePerMeter:f.price_per_meter!=null?num(f.price_per_meter):
        (oldFabrics[f.id]&&oldFabrics[f.id].pricePerMeter),
      supplier:f.supplier||(oldFabrics[f.id]&&oldFabrics[f.id].supplier)||"",
      photo:(f.photo_path&&/^(data:image\/|https:\/\/)/.test(f.photo_path))?f.photo_path:
        ((oldFabrics[f.id]&&oldFabrics[f.id].photo)||""),
      lowStockMeters:f.low_stock_meters!=null?num(f.low_stock_meters):
        (oldFabrics[f.id]&&oldFabrics[f.id].lowStockMeters),
      sku:f.sku||(oldFabrics[f.id]&&oldFabrics[f.id].sku)||"",
      archived:f.is_active===false,reserved:reservedByFabric[f.id]||0})),
    customers:customers.map(c=>({id:c.id,name:c.name,phone:c.phone||"",line:c.line_id||"",note:c.note||"",
      email:c.email||"",address:c.address||"",
      vip:c.vip_level==="vip"?"VIP":c.vip_level==="vvip"?"VVIP":"",consentAt:c.pdpa_consent_at,
      measurements:measurements.filter(m=>m.customer_id===c.id)
        .sort((a,b)=>a.measured_at<b.measured_at?-1:1).map(m=>{
          const r={id:m.id,date:m.measured_at,unit:m.unit,note:m.note||""};
          SB_MEAS.forEach(([k,col])=>{if(m[col]!=null)r[k]=num(m[col])});return r})})),
    orders:orders.map(o=>{const _arch=(o.measurement_snapshot||{})._archive;
      const _localArch=oldArchOrders[o.id];
      const _moneyOk=o.production_status==="delivered"&&num(o.total_amount)-num(o.amount_paid)<=0;
      const _archived=!!((_arch||(firstPull&&_localArch))&&_moneyOk);
      if((_arch||_localArch)&&!_moneyOk)preservedLocal=true;
      if(firstPull&&_localArch&&!_arch)preservedLocal=true;
      return{id:o.id,no:o.order_no,clientTxnId:o.client_txn_id,customerId:o.customer_id,
      archived:_archived,archivedAt:_archived?((_arch&&_arch.at)||(_localArch&&_localArch.archivedAt)):undefined,
      archivedBy:_archived?((_arch&&_arch.by)||(_localArch&&_localArch.archivedBy)||""):undefined,
      archivedSource:_archived?((_arch&&_arch.source)||(_localArch&&_localArch.archivedSource)||"manual"):undefined,
      archivedReason:_archived?((_arch&&_arch.reason)||(_localArch&&_localArch.archivedReason)||""):undefined,
      archiveConflict:!!((_arch||_localArch)&&!_moneyOk),
      status:SB_STATUS_REV[o.production_status]||"New",
      paymentStatus:o.payment_status==="deposit_paid"?"deposit":o.payment_status,
      total:num(o.total_amount),subtotal:num(o.subtotal),discount:num(o.discount_amount),paid:num(o.amount_paid),fittingDate:o.fitting_date||"",
      deliveryDate:o.delivery_date||"",tailor:(o.note||"").replace(/^Tailor: /,""),
      approved:!!o.quotation_approved_at,createdAt:(o.created_at||"").slice(0,10),
      snapshot:o.measurement_snapshot||{},
      revisions:sbMergeRevisions(cloudRevisions[o.id],
        (oldRevisions[o.id]||[]).filter(r=>!(cloudRevisions[o.id]||[])
          .some(c=>sbRevKey(c)===sbRevKey(r))&&(firstPull&&(preservedLocal=true),true))),
      garments:garments.filter(g=>g.order_id===o.id).sort((a,b)=>a.sort_order-b.sort_order).map(g=>{
        const spec={...(g.design_spec||{})};delete spec._custody;
        const _sf=spec._shopFabric;delete spec._shopFabric;
        const custody=sbCustodyFromRow(g,oldCustody[g.id]);
        if(custody&&oldCustody[g.id]&&!(g.design_spec&&g.design_spec._custody)
          &&g.customer_fabric_received_meters==null&&firstPull)preservedLocal=true;
        return{id:g.id,type:g.garment_type,fee:num(g.tailoring_fee),spec,
        fabricSource:g.fabric_source==="customer"?"customer":"shop",fabricId:g.fabric_id,
        fabricMeters:num(g.fabric_meters)||(_sf?num(_sf.meters):0),
        fabricPrice:_sf?num(_sf.price):0,
        fabricCharge:num(g.fabric_charge)||(_sf?num(_sf.charge):0),materialCost:num(g.material_cost),
        labourCost:num(g.labour_cost),custody,photos:oldPhotos[g.id]||[]}}),
      alterations:(garments.find(g=>g.order_id===o.id)||{}).alteration_history||[],
      qc:(garments.find(g=>g.order_id===o.id)||{}).qc_checklist||{stitch:false,size:false,closure:false,clean:false,iron:false},
      payments:payments.filter(p=>p.order_id===o.id).map(p=>({id:p.id,clientTxnId:p.client_txn_id,
        amount:num(p.amount),method:SB_METHOD_REV[p.method]||"Cash",
        date:(p.paid_at||"").slice(0,10),note:p.note||"",payRef:p.bank_ref||"",
        status:p.status||"verified",verified:p.status==="verified",
        verifiedAt:p.verified_at||(oldPayments[p.id]&&oldPayments[p.id].verifiedAt)||null,
        receivedBy:p.received_by||null,verifiedBy:p.verified_by||null}))}}),
    sales:sales.map(s=>{const _m=/\[ARCHIVED:([^\]]+)\]/.exec(String(s.note||""));
      const _localArch=oldArchSales[s.id];
      if(firstPull&&_localArch&&!_m)preservedLocal=true;
      return{id:s.id,clientTxnId:s.client_txn_id,no:s.sale_no,
      archived:!!(_m||(firstPull&&_localArch)),
      archivedAt:_m?_m[1]:(_localArch&&_localArch.archivedAt),
      archivedCloseId:_localArch&&_localArch.archivedCloseId,
      date:(s.sold_at||"").slice(0,10),at:s.sold_at,status:s.status,
      refunded:refunds.filter(r=>r.sale_id===s.id&&r.status==="completed").reduce((a,r)=>a+num(r.amount),0),
      items:items.filter(i=>i.sale_id===s.id).map(i=>({pid:i.product_id,name:i.name_snapshot,
        size:i.size_snapshot,color:i.color_snapshot,qty:i.qty,price:num(i.unit_price)})),
      total:num(s.total_amount),subtotal:num(s.subtotal),discount:num(s.discount_amount),
      method:SB_METHOD_REV[s.payment_method]||"Cash",
      cashier:(oldSales[s.id]&&oldSales[s.id].cashier)||
        (s.client_txn_id&&oldSales["txn:"+s.client_txn_id]&&oldSales["txn:"+s.client_txn_id].cashier)||
        (sbProfile&&s.cashier_id===sbProfile.id?
          (sbProfile.display_name||sbProfile.role||""):""),
      cashierId:s.cashier_id||null,
      buyerName:(oldSales[s.id]&&oldSales[s.id].buyerName)||
        String(s.note||"").replace(/\s*\[ARCHIVED:[^\]]+\]/,"").replace(/^Buyer: /,"").split(" TaxID:")[0]||"",
      payRef:(payments.find(p=>p.sale_id===s.id)||{}).bank_ref||
        (oldSales[s.id]&&oldSales[s.id].payRef)||"",
      verified:(()=>{const p=payments.find(x=>x.sale_id===s.id);
        return p?p.status==="verified":!!(oldSales[s.id]&&oldSales[s.id].verified)})()}}),
    /* only completed rows are real refunds; pending/rejected = requests */
    refunds:refunds.filter(r=>r.status==="completed").map(r=>{const o=orders.find(x=>x.id===r.order_id),s=sales.find(x=>x.id===r.sale_id);
      const meta=sbParseRefundNote(r.note);
      return{id:r.id,clientTxnId:r.client_txn_id,date:(r.created_at||"").slice(0,10),
        type:o?"order":"sale",refNo:(meta&&meta.refNo)||(o?o.order_no:s?s.sale_no:""),amount:num(r.amount),
        method:SB_METHOD_REV[r.method]||"Cash",reason:r.reason,
        condition:meta?meta.condition:undefined,restock:!!r.restock,by:(meta&&meta.decidedBy)||""}}),
    refundRequests:(()=>{const cloud=refunds
        .filter(r=>r.status!=="completed"||sbParseRefundNote(r.note))
        .map(r=>sbRefundRequestFromRow(r,sales,orders));
      const cloudIds=new Set(cloud.map(r=>sbId("refund",r.id)));
      const localOnly=oldRefundReqs.filter(r=>!cloudIds.has(sbId("refund",r.id)));
      if(localOnly.length&&firstPull)preservedLocal=true;
      return[...localOnly,...cloud]
        .sort((a,b)=>String(b.at)<String(a.at)?-1:1)})(),
    cashSessions:cash.map(s=>({id:s.id,date:(s.opened_at||"").slice(0,10),openedAt:s.opened_at,
      openingFloat:num(s.opening_cash),closedAt:s.closed_at,expected:s.expected_cash!=null?num(s.expected_cash):undefined,
      counted:s.counted_cash!=null?num(s.counted_cash):undefined,
      variance:s.difference_amount!=null?num(s.difference_amount):undefined,note:s.note||""})),
    stockMoves:moves.map(m=>{const v=variants.find(x=>x.id===m.variant_id);
        const p=v?products.find(x=>x.id===v.product_id):null;
        const f=fabrics.find(x=>x.id===m.fabric_id);
        return{id:m.id,item:p?`${p.name} ${v.size}/${v.color}`:f?"ပိတ်စ "+f.name:"-",
          change:num(m.qty_change),reason:m.note||m.reason,date:(m.created_at||"").slice(0,10),by:(oldMoves[m.id]&&oldMoves[m.id].by)||""}}),
    audit:audit.length?audit.map(a=>({id:a.id,at:a.created_at,by:(oldAuditById[a.id]&&oldAuditById[a.id].by)||"",action:a.action,detail:a.reason||""})):oldAudit
  };
  migrate();
  const maxNo=(arr,prefix)=>arr.reduce((mx,x)=>Math.max(mx,parseInt(String(x.no).replace(prefix,""))||0),0);
  db.counters.sale=Math.max(db.counters.sale||2000,maxNo(db.sales,"R-"));
  db.counters.order=Math.max(db.counters.order||1000,maxNo(db.orders,"ORD-"));
  localStorage.setItem("posFashionV1",JSON.stringify(db));
  window.sbPullPreserved=!!preservedLocal;
  if(preservedLocal){sbMeta.pending=true;sbSaveMeta();
    setTimeout(()=>sbSync(false),1500)} /* upload preserved local-only rows */
  return true;
}
/* ---------- sync orchestration ---------- */
function sbScheduleRetry(){
  const wait=(sbMeta.nextRetry||0)-Date.now();
  if(wait<=0)return;
  clearTimeout(sbTimer);sbTimer=setTimeout(()=>sbSync(false),wait);
}
async function sbSync(manual){
  if(sbBusy||!sbUser||!sbProfile)return;
  if(!manual&&Date.now()<(sbMeta.nextRetry||0)){sbScheduleRetry();return}
  sbBusy=true;sbRenderBox();
  const _syncRev=(typeof localRev!=="undefined")?localRev:0;
  try{
    if(sbMeta.initializedShopId!==sbProfile.shop_id){
      /* first sync: cloud wins if it has data; empty cloud + empty local
         initializes clean; real local data uploads only via button */
      const pulled=await sbPull(_syncRev);
      const localEmpty=!db.products.length&&!db.customers.length&&!db.orders.length&&!db.sales.length;
      if(pulled||localEmpty){sbMeta.initializedShopId=sbProfile.shop_id;
        sbMeta.pending=!!window.sbPullPreserved||
          (typeof localRev!=="undefined"&&localRev!==_syncRev);
        sbMeta.lastSync=new Date().toISOString();sbMeta.lastError="";sbSaveMeta();
        if(pulled)toast("Cloud data ဆွဲယူပြီးပါပြီ");render()}
      else if(manual)toast("Cloud အလွတ်ဖြစ်နေတယ် — Settings မှာ local data တင်ရန် button နှိပ်ပါ");
    }else{
      const errs=await sbPush();
      if(errs&&errs.length){
        /* partial: keep local data (skip pull so failed records are not
           overwritten), queue retry, show exact reason */
        sbMeta.failed=errs.slice(0,50);
        sbMeta.pending=true;
        sbMeta.lastError=errs.length+" ခု မတက်ပါ · "+errs[0].short;
        sbMeta.failCount=(sbMeta.failCount||0)+1;
        const delay=Math.min(300000,15000*Math.pow(2,Math.min(5,sbMeta.failCount-1)));
        sbMeta.nextRetry=Date.now()+delay;sbSaveMeta();
        clearTimeout(sbTimer);sbTimer=setTimeout(()=>sbSync(false),delay);
        if(manual)toast("Sync တချို့ မရပါ: "+sbMeta.lastError);
        if(view!=="settings")render();
      }else{
        const _pulled=await sbPull(_syncRev);
        const _editedDuring=(typeof localRev!=="undefined"&&localRev!==_syncRev)||window.sbPullPreserved;
        sbMeta.failed=[];sbMeta.pending=!!_editedDuring;
        if(_editedDuring){clearTimeout(sbTimer);sbTimer=setTimeout(()=>sbSync(false),1500)}sbMeta.lastSync=new Date().toISOString();sbMeta.lastError="";sbMeta.failCount=0;sbMeta.nextRetry=0;sbSaveMeta();
        if(manual)toast("Sync ပြီးပါပြီ ✓"); if(_pulled&&view!=="settings")render();
      }
    }
  }catch(err){
    sbMeta.pending=true;sbMeta.lastError=String(err.message||err).slice(0,120);
    sbMeta.failCount=(sbMeta.failCount||0)+1;
    const delay=Math.min(300000,15000*Math.pow(2,Math.min(5,sbMeta.failCount-1)));
    sbMeta.nextRetry=Date.now()+delay;sbSaveMeta();
    clearTimeout(sbTimer);sbTimer=setTimeout(()=>sbSync(false),delay);
    if(manual)toast("Sync မရပါ: "+sbMeta.lastError);
    console.error(err);
  }finally{sbBusy=false;sbRenderBox();if(view==="settings")render()}
}
async function sbUploadLocal(){
  if(!sbProfile)return toast("အရင် sign in + setup လုပ်ပါ");
  if(!confirm("လက်ရှိ local data ကို cloud ဆိုင်ထဲ တင်မလား?"))return;
  sbBusy=true;
  const _upRev=(typeof localRev!=="undefined")?localRev:0;
  try{const errs=await sbPush();sbMeta.failed=(errs||[]).slice(0,50);
    sbMeta.initializedShopId=sbProfile.shop_id;
    sbMeta.pending=!!(errs&&errs.length)||
      (typeof localRev!=="undefined"&&localRev!==_upRev);
    sbMeta.lastError=errs&&errs.length?errs.length+" ခု မတက်ပါ · "+errs[0].short:"";
    if(!(errs&&errs.length))sbMeta.lastSync=new Date().toISOString();
    sbSaveMeta();
    toast(errs&&errs.length?"Sync တချို့ မရပါ: "+sbMeta.lastError:"Local data cloud တင်ပြီးပါပြီ ✓");render()}
  catch(err){sbMeta.pending=true;sbMeta.lastError=String(err.message||err).slice(0,120);sbSaveMeta();toast("တင်မရပါ: "+sbMeta.lastError)}
  finally{sbBusy=false;sbRenderBox()}
}
function sbHealthHtml(){
  const q=Array.isArray(sbMeta.quarantine)?sbMeta.quarantine:[];
  const ob=sbMeta.outbox&&typeof sbMeta.outbox==="object"?Object.values(sbMeta.outbox):[];
  const counts={};ob.forEach(x=>counts[x.state]=(counts[x.state]||0)+1);
  const errs=(sbMeta.failed||[]).slice(0,5);
  if(!q.length&&!errs.length)return `<p style="font-size:13px;color:var(--muted)">
    Sync Health v74 · quarantine 0 · synced ${counts.synced||0}</p>`;
  const rows=q.slice(0,5).map(x=>`<div style="font-size:12px;word-break:break-word">
    ⚠ ${esc(x.table)} ${esc(String(x.id).slice(0,8))} · ${esc(x.error.code||"")}
    ${esc(x.error.message||"")}${x.error.details?" · "+esc(x.error.details):""}
    ${x.error.hint?" · "+esc(x.error.hint):""}
    ${x.blocked_by_parent?" · blocked_by_parent "+esc(x.blocked_by_parent):""}</div>`).join("");
  return `<details style="margin:8px 0"><summary style="color:#b91c1c;font-size:13px">
    Sync Health v74 · quarantine ${q.length} · ${esc(JSON.stringify(counts))}</summary>
    ${rows}</details>`;
}
/* settings card */
const _vSettings=vSettings;
vSettings=function(){_vSettings();
  const grid=document.querySelector("#main .grid.cards"); if(!grid)return;
  const card=document.createElement("div");card.className="card";
  card.innerHTML=`<h2>Cloud Sync (Supabase)</h2>
   <p style="font-size:14px">${sbStatusText()}</p>
   ${sbHealthHtml()}
   <p style="font-size:13px;color:var(--muted)">Project: fashion-pos · ${SB_URL}<br>
   Sign in ဝင်ထားရင် product/customer/order/sale/payment/refund/stock/cash/audit တွေ cloud နဲ့ sync လုပ်မယ်။ Offline ဖြစ်ရင် queue ထဲ စောင့်ပြီး internet ပြန်ရရင် အလိုအလျောက် တင်မယ်။</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
   ${sbUser?`${sbProfile?`<button class="btn gold" onclick="sbSync(true)">အခု Sync</button>
     <button class="btn ghost" onclick="sbUploadLocal()">Local data ကို Cloud တင်မယ်</button>`
     :`<button class="btn gold" onclick="sbBootstrapForm()">ဆိုင် Setup</button>`}
     <button class="btn ghost" onclick="sbSignOut()">ထွက်မယ် (${esc(sbUser.email||"")})</button>`
    :`<button class="btn gold" onclick="sbAuthForm()">Sign in / Account ဖွင့်</button>`}
   </div>`;
  grid.prepend(card);
};
document.addEventListener("DOMContentLoaded",sbInit);
if(document.readyState!=="loading")sbInit();
