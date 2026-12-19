/* v59 P0 blind-spot fixes: refund control, discount limit, pickup/cutting
   blocks, reprint COPY, cashier My Shift, custody/revision display.
   No marketing, no VAT. Tailor never sees money here. */
"use strict";
const p0Role=()=> (typeof myRole==="function")?myRole():role;
const p0Name=()=> (typeof sbProfile!=="undefined"&&sbProfile&&sbProfile.display_name)||ROLES[p0Role()].name;

/* --- Discount limit: Cashier max 10% of subtotal --- */
const _setDiscount59=setDiscount;
setDiscount=function(v,inDrawer){
  let amt=Math.max(0,parseNum(v));
  const sub=cartSubtotal(),limit=Math.floor(sub*0.10);
  if(p0Role()==="cashier"&&amt>limit){
    amt=limit;toast("Cashier discount အများဆုံး 10% ("+money(limit)+") ပဲ ရတယ်");
    audit("DISCOUNT_LIMIT",money(parseNum(v))+" → "+money(limit));save();
  }
  _setDiscount59(String(amt),inDrawer);
};

/* --- Status blocks: balance pickup, cutting deposit, tailor delivered --- */
const _setStatus59=setStatus;
setStatus=function(id,s){
  const o=db.orders.find(x=>x.id===id);if(!o)return;
  const bal=Math.max(0,o.total-o.paid),r=p0Role();
  if(s==="Delivered"&&o.status!=="Delivered"){
    if(r==="tailor")return toast("Tailor က Ready အထိပဲ လုပ်လို့ရတယ် — အပ်တာကို Cashier/Owner လုပ်မယ်");
    if(bal>0){
      if(r!=="owner")return toast("ကျန်ငွေ "+money(bal)+" ရှိသေးတယ် — အပ်လို့မရသေးပါ");
      const reason=prompt("ကျန်ငွေ "+money(bal)+" ရှိသေးတယ်။ Owner override အကြောင်းရင်း ရေးပါ:");
      if(!reason||!reason.trim())return toast("အကြောင်းရင်း မရေးရင် အပ်လို့မရပါ");
      o.revisions=o.revisions||[];o.revisions.push({at:new Date().toISOString(),by:p0Name(),
        note:"ကျန်ငွေနဲ့ အပ် (override): "+reason.trim(),oldTotal:o.total,newTotal:o.total});
      audit("DELIVERY_OVERRIDE",o.no+" balance "+money(bal)+" "+reason.trim());
    }
  }
  if(s==="Cutting"&&o.status!=="Cutting"){
    const need=Math.round(o.total/2);
    if(o.paid<need){
      if(r!=="owner")return toast("စရံ 50% ("+money(need)+") မပြည့်သေးဘဲ ပိတ်စမဖြတ်ရပါ");
      const reason=prompt("စရံ မပြည့်သေးပါ ("+money(o.paid)+"/"+money(need)+")။ Owner override အကြောင်းရင်း:");
      if(!reason||!reason.trim())return toast("အကြောင်းရင်း မရေးရင် မဖြတ်ရပါ");
      audit("CUTTING_OVERRIDE",o.no+" paid "+money(o.paid)+"/"+money(need)+" "+reason.trim());
    }
    const short=o.garments.filter(g=>g.fabricSource==="customer"&&g.custody&&
      (+g.custody.receivedM||0)<(+g.custody.requiredM||0));
    if(short.length&&!confirm("Customer ပိတ်စ မလောက်သေးပါ ("+
      short.map(g=>fmtFabric(g.custody.requiredM-g.custody.receivedM)+" လို").join(", ")+")။ ဆက်ဖြတ်မလား?"))return;
  }
  _setStatus59(id,s);
  if(s==="Delivered"&&typeof maybeAutoArchiveOrder==="function")maybeAutoArchiveOrder(id);
};

