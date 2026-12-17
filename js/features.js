/* v24: custom measurement templates, notifications, calendar/tasks */
/* ---- custom measurement templates (per shop, synced via shop settings) ---- */
function customTemplates(){db.settings=db.settings||{};
 if(!Array.isArray(db.settings.measureTemplates))db.settings.measureTemplates=[];
 return db.settings.measureTemplates}
function registerCustomTemplates(){
 customTemplates().forEach(t=>{
  (t.fields||[]).forEach(f=>{if(!MEASURE_FIELDS.find(([k])=>k===f.key))MEASURE_FIELDS.push([f.key,f.label])});
  MEASURE_TEMPLATES["custom_"+t.id]={label:t.name,fields:(t.fields||[]).map(f=>f.key),custom:true}});
 MEASURE_TEMPLATES.all.fields=MEASURE_FIELDS.map(([k])=>k)}
registerCustomTemplates();
/* re-register after cloud pull replaces db */
const _saveFeat=save;save=function(){registerCustomTemplates();_saveFeat()};
let tplEdit=null;
function templateManager(){
 const list=customTemplates();
 openModal(`<h2>ကိုယ်တိုင်း Template</h2>
 ${list.map(t=>`<div class="garmentbox"><b>${esc(t.name)}</b>
  <br><small>${t.fields.map(f=>esc(f.label)).join(" · ")}</small>
  <div style="display:flex;gap:8px;margin-top:8px">
  <button class="btn small ghost" onclick="templateEditForm('${t.id}')">ပြင်</button>
  <button class="btn small danger" onclick="templateDelete('${t.id}')">ဖျက်</button></div></div>`).join("")
  ||`<div class="empty">ကိုယ်ပိုင် template မရှိသေး</div>`}
 <button class="btn gold" style="width:100%" onclick="templateEditForm()">+ Template အသစ် ဆောက်မယ်</button>`)}
function templateEditForm(id){
 const t=id?customTemplates().find(x=>x.id===id):null;
 tplEdit=t?JSON.parse(JSON.stringify(t)):{id:uid(),name:"",fields:[{key:"bust",label:"ရင်"},{key:"waist",label:"ခါး"}]};
 renderTplEdit()}
function tplCapture(){const n=document.getElementById("tpl_name");if(n)tplEdit.name=n.value;
 tplEdit.fields.forEach((f,i)=>{const el=document.getElementById("tpl_f_"+i);if(el)f.label=el.value})}
function renderTplEdit(){
 openModal(`<h2>Template ${customTemplates().some(t=>t.id===tplEdit.id)?"ပြင်":"အသစ်"}</h2>
 ${fld("Template နာမည် *",`<input id="tpl_name" type="text" value="${esc(tplEdit.name)}" placeholder="ဥပမာ — မြန်မာဝတ်စုံ">`)}
 <div class="field"><label>ကိုယ်တိုင်း အကွက်များ (အစဉ်အတိုင်း)</label>
 ${tplEdit.fields.map((f,i)=>`<div class="tplrow">
   <input id="tpl_f_${i}" type="text" value="${esc(f.label)}" aria-label="field">
   <button type="button" class="btn small ghost" onclick="tplMove(${i},-1)" ${i===0?"disabled":""}>↑</button>
   <button type="button" class="btn small ghost" onclick="tplMove(${i},1)" ${i===tplEdit.fields.length-1?"disabled":""}>↓</button>
   <button type="button" class="btn small danger" onclick="tplRemove(${i})">✕</button></div>`).join("")}
 </div>
 <div class="field"><label>အကွက် ထည့်ရန်</label><div class="chiprow">
 ${MEASURE_FIELDS.filter(([k])=>!tplEdit.fields.some(f=>f.key===k)).map(([k,t])=>
  `<button type="button" class="chip" onclick="tplAdd('${k}','${esc(t)}')">+ ${esc(t)}</button>`).join("")}
 </div></div>
 <div style="display:flex;gap:8px">${fld("ကိုယ်ပိုင် အကွက် အသစ်",`<input id="tpl_custom" type="text" placeholder="ဥပမာ — ဂျိုင်း">`)}
 <button type="button" class="btn ghost" style="align-self:flex-end;margin-bottom:14px" onclick="tplAddCustom()">+ ထည့်</button></div>
 <div class="formactions"><button type="button" class="btn ghost" onclick="templateManager()">နောက်ပြန်</button>
 <button type="button" class="btn gold" onclick="templateSave()">သိမ်းမယ်</button></div>`)}
