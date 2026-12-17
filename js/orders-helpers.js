function vOrders(){
 const q=searchQ.toLowerCase();
 let list=db.orders.filter(o=>(orderFilter==="all"||o.status===orderFilter)&&(!q||o.no.toLowerCase().includes(q)||custName(o.customerId).toLowerCase().includes(q)));
 const cols=["New","Cutting","Sewing","Fitting","Ready"];
 $("#main").innerHTML=head("အပ်ထည် Orders","Production status နဲ့ payment status သီးခြား ကြည့်နိုင်တယ်",`<button class="btn gold" onclick="orderForm()">+ အပ်ထည် အသစ်</button>`)+`
 <div class="toolbar"><input class="search" placeholder="ရှာပါ" value="${esc(searchQ)}" oninput="searchQ=this.value;vOrders();const el=$('.search');el.focus();el.setSelectionRange(el.value.length,el.value.length)">
 <select style="width:auto" onchange="orderFilter=this.value;vOrders()"><option value="all">Status အားလုံး</option>${STATUSES.map(s=>`<option ${orderFilter===s?"selected":""} value="${s}">${STATUS_MM[s]} (${s})</option>`).join("")}</select></div>
 ${orderFilter==="all"&&!q?`<div class="kanban">${cols.map(c=>`<div class="kcol"><h3><span>${STATUS_MM[c]} · ${c}</span><span class="count">${list.filter(o=>o.status===c).length}</span></h3>
 ${list.filter(o=>o.status===c).map(o=>orderCard(o)).join("")||`<p style="color:var(--muted);font-size:13px">မရှိပါ</p>`}</div>`).join("")}</div>
 <div class="section"><h2>အခြား status များ</h2>${orderTable(list.filter(o=>!cols.includes(o.status)))}</div>`
 :orderTable(list)}`;
}
function orderCard(o){return `<div class="ocard ${isOverdue(o)?"overdue":""}" onclick="orderDetail('${o.id}')">
 <div style="display:flex;justify-content:space-between"><b>${o.no}</b>${isOverdue(o)?`<span class="badge red">Overdue</span>`:""}</div>
 <div>${esc(custName(o.customerId))}</div>
 <div style="font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(garmentSummary(o))}</div>
 <div style="font-size:13px">ယူရက် ${fmtDate(o.deliveryDate)}</div>
 <div style="margin-top:6px">${payBadge(o)} <span class="badge">ကျန် ${money(o.total-o.paid)}</span></div></div>`}
function orderTable(list){if(!list.length)return `<div class="empty">Order မရှိပါ</div>`;
 return `<table><tr><th>Order</th><th>Customer</th><th>အထည်များ</th><th>Status</th><th>ငွေ</th><th>ယူရက်</th></tr>
 ${list.map(o=>`<tr onclick="orderDetail('${o.id}')" style="cursor:pointer"><td><b>${o.no}</b>${isOverdue(o)?` <span class="badge red">Overdue</span>`:""}</td><td>${esc(custName(o.customerId))}</td><td>${esc(garmentSummary(o))}</td><td>${statusBadge(o)}</td><td>${payBadge(o)}<br><small>ကျန် ${money(o.total-o.paid)}</small></td><td>${fmtDate(o.deliveryDate)}</td></tr>`).join("")}</table>`}
