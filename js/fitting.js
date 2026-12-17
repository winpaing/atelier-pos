/* v25: Fitting appointments, RTW try-on + reservations, slip redesign.
   Data: db.fittings / db.tryons / db.reservations (synced via shop settings JSON).
   No marketing, no VAT. Alteration history append-only. */
function fitDb(){db.fittings=db.fittings||[];db.tryons=db.tryons||[];db.reservations=db.reservations||[];
 expireHolds();return db}
function expireHolds(){const t=today();let ch=false;
 (db.reservations||[]).forEach(r=>{if(r.status==="active"&&r.expiresAt<t){r.status="expired";ch=true}});
 if(ch&&typeof save==="function")try{localStorage.setItem("posFashionV1",JSON.stringify(db))}catch(e){}}
const holdQty=(pid,size,color)=>(db.reservations||[]).filter(r=>r.status==="active"&&!(r.expiresAt&&r.expiresAt<today())&&r.pid===pid&&r.size===size&&r.color===color)
 .reduce((a,r)=>a+(+r.qty||0),0);
const availQty=(p,v)=>Math.max(0,(v.stock||0)-holdQty(p.id,v.size,v.color));
const FIT_TYPES=["အစမ်းဝတ် (Fitting)","ပြင်ဆင်ပြီး စမ်း","နောက်ဆုံး စမ်း","လာယူ"];
const FIT_ST={booked:"ချိန်းထား",checkedin:"ရောက်ပြီ",done:"ပြီးပြီ",noshow:"မလာ",cancelled:"ဖျက်"};

/* ---------- Fitting appointments ---------- */
function fittingManager(){
 fitDb();
 const list=[...db.fittings].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 const up=list.filter(f=>["booked","checkedin"].includes(f.status));
 const past=list.filter(f=>!["booked","checkedin"].includes(f.status)).slice(-10).reverse();
 const row=f=>{const o=db.orders.find(x=>x.id===f.orderId);
  return `<div class="garmentbox"><b>${fmtDate(f.date)} ${esc(f.time||"")}</b> · ${esc(f.type)}
  <span class="badge ${f.status==="done"?"green":f.status==="booked"?"blue":"amber"}">${FIT_ST[f.status]||f.status}</span>
  <br>${esc(custName(f.customerId))}${o?" · "+esc(o.no):""}${f.note?"<br><small>"+esc(f.note)+"</small>":""}
  ${f.result?"<br><small>ရလဒ်: "+esc(f.result)+"</small>":""}
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
  ${f.status==="booked"?`<button class="btn small gold" onclick="fitCheckin('${f.id}')">ရောက်ပြီ</button>
   <button class="btn small ghost" onclick="fitReschedule('${f.id}')">ရက်ရွှေ့</button>
   <button class="btn small ghost" onclick="fitSet('${f.id}','noshow')">မလာ</button>
   <button class="btn small danger" onclick="fitSet('${f.id}','cancelled')">ဖျက်</button>`:""}
  ${f.status==="checkedin"?`<button class="btn small gold" onclick="fitCompleteForm('${f.id}')">ပြီးပြီ / ရလဒ်</button>`:""}
  ${o?`<button class="btn small ghost" onclick="orderDetail('${o.id}')">အော်ဒါ</button>`:""}
  </div></div>`};
 openModal(`<h2>Fitting ရက်ချိန်း</h2>
 <button class="btn gold" style="width:100%;margin-bottom:12px" onclick="fitBookForm()">+ Fitting ချိန်းမယ်</button>
 <div class="grouphead">လာမည့် <span class="cnt">${up.length}</span></div>
 ${up.map(row).join("")||`<div class="empty">မရှိပါ</div>`}
 ${past.length?`<div class="grouphead">ပြီးခဲ့</div>${past.map(row).join("")}`:""}`)}
