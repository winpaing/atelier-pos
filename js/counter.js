let posCat="all",cartDiscount=0,cartDiscountOn=false,lastAddedPid=null,lastAddedAt=0;
const AUDIENCES=["Men","Women","Child","Unisex"];
const prodType=p=>String(p.category||"").replace(/^(Men|Women|Child|Unisex)\|/,"");
const prodAudience=p=>{if(p.audience&&AUDIENCES.includes(p.audience))return p.audience;
 const n=(p.name||"").toLowerCase();
 if(/\b(child|children|kid|kids|baby|boy|girl)\b/.test(n))return "Child";
 if(/\b(women|woman|lady|ladies|female)\b/.test(n)||/ဂါဝန်|ထဘီ/.test(p.category||""))return "Women";
 if(/\b(men|man|male)\b/.test(n))return "Men";
 return "Unisex"};
const cartSubtotal=()=>cart.reduce((a,i)=>a+i.price*i.qty,0);
/* v83: cashier 10% cap is dynamic — shrinking the cart after setting a
   discount must shrink the discount too, not just cap it at entry time */
const cartRole=()=>(typeof myRole==="function")?myRole():((typeof role!=="undefined")?role:"owner");
const cartDiscountCap=()=>{const sub=cartSubtotal();
 return cartRole()==="cashier"?Math.min(sub,Math.floor(sub*0.10)):sub};
const effCartDiscount=()=>Math.max(0,Math.min(cartDiscount||0,cartDiscountCap()));
const clampCartDiscount=()=>{const eff=effCartDiscount();
 if(cartDiscount!==eff)cartDiscount=eff;return eff};
const cartTotal=()=>Math.max(0,cartSubtotal()-effCartDiscount());
const prodOf=i=>db.products.find(p=>p.id===i.pid);
const varStock=v=>{const n=Number(v&&(v.stock??v.qty??v.stock_qty));return isFinite(n)?Math.max(0,n):0};
const varAvail=(p,v)=>Math.max(0,varStock(v)-(typeof holdQty==="function"?holdQty(p.id,v.size,v.color):0));
const prodAvail=p=>(p.variants||[]).reduce((a,v)=>a+varAvail(p,v),0);
function tileHTML(p){
 const stock=prodAvail(p);
 const badge=stock>0&&stock<=3?`<span class="stockbadge low">ကျန် ${stock} ထည်</span>`:"";
 return `<button class="tile ${stock<=0?"out":""} ${p.id===lastAddedPid&&Date.now()-lastAddedAt<1600?"justadded":""}" ${stock<=0?"disabled":""} onclick="tapProduct('${p.id}')" aria-label="${esc(p.name)}">
 <span class="thumb">${p.photo?`<img src="${esc(p.photo)}" alt="${esc(p.name)}" loading="eager" onerror="this.remove()">`:IC.shirt}${badge}</span>
 <span class="tbody"><span class="tprice">${money(p.price)}</span>
 <span class="tname">${esc(p.name)}</span>
 <span class="tmeta">${esc(prodAudience(p))} · ${esc(prodType(p))} · ${esc(p.sku||"")}</span>
 <span class="detailbtn">${stock<=0?"ကုန်ပြီ":"Detail · ထည့်မယ်"}</span></span></button>`}
function cartLinesHTML(){
 if(!cart.length)return `<div class="cartempty">${IC.bag}<b>အလွတ်</b></div>`;
 return cart.map((i,idx)=>{const p=prodOf(i);return `<div class="cline">
 <span class="cthumb">${p&&p.photo?`<img src="${esc(p.photo)}" alt="" onerror="this.remove()">`:IC.shirt}</span>
 <div><div class="cname">${esc(i.name)}</div><div class="cmeta">${esc(i.size)} / ${esc(i.color)}</div>
 <div class="cunit">${money(i.price)} × ${i.qty}</div></div>
 <div class="cright"><span class="clinetotal">${money(i.price*i.qty)}</span>
 <span style="display:flex;gap:4px;align-items:center"><span class="qtyctl">
 <button onclick="cartQty(${idx},-1)" aria-label="လျှော့">${IC.minus}</button><span class="q">${i.qty}</span>
 <button onclick="cartQty(${idx},1)" aria-label="တိုး">${IC.plus}</button></span>
 <button class="cremove" onclick="removeCartLine(${idx})" aria-label="ဖယ်ရန်">${IC.trash}</button></span></div></div>`}).join("")}
function cartFootHTML(inDrawer){
 const sub=cartSubtotal(),disc=clampCartDiscount(),total=sub-disc,discOn=cartDiscountOn||disc>0;
 return `<div class="trow2"><span>ပစ္စည်းစုစုပေါင်း</span><span>${money(sub)}</span></div>
 <label class="checkrow discswitch"><input type="checkbox" ${discOn?"checked":""} onchange="setDiscountToggle(this.checked,${inDrawer?"true":"false"})"> ${IC.percent}<span>လျှော့ဈေး</span></label>
 ${discOn?`<div class="discrow"><label for="${inDrawer?"discD":"discP"}">လျှော့ဈေး (${curSym()})</label>
 <span class="discwrap">${IC.percent}<input id="${inDrawer?"discD":"discP"}" data-num="1" type="text" inputmode="numeric" value="${cartDiscount||""}" placeholder="0" onchange="setDiscount(this.value,${inDrawer?"true":"false"})"></span></div>`:""}
 ${disc?`<div class="trow2 disc"><span>လျှော့ဈေး</span><span>−${money(disc)}</span></div>`:""}
 <div class="trow2 grand"><span>ကျသင့်ငွေ</span><span>${money(total)}</span></div>
 <button class="btn gold paybtn" ${cart.length?"":"disabled"} onclick="openPaySheet()">${IC.wallet} ငွေချေမည် · ${money(total)}</button>`}
function setDiscount(v,inDrawer){cartDiscount=Math.max(0,parseNum(v));cartDiscountOn=true;if(inDrawer)openCartDrawer();else vPOS()}
function setDiscountToggle(on,inDrawer){cartDiscountOn=!!on;if(!on)cartDiscount=0;
 if(inDrawer)openCartDrawer();else vPOS();
 if(on){const el=document.getElementById(inDrawer?"discD":"discP");if(el)el.focus()}}