/* --- Refund control: Cashier requests, Owner executes --- */
const _refundSale59=refundSale;
refundSale=function(id){
  const s=db.sales.find(x=>x.id===id);if(!s)return;
  if(p0Role()==="tailor")return toast("ခွင့်မရှိပါ");
  const max=s.total-(s.refunded||0);
  openModal(`<h2>${s.no} Refund / Return</h2>
  <p>စုစုပေါင်း ${money(s.total)} · အမ်းပြီး ${money(s.refunded||0)} · ကျန် ${money(max)}<br>
  မူလ ရှင်းနည်း: <b>${esc(s.method||"Cash")}</b> (အဲဒီနည်းနဲ့ပဲ ပြန်အမ်းမယ်)</p>
  <form onsubmit="return doRefundSale(event,'${id}')">
  <div class="field"><label>Refund ပမာဏ (${curSym()})</label>
  <input type="number" name="amount" inputmode="numeric" min="1" max="${max}" value="${max}" required></div>
  <div class="field"><label>အကြောင်းရင်း *</label><input type="text" name="reason" required></div>
  <div class="field"><label>ပစ္စည်း အခြေအနေ</label><select name="condition">
  <option value="good">ကောင်းတယ် — stock ပြန်ထည့်</option>
  <option value="damaged">ပျက်စီး — stock မထည့်</option>
  <option value="none">ပစ္စည်း ပြန်မပါ</option></select></div>
  <button class="btn danger" style="width:100%">${p0Role()==="owner"?"Refund အတည်ပြု":"Owner ဆီ Refund တောင်းမယ်"}</button></form>`);
};
/* v83: restock once, only when the sale is fully refunded. There is no
   per-item return selection, so proportional restock on partial refunds
   guessed quantities and rounding inflated stock (3x333 on qty 2 -> 3 back).
   Approve path also restocked full qty on any partial amount. */
