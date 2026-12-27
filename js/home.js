const NAV13=[
 ["dashboard","ပင်မ",IC.house,""],
 ["orders","အော်ဒါ",IC.clipboard,""],
 ["customers","ဖောက်သည်",IC.users,""],
 ["products","ပစ္စည်း",ICONS.products,""],
 ["reports","အစီရင်ခံစာ",IC.chart,""],
 ["pos","အရောင်းကောင်တာ",ICONS.pos,"deskonly"],
 ["settings","ဆက်တင်",ICONS.settings,"deskonly nav-settings"],
];
renderNav=function(){
 const nav=$("#nav");if(!nav)return;
 /* render-time role gate: tailor never gets an orderForm button in the DOM
    (staff.js scrub stays as safety net only); recreated if role changes */
 const isTailorNav=(typeof myRole==="function"&&myRole()==="tailor");
 let nb=document.getElementById("neworderbtn");
 if(isTailorNav){if(nb)nb.remove();nb=null}
 else if(!nb){nb=document.createElement("button");nb.id="neworderbtn";nb.type="button";nb.className="neworderbtn";
  nb.innerHTML=IC.plus+"<span>အော်ဒါအသစ်</span>";nb.onclick=()=>orderForm();nav.before(nb)}
 if(!nav.children.length){
  nav.innerHTML=NAV13.map(([v,t,ic,cls])=>
   `<button type="button" data-view="${v}" class="navbtn ${cls}" onclick="go('${v}')" aria-label="${t}">${ic}<span class="navfull">${t}</span><span class="navshort">${t}</span></button>`).join("");
  const rb=$("#rolebox");if(rb&&rb.innerHTML)rb.innerHTML="";
 }
 nav.querySelectorAll(".navbtn").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
};
/* status chips: new gray, cutting/sewing forest-soft, fitting amber, ready green, delivered gray, overdue red */
function statusChip(o){
 if(isOverdue(o))return `<span class="stchip red">ရက်ကျော်</span>`;
 const cls={New:"gray",Cutting:"forest",Sewing:"forest",Fitting:"amber",Alteration:"amber",QC:"forest",Ready:"green",Delivered:"gray","On Hold":"gray",Rework:"amber",Cancelled:"red"}[o.status]||"gray";
 return `<span class="stchip ${cls}">${STATUS_MM[o.status]||esc(o.status)}</span>`;
}
const custOf=id=>db.customers.find(c=>c.id===id)||{};
function markReady(id){const o=db.orders.find(x=>x.id===id);if(!o)return;
 const old=o.status;o.status="Ready";audit("ORDER_STATUS",o.no+" "+old+" → Ready");save();render();toast(o.no+" အသင့်ဖြစ်ပြီ")}
function orderRow13(o,acts,warn){
 const c=custOf(o.customerId),bal=balOf(o);
 /* render-time exclusion: tailor rows never contain money in the DOM,
    so no post-render scrub flash/leak (staff.js scrub = safety net) */
 const isTailor=(typeof myRole==="function"&&myRole()==="tailor");
 const phone=c.phone?`<a class="iconact" href="tel:${esc(String(c.phone).replace(/[^+\d]/g,""))}" aria-label="ဖုန်းဆက်ရန်" onclick="event.stopPropagation()">${IC.phone}</a>`:"";
 const ready=acts&&!["Ready","Delivered","Cancelled"].includes(o.status)
  ?`<button class="markready" onclick="markReady('${o.id}')">အသင့်ဖြစ်</button>`:"";
 return `<div class="grow">
  <button class="gmain" onclick="orderDetail('${o.id}')">
   <span class="gtitle"><span class="gtxt">${esc(custName(o.customerId))} · ${esc(garmentTypes(o)[0])}</span>${garmentChip(o)}</span>
   <span class="gsub">${statusChip(o)}${o.archived?`<span class="stchip gray">သိမ်းထား</span>`:""}<span>${esc(o.no)}</span></span></button>
  <span class="gright">${isTailor?"":bal>0?`<span class="gamt ${warn?"red":""}">${money(bal)}</span><span class="gmeta ${warn?"red":""}">ကျန်ငွေ</span>`:`<span class="gmeta">ရှင်းပြီး</span>`}${dueLabel(o)}</span>
  ${acts?`<span class="rowacts">${phone}${ready}</span>`:`<span class="chev">${IC.chevR}</span>`}</div>`;
}
const glist=rows=>rows?`<div class="glist">${rows}</div>`:"";
function sect13(title,rows,cls="",link=""){if(!rows)return"";
 return `<div class="sect"><div class="secthead"><h2 class="${cls}">${title}</h2>${link}</div>${glist(rows)}</div>`}
const sectLink=onclick=>`<button class="sectlink" onclick="${onclick}">အားလုံး ကြည့် ${IC.chevR}</button>`;
const bkkDateLabel=()=>new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Bangkok",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date());

