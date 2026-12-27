/* Atelier POS — staff roles: UI gating + Settings > ဝန်ထမ်း management.
   Database enforcement lives in staff-invites.sql §7 (RLS + triggers);
   this layer only shows each role its own screens/actions.
   owner: all · cashier: POS/customers/orders/stock-view, no reports/settings
   tailor: orders/customers/measurements, no POS money/reports/settings */
"use strict";
const ROLE_VIEWS={
  owner:["dashboard","pos","orders","customers","products","reports","settings"],
  cashier:["dashboard","pos","orders","customers","products","settings"],
  tailor:["dashboard","orders","customers","settings"]
};
const ROLE_LABEL={owner:"Owner",cashier:"Cashier",tailor:"Tailor"};
const myRole=()=> ((typeof sbProfile!=="undefined"&&sbProfile&&sbProfile.role)||role||"owner");
const canView=v=> (ROLE_VIEWS[myRole()]||ROLE_VIEWS.owner).includes(v);

/* ---------- navigation gating ---------- */
const _goStaff=go;
go=function(v){
  if(!canView(v)){
    toast("ခွင့်မရှိပါ"); v="dashboard";
  }
  _goStaff(v);
};
const _renderStaff=render;
render=function(){
  if(!canView(view))view="dashboard";
  document.body.dataset.role=myRole();
  _renderStaff();
  applyRoleUI();
};
function staffAccount(){
  const profile=(typeof sbProfile!=="undefined"&&sbProfile&&sbProfile.display_name)||"";
  const email=(typeof sbUser!=="undefined"&&sbUser&&sbUser.email)||"";
  const r=myRole();
  openModal(`<h2>အကောင့်</h2>
   <div class="staffacct">
    <span class="avatar staffavatar">${esc((profile||"?").trim()[0]||"?")}</span>
    <div class="staffacctmeta"><b>${esc(profile)}</b>
    <span>${esc(email)}</span>
    <span class="rolepill">${ROLE_LABEL[r]||r}</span></div>
   </div>
   <button class="setgrow" onclick="langPicker()">
    <span class="setic">${IC.globe}</span><span class="slab">ဘာသာစကား</span>
    <span class="sval">${lang==="my"?"မြန်မာ":lang==="th"?"ไทย":"English"}</span><span class="chev">${IC.chevR}</span></button>
   <button class="btn stafflogout" data-keep="1" onclick="closeModal();confirmLogout()">${IC.logout}<span>ထွက်မယ်</span></button>`);
}
/* Header action is rebuilt from the authenticated role on every render:
   exactly one button — Owner gear (Settings) or staff account (logout).
   Rebuilding (not toggling legacy buttons) kills stale inline styles,
   cached CSS display rules and account-switch leftovers. */
function renderHeaderAction(){
  const brand=document.querySelector(".mobilebrand");if(!brand)return;
  const r=myRole();
  document.body.dataset.role=r;
  const existing=document.getElementById("headAction");
  if(existing&&existing.dataset.role===r){
    if(brand.lastElementChild!==existing)brand.appendChild(existing);
    if(typeof ensureBell==="function")ensureBell();
    return}
  brand.querySelectorAll(".gearbtn,.staffbtn,#headAction").forEach(b=>b.remove());
  const b=document.createElement("button");
  b.id="headAction";b.type="button";b.dataset.role=r;
  b.className="accountbtn "+(r==="owner"?"gearbtn":"staffbtn");
  b.setAttribute("aria-label",r==="owner"?"ဆက်တင်":"အကောင့်");
  b.title=r==="owner"?"ဆက်တင်":"အကောင့်";
  b.innerHTML=(r==="owner"?(IC.settings||ICONS.settings):IC.user)||IC.check;
  b.onclick=r==="owner"?()=>go("settings"):()=>staffAccount();
  b.style.cssText="display:inline-flex!important;order:5;margin-left:0;flex:0 0 44px;width:44px;height:44px;overflow:hidden;align-items:center;justify-content:center";
  brand.appendChild(b);
  if(typeof ensureBell==="function")ensureBell();
}
function applyRoleUI(){
  const r=myRole();
  document.body.dataset.role=r;
  renderHeaderAction();
  /* nav: only this role's tabs */
  $$("#nav .navbtn").forEach(b=>{
    const m=/go\('(\w+)'\)/.exec(b.getAttribute("onclick")||"");
    if(m)b.style.display=(!canView(m[1])||(m[1]==="settings"&&r!=="owner"))?"none":"";
  });
  const nb=document.getElementById("neworderbtn");
  if(nb)nb.style.display=(r==="tailor")?"none":"";
  if(r==="tailor"){
    /* SAFETY NET ONLY (v86): home.js now excludes tailor money/buttons at
       render time (orderRow13, summary, quick actions, new-order button),
       so this post-render scrub should normally find nothing on Home.
       It remains for screens not yet render-gated (orders/customers/etc).
       Do not rely on it as the primary control — gate at render instead.
       no money anywhere: sales strip, sell button, balances, owe box */
    $$(".salesstrip,.owebox,.totalrow").forEach(el=>el.remove());
    $$("button").forEach(b=>{
      const oc=b.getAttribute("onclick")||"";
      if(oc.includes("go('pos')")||oc.includes("orderForm"))b.remove();
    });
    $$(".gamt,.lamt").forEach(el=>el.remove());
    $$(".gmeta,.lmeta").forEach(el=>{
      if(/ကျန်ငွေ|ရှင်းပြီး/.test(el.textContent))el.remove();
    });
    $$(".fchip").forEach(el=>{
      if(/ကျန်ငွေရှိ/.test(el.textContent))el.remove();
    });
  }
  if(r==="cashier"){
    $$("button").forEach(b=>{
      const oc=b.getAttribute("onclick")||"";
      if(b.classList.contains("salesstrip"))b.removeAttribute("onclick");
      else if(oc.includes("go('reports')"))b.remove();
    });
  }
  if(r!=="owner"){
    /* stock/product creation + shop settings are owner-only */
    $$("button").forEach(b=>{
      const oc=b.getAttribute("onclick")||"";
      if(/productForm|fabricForm|shopEditForm|exportData|importData|clearLocalData|auditList/.test(oc)
         &&view!=="settings")b.remove();
    });
  }
}
/* scrub money from modals too (order detail / customer profile).
   Safety net only — see applyRoleUI note; render-time gating preferred. */
