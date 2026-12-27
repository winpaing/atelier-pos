/* view placeholders (replaced by tab modules) */
var vDashboard=function(){},vPOS=function(){},vOrders=function(){},vCustomers=function(){},vProducts=function(){},vReports=function(){},vSettings=function(){},cartQty=function(){};
let stockTab='products',stockLow=false;
"use strict";
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/* Order title: first garment type only, deduped, + xN chip. Never list all. */
const garmentTypes=o=>{const seen=new Set(),out=[];for(const g of (o.garments||[])){let t=String((g&&g.type)||"").trim();if(!t||/^garment$/i.test(t))t="အထည်";const k=t.toLowerCase();if(!seen.has(k)){seen.add(k);out.push(t)}}return out.length?out:["အထည်"]};
const orderGarmentCount=o=>Math.max(1,(o.garments||[]).length);
const garmentSummary=o=>garmentTypes(o)[0]+(orderGarmentCount(o)>1?" ×"+orderGarmentCount(o):"");
const garmentChip=o=>orderGarmentCount(o)>1?`<span class="gcount">×${orderGarmentCount(o)}</span>`:"";
const isArchived=x=>!!(x&&x.archived);
const activeProducts=()=>(db.products||[]).filter(p=>!isArchived(p));
const activeFabrics=()=>(db.fabrics||[]).filter(f=>!isArchived(f));
const CURRENCIES={THB:{sym:"฿",label:"฿ BAHT (THB)",dec:2},MMK:{sym:"Ks",label:"Ks ကျပ် (MMK)",dec:0}};
const currency=()=>{const c=(typeof db!=="undefined"&&db.settings&&db.settings.currency)||localStorage.getItem("posCurrency")||"THB";return CURRENCIES[c]?c:"THB"};
const curSym=()=>CURRENCIES[currency()].sym;
const curLabel=()=>CURRENCIES[currency()].label;
let money=n=>{const c=CURRENCIES[currency()];return c.sym+(c.sym==="Ks"?" ":"")+Number(n||0).toLocaleString("en-US",{minimumFractionDigits:c.dec,maximumFractionDigits:c.dec})};
const varPrice=(p,v)=>(v&&+v.price>0)?+v.price:+p.price||0;
function setCurrency(c){if(!CURRENCIES[c])return;db.settings=db.settings||{};db.settings.currency=c;localStorage.setItem("posCurrency",c);save();closeModal();render();toast("Currency: "+CURRENCIES[c].label)}
function currencyPicker(){openModal(`<h2>Currency ငွေကြေး</h2>${[["THB","฿ BAHT — ထိုင်းဘတ် (THB)"],["MMK","Ks ကျပ် — မြန်မာကျပ် (MMK)"]].map(([v,t])=>`<button class="btn ${currency()===v?"gold":"ghost"}" aria-pressed="${currency()===v}" style="width:100%;margin-bottom:8px" onclick="setCurrency('${v}')">${currency()===v?"✓ ":""}${t}</button>`).join("")}<p style="font-size:13px;color:var(--muted)">ငွေကြေး ပြောင်းရင် ပြသပုံပဲ ပြောင်းတယ် — ပမာဏ မပြောင်းပါ။</p>`)}
/* Fabric unit: cm / inches / yard only. Stored always in metres internally.
   1 yard (ကိုက်) = 0.9144m = 36in = 91.44cm; 1 inch (လက်မ) = 0.0254m; 1cm = 0.01m.
   Default ကိုက်. Legacy metre→cm, foot→inches. */
const FABRIC_UNITS={cm:{label:"cm",m:0.01,step:1,defQty:180,stockQty:900},
 inch:{label:"လက်မ",m:0.0254,step:1,defQty:72,stockQty:360},
 yard:{label:"ကိုက်",m:0.9144,step:0.25,defQty:2,stockQty:10}};
const normalizeFabricUnit=u=>({metre:"cm",meter:"cm",m:"cm",foot:"inch",feet:"inch",ft:"inch",inches:"inch",in:"inch",yards:"yard",yd:"yard"}[u]||u);
const fabricUnit=()=>{const raw=(typeof db!=="undefined"&&db.settings&&db.settings.fabricUnit)
  ||localStorage.getItem("posFabricUnit")||"yard";
  const u=normalizeFabricUnit(raw);const out=FABRIC_UNITS[u]?u:"yard";
  if(out!==raw){try{localStorage.setItem("posFabricUnit",out);
    if(typeof db!=="undefined"&&db.settings)db.settings.fabricUnit=out}catch(e){}}
  return out};
const fuFactor=()=>FABRIC_UNITS[fabricUnit()].m;
const fuLabel=()=>FABRIC_UNITS[fabricUnit()].label;
const fuStep=()=>FABRIC_UNITS[fabricUnit()].step;
const fuDefaultQty=()=>FABRIC_UNITS[fabricUnit()].defQty;
const fuStockQty=()=>FABRIC_UNITS[fabricUnit()].stockQty;
const mToFu=m=>(Number(m)||0)/fuFactor();
const fuToM=v=>(Number(v)||0)*fuFactor();
const fmtFabric=(m,dec=2)=>{const v=mToFu(m);
  return (Math.round(v*10**dec)/10**dec).toLocaleString("en-US",{maximumFractionDigits:dec})+" "+fuLabel()};