function tplMove(i,d){tplCapture();const j=i+d;if(j<0||j>=tplEdit.fields.length)return;
 [tplEdit.fields[i],tplEdit.fields[j]]=[tplEdit.fields[j],tplEdit.fields[i]];renderTplEdit()}
function tplRemove(i){tplCapture();tplEdit.fields.splice(i,1);renderTplEdit()}
function tplAdd(key,label){tplCapture();tplEdit.fields.push({key,label});renderTplEdit()}
function tplAddCustom(){tplCapture();const v=document.getElementById("tpl_custom").value.trim();
 if(!v)return toast("အကွက် နာမည် ထည့်ပါ");
 tplEdit.fields.push({key:"cf_"+uid(),label:v});renderTplEdit()}
function templateSave(){tplCapture();
 if(!tplEdit.name.trim())return setErr("tpl_name","နာမည် ထည့်ပါ");
 tplEdit.fields=tplEdit.fields.filter(f=>f.label.trim());
 if(!tplEdit.fields.length)return toast("အကွက် အနည်းဆုံး ၁ ခု ထည့်ပါ");
 const list=customTemplates(),i=list.findIndex(t=>t.id===tplEdit.id);
 if(i>=0)list[i]=tplEdit;else list.push(tplEdit);
 registerCustomTemplates();save();toast("Template သိမ်းပြီး");templateManager()}
function templateDelete(id){if(!confirm("Template ဖျက်မလား?"))return;
 db.settings.measureTemplates=customTemplates().filter(t=>t.id!==id);
 delete MEASURE_TEMPLATES["custom_"+id];save();templateManager()}
/* template chips + builder entry inside measurement form */
const _renderMF24=renderMF;
renderMF=function(){registerCustomTemplates();_renderMF24();
 const el=document.getElementById("mfbody");if(!el||!mf2)return;
 const chipBox=el.querySelector(".chiprow");
 if(chipBox&&!el.querySelector(".tplmgr")){
  chipBox.insertAdjacentHTML("afterend",
   `<button type="button" class="btn small ghost tplmgr" style="margin-top:8px" onclick="templateManager()">⚙ Template ဆောက်/ပြင်</button>`)}
 /* custom template selected but not in built-in list: re-render chips incl custom */
 if(mf2.template.startsWith("custom_")&&!chipBox.querySelector(".sel")){
  chipBox.innerHTML=Object.entries(MEASURE_TEMPLATES).map(([k,v])=>
   `<button type="button" class="chip ${mf2.template===k?"sel":""}" onclick="mfSetTemplate('${k}')">${esc(v.label)}</button>`).join("")}};
/* custom field values in history/customer views: MEASURE_FIELDS already extended */