function scrubMoneyModal(){
  if(myRole()==="tailor"){
    const m=document.querySelector(".modal"); if(!m)return;
    m.querySelectorAll(".owebox,.totalrow,.fabriccharge").forEach(el=>el.remove());
    m.querySelectorAll("form").forEach(f=>{
      if((f.getAttribute("onsubmit")||"").includes("addPayment"))f.remove();
    });
    const w=document.createTreeWalker(m,NodeFilter.SHOW_TEXT);
    const nodes=[];while(w.nextNode())nodes.push(w.currentNode);
    nodes.forEach(n=>{if(/฿|Ks/.test(n.nodeValue))
      n.nodeValue=n.nodeValue.replace(/\s*—?\s*(฿|Ks)\s?[\d,]+(\.\d+)?/g,"")});
    m.querySelectorAll("button").forEach(b=>{
      if((b.getAttribute("onclick")||"").includes("orderForm"))b.remove();
    });
  }
}
const _openModalStaff=openModal;
openModal=function(html){_openModalStaff(html);scrubMoneyModal()};
/* wrappers append money sections after openModal: scrub again */
if(typeof orderDetail==="function"){const _od=orderDetail;
  orderDetail=function(id){_od(id);scrubMoneyModal()}}
if(typeof customerProfile==="function"){const _cp=customerProfile;
  customerProfile=function(id){_cp(id);scrubMoneyModal()}}

/* ---------- Settings > ဝန်ထမ်း (owner only) ---------- */
let staffCache=null,staffErr="";
const roleSelect=(cur,onchange,disabled="")=>
 `<select class="rolesel" ${disabled} onchange="${onchange}">
   ${["owner","cashier","tailor"].map(r=>
     `<option value="${r}" ${r===cur?"selected":""}>${ROLE_LABEL[r]}</option>`).join("")}
  </select>`;