const fabricCharge=g=>(g&&g.fabricSource==="shop")?Math.round(+g.fabricCharge||0):0;
const fmtFabricCost=cpm=>money((Number(cpm)||0)*fuFactor())+"/"+fuLabel();
function setFabricUnit(u){if(!FABRIC_UNITS[u])return;
  db.settings=db.settings||{};db.settings.fabricUnit=u;
  localStorage.setItem("posFabricUnit",u);save();closeModal();render();
  toast("ပိတ်စ ယူနစ်: "+FABRIC_UNITS[u].label)}
function fabricUnitPicker(){openModal(`<h2>ပိတ်စ ယူနစ်</h2>
 ${[["cm","cm"],["inch","လက်မ (inches)"],["yard","ကိုက် (yard)"]].map(([v,t])=>
  `<button class="btn ${fabricUnit()===v?"gold":"ghost"}" aria-pressed="${fabricUnit()===v}" style="width:100%;margin-bottom:8px"
    onclick="setFabricUnit('${v}')">${fabricUnit()===v?"✓ ":""}${t}</button>`).join("")}`)}
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Bangkok",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const offsetDate=d=>{const x=new Date(today()+"T00:00:00Z");x.setUTCDate(x.getUTCDate()+d);return x.toISOString().slice(0,10)};
let fmtDate=d=>d?new Date(d+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):"-";
const STATUSES=["New","Cutting","Sewing","Fitting","Alteration","QC","Ready","Delivered","On Hold","Rework","Cancelled"];
const STATUS_MM={New:"အပ်ထား",Cutting:"ပိတ်စဖြတ်",Sewing:"ချုပ်နေ",Fitting:"Fitting",Alteration:"ပြင်ဆင်",QC:"QC စစ်",Ready:"ပြီးပြီ",Delivered:"ယူပြီး","On Hold":"ရပ်ထား",Rework:"ပြန်လုပ်",Cancelled:"ဖျက်သိမ်း"};
const PAY_MM={unpaid:"မရှင်းရသေး",deposit:"စရံရှင်းပြီး",paid:"အပြည့်ရှင်းပြီး",refunded:"အမ်းပြီး"};
const ROLES={owner:{name:"Owner / Designer"},tailor:{name:"Tailor"},cashier:{name:"Cashier"}};
const MEASURE_FIELDS=[["shoulder","ပခုံး"],["bust","ရင်"],["waist","ခါး"],["hip","တင်"],["armhole","လက်မောင်း"],["sleeve","လက်အရှည်"],["wrist","လက်ကောက်ဝတ်"],["bodyLength","ကိုယ်အရှည်"],["dressLength","ဂါဝန်အရှည်"],["neck","လည်ပင်း"],["backWidth","ကျောအကျယ်"]];

function emptyDb(){return{products:[],fabrics:[],customers:[],orders:[],sales:[],stockMoves:[],refunds:[],refundRequests:[],cashSessions:[],audit:[]}}
function purgeDemo(d){
 if(localStorage.getItem("posDemoPurgedV1"))return d;
 const dp=["p1","p2","p3","p4","p5"],df=["f1","f2","f3","f4"],dc=["c1","c2","c3","c4"];
 d.products=(d.products||[]).filter(x=>!dp.includes(x.id));
 d.fabrics=(d.fabrics||[]).filter(x=>!df.includes(x.id));
 d.customers=(d.customers||[]).filter(x=>!dc.includes(x.id));
 d.orders=(d.orders||[]).filter(x=>!dc.includes(x.customerId)&&!/^ORD-100[1-5]$/.test(x.no||""));
 d.sales=(d.sales||[]).filter(x=>!/^R-200[12]$/.test(x.no||""));
 localStorage.removeItem("posRole");localStorage.setItem("posDemoPurgedV1","1");return d}
