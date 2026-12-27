function exportData(){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:"application/json"}));a.download="atelier-pos-backup-"+today()+".json";a.click();toast("Backup ထုတ်ပြီး")}
function clearLocalData(){if(confirm("ဒီ device က local data အကုန် ရှင်းမလား? Cloud data မပျက်ပါ၊ ပြန် sync ဆွဲယူမယ်။")){localStorage.removeItem("posFashionV1");localStorage.removeItem("posSyncMeta");location.reload()}}
/* ---------- Modal / PIN ---------- */
function openModal(html){const _mr=$("#modalroot");const _mh=`<div class="modalwrap" onclick="if(event.target===this)closeModal()"><div class="modal" role="dialog" aria-modal="true"><button class="closebtn" onclick="closeModal()" aria-label="ပိတ်မယ်">✕</button>${html}</div></div>`;if(_mr.innerHTML===_mh)return;_mr.innerHTML=_mh;enhanceTables(_mr);
 /* a11y: label dialog by its heading, move focus inside (Esc handled below) */
 const _m=_mr.querySelector(".modal");if(!_m)return;
 const _h=_m.querySelector("h1,h2,h3");
 if(_h){if(!_h.id)_h.id="modaltitle";_m.setAttribute("aria-labelledby",_h.id)}
 else _m.setAttribute("aria-label","Dialog");
 const _f=_m.querySelector('button:not(.closebtn),input:not([type="hidden"]),select,textarea,a[href],[tabindex]:not([tabindex="-1"])')||_m.querySelector(".closebtn");
 if(_f)_f.focus()}
function closeModal(){const r=$("#modalroot");if(r.innerHTML)r.innerHTML=""}
document.addEventListener("keydown",e=>{if(e.key==="Escape"){const r=$("#modalroot");if(r&&r.innerHTML)closeModal()}});
/* ===== Production upgrade layer ===== */
const LANG_KEY="posLang";let lang=localStorage.getItem(LANG_KEY)||"my";
const I18N={dashboard:["Dashboard","แดชบอร์ด"],pos:["အရောင်းကောင်တာ","ขายหน้าร้าน"],orders:["အပ်ထည် Orders","ออเดอร์ตัดเย็บ"],customers:["Customers","ลูกค้า"],products:["Products / Stock","สินค้า / สต็อก"],reports:["Reports","รายงาน"],settings:["Settings","ตั้งค่า"]};
function migrate(){
 if(!db||typeof db!=="object")db=emptyDb();
 const arr=k=>{db[k]=Array.isArray(db[k])?db[k].filter(x=>x&&typeof x==="object"):[]};
 ["products","fabrics","customers","orders","sales","stockMoves","refunds",
  "refundRequests","cashSessions","audit","deletedItems","fittings","tryons",
  "reservations"].forEach(arr);
 if(typeof role!=="undefined"&&!ROLES[role])role="owner";
 db.settings=(db.settings&&typeof db.settings==="object")?db.settings:
  {shopName:"Atelier Fashion Studio",address:"",promptpayId:""};
 db.counters=(db.counters&&typeof db.counters==="object")?db.counters:
  {sale:2000+db.sales.length,order:1000+db.orders.length};
 db.customers.forEach(c=>{c.measurements=Array.isArray(c.measurements)?
  c.measurements.filter(x=>x&&typeof x==="object"):[]});
 db.products.forEach(p=>{p.variants=Array.isArray(p.variants)?
  p.variants.filter(x=>x&&typeof x==="object"):[]});
 db.fabrics.forEach(f=>{if(f.reserved==null)f.reserved=0});
 db.orders.forEach(o=>{
  o.garments=Array.isArray(o.garments)?o.garments.filter(x=>x&&typeof x==="object"):[];
  o.garments.forEach(g=>{g.photos=Array.isArray(g.photos)?g.photos:[];
   g.spec=(g.spec&&typeof g.spec==="object")?g.spec:{};
   g.materialCost=g.materialCost||0;g.labourCost=g.labourCost||0;g.fabricCharge=g.fabricCharge||0});
  o.payments=Array.isArray(o.payments)?o.payments.filter(x=>x&&typeof x==="object"):[];
  o.payments.forEach(p=>p.clientTxnId=p.clientTxnId||uid());
  o.alterations=Array.isArray(o.alterations)?o.alterations:[];
  o.revisions=Array.isArray(o.revisions)?o.revisions:[]});
 db.sales.forEach(s=>{s.items=Array.isArray(s.items)?s.items.filter(x=>x&&typeof x==="object"):[];
  s.clientTxnId=s.clientTxnId||uid();s.refunded=s.refunded||0;s.status=s.status||"completed"});
}
migrate();
const _save=save;
save=function(){localRev++;try{localStorage.setItem("posLocalRev",String(localRev))}catch(e){}try{const prev=localStorage.getItem("posFashionV1");if(prev)localStorage.setItem("posFashionV1.bak",prev);
 localStorage.setItem("posFashionV1",JSON.stringify(db));idbPut(db);}catch(e){toast("⚠ သိမ်းမရပါ — storage ပြည့်နေနိုင်တယ်။ Backup export လုပ်ပါ");console.error(e)}};
function idbPut(data){try{const r=indexedDB.open("atelier-pos",1);r.onupgradeneeded=()=>r.result.createObjectStore("kv");
 r.onsuccess=()=>{const tx=r.result.transaction("kv","readwrite");tx.objectStore("kv").put(JSON.stringify(data),"db");tx.oncomplete=()=>r.result.close()}}catch(e){}}
function audit(action,detail){db.audit.unshift({id:uid(),at:new Date().toISOString(),by:ROLES[role].name,action,detail});db.audit=db.audit.slice(0,500)}
const txnId=()=> (crypto.randomUUID?crypto.randomUUID():uid()+uid());
/* money: core.js currency-aware */
function daysLeft(o){return Math.ceil((new Date(o.deliveryDate)-new Date(today()))/864e5)}
function deadlineBadge(o){if(["Delivered","Cancelled"].includes(o.status))return"";const d=daysLeft(o);
 return d<0?`<span class="badge red">${-d} ရက် ကျော်</span>`:d===0?`<span class="badge amber">ဒီနေ့ ယူရက်</span>`:d<=2?`<span class="badge amber">${d} ရက်ကျန်</span>`:`<span class="badge">${d} ရက်ကျန်</span>`}
function setLang(l){lang=l;localStorage.setItem(LANG_KEY,l);render()}
const _renderNav=renderNav;
renderNav=function(){_renderNav();$$("#nav .navbtn .navfull").forEach((el,i)=>{const v=NAV.filter(([x])=>!(role==="tailor"&&["pos","reports"].includes(x)))[i];if(v&&I18N[v[0]])el.textContent=I18N[v[0]][lang==="th"?1:0]})};

/* Dashboard actionable */
vDashboard=function(){
 const t=today(),salesToday=db.sales.filter(s=>s.date===t);
 const rev=salesToday.reduce((a,s)=>a+s.total-(s.refunded||0),0);
 const deposits=db.orders.flatMap(o=>o.payments).filter(p=>p.date===t).reduce((a,p)=>a+p.amount,0);
 const refundsToday=db.refunds.filter(r=>r.date===t).reduce((a,r)=>a+r.amount,0);
 const active=db.orders.filter(o=>!["Delivered","Cancelled"].includes(o.status));
 const overdue=active.filter(isOverdue),outstanding=active.reduce((a,o)=>a+o.total-o.paid,0);
 const appts=active.filter(o=>o.fittingDate===t||o.deliveryDate===t);
 const low=activeProducts().flatMap(p=>p.variants.map(v=>({p,v}))).filter(x=>x.v.stock<=2);
 const session=db.cashSessions.find(s=>!s.closedAt);
 $("#main").innerHTML=head(lang==="th"?"แดชบอร์ด":"Dashboard",(lang==="th"?"วันนี้ ":"ဒီနေ့ ")+fmtDate(t),
 `<button class="btn ghost kbdonly" onclick="go('pos')">အရောင်းကောင်တာ (F2)</button> <button class="btn gold" onclick="orderForm()">+ ${lang==="th"?"ออเดอร์ใหม่":"အပ်ထည် အသစ်"}</button>`)+`
 <div class="grid cards">
  <div class="card stat green click" onclick="go('reports')"><div class="label">ဒီနေ့ အရောင်း (refund နှုတ်ပြီး)</div><div class="value">${money(rev)}</div><div class="hint">${salesToday.length} ဘောင်ချာ · စရံ/ကျန်ငွေ ${money(deposits)} · refund ${money(refundsToday)}</div></div>
  <div class="card stat click" onclick="go('orders')"><div class="label">မပြီးသေး အပ်ထည်</div><div class="value">${active.length}</div><div class="hint">ရရန်ရှိငွေ ${money(outstanding)}</div></div>
  <div class="card stat red click" onclick="orderFilter='overdue';view='orders';render()"><div class="label">Overdue ရက်ကျော်</div><div class="value">${overdue.length}</div><div class="hint">${overdue.map(o=>o.no).join(", ")||"မရှိပါ"} — နှိပ်ကြည့်ပါ</div></div>
  <div class="card stat rose click" onclick="document.getElementById('appts').scrollIntoView({behavior:'smooth'})"><div class="label">ဒီနေ့ Fitting / ယူရက်</div><div class="value">${appts.length}</div><div class="hint">Cash drawer: ${session?"ဖွင့်ထား (float "+money(session.openingFloat)+")":"မဖွင့်ရသေး"}</div></div>
 </div>
 <div class="section" id="appts"><h2>ဒီနေ့ လုပ်ရမယ့်အလုပ်များ</h2>${appts.length||overdue.length?`<table><tr><th>Order</th><th>Customer</th><th>အမျိုးအစား</th><th>Status</th><th>Deadline</th><th>ကျန်ငွေ</th></tr>
 ${[...overdue,...appts.filter(o=>!overdue.includes(o))].map(o=>`<tr onclick="orderDetail('${o.id}')"><td><b>${o.no}</b></td><td>${esc(custName(o.customerId))}</td><td>${o.fittingDate===t?"Fitting":o.deliveryDate===t?"ယူရက်":"Overdue"}</td><td>${statusBadge(o)} ${payBadge(o)}</td><td>${deadlineBadge(o)}</td><td>${money(o.total-o.paid)}</td></tr>`).join("")}</table>`:`<div class="empty">ဒီနေ့ ရက်ချိန်း မရှိပါ</div>`}</div>
 <div class="section"><h2>သတိပေးချက်များ</h2><div class="card">
 ${low.map(x=>`<div class="alertrow click" onclick="go('products')"><span class="adot amber"></span><p><b>${esc(x.p.name)}</b> (${x.v.size}/${esc(x.v.color)}) လက်ကျန် ${x.v.stock}</p></div>`).join("")}
 ${activeFabrics().filter(f=>f.meters-(f.reserved||0)<3).map(f=>`<div class="alertrow click" onclick="go('products')"><span class="adot amber"></span><p>ပိတ်စ <b>${esc(f.name)}</b> သုံးလို့ရ ${fmtFabric(f.meters-(f.reserved||0))} (reserve ${fmtFabric(f.reserved||0)})</p></div>`).join("")}
 ${!low.length?"<p>Stock သတိပေးချက် မရှိပါ</p>":""}</div></div>`;
};