function fitBookForm(orderId){
 const orders=activeOrders();
 openModal(`<h2>Fitting ချိန်းမယ်</h2>
 <form onsubmit="return fitBook(event)">
 ${fld("အော်ဒါ",`<select name="orderId" required>${orders.map(o=>
   `<option value="${o.id}" ${o.id===orderId?"selected":""}>${esc(o.no)} — ${esc(custName(o.customerId))} (${esc(garmentSummary(o))})</option>`).join("")}</select>`)}
 ${fld("အမျိုးအစား",`<select name="type">${FIT_TYPES.map(t=>`<option>${t}</option>`).join("")}</select>`)}
 <div style="display:flex;gap:8px">${fld("ရက်",`<input type="date" name="date" value="${offsetDate(1)}" required>`)}
 ${fld("အချိန်",`<input type="time" name="time" value="10:00">`)}</div>
 ${fld("မှတ်ချက်",`<input type="text" name="note" placeholder="">`)}
 <button class="btn gold" style="width:100%">ချိန်းမယ်</button></form>`)}
function fitBook(e){e.preventDefault();const f=new FormData(e.target);
 const o=db.orders.find(x=>x.id===f.get("orderId"));if(!o)return false;
 fitDb();db.fittings.push({id:uid(),orderId:o.id,customerId:o.customerId,type:f.get("type"),
  date:f.get("date"),time:f.get("time"),note:f.get("note")||"",status:"booked",createdAt:today()});
 o.fittingDate=f.get("date"); /* keep legacy field in sync for home/notifications */
 audit("FITTING_BOOK",o.no+" "+f.get("date"));save();toast("Fitting ချိန်းပြီး");fittingManager();return false}
function fitSet(id,st){const f=db.fittings.find(x=>x.id===id);if(!f)return;
 f.status=st;audit("FITTING_"+st.toUpperCase(),f.date);save();fittingManager()}
function fitCheckin(id){const f=db.fittings.find(x=>x.id===id);if(!f)return;
 f.status="checkedin";f.checkinAt=new Date().toISOString();
 const o=db.orders.find(x=>x.id===f.orderId);if(o&&o.status!=="Delivered")o.status="Fitting";
 audit("FITTING_CHECKIN",o?o.no:"");save();fittingManager()}
function fitReschedule(id){const f=db.fittings.find(x=>x.id===id);if(!f)return;
 openModal(`<h2>ရက်ရွှေ့</h2><form onsubmit="return fitDoReschedule(event,'${id}')">
 <div style="display:flex;gap:8px">${fld("ရက် အသစ်",`<input type="date" name="date" value="${f.date}" required>`)}
 ${fld("အချိန်",`<input type="time" name="time" value="${esc(f.time||"10:00")}">`)}</div>
 <button class="btn gold" style="width:100%">ရွှေ့မယ်</button></form>`)}
function fitDoReschedule(e,id){e.preventDefault();const fd=new FormData(e.target);
 const f=db.fittings.find(x=>x.id===id);if(!f)return false;
 f.history=f.history||[];f.history.push({from:f.date+" "+(f.time||""),at:today()});
 f.date=fd.get("date");f.time=fd.get("time");f.status="booked";
 const o=db.orders.find(x=>x.id===f.orderId);if(o)o.fittingDate=f.date;
 audit("FITTING_RESCHEDULE",f.date);save();toast("ရွှေ့ပြီး");fittingManager();return false}
function fitCompleteForm(id){const f=db.fittings.find(x=>x.id===id);if(!f)return;
 openModal(`<h2>Fitting ရလဒ်</h2><form onsubmit="return fitComplete(event,'${id}')">
 ${fld("ရလဒ်",`<select name="result"><option>အဆင်ပြေ — ပြီးပြီ</option>
  <option>ပြင်ဆင်ရန် လို</option><option>နောက်တစ်ကြိမ် စမ်းရန်</option></select>`)}
 ${fld("ပြင်ဆင်ချက် (alteration မှတ်တမ်းထဲ ထည့်မယ်)",`<input type="text" name="note" placeholder="ဥပမာ — ခါး ၁ လက်မ သီ">`)}
 ${(typeof myRole==="function"&&myRole()==="tailor")?"":fld("ပြင်ဆင်ခ ("+curSym()+")",`<input type="number" name="altFee" inputmode="numeric" min="0" value="0">`)}
 ${fld("နောက် Fitting ရက် (လိုရင်)",`<input type="date" name="nextDate">`)}
 <button class="btn gold" style="width:100%">သိမ်းမယ်</button></form>`)}
