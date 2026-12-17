/* Store archive/delete: history items hide (is_active=false), no-history hard delete */
let stockArchived=false;
const isArchived=x=>!!(x&&x.archived);
const activeProducts=()=>(db.products||[]).filter(p=>!isArchived(p));
const activeFabrics=()=>(db.fabrics||[]).filter(f=>!isArchived(f));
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