/* POS: verified payment, tax fields, duplicate guard */
let checkoutBusy=false;
const _vPOS=vPOS;
vPOS=function(){_vPOS();
 const cartEl=document.querySelector(".cart");
 if(cartEl){cartEl.insertAdjacentHTML("beforeend",`
 <div class="formgrid" style="margin-top:12px">
 
 <div class="field"><label>Tax ID</label><input type="text" id="buyerTaxId" placeholder="13 digits"></div></div>
 ${payMethod!=="Cash"?`<div class="field"><label>Ref *</label><input type="text" id="payRef" placeholder="Ref"></div>
 <label class="checkrow"><input type="checkbox" id="payVerified"> ငွေဝင်ပြီး *</label>`:`<div class="field"><label>လက်ခံငွေ</label><input type="number" id="cashGiven" min="0" oninput="document.getElementById('changeOut').textContent=money(Math.max(0,(+this.value||0)-${cart.reduce((a,i)=>a+i.price*i.qty,0)}))"></div>
 <div class="totalrow"><span>အမ်းငွေ</span><b id="changeOut">${money(0)}</b></div>`}
 <p class="kbdhint">Keyboard: <b>/</b> ရှာ · <b>Enter</b> ပထမပစ္စည်း cart ထည့် · <b>Ctrl+Enter</b> ငွေရှင်း</p>`)}
 const s=document.querySelector(".search");if(s&&document.activeElement!==s&&!searchQ)s.focus();
};
checkout=function(){
 if(checkoutBusy||!cart.length)return;
 if(payMethod!=="Cash"){const ref=(document.getElementById("payRef")||{}).value?.trim();
  if(!ref||!document.getElementById("payVerified")?.checked)return toast("Payment reference + ငွေဝင်ပြီး အမှန်ခြစ်ပါ")}
 else{/* v83: cash must cover discounted total; no pay sheet = open it, never bypass */
  const payable=(typeof cartTotal==="function")?cartTotal():cart.reduce((a,i)=>a+i.price*i.qty,0);
  const cg=document.getElementById("cashGiven");
  if(!cg){if(typeof openPaySheet==="function")openPaySheet();return toast("လက်ခံငွေ ထည့်ပါ")}
  const given=(typeof parseNum==="function")?parseNum(cg.value):(+cg.value||0);
  if(given<payable)return toast("လက်ခံငွေ မပြည့်သေးပါ — လို "+money(payable-given)+" (ကျသင့် "+money(payable)+")")}
 for(const i of cart){const p=db.products.find(x=>x.id===i.pid);
  const v=p&&(p.variants||[]).find(x=>x.size===i.size&&x.color===i.color);
  if(!v||v.stock<i.qty)return toast("Stock မလုံလောက်: "+i.name)}
 checkoutBusy=true;
 try{
 const total=cart.reduce((a,i)=>a+i.price*i.qty,0);
 const no="R-"+(++db.counters.sale);
 const sale={id:uid(),clientTxnId:txnId(),no,date:today(),at:new Date().toISOString(),status:"completed",refunded:0,
  items:cart.map(i=>({pid:i.pid,name:`${i.name} (${i.size}/${i.color})`,size:i.size,color:i.color,qty:i.qty,price:i.price})),
  total,method:payMethod,payRef:(document.getElementById("payRef")||{}).value||"",
  buyerName:(document.getElementById("buyerName")||{}).value||"",
  cashier:ROLES[role].name};
 cart.forEach(i=>{const p=db.products.find(x=>x.id===i.pid);const v=p.variants.find(x=>x.size===i.size&&x.color===i.color);
  v.stock-=i.qty;db.stockMoves.unshift({id:uid(),item:`${p.name} ${i.size}/${i.color}`,change:-i.qty,reason:"ရောင်းချ "+no,date:today(),by:ROLES[role].name})});
 db.sales.unshift(sale);audit("SALE",no+" "+money(total)+" "+payMethod);cart=[];save();
 showReceipt(sale);toast("ရောင်းပြီး "+no);
 }finally{checkoutBusy=false} /* save/receipt throw must never block Charge */
};
showReceipt=function(s){
 openModal(`<h2>ဘောင်ချာ ${s.no}</h2><div class="receipt">${esc(db.settings.shopName)}
${esc(db.settings.address||"")}
${s.no} · ${fmtDate(s.date)}
${s.items.map(i=>`${esc(i.name)}\n  x${i.qty}  ${money(i.price*i.qty)}`).join("\n")}
--------------------------------
စုစုပေါင်း: ${money(s.total)}
ငွေရှင်းနည်း: ${s.method}${s.payRef?" · Ref "+esc(s.payRef):""}
ကျေးဇူးတင်ပါတယ် / ขอบคุณค่ะ</div>
<div style="display:flex;gap:10px;margin-top:16px"><button class="btn ghost" style="flex:1" onclick="window.print()">Print</button>
<button class="btn gold" style="flex:1" onclick="closeModal();render()">ပြီးပြီ</button></div>`)};

/* Orders: filters, list/kanban, deadline */
let orderViewMode="kanban";
const _vOrders=vOrders;
vOrders=function(){
 if(orderFilter==="overdue"){const list=db.orders.filter(isOverdue);
  $("#main").innerHTML=head("Overdue Orders","ရက်ကျော် အပ်ထည်များ",`<button class="btn ghost" onclick="orderFilter='all';vOrders()">အားလုံးကြည့်</button>`)+orderTable(list);return}
 _vOrders();
 const tb=document.querySelector(".toolbar");
 if(tb){tb.insertAdjacentHTML("beforeend",`<button class=\"btn ghost small\" onclick="orderViewMode=orderViewMode==='kanban'?'list':'kanban';vOrders()">${orderViewMode==="kanban"?"List view":"Kanban view"}</button> <button class=\"btn ghost small\" onclick="orderFilter='overdue';vOrders()">Overdue သာ</button>`);
  if(orderViewMode==="list"&&orderFilter==="all"&&!searchQ){const k=document.querySelector(".kanban");
   if(k)k.outerHTML=orderTable(db.orders)}}
};
orderCard=function(o){return `<div class="ocard ${isOverdue(o)?"overdue":""}" onclick="orderDetail('${o.id}')">
 <div style="display:flex;justify-content:space-between;gap:6px"><b>${o.no}</b>${deadlineBadge(o)}</div>
 <div>${esc(custName(o.customerId))}</div>
 <div style="font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(garmentSummary(o))}</div>
 <div style="font-size:13px">Fitting ${fmtDate(o.fittingDate)} · ယူရက် ${fmtDate(o.deliveryDate)}</div>
 <div style="margin-top:6px">${payBadge(o)} <span class="badge">ကျန် ${money(o.total-o.paid)}</span></div></div>`};

/* v84: one fabric-need rule everywhere (0 means 0; missing = legacy 2m) */
function fabricNeed(g){return g.fabricMeters==null?2:(+g.fabricMeters||0)}
/* Order save: fabric reservation + costing + audit */
const _saveOrder=saveOrder;
saveOrder=function(e){const before=db.orders.length;const r=_saveOrder(e);
 if(db.orders.length>before){const o=db.orders[0];o.no="ORD-"+(++db.counters.order);
  o.garments.forEach(g=>{g.photos=g.photos||[];
   if(g.fabricSource==="shop"){const f=db.fabrics.find(x=>x.id===g.fabricId);
    if(f){const need=fabricNeed(g);f.reserved=(f.reserved||0)+need;
     db.stockMoves.unshift({id:uid(),item:"ပိတ်စ "+f.name,change:-need,reason:"Reserve "+o.no,date:today(),by:ROLES[role].name})}}});
  o.payments.forEach(p=>{p.clientTxnId=txnId()});
  audit("ORDER_CREATE",o.no+" "+money(o.total));save();view="orders";render()}
 return r};
const _setStatus=setStatus;
setStatus=function(id,s){const o=db.orders.find(x=>x.id===id),old=o.status;
 if(s==="Cancelled"&&old!=="Cancelled")return cancelOrder(id);
 if(s==="Delivered"&&old!=="Delivered"){o.garments.forEach(g=>{if(g.fabricSource==="shop"){const f=db.fabrics.find(x=>x.id===g.fabricId);
   if(f){f.reserved=Math.max(0,(f.reserved||0)-fabricNeed(g));f.meters=Math.max(0,f.meters-fabricNeed(g))}}})}
 _setStatus(id,s);audit("ORDER_STATUS",o.no+" "+old+" → "+s);save()};
function cancelOrder(id){const o=db.orders.find(x=>x.id===id);
 openModal(`<h2>${o.no} ဖျက်သိမ်းရန်</h2><p>ရှင်းပြီး ${money(o.paid)} · စရံ ပြန်အမ်းမယ့် ပမာဏ ထည့်ပါ (policy အရ 0 လည်း ရတယ်)</p>
 <form onsubmit="return doCancelOrder(event,'${id}')">
 <div class="field"><label>Refund ပမာဏ (${curSym()})</label><input type="number" name="refund" min="0" max="${o.paid}" value="0"></div>
 <div class="field"><label>နည်း</label><select name="method"><option>Cash</option><option>PromptPay</option><option>Bank Transfer</option></select></div>
 <div class="field"><label>အကြောင်းရင်း</label><input type="text" name="reason" required></div>
 <button class="btn danger" style="width:100%">Order ဖျက်သိမ်းမယ်</button></form>`)}
function doCancelOrder(e,id){e.preventDefault();const f=new FormData(e.target),o=db.orders.find(x=>x.id===id);
 if(!o||o.status==="Cancelled")return toast("Order ဖျက်ပြီးသားပါ"),false;
 const amt=(typeof parseNum==="function")?parseNum(f.get("refund")):(+f.get("refund")||0);
 /* v83: refund can never exceed amount actually paid (HTML max is bypassable) */
 if(amt<0||amt>Math.max(0,o.paid))return toast("Refund က ရှင်းပြီးငွေ "+money(o.paid)+" ထက် မကျော်ရပါ"),false;
 o.garments.forEach(g=>{if(g.fabricSource==="shop"){const fb=db.fabrics.find(x=>x.id===g.fabricId);
  if(fb)fb.reserved=Math.max(0,(fb.reserved||0)-fabricNeed(g))}});
 o.status="Cancelled";
 if(amt>0){db.refunds.unshift({id:uid(),clientTxnId:txnId(),date:today(),type:"order",refNo:o.no,amount:amt,method:f.get("method"),reason:f.get("reason"),by:ROLES[role].name});
  o.paid=Math.max(0,o.paid-amt);o.paymentStatus=o.paid<=0?"refunded":"deposit"}
 audit("ORDER_CANCEL",o.no+" refund "+money(amt)+" "+f.get("reason"));save();closeModal();render();toast(o.no+" ဖျက်ပြီး");return false}
const _addPayment=addPayment;
addPayment=function(e,id){const o=db.orders.find(x=>x.id===id),before=o.paid;const r=_addPayment(e,id);
 if(o.paid>before){const p=o.payments[o.payments.length-1];p.clientTxnId=txnId();p.verified=true;
  audit("ORDER_PAYMENT",o.no+" "+money(o.paid-before)+" "+p.method);save();
  if(typeof maybeAutoArchiveOrder==="function")maybeAutoArchiveOrder(id)}return r};

/* Photo upload + costing in order detail */
const _orderDetail=orderDetail;
orderDetail=function(id){_orderDetail(id);const o=db.orders.find(x=>x.id===id);if(!o)return;
 const modal=document.querySelector(".modal");if(!modal)return;
 const cost=o.garments.reduce((a,g)=>a+(g.materialCost||0)+(g.labourCost||0),0);
 modal.insertAdjacentHTML("beforeend",`
 <div class="section"><h2>Design / Reference Photos</h2>
 ${o.garments.map((g,gi)=>`<div class="garmentbox"><b>${esc(g.type)}</b>
 <div class="photogrid">${(g.photos||[]).map((src,pi)=>`<figure><img src="${esc(src)}" alt="design photo"><button class="btn small danger" onclick="delPhoto('${o.id}',${gi},${pi})">ဖျက်</button></figure>`).join("")}</div>
 <label class="btn ghost small" style="margin-top:8px">+ Photo တင် (compress လုပ်ပေးမယ်)<input type="file" accept="image/*" hidden onchange="addPhoto(event,'${o.id}',${gi})"></label></div>`).join("")}
 </div>
 <div class="section"><h2>Costing / အမြတ်</h2>
 <div class="totalrow"><span>ဝင်ငွေ (quotation)</span><span>${money(o.total)}</span></div>
 ${o.garments.some(g=>fabricCharge(g)>0)?`<div class="totalrow"><span>ပိတ်စဖိုး (ပါပြီး)</span><span>${money(o.garments.reduce((a,g)=>a+fabricCharge(g),0))}</span></div>`:""}
 <div class="totalrow"><span>ပိတ်စ+ပစ္စည်း ကုန်ကျ</span><span>${money(o.garments.reduce((a,g)=>a+(g.materialCost||0),0))}</span></div>
 <div class="totalrow"><span>ချုပ်ခ လုပ်အား</span><span>${money(o.garments.reduce((a,g)=>a+(g.labourCost||0),0))}</span></div>
 <div class="totalrow grand"><span>အကြမ်းဖျင်း အမြတ်</span><span>${money(o.total-cost)}</span></div>
 <form onsubmit="return saveCosting(event,'${o.id}')" class="formgrid" style="margin-top:10px">
 ${o.garments.map((g,gi)=>`<div class="field"><label>${esc(g.type)} ပစ္စည်းဖိုး</label><input type="number" name="m${gi}" value="${g.materialCost||0}"></div>
 <div class="field"><label>${esc(g.type)} လုပ်အားခ</label><input type="number" name="l${gi}" value="${g.labourCost||0}"></div>`).join("")}
 <button class="btn ghost">Costing သိမ်း</button></form></div>
 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
 <button class="btn ghost" onclick="printOrderSlip('${o.id}')">Order Slip Print</button>
 ${o.status!=="Cancelled"?`<button class="btn danger" onclick="cancelOrder('${o.id}')">Order ဖျက်သိမ်း / Refund</button>`:""}</div>`)};