function fitComplete(e,id){e.preventDefault();const fd=new FormData(e.target);
 const f=db.fittings.find(x=>x.id===id);if(!f)return false;
 f.status="done";f.result=fd.get("result");f.doneAt=today();
 const o=db.orders.find(x=>x.id===f.orderId),note=(fd.get("note")||"").trim();
 if(o){o.alterations=o.alterations||[];
  /* append-only round, never overwrite previous rounds */
  const altFee=(typeof myRole==="function"&&myRole()==="tailor")?0:Math.max(0,parseFloat(fd.get("altFee"))||0);
  o.alterations.push({id:uid(),date:today(),round:o.alterations.length+1,fee:altFee,
   note:(note||f.result)+" (Fitting "+fmtDate(f.date)+")"});
  if(altFee>0){const oldT=o.total;o.total+=altFee;o.revisions=o.revisions||[];
   o.revisions.push({at:new Date().toISOString(),by:(typeof sbProfile!=="undefined"&&sbProfile&&sbProfile.display_name)||ROLES[role].name,note:"ပြင်ဆင်ခ +"+money(altFee),oldTotal:oldT,newTotal:o.total});
   o.paymentStatus=o.paid>=o.total?"paid":o.paid>0?"deposit":"unpaid";
   audit("ALTERATION_FEE",o.no+" "+money(altFee)+" total "+money(oldT)+"→"+money(o.total))}
  if(fd.get("result")==="ပြင်ဆင်ရန် လို")o.status="Alteration";
  else if(fd.get("result").startsWith("အဆင်ပြေ"))o.status="QC"}
 const nd=fd.get("nextDate");
 if(nd)db.fittings.push({id:uid(),orderId:f.orderId,customerId:f.customerId,
  type:"ပြင်ဆင်ပြီး စမ်း",date:nd,time:f.time||"10:00",note:"",status:"booked",createdAt:today()});
 audit("FITTING_DONE",(o?o.no:"")+" "+f.result);save();toast("Fitting ပြီးပြီး");fittingManager();return false}

/* ---------- RTW try-on + reservations ---------- */
function rtwManager(){
 fitDb();
 const holds=db.reservations.filter(r=>r.status==="active");
 const trys=[...db.tryons].slice(-8).reverse();
 openModal(`<h2>Ready-to-Wear စမ်းဝတ် / Hold</h2>
 <div style="display:flex;gap:8px;margin-bottom:12px">
 <button class="btn gold" style="flex:1" onclick="tryonForm()">+ စမ်းဝတ်</button>
 <button class="btn ghost" style="flex:1" onclick="holdForm()">+ Hold ထား</button></div>
 <div class="grouphead">Hold ထားဆဲ <span class="cnt">${holds.length}</span></div>
 ${holds.map(r=>`<div class="garmentbox"><b>${esc(r.name)}</b> ${esc(r.size)}/${esc(r.color)} ×${r.qty}
  <br><small>${esc(custName(r.customerId))} · ${fmtDate(r.expiresAt)} ထိ · ${money(r.price*r.qty)}</small>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
  <button class="btn small gold" onclick="holdConvert('${r.id}')">ရောင်းမယ်</button>
  <button class="btn small ghost" onclick="holdRelease('${r.id}')">ပြန်လွှတ်</button></div></div>`).join("")
  ||`<div class="empty">Hold မရှိပါ</div>`}
 ${trys.length?`<div class="grouphead">စမ်းဝတ် မှတ်တမ်း</div>${trys.map(t=>
  `<div class="garmentbox">${esc(t.name)} ${esc(t.size)}/${esc(t.color)} — <b>${esc(t.result)}</b>
   <br><small>${esc(custName(t.customerId))} · ${fmtDate(t.date)}${t.note?" · "+esc(t.note):""}</small></div>`).join("")}`:""}
 <div class="grouphead">လက်ကျန် (ရောင်းနိုင်တာ / စုစုပေါင်း)</div>
 ${activeProducts().map(p=>p.variants.map(v=>{const h=holdQty(p.id,v.size,v.color);
   return `<div class="totalrow"><span>${esc(p.name)} ${esc(v.size)}/${esc(v.color)}${h?` <small>(hold ${h})</small>`:""}</span>
   <span><b>${availQty(p,v)}</b> / ${v.stock}</span></div>`}).join("")).join("")||`<div class="empty">ပစ္စည်း မရှိပါ</div>`}`)}