let localRev=+localStorage.getItem("posLocalRev")||0;
let db;
try{db=JSON.parse(localStorage.getItem("posFashionV1"))||null}catch(e){db=null}
if(!db||!Array.isArray(db.products)){db=emptyDb()} db=purgeDemo(db); save();
function save(){localRev++;try{localStorage.setItem("posLocalRev",String(localRev))}catch(e){}localStorage.setItem("posFashionV1",JSON.stringify(db))}
let view="dashboard", role="owner", cart=[], payMethod="Cash", searchQ="", orderFilter="all";
const custName=id=>(db.customers.find(c=>c.id===id)||{}).name||"-";
const isOverdue=o=>!["Delivered","Cancelled"].includes(o.status)&&o.deliveryDate<today();
let _toastT=null;function toast(msg){const r=$("#toastroot"),h=`<div class="toast">${esc(msg)}</div>`;if(r.innerHTML!==h)r.innerHTML=h;clearTimeout(_toastT);_toastT=setTimeout(()=>{r.innerHTML=""},2600)}
function renderNav(){
 const navHtml=NAV.map(([v,t])=>`<button type="button" data-view="${v}" class="navbtn ${view===v?"active":""}"${view===v?' aria-current="page"':""} aria-label="${t}" onclick="go('${v}')">${ICONS[v]}<span class="navfull">${t}</span><span class="navshort">${{dashboard:"ပင်မ",pos:"အရောင်း",orders:"အော်ဒါ",customers:"ဖောက်သည်",products:"ပစ္စည်း",reports:"စာရင်း",settings:"ဆက်တင်"}[v]}</span></button>`).join("");
 if($("#nav").innerHTML!==navHtml)$("#nav").innerHTML=navHtml;
 const roleHtml=`<span class="ownerlabel">Owner</span><br><b>${esc((window.sbProfile&&sbProfile.display_name)||"Owner")}</b>`;
 if($("#rolebox").innerHTML!==roleHtml)$("#rolebox").innerHTML=roleHtml;
}
let _scrollTopNext=false,_rendering=false,_renderDirty=false;
/* Mid-tap guard: a background render (sync/search) between pointerdown
   and click replaces the tapped node and the click is lost / screen
   blinks. Queue renders while a pointer is down; flush after click. */
let _ptrDown=false,_renderQueued=false;
document.addEventListener("pointerdown",()=>{_ptrDown=true},true);
const _ptrUp=()=>{if(!_ptrDown)return;_ptrDown=false;
 if(_renderQueued){_renderQueued=false;setTimeout(()=>render(),0)}};
document.addEventListener("pointerup",_ptrUp,true);
document.addEventListener("pointercancel",_ptrUp,true);
function go(v){if(v===view&&$("#main").children.length)return;view=v;searchQ="";if(v==="orders"&&typeof ordSeg!=="undefined"&&ordSeg==="archive")ordSeg="doing";_scrollTopNext=true;render()}
function enhanceTables(root){(root||document).querySelectorAll("table").forEach(t=>{const heads=[...t.querySelectorAll("tr:first-child th")].map(h=>h.textContent.trim());t.querySelectorAll("tr:not(:first-child)").forEach(tr=>[...tr.children].forEach((td,i)=>{if(heads[i])td.dataset.label=heads[i]}))})}
function render(){
 if(_ptrDown){_renderQueued=true;return}
 if(_rendering){_renderDirty=true;return}
 _rendering=true;
 try{
  const y=window.scrollY;
  renderNav();
  ({dashboard:vDashboard,pos:vPOS,orders:vOrders,customers:vCustomers,products:vProducts,reports:vReports,settings:vSettings}[view])();
  enhanceTables();
  if(_scrollTopNext){_scrollTopNext=false;window.scrollTo(0,0)}
  else if(Math.abs(window.scrollY-y)>1)window.scrollTo(0,y);
 }finally{_rendering=false}
 if(_renderDirty){_renderDirty=false;render()}
}
/* v74 anti-flicker: #main swaps preserve scroll + search focus, so chip/search
   rerenders do not collapse the page or blink. Shell/nav/header live outside. */
(function(){
 const main=document.getElementById("main");if(!main)return;
 const desc=Object.getOwnPropertyDescriptor(Element.prototype,"innerHTML");
 Object.defineProperty(main,"innerHTML",{
  get(){return desc.get.call(main)},
  set(html){
   if(desc.get.call(main)===html)return;
   const y=window.scrollY,ae=document.activeElement;
   const wasSearch=ae&&main.contains(ae)&&ae.tagName==="INPUT"&&(ae.type==="search"||ae.closest(".searchrow,.possearch"));
   const sel=wasSearch?[ae.selectionStart,ae.selectionEnd]:null;
   desc.set.call(main,html);
   if(!_scrollTopNext&&Math.abs(window.scrollY-y)>1)window.scrollTo(0,y);
   if(wasSearch){const el=main.querySelector(".searchrow input,.possearch input,input[type=search]");
    if(el&&document.activeElement!==el){el.focus({preventScroll:true});
     try{el.setSelectionRange(sel[0],sel[1])}catch(e){}}}
  }});
})();
function head(title,sub,btn=""){return `<div class="topbar"><div><h1>${title}</h1></div>${btn}</div>`}
function statusBadge(o){const cls=o.status==="Ready"||o.status==="Delivered"?"green":o.status==="Cancelled"?"red":o.status==="On Hold"||o.status==="Rework"?"amber":"blue";return `<span class="badge ${cls}">${STATUS_MM[o.status]} · ${o.status}</span>`}
function payBadge(o){const cls=o.paymentStatus==="paid"?"green":o.paymentStatus==="deposit"?"amber":"red";return `<span class="badge ${cls}">${PAY_MM[o.paymentStatus]}</span>`}