let garmentCount=1;
function garmentFields(i){const sel=(name,opts)=>`<div class="field"><label>${name}</label><select name="g${i}_${name}">${opts.map(o=>`<option>${o}</option>`).join("")}</select></div>`;
 return `<div class="garmentbox"><b>အထည် ${i+1}</b><div class="formgrid" style="margin-top:10px">
 <div class="field"><label>အမျိုးအစား</label><input type="text" name="g${i}_type" placeholder="" required></div>
 <div class="field"><label>ချုပ်ခ (${curSym()})</label><input type="number" name="g${i}_fee" min="0" value="1500" required></div>
 ${sel("neckline",["Round","V","Boat","Halter","Square","မပါ"])}
 ${sel("sleeve",["လက်တို","လက်ရှည်","လက်ဖောင်း","လက်မပါ","လက်သုံးပုံ"])}
 ${sel("collar",["မပါ","ကော်လာပါ","တရုတ်ကော်လာ","Shirt collar"])}
 ${sel("lining",["ပါ","မပါ"])}
 ${sel("pockets",["မပါ","ဘေးအိတ်ကပ်","ရင်အိတ်ကပ်"])}
 ${sel("closure",["ဇစ်","ကြယ်သီး","ကြိုးချည်","မပါ"])}
 <div class="field"><label>ပိတ်စ ပိုင်ရှင်</label><select name="g${i}_fabricSource"><option value="shop">ဆိုင်ပိတ်စ</option><option value="customer">Customer ပိတ်စ</option></select></div>
 <div class="field"><label>ပိတ်စ</label><select name="g${i}_fabricId">${activeFabrics().map(f=>`<option value="${f.id}">${esc(f.name)} (${fmtFabric(f.meters)} ကျန်)</option>`).join("")}</select></div>
 </div><div class="field"><label>Design မှတ်ချက်</label><input type="text" name="g${i}_note" placeholder="ဥပမာ ခါးကျဉ်းကျဉ်း၊ ဇာအနားသတ်"></div></div>`}
function orderForm(){
 garmentCount=1;
 openModal(`<h2>အပ်ထည် အသစ်ဖွင့်ရန်</h2><form onsubmit="return saveOrder(event)">
 <div class="formgrid">
 <div class="field"><label>Customer</label><select name="customerId" required>${db.customers.map(c=>`<option value="${c.id}">${esc(c.name)} (${esc(c.phone)})</option>`).join("")}</select></div>
 <div class="field"><label>Fitting ရက်</label><input type="date" name="fittingDate" value="${offsetDate(3)}"></div>
 <div class="field"><label>ယူရက် Delivery</label><input type="date" name="deliveryDate" value="${offsetDate(7)}" required></div>
 <div class="field"><label>စရံငွေ (${curSym()})</label><input type="number" name="deposit" min="0" value="0"></div>
 <div class="field"><label>စရံ ငွေရှင်းနည်း</label><select name="payMethod"><option>Cash</option><option>PromptPay</option><option>Bank Transfer</option></select></div>
 </div>
 <div id="garments">${garmentFields(0)}</div>
 <button type="button" class="btn ghost small" onclick="addGarment()">+ အထည် ထပ်ထည့်</button>
 <label class="checkrow" style="margin-top:12px"><input type="checkbox" name="approved" checked> Quotation ကို customer အတည်ပြုပြီးပြီ</label>
 
 <button class="btn gold" style="width:100%;padding:13px;margin-top:12px">Order ဖွင့်မယ်</button></form>`);
}
function addGarment(){$("#garments").insertAdjacentHTML("beforeend",garmentFields(garmentCount++))}
function saveOrder(e){e.preventDefault();const f=new FormData(e.target);
 const cid=f.get("customerId"),cust=db.customers.find(c=>c.id===cid);
 const garments=[];
 for(let i=0;i<garmentCount;i++){if(!f.get(`g${i}_type`))continue;
  garments.push({id:uid(),type:f.get(`g${i}_type`),fee:+f.get(`g${i}_fee`)||0,
  spec:{neckline:f.get(`g${i}_neckline`),sleeve:f.get(`g${i}_sleeve`),collar:f.get(`g${i}_collar`),lining:f.get(`g${i}_lining`),pockets:f.get(`g${i}_pockets`),closure:f.get(`g${i}_closure`),darts:"",length:"",note:f.get(`g${i}_note`)||""},
  fabricSource:f.get(`g${i}_fabricSource`),fabricId:f.get(`g${i}_fabricId`),fabricMeters:2,materialCost:0,labourCost:0})}
 const total=garments.reduce((a,g)=>a+g.fee,0),deposit=Math.min(+f.get("deposit")||0,total);
 const order={id:uid(),no:"ORD-"+(1000+db.orders.length+1),customerId:cid,status:"New",
  paymentStatus:deposit>=total?"paid":deposit>0?"deposit":"unpaid",total,paid:deposit,
  fittingDate:f.get("fittingDate"),deliveryDate:f.get("deliveryDate"),tailor:"",
  approved:!!f.get("approved"),createdAt:today(),
  snapshot:JSON.parse(JSON.stringify(cust.measurements[cust.measurements.length-1]||{})),
  garments,alterations:[],qc:{stitch:false,size:false,closure:false,clean:false,iron:false},
  payments:deposit?[{id:uid(),amount:deposit,method:f.get("payMethod"),date:today(),note:"စရံ"}]:[]};
 db.orders.unshift(order);save();closeModal();view="orders";render();toast(order.no+" ဖွင့်ပြီး · စုစုပေါင်း "+money(total));return false}