function variantOptions(onlyAvail){
 return activeProducts().flatMap(p=>p.variants.map((v,i)=>{
  const a=availQty(p,v);if(onlyAvail&&a<=0)return "";
  return `<option value="${p.id}|${i}">${esc(p.name)} ${esc(v.size)}/${esc(v.color)} — ရောင်းနိုင် ${a}/${v.stock} · ${money(varPrice(p,v))}</option>`})).join("")}
function pickVariant(val){const [pid,i]=String(val).split("|");
 const p=db.products.find(x=>x.id===pid);return p?{p,v:p.variants[+i]}:null}
function custOptions(sel){return `<option value="">ဧည့်သည် (walk-in)</option>`+
 db.customers.map(c=>`<option value="${c.id}" ${c.id===sel?"selected":""}>${esc(c.name)}</option>`).join("")}
function tryonForm(){
 openModal(`<h2>စမ်းဝတ်</h2><form onsubmit="return tryonSave(event)">
 ${fld("Customer",`<select name="customerId">${custOptions()}</select>`)}
 ${fld("ပစ္စည်း",`<select name="variant" required>${variantOptions(false)}</select>`)}
 ${fld("ရလဒ်",`<select name="result"><option>အဆင်ပြေ</option><option>ပြင်ဆင်ရန် လို</option>
  <option>Size ပြောင်းရန်</option><option>မကြိုက်</option></select>`)}
 ${fld("မှတ်ချက်",`<input type="text" name="note" placeholder="ဥပမာ — လက်ရှည် လျှော့">`)}
 <div style="display:flex;gap:8px">
 <button class="btn ghost" style="flex:1" name="act" value="log">မှတ်တမ်းသာ</button>
 <button class="btn gold" style="flex:1" name="act" value="hold">Hold ထားမယ်</button></div></form>`)}
function tryonSave(e){e.preventDefault();const f=new FormData(e.target);
 const pv=pickVariant(f.get("variant"));if(!pv||!pv.v)return false;fitDb();
 const t={id:uid(),customerId:f.get("customerId")||"",pid:pv.p.id,name:pv.p.name,
  size:pv.v.size,color:pv.v.color,result:f.get("result"),note:f.get("note")||"",date:today()};
 db.tryons.push(t);audit("TRYON",t.name+" "+t.result);save();
 if(e.submitter&&e.submitter.value==="hold")return holdForm(t),false;
 toast("စမ်းဝတ် မှတ်ပြီး");rtwManager();return false}