function addPhoto(e,oid,gi){const file=e.target.files[0];if(!file)return;
 const img=new Image();img.onload=()=>{const c=document.createElement("canvas");
  const scale=Math.min(1,900/img.width);c.width=img.width*scale;c.height=img.height*scale;
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  const o=db.orders.find(x=>x.id===oid);o.garments[gi].photos=o.garments[gi].photos||[];
  o.garments[gi].photos.push(c.toDataURL("image/jpeg",0.72));
  audit("PHOTO_ADD",o.no+" "+o.garments[gi].type);save();orderDetail(oid);toast("Photo သိမ်းပြီး (compressed)")};
 img.src=URL.createObjectURL(file)}
function delPhoto(oid,gi,pi){const o=db.orders.find(x=>x.id===oid);o.garments[gi].photos.splice(pi,1);save();orderDetail(oid)}
function saveCosting(e,id){e.preventDefault();const f=new FormData(e.target),o=db.orders.find(x=>x.id===id);
 o.garments.forEach((g,gi)=>{g.materialCost=+f.get("m"+gi)||0;g.labourCost=+f.get("l"+gi)||0});
 audit("COSTING",o.no);save();orderDetail(id);return false}
function printOrderSlip(id){const o=db.orders.find(x=>x.id===id);
 openModal(`<h2>Order Slip ${o.no}</h2><div class="receipt">${esc(db.settings.shopName)}
${o.no} · ${esc(custName(o.customerId))}
Fitting ${fmtDate(o.fittingDate)} · ယူရက် ${fmtDate(o.deliveryDate)}
--------------------------------
${o.garments.map(g=>esc(g.type)+"  "+money(g.fee)).join("\n")}
--------------------------------
စုစုပေါင်း ${money(o.total)} · ရှင်းပြီး ${money(o.paid)} · ကျန် ${money(o.total-o.paid)}</div>
<button class="btn gold" style="width:100%;margin-top:12px" onclick="window.print()">Print</button>`)}

/* Refunds / returns */
function refundSale(id){const s=db.sales.find(x=>x.id===id);const max=s.total-(s.refunded||0);
 openModal(`<h2>${s.no} Refund / Return</h2><p>စုစုပေါင်း ${money(s.total)} · အမ်းပြီး ${money(s.refunded||0)} · ကျန် ${money(max)}</p>
 <form onsubmit="return doRefundSale(event,'${id}')">
 <div class="field"><label>Refund ပမာဏ</label><input type="number" name="amount" min="1" max="${max}" value="${max}" required></div>
 <div class="field"><label>နည်း</label><select name="method"><option>Cash</option><option>PromptPay</option><option>Bank Transfer</option></select></div>
 <div class="field"><label>အကြောင်းရင်း</label><input type="text" name="reason" required placeholder=""></div>
 <label class="checkrow"><input type="checkbox" name="restock" checked> Stock ပြန်ထည့်</label>
 <button class="btn danger" style="width:100%">Refund အတည်ပြု</button></form>`)}
function doRefundSale(e,id){e.preventDefault();const f=new FormData(e.target),s=db.sales.find(x=>x.id===id);
 const amt=Math.min(+f.get("amount")||0,s.total-(s.refunded||0));if(amt<=0)return false;
 s.refunded=(s.refunded||0)+amt;s.status=s.refunded>=s.total?"refunded":"partially_refunded";
 if(f.get("restock")&&s.refunded>=s.total)s.items.forEach(i=>{if(!i.pid)return;const p=db.products.find(x=>x.id===i.pid);
  const v=p?.variants.find(x=>x.size===i.size&&x.color===i.color);
  const q=i.qty-(i.restocked||0); /* v83: restock each item at most once */
  if(v&&q>0){i.restocked=i.qty;v.stock+=q;db.stockMoves.unshift({id:uid(),item:i.name,change:q,reason:"Return "+s.no,date:today(),by:ROLES[role].name})}});
 db.refunds.unshift({id:uid(),clientTxnId:txnId(),date:today(),type:"sale",refNo:s.no,amount:amt,method:f.get("method"),reason:f.get("reason"),by:ROLES[role].name});
 audit("REFUND",s.no+" "+money(amt)+" "+f.get("reason"));save();closeModal();render();toast("Refund ပြီးပါပြီ "+money(amt));return false}

/* Cash sessions */
function cashExpected(session){const t=session.date;
 const cashSales=db.sales.filter(s=>s.date===t&&s.method==="Cash").reduce((a,s)=>a+s.total,0);
 const cashOrders=db.orders.flatMap(o=>o.payments).filter(p=>p.date===t&&p.method==="Cash").reduce((a,p)=>a+p.amount,0);
 const cashRefunds=db.refunds.filter(r=>r.date===t&&r.method==="Cash").reduce((a,r)=>a+r.amount,0);
 return session.openingFloat+cashSales+cashOrders-cashRefunds}
function openCash(){openModal(`<h2>Cash Drawer ဖွင့်ရန်</h2><form onsubmit="return doOpenCash(event)">
 <div class="field"><label>Opening float (${curSym()})</label><input type="number" name="float" min="0" value="1000" required></div>
 <button class="btn gold" style="width:100%">ဖွင့်မယ်</button></form>`)}
function doOpenCash(e){e.preventDefault();const f=new FormData(e.target);
 if(db.cashSessions.find(s=>!s.closedAt))return toast("Drawer ဖွင့်ထားပြီးသား"),false;
 db.cashSessions.unshift({id:uid(),date:today(),openedAt:new Date().toISOString(),openingFloat:+f.get("float")||0,openedBy:ROLES[role].name});
 audit("CASH_OPEN","float "+money(+f.get("float")));save();closeModal();render();return false}
function closeCash(){const s=db.cashSessions.find(x=>!x.closedAt);if(!s)return toast("ဖွင့်ထားတဲ့ drawer မရှိပါ");
 const exp=cashExpected(s);
 openModal(`<h2>Cash Drawer ပိတ်ရန် — Reconciliation</h2>
 <div class="totalrow"><span>Opening float</span><span>${money(s.openingFloat)}</span></div>
 <div class="totalrow grand"><span>ရှိသင့်ငွေ (Expected)</span><span>${money(exp)}</span></div>
 <form onsubmit="return doCloseCash(event)" style="margin-top:12px">
 <div class="field"><label>ရေတွက်ငွေ (${curSym()})</label><input type="number" name="counted" min="0" required></div>
 <div class="field"><label>မှတ်ချက်</label><input type="text" name="note"></div>
 <button class="btn gold" style="width:100%">ပိတ်မယ်</button></form>`)}
function doCloseCash(e){e.preventDefault();const f=new FormData(e.target),s=db.cashSessions.find(x=>!x.closedAt);
 s.expected=cashExpected(s);s.counted=+f.get("counted")||0;s.variance=s.counted-s.expected;
 s.closedAt=new Date().toISOString();s.closedBy=ROLES[role].name;s.note=f.get("note")||"";
 audit("CASH_CLOSE","expected "+money(s.expected)+" counted "+money(s.counted)+" variance "+money(s.variance));
 save();closeModal();render();toast("Drawer ပိတ်ပြီး · ကွာခြားချက် "+money(s.variance));return false}

/* Reports split */
vReports=function(){const t=today();
 const sales=db.sales.reduce((a,s)=>a+s.total,0),refunds=db.refunds.reduce((a,r)=>a+r.amount,0);
 const deposits=db.orders.flatMap(o=>o.payments).reduce((a,p)=>a+p.amount,0);
 const cashToday=db.sales.filter(s=>s.date===t&&s.method==="Cash").reduce((a,s)=>a+s.total,0)
  +db.orders.flatMap(o=>o.payments).filter(p=>p.date===t&&p.method==="Cash").reduce((a,p)=>a+p.amount,0)
  -db.refunds.filter(r=>r.date===t&&r.method==="Cash").reduce((a,r)=>a+r.amount,0);
 const active=db.orders.filter(o=>!["Delivered","Cancelled"].includes(o.status));
 const session=db.cashSessions.find(s=>!s.closedAt);
 const byMethod={};db.sales.forEach(s=>byMethod[s.method]=(byMethod[s.method]||0)+s.total);
 db.orders.flatMap(o=>o.payments).forEach(p=>byMethod[p.method]=(byMethod[p.method]||0)+p.amount);
 $("#main").innerHTML=head(lang==="th"?"รายงาน":"Reports","Revenue / Deposits / Refunds / Cash သီးခြား")+`
 <div class="grid cards">
 <div class="card stat green"><div class="label">Ready-made Revenue (gross)</div><div class="value">${money(sales)}</div><div class="hint">Refund နှုတ်ပြီး ${money(sales-refunds)}</div></div>
 <div class="card stat"><div class="label">အပ်ထည် စရံ+ကျန်ငွေ လက်ခံပြီး</div><div class="value">${money(deposits)}</div><div class="hint">ရရန်ကျန် ${money(active.reduce((a,o)=>a+o.total-o.paid,0))}</div></div>
 <div class="card stat red"><div class="label">Refunds စုစုပေါင်း</div><div class="value">${money(refunds)}</div><div class="hint">${db.refunds.length} ကြိမ်</div></div>
 <div class="card stat rose"><div class="label">ဒီနေ့ Cash လက်ခံ (net)</div><div class="value">${money(cashToday)}</div>
 <div class="hint">${Object.entries(byMethod).map(([m,v])=>m+" "+money(v)).join(" · ")}</div></div></div>
 <div class="section"><h2>Cash Drawer</h2><div class="card">
 ${session?`<p>ဖွင့်ထား — float ${money(session.openingFloat)} · ရှိသင့်ငွေ <b>${money(cashExpected(session))}</b></p>
 <button class="btn gold" onclick="closeCash()">Drawer ပိတ် / Reconcile</button>`
 :`<p>Drawer မဖွင့်ရသေးပါ</p><button class="btn gold" onclick="openCash()">Drawer ဖွင့်ရန်</button>`}
 ${db.cashSessions.filter(s=>s.closedAt).slice(0,5).map(s=>`<p style="font-size:13px;color:var(--muted)">${fmtDate(s.date)} expected ${money(s.expected)} counted ${money(s.counted)} variance <b>${money(s.variance)}</b> ${esc(s.note||"")}</p>`).join("")}
 </div></div>
 <div class="section"><h2>ဘောင်ချာများ (Refund လုပ်ရန် နှိပ်ပါ)</h2><table><tr><th>နံပါတ်</th><th>ရက်</th><th>ပစ္စည်း</th><th>ငွေ</th><th>နည်း</th><th></th></tr>
 ${db.sales.map(s=>`<tr><td><b>${s.no}</b>${s.refunded?` <span class="badge red">refund ${money(s.refunded)}</span>`:""}</td><td>${fmtDate(s.date)}</td>
 <td>${s.items.map(i=>esc(i.name)+" x"+i.qty).join(", ")}</td><td>${money(s.total)}</td><td>${s.method}${s.payRef?" · "+esc(s.payRef):""}</td>
 <td>${s.total-(s.refunded||0)>0?`<button class="btn small danger" onclick="refundSale('${s.id}')">Refund</button>`:""}</td></tr>`).join("")}</table></div>
 <div class="section"><h2>Refund မှတ်တမ်း</h2>${db.refunds.length?`<table><tr><th>ရက်</th><th>Ref</th><th>ပမာဏ</th><th>နည်း</th><th>အကြောင်း</th><th>လုပ်သူ</th></tr>
 ${db.refunds.map(r=>`<tr><td>${fmtDate(r.date)}</td><td>${r.refNo}</td><td>${money(r.amount)}</td><td>${r.method}</td><td>${esc(r.reason)}</td><td>${esc(r.by)}</td></tr>`).join("")}</table>`:`<div class="empty">Refund မရှိပါ</div>`}</div>`;
};