async function loadStaff(){
  staffErr="";
  if(typeof sb==="undefined"||!sb||!sbProfile){staffCache=null;return}
  try{
    const [p,i]=await Promise.all([
      sb.from("pos_staff_profiles").select("*")
        .eq("shop_id",sbProfile.shop_id).eq("is_active",true).order("created_at"),
      sb.from("pos_staff_invites").select("*")
        .eq("shop_id",sbProfile.shop_id).eq("status","pending").order("created_at")]);
    if(p.error)throw p.error;
    if(i.error)throw i.error;
    staffCache={profiles:p.data||[],invites:i.data||[]};
  }catch(e){staffCache=null;staffErr=e.message||String(e)}
  if(view==="settings")render();
}
function staffSection(){
  if(myRole()!=="owner")return "";
  let body;
  if(staffErr){
    body=`<div class="grow"><span class="gmain">
      <span class="gtitle">Staff SQL run ရမယ်</span>
      <span class="gsub"><span>Supabase SQL Editor မှာ staff-invites.sql တစ်ကြိမ် run ပါ · ${esc(staffErr)}</span></span>
      </span></div>`;
  }else if(!staffCache){
    body=`<div class="grow"><span class="gmain"><span class="gsub"><span>…</span></span></span></div>`;
  }else{
    const me=sbProfile&&sbProfile.id;
    body=staffCache.profiles.map(p=>`<div class="grow">
      <span class="avatar">${esc((p.display_name||"?").trim()[0]||"?")}</span>
      <span class="gmain"><span class="gtitle">${esc(p.display_name)}${p.id===me?" (သင်)":""}</span>
      <span class="gsub"><span>${esc(p.email||"")}</span></span></span>
      ${roleSelect(p.role,`staffSetRole('${p.id}',this.value)`,p.id===me?"disabled":"")}
      ${p.id===me?"":`<button class="iconact danger" aria-label="ဖယ်မယ်" onclick="staffRemove('${p.id}','${esc(p.display_name)}')">${IC.trash}</button>`}
     </div>`).join("")
    +staffCache.invites.map(i=>`<div class="grow">
      <span class="avatar">✉</span>
      <span class="gmain"><span class="gtitle">${esc(i.display_name||i.email)}</span>
      <span class="gsub"><span>${esc(i.email)} · ဖိတ်ထားဆဲ</span></span></span>
      ${roleSelect(i.role,`staffInviteRole('${i.id}',this.value)`)}
      <button class="iconact danger" aria-label="ဖိတ်စာ ဖျက်" onclick="staffInviteCancel('${i.id}')">${IC.x}</button>
     </div>`).join("");
    if(!body)body=`<div class="grow"><span class="gmain"><span class="gsub"><span>မရှိပါ</span></span></span></div>`;
  }
  return `<div class="setgroup staffgroup"><h2>ဝန်ထမ်း</h2>${glist(body)}
   <form class="staffadd" onsubmit="return staffAdd(event)">
    <input type="email" name="email" placeholder="Email" aria-label="Email" required inputmode="email" autocomplete="off">
    <input type="text" name="name" placeholder="နာမည်" aria-label="နာမည်" autocomplete="off">
    ${roleSelect("cashier","")}
    <button class="btn gold">ဖိတ်မယ်</button>
   </form></div>`;
}
const _vSettingsStaff=vSettings;
vSettings=function(){
  if(myRole()!=="owner"){ /* limited: account/language/sign-out only */
    const profile=(sbProfile&&sbProfile.display_name)||"";
    const email=(window.sbUser&&sbUser.email)||"";
    const row=(ic,label,val,onclick,cls="")=>`<button class="setgrow ${cls}" onclick="${onclick}">
     <span class="setic">${ic}</span><span class="slab">${label}</span>
     ${val?`<span class="sval">${val}</span>`:""}<span class="chev">${IC.chevR}</span></button>`;
    $("#main").innerHTML=pageHead("ဆက်တင်","")+`
     <div class="setgroup"><h2>Account</h2>${glist(
       row(IC.user,esc(profile),esc(email)+" · "+ROLE_LABEL[myRole()],"window.sbAccount&&sbAccount()")
      +row(IC.globe,"ဘာသာစကား",lang==="my"?"မြန်မာ":lang==="th"?"ไทย":"English","langPicker()")
      +row(IC.logout,"ထွက်မယ်","","window.sbSignOut&&sbSignOut()","danger"))}</div>`;
    return;
  }
  _vSettingsStaff();
  const main=$("#main"); if(!main)return;
  main.insertAdjacentHTML("beforeend",staffSection());
  if(!staffCache&&!staffErr)loadStaff();
};
async function staffAdd(e){
  e.preventDefault();
  const f=new FormData(e.target);
  const email=String(f.get("email")||"").trim().toLowerCase();
  const name=String(f.get("name")||"").trim();
  const sel=e.target.querySelector(".rolesel");
  const r=sel?sel.value:"cashier";
  if(!email)return false;
  if(staffCache&&staffCache.profiles.some(p=>(p.email||"").toLowerCase()===email))
    return toast("ဒီ email က ဝန်ထမ်း ဖြစ်ပြီးသား"),false;
  const {error}=await sb.from("pos_staff_invites").insert({
    shop_id:sbProfile.shop_id,email,display_name:name||null,role:r,
    invited_by:sbProfile.id});
  if(error){toast("ဖိတ်မရပါ: "+error.message);return false}
  audit("STAFF_INVITE",email+" "+r);save();
  toast("ဖိတ်ပြီး — ဒီ email နဲ့ sign in ဝင်ရင် ဆိုင်ထဲ ရောက်မယ်");
  staffCache=null;loadStaff();
  return false;
}
async function staffSetRole(id,r){
  const {error}=await sb.rpc("pos_staff_set_role",{p_staff_id:id,p_role:r});
  if(error){toast("မရပါ: "+error.message);staffCache=null;loadStaff();return}
  audit("STAFF_ROLE",id+" → "+r);save();toast("Role ပြောင်းပြီး");
  staffCache=null;loadStaff();
}
async function staffRemove(id,name){
  if(!confirm(name+" ကို ဖယ်မလား? Sign in ဝင်လို့ မရတော့ဘူး။"))return;
  const {error}=await sb.rpc("pos_staff_remove",{p_staff_id:id});
  if(error){toast("မရပါ: "+error.message);return}
  audit("STAFF_REMOVE",name);save();toast("ဖယ်ပြီး");
  staffCache=null;loadStaff();
}
async function staffInviteRole(id,r){
  const {error}=await sb.from("pos_staff_invites").update({role:r}).eq("id",id);
  if(error)toast("မရပါ: "+error.message);
  staffCache=null;loadStaff();
}
async function staffInviteCancel(id){
  const {error}=await sb.from("pos_staff_invites")
    .update({status:"cancelled"}).eq("id",id);
  if(error){toast("မရပါ: "+error.message);return}
  toast("ဖိတ်စာ ဖျက်ပြီး");staffCache=null;loadStaff();
}