function holdForm(fromTry){
 openModal(`<h2>Hold ထား (reserve)</h2><form onsubmit="return holdSave(event)">
 ${fld("Customer",`<select name="customerId">${custOptions(fromTry&&fromTry.customerId)}</select>`)}
 ${fld("ပစ္စည်း",`<select name="variant" required>${variantOptions(true)}</select>`)}
 <div style="display:flex;gap:8px">${fld("အရေအတွက်",`<input type="number" name="qty" value="1" min="1" required>`)}
 ${fld("ရက် (expiry)",`<input type="number" name="days" value="3" min="1" max="30" required>`)}</div>
 <button class="btn gold" style="width:100%">Hold ထားမယ်</button></form>`)}
function holdSave(e){e.preventDefault();const f=new FormData(e.target);
 const pv=pickVariant(f.get("variant"));if(!pv||!pv.v)return false;fitDb();
 const qty=+f.get("qty")||1;
 if(qty>availQty(pv.p,pv.v)){toast("ရောင်းနိုင်တာ "+availQty(pv.p,pv.v)+" ပဲ ရှိတယ်");return false}
 db.reservations.push({id:uid(),customerId:f.get("customerId")||"",pid:pv.p.id,name:pv.p.name,
  size:pv.v.size,color:pv.v.color,qty,price:varPrice(pv.p,pv.v),status:"active",
  createdAt:today(),expiresAt:offsetDate(+f.get("days")||3)});
 audit("HOLD",pv.p.name+" x"+qty);save();toast("Hold ထားပြီး");rtwManager();return false}
function holdRelease(id){const r=db.reservations.find(x=>x.id===id);if(!r)return;
 r.status="released";audit("HOLD_RELEASE",r.name);save();toast("ပြန်လွှတ်ပြီး");rtwManager()}
function holdConvert(id){const r=db.reservations.find(x=>x.id===id);if(!r||r.status!=="active")return;
 const p=db.products.find(x=>x.id===r.pid),v=p&&p.variants.find(x=>x.size===r.size&&x.color===r.color);
 if(!v||v.stock<r.qty){toast("Stock မလုံလောက်ပါ");return}
 openModal(`<h2>Hold → ရောင်းမယ်</h2>
 <p>${esc(r.name)} ${esc(r.size)}/${esc(r.color)} ×${r.qty} · <b>${money(r.price*r.qty)}</b></p>
 <form onsubmit="return holdDoConvert(event,'${id}')">
 ${fld("ငွေရှင်းနည်း",`<select name="method"><option>Cash</option><option>PromptPay</option><option>Bank Transfer</option></select>`)}
 <button class="btn gold" style="width:100%">ရောင်းမယ်</button></form>`)}
function holdDoConvert(e,id){e.preventDefault();const f=new FormData(e.target);
 const r=db.reservations.find(x=>x.id===id);if(!r||r.status!=="active")return false;
 const p=db.products.find(x=>x.id===r.pid),v=p.variants.find(x=>x.size===r.size&&x.color===r.color);
 v.stock-=r.qty;r.status="converted";r.convertedAt=today();
 db.counters=db.counters||{sale:2000,order:1000};
 const no="R-"+(++db.counters.sale);
 const sale={id:uid(),no,date:today(),items:[{pid:p.id,name:p.name+" "+r.size+"/"+r.color,
  size:r.size,color:r.color,qty:r.qty,price:r.price}],total:r.price*r.qty,
  method:f.get("method"),payRef:"",buyerName:custName(r.customerId),cashier:ROLES[role].name};
 db.sales.unshift(sale);
 db.stockMoves.unshift({id:uid(),item:p.name+" "+r.size+"/"+r.color,change:-r.qty,
  reason:"Hold ရောင်း "+no,date:today(),by:ROLES[role].name});
 audit("HOLD_CONVERT",no+" "+money(sale.total));save();showReceipt(sale);return false}

/* ---------- Slip redesign (80mm / A5) ---------- */
let slipFmt=localStorage.getItem("posSlipFmt")||"80";
function qrSvg(text,size){try{const q=qrcode(0,"M");q.addData(text);q.make();
 const n=q.getModuleCount(),c=size/n;let rects="";
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))
  rects+=`<rect x="${(x*c).toFixed(1)}" y="${(y*c).toFixed(1)}" width="${c.toFixed(1)}" height="${c.toFixed(1)}"/>`;
 return `<svg class="slipqr" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="#111">${rects}</svg>`}
 catch(e){return ""}}