let _undoRemoved=null;
function toastUndo(msg){$("#toastroot").innerHTML=`<div class="toast"><span>${esc(msg)}</span><button onclick="undoRemove()">ပြန်ထည့်မည်</button></div>`;clearTimeout(_toastT);_toastT=setTimeout(()=>$("#toastroot").innerHTML="",5000)}
function undoRemove(){if(!_undoRemoved)return;cart.splice(Math.min(_undoRemoved.idx,cart.length),0,_undoRemoved.item);_undoRemoved=null;clampCartDiscount();clearTimeout(_toastT);$("#toastroot").innerHTML="";if(document.getElementById("cartdrawer"))openCartDrawer();else vPOS()}
function removeCartLine(idx){const item=cart[idx];if(!item)return;_undoRemoved={item,idx};cart.splice(idx,1);if(!cart.length){cartDiscount=0;cartDiscountOn=false}else clampCartDiscount();
 if(document.getElementById("cartdrawer"))openCartDrawer();else vPOS();toastUndo(item.name+" ဖယ်လိုက်ပြီ")}
function openCartDrawer(){
 openModal(`<div id="cartdrawer"><h2>ခြင်းတောင်း · ${cart.reduce((a,i)=>a+i.qty,0)} ထည်</h2>
 <div class="drawerlines">${cartLinesHTML()}</div><div class="drawerfoot">${cartFootHTML(true)}</div></div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet")}
let varPick=null;
function tapProduct(pid){
 const p=db.products.find(x=>x.id===pid);if(!p)return;
 const avail=p.variants.map((v,i)=>({...v,i})).filter(v=>varAvail(p,v)>0);
 if(!avail.length)return;
 varPick={pid,qtys:{},sel:avail[0].i};renderVarPick()}
function varSel(vi){varPick.sel=vi;renderVarPick()}
function varQty(vi,d){const p=db.products.find(x=>x.id===varPick.pid),v=p.variants[vi];
 const max=varAvail(p,v)-(cart.find(i=>i.pid===p.id&&i.size===v.size&&i.color===v.color)?.qty||0);
 varPick.qtys[vi]=Math.max(0,Math.min(max,(varPick.qtys[vi]||0)+d));renderVarPick()}
function renderVarPick(){const p=db.products.find(x=>x.id===varPick.pid);if(!p)return;
 const tot=Object.values(varPick.qtys).reduce((a,b)=>a+b,0);
 const amt=p.variants.reduce((a,v,i)=>a+(varPick.qtys[i]||0)*varPrice(p,v),0);
 const si=varPick.sel??0,sv=p.variants[si],sav=sv?varAvail(p,sv):0,sq=varPick.qtys[si]||0;
 const picked=p.variants.map((v,i)=>varPick.qtys[i]?esc(v.size)+" × "+varPick.qtys[i]:"").filter(Boolean).join(" · ");
 openModal(`<div class="vardetail">
 <div class="varphoto">${p.photo?`<img src="${esc(p.photo)}" alt="${esc(p.name)}" onerror="this.remove()">`:IC.shirt}</div>
 <b class="varname">${esc(p.name)}</b>
 <div class="varprice">Price: ${money(sv?varPrice(p,sv):p.price)}</div>
 <div class="varlab">Size: <b>${sv?esc(sv.size):""}</b>${sv&&sv.color?` · ${esc(sv.color)}`:""} <span class="${sav<=0?"redtext":sav<=2?"ambertext":"varstock"}">${sav>0?"ကျန် "+sav:"ကုန်ပြီ"}</span></div>
 <div class="sizechips">${p.variants.map((v,i)=>{const av=varAvail(p,v),q=varPick.qtys[i]||0;return `<button class="sizechip ${i===si?"sel":""} ${av<=0?"out":""}" ${av<=0?"disabled":""} onclick="varSel(${i})">${esc(v.size)}${q?`<span class="chipq">${q}</span>`:""}${v.color&&p.variants.filter(x=>x.size===v.size).length>1?`<small>${esc(v.color)}</small>`:""}</button>`}).join("")}</div>
 <div class="varlab">Quantity to buy:</div>
 <div class="varbuyrow"><span class="roundstep"><button ${sq<=0?"disabled":""} onclick="varQty(${si},-1)" aria-label="လျှော့">−</button><span class="q">${sq}</span>
 <button ${sav<=0||sq>=sav?"disabled":""} onclick="varQty(${si},1)" aria-label="တိုး">+</button></span>
 <button class="btn gold addcartbtn" ${tot?"":"disabled"} onclick="addPicked()">Add to Cart${tot?` · ${tot} ထည် · ${money(amt)}`:""}</button></div>
 ${picked?`<div class="varpicked">ရွေးထားသည်: ${picked}</div>`:""}</div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet")}
function addPicked(){const p=db.products.find(x=>x.id===varPick.pid);if(!p)return;let n=0;
 p.variants.forEach((v,i)=>{let q=varPick.qtys[i]||0;if(!q)return;
  const ex=cart.find(x=>x.pid===p.id&&x.size===v.size&&x.color===v.color);
  if(ex)ex.qty+=q;else cart.push({pid:p.id,name:p.name,size:v.size,color:v.color,price:varPrice(p,v),qty:q});n+=q});
 lastAddedPid=p.id;lastAddedAt=Date.now();varPick=null;closeModal();vPOS();toast(p.name+" "+n+" ထည် ထည့်ပြီး")}
function addVariant(pid,vi){
 const p=db.products.find(x=>x.id===pid),v=p.variants[vi];if(!v||varAvail(p,v)<=0)return;
 const ex=cart.find(i=>i.pid===pid&&i.size===v.size&&i.color===v.color);
 if(ex){if(ex.qty>=varAvail(p,v))return toast("လက်ကျန် မလုံလောက်ပါ");ex.qty++}
 else cart.push({pid,name:p.name,size:v.size,color:v.color,price:varPrice(p,v),qty:1});
 lastAddedPid=pid;lastAddedAt=Date.now();closeModal();vPOS();toast(p.name+" ("+v.size+"/"+v.color+") ထည့်ပြီး");const _hlPid=pid,_hlAt=lastAddedAt;setTimeout(()=>{if(lastAddedPid!==_hlPid||lastAddedAt!==_hlAt)return;lastAddedPid=null;const t=document.querySelector(".tile.justadded");if(t)t.classList.remove("justadded")},1600)}
const _cartQty10=cartQty;
cartQty=function(idx,d){
 const i=cart[idx];if(!i)return;
 if(d>0){const p=prodOf(i),v=p&&p.variants.find(x=>x.size===i.size&&x.color===i.color);
  if(v&&i.qty>=varAvail(p,v))return toast("လက်ကျန် မလုံလောက်ပါ")}
 i.qty+=d;if(i.qty<=0)cart.splice(idx,1);if(!cart.length){cartDiscount=0;cartDiscountOn=false}else clampCartDiscount();
 if(document.getElementById("cartdrawer"))openCartDrawer();else vPOS()};
vPOS=function(){
 const q=searchQ.trim().toLowerCase();
 const types=[...new Set(activeProducts().map(p=>prodType(p)).filter(Boolean))];
 const cats=["all",...AUDIENCES.filter(a=>activeProducts().some(p=>prodAudience(p)===a)),...types];
 if(!cats.includes(posCat))posCat="all";
 const list=activeProducts().filter(p=>(posCat==="all"||prodType(p)===posCat||prodAudience(p)===posCat)&&
  (!q||p.name.toLowerCase().includes(q)||(p.sku||"").toLowerCase().includes(q)||(p.category||"").toLowerCase().includes(q)||prodAudience(p).toLowerCase().includes(q)));
 const count=cart.reduce((a,i)=>a+i.qty,0);
 $("#main").innerHTML=`
 <div class="poshead"><div><h1>အရောင်းကောင်တာ</h1></div></div>
 <div class="poslayout">
  <div class="posleft">
   <div class="posbar">
    <div class="possearch">${IC.search}
     <input class="search" type="search" placeholder="ရှာပါ" value="${esc(searchQ)}" aria-label="ပစ္စည်း ရှာရန်"
      oninput="searchQ=this.value;vPOS();const el=document.querySelector('.possearch input');el.focus();el.setSelectionRange(el.value.length,el.value.length)">
     ${searchQ?`<button class="posclear" onclick="searchQ='';vPOS()" aria-label="ရှင်းရန်">${IC.x}</button>`:""}
    </div>
    <div class="catrail">${cats.map(c=>`<button class="catbtn ${posCat===c?"sel":""}" onclick="posCat='${esc(c)}';vPOS()">${c==="all"?"အားလုံး":esc(c)}</button>`).join("")}</div>
   </div>
   <div class="posgrid">${list.map(tileHTML).join("")||
    `<div class="empty posempty"><b>${activeProducts().length?"ပစ္စည်း မတွေ့ပါ":"မရှိပါ"}</b><br>${activeProducts().length?"မတွေ့ပါ":""}${activeProducts().length?"":`<br><button class="btn" onclick="productForm()">+ ပစ္စည်း ထည့်မယ်</button>`}</div>`}
   </div>
  </div>
  <aside class="cartpanel">
   <div class="carthead">${IC.bag}<h2>ခြင်းတောင်း</h2><span class="cartcount">${count} ထည်</span>
   ${cart.length?`<button class="clearcart" onclick="cart=[];cartDiscount=0;cartDiscountOn=false;vPOS()">အကုန်ဖယ်</button>`:""}</div>
   <div class="cartlines">${cartLinesHTML()}</div>
   <div class="cartfoot">${cartFootHTML(false)}</div>
  </aside>
 </div>
 ${cart.length?`<div class="cartbar"><button type="button" class="cbleft" onclick="openCartDrawer()" aria-label="ခြင်းတောင်း">${IC.bag}
  <span class="cbmain"><span class="cbcount">${count} ထည်</span><br><span class="cbtotal">${money(cartTotal())}</span></span></button>
  <button type="button" class="cbcharge" onclick="openPaySheet()">${IC.wallet} ငွေရှင်းမယ်</button></div>`:""}`;
 const s=document.querySelector(".possearch input");
 if(s&&document.activeElement!==s&&!searchQ&&window.innerWidth>820)s.focus()};
/* payment sheet + checkout honour discount */
openPaySheet=function(){if(!cart.length)return;
 closeModal();payPreset=null;
 openModal(`<div id="paysheet"></div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet");
 renderPaySheet(cartTotal())};
const _renderPaySheet10=renderPaySheet;
renderPaySheet=function(total){_renderPaySheet10(total);
 const el=document.getElementById("paysheet");if(!el)return;
 const icons={Cash:IC.wallet,PromptPay:IC.qr,"Bank Transfer":IC.landmark};
 el.querySelectorAll(".paymethod").forEach(b=>{
  const m=(b.getAttribute("onclick")||"").match(/payMethod='([^']+)'/)?.[1];
  if(m&&icons[m])b.innerHTML=`<span style="display:flex;flex-direction:column;align-items:center;gap:6px"><span style="display:flex">${icons[m].replace("<svg",'<svg width="24" height="24"')}</span>${m==="Cash"?"ငွေသား":m}</span>`})};
const _checkout10=checkout;
checkout=function(){
 const sub=cartSubtotal(),disc=clampCartDiscount(),before=db.sales.length;
 try{_checkout10();
  if(db.sales.length>before){const sale=db.sales[0];
   if(disc>0){sale.subtotal=sub;sale.discount=disc;sale.total=sub-disc;audit("DISCOUNT",sale.no+" −"+money(disc));save();showReceipt(sale)}
   cartDiscount=0;cartDiscountOn=false}}
 finally{checkoutBusy=false}};


/* ===== v12: simple + useful tabs (Home/Orders/Customers/Stock/Reports/Settings) ===== */
const balOf=o=>Math.max(0,o.total-o.paid);
const activeOrders=()=>db.orders.filter(o=>!o.archived&&!["Delivered","Cancelled"].includes(o.status));
const dueLabel=o=>{const d=daysLeft(o);return d<0?`<span class="lmeta red">${-d} ရက် ကျော်ပြီ</span>`:d===0?`<span class="lmeta amber">ဒီနေ့ ယူရက်</span>`:d===1?`<span class="lmeta amber">မနက်ဖြန် ယူရက်</span>`:`<span class="lmeta">ယူရက် ${fmtDate(o.deliveryDate)}</span>`};
function orderRow(o,tag){return `<button class="lrow" onclick="orderDetail('${o.id}')">
 <span class="lmain"><span class="ltitle"><span class="gtxt">${esc(custName(o.customerId))} · ${esc(garmentTypes(o)[0])}</span>${garmentChip(o)}</span><br>
 <span class="lsub">${o.no} · ${STATUS_MM[o.status]}${tag?" · "+tag:""}</span></span>
 <span class="lright">${balOf(o)>0?`<span class="lamt">${money(balOf(o))}</span><br><span class="lmeta">ကျန်ငွေ</span>`:`<span class="lmeta">ရှင်းပြီး</span>`}<br>${dueLabel(o)}</span>
 <span class="chev">${IC.chevR}</span></button>`}
function sect(title,rows,cls=""){if(!rows)return"";return `<div class="sect"><h2 class="${cls}">${title}</h2><div class="lcard">${rows}</div></div>`}
function searchRow(ph,fn){return `<div class="searchrow">${IC.search}<input placeholder="${ph}" value="${esc(searchQ)}" oninput="searchQ=this.value;${fn}();const el=document.querySelector('.searchrow input');el.focus();el.setSelectionRange(el.value.length,el.value.length)"></div>`}
function pageHead(title,sub,btn=""){return `<div class="pagehead"><div><h1>${title}</h1></div>${btn}</div>`}

/* ---------- Home ---------- */
vDashboard=function(){
 const t=today(),tmr=offsetDate(1);
 const salesToday=db.sales.filter(s=>s.date===t).reduce((a,s)=>a+s.total-(s.refunded||0),0)
  +db.orders.flatMap(o=>o.payments).filter(p=>p.date===t).reduce((a,p)=>a+p.amount,0);
 const active=activeOrders(),overdue=active.filter(isOverdue);
 const dueSoon=active.filter(o=>!isOverdue(o)&&(o.deliveryDate===t||o.deliveryDate===tmr));
 const fitting=active.filter(o=>o.fittingDate===t);
 const unpaid=active.filter(o=>balOf(o)>0).sort((a,b)=>balOf(b)-balOf(a));
 const outstanding=unpaid.reduce((a,o)=>a+balOf(o),0);
 const lowP=db.products.flatMap(p=>p.variants.map(v=>({p,v}))).filter(x=>x.v.stock<=2);
 const lowF=db.fabrics.filter(f=>f.meters-(f.reserved||0)<3);
 const isEmpty=!db.products.length&&!db.customers.length&&!db.orders.length;
 const nothing=!overdue.length&&!dueSoon.length&&!fitting.length&&!lowP.length&&!lowF.length;
 $("#main").innerHTML=pageHead("Home","ဒီနေ့ "+fmtDate(t))+`
 <div class="qa">
  <button onclick="orderForm()">${ICONS.orders}<span>+ အပ်ထည်</span></button>
  <button onclick="customerForm()">${ICONS.customers}<span>+ Customer</span></button>
  <button onclick="go('pos')">${ICONS.pos}<span>အရောင်းကောင်တာ</span></button>
 </div>
 <div class="sumrow">
  <button class="sum" onclick="go('reports')"><span class="sl">ဒီနေ့ ဝင်ငွေ</span><br><span class="sv">${money(salesToday)}</span></button>
  <button class="sum" onclick="go('orders')"><span class="sl">မပြီးသေး အပ်ထည်</span><br><span class="sv">${active.length}</span></button>
  <button class="sum" onclick="go('orders')"><span class="sl">ရရန်ရှိငွေ</span><br><span class="sv">${money(outstanding)}</span></button>
  <button class="sum ${overdue.length?"red":""}" onclick="orderFilter='overdue';view='orders';render()"><span class="sl">ရက်ကျော်</span><br><span class="sv">${overdue.length}</span></button>
 </div>
 ${isEmpty?`<div class="empty">
 <button class="btn gold" onclick="productForm()">+ ပစ္စည်း ထည့်မယ်</button><button class="btn ghost" onclick="customerForm()">+ Customer ထည့်မယ်</button></div>`:""}
 ${sect(`ရက်ကျော် <span class="cnt">${overdue.length}</span>`,overdue.map(o=>orderRow(o)).join(""),"red")}
 ${sect(`ဒီနေ့ / မနက်ဖြန် ယူရက် <span class="cnt">${dueSoon.length}</span>`,dueSoon.map(o=>orderRow(o)).join(""))}
 ${sect(`ဒီနေ့ Fitting <span class="cnt">${fitting.length}</span>`,fitting.map(o=>orderRow(o,"Fitting")).join(""))}
 ${unpaid.length?sect(`ကျန်ငွေ ရရန် <span class="cnt">${money(outstanding)}</span>`,unpaid.slice(0,5).map(o=>orderRow(o)).join("")
  +(unpaid.length>5?`<button class="lrow" onclick="go('orders')"><span class="lmain"><span class="ltitle" style="color:var(--primary)">နောက်ထပ် ${unpaid.length-5} ခု ကြည့်ရန်</span></span><span class="chev">${IC.chevR}</span></button>`:"")):""}
 ${sect(`Stock နည်း <span class="cnt">${lowP.length+lowF.length}</span>`,
   lowP.map(x=>`<button class="lrow" onclick="go('products')"><span class="lmain"><span class="ltitle">${esc(x.p.name)}</span><br><span class="lsub">${x.v.size} / ${esc(x.v.color)}</span></span><span class="lright"><span class="lamt ${x.v.stock<=0?"red":""}">ကျန် ${x.v.stock}</span></span><span class="chev">${IC.chevR}</span></button>`).join("")
  +lowF.map(f=>`<button class="lrow" onclick="go('products')"><span class="lmain"><span class="ltitle">ပိတ်စ ${esc(f.name)}</span><br><span class="lsub">${esc(f.color||"")}</span></span><span class="lright"><span class="lamt">ကျန် ${fmtFabric(f.meters-(f.reserved||0))}</span></span><span class="chev">${IC.chevR}</span></button>`).join(""))}
 ${!isEmpty&&nothing?`<div class="empty">မရှိပါ</div>`:""}`;
};

/* ---------- Orders ---------- */
orderViewMode="list";
const ORDER_FLOW=["New","Cutting","Sewing","Fitting","Alteration","QC","Ready","Delivered"];
vOrders=function(){
 const q=searchQ.toLowerCase(),active=activeOrders();
 const chips=[["all","အားလုံး",active.length],["overdue","ရက်ကျော်",active.filter(isOverdue).length],
  ...ORDER_FLOW.slice(0,7).map(s=>[s,STATUS_MM[s],db.orders.filter(o=>o.status===s).length]),
  ["Delivered","ယူပြီး",db.orders.filter(o=>o.status==="Delivered").length]];
 let list=db.orders.filter(o=>{
  if(orderFilter==="all"&&["Delivered","Cancelled"].includes(o.status))return false;
  if(orderFilter==="overdue"&&!isOverdue(o))return false;
  if(!["all","overdue"].includes(orderFilter)&&o.status!==orderFilter)return false;
  return !q||o.no.toLowerCase().includes(q)||custName(o.customerId).toLowerCase().includes(q)
   ||o.garments.some(g=>g.type.toLowerCase().includes(q))});
 list.sort((a,b)=>(a.deliveryDate||"").localeCompare(b.deliveryDate||""));
 const kanban=orderViewMode==="kanban"&&window.innerWidth>820&&orderFilter==="all"&&!q;
 $("#main").innerHTML=pageHead("အပ်ထည် Orders",`မပြီးသေး ${active.length} ခု`,
  `<button class="btn ghost deskonley" onclick="orderViewMode=orderViewMode==='kanban'?'list':'kanban';vOrders()">${orderViewMode==="kanban"?"List":"Kanban"}</button>
   <button class="btn gold addbtn" onclick="orderForm()">+ အသစ်</button>`)
 +searchRow("Order နံပါတ် / customer / အထည် ရှာပါ","vOrders")
 +`<div class="chipbar">${chips.filter(c=>c[2]>0||c[0]==="all"||orderFilter===c[0]).map(([v,t,n])=>
   `<button class="fchip ${orderFilter===v?"sel":""}" onclick="orderFilter='${v}';vOrders()">${t} <b>${n}</b></button>`).join("")}</div>`
 +(kanban?`<div class="kanban">${ORDER_FLOW.slice(0,5).concat(["QC"]).map(c=>`<div class="kcol"><h3><span>${STATUS_MM[c]}</span><span class="count">${list.filter(o=>o.status===c).length}</span></h3>
   ${list.filter(o=>o.status===c).map(o=>orderCard(o)).join("")||`<p style="color:var(--muted);font-size:13px">မရှိပါ</p>`}</div>`).join("")}</div>`
  :list.length?`<div class="lcard">${list.map(o=>orderRow(o)).join("")}</div>`
  :`<div class="empty">${q?"မတွေ့ပါ":"ဒီ status မှာ order မရှိပါ"}<br><button class="btn gold" onclick="orderForm()">+ အပ်ထည် အသစ်</button></div>`);
};
const _orderDetail12=orderDetail;
orderDetail=function(id){_orderDetail12(id);const o=db.orders.find(x=>x.id===id);if(!o)return;
 const i=ORDER_FLOW.indexOf(o.status),next=i>=0&&i<ORDER_FLOW.length-1?ORDER_FLOW[i+1]:null;
 const modal=document.querySelector(".modal");if(!modal||!next)return;
 const h=modal.querySelector("h2");
 if(h)h.insertAdjacentHTML("afterend",`<button class="btn gold advbtn" onclick="setStatus('${o.id}','${next}');render()">${STATUS_MM[o.status]} → ${STATUS_MM[next]} အဆင့် တက်မယ်</button>`)};

/* ---------- Customers ---------- */
vCustomers=function(){
 const q=searchQ.toLowerCase();
 const list=db.customers.filter(c=>!q||c.name.toLowerCase().includes(q)||(c.phone||"").includes(q));
 $("#main").innerHTML=pageHead("Customers",`${db.customers.length} ယောက်`,
  `<button class="btn gold addbtn" onclick="customerForm()">+ အသစ်</button>`)
 +searchRow("ရှာပါပါ","vCustomers")
 +(list.length?`<div class="lcard">${list.map(c=>{
   const os=db.orders.filter(o=>o.customerId===c.id);
   const bal=os.filter(o=>!["Delivered","Cancelled"].includes(o.status)).reduce((a,o)=>a+balOf(o),0);
   return `<button class="lrow" onclick="customerProfile('${c.id}')">
   <span class="avatar">${esc((c.name||"?").trim()[0]||"?")}</span>
   <span class="lmain"><span class="ltitle">${esc(c.name)}</span><br>
   <span class="lsub">${esc(c.phone||"")} · Order ${os.length} ခု${c.measurements.length?" · ကိုယ်တိုင်းရှိ":""}</span></span>
   <span class="lright">${bal>0?`<span class="lamt">${money(bal)}</span><br><span class="lmeta">ကျန်ငွေ</span>`:`<span class="lmeta">ကျန်ငွေ မရှိ</span>`}</span>
   <span class="chev">${IC.chevR}</span></button>`}).join("")}</div>`
  :`<div class="empty">${q?"မတွေ့ပါ":"Customer မရှိသေးပါ"}<br><button class="btn gold" onclick="customerForm()">+ Customer အသစ်</button></div>`);
};
function customerProfile(cid){const c=db.customers.find(x=>x.id===cid);if(!c)return;
 const os=db.orders.filter(o=>o.customerId===c.id);
 const bal=os.filter(o=>!["Delivered","Cancelled"].includes(o.status)).reduce((a,o)=>a+balOf(o),0);
 const m=c.measurements[c.measurements.length-1]||{};
 openModal(`<h2>${esc(c.name)}</h2>
 <p style="font-size:15px">${esc(c.phone||"")}${c.line?" · LINE "+esc(c.line):""}${bal>0?` · <b>ကျန်ငွေ ${money(bal)}</b>`:""}</p>
 ${c.note?`<p style="color:var(--muted);font-size:14px">${esc(c.note)}</p>`:""}
 <div style="display:flex;gap:10px;margin:16px 0;flex-wrap:wrap">
  <button class="btn gold" style="flex:1" onclick="closeModal();orderForm()">+ အပ်ထည် အသစ်</button>
  <button class="btn ghost" style="flex:1" onclick="measureForm('${c.id}')">ကိုယ်တိုင်း ${c.measurements.length?"အသစ်":"ထည့်"}</button></div>
 <div class="sect"><h2>ကိုယ်တိုင်း ${c.measurements.length?`<span class="cnt">${fmtDate(m.date)}</span>`:""}</h2>
 ${c.measurements.length?`<div class="lcard"><div class="lrow"><span class="lmain" style="white-space:normal;line-height:1.8">
   ${MEASURE_FIELDS.filter(([k])=>m[k]).map(([k,t])=>`${t} <b>${m[k]}"</b>`).join(" · ")}</span></div>
   <button class="lrow" onclick="measureHistory('${c.id}')"><span class="lmain"><span class="ltitle" style="color:var(--primary)">History ကြည့်ရန် (${c.measurements.length} ကြိမ်)</span></span><span class="chev">${IC.chevR}</span></button></div>`
  :`<div class="empty" style="padding:26px">မရှိပါ</div>`}</div>
 <div class="sect"><h2>Order မှတ်တမ်း <span class="cnt">${os.length}</span></h2>
 ${os.length?`<div class="lcard">${os.map(o=>orderRow(o)).join("")}</div>`:`<div class="empty" style="padding:26px">Order မရှိသေးပါ</div>`}</div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet")}

/* ---------- Stock ---------- */
stockTab="products";stockLow=false;
vProducts=function(){
 const q=searchQ.toLowerCase();
 const seg=`<div class="seg">
  <button class="${stockTab==="products"?"sel":""}" onclick="stockTab='products';vProducts()">ပစ္စည်း (${db.products.length})</button>
  <button class="${stockTab==="fabrics"?"sel":""}" onclick="stockTab='fabrics';vProducts()">ပိတ်စ (${db.fabrics.length})</button></div>`;
 let body="";
 if(stockTab==="products"){
  let list=db.products.filter(p=>(!q||p.name.toLowerCase().includes(q)||(p.sku||"").toLowerCase().includes(q))
   &&(!stockLow||p.variants.some(v=>v.stock<=2)));
  body=list.length?list.map(p=>`<div class="lcard" style="margin-bottom:12px;padding:14px 16px">
   <div style="display:flex;gap:12px;align-items:center">
    <span class="prodthumb">${p.photo?`<img src="${esc(p.photo)}">`:IC.shirt}</span>
    <span class="lmain"><span class="ltitle">${esc(p.name)}</span><br>
    <span class="lsub">${esc(p.category||"")} · ${esc(p.sku||"")}</span></span>
    <span class="lamt">${money(p.price)}</span></div>
   ${p.variants.map((v,i)=>`<div class="varline"><span class="vlabel">${v.size} / ${esc(v.color)} ${v.stock<=0?`<small style="color:var(--red);font-weight:700">ကုန်ပြီ</small>`:v.stock<=2?`<small style="color:var(--amber);font-weight:700">နည်းနေပြီ</small>`:""}</span>
    <span class="step48"><button onclick="adjustStock('${p.id}',${i},-1)" aria-label="လျှော့">${IC.minus}</button></span>
    <span class="stocknum ${v.stock<=0?"out":v.stock<=2?"low":""}">${v.stock}</span>
    <span class="step48"><button onclick="adjustStock('${p.id}',${i},1)" aria-label="တိုး">${IC.plus}</button></span></div>`).join("")}
  </div>`).join("")
  :`<div class="empty">${stockLow?"မရှိပါ":q?"မတွေ့ပါ":"မရှိပါ"}<br><button class="btn gold" onclick="productForm()">+ ပစ္စည်း အသစ်</button></div>`;
 }else{
  let list=db.fabrics.filter(f=>(!q||f.name.toLowerCase().includes(q))&&(!stockLow||f.meters-(f.reserved||0)<3));
  body=list.length?`<div class="lcard">${list.map(f=>{const avail=f.meters-(f.reserved||0);return `<div class="lrow">
   <span class="lmain"><span class="ltitle">${esc(f.name)}</span><br>
   <span class="lsub">${esc(f.type||"")} · ${esc(f.color||"")}${f.reserved?` · reserve ${f.reserved}m`:""} · ${money(f.costPerMeter)}/m</span></span>
   <span class="step48"><button onclick="adjustFabric('${f.id}',-0.5)" aria-label="လျှော့">${IC.minus}</button></span>
   <span class="stocknum ${avail<3?"low":""}" style="min-width:56px">${fmtFabric(avail)}</span>
   <span class="step48"><button onclick="adjustFabric('${f.id}',0.5)" aria-label="တိုး">${IC.plus}</button></span></div>`}).join("")}</div>`
  :`<div class="empty">${stockLow?"မရှိပါ":q?"မတွေ့ပါ":"မရှိပါ"}<br><button class="btn gold" onclick="fabricForm()">+ ပိတ်စ အသစ်</button></div>`;
 }
 $("#main").innerHTML=pageHead("Stock",stockTab==="products"?"ပစ္စည်း လက်ကျန်":"ပိတ်စ လက်ကျန်",
  stockTab==="products"?`<button class="btn gold addbtn" onclick="productForm()">+ ပစ္စည်း</button>`
                       :`<button class="btn gold addbtn" onclick="fabricForm()">+ ပိတ်စ</button>`)
 +seg+searchRow(stockTab==="products"?"ပစ္စည်း / SKU ရှာပါ":"ပိတ်စ ရှာပါ","vProducts")
 +`<div class="chipbar"><button class="fchip ${!stockLow?"sel":""}" onclick="stockLow=false;vProducts()">အားလုံး</button>
   <button class="fchip ${stockLow?"sel":""}" onclick="stockLow=true;vProducts()">နည်းတာပဲ ကြည့်မယ်</button></div>`
 +body;
};
function adjustFabric(fid,d){const f=db.fabrics.find(x=>x.id===fid);if(!f)return;
 f.meters=Math.max(0,Math.round((f.meters+d)*10)/10);
 db.stockMoves.unshift({id:uid(),item:"ပိတ်စ "+f.name,change:d,reason:"လက်နဲ့ ညှိချက်",date:today(),by:"Owner"});
 audit("FABRIC_ADJUST",f.name+" "+(d>0?"+":"")+d+"m");save();vProducts()}
function fabricForm(){openModal(`<h2>ပိတ်စ အသစ်</h2><form onsubmit="return saveFabric(event)">
 ${fld("နာမည် *",`<input id="fb_name" type="text" placeholder="">`)}
 <div class="formgrid">${fld("အမျိုးအစား",`<input id="fb_type" type="text" placeholder="">`)}
 ${fld("အရောင်",`<input id="fb_color" type="text">`)}</div>
 <div class="formgrid">${fld(fuLabel()+" *",`<input id="fb_meters" type="number" inputmode="decimal" step="${fuStep()}" min="0" value="${fuStockQty()}">`)}
 ${fld("တစ်"+fuLabel()+" ကုန်ကျ ("+curSym()+")",`<input id="fb_cost" type="number" inputmode="numeric" min="0" value="0">`)}</div>
 <div class="formactions"><button class="btn gold">သိမ်းမယ်</button></div></form>`)}
function saveFabric(e){e.preventDefault();
 const name=document.getElementById("fb_name").value.trim();
 if(!name)return setErr("fb_name","နာမည် ထည့်ပါ");
 db.fabrics.unshift({id:uid(),name,type:document.getElementById("fb_type").value.trim(),
  color:document.getElementById("fb_color").value.trim(),
  meters:Math.round(fuToM(parseFloat(document.getElementById("fb_meters").value)||0)*1000)/1000,reserved:0,
  costPerMeter:(parseFloat(document.getElementById("fb_cost").value)||0)/fuFactor()});
 audit("FABRIC_ADD",name);save();closeModal();stockTab="fabrics";render();toast("ပိတ်စ သိမ်းပြီး");return false}

/* ---------- Reports ---------- */
let reportRange="today";
vReports=function(){
 const days=reportRange==="today"?1:reportRange==="week"?7:30;
 const from=offsetDate(-(days-1));
 const inRange=d=>d>=from&&d<=today();
 const sales=db.sales.filter(s=>inRange(s.date));
 const salesNet=sales.reduce((a,s)=>a+s.total-(s.refunded||0),0);
 const orderPays=db.orders.flatMap(o=>o.payments).filter(p=>inRange(p.date));
 const deposits=orderPays.reduce((a,p)=>a+p.amount,0);
 const refunds=db.refunds.filter(r=>inRange(r.date));
 const refundAmt=refunds.reduce((a,r)=>a+r.amount,0);
 const newOrders=db.orders.filter(o=>inRange(o.createdAt||"")).length;
 const outstanding=activeOrders().reduce((a,o)=>a+balOf(o),0);
 const nBars=reportRange==="today"?7:days;
 const barData=Array.from({length:nBars},(_,i)=>{const d=offsetDate(-(nBars-1-i));
  const v=db.sales.filter(s=>s.date===d).reduce((a,s)=>a+s.total-(s.refunded||0),0)
   +db.orders.flatMap(o=>o.payments).filter(p=>p.date===d).reduce((a,p)=>a+p.amount,0);
  return{d,v}});
 const maxV=Math.max(1,...barData.map(x=>x.v));
 const top={};sales.forEach(s=>s.items.forEach(i=>{top[i.name]=(top[i.name]||0)+i.qty}));
 const topList=Object.entries(top).sort((a,b)=>b[1]-a[1]).slice(0,5);
 const session=db.cashSessions.find(s=>!s.closedAt);
 $("#main").innerHTML=pageHead("Reports","",
  `<button class="btn ghost addbtn" onclick="exportReportCSV()">Export</button>`)
 +`<div class="seg">${[["today","ဒီနေ့"],["week","၇ ရက်"],["month","၃၀ ရက်"]].map(([v,t])=>
   `<button class="${reportRange===v?"sel":""}" onclick="reportRange='${v}';vReports()">${t}</button>`).join("")}</div>
 <div class="sumrow">
  <div class="sum"><span class="sl">စုစုပေါင်း ဝင်ငွေ</span><br><span class="sv">${money(salesNet+deposits)}</span></div>
  <div class="sum"><span class="sl">ပစ္စည်း အရောင်း</span><br><span class="sv">${money(salesNet)}</span></div>
  <div class="sum"><span class="sl">အပ်ထည် ငွေလက်ခံ</span><br><span class="sv">${money(deposits)}</span></div>
  <div class="sum ${refundAmt?"red":""}"><span class="sl">Refund</span><br><span class="sv">${money(refundAmt)}</span></div>
 </div>
 <div class="sect"><h2>နေ့အလိုက်</h2><div class="lcard"><div class="bars">
  ${barData.map(x=>`<div class="bar"><span class="bv">${x.v?Math.round(x.v/100)/10+"k":""}</span>
   <span class="b ${x.v?"":"zero"}" style="height:${Math.max(3,x.v/maxV*100)}%"></span>
   <span class="bl">${new Date(x.d+"T00:00:00").getDate()}/${new Date(x.d+"T00:00:00").getMonth()+1}</span></div>`).join("")}
 </div></div></div>
 <div class="sect"><h2>အခြား</h2><div class="lcard">
  <div class="lrow"><span class="lmain"><span class="ltitle">Order အသစ်</span></span><span class="lamt">${newOrders} ခု</span></div>
  <div class="lrow"><span class="lmain"><span class="ltitle">ရရန်ရှိငွေ (စုစုပေါင်း)</span></span><span class="lamt">${money(outstanding)}</span></div>
  <div class="lrow"><span class="lmain"><span class="ltitle">Cash Drawer</span><br>
   <span class="lsub">${session?"ဖွင့်ထား · ရှိသင့်ငွေ "+money(cashExpected(session)):"မဖွင့်ရသေး"}</span></span>
   ${session?`<button class="btn small ghost" onclick="closeCash()">ပိတ်မယ်</button>`
            :`<button class="btn small gold" onclick="openCash()">ဖွင့်မယ်</button>`}</div>
 </div></div>
 ${topList.length?sect("အရောင်းရဆုံး ပစ္စည်း",topList.map(([n,q])=>
  `<div class="lrow"><span class="lmain"><span class="ltitle">${esc(n)}</span></span><span class="lamt">${q} ထည်</span></div>`).join("")):""}
 ${sect(`ဘောင်ချာများ <span class="cnt">${sales.length}</span>`,
  sales.slice(0,20).map(s=>`<div class="lrow"><span class="lmain"><span class="ltitle">${s.no} · ${esc(s.method)}</span><br>
   <span class="lsub">${fmtDate(s.date)} · ${s.items.map(i=>esc(i.name)+" x"+i.qty).join(", ")}${s.refunded?" · refund "+money(s.refunded):""}</span></span>
   <span class="lright"><span class="lamt">${money(s.total)}</span></span>
   ${s.total-(s.refunded||0)>0?`<button class="btn small danger" onclick="refundSale('${s.id}')">Refund</button>`:""}</div>`).join(""))}`;
};
function exportReportCSV(){
 const rows=[["type","no","date","detail","amount","method"]];
 db.sales.forEach(s=>rows.push(["sale",s.no,s.date,s.items.map(i=>i.name+" x"+i.qty).join("; "),s.total,s.method]));
 db.orders.forEach(o=>o.payments.forEach(p=>rows.push(["order_payment",o.no,p.date,custName(o.customerId),p.amount,p.method])));
 db.refunds.forEach(r=>rows.push(["refund",r.refNo,r.date,r.reason,-r.amount,r.method]));
 const csv=rows.map(r=>r.map(x=>`"${String(x??"").replace(/"/g,'""')}"`).join(",")).join("\n");
 const a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv"}));
 a.download="atelier-report-"+today()+".csv";a.click();toast("Report export ပြီးပါပြီ")}

/* ---------- Settings ---------- */
vSettings=function(){const s=db.settings;
 const syncTxt=window.sbStatusText?sbStatusText():"Cloud sync";
 $("#main").innerHTML=pageHead("Settings","")+`
 <div class="setcard"><h2>ဆိုင် အချက်အလက်</h2>
 <form onsubmit="return saveShop(event)">
 ${fld("ဆိုင်နာမည်",`<input name="shopName" value="${esc(s.shopName)}">`)}
 ${fld("လိပ်စာ",`<input name="address" value="${esc(s.address||"")}">`)}
 <div class="formgrid"> </div>
 ${fld("PromptPay ID",`<input name="promptpayId" value="${esc(s.promptpayId||"")}" placeholder="ဖုန်း">`)}
 <button class="btn gold" style="width:100%">သိမ်းမယ်</button></form></div>
 <div class="setcard"><h2>Account / Cloud Sync</h2>
 <div class="setrow"><span class="avatar">${esc(((window.sbProfile&&sbProfile.display_name)||"O")[0])}</span>
  <span class="lmain"><span class="ltitle">${esc((window.sbProfile&&sbProfile.display_name)||"Owner")}</span><br>
  <span class="lsub">${esc((window.sbUser&&sbUser.email)||"")}</span></span></div>
 <div class="setrow"><span class="lmain"><span class="ltitle" style="font-weight:500;font-size:14px">${syncTxt}</span></span>
  <button class="btn small gold" onclick="sbSync(true)">Sync</button></div>
 <div class="setrow"><span class="lmain"><span class="ltitle">ဘာသာစကား</span></span>
  <button class="btn small ${lang==="my"?"gold":"ghost"}" onclick="setLang('my')">မြန်မာ</button>
  <button class="btn small ${lang==="th"?"gold":"ghost"}" onclick="setLang('th')">ไทย</button>
  <button class="btn small ${lang==="en"?"gold":"ghost"}" onclick="setLang('en')">English</button></div>
 <button class="btn ghost" style="width:100%;margin-top:12px" onclick="sbSignOut()">ထွက်မယ်</button></div>
 <div class="setcard"><h2>Data Backup</h2>
 
 <div style="display:flex;gap:10px;flex-wrap:wrap">
  <button class="btn gold" style="flex:1" onclick="exportData()">Backup Export</button>
  <label class="btn ghost" style="flex:1">Restore Import<input type="file" accept=".json" hidden onchange="importData(event)"></label></div>
 ${moreBox(`<button class="btn ghost" style="width:100%" onclick="clearLocalData()">Local Data ရှင်းမယ် (cloud မပျက်)</button>
 <div class="sect" style="margin-top:16px"><h2>Audit Log</h2>
 ${db.audit.length?`<div class="lcard">${db.audit.slice(0,20).map(a=>
  `<div class="lrow"><span class="lmain"><span class="ltitle" style="font-size:14px">${esc(a.action)} · ${esc(a.detail)}</span><br>
  <span class="lsub">${new Date(a.at).toLocaleString("en-GB")}</span></span></div>`).join("")}</div>`
  :`<p style="color:var(--muted);font-size:14px">မရှိပါ</p>`}</div>`)}
 </div>`;
};


/* ===== v13 Codex tabs spec ===== */