/* Settings: shop, lang, backup import, audit, supabase */
vSettings=function(){const s=db.settings;
 $("#main").innerHTML=head(lang==="th"?"ตั้งค่า":"Settings","ဆိုင် · Data · Security")+`
 <div class="grid cards">
 <div class="card"><h2>ဆိုင် အချက်အလက်</h2>
 <form onsubmit="return saveShop(event)">
 <div class="field"><label>ဆိုင်နာမည်</label><input name="shopName" value="${esc(s.shopName)}"></div>
 <div class="field"><label>လိပ်စာ</label><input name="address" value="${esc(s.address||"")}"></div>
 <div class="field"><label>Tax ID</label><input name="taxId" value="${esc(s.taxId||"")}"></div>
 <div class="formgrid">
 <div class="field"><label>PromptPay ID</label><input name="promptpayId" value="${esc(s.promptpayId||"")}"></div></div>
 <button class="btn gold">သိမ်း</button></form>
 <div style="margin-top:14px"><b>Language / ภาษา</b><br>
 <button class="btn small ${lang==="my"?"gold":"ghost"}" onclick="setLang('my')">မြန်မာ</button>
 <button class="btn small ${lang==="th"?"gold":"ghost"}" onclick="setLang('th')">ไทย</button>
  <button class="btn small ${lang==="en"?"gold":"ghost"}" onclick="setLang('en')">English</button></div></div>
 <div class="card"><h2>Data Backup / Restore</h2>
 
 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
 <button class="btn gold" onclick="exportData()">Backup Export</button>
 <label class="btn ghost">Restore Import<input type="file" accept=".json" hidden onchange="importData(event)"></label>
 <button class="btn ghost" onclick="clearLocalData()">Local Data ရှင်းမယ်</button></div>
 </div>
 </div>
 <div class="section"><h2>Audit Log (နောက်ဆုံး ၃၀)</h2>
 ${db.audit.length?`<table><tr><th>အချိန်</th><th>လုပ်သူ</th><th>Action</th><th>အသေးစိတ်</th></tr>
 ${db.audit.slice(0,30).map(a=>`<tr><td>${new Date(a.at).toLocaleString("en-GB")}</td><td>${esc(a.by)}</td><td><span class="badge blue">${esc(a.action)}</span></td><td>${esc(a.detail)}</td></tr>`).join("")}</table>`:`<div class="empty">Audit မရှိပါ</div>`}</div>`;
};
function saveShop(e){e.preventDefault();const f=new FormData(e.target);
 Object.assign(db.settings,{shopName:f.get("shopName"),address:f.get("address"),promptpayId:f.get("promptpayId")});
 audit("SETTINGS","shop info");save();toast("သိမ်းပြီး");return false}
exportData=function(){const payload={app:"atelier-pos",version:2,exportedAt:new Date().toISOString(),db};
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
 a.download="atelier-pos-backup-"+today()+".json";a.click();audit("BACKUP_EXPORT","");save();toast("Backup ထုတ်ပြီး")};

