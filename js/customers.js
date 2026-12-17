vCustomers=function(){
 const q=searchQ.toLowerCase();
 const filters=[["all","အားလုံး",db.customers.length],
  ["owe","ကျန်ငွေရှိ",db.customers.filter(c=>custBal(c)>0).length],
  ["has","အော်ဒါရှိ",db.customers.filter(c=>custActive(c).length).length]];
 const list=db.customers.filter(c=>{
  if(custFilter==="owe"&&custBal(c)<=0)return false;
  if(custFilter==="has"&&!custActive(c).length)return false;
  return !q||c.name.toLowerCase().includes(q)||(c.phone||"").includes(q)});
 $("#main").innerHTML=pageHead("ဖောက်သည်",`${db.customers.length} ယောက်`,
  `<button class="btn gold addbtn" onclick="customerForm()">+ အသစ်</button>`)
 +searchRow("နာမည် / ဖုန်း ရှာပါ","vCustomers")
 +`<div class="chipbar">${filters.map(([v,label,n])=>
   `<button class="fchip ${custFilter===v?"sel":""}" onclick="custFilter='${v}';vCustomers()">${label} <b>${n}</b></button>`).join("")}</div>`
 +(list.length?glist(list.map(c=>{
   const bal=custBal(c),act=custActive(c).length;
   return `<button class="grow" onclick="customerProfile('${c.id}')">
   <span class="avatar">${esc((c.name||"?").trim()[0]||"?")}</span>
   <span class="gmain"><span class="gtitle">${esc(c.name)}</span>
   <span class="gsub"><span>${esc(c.phone||"")}${act?` · အော်ဒါ ${act} ခု`:""}${c.measurements.length?" · ကိုယ်တိုင်းရှိ":""}</span></span></span>
   <span class="gright">${bal>0?`<span class="gamt">${money(bal)}</span><span class="gmeta">ကျန်ငွေ</span>`:`<span class="gmeta">ကျန်ငွေ မရှိ</span>`}</span>
   <span class="chev">${IC.chevR}</span></button>`}).join(""))
  :`<div class="empty">${q?"မတွေ့ပါ":"ဖောက်သည် မရှိသေးပါ"}<br><button class="btn gold" onclick="customerForm()">+ ဖောက်သည် အသစ်</button></div>`);
};
customerProfile=function(cid){const c=db.customers.find(x=>x.id===cid);if(!c)return;
 const os=db.orders.filter(o=>o.customerId===c.id);
 const act=os.filter(o=>!["Delivered","Cancelled"].includes(o.status));
 const prev=os.filter(o=>["Delivered","Cancelled"].includes(o.status));
 const bal=custBal(c),m=c.measurements[c.measurements.length-1]||{};
 openModal(`
 <div class="custhead"><span class="avatar">${esc((c.name||"?").trim()[0]||"?")}</span>
  <span class="gmain"><span class="gtitle" style="font-size:19px">${esc(c.name)}</span>
  <span class="gsub"><span>${esc(c.phone||"")}${c.line?" · LINE "+esc(c.line):""}</span></span></span>
  ${c.phone?`<a class="iconact" href="tel:${esc(String(c.phone).replace(/[^+\d]/g,""))}" aria-label="ဖုန်းဆက်ရန်">${IC.phone}</a>`:""}</div>
 ${c.note?`<p style="color:var(--muted);font-size:14px;margin-bottom:14px">${esc(c.note)}</p>`:""}
 <div class="owebox ${bal>0?"has":""}"><span class="ol">ကျန်ငွေ စုစုပေါင်း</span><span class="ov">${money(bal)}</span></div>
 <div style="display:flex;gap:10px;margin-bottom:18px;flex-wrap:wrap">
  <button class="btn gold" style="flex:1" onclick="closeModal();orderForm()">+ အော်ဒါအသစ်</button>
  <button class="btn ghost" style="flex:1" onclick="measureForm('${c.id}')">ကိုယ်တိုင်း ${c.measurements.length?"အသစ်":"ထည့်"}</button></div>
 ${sect13(`ကိုယ်တိုင်း ${c.measurements.length?`<span class="cnt">${fmtDate(m.date)}</span>`:""}`,
   c.measurements.length?`<div class="grow"><span class="gmain" style="white-space:normal;line-height:1.9">
     ${MEASURE_FIELDS.filter(([k])=>m[k]).map(([k,t])=>`${t} <b>${esc(String(m[k]))}"</b>`).join(" · ")||"—"}</span></div>
     <button class="grow" onclick="measureHistory('${c.id}')"><span class="gmain"><span class="gtitle" style="color:var(--primary)">ကိုယ်တိုင်း မှတ်တမ်း (${c.measurements.length} ကြိမ်)</span></span><span class="chev">${IC.chevR}</span></button>`
   :`<div class="grow"><span class="gmain"><span class="gsub"><span>ကိုယ်တိုင်း မရှိသေးပါ</span></span></span></div>`)}
 ${sect13(`လုပ်ဆောင်ဆဲ အော်ဒါ <span class="cnt">${act.length}</span>`,act.map(o=>orderRow13(o,false)).join(""))}
 ${sect13(`ယခင် အော်ဒါ <span class="cnt">${prev.length}</span>`,prev.map(o=>orderRow13(o,false)).join(""))}
 ${!os.length?`<div class="empty" style="padding:26px">အော်ဒါ မရှိသေးပါ</div>`:""}`);
 const wrap=document.querySelector(".modalwrap"),modal=document.querySelector(".modal");
 if(wrap)wrap.classList.add("sheetwrap");if(modal)modal.classList.add("sheet")};

/* ---------- Stock ---------- */
stockTab="all";
let adjCtx=null,adjMode="in";