function slipHtml(o){ /* o: {no,title,customer,lines:[[l,r]],total,paid,method,extra} */
 const bal=Math.max(0,o.total-o.paid);
 const banner=bal<=0?["ရှင်းပြီး PAID","paid"]:o.paid>0?["စရံရှင်းပြီး · ကျန် "+money(bal),"deposit"]
  :["မရှင်းရသေး · "+money(bal),"unpaid"];
 const a5=slipFmt==="a5";
 return `<div class="slip ${a5?"slip-a5":"slip-80"}">
 <div class="slip-shop">${esc(db.settings.shopName||"Atelier Fashion Studio")}</div>
 ${db.settings.address?`<div class="slip-sub">${esc(db.settings.address)}</div>`:""}
 ${db.settings.phone?`<div class="slip-sub">${esc(db.settings.phone)}</div>`:""}
 <div class="slip-title">${esc(o.title)}</div>
 <div class="slip-banner ${banner[1]}">${banner[0]}</div>
 <div class="slip-meta"><span>နံပါတ် <b>${esc(o.no)}</b></span><span>${fmtDate(today())}</span></div>
 ${o.customer?`<div class="slip-meta"><span>Customer</span><span><b>${esc(o.customer)}</b></span></div>`:""}
 ${o.extra||""}
 <div class="slip-lines">${o.lines.map(([l,r])=>
  `<div class="slip-line"><span>${esc(l)}</span><span>${esc(r)}</span></div>`).join("")}</div>
 <div class="slip-line slip-total"><span>စုစုပေါင်း</span><span>${money(o.total)}</span></div>
 <div class="slip-line"><span>ရှင်းပြီး${o.method?" ("+esc(o.method)+")":""}</span><span>${money(o.paid)}</span></div>
 <div class="slip-line slip-bal"><span>ကျန်ငွေ</span><span>${money(bal)}</span></div>
 <div class="slip-qrbox">${qrSvg(o.no,a5?110:84)}<div class="slip-sub">${esc(o.no)}</div></div>
 <div class="slip-foot">ကျေးဇူးတင်ပါတယ် · ขอบคุณค่ะ</div></div>`}
function slipModal(title,html,rerender){
 openModal(`<h2>${esc(title)}</h2>
 <div class="seg" style="margin-bottom:12px">
 <button class="${slipFmt==="80"?"sel":""}" onclick="setSlipFmt('80','${rerender}')">80mm</button>
 <button class="${slipFmt==="a5"?"sel":""}" onclick="setSlipFmt('a5','${rerender}')">A5</button></div>
 ${html}
 <div style="display:flex;gap:8px;margin-top:14px">
 <button class="btn ghost" style="flex:1" onclick="window.print()">Print</button>
 <button class="btn gold" style="flex:1" onclick="closeModal();render()">ပြီးပြီ</button></div>`)}
let _slipRerender=null;
function setSlipFmt(f,rerender){slipFmt=f;localStorage.setItem("posSlipFmt",f);
 if(_slipRerender)_slipRerender()}
showReceipt=function(s){_slipRerender=()=>showReceipt(s);
 slipModal("ဘောင်ချာ "+s.no,slipHtml({no:s.no,title:"ဘောင်ချာ / RECEIPT",
  customer:s.buyerName||"",lines:[...s.items.map(i=>[i.name+" ×"+i.qty,money(i.price*i.qty)]),...(+s.discount>0?[["လျှော့ဈေး","−"+money(s.discount)]]:[])],
  total:s.total,paid:s.total,method:s.method+(s.payRef?" Ref "+s.payRef:"")}),"receipt")};