/* Backup import hardening: reject script/html, validate ids/photos/colors */
function sanitizeBackup(cand){
 const bad=/<\s*\/?\s*[a-z!]|javascript\s*:|data\s*:\s*text\/html|on\w+\s*=/i;
 const idOk=v=>/^[A-Za-z0-9_-]{1,80}$/.test(String(v||""));
 const photoOk=v=>typeof v==="string"&&(v===""||/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)||/^https:\/\/[^\s"'<>]+$/.test(v));
 let count=0;
 function walk(v,key){
  if(++count>200000)throw new Error("too large");
  if(Array.isArray(v)){if(v.length>20000)throw new Error("too many");v.forEach(x=>walk(x,key));return}
  if(v&&typeof v==="object"){
   for(const k of Object.keys(v)){
    if(["__proto__","constructor","prototype"].includes(k))throw new Error("bad key");
    walk(v[k],k);
   } return}
  if(typeof v==="string"){
   if(v.length>3000000)throw new Error("field too large");
   if(key==="photo"||key==="photos"||key==="src"){if(!photoOk(v))throw new Error("bad photo");return}
   if(bad.test(v))throw new Error("html/script in backup");
  }
 }
 walk(cand,"");
 for(const arr of ["products","fabrics","customers","orders","sales","stockMoves","refunds","cashSessions","audit"]){
  if(cand[arr]!=null&&!Array.isArray(cand[arr]))throw new Error("bad "+arr);
  (cand[arr]||[]).forEach(it=>{if(!it||typeof it!=="object"||Array.isArray(it))throw new Error("bad item");
   if(it.id!=null&&!idOk(it.id))throw new Error("bad id");
   if(it.color!=null&&!/^#[0-9a-fA-F]{6}$/.test(it.color))it.color="#174B3B";
   (it.variants||[]).forEach(v=>{if(v&&v.id!=null&&!idOk(v.id))throw new Error("bad variant id")});
   (it.garments||[]).forEach(g=>{(g.photos||[]).forEach(ph=>{if(!photoOk(ph))throw new Error("bad garment photo")})});
  });
 }
 if(cand.settings!=null&&(typeof cand.settings!=="object"||Array.isArray(cand.settings)))throw new Error("bad settings");
 if(cand.settings){delete cand.settings.supabaseUrl;delete cand.settings.supabaseAnonKey}
 return cand;
}
function importData(e){const file=e.target.files[0];if(!file)return;
 file.text().then(txt=>{let data;try{data=JSON.parse(txt)}catch(_){return toast("JSON file မှားနေတယ်")}
  const cand=data.db||data;
  if(file.size>15*1024*1024)return toast("Backup file ကြီးလွန်းတယ် — restore မလုပ်ဘူး");
  if(!cand||!Array.isArray(cand.products)||!Array.isArray(cand.orders)||!Array.isArray(cand.customers))
   return toast("Backup ပုံစံ မမှန်ပါ — restore မလုပ်ဘူး");
  try{sanitizeBackup(cand)}catch(err){return toast("Backup မလုံခြုံပါ ("+err.message+") — restore မလုပ်ဘူး")}
  if(!confirm(`Restore လုပ်မလား? Product ${cand.products.length}, Order ${cand.orders.length}, Customer ${cand.customers.length} — လက်ရှိ data အစားထိုးမယ်`))return;
  db=cand;migrate();audit("BACKUP_RESTORE",file.name);save();render();toast("Restore ပြီးပါပြီ")})}

/* Audit other mutations */
const _adjustStock=adjustStock;
adjustStock=function(pid,i,d){_adjustStock(pid,i,d);audit("STOCK_ADJUST",pid+" "+(d>0?"+":"")+d);save()};
document.addEventListener("keydown",e=>{
 if(e.key==="F2"){e.preventDefault();go("pos")}
 if(e.key==="/"&&view==="pos"&&document.activeElement.tagName!=="INPUT"){e.preventDefault();document.querySelector(".search")?.focus()}
 if(e.key==="Enter"&&view==="pos"&&document.activeElement.classList?.contains("search")){
  const q=searchQ.toLowerCase();const p=db.products.find(x=>!q||x.name.toLowerCase().includes(q)||x.sku.toLowerCase().includes(q));
  if(p)addCart(p.id)}
 if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&view==="pos"){
  /* v83: Ctrl+Enter opens pay sheet; only confirms when sheet already open */
  if(document.getElementById("cashGiven")||document.getElementById("payRef"))checkout();
  else if(typeof openPaySheet==="function")openPaySheet()}
});

/* ===== v7: simple mobile forms (progressive disclosure) ===== */
const lastVals=(()=>{try{return JSON.parse(localStorage.getItem("posLast")||"{}")}catch(e){return{}}})();
function remember(k,v){lastVals[k]=v;localStorage.setItem("posLast",JSON.stringify(lastVals))}
function chipRow(opts,val,fn){const call=o=>fn.endsWith(",")?`${fn}'${String(o).replace(/'/g,"\\'")}')`:`${fn}('${String(o).replace(/'/g,"\\'")}')`;return `<div class="chiprow">${opts.map(o=>`<button type="button" class="chip ${o===val?"sel":""}" aria-pressed="${o===val}" onclick="${call(o)}">${esc(o)}</button>`).join("")}</div>`}
function moreBox(inner){return `<details class="more"><summary>နောက်ထပ်</summary><div class="morebody">${inner}</div></details>`}
function fld(label,inner,help){const _id=(inner.match(/ id="([^"]+)"/)||[])[1];return `<div class="field"><label${_id?` for="${_id}"`:""}>${label}</label>${inner}${help?`<div class="fhelp">${help}</div>`:""}<div class="ferr"></div></div>`}
function setErr(id,msg){const el=document.getElementById(id);if(!el)return false;const f=el.closest(".field");if(f){f.classList.add("invalid");f.querySelector(".ferr").textContent=msg}el.focus();return false}

/* ---- Product: name, price, category, photo + variants ---- */
let pf=null;
const PF_SIZES=["S","M","L","XL","2XL","3XL","Free"];
productForm=function(id){const ex=id?db.products.find(x=>x.id===id):null;
 pf={id:ex?ex.id:null,cat:ex?ex.category:(lastVals.category||"Ready-made"),aud:ex?(ex.audience||(typeof prodAudience==="function"?prodAudience(ex):"Unisex")):(lastVals.audience||"Women"),photo:ex?ex.photo||"":"",name:ex?ex.name:"",price:ex?ex.price:"",sku:ex?ex.sku||"":"",cost:ex?ex.cost||"":"",
 color:ex&&ex.variants[0]?ex.variants[0].color:(lastVals.color||"အနက်"),
 sizes:{S:0,M:ex?0:5,L:0,XL:0,"2XL":0,"3XL":0,Free:0},prices:{},extra:[]};
 if(ex){for(const v of ex.variants){if(v.color===pf.color&&PF_SIZES.includes(v.size)){pf.sizes[v.size]=v.stock;if(+v.price>0)pf.prices[v.size]=v.price}
  else pf.extra.push({size:v.size,color:v.color,stock:v.stock,price:+v.price||0})}}
 openModal(`<h2>${ex?"Product ပြင်ရန်":"Product အသစ်"}</h2><div id="pfbody"></div>`);renderPF()};
function renderPF(){const el=document.getElementById("pfbody");if(!el)return;
 const name=(document.getElementById("pf_name")||{}).value||pf.name||"",price=(document.getElementById("pf_price")||{}).value||pf.price||"";
 pf.name=name;pf.price=price;pf.sku=(document.getElementById("pf_sku")||{}).value??pf.sku;pf.cost=(document.getElementById("pf_cost")||{}).value??pf.cost;
 el.innerHTML=`<form onsubmit="return saveProduct2(event)">
 <label class="photopick">${pf.photo?`<img src="${esc(pf.photo)}">`:`<span style="font-size:26px">＋</span>`}<span>${pf.photo?"ဓာတ်ပုံ ပြောင်းရန်":"ဓာတ်ပုံ"}</span>
 <input type="file" accept="image/*" hidden onchange="pfPhoto(event)"></label>
 ${fld("နာမည် *",`<input id="pf_name" type="text" value="${esc(name)}" placeholder="" autocomplete="off">`)}
 ${fld("အခြေခံဈေး ("+curSym()+") *",`<input id="pf_price" type="number" inputmode="numeric" min="0" value="${esc(price)}" placeholder="0">`)}
 <div class="field"><label>Category</label>${chipRow(["Men","Women","Child","Unisex"],pf.aud,"pfAud")}</div>
 <div class="field"><label>အမျိုးအစား</label>${chipRow(["Ready-made","ဂါဝန်","အင်္ကျီ","ထဘီ","ပိတ်စ","အခြား"],pf.cat,"pfCat")}</div>
 <div class="field"><label>အရောင်</label>
  <input type="text" placeholder="ဥပမာ အနက်" value="${esc(pf.color||"")}" oninput="pf.color=this.value"></div>
 <div class="field" data-notr><label>Size · # · ${curSym()}</label>
  <div class="sizematrix">${PF_SIZES.map(s=>`<div class="sizecell ${pf.sizes[s]>0?"has":""}"><span class="szname">${s}</span>
   <input type="number" inputmode="numeric" min="0" value="${pf.sizes[s]||""}" placeholder="#"
    oninput="pf.sizes['${s}']=+this.value||0;this.closest('.sizecell').classList.toggle('has',+this.value>0);pfTotal()" aria-label="${s} qty">
   <input class="sizeprice" type="number" inputmode="numeric" min="0" value="${pf.prices[s]||""}" placeholder="${curSym()}"
    oninput="pf.prices['${s}']=+this.value||0" aria-label="${s} price"></div>`).join("")}</div>
  <div class="sizetotal" id="pf_total"></div></div>
 <div class="field"><label>အရောင် အခြား</label>
 ${pf.extra.map((v,i)=>`<div class="vrow"><div class="vgrid">
  <input type="text" placeholder="အရောင်" value="${esc(v.color)}" oninput="pf.extra[${i}].color=this.value">
  <input type="text" placeholder="Size" value="${esc(v.size)}" oninput="pf.extra[${i}].size=this.value">
  <input type="number" inputmode="numeric" min="0" placeholder="#" value="${v.stock}" oninput="pf.extra[${i}].stock=+this.value||0">
  <input type="number" inputmode="numeric" min="0" placeholder="${curSym()}" value="${v.price||""}" oninput="pf.extra[${i}].price=+this.value||0"></div>
  <button type="button" class="btn small danger" style="margin-top:6px" onclick="pf.extra.splice(${i},1);renderPF()">✕</button></div>`).join("")}
 <button type="button" class="btn ghost" style="width:100%" onclick="pf.extra.push({size:'M',color:'',stock:0,price:0});renderPF()">+ အရောင်</button></div>
 ${moreBox(fld("SKU",`<input id="pf_sku" type="text" value="${esc(pf.sku||"")}" placeholder="auto">`)+
 fld("ကုန်ကျစရိတ် ("+curSym()+")",`<input id="pf_cost" type="number" inputmode="numeric" min="0" value="${esc(pf.cost||"")}">`))}
 <div class="formactions"><button class="btn gold">သိမ်းမယ်</button></div></form>`;pfTotal()}
function pfTotal(){const el=document.getElementById("pf_total");if(!el)return;
 const parts=PF_SIZES.filter(s=>pf.sizes[s]>0).map(s=>s+" "+pf.sizes[s]);
 const tot=PF_SIZES.reduce((a,s)=>a+(+pf.sizes[s]||0),0);
 el.textContent=tot?("Σ "+tot+" · "+parts.join(" · ")):"S 5 · XL 1"}
function pfCat(c){pf.cat=c;renderPF()}
function pfAud(c){pf.aud=c;renderPF()}
function pfPhoto(e){const file=e.target.files[0];if(!file)return;const img=new Image();
 img.onload=()=>{const c=document.createElement("canvas");const sc=Math.min(1,640/img.width);
  c.width=img.width*sc;c.height=img.height*sc;c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  pf.photo=c.toDataURL("image/jpeg",0.72);renderPF()};
 img.src=URL.createObjectURL(file)}
function saveProduct2(e){e.preventDefault();
 const name=document.getElementById("pf_name").value.trim(),price=+document.getElementById("pf_price").value;
 if(!name)return setErr("pf_name","နာမည် ထည့်ပါ");
 if(!(price>0))return setErr("pf_price","ဈေး ထည့်ပါ");
 const sku=(document.getElementById("pf_sku")||{}).value?.trim()||("SKU-"+(1000+db.products.length+1));
 remember("category",pf.cat);remember("audience",pf.aud);if(pf.color)remember("color",pf.color);
 const variants=[...PF_SIZES.filter(s=>+pf.sizes[s]>0).map(s=>({size:s,color:pf.color||"—",stock:+pf.sizes[s],price:+pf.prices[s]||0})),
  ...pf.extra.filter(v=>+v.stock>0).map(v=>({size:v.size||"Free",color:v.color||"—",stock:+v.stock,price:+v.price||0}))];
 if(!variants.length)return toast("Size လက်ကျန် အနည်းဆုံး တစ်ခု ထည့်ပါ"),false;
 const rec={id:pf.id||uid(),name,sku,category:pf.cat,audience:pf.aud||"Unisex",price,cost:+(document.getElementById("pf_cost")||{}).value||0,
  color:"#9d4e5a",photo:pf.photo||"",archived:!!(pf.id&&(db.products.find(x=>x.id===pf.id)||{}).archived),variants};
 const ix=db.products.findIndex(x=>x.id===rec.id);if(ix>=0)db.products[ix]=rec;else db.products.unshift(rec);
 save();closeModal();render();toast("Product သိမ်းပြီး");return false}

/* ---- Customer: name + phone only ---- */
customerForm=function(){openModal(`<h2>Customer အသစ်</h2><form onsubmit="return saveCustomer2(event)">
 ${fld("နာမည် *",`<input id="cf_name" type="text" placeholder="Customer နာမည်" autocomplete="name">`)}
 ${fld("ဖုန်း *",`<input id="cf_phone" type="tel" inputmode="tel" placeholder="08x-xxx-xxxx" autocomplete="tel">`)}
 <label class="checkrow"><input type="checkbox" id="cf_consent" checked> ကိုယ်တိုင်း သိမ်းရန် သဘောတူပြီး (PDPA)</label>
 ${moreBox(fld("LINE ID",`<input id="cf_line" type="text">`)+fld("မှတ်ချက်",`<input id="cf_note" type="text">`))}
 <div class="formactions"><button class="btn gold">သိမ်းမယ်</button></div></form>`)};
function saveCustomer2(e){e.preventDefault();
 const name=document.getElementById("cf_name").value.trim(),phone=document.getElementById("cf_phone").value.trim();
 if(!name)return setErr("cf_name","နာမည် ထည့်ပါ");
 if(phone.replace(/\D/g,"").length<7)return setErr("cf_phone","ဖုန်း မှန်အောင် ထည့်ပါ");
 db.customers.unshift({id:uid(),name,phone,line:document.getElementById("cf_line")?.value||"",
  note:document.getElementById("cf_note")?.value||"",vip:"",measurements:[]});
 save();closeModal();render();toast("Customer သိမ်းပြီး");return false}

/* ---- Measurements: 6 common + unit toggle ---- */
let mfUnit="inch";
const MEASURE_COMMON=["bust","waist","hip","shoulder","sleeve","dressLength"];
measureForm=function(cid){const c=db.customers.find(x=>x.id===cid);const last=c.measurements[c.measurements.length-1]||{};
 mfUnit=lastVals.unit||"inch";window._mf={cid,last};
 openModal(`<h2>${esc(c.name)} — ကိုယ်တိုင်း</h2><div id="mfbody"></div>`);renderMF()};
function mfVal(k){const v=window._mf.last[k];if(!v)return"";return mfUnit==="cm"?(v*2.54).toFixed(1):v}
function renderMF(){const el=document.getElementById("mfbody");if(!el)return;
 const inp=([k,t])=>fld(`${t} (${mfUnit==="cm"?"cm":"လက်မ"})`,`<input id="mf_${k}" type="number" inputmode="decimal" step="0.25" min="0" value="${mfVal(k)}" placeholder="0">`);
 el.innerHTML=`<form onsubmit="return saveMeasure2(event)">
 <div class="field"><label>ယူနစ်</label>${chipRow(["inch","cm"],mfUnit,"mfSetUnit")}</div>
 <div class="formgrid measures">${MEASURE_FIELDS.filter(([k])=>MEASURE_COMMON.includes(k)).map(inp).join("")}</div>
 ${moreBox(`<div class="formgrid measures">${MEASURE_FIELDS.filter(([k])=>!MEASURE_COMMON.includes(k)).map(inp).join("")}</div>`+
 fld("မှတ်ချက်",`<input id="mf_note" type="text">`))}
 
 <div class="formactions"><button class="btn gold">ကိုယ်တိုင်း သိမ်းမယ်</button></div></form>`}
function mfSetUnit(u){mfUnit=u;remember("unit",u);renderMF()}
function saveMeasure2(e){e.preventDefault();const c=db.customers.find(x=>x.id===window._mf.cid);
 const m={id:uid(),date:today(),unit:"inch",note:document.getElementById("mf_note")?.value||""};
 let any=false;
 MEASURE_FIELDS.forEach(([k])=>{const el=document.getElementById("mf_"+k);let v=el?parseFloat(el.value):NaN;
  if(v>0){if(mfUnit==="cm")v=Math.round(v/2.54*100)/100;m[k]=v;any=true}});
 if(!any){toast("ကိုယ်တိုင်း တစ်ခုခု ထည့်ပါ");return false}
 c.measurements.push(m);save();closeModal();render();toast("ကိုယ်တိုင်း သိမ်းပြီး");return false}

/* ---- Order wizard ---- */
let ow=null;
const GARMENT_TYPES=["ဂါဝန်","ရင်ဖုံး","ရှပ်","ထဘီ","အင်္ကျီ","အခြား"];
orderForm=function(){ow={step:1,customerId:db.customers[0]?.id||"",newCust:false,ncName:"",ncPhone:"",q:"",
 garments:[{type:lastVals.garmentType||"ဂါဝန်",custom:"",fee:lastVals.fee||1500,fabricPrice:activeFabrics()[0]?Math.round((activeFabrics()[0].costPerMeter||0)*fuFactor()):0,fabricFree:false,custodyReceived:0,custodyRequired:fuDefaultQty(),custodyNote:"",fabricSource:"shop",fabricId:activeFabrics()[0]?.id||"",
  spec:{neckline:"Round",sleeve:"လက်တို",collar:"မပါ",lining:"မပါ",pockets:"မပါ",closure:"ဇစ်",note:""}}],
 deliveryDate:offsetDate(7),fittingDate:offsetDate(3),deposit:null,discountOn:false,discount:0,payMethod:lastVals.payMethod||"Cash",
 tailor:lastVals.tailor||"",approved:true};
 openModal(`<h2>အပ်ထည် အသစ်</h2><div id="owbody"></div>`);renderOW()};
function owFabricAmt(g){return g.fabricSource==="shop"?Math.round(mToFu(g.fabricMeters==null?fuToM(fuDefaultQty()):g.fabricMeters)*(+g.fabricPrice||0)):0}
function owSubtotal(){return ow.garments.reduce((a,g)=>a+(+g.fee||0)+owFabricAmt(g),0)}
function owDiscountAmt(){if(!ow.discountOn)return 0;let d=Math.min(Math.max(0,+ow.discount||0),owSubtotal());
 if((typeof myRole==="function"?myRole():role)==="cashier")d=Math.min(d,Math.floor(owSubtotal()*0.10));return d}
function owTotal(){return Math.max(0,owSubtotal()-owDiscountAmt())}
function owDiscountToggle(on){ow.discountOn=!!on;if(!on)ow.discount=0;ow.deposit=null;renderOW();
 if(on){const el=document.getElementById("ow_discount");if(el)el.focus()}}
function owSetDiscount(v){let amt=Math.max(0,parseFloat(v)||0);const sub=owSubtotal(),limit=Math.floor(sub*0.10);
 if((typeof myRole==="function"?myRole():role)==="cashier"&&amt>limit){amt=limit;
  toast("Cashier discount အများဆုံး 10% ("+money(limit)+") ပဲ ရတယ်");audit("DISCOUNT_LIMIT",money(parseFloat(v)||0)+" → "+money(limit));save()}
 ow.discount=Math.min(amt,sub);ow.discountOn=true;ow.deposit=null;renderOW()}
function owDeposit(){return ow.deposit==null?Math.round(owTotal()/2):ow.deposit}
function wizHead(){const names=["Customer","အထည်","ငွေ/ရက်","စစ်"];
 return `<div class="wizsteps">${names.map((n,i)=>`<div class="${ow.step===i+1?"on":ow.step>i+1?"done":""}">${i+1}. ${n}</div>`).join("")}</div>`}
function renderOW(){const el=document.getElementById("owbody");if(!el)return;let body="";
 if(ow.step===1){
  const list=db.customers.filter(c=>!ow.q||c.name.toLowerCase().includes(ow.q.toLowerCase())||c.phone.includes(ow.q));
  body=`<div class="field"><label>Customer ရွေးပါ</label>
  <input type="search" placeholder="ရှာပါ" value="${esc(ow.q)}" oninput="ow.q=this.value;renderOW();const s=document.querySelector('#owbody input[type=search]');s.focus();s.setSelectionRange(s.value.length,s.value.length)"></div>
  ${list.slice(0,8).map(c=>`<button type="button" class="custpick ${ow.customerId===c.id&&!ow.newCust?"sel":""}" onclick="ow.customerId='${c.id}';ow.newCust=false;renderOW()"><b>${esc(c.name)}</b> <small>${esc(c.phone)}</small></button>`).join("")||`<p class="fhelp">Customer မတွေ့ပါ — အသစ် ထည့်ပါ</p>`}
  <button type="button" class="btn ghost" style="width:100%;margin-top:6px" onclick="ow.newCust=!ow.newCust;renderOW()">${ow.newCust?"− ပိတ်မယ်":"+ Customer အသစ်"}</button>
  ${ow.newCust?`<div style="margin-top:14px">${fld("နာမည် *",`<input id="ow_ncname" type="text" value="${esc(ow.ncName)}" oninput="ow.ncName=this.value">`)}
  ${fld("ဖုန်း *",`<input id="ow_ncphone" type="tel" inputmode="tel" value="${esc(ow.ncPhone)}" oninput="ow.ncPhone=this.value">`)}</div>`:""}`;
 }else if(ow.step===2){
  body=ow.garments.map((g,i)=>`<div class="garmentbox"><b>အထည် ${i+1}</b>
  <div class="field" style="margin-top:12px"><label>အမျိုးအစား</label>${chipRow(GARMENT_TYPES,g.type,`owGType(${i},`)}</div>
  ${g.type==="အခြား"?fld("အထည် နာမည်",`<input type="text" value="${esc(g.custom)}" oninput="ow.garments[${i}].custom=this.value" placeholder="">`):""}
  ${fld("ချုပ်ခ",`<span class="unitwrap"><input type="number" inputmode="numeric" min="0" value="${g.fee}" oninput="ow.garments[${i}].fee=+this.value||0;ow.deposit=null"><span class="unitsuf">${curSym()}</span></span>`)}
  <div class="field"><label>ပိတ်စ</label>${chipRow(["ဆိုင်ပိတ်စ","Customer ပိတ်စ"],g.fabricSource==="shop"?"ဆိုင်ပိတ်စ":"Customer ပိတ်စ",`owFabric(${i},`)}</div>
  ${g.fabricSource==="shop"?`<div class="formgrid measures">${fld("ပမာဏ",`<span class="unitwrap"><input type="number" inputmode="decimal" step="${fuStep()}" min="0" value="${Math.round(mToFu(g.fabricMeters==null?fuToM(fuDefaultQty()):g.fabricMeters)*100)/100}" onchange="ow.garments[${i}].fabricMeters=fuToM(parseFloat(this.value)||0);ow.deposit=null;renderOW()"><span class="unitsuf">${fuLabel()}</span></span>`)}${fld("ပိတ်စဈေး",`<span class="unitwrap wide"><input type="number" inputmode="numeric" min="0" value="${g.fabricPrice||0}" onchange="ow.garments[${i}].fabricPrice=parseFloat(this.value)||0;ow.deposit=null;renderOW()"><span class="unitsuf">${curSym()}/${fuLabel()}</span></span>`)}</div><div class="totalrow"><span>ပိတ်စဖိုး</span><b>${money(owFabricAmt(g))}</b></div>${(+g.fabricPrice||0)<=0?`<label class="checkrow"><input type="checkbox" ${g.fabricFree?"checked":""} onchange="ow.garments[${i}].fabricFree=this.checked"> ပိတ်စ အခမဲ့ (အကြောင်းရှိမှ)</label>`:""}`:`<div class="formgrid measures">${fld("လက်ခံရရှိ",`<span class="unitwrap"><input type="number" inputmode="decimal" step="${fuStep()}" min="0" value="${g.custodyReceived||0}" onchange="ow.garments[${i}].custodyReceived=parseFloat(this.value)||0;renderOW()"><span class="unitsuf">${fuLabel()}</span></span>`)}${fld("လိုအပ်",`<span class="unitwrap"><input type="number" inputmode="decimal" step="${fuStep()}" min="0" value="${g.custodyRequired||0}" onchange="ow.garments[${i}].custodyRequired=parseFloat(this.value)||0;renderOW()"><span class="unitsuf">${fuLabel()}</span></span>`)}</div>${(+g.custodyReceived||0)<(+g.custodyRequired||0)?`<p class="ferr">⚠ ပိတ်စ မလောက်ပါ — လို ${Math.round(((+g.custodyRequired||0)-(+g.custodyReceived||0))*100)/100} ${fuLabel()} ထပ်လိုတယ်</p>`:`<p class="fhelp">ပိတ်စဖိုး မယူပါ · ဆိုင် stock မနှုတ်ပါ</p>`}${fld("မှတ်ချက်",`<input type="text" value="${esc(g.custodyNote||"")}" oninput="ow.garments[${i}].custodyNote=this.value" placeholder="အရောင် / အခြေအနေ">`)}`}
  ${moreBox((g.fabricSource==="shop"&&activeFabrics().length?fld("ပိတ်စ ရွေးပါ",`<select onchange="ow.garments[${i}].fabricId=this.value">${activeFabrics().map(f=>`<option value="${f.id}" ${g.fabricId===f.id?"selected":""}>${esc(f.name)} (${fmtFabric(f.meters)})</option>`).join("")}</select>`):"")+
   [["neckline","လည်ပင်း",["Round","V","Boat","Halter","Square","မပါ"]],
    ["sleeve","လက်",["လက်တို","လက်ရှည်","လက်ဖောင်း","လက်မပါ","လက်သုံးပုံ"]],
    ["collar","ကော်လာ",["မပါ","ကော်လာပါ","တရုတ်ကော်လာ","Shirt collar"]],
    ["lining","အတွင်းခံ",["ပါ","မပါ"]],["pockets","အိတ်ကပ်",["မပါ","ဘေးအိတ်ကပ်","ရင်အိတ်ကပ်"]],
    ["closure","ပိတ်နည်း",["ဇစ်","ကြယ်သီး","ကြိုးချည်","မပါ"]]]
   .map(([k,t,opts])=>`<div class="field"><label>${t}</label>${chipRow(opts,g.spec[k],`owSpec(${i},'${k}',`)}</div>`).join("")+
   fld("Design မှတ်ချက်",`<input type="text" value="${esc(g.spec.note)}" oninput="ow.garments[${i}].spec.note=this.value" placeholder="">`))}
  ${ow.garments.length>1?`<button type="button" class="btn small danger" onclick="ow.garments.splice(${i},1);renderOW()">အထည် ဖျက်</button>`:""}
  </div>`).join("")+
  `<button type="button" class="btn ghost" style="width:100%" onclick="ow.garments.push(JSON.parse(JSON.stringify(ow.garments[0])));renderOW()">+ အထည် ထပ်ထည့်</button>
  <div class="totalrow grand"><span>စုစုပေါင်း</span><span>${money(owTotal())}</span></div>`;
 }else if(ow.step===3){
  body=`${owDiscountAmt()>0?`<div class="totalrow" style="border-top:0;margin-top:0"><span>ပစ္စည်းစုစုပေါင်း</span><span>${money(owSubtotal())}</span></div><div class="totalrow"><span>လျှော့ဈေး</span><span>−${money(owDiscountAmt())}</span></div>`:""}
  <div class="totalrow grand" style="border-top:0;margin-top:0"><span>စုစုပေါင်း</span><span>${money(owTotal())}</span></div>
  ${(typeof myRole==="function"&&myRole()==="tailor")?"":`<label class="checkrow discswitch"><input type="checkbox" ${ow.discountOn||owDiscountAmt()>0?"checked":""} onchange="owDiscountToggle(this.checked)"> ${IC.percent}<span>လျှော့ဈေး</span></label>
  ${ow.discountOn||owDiscountAmt()>0?fld("လျှော့ဈေး",`<span class="unitwrap"><input id="ow_discount" type="number" inputmode="numeric" min="0" max="${owSubtotal()}" value="${ow.discount||""}" placeholder="0" onchange="owSetDiscount(this.value)"><span class="unitsuf">${curSym()}</span></span>`):""}`}
  ${fld("စရံငွေ ("+curSym()+") — 50% auto",`<input id="ow_deposit" type="number" inputmode="numeric" min="0" max="${owTotal()}" value="${owDeposit()}" oninput="ow.deposit=+this.value||0;document.getElementById('ow_remain').textContent=money(${owTotal()}-(+this.value||0))">`)}
  <div class="totalrow"><span>ကျန်ငွေ</span><b id="ow_remain">${money(owTotal()-owDeposit())}</b></div>
  <div class="field"><label>စရံ ရှင်းနည်း</label>${chipRow(["Cash","PromptPay","Bank Transfer"],ow.payMethod,"owPay")}</div>
  ${fld("ယူရက် (Delivery)",`<input type="date" value="${ow.deliveryDate}" onchange="ow.deliveryDate=this.value">`,"")}
  ${moreBox(fld("Fitting ရက်",`<input type="date" value="${ow.fittingDate}" onchange="ow.fittingDate=this.value">`))}
  <label class="checkrow"><input type="checkbox" ${ow.approved?"checked":""} onchange="ow.approved=this.checked"> ဈေးကို customer အတည်ပြုပြီးပြီ</label>`;
 }else{
  const cust=ow.newCust?{name:ow.ncName,phone:ow.ncPhone}:db.customers.find(c=>c.id===ow.customerId)||{};
  body=`<div class="reviewrow"><span>Customer</span><b>${esc(cust.name||"")} ${esc(cust.phone||"")}</b></div>
  ${ow.garments.map(g=>`<div class="reviewrow"><span>${esc(g.type==="အခြား"?g.custom||"အခြား":g.type)} · ချုပ်ခ</span><b>${money(g.fee)}</b></div>${owFabricAmt(g)>0?`<div class="reviewrow"><span>ပိတ်စဖိုး (${fmtFabric(g.fabricMeters==null?fuToM(fuDefaultQty()):g.fabricMeters)} × ${money(g.fabricPrice)})</span><b>${money(owFabricAmt(g))}</b></div>`:""}`).join("")}
  ${owDiscountAmt()>0?`<div class="reviewrow"><span>ပစ္စည်းစုစုပေါင်း</span><b>${money(owSubtotal())}</b></div><div class="reviewrow"><span>လျှော့ဈေး</span><b>−${money(owDiscountAmt())}</b></div>`:""}
  <div class="reviewrow"><span>စုစုပေါင်း</span><b>${money(owTotal())}</b></div>
  <div class="reviewrow"><span>စရံ (${esc(ow.payMethod)})</span><b>${money(owDeposit())}</b></div>
  <div class="reviewrow"><span>ကျန်ငွေ</span><b>${money(owTotal()-owDeposit())}</b></div>
  <div class="reviewrow"><span>ယူရက်</span><b>${fmtDate(ow.deliveryDate)}</b></div>
  `;
 }
 el.innerHTML=wizHead()+body+`<div class="formactions">
 ${ow.step>1?`<button type="button" class="btn ghost" onclick="ow.step--;renderOW()">← နောက်ပြန်</button>`:""}
 ${ow.step<4?`<button type="button" class="btn gold" onclick="owNext()">နောက်တစ်ဆင့် →</button>`
  :`<button type="button" class="btn gold" onclick="owSave()">Order ဖွင့်မယ် ✓</button>`}</div>`;
 const m=document.querySelector(".modal");if(m)m.scrollTop=0}
function owGType(i,t){ow.garments[i].type=t;renderOW()}
function owFabric(i,t){const g=ow.garments[i];g.fabricSource=t==="ဆိုင်ပိတ်စ"?"shop":"customer";if(g.fabricSource==="customer")g.fabricPrice=0;ow.deposit=null;renderOW()}
function owSpec(i,k,v){ow.garments[i].spec[k]=v;renderOW()}
function owPay(m){ow.payMethod=m;renderOW()}
function owNext(){
 if(ow.step===1){if(ow.newCust){if(!ow.ncName.trim())return setErr("ow_ncname","နာမည် ထည့်ပါ");
   if(ow.ncPhone.replace(/\D/g,"").length<7)return setErr("ow_ncphone","ဖုန်း ထည့်ပါ")}
  else if(!ow.customerId)return toast("Customer ရွေးပါ / အသစ် ထည့်ပါ")}
 if(ow.step===2&&owSubtotal()<=0)return toast("ချုပ်ခ ထည့်ပါ");
 if(ow.step===2&&ow.garments.some(g=>g.fabricSource==="shop"&&(+g.fabricPrice||0)<=0&&!g.fabricFree))return toast("ဆိုင်ပိတ်စ ဈေးထည့်ပါ (သို့) အခမဲ့ အမှန်ခြစ်ပါ");
 ow.step++;renderOW()}
let owSavedAt=0;
function owSave(){
 if(Date.now()-owSavedAt<2000)return; /* double-tap guard */
 /* v84: aggregate shop-fabric need per fabric; warn before overselling */
 const needBy={};ow.garments.forEach(g=>{if(g.fabricSource==="shop"&&g.fabricId)
  needBy[g.fabricId]=(needBy[g.fabricId]||0)+(g.fabricMeters==null?fuToM(fuDefaultQty()):(+g.fabricMeters||0))});
 for(const fid in needBy){const f=db.fabrics.find(x=>x.id===fid);if(!f)continue;
  const avail=f.meters-(f.reserved||0);
  if(needBy[fid]>avail&&!confirm("ပိတ်စ "+f.name+" မလောက်ပါ — သုံးလို့ရ "+fmtFabric(Math.max(0,avail))+
    "၊ လို "+fmtFabric(needBy[fid])+"။ ဒါပေမဲ့ Order ဆက်ဖွင့်မလား?"))return}
 owSavedAt=Date.now();
 let cust;
 if(ow.newCust){cust={id:uid(),name:ow.ncName.trim(),phone:ow.ncPhone.trim(),line:"",note:"",vip:"",measurements:[]};
  db.customers.unshift(cust)}else cust=db.customers.find(c=>c.id===ow.customerId);
 const total=owTotal(),deposit=Math.min(owDeposit(),total);
 remember("tailor",ow.tailor);remember("payMethod",ow.payMethod);
 remember("garmentType",ow.garments[0].type);remember("fee",ow.garments[0].fee);
 const order={id:uid(),no:"ORD-"+(1000+db.orders.length+1),customerId:cust.id,status:"New",
  paymentStatus:deposit>=total?"paid":deposit>0?"deposit":"unpaid",total,subtotal:owSubtotal(),discount:owDiscountAmt(),paid:deposit,
  fittingDate:ow.fittingDate,deliveryDate:ow.deliveryDate,tailor:ow.tailor,approved:ow.approved,
  createdAt:today(),snapshot:JSON.parse(JSON.stringify(cust.measurements[cust.measurements.length-1]||{})),
  garments:ow.garments.map(g=>({id:uid(),type:g.type==="အခြား"?(g.custom||"အခြား"):g.type,fee:+g.fee||0,
   spec:{...g.spec,darts:"",length:""},fabricSource:g.fabricSource,fabricId:g.fabricSource==="shop"?g.fabricId:"",
   fabricMeters:g.fabricMeters==null?fuToM(fuDefaultQty()):g.fabricMeters,fabricCharge:owFabricAmt(g),fabricPrice:g.fabricSource==="shop"?(+g.fabricPrice||0):0,custody:g.fabricSource==="customer"?{receivedM:fuToM(+g.custodyReceived||0),requiredM:fuToM(+g.custodyRequired||0),usedM:0,returnedM:0,note:g.custodyNote||""}:null,materialCost:0,labourCost:0,photos:[]})),revisions:[{at:new Date().toISOString(),by:(typeof sbProfile!=="undefined"&&sbProfile&&sbProfile.display_name)||ROLES[role].name,note:"Order ဖွင့်",oldTotal:0,newTotal:total}],
  alterations:[],qc:{stitch:false,size:false,closure:false,clean:false,iron:false},
  payments:deposit?[{id:uid(),amount:deposit,method:ow.payMethod,date:today(),note:"စရံ"}]:[]};
 db.orders.unshift(order);
 /* v83: wizard orders reserve shop fabric locally at once (was only after cloud pull,
    so cancel/deliver released a reservation that was never taken -> oversell) */
 order.garments.forEach(g=>{if(g.fabricSource==="shop"){const f=db.fabrics.find(x=>x.id===g.fabricId);
  if(f){const need=fabricNeed(g);f.reserved=(f.reserved||0)+need;
   db.stockMoves.unshift({id:uid(),item:"ပိတ်စ "+f.name,change:-need,reason:"Reserve "+order.no,date:today(),by:ROLES[role].name})}}});
 if(order.discount>0)audit("DISCOUNT",order.no+" −"+money(order.discount));save();closeModal();view="orders";render();
 toast(order.no+" ဖွင့်ပြီး · "+money(total))}

/* ---- POS checkout: tax in collapsible, quick cash ---- */
const _vPOS7=vPOS;
vPOS=function(){_vPOS7();
 const tax=document.getElementById("buyerName")?.closest(".formgrid");
 if(tax){const d=document.createElement("details");d.className="more";
  d.innerHTML=`<summary>ဖောက်သည်အချက်အလက် (လိုအပ်ရင်)</summary><div class="morebody"></div>`;
  tax.parentNode.insertBefore(d,tax);d.querySelector(".morebody").appendChild(tax)}
 const cg=document.getElementById("cashGiven");
 if(cg&&cart.length){const total=cart.reduce((a,i)=>a+i.price*i.qty,0);
  const row=document.createElement("div");row.className="chiprow";row.style.margin="4px 0 10px";
  row.innerHTML=[total,500,1000].filter((v,i,a)=>v>=total&&a.indexOf(v)===i)
   .map(v=>`<button type="button" class="chip" onclick="const c=document.getElementById('cashGiven');c.value=${v};c.dispatchEvent(new Event('input'))">${v===total?"အတိအကျ "+money(v):money(v)}</button>`).join("");
  cg.closest(".field").after(row);cg.inputMode="numeric"}
 const pr=document.getElementById("payRef");if(pr)pr.inputMode="numeric"};


/* ===== v9 codex gaps ===== */
/* --- 3. Burmese digits + thousands formatting --- */
const MM_DIGITS="၀၁၂၃၄၅၆၇၈၉";
const mmToAscii=s=>String(s??"").replace(/[၀-၉]/g,c=>MM_DIGITS.indexOf(c));
const parseNum=s=>{const v=parseFloat(mmToAscii(s).replace(/,/g,""));return isNaN(v)?0:v};
const fmtThousands=n=>Number(n).toLocaleString("en-US",{maximumFractionDigits:2});
function isNumInput(el){return el&&el.tagName==="INPUT"&&(el.dataset.num==="1"||el.type==="number"||el.inputMode==="numeric"||el.inputMode==="decimal")}
function convertNumInputs(root){
 const list=root&&root.tagName==="INPUT"&&root.type==="number"?[root]:
  (root||document).querySelectorAll?[...(root||document).querySelectorAll('input[type="number"]')]:[];
 list.forEach(el=>{if(el.dataset.num==="1")return;
  const mode=(el.step&&el.step!=="1")?"decimal":"numeric";
  el.dataset.num="1";if(el.inputMode!==mode)el.inputMode=mode;
  el.type="text";if(el.autocomplete!=="off")el.autocomplete="off"})}
convertNumInputs(document);
const _numQueue=new Set();let _numQueued=false;
new MutationObserver(ms=>{
 for(const m of ms)for(const n of m.addedNodes){
  if(n.nodeType!==1)continue;
  if(n.tagName==="INPUT"&&n.type==="number")_numQueue.add(n);
  else if(n.querySelector&&n.querySelector('input[type="number"]'))_numQueue.add(n);}
 if(!_numQueue.size||_numQueued)return;_numQueued=true;
 queueMicrotask(()=>{_numQueued=false;const roots=[..._numQueue];_numQueue.clear();
  roots.forEach(r=>{if(r.isConnected)convertNumInputs(r)})})})
 .observe(document.body,{childList:true,subtree:true});
document.addEventListener("input",e=>{const el=e.target;if(!isNumInput(el))return;
 const clean=mmToAscii(el.value).replace(/,/g,"").replace(/[^0-9.]/g,"").replace(/(\..*)\./g,"$1");
 if(clean!==el.value)el.value=clean},true);
document.addEventListener("focusin",e=>{const el=e.target;if(isNumInput(el))el.value=mmToAscii(el.value).replace(/,/g,"")},true);
document.addEventListener("focusout",e=>{const el=e.target;if(!isNumInput(el))return;
 const v=parseNum(el.value);if(el.value.trim()!==""&&v>=1000&&Number.isInteger(v))el.value=fmtThousands(v)},true);
function normalizeNumInputs(){document.querySelectorAll("input").forEach(el=>{if(isNumInput(el))el.value=mmToAscii(el.value).replace(/,/g,"")})}
document.addEventListener("submit",normalizeNumInputs,true);
document.addEventListener("click",e=>{if(e.target.closest&&e.target.closest(".btn,.preset,.stepbtn"))normalizeNumInputs()},true);

/* --- 1. Garment-specific measurement templates --- */
[["thigh","ပေါင်"],["trouserLength","ဘောင်းဘီအရှည်"],["htameinLength","ထဘီအရှည်"]]
 .forEach(([k,t])=>{if(!MEASURE_FIELDS.find(([x])=>x===k))MEASURE_FIELDS.push([k,t])});
const MEASURE_TEMPLATES={
 blouse:{label:"ရင်ဖုံး",fields:["shoulder","bust","waist","armhole","sleeve","wrist","neck","bodyLength","backWidth"]},
 dress:{label:"ဂါဝန်",fields:["shoulder","bust","waist","hip","armhole","sleeve","wrist","dressLength","neck","backWidth"]},
 htamein:{label:"ထဘီ",fields:["waist","hip","htameinLength"]},
 trousers:{label:"ဘောင်းဘီ",fields:["waist","hip","thigh","trouserLength"]},
 shirt:{label:"ရှပ်",fields:["neck","shoulder","bust","waist","sleeve","wrist","bodyLength","backWidth"]},
 all:{label:"အားလုံး",fields:MEASURE_FIELDS.map(([k])=>k)}};
let mf2=null;
measureForm=function(cid,copyFrom){const c=db.customers.find(x=>x.id===cid);
 const last=c.measurements[c.measurements.length-1]||{};
 const src=copyFrom||last;
 mf2={cid,last,template:src.template&&MEASURE_TEMPLATES[src.template]?src.template:"blouse",
  sleeveless:!!src.sleeveless,vals:{}};
 MEASURE_FIELDS.forEach(([k])=>{if(src[k])mf2.vals[k]=src[k]});
 mfUnit=lastVals.unit||"inch";
 openModal(`<h2>${esc(c.name)} — ကိုယ်တိုင်း</h2><div id="mfbody"></div>`);renderMF()};
function mfFields(){let f=MEASURE_TEMPLATES[mf2.template].fields.slice();
 if(mf2.sleeveless)f=f.filter(k=>k!=="sleeve"&&k!=="wrist");return f}
function captureMF(){MEASURE_FIELDS.forEach(([k])=>{const el=document.getElementById("mf_"+k);
 if(el){const v=parseNum(el.value);if(v>0)mf2.vals[k]=mfUnit==="cm"?Math.round(v/2.54*100)/100:v;else delete mf2.vals[k]}})}
function mfDisp(k){const v=mf2.vals[k];if(!v)return"";return mfUnit==="cm"?(v*2.54).toFixed(1):v}
renderMF=function(){const el=document.getElementById("mfbody");if(!el||!mf2)return;
 const step=mfUnit==="cm"?0.5:0.25;
 const inp=k=>{const t=(MEASURE_FIELDS.find(([x])=>x===k)||[])[1]||k;
  return `<div class="field"><label>${t} (${mfUnit==="cm"?"cm":"လက်မ"})</label>
  <div class="stepper"><button type="button" class="stepbtn" onclick="mfStep('${k}',-1)" aria-label="minus">−</button>
  <input id="mf_${k}" data-num="1" type="text" inputmode="decimal" value="${mfDisp(k)}" placeholder="0">
  <button type="button" class="stepbtn" onclick="mfStep('${k}',1)" aria-label="plus">+</button></div></div>`};
 el.innerHTML=`<form onsubmit="return saveMeasure2(event)">
 <div class="field"><label>အမျိုးအစား (template)</label>
 <div class="chiprow">${Object.entries(MEASURE_TEMPLATES).map(([k,v])=>
  `<button type="button" class="chip ${mf2.template===k?"sel":""}" onclick="mfSetTemplate('${k}')">${v.label}</button>`).join("")}</div></div>
 <div class="field"><label>လက် ပုံစံ</label>${chipRow(["လက်ပါ","လက်မပါ"],mf2.sleeveless?"လက်မပါ":"လက်ပါ","mfSetSleeve")}</div>
 <div class="field"><label>ယူနစ်</label>${chipRow(["inch","cm"],mfUnit,"mfSetUnit")}</div>
 ${Object.keys(mf2.last).some(k=>MEASURE_FIELDS.find(([x])=>x===k))?
  `<button type="button" class="btn ghost" style="width:100%;margin-bottom:14px" onclick="mfCopyPrev()">⧉ အရင်ဟာ ကူး (${fmtDate(mf2.last.date)})</button>`:""}
 <div class="formgrid measures">${mfFields().map(inp).join("")}</div>
 ${fld("မှတ်ချက်",`<input id="mf_note" type="text">`)}
 <p class="fhelp">${MEASURE_TEMPLATES[mf2.template].label}</p>
 <div class="formactions"><button class="btn gold">ကိုယ်တိုင်း သိမ်းမယ်</button></div></form>`};
function mfSetTemplate(t){captureMF();mf2.template=t;renderMF()}
function mfSetSleeve(v){captureMF();mf2.sleeveless=v==="လက်မပါ";renderMF()}
mfSetUnit=function(u){captureMF();mfUnit=u;remember("unit",u);renderMF()};
function mfStep(k,dir){const el=document.getElementById("mf_"+k);if(!el)return;
 const step=mfUnit==="cm"?0.5:0.25;let v=parseNum(el.value)+dir*step;if(v<0)v=0;
 el.value=v?String(Math.round(v*100)/100):"";el.dispatchEvent(new Event("input",{bubbles:true}))}
function mfCopyPrev(){mf2.vals={};MEASURE_FIELDS.forEach(([k])=>{if(mf2.last[k])mf2.vals[k]=mf2.last[k]});
 if(mf2.last.template&&MEASURE_TEMPLATES[mf2.last.template])mf2.template=mf2.last.template;
 mf2.sleeveless=!!mf2.last.sleeveless;renderMF();toast("ကူးပြီး")}
saveMeasure2=function(e){e.preventDefault();captureMF();
 const c=db.customers.find(x=>x.id===mf2.cid);
 const m={id:uid(),date:today(),unit:"inch",template:mf2.template,sleeveless:mf2.sleeveless,
  note:document.getElementById("mf_note")?.value||""};
 let any=false;mfFields().forEach(k=>{if(mf2.vals[k]>0){m[k]=mf2.vals[k];any=true}});
 if(!any){toast("ကိုယ်တိုင်း တစ်ခုခု ထည့်ပါ");return false}
 c.measurements.push(m);save();closeModal();render();toast("ကိုယ်တိုင်း သိမ်းပြီး");return false};
measureHistory=function(cid){const c=db.customers.find(x=>x.id===cid);
 openModal(`<h2>${esc(c.name)} — ကိုယ်တိုင်း History</h2>${c.measurements.map((m,i)=>({m,i})).reverse()
 .map(({m,i})=>`<div class="garmentbox"><b>${fmtDate(m.date)}</b>${m.template?` <span class="badge">${(MEASURE_TEMPLATES[m.template]||{}).label||m.template}</span>`:""}${m.sleeveless?' <span class="badge amber">လက်မပါ</span>':""}
 <br><small>${MEASURE_FIELDS.filter(([k])=>m[k]).map(([k,t])=>`${t} ${m[k]}"`).join(" · ")}</small>${m.note?`<br><small>${esc(m.note)}</small>`:""}
 <br><button class="btn small ghost" style="margin-top:8px" onclick="measureForm('${cid}',db.customers.find(c=>c.id==='${cid}').measurements[${i}])">⧉ ကူးမယ်</button></div>`).join("")||"<p>မရှိပါ</p>"}`)};

/* --- 2+4. Order draft autosave/recovery + due chips + fitting validation --- */
const DRAFT_KEY="posOrderDraftV1";let draftTimer=null,suppressDraft=false;
function saveDraft(){if(!ow||suppressDraft)return;clearTimeout(draftTimer);
 draftTimer=setTimeout(()=>{try{localStorage.setItem(DRAFT_KEY,JSON.stringify({ow,savedAt:Date.now()}))}catch(e){}},250)}
function clearDraft(){clearTimeout(draftTimer);localStorage.removeItem(DRAFT_KEY)}
const _orderForm9=orderForm;
orderForm=function(){let draft=null;
 try{draft=JSON.parse(localStorage.getItem(DRAFT_KEY)||"null")}catch(e){}
 if(draft&&draft.ow&&Date.now()-draft.savedAt<7*864e5&&!suppressDraft){
  _orderForm9();ow=draft.ow;ow._resumed=true;renderOW();
 }else{clearDraft();_orderForm9()}};
function discardDraft(){clearDraft();suppressDraft=true;_orderForm9();suppressDraft=false;saveDraft();
 toast("Draft ဖျက်ပြီး အသစ် စပြီ")}
const _renderOW9=renderOW;
renderOW=function(){_renderOW9();if(!ow)return;saveDraft();
 const el=document.getElementById("owbody");if(!el)return;
 if(ow._resumed&&!el.querySelector(".draftbar")){
  el.insertAdjacentHTML("afterbegin",`<div class="draftbar">↩ မပြီးသေး draft ပြန်ဆက်ထားတယ်
  <button type="button" class="btn small ghost" onclick="discardDraft()">အသစ်စမယ်</button></div>`)}
 if(ow.step===3){
  const dateInputs=el.querySelectorAll('input[type="date"]');
  const del=dateInputs[0];
  if(del&&!el.querySelector(".duechips")){
   const row=document.createElement("div");row.className="duechips";
   row.innerHTML=[3,7,14].map(n=>`<button type="button" class="chip ${ow.deliveryDate===offsetDate(n)?"sel":""}"
    onclick="owDue(${n})">+${n} ရက် · ${fmtDate(offsetDate(n))}</button>`).join("");
   del.closest(".field").appendChild(row)}}};
function owDue(n){ow.deliveryDate=offsetDate(n);
 if(!ow.fittingDate||ow.fittingDate>=ow.deliveryDate||ow.fittingDate<today())
  ow.fittingDate=offsetDate(Math.max(1,n-2));
 renderOW()}
const _owNext9=owNext;
owNext=function(){if(ow.step===3){
  if(ow.deliveryDate<today())return toast("ယူရက် က အတိတ်ရက် ဖြစ်နေတယ် — ပြန်ရွေးပါ");
  if(ow.fittingDate&&ow.fittingDate>ow.deliveryDate){
   const d=document.querySelector("#owbody details.more");if(d)d.open=true;
   return toast("Fitting ရက် က ယူရက် ထက် နောက်ကျနေတယ် — Fitting ကို ယူရက် မတိုင်ခင် ထားပါ")}}
 _owNext9()};
const _owSave9=owSave;
owSave=function(){const before=db.orders.length;_owSave9();
 if(db.orders.length>before)clearDraft()};
document.addEventListener("input",e=>{if(e.target.closest&&e.target.closest("#owbody"))saveDraft()});
document.addEventListener("change",e=>{if(e.target.closest&&e.target.closest("#owbody"))saveDraft()});

/* --- 5. POS payment bottom sheet --- */
let payBusy=false,payPreset=null;
const _vPOS9=vPOS;
vPOS=function(){_vPOS9();
 const cartEl=document.querySelector(".cart");if(!cartEl)return;
 [".paymethods",".qrbox","details.more",".kbdhint"].forEach(sel=>cartEl.querySelector(sel)?.remove());
 ["cashGiven","payRef"].forEach(id=>document.getElementById(id)?.closest(".field")?.remove());
 document.getElementById("payVerified")?.closest(".checkrow")?.remove();
 document.getElementById("changeOut")?.closest(".totalrow")?.remove();
 cartEl.querySelectorAll(".chiprow").forEach(r=>r.remove());
 const btn=[...cartEl.querySelectorAll("button")].find(b=>(b.getAttribute("onclick")||"").includes("checkout()"));
 if(btn){btn.setAttribute("onclick","openPaySheet()");btn.style.minHeight="60px"}}
function cashPresets(total){const up=n=>Math.ceil(total/n)*n;
 return [...new Set([total,up(100),up(500),up(1000),Math.ceil((total+500)/500)*500,Math.ceil((total+1000)/500)*500])]
  .filter(v=>v>=total).sort((a,b)=>a-b).slice(0,4)}
function openPaySheet(){if(!cart.length)return;
 const total=cart.reduce((a,i)=>a+i.price*i.qty,0);payPreset=null;
 openModal(`<div id="paysheet"></div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet");
 renderPaySheet(total)}
function renderPaySheet(total){const el=document.getElementById("paysheet");if(!el)return;
 const digital=payMethod!=="Cash";
 /* display-only breakdown: discount derived as subtotal − charged total,
    so the three lines always reconcile with the amount actually charged.
    Charge logic (cartTotal/checkout) untouched. */
 const subtotal=cart.reduce((a,i)=>a+i.price*i.qty,0);
 const discount=Math.max(0,subtotal-total);
 el.innerHTML=`<h2>ငွေရှင်းရန်</h2>
 <div class="paytotal"><div class="label" style="color:var(--muted)">ရှင်းရန်</div>
 <div class="amt">${money(total)}</div>
 <div class="fhelp">${cart.reduce((a,i)=>a+i.qty,0)} ထည် · ${cart.map(i=>esc(i.name)).join(", ")}</div></div>
 ${discount>0?`<div class="trow2"><span>ပစ္စည်းစုစုပေါင်း</span><span>${money(subtotal)}</span></div>
 <div class="trow2 disc"><span>လျှော့ဈေး</span><span>−${money(discount)}</span></div>
 <div class="trow2 grand"><span>ကျသင့်ငွေ</span><span>${money(total)}</span></div>`:""}
 <div class="paymethods" style="grid-template-columns:1fr 1fr 1fr">
 ${["Cash","PromptPay","Bank Transfer"].map(m=>`<button type="button" class="paymethod ${payMethod===m?"sel":""}"
  onclick="payMethod='${m}';renderPaySheet(${total})">${m==="Cash"?"ငွေသား":m}</button>`).join("")}</div>
 ${!digital?`<div class="field"><label>လက်ခံငွေ</label>
 <div class="presetrow">${cashPresets(total).map(v=>`<button type="button" class="preset ${payPreset===v?"sel":""}"
  onclick="payPreset=${v};document.getElementById('cashGiven').value=${v};updChange(${total});renderPaySheetKeep(${total})">${v===total?"အတိအကျ ":""}${money(v)}</button>`).join("")}</div>
 <input id="cashGiven" data-num="1" type="text" inputmode="numeric" placeholder="0"
  value="${payPreset||""}" oninput="payPreset=null;updChange(${total})"></div>
 <div class="changerow"><span>အမ်းငွေ</span><span id="changeOut">${money(Math.max(0,(payPreset||0)-total))}</span></div>`
 :`${payMethod==="PromptPay"?promptPayQrHtml(total):""}
 <div class="field"><label>Ref *</label>
 <input id="payRef" type="text" inputmode="numeric" placeholder="Ref"></div>
 <label class="checkrow"><input type="checkbox" id="payVerified"> ငွေဝင်ပြီး *</label>`}
 ${moreBox(fld("ဖောက်သည်နာမည်",`<input type="text" id="buyerName" placeholder="Buyer name">`)+
 fld("ဖုန်း",`<input type="tel" id="buyerPhone" placeholder="09...">`))}
 <div class="formactions"><button type="button" class="btn ghost" onclick="closeModal();vPOS()">နောက်ပြန်</button>
 <button type="button" class="btn gold" id="payConfirm" onclick="confirmPay()">အတည်ပြု · ${money(total)}</button></div>`;
 convertNumInputs(el)}
function renderPaySheetKeep(total){const cg=document.getElementById("cashGiven");
 const v=cg?cg.value:"";renderPaySheet(total);
 const cg2=document.getElementById("cashGiven");if(cg2&&v)cg2.value=v;updChange(total)}
function updChange(total){const cg=document.getElementById("cashGiven"),out=document.getElementById("changeOut");
 if(cg&&out)out.textContent=money(Math.max(0,parseNum(cg.value)-total))}
function confirmPay(){if(payBusy||checkoutBusy)return;
 const btn=document.getElementById("payConfirm");
 payBusy=true;if(btn){btn.disabled=true;btn.textContent="လုပ်နေတယ်…"}
 const before=db.sales.length;
 try{checkout()}finally{payBusy=false;checkoutBusy=false;
  if(db.sales.length===before&&btn&&document.body.contains(btn)){
   btn.disabled=false;btn.textContent="အတည်ပြု · "+money((typeof cartTotal==="function")?cartTotal():cart.reduce((a,i)=>a+i.price*i.qty,0))}}}


/* ===== v10 professional POS counter ===== */
