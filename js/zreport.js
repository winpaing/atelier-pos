/* v48: Daily close (Z-report) + PDF report export (Burmese)
   Z: sales/orders/refunds by method, cash expected vs counted, variance,
      stored in db.dayCloses + closes open cash session (cloud sync via
      pos_cash_sessions). PDF: A4 print view -> browser Save as PDF. */
function zData(from,to){
 const inR=d=>d&&d>=from&&d<=to;
 const sales=db.sales.filter(s=>inR(s.date));
 const refunds=db.refunds.filter(r=>inR(r.date));
 const pays=db.orders.flatMap(o=>(o.payments||[]).map(p=>({...p,orderNo:o.no}))).filter(p=>inR(p.date));
 const byMethod={};
 const add=(m,v)=>{byMethod[m||"Cash"]=(byMethod[m||"Cash"]||0)+v};
 sales.forEach(s=>add(s.method,s.total));
 pays.forEach(p=>add(p.method,p.amount));
 refunds.forEach(r=>add(r.method,-r.amount));
 const salesGross=sales.reduce((a,s)=>a+s.total,0);
 const refundAmt=refunds.reduce((a,r)=>a+r.amount,0);
 const orderPay=pays.reduce((a,p)=>a+p.amount,0);
 const cashNet=(byMethod["Cash"]||0);
 const newOrders=db.orders.filter(o=>inR((o.createdAt||"").slice(0,10)));
 const delivered=db.orders.filter(o=>o.status==="Delivered"&&inR((o.deliveredAt||o.deliveryDate||"").slice(0,10)));
 const receivables=activeOrders().filter(o=>balOf(o)>0).sort((a,b)=>balOf(b)-balOf(a));
 const outstanding=receivables.reduce((a,o)=>a+balOf(o),0);
 const top={};sales.forEach(s=>(s.items||[]).forEach(i=>{top[i.name]=(top[i.name]||0)+i.qty}));
 const topList=Object.entries(top).sort((a,b)=>b[1]-a[1]).slice(0,10);
 const stockRows=[];
 (db.products||[]).forEach(p=>(p.variants||[]).forEach(v=>{
  stockRows.push({name:p.name,size:v.size||"",color:v.color||"",stock:+v.stock||0,
   price:varPrice(p,v),value:(+v.stock||0)*varPrice(p,v)})}));
 const lowStock=stockRows.filter(r=>r.stock>0&&r.stock<=3);
 const outStock=stockRows.filter(r=>r.stock<=0);
 const stockValue=stockRows.reduce((a,r)=>a+r.value,0);
 const stockQty=stockRows.reduce((a,r)=>a+Math.max(0,r.stock),0);
 return{from,to,sales,refunds,pays,byMethod,salesGross,refundAmt,orderPay,
  net:salesGross-refundAmt+orderPay,cashNet,newOrders,delivered,
  receivables,outstanding,topList,stockRows,lowStock,outStock,stockValue,stockQty};
}
function zRowsHTML(d){
 const row=(l,v,cls="")=>`<div class="totalrow ${cls}"><span>${l}</span><span>${v}</span></div>`;
 return row("အသင့်ချုပ် အရောင်း ("+d.sales.length+" ဘောင်ချာ)",money(d.salesGross))
 +row("အပ်ထည် ငွေလက်ခံ (စရံ+ကျန်ငွေ)",money(d.orderPay))
 +row("ငွေပြန်အမ်း ("+d.refunds.length+" ကြိမ်)","− "+money(d.refundAmt))
 +row("စုစုပေါင်း ဝင်ငွေ (net)",money(d.net),"grand")
 +Object.entries(d.byMethod).map(([m,v])=>row("· "+esc(m),money(v))).join("")
 +row("အော်ဒါအသစ်",d.newOrders.length+" ခု")
 +row("ရရန်ကျန်ငွေ စုစုပေါင်း",money(d.outstanding));
}
function dailyClose(){
 const t=today(),d=zData(t,t);
 const session=db.cashSessions.find(s=>!s.closedAt);
 const float=session?+session.openingFloat||0:0;
 const expected=float+d.cashNet;
 const done=(db.dayCloses||[]).find(c=>c.date===t);
 openModal(`<h2>စာရင်းပိတ် · Z-Report</h2>
 <p style="color:var(--muted);font-size:13px;line-height:1.7">${fmtDate(t)} · ${esc(db.settings.shopName||"Atelier")}
 ${done?"<br>ဒီနေ့ ပိတ်ပြီးသား ("+money(done.counted)+" ရေတွက်၊ ကွာခြားချက် "+money(done.variance)+") — ထပ်ပိတ်ရင် အသစ်နဲ့ အစားထိုးမယ်":""}</p>
 ${zRowsHTML(d)}
 <div class="totalrow"><span>Opening float</span><span>${money(float)}</span></div>
 <div class="totalrow grand"><span>ရှိသင့်ငွေ (Cash expected)</span><span>${money(expected)}</span></div>
 <form onsubmit="return doDailyClose(event)" style="margin-top:12px">
 <div class="field"><label>ရေတွက်ငွေ (${curSym()})</label>
 <input type="number" name="counted" min="0" step="any" required inputmode="decimal"
  oninput="document.getElementById('zvar').textContent='ကွာခြားချက်: '+money((+this.value||0)-${expected})"></div>
 <p id="zvar" style="font-weight:700;line-height:1.7">ကွာခြားချက်: —</p>
 <div class="field"><label>မှတ်ချက်</label><input type="text" name="note"></div>
 <button class="btn gold" style="width:100%">စာရင်းပိတ်မယ်</button></form>
 <button class="btn ghost" style="width:100%;margin-top:8px" onclick="pdfReport('today')">PDF Report ထုတ်မယ်</button>`);
}
function doDailyClose(e){e.preventDefault();const f=new FormData(e.target);
 const t=today(),d=zData(t,t);
 const session=db.cashSessions.find(s=>!s.closedAt);
 const float=session?+session.openingFloat||0:0;
 const expected=float+d.cashNet, counted=+f.get("counted")||0;
 const rec={id:uid(),date:t,closedAt:new Date().toISOString(),by:ROLES[role].name,
  openingFloat:float,expected,counted,variance:counted-expected,note:f.get("note")||"",
  salesGross:d.salesGross,orderPay:d.orderPay,refundAmt:d.refundAmt,net:d.net,
  byMethod:d.byMethod,saleCount:d.sales.length,newOrders:d.newOrders.length,
  outstanding:d.outstanding};
 db.dayCloses=(db.dayCloses||[]).filter(c=>c.date!==t);
 db.dayCloses.unshift(rec);
 if(session){session.expected=expected;session.counted=counted;
  session.variance=rec.variance;session.closedAt=rec.closedAt;
  session.closedBy=ROLES[role].name;session.note=rec.note}
 else db.cashSessions.unshift({id:uid(),date:t,openedAt:rec.closedAt,
  openingFloat:0,openedBy:ROLES[role].name,expected,counted,
  variance:rec.variance,closedAt:rec.closedAt,closedBy:ROLES[role].name,note:rec.note});
 audit("DAY_CLOSE",t+" net "+money(d.net)+" expected "+money(expected)
  +" counted "+money(counted)+" variance "+money(rec.variance));
 save();if(window.sbSync)sbSync();
 toast("စာရင်းပိတ်ပြီး · ကွာခြားချက် "+money(rec.variance));
 zPrint(rec,d);return false}