printOrderSlip=function(id){const o=db.orders.find(x=>x.id===id);if(!o)return;
 _slipRerender=()=>printOrderSlip(id);
 const nextFit=fitDb().fittings.filter(f=>f.orderId===id&&f.status==="booked")
  .sort((a,b)=>a.date.localeCompare(b.date))[0];
 slipModal("Order Slip "+o.no,slipHtml({no:o.no,title:"အပ်ထည် SLIP / PICKUP SLIP",
  customer:custName(o.customerId),
  lines:[...o.garments.flatMap(g=>[[g.type+" · ချုပ်ခ",money(g.fee)],...(fabricCharge(g)>0?[["ပိတ်စဖိုး ("+fmtFabric(g.fabricMeters)+")",money(fabricCharge(g))]]:[])]),...(o.alterations||[]).filter(a=>+a.fee>0).map(a=>["ပြင်ဆင်ခ · "+(a.note||""),money(a.fee)]),...(+o.discount>0?[["လျှော့ဈေး","−"+money(o.discount)]]:[])],
  total:o.total,paid:o.paid,method:(o.payments&&o.payments.length)?o.payments[o.payments.length-1].method:"",
  extra:`<div class="slip-meta"><span>Fitting</span><span><b>${nextFit?fmtDate(nextFit.date)+" "+esc(nextFit.time||""):fmtDate(o.fittingDate)}</b></span></div>
   <div class="slip-meta"><span>လာယူရက်</span><span><b>${fmtDate(o.deliveryDate)}</b></span></div>`}),"order")};

/* ---------- entry points ---------- */
const _vOrders25=vOrders;
vOrders=function(){_vOrders25();fitDb();
 const tb=document.querySelector(".chipbar");
 if(tb&&ordSeg!=="archive"&&!tb.querySelector(".fitbtn"))tb.insertAdjacentHTML("beforeend",
  `<button class="fchip fitbtn" onclick="fittingManager()">${IC.calendar}<span>Fitting ရက်ချိန်း</span><b>${db.fittings.filter(f=>f.status==="booked").length}</b>${IC.chevR}</button>`)} ;
const _vProducts25=vProducts;
vProducts=function(){_vProducts25();fitDb();
 const main=document.getElementById("main");
 if(main&&!main.querySelector(".rtwbtn"))main.insertAdjacentHTML("afterbegin",
  `<div class="actionrow">
   <button class="btn ghost actionbtn rtwbtn" onclick="rtwManager()">${IC.bookmark}<span>စမ်းဝတ် / Hold</span><b class="actcnt">${db.reservations.filter(r=>r.status==="active").length}</b><span class="actchev">${IC.chevR}</span></button>
   <button class="btn ghost actionbtn" onclick="fittingManager()">${IC.calendar}<span>Fitting ရက်ချိန်း</span><span class="actchev">${IC.chevR}</span></button></div>`)};
const _orderDetail25=orderDetail;
orderDetail=function(id){_orderDetail25(id);fitDb();
 const modal=document.querySelector(".modal");if(!modal||modal.querySelector(".fitsect"))return;
 const fits=db.fittings.filter(f=>f.orderId===id).sort((a,b)=>a.date.localeCompare(b.date));
 modal.insertAdjacentHTML("beforeend",`<div class="section fitsect"><h2>Fitting ရက်ချိန်း</h2>
 ${fits.map(f=>`<p style="font-size:14px">• ${fmtDate(f.date)} ${esc(f.time||"")} — ${esc(f.type)}
  <span class="badge">${FIT_ST[f.status]||f.status}</span>${f.result?" · "+esc(f.result):""}</p>`).join("")
  ||`<p style="color:var(--muted);font-size:14px">မရှိပါ</p>`}
 <button class="btn ghost small" onclick="fitBookForm('${id}')">+ Fitting ချိန်းမယ်</button>
 <button class="btn ghost small" onclick="fittingManager()">အားလုံးကြည့်</button></div>`)};
fitDb();