/* ---- notifications ---- */
function notifSeen(){try{return JSON.parse(localStorage.getItem("posNotifSeen")||"[]")}catch(e){return[]}}
function notifList(){
 const t=today(),tm=offsetDate(1),active=activeOrders(),out=[],seen=notifSeen();
 const roleNow=(typeof myRole==="function")?myRole():((typeof sbProfile!=="undefined"&&sbProfile&&sbProfile.role)||"owner");
 const tailor=roleNow==="tailor";
 const push=n=>{const k=n.kind+"|"+(n.orderId||n.view||"")+"|"+n.title;
  if(!out.some(x=>x._k===k))out.push({...n,_k:k})};
 /* sync warning (no money) */
 try{if(typeof sbMeta!=="undefined"&&sbMeta&&(sbMeta.lastError||sbMeta.pending))
  push({kind:"sync",warn:1,icon:IC.warn,title:sbMeta.lastError?"Sync မရပါ":"Sync စောင့်နေတယ်",
   sub:sbMeta.lastError?String(sbMeta.lastError).slice(0,80):"မကြာခင် တက်မယ်",view:"settings",pri:0})}catch(e){}
 active.filter(o=>o.createdAt===t&&!seen.includes(o.id)).forEach(o=>push({kind:"new",icon:IC.plus,title:"အော်ဒါအသစ် — "+custName(o.customerId),
  sub:o.no+" · ယူရက် "+fmtDate(o.deliveryDate),orderId:o.id,pri:1}));
 active.filter(isOverdue).forEach(o=>push({kind:"overdue",warn:1,icon:IC.warn,title:"ရက်ကျော် — "+custName(o.customerId),
  sub:o.no+" · ယူရက် "+fmtDate(o.deliveryDate),orderId:o.id,pri:0}));
 active.filter(o=>o.status==="Ready").forEach(o=>push({kind:"ready",warn:1,icon:IC.warn,title:"လာယူရန် အသင့် — "+custName(o.customerId),
  sub:o.no+" · ယူရက် "+fmtDate(o.deliveryDate),orderId:o.id,pri:1}));
 active.filter(o=>o.deliveryDate===t&&!isOverdue(o)&&o.status!=="Ready").forEach(o=>push({kind:"due",warn:1,icon:IC.warn,title:"ဒီနေ့ ယူရန် — "+custName(o.customerId),
  sub:o.no+" · "+garmentSummary(o),orderId:o.id,pri:1}));
 active.filter(o=>o.deliveryDate===tm).forEach(o=>push({kind:"due",icon:IC.calendar,title:"မနက်ဖြန် ယူရန် — "+custName(o.customerId),
  sub:o.no+" · "+fmtDate(o.deliveryDate),orderId:o.id,pri:2}));
 active.filter(o=>o.fittingDate===t).forEach(o=>push({kind:"fitting",warn:1,icon:IC.warn,title:"ဒီနေ့ Fitting — "+custName(o.customerId),
  sub:o.no,orderId:o.id,pri:1}));
 active.filter(o=>o.fittingDate===tm).forEach(o=>push({kind:"fitting",icon:IC.calendar,title:"မနက်ဖြန် Fitting — "+custName(o.customerId),
  sub:o.no,orderId:o.id,pri:2}));
 (db.fittings||[]).filter(f=>f.status==="booked"&&(f.date===t||f.date===tm)).forEach(f=>{
  if(out.some(n=>n.kind==="fitting"&&n.orderId===f.orderId))return;
  const o=active.find(x=>x.id===f.orderId);
  push({kind:"fitting",warn:f.date===t?1:0,icon:f.date===t?IC.warn:IC.calendar,title:(f.date===t?"ဒီနေ့":"မနက်ဖြန်")+" Fitting — "+custName(f.customerId),
   sub:(o?o.no+" · ":"")+(f.time||""),orderId:f.orderId,pri:f.date===t?1:2})});
 /* customer fabric shortage (work warning, all roles, no money) */
 active.forEach(o=>(o.garments||[]).forEach(g=>{
  if(g.fabricSource==="customer"&&g.custody&&(+g.custody.receivedM||0)<(+g.custody.requiredM||0))
   push({kind:"shortage",warn:1,icon:IC.warn,title:"ပိတ်စ မလောက် — "+custName(o.customerId),
    sub:o.no+" · လို "+fmtFabric((+g.custody.requiredM||0)-(+g.custody.receivedM||0)),orderId:o.id,pri:1})}));
 if(!tailor)active.filter(o=>balOf(o)>0).forEach(o=>
  push({kind:"unpaid",warn:1,icon:IC.warn,title:"ကျန်ငွေ — "+custName(o.customerId),
   sub:o.no+" · "+money(balOf(o))+" · ယူရက် "+fmtDate(o.deliveryDate),orderId:o.id,pri:o.deliveryDate<=tm?1:2}));
 if(!tailor&&typeof lateClosedSales==="function")lateClosedSales().forEach(s=>
  push({kind:"lateclose",warn:1,icon:IC.warn,title:"Z ပိတ်ပြီး နောက်ဝင်အရောင်း — "+s.no,
   sub:fmtDate(s.date)+" · "+money(s.total),view:"reports",pri:1}));
 (db.orders||[]).filter(o=>o.archiveConflict).forEach(o=>
  push({kind:"archconflict",warn:1,icon:IC.warn,title:"Archive conflict — "+o.no,
   sub:"ငွေစာရင်း အရင် — စစ်ပါ",orderId:o.id,pri:1}));
 if(roleNow==="owner")(db.refundRequests||[]).filter(r=>r.status==="pending").forEach(r=>
  push({kind:"refund",warn:1,icon:IC.warn,title:"ငွေပြန်အမ်း တောင်းထား",
   sub:(r.refNo||"")+" · "+money(r.amount||0),view:"reports",pri:1}));
 if(!tailor){
  activeProducts().forEach(p=>p.variants.forEach(v=>{if(v.stock<=2)push({kind:"stock",warn:1,icon:IC.warn,
   title:(v.stock<=0?"ကုန်ပြီ — ":"လက်ကျန်နည်း — ")+p.name,sub:v.size+" / "+v.color+" · ကျန် "+v.stock,view:"products",pri:v.stock<=0?1:2})}));
  activeFabrics().filter(f=>f.meters-(f.reserved||0)<3).forEach(f=>push({kind:"stock",warn:1,icon:IC.warn,
   title:"ပိတ်စ နည်း — "+f.name,sub:"ကျန် "+fmtFabric(f.meters-(f.reserved||0)),view:"products",pri:2}));
 }
 return out.sort((a,b)=>a.pri-b.pri)}