function restockSaleOnce(s){
  if(!(s.refunded>=s.total))return;
  s.items.forEach(i=>{if(!i.pid)return;
    const p=db.products.find(x=>x.id===i.pid);
    const v=p&&p.variants.find(x=>x.size===i.size&&x.color===i.color);
    const q=i.qty-(i.restocked||0);
    if(v&&q>0){i.restocked=i.qty;v.stock+=q;
      db.stockMoves.unshift({id:uid(),item:i.name+" "+i.size+"/"+i.color,
        change:q,reason:"Return "+s.no,date:today(),by:p0Name()})}});
}
const _doRefund59=doRefundSale;
doRefundSale=function(e,id){
  e.preventDefault();
  const f=new FormData(e.target),s=db.sales.find(x=>x.id===id);if(!s)return false;
  const amt=Math.min(Math.max(0,+f.get("amount")||0),s.total-(s.refunded||0));
  const reason=(f.get("reason")||"").trim();
  if(amt<=0||!reason)return toast("ပမာဏ + အကြောင်းရင်း ထည့်ပါ"),false;
  const cond=f.get("condition")||"good";
  if(p0Role()!=="owner"){
    db.refundRequests=db.refundRequests||[];
    db.refundRequests.unshift({id:uid(),saleId:id,refNo:s.no,amount:amt,method:s.method||"Cash",
      reason,condition:cond,status:"pending",by:p0Name(),at:new Date().toISOString()});
    audit("REFUND_REQUEST",s.no+" "+money(amt)+" "+reason);save();closeModal();render();
    toast("Owner ဆီ တောင်းထားပြီ — Owner အတည်ပြုမှ အမ်းမယ်");return false;
  }
  /* owner executes: original method locked, restock only if good */
  const before=s.refunded||0;
  s.refunded=before+amt;s.status=s.refunded>=s.total?"refunded":"partially_refunded";
  if(cond==="good")restockSaleOnce(s);
  db.refunds.unshift({id:uid(),clientTxnId:txnId(),date:today(),type:"sale",refNo:s.no,
    amount:amt,method:s.method||"Cash",reason,condition:cond,restock:cond==="good",by:p0Name()});
  audit("REFUND",s.no+" "+money(amt)+" refunded "+money(before)+"→"+money(s.refunded)+" "+reason);
  save();closeModal();render();toast("Refund ပြီးပါပြီ "+money(amt));return false;
};
function approveRefundRequest(rid,ok){
  const r=(db.refundRequests||[]).find(x=>x.id===rid);if(!r||r.status!=="pending")return;
  if(p0Role()!=="owner")return toast("Owner ပဲ အတည်ပြုလို့ရတယ်");
  /* v84: validate before marking approved (no approved-with-no-refund) */
  if(ok){const s0=db.sales.find(x=>x.id===r.saleId);
    if(!s0||Math.min(r.amount,s0.total-(s0.refunded||0))<=0)
      return toast("Sale မတွေ့ / refund ကျန်ငွေ မရှိတော့ပါ — request ကို pending ထားခဲ့တယ်")}
  r.status=ok?"approved":"rejected";r.decidedBy=p0Name();r.decidedAt=new Date().toISOString();
  audit(ok?"REFUND_APPROVE":"REFUND_REJECT",r.refNo+" "+money(r.amount)+" "+r.reason);
  if(ok){const s=db.sales.find(x=>x.id===r.saleId);
    if(s){const amt=Math.min(r.amount,s.total-(s.refunded||0));
      if(amt>0){s.refunded=(s.refunded||0)+amt;
        s.status=s.refunded>=s.total?"refunded":"partially_refunded";
        if(r.condition==="good")restockSaleOnce(s);
        /* reuse request id: same pos_refunds row pending -> completed */
        db.refunds.unshift({id:r.id,clientTxnId:"req-"+r.id,date:today(),type:"sale",
          refNo:s.no,amount:amt,method:r.method,reason:r.reason,condition:r.condition,
          restock:r.condition==="good",by:p0Name()})}}}
  save();render();toast(ok?"Refund အတည်ပြုပြီး":"Refund ငြင်းပြီး");
}
/* owner pending refund requests on Reports */
const _vReports59=vReports;
vReports=function(){_vReports59();
  const pend=(db.refundRequests||[]).filter(r=>r.status==="pending");
  if(p0Role()==="owner"&&pend.length){
    const el=document.getElementById("main");
    el.insertAdjacentHTML("beforeend",`<div class="section"><h2>Refund တောင်းထားတာ (${pend.length})</h2>
    ${pend.map(r=>`<div class="grow"><span class="lmain"><span class="ltitle">${esc(r.refNo)} · ${money(r.amount)}</span><br>
    <span class="lsub">${esc(r.reason)} · ${esc(r.by)} · ${esc(r.method)}</span></span>
    <button class="btn small gold" onclick="approveRefundRequest('${r.id}',true)">အတည်ပြု</button>
    <button class="btn small ghost" onclick="approveRefundRequest('${r.id}',false)">ငြင်း</button></div>`).join("")}</div>`);
  }
};

