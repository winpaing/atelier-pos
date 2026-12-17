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
 let nb=document.getElementById("neworderbtn");
 if(!nb){nb=document.createElement("button");nb.id="neworderbtn";nb.className="neworderbtn";
  nb.innerHTML=IC.plus+"<span>အော်ဒါအသစ်</span>";nb.onclick=()=>orderForm();nav.before(nb)}
 nav.innerHTML=NAV13.map(([v,t,ic,cls])=>
  `<button class="navbtn ${cls} ${view===v?"active":""}" onclick="go('${v}')" aria-label="${t}">${ic}<span class="navfull">${t}</span><span class="navshort">${t}</span></button>`).join("");
 const rb=$("#rolebox");if(rb)rb.innerHTML="";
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
function orderRow13(o,acts){
 const c=custOf(o.customerId),bal=balOf(o);
 const phone=c.phone?`<a class="iconact" href="tel:${esc(String(c.phone).replace(/[^+\d]/g,""))}" aria-label="ဖုန်းဆက်ရန်" onclick="event.stopPropagation()">${IC.phone}</a>`:"";
 const ready=acts&&!["Ready","Delivered","Cancelled"].includes(o.status)
  ?`<button class="markready" onclick="markReady('${o.id}')">အသင့်ဖြစ်</button>`:"";
 return `<div class="grow">
  <button class="gmain" onclick="orderDetail('${o.id}')">
   <span class="gtitle">${esc(custName(o.customerId))} · ${o.garments.map(g=>esc(g.type)).join(", ")}</span>
   <span class="gsub">${statusChip(o)}<span>${esc(o.no)}</span></span></button>
  <span class="gright">${bal>0?`<span class="gamt">${money(bal)}</span><span class="gmeta">ကျန်ငွေ</span>`:`<span class="gmeta">ရှင်းပြီး</span>`}${dueLabel(o)}</span>
  ${acts?`<span class="rowacts">${phone}${ready}</span>`:`<span class="chev">${IC.chevR}</span>`}</div>`;
}
const glist=rows=>rows?`<div class="glist">${rows}</div>`:"";
function sect13(title,rows,cls=""){if(!rows)return"";
 return `<div class="sect"><h2 class="${cls}">${title}</h2>${glist(rows)}</div>`}
const bkkDateLabel=()=>new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Bangkok",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date());

/* ---------- Home ---------- */
vDashboard=function(){
 const t=today(),active=activeOrders();
 const overdue=active.filter(isOverdue).sort((a,b)=>(a.deliveryDate||"").localeCompare(b.deliveryDate||""));
 const fittings=active.filter(o=>o.fittingDate===t&&!isOverdue(o));
 const dueToday=active.filter(o=>o.deliveryDate===t&&!isOverdue(o)&&o.fittingDate!==t);
 const lowP=db.products.flatMap(p=>p.variants.map((v,i)=>({p,v,i}))).filter(x=>x.v.stock<=2);
 const lowF=db.fabrics.filter(f=>f.meters-(f.reserved||0)<3);
 const salesNet=db.sales.filter(s=>s.date===t).reduce((a,s)=>a+s.total-(s.refunded||0),0);
 const orderValue=db.orders.filter(o=>o.createdAt===t&&o.status!=="Cancelled").reduce((a,o)=>a+o.total,0);
 const received=salesNet+db.orders.flatMap(o=>o.payments).filter(p=>p.date===t).reduce((a,p)=>a+p.amount,0)
  -db.refunds.filter(r=>r.date===t&&r.type==="order").reduce((a,r)=>a+r.amount,0);
 const isEmpty=!db.products.length&&!db.customers.length&&!db.orders.length;
 const nothing=!overdue.length&&!fittings.length&&!dueToday.length&&!lowP.length&&!lowF.length;
 $("#main").innerHTML=pageHead("ပင်မ",bkkDateLabel())+`
 <div class="qa13">
  <button class="btn gold qa-primary" onclick="orderForm()">${IC.plus}<span>အော်ဒါအသစ်</span></button>
  <button class="btn qa-outline" onclick="go('pos')">${ICONS.pos}<span>အရောင်းမှတ်ရန်</span></button>
 </div>
 ${isEmpty?`<div class="empty"><b style="font-size:17px;color:var(--ink)">ဆိုင်အသစ် စတင်ရန်</b><br>အရင်ဆုံး ပစ္စည်း ဒါမှမဟုတ် ဖောက်သည် ထည့်ပါ။<br>
 <button class="btn gold" onclick="productForm()">+ ပစ္စည်း ထည့်မယ်</button><button class="btn ghost" onclick="customerForm()">+ ဖောက်သည် ထည့်မယ်</button></div>`:""}
 ${sect13(`ရက်ကျော် <span class="cnt">${overdue.length}</span>`,overdue.map(o=>orderRow13(o,true)).join(""),"red")}
 ${sect13(`ဒီနေ့ အစမ်းဝတ်ရန် <span class="cnt">${fittings.length}</span>`,fittings.map(o=>orderRow13(o,true)).join(""))}
 ${sect13(`ဒီနေ့ အပ်ရန် <span class="cnt">${dueToday.length}</span>`,dueToday.map(o=>orderRow13(o,true)).join(""))}
 ${sect13(`လက်ကျန်နည်း <span class="cnt">${lowP.length+lowF.length}</span>`,
   lowP.map(x=>`<button class="grow" onclick="stockTab='ready';go('products')"><span class="gmain"><span class="gtitle">${esc(x.p.name)}</span>
    <span class="gsub"><span>${esc(x.v.size)} / ${esc(x.v.color)}</span></span></span>
    <span class="gright"><span class="gamt" ${x.v.stock<=0?'style="color:var(--red)"':""}>ကျန် ${x.v.stock}</span></span><span class="chev">${IC.chevR}</span></button>`).join("")
  +lowF.map(f=>`<button class="grow" onclick="stockTab='fabric';go('products')"><span class="gmain"><span class="gtitle">အထည်စ ${esc(f.name)}</span>
    <span class="gsub"><span>${esc(f.color||"")}</span></span></span>
    <span class="gright"><span class="gamt">ကျန် ${(f.meters-(f.reserved||0)).toFixed(1)}m</span></span><span class="chev">${IC.chevR}</span></button>`).join(""))}
 ${!isEmpty&&nothing?`<div class="empty">ဒီနေ့ လုပ်စရာ အထူး မရှိပါ — အားလုံး အဆင်ပြေတယ်</div>`:""}
 <button class="salesstrip" onclick="go('reports')" aria-label="အစီရင်ခံစာ ကြည့်ရန်">
  <span class="ss"><span class="ssl">ဒီနေ့ ရောင်းရငွေ</span><span class="ssv">${money(salesNet+orderValue)}</span></span>
  <span class="ss"><span class="ssl">ငွေလက်ခံရရှိမှု</span><span class="ssv">${money(received)}</span></span>
 </button>`;
};

/* ---------- Orders ---------- */
let ordSeg="doing",ordQuick="";
const ORD_SEGS=[["doing","လုပ်ဆောင်ဆဲ"],["pickup","လာယူရန်"],["done","အပ်ပြီး"]];
function ordSegOf(o){return o.status==="Ready"?"pickup":o.status==="Delivered"?"done":"doing"}