function notifEnabled(){return db.settings&&db.settings.reminders!==false}
function updateBell(){
 const n=notifEnabled()?notifList().length:0;
 document.querySelectorAll(".notifbadge").forEach(b=>{
  if(b.textContent!==String(n))b.textContent=n;
  const d=n?"flex":"none";if(b.style.display!==d)b.style.display=d})}
function ensureBell(){
 const brand=document.querySelector(".mobilebrand");
 if(brand){
  let b=brand.querySelector(".bellbtn");
  if(!b){
   b=document.createElement("button");b.type="button";b.className="accountbtn bellbtn";b.setAttribute("aria-label","အသိပေးချက်");
   b.innerHTML=`<svg class="duo" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" opacity=".20" stroke="none"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></g><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></g></svg><span class="notifbadge"></span>`;
   b.onclick=openNotifications}
  /* stable order: syncdot, bell, headAction/gear/staff */
  const anchor=brand.querySelector("#headAction,.gearbtn,.staffbtn");
  if(anchor&&b.nextElementSibling!==anchor)brand.insertBefore(b,anchor);
  else if(!anchor&&brand.lastElementChild!==b)brand.appendChild(b)}
 updateBell()}
function openNotifications(){
 const list=notifList();
 try{const ids=[...new Set([...notifSeen(),...list.filter(n=>n.kind==="new").map(n=>n.orderId)])].slice(-200);localStorage.setItem("posNotifSeen",JSON.stringify(ids))}catch(e){}
 setTimeout(updateBell,50);
 openModal(`<h2>အသိပေးချက် ${list.length?`(${list.length})`:""}</h2>
 ${list.map(n=>`<button class="grow ${n.warn?"notiwarn":""}" style="width:100%;text-align:left" onclick="${n.orderId?`orderDetail('${n.orderId}')`:`closeModal();go('${n.view}')`}">
  <span class="notiic">${n.icon||IC.check}</span>
  <span class="gmain"><span class="gtitle">${esc(n.title)}</span>
  <span class="gsub"><span>${esc(n.sub)}</span></span></span><span class="chev">${IC.chevR}</span></button>`).join("")
  ||`<div class="empty">မရှိပါ ✓</div>`}
 <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
 <button class="btn ghost" onclick="enableBrowserNotif()">📱 ဖုန်း Notification ဖွင့်မယ်</button>
 <button class="btn ghost" onclick="exportTasks()">📋 Task စာရင်း မျှမယ်</button></div>`)}
