/* Store archive/delete: history items hide (is_active=false), no-history hard delete */
let stockArchived=false;
/* isArchived/activeProducts/activeFabrics live in core.js (initial render needs them) */
const isOwnerRole=()=>(typeof myRole==="function"?myRole():role)==="owner";
function itemHasHistory(kind,item){
 if(kind==="ready"){
  if((db.sales||[]).some(s=>(s.items||[]).some(i=>i.pid===item.id)))return true;
  if((db.stockMoves||[]).some(m=>String(m.item||"").startsWith(item.name+" ")))return true;
  if([...(db.holds||[]),...(db.tryons||[]),...(db.reservations||[])].some(h=>h.pid===item.id))return true;
  return false;
 }
 if((db.orders||[]).some(o=>(o.garments||[]).some(g=>g.fabricId===item.id)))return true;
 if((db.stockMoves||[]).some(m=>m.item==="ပိတ်စ "+item.name||m.item==="အထည်စ "+item.name||m.item===item.name))return true;
 return false;
}
function stockActionBtn(kind,id){
 if(!isOwnerRole())return "";
 const item=(kind==="ready"?db.products:db.fabrics).find(x=>x.id===id);
 if(!item)return "";
 return isArchived(item)
  ?`<button class="stockact restore" onclick="event.stopPropagation();restoreItem('${kind}','${id}')" aria-label="ပြန်ပြမယ်" title="ပြန်ပြမယ်">${icon("restore")}</button>`
  :`<button class="stockact danger" onclick="event.stopPropagation();deleteItemSheet('${kind}','${id}')" aria-label="ဖျက်မယ်" title="ဖျက်မယ်">${icon("trash")}</button>`;
}
let _delCtx=null;
function deleteItemSheet(kind,id){
 if(!isOwnerRole())return toast("ခွင့်မရှိပါ");
 const item=(kind==="ready"?db.products:db.fabrics).find(x=>x.id===id);
 if(!item)return;
 const hist=itemHasHistory(kind,item);
 _delCtx={kind,id,hist};
 const thumb=kind==="ready"&&item.photo?`<img src="${esc(item.photo)}" alt="">`:icon(kind==="ready"?"shirt":"ruler");
 openModal(`<div class="delsheet">
  <span class="prodthumb big">${thumb}</span>
  <h2>${esc(item.name)}</h2>
  <p>${hist?"ဖျောက်ထားမယ်":"အပြီးဖျက်မယ်"}</p>
  <div class="formactions">
   <button class="btn ghost" onclick="closeModal()">မလုပ်</button>
   <button class="btn dangerfill" onclick="confirmDeleteItem()">${icon(hist?"archive":"trash")} ${hist?"ဖျောက်ထားမယ်":"အပြီးဖျက်မယ်"}</button>
  </div></div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet");
}
function confirmDeleteItem(){
 if(!_delCtx||!isOwnerRole())return;
 const {kind,id,hist}=_delCtx;_delCtx=null;
 const arr=kind==="ready"?db.products:db.fabrics;
 const item=arr.find(x=>x.id===id);if(!item)return closeModal();
 if(hist){
  item.archived=true;
  audit(kind==="ready"?"PRODUCT_ARCHIVE":"FABRIC_ARCHIVE",item.name);
 }else{
  const ix=arr.findIndex(x=>x.id===id);arr.splice(ix,1);
  db.deletedItems=db.deletedItems||[];
  if(!db.deletedItems.some(d=>d.kind===kind&&d.id===id))
   db.deletedItems.push({kind,id,at:new Date().toISOString()});
  audit(kind==="ready"?"PRODUCT_DELETE":"FABRIC_DELETE",item.name);
 }
 if(kind==="ready")cart=cart.filter(i=>i.pid!==id);
 save();closeModal();vProducts();toast(hist?"ဖျောက်ထားပြီး":"ဖျက်ပြီး");
}
function restoreItem(kind,id){
 if(!isOwnerRole())return toast("ခွင့်မရှိပါ");
 const item=(kind==="ready"?db.products:db.fabrics).find(x=>x.id===id);
 if(!item)return;
 item.archived=false;
 audit(kind==="ready"?"PRODUCT_RESTORE":"FABRIC_RESTORE",item.name);
 save();vProducts();toast("ပြန်ပြပြီး");
}
function outOfStockItems(){
 return{
  products:activeProducts().filter(p=>p.variants.reduce((a,v)=>a+(+v.stock||0),0)<=0),
  fabrics:activeFabrics().filter(f=>(f.meters-(f.reserved||0))<=0)};
}
function bulkArchiveSheet(){
 if(!isOwnerRole())return;
 const o=outOfStockItems(),n=o.products.length+o.fabrics.length;
 if(!n)return;
 openModal(`<div class="delsheet"><span class="prodthumb big">${icon("archive")}</span>
  <h2>ကုန်တာဖျောက်</h2><p>${n} ခု</p>
  <div class="formactions"><button class="btn ghost" onclick="closeModal()">မလုပ်</button>
  <button class="btn dangerfill" onclick="confirmBulkArchive()">${icon("archive")} ဖျောက်ထားမယ်</button></div></div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet");
}
function confirmBulkArchive(){
 if(!isOwnerRole())return;
 const o=outOfStockItems();
 o.products.forEach(p=>{p.archived=true;audit("PRODUCT_ARCHIVE",p.name)});
 o.fabrics.forEach(f=>{f.archived=true;audit("FABRIC_ARCHIVE",f.name)});
 cart=cart.filter(i=>!o.products.some(p=>p.id===i.pid));
 save();closeModal();vProducts();toast("ဖျောက်ထားပြီး");
}

/* ---------- Records archive (v78): paid+delivered orders, Z-closed sales.
   Archive hides from default lists only. Reports/Z/profit keep counting.
   Cloud sync without migration: order marker in measurement_snapshot._archive,
   sale marker in note [ARCHIVED:iso] (see sync.js). Restore = Owner only. */
const recRole=()=>(typeof myRole==="function")?myRole():role;
const recName=()=>(typeof sbProfile!=="undefined"&&sbProfile&&sbProfile.display_name)||ROLES[recRole()].name;
const recCanArchive=()=>["owner","cashier"].includes(recRole());
const recCanRestore=()=>recRole()==="owner";
const recQuarantined=(kind,id)=>{try{return typeof sbMeta!=="undefined"&&
  (sbMeta.quarantine||[]).some(q=>q.table===(kind==="order"?"pos_orders":"pos_sales")&&
   String(q.id)===String(id))}catch(e){return false}};
function orderArchiveBlockReason(o){
 if(!o||o.archived)return "သိမ်းထားပြီး";
 if(o.status!=="Delivered")return "မအပ်ရသေး";
 if(balOf(o)>0)return "ကျန်ငွေ "+money(balOf(o));
 if(o.paid>o.total)return "Credit ပြန်ပေးရန် "+money(o.paid-o.total);
 if((db.fittings||[]).some(f=>f.orderId===o.id&&f.status==="booked"))return "Fitting ကျန်";
 if((db.refundRequests||[]).some(r=>r.status==="pending"&&(r.refNo===o.no||r.orderId===o.id)))
  return "Refund စောင့်နေ";
 if(recQuarantined("order",o.id))return "Sync မပြီးသေး";
 return "";
}
const orderArchiveEligible=o=>!orderArchiveBlockReason(o);
const saleCloseRec=s=>(db.dayCloses||[]).find(c=>c.date===s.date);
const saleLateClosed=s=>{const c=saleCloseRec(s);return !!s&&!s.archived&&!!c&&!s.archivedCloseId&&
  (!s.at||String(s.at)>String(c.closedAt||""))&&s.date<=today()&&
  !(db.sales||[]).some(x=>x.id===s.id&&x.archivedCloseId)};
const lateClosedSales=()=>(db.sales||[]).filter(s=>saleCloseRec(s)&&!s.archived&&
  s.at&&String(s.at)>String(saleCloseRec(s).closedAt||""));
const saleArchiveEligible=s=>!!s&&!s.archived&&!!saleCloseRec(s)&&!lateClosedSales().includes(s);
const eligibleArchiveRecords=()=>({
 orders:(db.orders||[]).filter(orderArchiveEligible),
 sales:(db.sales||[]).filter(saleArchiveEligible)});
const eligibleArchiveCount=()=>{const e=eligibleArchiveRecords();return e.orders.length+e.sales.length};
function setRecordArchived(kind,rec,on,source,reason){
 rec.archived=!!on;
 if(on){rec.archivedAt=new Date().toISOString();rec.archivedBy=recName();
  rec.archivedSource=source||"manual";rec.archivedReason=reason||""}
 else{delete rec.archivedAt;delete rec.archivedBy;delete rec.archivedCloseId;
  delete rec.archivedSource;delete rec.archivedReason}
 if(kind==="order"){rec.snapshot=rec.snapshot||{};
  if(on)rec.snapshot._archive={at:rec.archivedAt,by:rec.archivedBy,
   source:rec.archivedSource,reason:rec.archivedReason};
  else delete rec.snapshot._archive}
}
let _archUndo=null;
function toastArchiveUndo(msg,items){
 _archUndo=items;
 const r=$("#toastroot");
 r.innerHTML=`<div class="toast"><span>${esc(msg)}</span><button type="button" onclick="undoArchive()">ပြန်ယူမယ်</button></div>`;
 clearTimeout(_toastT);_toastT=setTimeout(()=>{r.innerHTML="";_archUndo=null},6000);
}
function undoArchive(){
 if(!_archUndo)return;
 const items=_archUndo;_archUndo=null;clearTimeout(_toastT);$("#toastroot").innerHTML="";
 items.forEach(({kind,id})=>{
  const rec=(kind==="order"?db.orders:db.sales).find(x=>x.id===id);
  if(rec&&rec.archived){setRecordArchived(kind,rec,false);
   audit(kind==="order"?"ORDER_RESTORE":"SALE_RESTORE",rec.no+" (undo)")}});
 save();closeModal();render();toast("ပြန်ယူပြီး");
}
function archiveRecord(kind,id,auto){
 const rec=(kind==="order"?db.orders:db.sales).find(x=>x.id===id);
 if(!rec)return false;
 if(rec.archived)return true;
 if(kind==="order"&&!orderArchiveEligible(rec))
  return toast("အပ်ပြီး + ကျန်ငွေ မရှိမှပဲ သိမ်းလို့ရတယ်"),false;
 if(kind==="sale"&&!saleArchiveEligible(rec)){
  if(!(auto==="exception"&&recRole()==="owner"&&saleCloseRec(rec)))
   return toast("စာရင်းပိတ် (Z) ပြီးမှပဲ သိမ်းလို့ရတယ်"),false;
  audit("SALE_ARCHIVE_EXCEPTION",rec.no+" late closed-period reviewed");}
 if(!auto&&!recCanArchive())return toast("ခွင့်မရှိပါ"),false;
 setRecordArchived(kind,rec,true,auto===true?"auto":auto==="exception"?"exception":"manual",
  kind==="order"?"paid+delivered":"z-closed");
 try{const seen=JSON.parse(localStorage.getItem("posNotifSeen")||"[]");
  if(!seen.includes(rec.id)){seen.push(rec.id);
   localStorage.setItem("posNotifSeen",JSON.stringify(seen.slice(-200)))}}catch(e){}
 audit(kind==="order"?"ORDER_ARCHIVE":"SALE_ARCHIVE",rec.no);
 save();closeModal();render();
 toastArchiveUndo(rec.no+" သိမ်းထားပြီး",[{kind,id}]);
 return true;
}
function restoreRecord(kind,id){
 if(!recCanRestore())return toast("Owner ပဲ ပြန်ထုတ်လို့ရတယ်");
 const rec=(kind==="order"?db.orders:db.sales).find(x=>x.id===id);
 if(!rec||!rec.archived)return;
 setRecordArchived(kind,rec,false);
 audit(kind==="order"?"ORDER_RESTORE":"SALE_RESTORE",rec.no);
 save();closeModal();render();toast(rec.no+" ပြန်ထုတ်ပြီး");
}
function maybeAutoArchiveOrder(id){
 const o=db.orders.find(x=>x.id===id);
 if(o&&orderArchiveEligible(o))archiveRecord("order",id,true);
}
function archiveSalesForClose(date,closeId){
 const close=(db.dayCloses||[]).find(c=>c.id===closeId);
 const list=(db.sales||[]).filter(s=>s.date===date&&!s.archived&&
   (!s.at||!close||String(s.at)<=String(close.closedAt||"")));
 list.forEach(s=>{setRecordArchived("sale",s,true,"zclose","Z "+date);s.archivedCloseId=closeId});
 if(list.length)audit("SALE_ARCHIVE",date+" Z-close "+list.length+" ဘောင်ချာ");
 return list.length;
}
function undoCloseArchive(closeId){
 if(!recCanRestore())return toast("Owner ပဲ ပြန်ထုတ်လို့ရတယ်");
 const list=(db.sales||[]).filter(s=>s.archived&&s.archivedCloseId===closeId);
 list.forEach(s=>setRecordArchived("sale",s,false));
 if(list.length)audit("SALE_RESTORE","Z-close undo "+list.length+" ဘောင်ချာ");
 save();closeModal();render();toast("ပြန်ယူပြီး "+list.length+" ဘောင်ချာ");
}
function bulkArchiveRecordsSheet(){
 if(!recCanArchive())return toast("ခွင့်မရှိပါ");
 const e=eligibleArchiveRecords(),n=e.orders.length+e.sales.length;
 if(!n)return toast("သိမ်းလို့ရတာ မရှိပါ");
 openModal(`<div class="delsheet"><span class="prodthumb big">${icon("archive")}</span>
  <h2>အားလုံး သိမ်းထား</h2>
  <p>အပ်ပြီး+ရှင်းပြီး အော်ဒါ ${e.orders.length} ခု · စာရင်းပိတ်ပြီး အရောင်း ${e.sales.length} ခု<br>
  မပါတာ: ${bulkArchiveExcludedText()}<br>
  Report ထဲမှာ ဆက်ပါမယ် — ဖျက်တာ မဟုတ်ပါ</p>
  <div class="formactions"><button class="btn ghost" onclick="closeModal()">မလုပ်</button>
  <button class="btn gold" onclick="confirmBulkArchiveRecords()">${icon("archive")} သိမ်းထား ${n} ခု</button></div></div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet");
}
function bulkArchiveExcludedText(){
 const reasons={};
 (db.orders||[]).filter(o=>!o.archived&&o.status==="Delivered").forEach(o=>{
  const r=orderArchiveBlockReason(o);if(r)reasons[r]=(reasons[r]||0)+1});
 const late=lateClosedSales().length;
 if(late)reasons["Z နောက်ဝင်"]=late;
 const parts=Object.entries(reasons).map(([r,n])=>r+" "+n);
 return parts.length?parts.join(" · "):"မရှိ";
}
function confirmBulkArchiveRecords(){
 if(!recCanArchive())return;
 const e=eligibleArchiveRecords(),items=[];let failed=0;
 e.orders.forEach(o=>{if(!orderArchiveEligible(o)){failed++;return}
  setRecordArchived("order",o,true,"bulk","paid+delivered");
  audit("ORDER_ARCHIVE",o.no);items.push({kind:"order",id:o.id})});
 e.sales.forEach(s=>{if(!saleArchiveEligible(s)){failed++;return}
  setRecordArchived("sale",s,true,"bulk","z-closed");
  audit("SALE_ARCHIVE",s.no);items.push({kind:"sale",id:s.id})});
 save();closeModal();render();
 toastArchiveUndo("သိမ်းထားပြီး "+items.length+" ခု"+(failed?" · မရတာ "+failed:""),items);
}
function sweepArchivedBalances(){
 let changed=0;
 (db.orders||[]).filter(o=>o.archived&&balOf(o)>0).forEach(o=>{
  setRecordArchived("order",o,false);o.archiveConflict=true;changed++;
  audit("ORDER_REOPEN",o.no+" balance reopen "+money(balOf(o)))});
 if(changed)save();
 return changed;
}
function archiveDetailHTML(o){
 if(o.archived)return `<div class="section archsect"><h2>${icon("archive")} သိမ်းထားပြီး</h2>
  <p class="payhist">${esc((o.archivedAt||"").slice(0,10))}${o.archivedBy?" · "+esc(o.archivedBy):""}</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap">
  ${recCanRestore()?`<button class="btn ghost" onclick="restoreRecord('order','${o.id}')">${icon("restore")} ပြန်ထုတ်မယ်</button>`:""}
  ${recCanArchive()?`<button class="btn ghost" onclick="reopenArchivedOrder('${o.id}')">Alteration ပြန်ဖွင့်</button>`:""}</div></div>`;
 if(orderArchiveEligible(o)&&recCanArchive())
  return `<div class="section archsect"><button class="btn ghost" onclick="archiveRecord('order','${o.id}')">${icon("archive")} သိမ်းထား</button></div>`;
 if(o.status==="Delivered")
  return `<div class="section archsect"><p class="payhist">${icon("archive")} သိမ်းမရသေး — ${esc(orderArchiveBlockReason(o))}</p></div>`;
 return "";
}
function showArchivedSale(id){
 const s=db.sales.find(x=>x.id===id);if(s)showReceipt(s);
}
function reopenArchivedOrder(id){
 const o=db.orders.find(x=>x.id===id);if(!o||!o.archived)return;
 if(!recCanArchive())return toast("ခွင့်မရှိပါ");
 const reason=prompt("Alteration ပြန်ဖွင့်ရန် အကြောင်းရင်း ရေးပါ:");
 if(!reason||!reason.trim())return toast("အကြောင်းရင်း မရေးရင် မဖွင့်ပါ");
 setRecordArchived("order",o,false);o.status="Alteration";
 o.revisions=o.revisions||[];o.revisions.push({at:new Date().toISOString(),by:recName(),
  note:"Archive မှ Alteration ပြန်ဖွင့်: "+reason.trim(),oldTotal:o.total,newTotal:o.total});
 audit("ORDER_REOPEN",o.no+" "+reason.trim());save();closeModal();render();
 toast(o.no+" Alteration ပြန်ဖွင့်ပြီး");
}
let archLimit=20,_archQ=null;
function archMore(){archLimit+=20;vOrders()}
function archiveViewHTML(q){
 sweepArchivedBalances();
 if(q!==_archQ){_archQ=q;archLimit=20}
 const tailor=recRole()==="tailor";
 const match=(...parts)=>!q||parts.join(" ").toLowerCase().includes(q);
 const orders=(db.orders||[]).filter(o=>o.archived&&
   match(o.no,custName(o.customerId),(custOf(o.customerId)||{}).phone||"",
     o.deliveryDate||"",o.createdAt||"",(o.garments||[]).map(g=>g.type).join(" ")))
  .sort((a,b)=>String(b.archivedAt||b.deliveryDate||"").localeCompare(String(a.archivedAt||a.deliveryDate||"")));
 const sales=tailor?[]:(db.sales||[]).filter(s=>s.archived&&
   match(s.no,s.date||"",s.method||"",s.buyerName||"",
     (s.items||[]).map(i=>i.name).join(" ")))
  .sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
 const oShow=orders.slice(0,archLimit);
 const sShow=sales.slice(0,Math.max(0,archLimit-oShow.length));
 const orderRows=oShow.map(o=>`<div class="grow archrow">
   <button class="gmain" onclick="orderDetail('${o.id}')">
    <span class="gtitle"><span class="gtxt">${esc(custName(o.customerId))} · ${esc(garmentTypes(o)[0])}</span>${garmentChip(o)}</span>
    <span class="gsub"><span>${esc(o.no)}</span><span class="stchip gray">သိမ်းထား</span><span>${fmtDate(o.deliveryDate)}</span></span></button>
   ${tailor?"":`<span class="gright"><span class="gamt">${money(o.total)}</span><span class="gmeta">ရှင်းပြီး</span></span>`}
   <button class="iconact" aria-label="Slip ပြန်ထုတ်" title="Slip ပြန်ထုတ်"
     onclick="event.stopPropagation();printOrderSlip('${o.id}')">${icon("receipt")}</button>
   ${recCanRestore()?`<button class="iconact" aria-label="ပြန်ထုတ်မယ်" title="ပြန်ထုတ်မယ်"
     onclick="event.stopPropagation();restoreRecord('order','${o.id}')">${icon("restore")}</button>`:""}
  </div>`).join("");
 const saleRows=sShow.map(s=>`<div class="grow archrow">
   <button class="gmain" onclick="showArchivedSale('${s.id}')">
    <span class="gtitle"><span class="gtxt">${esc(s.no)} · ${esc(s.method||"")}</span></span>
    <span class="gsub"><span class="stchip gray">သိမ်းထား</span><span>${fmtDate(s.date)}</span><span>${(s.items||[]).map(i=>esc(i.name)+" x"+i.qty).join(", ")}</span></span></button>
   <span class="gright"><span class="gamt">${money(s.total)}</span></span>
   <button class="iconact" aria-label="ဘောင်ချာ ပြန်ထုတ်" title="ဘောင်ချာ ပြန်ထုတ်"
     onclick="event.stopPropagation();showArchivedSale('${s.id}')">${icon("receipt")}</button>
   ${s.total-(s.refunded||0)>0?`<button class="btn small danger"
     onclick="event.stopPropagation();refundSale('${s.id}')">Refund</button>`:""}
   ${recCanRestore()?`<button class="iconact" aria-label="ပြန်ထုတ်မယ်" title="ပြန်ထုတ်မယ်"
     onclick="event.stopPropagation();restoreRecord('sale','${s.id}')">${icon("restore")}</button>`:""}
  </div>`).join("");
 if(!orders.length&&!sales.length)
  return `<div class="empty">${q?"မတွေ့ပါ":"သိမ်းထားတာ မရှိပါ"}</div>`;
 const total=orders.length+sales.length;
 return sect13(`သိမ်းထားတဲ့ အော်ဒါ <span class="cnt">${orders.length}</span>`,orderRows)
  +(tailor?"":sect13(`သိမ်းထားတဲ့ အရောင်း <span class="cnt">${sales.length}</span>`,saleRows))
  +(total>archLimit?`<button class="btn ghost" style="width:100%;margin-top:10px" onclick="archMore()">ထပ်ပြ (${total-archLimit} ခု ကျန်)</button>`:"");
}
