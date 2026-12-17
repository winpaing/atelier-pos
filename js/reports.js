vReports=function(){
 const days=reportRange==="today"?1:reportRange==="week"?7:30;
 const from=offsetDate(-(days-1));
 const inRange=d=>d>=from&&d<=today();
 const sales=db.sales.filter(s=>inRange(s.date));
 const salesNet=sales.reduce((a,s)=>a+s.total-(s.refunded||0),0);
 const deposits=db.orders.flatMap(o=>o.payments).filter(p=>inRange(p.date))
  .reduce((a,p)=>a+p.amount,0);
 const refundAmt=db.refunds.filter(r=>inRange(r.date)).reduce((a,r)=>a+r.amount,0);
 const newOrders=db.orders.filter(o=>inRange(o.createdAt||"")).length;
 const receivables=activeOrders().filter(o=>balOf(o)>0).sort((a,b)=>balOf(b)-balOf(a));
 const outstanding=receivables.reduce((a,o)=>a+balOf(o),0);
 const nBars=reportRange==="today"?7:days;
 const barData=Array.from({length:nBars},(_,i)=>{const d=offsetDate(-(nBars-1-i));
  const v=db.sales.filter(s=>s.date===d).reduce((a,s)=>a+s.total-(s.refunded||0),0)
   +db.orders.flatMap(o=>o.payments).filter(p=>p.date===d).reduce((a,p)=>a+p.amount,0);
  return{d,v}});
 const maxV=Math.max(1,...barData.map(x=>x.v));
 const top={};sales.forEach(s=>s.items.forEach(i=>{top[i.name]=(top[i.name]||0)+i.qty}));
 const topList=Object.entries(top).sort((a,b)=>b[1]-a[1]).slice(0,5);
 const session=db.cashSessions.find(s=>!s.closedAt);
 const sumRow=(label,val,sub="")=>`<div class="grow"><span class="gmain"><span class="gtitle" style="font-weight:500">${label}</span>
  ${sub?`<span class="gsub"><span>${sub}</span></span>`:""}</span><span class="gamt">${val}</span></div>`;
 $("#main").innerHTML=pageHead("အစီရင်ခံစာ","",
  `<button class="btn ghost addbtn" onclick="exportReportCSV()">Export</button>`)
 +`<div class="seg">${[["today","ဒီနေ့"],["week","၇ ရက်"],["month","၃၀ ရက်"]].map(([v,t])=>
   `<button class="${reportRange===v?"sel":""}" onclick="reportRange='${v}';vReports()">${t}</button>`).join("")}</div>`
 +sect13("",
   sumRow("စုစုပေါင်း ဝင်ငွေ",money(salesNet+deposits))
  +sumRow("အသင့်ချုပ် အရောင်း",money(salesNet),`${sales.length} ဘောင်ချာ`)
  +sumRow("အော်ဒါ ငွေလက်ခံ",money(deposits))
  +sumRow("ငွေပြန်အမ်း",money(refundAmt))
  +sumRow("အော်ဒါအသစ်",newOrders+" ခု")
  +`<div class="grow"><span class="gmain"><span class="gtitle" style="font-weight:500">Cash Drawer</span>
     <span class="gsub"><span>${session?"ဖွင့်ထား · ရှိသင့်ငွေ "+money(cashExpected(session)):"မဖွင့်ရသေး"}</span></span></span>
     ${session?`<button class="btn small ghost" onclick="closeCash()">ပိတ်မယ်</button>`
              :`<button class="btn small gold" onclick="openCash()">ဖွင့်မယ်</button>`}</div>`)
 +`<div class="sect"><h2>နေ့အလိုက်</h2><div class="lcard"><div class="bars">
  ${barData.map(x=>`<div class="bar"><span class="bv">${x.v?Math.round(x.v/100)/10+"k":""}</span>
   <span class="b ${x.v?"":"zero"}" style="height:${Math.max(3,x.v/maxV*100)}%"></span>
   <span class="bl">${new Date(x.d+"T00:00:00").getDate()}/${new Date(x.d+"T00:00:00").getMonth()+1}</span></div>`).join("")}
  </div></div></div>`
 +sect13(`ရရန်ကျန်ငွေ <span class="cnt">${money(outstanding)}</span>`,
   receivables.map(o=>orderRow13(o,false)).join(""))
 +sect13("Top 5",topList.map(([n,q],i)=>
   `<div class="grow"><span class="avatar" style="width:36px;height:36px;font-size:14px">${i+1}</span>
    <span class="gmain"><span class="gtitle">${esc(n)}</span></span><span class="gamt">${q} ထည်</span></div>`).join(""))
 +sect13(`ဘောင်ချာများ <span class="cnt">${sales.filter(s=>!s.archived).length}</span>`,
  sales.filter(s=>!s.archived).slice(0,20).map(s=>`<div class="grow"><span class="gmain">
   <span class="gtitle">${esc(s.no)} · ${esc(s.method)}</span>
   <span class="gsub"><span>${fmtDate(s.date)} · ${s.items.map(i=>esc(i.name)+" x"+i.qty).join(", ")}${s.refunded?" · refund "+money(s.refunded):""}</span></span></span>
   <span class="gright"><span class="gamt">${money(s.total)}</span></span>
   ${s.total-(s.refunded||0)>0?`<button class="btn small danger" onclick="refundSale('${s.id}')">Refund</button>`:""}</div>`).join(""));
};