/* ---------- Home ---------- */
vDashboard=function(){
 const t=today(),tm=offsetDate(1),active=activeOrders();
 const role=(typeof myRole==="function")?myRole():"owner";
 const byDue=(a,b)=>(a.deliveryDate||"").localeCompare(b.deliveryDate||"");
 const overdue=active.filter(isOverdue).sort(byDue);
 const fittings=active.filter(o=>o.fittingDate===t&&!isOverdue(o)).sort(byDue);
 const fitTmr=active.filter(o=>o.fittingDate===tm&&!isOverdue(o)).sort(byDue);
 const dueToday=active.filter(o=>o.deliveryDate===t&&!isOverdue(o)).sort(byDue);
 const dueTmr=active.filter(o=>o.deliveryDate===tm&&!isOverdue(o)).sort(byDue);
 const balDue=active.filter(o=>balOf(o)>0).sort(byDue);
 const balTotal=balDue.reduce((a,o)=>a+balOf(o),0);
 const lowP=role==="tailor"?[]:activeProducts().flatMap(p=>p.variants.map((v,i)=>({p,v,i}))).filter(x=>x.v.stock<=2);
 const lowF=role==="tailor"?[]:activeFabrics().filter(f=>f.meters-(f.reserved||0)<3);
 const salesNet=db.sales.filter(s=>s.date===t).reduce((a,s)=>a+s.total-(s.refunded||0),0);
 const newOrders=db.orders.filter(o=>o.createdAt===t&&o.status!=="Cancelled");
 const orderValue=newOrders.reduce((a,o)=>a+o.total,0);
 const received=salesNet+db.orders.flatMap(o=>o.payments).filter(p=>p.date===t).reduce((a,p)=>a+p.amount,0)
  -db.refunds.filter(r=>r.date===t&&r.type==="order").reduce((a,r)=>a+r.amount,0);
 const recent=[...db.orders].filter(o=>!o.archived&&o.status!=="Cancelled")
  .sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||""))||String(b.no).localeCompare(String(a.no))).slice(0,5);
 const isEmpty=!db.products.length&&!db.customers.length&&!db.orders.length;
 const nothing=!overdue.length&&!fittings.length&&!fitTmr.length&&!dueToday.length&&!dueTmr.length&&!balDue.length&&!lowP.length&&!lowF.length;
 const cap=(list,n=5)=>list.slice(0,n);
 const cell=(label,val,onclick,cls="",note="")=>onclick
  ?`<button class="dcell ${cls}" onclick="${onclick}"><span class="dlab">${label}</span><span class="dval">${val}</span>${note}</button>`
  :`<div class="dcell ${cls}"><span class="dlab">${label}</span><span class="dval">${val}</span>${note}</div>`;
 const note=t=>`<span style="display:block;font-size:11px;line-height:1.45;color:var(--muted);font-weight:500">${t}</span>`;
 /* Money: RECEIVED (cash actually in) is first + biggest — that is the
    closing number. Booked = counter sales + today's new order totals,
    which includes money NOT yet paid, so it is labelled as such and
    shown smaller/muted. Display only; amounts unchanged. */
 const summary=role==="tailor"
  ?cell("ရက်ကျော်",overdue.length,"go('orders')",overdue.length?"warn":"")
   +cell("လုပ်ဆောင်ဆဲ",active.length,"go('orders')")
   +cell("ဒီနေ့ Fitting",fittings.length,"go('orders')")
   +cell("ဒီနေ့ ယူ",dueToday.length,"go('orders')")
  :cell("ဒီနေ့ လက်ခံရငွေ",`<span style="font-size:20px">${money(received)}</span>`,role==="owner"?"go('reports')":"","",note("ပိုက်ဆံ အမှန်ဝင်ငွေ"))
   +cell("ဒီနေ့ စာရင်းတင်ငွေ",`<span style="font-size:15px;color:var(--muted)">${money(salesNet+orderValue)}</span>`,role==="owner"?"go('reports')":"","",note("အပ်ထည် မရှင်းရသေး ပါဝင်သည်"))
   +cell("ဒီနေ့ အော်ဒါ",newOrders.length,"go('orders')")
   +cell("လုပ်ဆောင်ဆဲ",active.length,"go('orders')");
 /* Role-ordered quick actions (render-time: tailor gets no orderForm/pos
    buttons at all; cashier Sell first; owner reports/Z second row) */
 const qa=role==="tailor"
  ?`<div class="qa13">
    <button class="btn gold qa-primary" onclick="go('orders')">${IC.clipboard}<span>${overdue.length?`ရက်ကျော် ${overdue.length} ခု ကြည့်မယ်`:"အော်ဒါ ကြည့်မယ်"}</span></button>
    <button class="btn qa-outline" onclick="go('customers')">${IC.users}<span>ဖောက်သည်</span></button>
   </div>`
  :role==="cashier"
  ?`<div class="qa13">
    <button class="btn gold qa-primary" onclick="go('pos')">${ICONS.pos}<span>အရောင်း (Sell)</span></button>
    <button class="btn qa-outline" onclick="orderForm()">${IC.plus}<span>အော်ဒါအသစ်</span></button>
   </div>`
  :`<div class="qa13">
    <button class="btn gold qa-primary" onclick="orderForm()">${IC.plus}<span>အော်ဒါအသစ်</span></button>
    <button class="btn qa-outline" onclick="go('pos')">${ICONS.pos}<span>အရောင်း</span></button>
   </div>
   <div class="qa13" style="margin-top:-8px">
    <button class="btn qa-outline" style="flex:1" onclick="go('reports')">${IC.chart}<span>အစီရင်ခံစာ</span></button>
    <button class="btn qa-outline" style="flex:1" onclick="dailyClose()">${IC.clipboard}<span>စာရင်းပိတ် (Z)</span></button>
   </div>`;
 $("#main").innerHTML=pageHead("ပင်မ",bkkDateLabel())+`
 ${qa}
 <div class="dashsum">${summary}</div>
 ${isEmpty&&role!=="tailor"?`<div class="onboard">
   <div class="onboard-t">ဆိုင် စတင်ရန်</div>
   <div class="onboard-row">
    ${role==="owner"?`<button class="btn ghost" onclick="productForm()">+ ပစ္စည်း</button>`:""}
    <button class="btn ghost" onclick="customerForm()">+ ဖောက်သည်</button>
    <button class="btn ghost" onclick="orderForm()">+ အော်ဒါ</button>
   </div></div>`:""}
 ${sect13(`ရက်ကျော် <span class="cnt">${overdue.length}</span>`,cap(overdue).map(o=>orderRow13(o,true,true)).join(""),"red",overdue.length>5?sectLink("go('orders')"):"")}
 ${sect13(`ဒီနေ့ Fitting <span class="cnt">${fittings.length}</span>`,cap(fittings).map(o=>orderRow13(o,true)).join(""))}
 ${sect13(`မနက်ဖြန် Fitting <span class="cnt">${fitTmr.length}</span>`,cap(fitTmr).map(o=>orderRow13(o,false)).join(""))}
 ${sect13(`ဒီနေ့ ယူ <span class="cnt">${dueToday.length}</span>`,cap(dueToday).map(o=>orderRow13(o,true)).join(""))}
 ${sect13(`မနက်ဖြန် ယူ <span class="cnt">${dueTmr.length}</span>`,cap(dueTmr).map(o=>orderRow13(o,false)).join(""))}
 ${role!=="tailor"?sect13(`${IC.warn} ကျန်ငွေ <span class="cnt">${balDue.length}</span> <span class="sectamt red">${money(balTotal)}</span>`,
   cap(balDue).map(o=>orderRow13(o,false,true)).join(""),"red",balDue.length>5?sectLink("go('orders')"):""):""}
 ${sect13(`${IC.warn} လက်ကျန်နည်း <span class="cnt">${lowP.length+lowF.length}</span>`,
   cap(lowP).map(x=>`<button class="grow" onclick="stockTab='ready';go('products')"><span class="gmain"><span class="gtitle">${esc(x.p.name)}</span>
    <span class="gsub"><span>${esc(x.v.size)} / ${esc(x.v.color)}</span></span></span>
    <span class="gright"><span class="gamt red">ကျန် ${x.v.stock}</span></span><span class="chev">${IC.chevR}</span></button>`).join("")
  +cap(lowF).map(f=>`<button class="grow" onclick="stockTab='fabric';go('products')"><span class="gmain"><span class="gtitle">အထည်စ ${esc(f.name)}</span>
    <span class="gsub"><span>${esc(f.color||"")}</span></span></span>
    <span class="gright"><span class="gamt red">ကျန် ${fmtFabric(f.meters-(f.reserved||0))}</span></span><span class="chev">${IC.chevR}</span></button>`).join(""),
   "red",(lowP.length+lowF.length)>5?sectLink("go('products')"):"")}
 ${!isEmpty&&nothing?`<div class="calmbar">ဒီနေ့ လုပ်စရာ မရှိပါ</div>`:""}
 ${recent.length?sect13(`နောက်ဆုံး အော်ဒါ`,recent.map(o=>orderRow13(o,false)).join(""),"",sectLink("go('orders')")):""}`;
};
/* ---------- Orders ---------- */
let ordSeg="doing",ordQuick="";
const ORD_SEGS=[["doing","လုပ်ဆောင်ဆဲ"],["pickup","လာယူရန်"],["done","အပ်ပြီး"]];
function ordSegOf(o){return o.status==="Ready"?"pickup":o.status==="Delivered"?"done":"doing"}
