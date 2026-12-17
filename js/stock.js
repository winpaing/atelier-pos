function stockAdjustSheet(kind,id,vi){
 adjMode="in";
 if(kind==="ready"){const p=db.products.find(x=>x.id===id);if(!p)return;const v=p.variants[vi];
  adjCtx={kind,id,vi,unit:"ထည်",step:1,cur:v.stock,title:p.name,sub:`${v.size} / ${v.color}`}}
 else{const f=db.fabrics.find(x=>x.id===id);if(!f)return;
  adjCtx={kind,id,vi:0,unit:fuLabel(),step:fuStep(),
   cur:Math.round(mToFu(f.meters-(f.reserved||0))*100)/100,
   title:"အထည်စ "+f.name,sub:`${f.type||""} ${f.color||""}${f.reserved?` · reserve ${fmtFabric(f.reserved)}`:""}`}}
 openModal(`<h2>လက်ကျန် ပြင်ရန်</h2>
  <p style="font-size:15px;margin-bottom:16px"><b>${esc(adjCtx.title)}</b><br>
  <span style="color:var(--muted)">${esc(adjCtx.sub)} · လက်ရှိ ${adjCtx.cur}${adjCtx.unit}</span></p>
  <div id="adjbody"></div>`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet");
 renderAdj();
}
function adjNewVal(qty){if(!adjCtx)return 0;
 const v=adjMode==="in"?adjCtx.cur+qty:adjMode==="out"?adjCtx.cur-qty:qty;
 return Math.max(0,Math.round(v*100)/100)}
function renderAdj(keepQty){
 const el=document.getElementById("adjbody");if(!el||!adjCtx)return;
 const prev=document.getElementById("adj_qty");
 const qty=keepQty&&prev?prev.value:(adjMode==="set"?adjCtx.cur:adjCtx.step);
 el.innerHTML=`
 <div class="seg adjseg">${[["in","အဝင်"],["out","အထွက်"],["set","လက်ကျန်ပြင်ရန်"]].map(([v,label])=>
  `<button class="${adjMode===v?"sel":""}" onclick="adjMode='${v}';renderAdj()">${label}</button>`).join("")}</div>
 <div class="adjqty">
  <button class="adjstep" onclick="adjStep(-1)" aria-label="လျှော့">${IC.minus}</button>
  <input id="adj_qty" type="number" inputmode="decimal" min="0" step="${adjCtx.step}" value="${qty}" oninput="adjPreview()">
  <button class="adjstep" onclick="adjStep(1)" aria-label="တိုး">${IC.plus}</button></div>
 <div class="adjpreview" id="adj_preview"></div>
 <div class="formactions"><button class="btn ghost" onclick="closeModal()">မလုပ်</button>
 <button class="btn gold" onclick="confirmAdj()">အတည်ပြုမယ်</button></div>`;
 adjPreview();
}
function adjStep(d){const el=document.getElementById("adj_qty");if(!el)return;
 el.value=Math.max(0,Math.round(((parseFloat(el.value)||0)+d*adjCtx.step)*100)/100);adjPreview()}
function adjPreview(){const el=document.getElementById("adj_qty"),out=document.getElementById("adj_preview");
 if(!el||!out||!adjCtx)return;const qty=parseFloat(el.value)||0;
 out.innerHTML=`လက်ကျန် <b>${adjCtx.cur}${adjCtx.unit}</b><span class="arrow">→</span><b>${adjNewVal(qty)}${adjCtx.unit}</b>`}
function confirmAdj(){if(!adjCtx)return;
 const qty=parseFloat(document.getElementById("adj_qty").value)||0;
 const nv=adjNewVal(qty),delta=Math.round((nv-adjCtx.cur)*100)/100;
 if(adjCtx.kind==="ready"){const p=db.products.find(x=>x.id===adjCtx.id);const v=p.variants[adjCtx.vi];
  v.stock=Math.round(nv);
  db.stockMoves.unshift({id:uid(),item:`${p.name} ${v.size}/${v.color}`,change:Math.round(delta),
   reason:adjMode==="in"?"အဝင်":adjMode==="out"?"အထွက်":"လက်ကျန်ပြင်",date:today(),by:"Owner"});
  audit("STOCK_ADJUST",`${p.name} ${v.size}/${v.color} ${adjCtx.cur}→${v.stock}`)}
 else{const f=db.fabrics.find(x=>x.id===adjCtx.id);
  const deltaM=Math.round(fuToM(delta)*1000)/1000;
  f.meters=Math.max(0,Math.round((f.meters+deltaM)*1000)/1000);
  db.stockMoves.unshift({id:uid(),item:"အထည်စ "+f.name,change:deltaM,
   reason:adjMode==="in"?"အဝင်":adjMode==="out"?"အထွက်":"လက်ကျန်ပြင်",date:today(),by:ROLES[role].name});
  audit("FABRIC_ADJUST",`${f.name} ${adjCtx.cur}${fuLabel()}→${nv}${fuLabel()}`)}
 save();closeModal();vProducts();toast("ပြင်ပြီး")}
vProducts=function(){
 const q=searchQ.toLowerCase();
 if(!["all","fabric","ready"].includes(stockTab))stockTab="all";
 const tabs=[["all","အားလုံး"],["fabric","အထည်စ"],["ready","အသင့်ချုပ်"]];
 const showF=stockTab!=="ready",showR=stockTab!=="fabric";
 const owner=isOwnerRole(),arch=owner&&stockArchived;
 const fabrics=db.fabrics.filter(f=>isArchived(f)===arch&&(!q||f.name.toLowerCase().includes(q)||(f.color||"").toLowerCase().includes(q))
  &&(arch||!stockLow||f.meters-(f.reserved||0)<3));
 const products=db.products.filter(p=>isArchived(p)===arch&&(!q||p.name.toLowerCase().includes(q)||(p.sku||"").toLowerCase().includes(q))
  &&(arch||!stockLow||p.variants.some(v=>v.stock<=2)));
 const archCount=db.products.filter(isArchived).length+db.fabrics.filter(isArchived).length;
 const outCount=outOfStockItems().products.length+outOfStockItems().fabrics.length;
 const fabricRows=fabrics.map(f=>{const avail=f.meters-(f.reserved||0);return `
  <div class="grow" onclick="stockAdjustSheet('fabric','${f.id}')" role="button">
   <span class="prodthumb">${IC.ruler}</span>
   <span class="gmain"><span class="gtitle">${esc(f.name)}</span>
   <span class="gsub"><span>${esc(f.type||"")} · ${esc(f.color||"")}${f.reserved?` · reserve ${fmtFabric(f.reserved)}`:""} · ${fmtFabricCost(f.costPerMeter)}</span></span></span>
   <span class="gright"><span class="gamt" ${avail<3?'style="color:var(--amber)"':""}>${fmtFabric(avail)}</span>
   <span class="gmeta">${avail<3?"လက်ကျန်နည်း":"လက်ကျန်"}</span></span>${stockActionBtn("fabric",f.id)}<span class="chev">${IC.chevR}</span></div>`}).join("");
 const productRows=products.map(p=>{
  const total=p.variants.reduce((a,v)=>a+v.stock,0);
  return `<div class="grow" style="border-bottom:0" onclick="productForm('${p.id}')" role="button" aria-label="ပြင်ရန်">
   <span class="prodthumb">${p.photo?`<img src="${esc(p.photo)}" alt="">`:IC.shirt}</span>
   <span class="gmain"><span class="gtitle">${esc(p.name)}</span>
   <span class="gsub"><span>${typeof prodAudience==="function"?esc(prodAudience(p))+" · ":""}${esc(p.category||"")} · ${esc(p.sku||"")}</span></span></span>
   <span class="gright"><span class="gamt">${money(p.price)}</span><span class="gmeta">စုစုပေါင်း ${total} ထည်</span></span>${stockActionBtn("ready",p.id)}</div>`
  +p.variants.map((v,i)=>`<button class="varsubrow" onclick="stockAdjustSheet('ready','${p.id}',${i})">
   <span class="gmain"><span class="gtitle" style="font-size:14px;font-weight:500">${esc(v.size)} / ${esc(v.color)} · ${money(varPrice(p,v))}</span></span>
   <span class="gright"><span class="gamt" ${v.stock<=0?'style="color:var(--red)"':v.stock<=2?'style="color:var(--amber)"':""}>${v.stock<=0?"ကုန်ပြီ":"ကျန် "+v.stock}</span></span>
   <span class="chev">${IC.chevR}</span></button>`).join("")}).join("");
 const addBtns=stockTab==="fabric"?`<button class="btn gold addbtn" onclick="fabricForm()">+ အထည်စ</button>`
  :stockTab==="ready"?`<button class="btn gold addbtn" onclick="productForm()">+ အသင့်ချုပ်</button>`
  :`<span class="headacts"><button class="btn ghost addbtn" onclick="fabricForm()">+ အထည်စ</button>
    <button class="btn gold addbtn" onclick="productForm()">+ အသင့်ချုပ်</button></span>`;
 $("#main").innerHTML=pageHead("ပစ္စည်း",`အထည်စ ${activeFabrics().length} · အသင့်ချုပ် ${activeProducts().length}`,arch?"":addBtns)
 +`<div class="seg">${tabs.map(([v,label])=>
   `<button class="${stockTab===v?"sel":""}" onclick="stockTab='${v}';vProducts()">${label}</button>`).join("")}</div>`
 +searchRow("ပစ္စည်း / SKU / အထည်စ ရှာပါ","vProducts")
 +`<div class="chipbar"><button class="fchip ${!stockLow&&!arch?"sel":""}" onclick="stockLow=false;stockArchived=false;vProducts()">အားလုံး</button>
   <button class="fchip ${stockLow&&!arch?"sel":""}" onclick="stockLow=true;stockArchived=false;vProducts()">လက်ကျန်နည်းတာပဲ</button>
   ${owner?`<button class="fchip ${arch?"sel":""}" onclick="stockArchived=!stockArchived;vProducts()">${icon("archive")} ဖျောက်ထားတာ <b>${archCount}</b></button>`:""}
   ${owner&&!arch&&outCount?`<button class="fchip" onclick="bulkArchiveSheet()">${icon("archive")} ကုန်တာဖျောက် <b>${outCount}</b></button>`:""}</div>`
 +(showF?sect13(`အထည်စ <span class="cnt">${fabrics.length}</span>`,fabricRows):"")
 +(showR?sect13(`အသင့်ချုပ် <span class="cnt">${products.length}</span>`,productRows):"")
 +((!showF||!fabricRows)&&(!showR||!productRows)
   ?`<div class="empty">${stockLow?"မရှိပါ":q?"မတွေ့ပါ":"မရှိပါ"}</div>`:"");
};

/* ---------- Reports ---------- */