async function enableBrowserNotif(){
 if(!("Notification" in window))return toast("ဒီ browser မှာ Notification မရပါ");
 const p=await Notification.requestPermission();
 if(p==="granted"){db.settings.reminders=true;save();toast("Notification ဖွင့်ပြီး ✓");maybeBrowserNotify(true)}
 else toast("Notification ခွင့်မပြုထားပါ — browser setting မှာ ဖွင့်ပါ")}
function maybeBrowserNotify(force){
 if(!notifEnabled()||!("Notification" in window)||Notification.permission!=="granted")return;
 const key="posNotifSent_"+today();
 if(!force&&localStorage.getItem(key))return;
 const list=notifList();if(!list.length)return;
 localStorage.setItem(key,"1");
 try{new Notification("Atelier POS — အသိပေးချက် "+list.length+" ခု",
  {body:list.slice(0,3).map(n=>n.title).join("\n"),icon:"manifest.json"})}catch(e){}}
const _render24=render;
render=function(){try{_render24()}finally{ensureBell()}};
ensureBell(); /* no 1500ms bell race: header is in DOM at script load */
setTimeout(()=>{ensureBell();maybeBrowserNotify()},1500);

/* ---- calendar / tasks ---- */
const icsEsc=s=>String(s??"").replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\n/g,"\\n");
function icsDate(d){return d.replace(/-/g,"")}
function orderEvents(o){
 const ev=[];const cust=custName(o.customerId),g=garmentSummary(o);
 if(o.fittingDate)ev.push({date:o.fittingDate,title:`Fitting — ${cust} (${o.no})`,desc:`${g} · ${STATUS_MM[o.status]||o.status}`});
 if(o.deliveryDate)ev.push({date:o.deliveryDate,title:`ယူရန် — ${cust} (${o.no})`,
  desc:`${g}${balOf(o)>0?" · ကျန်ငွေ "+money(balOf(o)):" · ရှင်းပြီး"}`});
 return ev}
function buildICS(events){
 const stamp=new Date().toISOString().replace(/[-:]/g,"").split(".")[0]+"Z";
 return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Atelier POS//MM//EN","CALSCALE:GREGORIAN",
  ...events.flatMap((e,i)=>["BEGIN:VEVENT","UID:atelier-"+Date.now()+"-"+i+"@atelier-pos.pages.dev",
   "DTSTAMP:"+stamp,"DTSTART;VALUE=DATE:"+icsDate(e.date),
   "DTEND;VALUE=DATE:"+icsDate(offsetDateFrom(e.date,1)),
   "SUMMARY:"+icsEsc(e.title),"DESCRIPTION:"+icsEsc(e.desc||""),
   "BEGIN:VALARM","TRIGGER:-PT9H","ACTION:DISPLAY","DESCRIPTION:"+icsEsc(e.title),"END:VALARM",
   "END:VEVENT"]),
  "END:VCALENDAR"].join("\r\n")}