function orderDetail(id){const o=db.orders.find(x=>x.id===id);if(!o)return;
 const snap=o.snapshot||{};
 openModal(`<h2>${o.no} — ${esc(custName(o.customerId))}</h2>
 <p>${statusBadge(o)} ${payBadge(o)} ${isOverdue(o)?`<span class="badge red">Overdue</span>`:""}</p>
 <p style="font-size:14px;color:var(--muted)">Fitting ${fmtDate(o.fittingDate)} · ယူရက် ${fmtDate(o.deliveryDate)} · Quotation ${o.approved?"အတည်ပြုပြီး":"မပြုရသေး"}</p>
 <div class="section"><h2>အထည်များ + Design Spec</h2>${o.garments.map(g=>{g.spec=g.spec||{};return `<div class="garmentbox"><b>${esc(g.type)}</b> — ${money(g.fee)}<br>
 <small>လည်ပင်း ${esc(g.spec.neckline)} · လက် ${esc(g.spec.sleeve)} · ကော်လာ ${esc(g.spec.collar)} · အတွင်းခံ ${esc(g.spec.lining)} · အိတ်ကပ် ${esc(g.spec.pockets)} · ${esc(g.spec.closure)}<br>
 ပိတ်စ ${g.fabricSource==="shop"?"ဆိုင်ပိတ်စ":"Customer ပိတ်စ"}${fabricCharge(g)>0?` <span class="fabriccharge">· ပိတ်စဖိုး ${money(fabricCharge(g))}</span>`:""}${g.spec.note?" · "+esc(g.spec.note):""}</small></div>`}).join("")}</div>
 <div class="section"><h2>ကိုယ်တိုင်း Snapshot (လက်မ)</h2><p style="font-size:14px">${MEASURE_FIELDS.filter(([k])=>snap[k]).map(([k,t])=>`${t} ${snap[k]}"`).join(" · ")||"မရှိပါ"}</p></div>
 <div class="section"><h2>ငွေစာရင်း</h2>
 ${+o.discount>0?`<div class="totalrow"><span>ပစ္စည်းစုစုပေါင်း</span><span>${money(+o.subtotal||o.total+ +o.discount)}</span></div><div class="totalrow"><span>လျှော့ဈေး</span><span>−${money(o.discount)}</span></div>`:""}
 <div class="totalrow"><span>စုစုပေါင်း</span><b>${money(o.total)}</b></div>
 <div class="totalrow"><span>ရှင်းပြီး</span><span>${money(o.paid)}</span></div>
 <div class="totalrow grand"><span>ကျန်ငွေ</span><span>${money(o.total-o.paid)}</span></div>
 ${o.payments.map(p=>`<p class="payhist">${fmtDate(p.date)} · ${esc(p.method)} · ${money(p.amount)} ${esc(p.note||"")}</p>`).join("")}
 ${o.total-o.paid>0?`<form class="paybox" onsubmit="return addPayment(event,'${o.id}')">
 <label class="paylab">ပမာဏ (${curSym()})</label>
 <div class="payamt"><span>${curSym()}</span><input type="number" name="amount" inputmode="decimal" min="1" max="${o.total-o.paid}" value="${o.total-o.paid}"></div>
 <div class="payquick">
 <button type="button" class="paychip" onclick="paySetAmt(this,${o.total-o.paid})">ကျန်ငွေ ${money(o.total-o.paid)}</button>
 <button type="button" class="paychip" onclick="paySetAmt(this,${Math.round((o.total-o.paid)/2)})">တစ်ဝက်</button>
 </div>
 <div class="paymethods">
 <button type="button" class="paymethod sel" data-m="Cash" onclick="paySetMethod(this)">ငွေသား</button>
 <button type="button" class="paymethod" data-m="PromptPay" onclick="paySetMethod(this)">PromptPay</button>
 <button type="button" class="paymethod" data-m="Bank Transfer" onclick="paySetMethod(this)">ဘဏ်လွှဲ</button>
 </div>
 <input type="hidden" name="method" value="Cash">
 <button class="btn gold paygo">လက်ခံငွေ</button></form>`:""}</div>
 <div class="section"><h2>Status ပြောင်းရန်</h2><div style="display:flex;gap:8px;flex-wrap:wrap">
 ${STATUSES.map(s=>`<button class="btn small ${o.status===s?"gold":"ghost"}" onclick="setStatus('${o.id}','${s}')">${STATUS_MM[s]}</button>`).join("")}</div></div>
 <div class="section"><h2>Fitting / Alteration မှတ်တမ်း</h2>
 ${o.alterations.map(a=>`<p style="font-size:14px">• ${fmtDate(a.date)} — ${esc(a.note)}</p>`).join("")||`<p style="color:var(--muted);font-size:14px">မရှိပါ</p>`}
 <form class="altform" onsubmit="return addAlteration(event,'${o.id}')">
 <label>ပြင်ဆင်ချက် မှတ်တမ်း</label>
 <textarea name="note" rows="2" placeholder="ဥပမာ — ခါး ၁ လက်မ သီ" required></textarea>
 <button class="btn gold">မှတ်တမ်း ထည့်မယ်</button></form></div>
 <div class="section"><h2>QC Checklist</h2>
 ${[["stitch","ချုပ်ရိုး သပ်ရပ်"],["size","အတိုင်းအတာ ကိုယ်တိုင်းနဲ့ ကိုက်"],["closure","ဇစ်/ကြယ်သီး အလုပ်လုပ်"],["clean","အစွန်းအထင်း မရှိ"],["iron","မီးပူတိုက်ပြီး"]].map(([k,t])=>`<label class="checkrow"><input type="checkbox" ${(o.qc||{})[k]?"checked":""} onchange="setQC('${o.id}','${k}',this.checked)"> ${t}</label>`).join("")}
 </div>`);
}
function setStatus(id,s){const o=db.orders.find(x=>x.id===id);o.status=s;save();orderDetail(id);renderNav();toast(o.no+" → "+STATUS_MM[s])}
function setQC(id,k,v){const o=db.orders.find(x=>x.id===id);o.qc=o.qc||{};o.qc[k]=v;save()}
function paySetAmt(btn,v){const f=btn.closest("form");f.amount.value=v;f.amount.focus()}
function paySetMethod(btn){const f=btn.closest("form");f.querySelectorAll(".paymethod").forEach(b=>b.classList.toggle("sel",b===btn));f.method.value=btn.dataset.m}
function addPayment(e,id){e.preventDefault();const f=new FormData(e.target);const o=db.orders.find(x=>x.id===id);
 const amt=Math.min(+f.get("amount")||0,o.total-o.paid);if(amt<=0)return false;
 o.paid+=amt;o.payments.push({id:uid(),amount:amt,method:f.get("method"),date:today(),note:"ကျန်ငွေ"});
 o.paymentStatus=o.paid>=o.total?"paid":"deposit";save();orderDetail(id);toast("ငွေလက်ခံပြီး "+money(amt));return false}
function addAlteration(e,id){e.preventDefault();const f=new FormData(e.target);const o=db.orders.find(x=>x.id===id);
 if(o.archived){const reason=prompt("Alteration ပြန်ဖွင့်ရန် အကြောင်းရင်း ရေးပါ:");
  if(!reason||!reason.trim())return toast("အကြောင်းရင်း မရေးရင် မဖွင့်ပါ"),false;
  o.archived=false;delete o.archivedAt;delete o.archivedBy;
  if(o.snapshot)delete o.snapshot._archive;o.status="Alteration";
  o.revisions=o.revisions||[];o.revisions.push({at:new Date().toISOString(),
   by:(typeof recName==="function"?recName():""),note:"Archive မှ Alteration ပြန်ဖွင့်: "+reason.trim(),
   oldTotal:o.total,newTotal:o.total});
  audit("ORDER_REOPEN",o.no+" "+reason.trim())}
 o.alterations.push({id:uid(),date:today(),note:f.get("note")});save();orderDetail(id);return false}

/* ---------- Customers ---------- */
function vCustomers(){
 const q=searchQ.toLowerCase();
 const list=db.customers.filter(c=>!q||c.name.toLowerCase().includes(q)||c.phone.includes(q));
 $("#main").innerHTML=head("Customers","ကိုယ်တိုင်း မှတ်တမ်းနဲ့တကွ",`<button class="btn gold" onclick="customerForm()">+ Customer အသစ်</button>`)+`
 <div class="toolbar"><input class="search" placeholder="ရှာပါ" value="${esc(searchQ)}" oninput="searchQ=this.value;vCustomers();const el=$('.search');el.focus();el.setSelectionRange(el.value.length,el.value.length)"></div>
 <div class="grid cards">${list.map(c=>{const m=c.measurements[c.measurements.length-1]||{};const orders=db.orders.filter(o=>o.customerId===c.id).length;
 return `<div class="card"><div style="display:flex;justify-content:space-between"><b style="font-size:18px">${esc(c.name)}</b>${c.vip?`<span class="badge rose">${c.vip}</span>`:""}</div>
 <div class="hint">${esc(c.phone)}${c.line?" · LINE "+esc(c.line):""} · Order ${orders} ခု</div>
 <p style="font-size:14px;margin:8px 0">${MEASURE_FIELDS.filter(([k])=>m[k]).slice(0,6).map(([k,t])=>`${t} ${m[k]}"`).join(" · ")||"ကိုယ်တိုင်း မရှိသေး"}</p>
 ${c.note?`<p style="font-size:13px;color:var(--muted)">${esc(c.note)}</p>`:""}
 <div style="display:flex;gap:8px;margin-top:10px"><button class="btn small ghost" onclick="measureForm('${c.id}')">ကိုယ်တိုင်း အသစ်</button>
 <button class="btn small ghost" onclick="measureHistory('${c.id}')">History (${c.measurements.length})</button></div></div>`}).join("")||`<div class="empty">Customer မတွေ့ပါ</div>`}</div>`;
}
function customerForm(){openModal(`<h2>Customer အသစ်</h2><form onsubmit="return saveCustomer(event)">
 <div class="formgrid"><div class="field"><label>နာမည်</label><input type="text" name="name" required></div>
 <div class="field"><label>ဖုန်း</label><input type="tel" name="phone" required></div>
 <div class="field"><label>LINE ID</label><input type="text" name="line"></div>
 <div class="field"><label>မှတ်ချက်</label><input type="text" name="note"></div></div>
 <label class="checkrow"><input type="checkbox" name="consent" required> ကိုယ်တိုင်း/ဓာတ်ပုံ သိမ်းရန် customer သဘောတူပြီး (PDPA)</label>
 <button class="btn gold" style="width:100%;padding:13px;margin-top:10px">သိမ်းမယ်</button></form>`)}
function saveCustomer(e){e.preventDefault();const f=new FormData(e.target);
 db.customers.unshift({id:uid(),name:f.get("name"),phone:f.get("phone"),line:f.get("line")||"",note:f.get("note")||"",vip:"",measurements:[]});
 save();closeModal();render();toast("Customer သိမ်းပြီး");return false}
function measureForm(cid){const c=db.customers.find(x=>x.id===cid);const last=c.measurements[c.measurements.length-1]||{};
 openModal(`<h2>${esc(c.name)} — ကိုယ်တိုင်း အသစ် (လက်မ)</h2><form onsubmit="return saveMeasure(event,'${cid}')">
 <div class="formgrid measures">${MEASURE_FIELDS.map(([k,t])=>`<div class="field"><label>${t}</label><input type="number" step="0.25" min="0" name="${k}" value="${last[k]||""}"></div>`).join("")}</div>
 <div class="field"><label>မှတ်ချက်</label><input type="text" name="note"></div>
 
 <button class="btn gold" style="width:100%;padding:13px">ကိုယ်တိုင်း သိမ်းမယ်</button></form>`)}
function saveMeasure(e,cid){e.preventDefault();const f=new FormData(e.target);const c=db.customers.find(x=>x.id===cid);
 const m={id:uid(),date:today(),unit:"inch",note:f.get("note")||""};
 MEASURE_FIELDS.forEach(([k])=>{const v=parseFloat(f.get(k));if(v)m[k]=v});
 c.measurements.push(m);save();closeModal();render();toast("ကိုယ်တိုင်း version အသစ် သိမ်းပြီး");return false}
function measureHistory(cid){const c=db.customers.find(x=>x.id===cid);
 openModal(`<h2>${esc(c.name)} — ကိုယ်တိုင်း History</h2>${[...c.measurements].reverse().map(m=>`<div class="garmentbox"><b>${fmtDate(m.date)}</b><br><small>${MEASURE_FIELDS.filter(([k])=>m[k]).map(([k,t])=>`${t} ${m[k]}"`).join(" · ")}</small>${m.note?`<br><small>${esc(m.note)}</small>`:""}</div>`).join("")||"<p>မရှိပါ</p>"}`)}
/* ---------- Products ---------- */
function vProducts(){
 $("#main").innerHTML=head("Products / Stock","Ready-made + ပိတ်စ လက်ကျန်",`<button class="btn gold" onclick="productForm()">+ Product အသစ်</button>`)+`
 <table><tr><th>Product</th><th>SKU</th><th>ဈေး</th><th>Variant / လက်ကျန်</th></tr>
 ${db.products.map(p=>`<tr><td><b>${esc(p.name)}</b><br><small>${p.category}</small></td><td>${p.sku}</td><td>${money(p.price)}</td>
 <td>${p.variants.map((v,i)=>`<span class="badge ${v.stock<=2?"red":"green"}" style="margin:2px">${v.size}/${esc(v.color)}: ${v.stock}</span>
 <button class="qtybtn" onclick="adjustStock('${p.id}',${i},1)">+</button><button class="qtybtn" onclick="adjustStock('${p.id}',${i},-1)">−</button>`).join("<br>")}</td></tr>`).join("")}</table>
 <div class="section"><h2>ပိတ်စ Stock</h2><table><tr><th>ပိတ်စ</th><th>အမျိုးအစား</th><th>အရောင်</th><th>ကျန်</th><th>ကုန်ကျ</th></tr>
 ${db.fabrics.map(f=>`<tr><td><b>${esc(f.name)}</b></td><td>${f.type}</td><td>${esc(f.color)}</td><td>${f.meters<3?`<span class="badge red">${f.meters}m</span>`:`${f.meters}m`}</td><td>${money(f.costPerMeter)}</td></tr>`).join("")}</table></div>
 <div class="section"><h2>Stock Movement မှတ်တမ်း</h2>${db.stockMoves.length?`<table><tr><th>ရက်</th><th>ပစ္စည်း</th><th>အပြောင်း</th><th>အကြောင်း</th><th>လုပ်သူ</th></tr>
 ${db.stockMoves.slice(0,15).map(m=>`<tr><td>${fmtDate(m.date)}</td><td>${esc(m.item)}</td><td>${m.change>0?"+":""}${m.change}</td><td>${esc(m.reason)}</td><td>${esc(m.by)}</td></tr>`).join("")}</table>`:`<div class="empty">မရှိပါ</div>`}</div>`;
}
function adjustStock(pid,i,d){const p=db.products.find(x=>x.id===pid);const v=p.variants[i];if(v.stock+d<0)return;
 v.stock+=d;db.stockMoves.unshift({id:uid(),item:`${p.name} ${v.size}/${v.color}`,change:d,reason:"လက်နဲ့ ညှိချက်",date:today(),by:ROLES[role].name});save();vProducts()}
function productForm(){openModal(`<h2>Product အသစ်</h2><form onsubmit="return saveProduct(event)">
 <div class="formgrid"><div class="field"><label>နာမည်</label><input type="text" name="name" required></div>
 <div class="field"><label>SKU</label><input type="text" name="sku" required></div>
 <div class="field"><label>ဈေး (${curSym()})</label><input type="number" name="price" min="0" required></div>
 <div class="field"><label>Size</label><input type="text" name="size" value="M"></div>
 <div class="field"><label>အရောင်</label><input type="text" name="color" value="အနက်"></div>
 <div class="field"><label>လက်ကျန်</label><input type="number" name="stock" min="0" value="5"></div></div>
 <button class="btn gold" style="width:100%;padding:13px">သိမ်းမယ်</button></form>`)}
function saveProduct(e){e.preventDefault();const f=new FormData(e.target);
 db.products.unshift({id:uid(),name:f.get("name"),sku:f.get("sku"),category:"Ready-made",price:+f.get("price"),cost:0,color:"#9d4e5a",
 variants:[{size:f.get("size"),color:f.get("color"),stock:+f.get("stock")||0}]});
 save();closeModal();render();toast("Product သိမ်းပြီး");return false}
/* ---------- Reports / Settings ---------- */
function vReports(){
 const byDay={};db.sales.forEach(s=>byDay[s.date]=(byDay[s.date]||0)+s.total);
 const active=db.orders.filter(o=>!["Delivered","Cancelled"].includes(o.status));
 $("#main").innerHTML=head("Reports","အရောင်း + ရရန်ရှိငွေ အကျဉ်းချုပ်")+`
 <div class="grid cards">
 <div class="card accent green"><div class="label">စုစုပေါင်း Ready-made အရောင်း</div><div class="value">${money(db.sales.reduce((a,s)=>a+s.total,0))}</div></div>
 <div class="card accent"><div class="label">အပ်ထည် ရရန်ရှိငွေ</div><div class="value">${money(active.reduce((a,o)=>a+o.total-o.paid,0))}</div></div>
 <div class="card accent rose"><div class="label">Order စုစုပေါင်း</div><div class="value">${db.orders.length}</div></div>
 </div>
 <div class="section"><h2>နေ့အလိုက် အရောင်း</h2><table><tr><th>ရက်</th><th>အရောင်း</th></tr>
 ${Object.entries(byDay).sort().reverse().map(([d,v])=>`<tr><td>${fmtDate(d)}</td><td>${money(v)}</td></tr>`).join("")||"<tr><td colspan=2>မရှိပါ</td></tr>"}</table></div>
 <div class="section"><h2>ဘောင်ချာများ</h2><table><tr><th>နံပါတ်</th><th>ရက်</th><th>ပစ္စည်း</th><th>ငွေ</th><th>နည်း</th></tr>
 ${db.sales.map(s=>`<tr><td><b>${s.no}</b></td><td>${fmtDate(s.date)}</td><td>${s.items.map(i=>esc(i.name)+" x"+i.qty).join(", ")}</td><td>${money(s.total)}</td><td>${s.method}</td></tr>`).join("")}</table></div>`;
}
function vSettings(){
 $("#main").innerHTML=head("Settings","ဆိုင် + ဝန်ထမ်း + Data")+`
 <div class="grid cards">
 <div class="card"><h2>Data Backup</h2>
 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
 <button class="btn gold" onclick="exportData()">Backup Export (JSON)</button>
 <button class="btn ghost" onclick="clearLocalData()">Local Data ရှင်းမယ်</button></div></div>
 <div class="card"><h2>နောက်အဆင့်</h2><p style="font-size:14px">Supabase ချိတ်ပြီး ဆိုင်ဝန်ထမ်းအားလုံး data တစ်ခု တည်းသုံးနိုင်အောင်၊ photo upload၊ LINE reminder တွေ Phase 2 မှာ ထည့်မယ်။</p></div>
 </div>`;
}