/* ---------- Settings ---------- */
function shopEditForm(){const s=db.settings;
 openModal(`<h2>ဆိုင် အချက်အလက်</h2><form onsubmit="return saveShop13(event)">
 ${fld("ဆိုင်နာမည်",`<input name="shopName" value="${esc(s.shopName)}">`)}
 ${fld("လိပ်စာ",`<input name="address" value="${esc(s.address||"")}">`)}
 <div class="formgrid"> </div>
 ${fld("PromptPay ID",`<input name="promptpayId" value="${esc(s.promptpayId||"")}" placeholder="ဖုန်း">`)}
 <div class="formactions"><button class="btn ghost" type="button" onclick="closeModal()">မလုပ်</button>
 <button class="btn gold">သိမ်းမယ်</button></div></form>`)}
function auditList(){openModal(`<h2>Audit Log</h2>`+(db.audit.length?glist(db.audit.slice(0,30).map(a=>
 `<div class="grow"><span class="gmain"><span class="gtitle" style="font-size:14px">${esc(a.action)} · ${esc(a.detail)}</span>
 <span class="gsub"><span>${new Date(a.at).toLocaleString("en-GB")}</span></span></span></div>`).join(""))
 :`<div class="empty">မရှိပါ</div>`))}
vSettings=function(){const s=db.settings;
 const syncTxt=window.sbStatusText?sbStatusText():"Cloud sync";
 const profile=(window.sbProfile&&sbProfile.display_name)||"Owner";
 const email=(window.sbUser&&sbUser.email)||"";
 const row=(ic,label,val,onclick,cls="")=>`<button class="setgrow ${cls}" onclick="${onclick}">
  <span class="setic">${ic}</span><span class="slab">${label}</span>
  ${val?`<span class="sval">${val}</span>`:""}<span class="chev">${IC.chevR}</span></button>`;
 $("#main").innerHTML=pageHead("ဆက်တင်","")+`
 <div class="setgroup"><h2>ဆိုင်</h2>${glist(
   row(IC.store,"ဆိုင်နာမည်",esc(s.shopName),"shopEditForm()")
  +row(IC.mappin,"လိပ်စာ",esc(s.address||"—"),"shopEditForm()")
  +row(IC.qr,"PromptPay ID",esc(s.promptpayId||"—"),"shopEditForm()")
  +row(IC.ruler,"ပိတ်စ ယူနစ်",fuLabel(),"fabricUnitPicker()")
  +row(IC.wallet,"Currency ငွေကြေး",curLabel(),"currencyPicker()"))}</div>
 <div class="setgroup"><h2>Account / Cloud Sync</h2>${glist(
   row(IC.user,esc(profile),esc(email),"window.sbAccount&&sbAccount()")
  +row(IC.refresh,"Cloud Sync",esc(syncTxt.replace(/<[^>]*>/g,"")),"window.sbSyncDetail&&sbSyncDetail()",window.sbMeta&&sbMeta.lastError?"syncerr":"")
  +row(IC.globe,"ဘာသာစကား",lang==="my"?"မြန်မာ":lang==="th"?"ไทย":"English","langPicker()")
  +row(IC.logout,"ထွက်မယ်","","window.sbSignOut&&sbSignOut()","danger"))}</div>
 <div class="setgroup"><h2>Data</h2>${glist(
   row(IC.download,"Backup Export","JSON","exportData()")
  +`<label class="setgrow" style="cursor:pointer"><span class="setic">${IC.upload}</span>
     <span class="slab">Restore Import</span><span class="sval">JSON</span>
     <span class="chev">${IC.chevR}</span>
     <input type="file" accept=".json" hidden onchange="importData(event)"></label>`
  +row(IC.list,"Audit Log",db.audit.length+" ခု","auditList()")
  +row(IC.trash,"Local Data ရှင်းမယ်","cloud မပျက်","clearLocalData()","danger"))}</div>
 `;
};

function saveShop13(e){const r=saveShop(e);closeModal();vSettings();return r}

save();

(function(){const boot=()=>{render();if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{})};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot()})();