function offsetDateFrom(d,n){const x=new Date(d+"T00:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)}
function downloadICS(name,events){
 if(!events.length)return toast("ရက် မရှိပါ");
 const blob=new Blob([buildICS(events)],{type:"text/calendar;charset=utf-8"});
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
 toast("Calendar file ရပြီး — ဖွင့်ပြီး ထည့်ပါ")}
function orderICS(id){const o=db.orders.find(x=>x.id===id);if(o)downloadICS(o.no+".ics",orderEvents(o))}
function allICS(){downloadICS("atelier-orders.ics",activeOrders().flatMap(orderEvents))}
function gcalLink(id){const o=db.orders.find(x=>x.id===id);if(!o)return;
 const e=orderEvents(o)[orderEvents(o).length-1];if(!e)return toast("ရက် မရှိပါ");
 const url="https://calendar.google.com/calendar/render?action=TEMPLATE&text="+encodeURIComponent(e.title)
  +"&dates="+icsDate(e.date)+"/"+icsDate(offsetDateFrom(e.date,1))
  +"&details="+encodeURIComponent(e.desc||"");
 window.open(url,"_blank")}
function taskText(){
 const list=notifList();
 return "Atelier POS — လုပ်စရာ ("+fmtDate(today())+")\n"+
  (list.length?list.map(n=>"• "+n.title+" — "+n.sub).join("\n"):"မရှိပါ ✓")}
async function exportTasks(){
 const text=taskText();
 if(navigator.share){try{await navigator.share({title:"Atelier POS Tasks",text});return}catch(e){}}
 try{await navigator.clipboard.writeText(text);toast("Task စာရင်း ကူးပြီး — paste လုပ်ပါ")}
 catch(e){openModal(`<h2>Task စာရင်း</h2><textarea rows="10" style="width:100%">${esc(text)}</textarea>`)}}
/* calendar buttons in order detail */
const _orderDetail24=orderDetail;
orderDetail=function(id){_orderDetail24(id);
 const modal=document.querySelector(".modal");if(!modal||modal.querySelector(".calrow"))return;
 modal.insertAdjacentHTML("beforeend",`<div class="calrow" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
 <button class="btn ghost" onclick="orderICS('${id}')">📅 Calendar (.ics)</button>
 <button class="btn ghost" onclick="gcalLink('${id}')">Google Calendar</button></div>`)};
/* settings rows: templates, notifications, calendar */
const _vSettings24=vSettings;
vSettings=function(){_vSettings24();
 const main=document.getElementById("main");if(!main||main.querySelector(".featgroup"))return;
 const on=notifEnabled();
 main.insertAdjacentHTML("beforeend",`<div class="setgroup featgroup"><h2>Template / အသိပေးချက်</h2>${glist(
  `<button class="setgrow" onclick="templateManager()"><span class="setic">${IC.ruler}</span>
   <span class="slab">ကိုယ်တိုင်း Template</span><span class="sval">${customTemplates().length} ခု</span>
   <span class="chev">${IC.chevR}</span></button>`
 +`<button class="setgrow" onclick="openNotifications()"><span class="setic">🔔</span>
   <span class="slab">အသိပေးချက်</span><span class="sval">${notifList().length} ခု</span>
   <span class="chev">${IC.chevR}</span></button>`
 +`<button class="setgrow" onclick="toggleReminders()"><span class="setic">⏰</span>
   <span class="slab">Reminder</span><span class="sval">${on?"ဖွင့်ထား":"ပိတ်ထား"}</span>
   <span class="chev">${IC.chevR}</span></button>`
 +`<button class="setgrow" onclick="enableBrowserNotif()"><span class="setic">📱</span>
   <span class="slab">ဖုန်း Notification</span><span class="sval">${"Notification" in window?Notification.permission:"—"}</span>
   <span class="chev">${IC.chevR}</span></button>`
 +`<button class="setgrow" onclick="allICS()"><span class="setic">📅</span>
   <span class="slab">Calendar ထည့်ရန် (.ics)</span><span class="sval">အော်ဒါအားလုံး</span>
   <span class="chev">${IC.chevR}</span></button>`
 +`<button class="setgrow" onclick="exportTasks()"><span class="setic">📋</span>
   <span class="slab">Task စာရင်း မျှရန်</span><span class="sval"></span>
   <span class="chev">${IC.chevR}</span></button>`)}</div>`)};
function toggleReminders(){db.settings.reminders=!notifEnabled();save();render();updateBell();
 toast("Reminder "+(db.settings.reminders?"ဖွင့်ပြီး":"ပိတ်ပြီး"))}