function zPrint(rec,d){
 d=d||zData(rec.date,rec.date);
 openModal(`<h2>Z-Report · ${fmtDate(rec.date)}</h2>
 <div class="zprint">
 <div class="slip-shop">${esc(db.settings.shopName||"Atelier Fashion Studio")}</div>
 <div class="slip-title">စာရင်းပိတ် Z-REPORT · ${fmtDate(rec.date)}</div>
 ${zRowsHTML(d)}
 <div class="totalrow"><span>Opening float</span><span>${money(rec.openingFloat)}</span></div>
 <div class="totalrow"><span>ရှိသင့်ငွေ (expected)</span><span>${money(rec.expected)}</span></div>
 <div class="totalrow"><span>ရေတွက်ငွေ (counted)</span><span>${money(rec.counted)}</span></div>
 <div class="totalrow grand"><span>ကွာခြားချက် (variance)</span>
 <span style="color:${rec.variance===0?"inherit":"#B42318"}">${money(rec.variance)}</span></div>
 ${rec.note?`<p style="font-size:13px;line-height:1.7">မှတ်ချက်: ${esc(rec.note)}</p>`:""}
 <p style="font-size:13px;color:var(--muted);line-height:1.7">ပိတ်သူ: ${esc(rec.by||"")} ·
 ${new Date(rec.closedAt).toLocaleString("en-GB")}</p></div>
 <div style="display:flex;gap:8px;margin-top:14px">
 <button class="btn ghost" style="flex:1" onclick="window.print()">Print / PDF</button>
 <button class="btn gold" style="flex:1" onclick="closeModal();render()">ပြီးပြီ</button></div>`);
}
function pdfReport(range){
 range=range||reportRange||"today";
 const days=range==="today"?1:range==="week"?7:30;
 const from=offsetDate(-(days-1)),to=today(),d=zData(from,to);
 const label=range==="today"?"ဒီနေ့":range==="week"?"၇ ရက်":"၃၀ ရက်";
 const tbl=(heads,rows)=>`<table class="pdftbl"><tr>${heads.map(h=>`<th>${h}</th>`).join("")}</tr>
  ${rows.join("")||`<tr><td colspan="${heads.length}">မရှိပါ</td></tr>`}</table>`;
 const html=`<div class="pdfreport">
 <div class="pdfhead"><div class="slip-shop">${esc(db.settings.shopName||"Atelier Fashion Studio")}</div>
 ${db.settings.address?`<div class="slip-sub">${esc(db.settings.address)}</div>`:""}
 <div class="slip-title">အစီရင်ခံစာ · ${label} (${fmtDate(from)} – ${fmtDate(to)})</div></div>
 <h3>ဝင်ငွေ အကျဉ်း</h3>${zRowsHTML(d)}
 <h3>အရောင်း (${d.sales.length} ဘောင်ချာ)</h3>
 ${tbl(["နံပါတ်","ရက်","ပစ္စည်း","နည်း","ငွေ"],d.sales.map(s=>`<tr><td>${esc(s.no)}</td>
  <td>${fmtDate(s.date)}</td><td>${(s.items||[]).map(i=>esc(i.name)+" x"+i.qty).join(", ")}</td>
  <td>${esc(s.method)}</td><td class="r">${money(s.total)}</td></tr>`))}
 <h3>အော်ဒါ ငွေလက်ခံ (${d.pays.length} ကြိမ်)</h3>
 ${tbl(["အော်ဒါ","ရက်","နည်း","ငွေ"],d.pays.map(p=>`<tr><td>${esc(p.orderNo||"")}</td>
  <td>${fmtDate(p.date)}</td><td>${esc(p.method)}</td><td class="r">${money(p.amount)}</td></tr>`))}
 <h3>အော်ဒါအသစ် (${d.newOrders.length} ခု)</h3>
 ${tbl(["နံပါတ်","ဖောက်သည်","အခြေအနေ","စုစုပေါင်း","ကျန်ငွေ"],d.newOrders.map(o=>`<tr>
  <td>${esc(o.no)}</td><td>${esc(custName(o.customerId))}</td>
  <td>${esc(STATUS_MM[o.status]||o.status)}</td><td class="r">${money(o.total)}</td>
  <td class="r">${money(balOf(o))}</td></tr>`))}
 <h3>ရရန်ကျန်ငွေ (${money(d.outstanding)})</h3>
 ${tbl(["နံပါတ်","ဖောက်သည်","လာယူရက်","ကျန်ငွေ"],d.receivables.map(o=>`<tr>
  <td>${esc(o.no)}</td><td>${esc(custName(o.customerId))}</td>
  <td>${fmtDate(o.deliveryDate)}</td><td class="r">${money(balOf(o))}</td></tr>`))}
 <h3>Stock အကျဉ်း</h3>
 <div class="totalrow"><span>စုစုပေါင်း လက်ကျန်</span><span>${d.stockQty} ထည်</span></div>
 <div class="totalrow"><span>Stock တန်ဖိုး (ရောင်းဈေး)</span><span>${money(d.stockValue)}</span></div>
 <div class="totalrow"><span>နည်းနေတာ (≤3)</span><span>${d.lowStock.length} မျိုး</span></div>
 <div class="totalrow"><span>ကုန်နေတာ</span><span style="color:#B42318">${d.outStock.length} မျိုး</span></div>
 ${tbl(["ပစ္စည်း","Size","အရောင်","လက်ကျန်"],
  d.lowStock.concat(d.outStock).map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.size)}</td>
  <td>${esc(r.color)}</td><td class="r" style="color:${r.stock<=0?"#B42318":"#B54708"}">${r.stock}</td></tr>`))}
 <h3>Top အရောင်း</h3>
 ${tbl(["ပစ္စည်း","အရေအတွက်"],d.topList.map(([n,q])=>`<tr><td>${esc(n)}</td><td class="r">${q} ထည်</td></tr>`))}
 <p class="pdffoot">ထုတ်သူ: ${esc(ROLES[role].name)} · ${new Date().toLocaleString("en-GB")}</p></div>`;
 openModal(`<h2>PDF Report · ${label}</h2>
 <div class="seg" style="margin-bottom:12px">
 ${[["today","ဒီနေ့"],["week","၇ ရက်"],["month","၃၀ ရက်"]].map(([v,t])=>
  `<button class="${range===v?"sel":""}" onclick="pdfReport('${v}')">${t}</button>`).join("")}</div>
 ${html}
 <div style="display:flex;gap:8px;margin-top:14px">
 <button class="btn gold" style="flex:1" onclick="window.print()">PDF သိမ်းမယ် / Print</button>
 <button class="btn ghost" style="flex:1" onclick="closeModal()">ပိတ်မယ်</button></div>
 <p style="font-size:12.5px;color:var(--muted);line-height:1.7">Print နှိပ်ပြီး “Save as PDF” ရွေးပါ။</p>`);
}
/* entry points: Reports page buttons + close history */
const _vReports48=vReports;
vReports=function(){_vReports48();
 const main=document.getElementById("main");if(!main||main.querySelector(".zbtns"))return;
 const seg=main.querySelector(".seg");
 const bar=document.createElement("div");bar.className="zbtns";
 bar.style.cssText="display:flex;gap:8px;margin:10px 0";
 bar.innerHTML=`<button class="btn gold" style="flex:1" onclick="dailyClose()">စာရင်းပိတ် (Z)</button>
 <button class="btn ghost" style="flex:1" onclick="pdfReport()">PDF Report</button>`;
 if(seg)seg.after(bar);else main.prepend(bar);
 const closes=(db.dayCloses||[]).slice(0,7);
 if(closes.length)main.insertAdjacentHTML("beforeend",
  sect13("စာရင်းပိတ် မှတ်တမ်း",closes.map(c=>`<div class="grow click"
   onclick='zPrint(${JSON.stringify(c).replace(/'/g,"&#39;")})'>
   <span class="gmain"><span class="gtitle">${fmtDate(c.date)}</span>
   <span class="gsub"><span>net ${money(c.net)} · ကွာခြားချက် ${money(c.variance)}</span></span></span>
   <span class="gamt">${money(c.counted)}</span></div>`).join("")));
};