/* --- Reprint COPY marking --- */
const _slipModal59=slipModal;
slipModal=function(title,html,rerender){
  const m=/([A-Z]+-\d+)/.exec(title||"");
  if(m&&rerender!=="job"){
    const key="posPrintCount:"+m[1];
    const n=(parseInt(localStorage.getItem(key)||"0")+1);
    /* format toggle re-renders: only count once per open via timestamp guard */
    const last=parseInt(localStorage.getItem(key+":t")||"0");
    if(Date.now()-last>4000){localStorage.setItem(key,String(n));localStorage.setItem(key+":t",String(Date.now()));
      if(n>1){html=html.replace('class="slip"','class="slip" data-copy="1"')
        .replace(/(<div class="slip-banner[^>]*>)/,'$1COPY · ပြန်ထုတ် — ');
        audit("SLIP_REPRINT",m[1]+" #"+n);save();}}
  }
  _slipModal59(title,html,rerender);
};

/* --- Order detail: custody, revisions, credit due (no money for tailor) --- */
const _orderDetail59=orderDetail;
orderDetail=function(id){_orderDetail59(id);
  const o=db.orders.find(x=>x.id===id);if(!o)return;
  const modal=document.querySelector(".modal");if(!modal)return;
  const tailor=p0Role()==="tailor";
  let h="";
  const cust=o.garments.filter(g=>g.fabricSource==="customer"&&g.custody);
  if(cust.length)h+=`<div class="section"><h2>Customer ပိတ်စ လက်ခံမှတ်တမ်း</h2>${cust.map(g=>{
    const c=g.custody,short=Math.max(0,(+c.requiredM||0)-(+c.receivedM||0));
    return `<div class="garmentbox"><b>${esc(g.type)}</b><br><small>လက်ခံ ${fmtFabric(c.receivedM)} · လို ${fmtFabric(c.requiredM)} · သုံး ${fmtFabric(c.usedM||0)} · ပြန်ပေး ${fmtFabric(c.returnedM||0)}${short>0?` · <b style="color:var(--red,#B42318)">မလောက် ${fmtFabric(short)}</b>`:""}${c.note?" · "+esc(c.note):""}</small></div>`}).join("")}</div>`;
  if(!tailor&&o.paid>o.total)h+=`<div class="section"><h2>ပြန်အမ်းရန် / Credit</h2><div class="totalrow grand"><span>Customer ကို ပြန်ပေးရန်</span><span>${money(o.paid-o.total)}</span></div></div>`;
  if(o.revisions&&o.revisions.length)h+=`<div class="section"><h2>ပြောင်းလဲမှု မှတ်တမ်း</h2>${o.revisions.slice().reverse().map(r=>
    `<p class="payhist">${esc((r.at||"").slice(0,10))} · ${esc(r.by||"")} · ${esc(r.note||"")}${!tailor&&r.oldTotal!=null?` · ${money(r.oldTotal)} → ${money(r.newTotal)}`:""}</p>`).join("")}</div>`;
  if(typeof archiveDetailHTML==="function")h+=archiveDetailHTML(o);
  if(h)modal.insertAdjacentHTML("beforeend",h);
};

/* --- Cashier My Shift inside staff account sheet --- */
const _staffAccount59=staffAccount;
staffAccount=function(){_staffAccount59();
  if(p0Role()!=="cashier")return;
  const modal=document.querySelector(".modal");if(!modal)return;
  const t=today();
  const sales=db.sales.filter(s=>s.date===t);
  const saleAmt=sales.reduce((a,s)=>a+s.total-(s.refunded||0),0);
  const orderPay=db.orders.flatMap(o=>o.payments||[]).filter(p=>p.date===t)
    .reduce((a,p)=>a+p.amount,0);
  const refunds=db.refunds.filter(r=>r.date===t).reduce((a,r)=>a+r.amount,0);
  const sess=db.cashSessions.find(x=>!x.closedAt);
  const h=`<div class="section"><h2>My Shift · ဒီနေ့</h2>
   <div class="totalrow"><span>အရောင်း (${sales.length} ဘောင်ချာ)</span><b>${money(saleAmt)}</b></div>
   <div class="totalrow"><span>အော်ဒါ ငွေလက်ခံ</span><span>${money(orderPay)}</span></div>
   <div class="totalrow"><span>Refund</span><span>${money(refunds)}</span></div>
   <div style="display:flex;gap:8px;margin-top:10px">
   ${sess?`<button class="btn ghost" style="flex:1" onclick="closeCash()">ငွေရေပြီး Shift ပိတ်</button>`
         :`<button class="btn ghost" style="flex:1" onclick="openCash()">Cash Drawer ဖွင့်</button>`}
   </div></div>`;
  const lo=modal.querySelector(".stafflogout");
  if(lo)lo.insertAdjacentHTML("beforebegin",h);else modal.insertAdjacentHTML("beforeend",h);
};
