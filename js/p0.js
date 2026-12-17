/* v43 P0: PromptPay EMVCo QR, workshop job ticket, barcode labels */
/* --- PromptPay EMVCo payload --- */
function ppCrc(str){let crc=0xFFFF;for(let i=0;i<str.length;i++){crc^=str.charCodeAt(i)<<8;
 for(let j=0;j<8;j++)crc=(crc&0x8000)?((crc<<1)^0x1021):(crc<<1);crc&=0xFFFF}
 return crc.toString(16).toUpperCase().padStart(4,"0")}
function ppPayload(id,amount){
 const digits=String(id||"").replace(/\D/g,"");let sub=null;
 if(/^0\d{9}$/.test(digits))sub="01"+"13"+"0066"+digits.slice(1);       /* mobile */
 else if(/^\d{13}$/.test(digits))sub="02"+"13"+digits;                  /* national/tax id */
 else if(/^\d{15}$/.test(digits))sub="03"+"15"+digits;                  /* e-wallet */
 else return null;
 const merchant="0016A000000677010111"+sub;
 const amt=Number(amount)>0?Number(amount).toFixed(2):null;
 let p="000201"+"0102"+(amt?"12":"11")+"29"+String(merchant.length).padStart(2,"0")+merchant
  +"5303764"+(amt?"54"+String(amt.length).padStart(2,"0")+amt:"")+"5802TH"+"6304";
 return p+ppCrc(p)}
function promptPayQrHtml(amount){
 const id=db.settings.promptpayId||"",payload=ppPayload(id,amount);
 if(!payload)return `<div class="qrbox">PromptPay ID: <b>${esc(id||"Settings မှာ ထည့်ပါ")}</b><br>ဖုန်း ၁၀ လုံး / ID ၁၃ လုံး ထည့်ရင် QR ပေါ်မယ် · ငွေဝင်တာ ဘဏ် app မှာ စစ်ပြီးမှ အတည်ပြုပါ</div>`;
 return `<div class="ppqr"><div style="font-weight:800">PromptPay</div>${qrSvg(payload,190)}
 <div class="ppamt">${money(amount)}</div><div class="sub">${esc(id)}</div>
 <div class="sub">Scan ဖတ်ပြီး လွှဲပါ · ငွေဝင်တာ စစ်ပြီးမှ အတည်ပြုပါ</div></div>`}
/* --- Workshop job ticket (no prices) --- */
function jobTicket(id){const o=db.orders.find(x=>x.id===id);if(!o)return;
 const snap=o.snapshot||{},cust=db.customers.find(c=>c.id===o.customerId)||{};
 const a5=slipFmt==="a5";
 const html=`<div class="slip ${a5?"slip-a5":"slip-80"}">
 <div class="slip-shop">${esc(db.settings.shopName||"Atelier")}</div>
 <div class="slip-title">JOB TICKET · အလုပ်ကတ်</div>
 <div class="slip-banner deposit">${esc(STATUS_MM[o.status]||o.status)}</div>
 <div class="slip-meta"><span>နံပါတ် <b>${esc(o.no)}</b></span><span>${fmtDate(today())}</span></div>
 <div class="slip-meta"><span>Customer</span><span><b>${esc(custName(o.customerId))}</b> ${esc(cust.phone||"")}</span></div>
 <div class="slip-meta"><span>Fitting</span><span><b>${fmtDate(o.fittingDate)}</b></span></div>
 <div class="slip-meta"><span>လာယူရက်</span><span><b>${fmtDate(o.deliveryDate)}</b></span></div>
 <div class="slip-lines">${o.garments.map(g=>`<div class="slip-line"><span><b>${esc(g.type)}</b><br>
  <small>လည်ပင်း ${esc(g.spec?.neckline||"-")} · လက် ${esc(g.spec?.sleeve||"-")} · ကော်လာ ${esc(g.spec?.collar||"-")} · အတွင်းခံ ${esc(g.spec?.lining||"-")} · အိတ်ကပ် ${esc(g.spec?.pockets||"-")} · ${esc(g.spec?.closure||"-")}<br>
  ပိတ်စ ${g.fabricSource==="shop"?"ဆိုင်ပိတ်စ":"Customer ပိတ်စ"}${g.spec?.note?" · "+esc(g.spec.note):""}</small></span></div>`).join("")}</div>
 <div class="slip-line"><span><b>ကိုယ်တိုင်း (လက်မ)</b><br>${MEASURE_FIELDS.filter(([k])=>snap[k]).map(([k,t])=>`${t} ${snap[k]}"`).join(" · ")||"မရှိပါ"}</span></div>
 ${(o.alterations||[]).length?`<div class="slip-line"><span><b>Alteration</b><br>${o.alterations.map(a=>esc(fmtDate(a.date))+" — "+esc(a.note)).join("<br>")}</span></div>`:""}
 <div class="slip-qrbox">${qrSvg(o.no,a5?110:84)}<div class="slip-sub">${esc(o.no)}</div></div></div>`;
 _slipRerender=()=>jobTicket(id);slipModal("Job Ticket "+o.no,html,"job")}
/* --- Code39 barcode label 60x40mm --- */
const C39={"0":"nnnwwnwnn","1":"wnnwnnnnw","2":"nnwwnnnnw","3":"wnwwnnnnn","4":"nnnwwnnnw","5":"wnnwwnnnn",
"6":"nnwwwnnnn","7":"nnnwnnwnw","8":"wnnwnnwnn","9":"nnwwnnwnn","A":"wnnnnwnnw","B":"nnwnnwnnw","C":"wnwnnwnnn",
"D":"nnnnwwnnw","E":"wnnnwwnnn","F":"nnwnwwnnn","G":"nnnnnwwnw","H":"wnnnnwwnn","I":"nnwnnwwnn","J":"nnnnwwwnn",
"K":"wnnnnnnww","L":"nnwnnnnww","M":"wnwnnnnwn","N":"nnnnwnnww","O":"wnnnwnnwn","P":"nnwnwnnwn","Q":"nnnnnnwww",
"R":"wnnnnnwwn","S":"nnwnnnwwn","T":"nnnnwnwwn","U":"wwnnnnnnw","V":"nwwnnnnnw","W":"wwwnnnnnn","X":"nwnnwnnnw",
"Y":"wwnnwnnnn","Z":"nwwnwnnnn","-":"nwnnnnwnw",".":"wwnnnnwnn"," ":"nwwnnnwnn","*":"nwnnwnwnn","/":"nwnwnwnnn","+":"nwnnnwnwn","%":"nnnwnwnwn"};
function code39Svg(text,h){const t="*"+String(text).toUpperCase().replace(/[^0-9A-Z\-.\/+% ]/g,"-")+"*";
 let x=0,rects="";for(const ch of t){const pat=C39[ch]||C39["-"];
  for(let i=0;i<9;i++){const w=pat[i]==="w"?3:1;if(i%2===0)rects+=`<rect x="${x}" y="0" width="${w}" height="${h}"/>`;x+=w}x+=1}
 return `<svg width="100%" height="${h}" viewBox="0 0 ${x} ${h}" preserveAspectRatio="none" fill="#111">${rects}</svg>`}
function barcodeLabels(pid){const p=db.products.find(x=>x.id===pid);if(!p)return;
 openModal(`<h2>Barcode Label · ${esc(p.name)}</h2>
 ${p.variants.map(v=>`<div class="blabel"><div class="bname">${esc(p.name)}</div>
  <div>${esc(v.size)} / ${esc(v.color)}</div><div class="bprice">${money(varPrice(p,v))}</div>
  ${code39Svg((p.sku||p.id)+"-"+v.size,42)}<div style="font-size:12px;letter-spacing:1px">${esc((p.sku||"")+"-"+v.size)}</div></div>`).join("")}
 <div style="display:flex;gap:8px"><button class="btn ghost" style="flex:1" onclick="window.print()">Print 60×40</button>
 <button class="btn gold" style="flex:1" onclick="closeModal()">ပြီးပြီ</button></div>`)}
/* --- entry points --- */
const _od43=orderDetail;
orderDetail=function(id){_od43(id);
 const m=document.querySelector(".modal .mbody")||document.querySelector(".modal");
 if(m&&!m.querySelector(".p0btns")){const d=document.createElement("div");
  d.className="p0btns";d.style.cssText="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap";
  d.innerHTML=`<button class="btn ghost" style="flex:1" onclick="jobTicket('${id}')">Job Ticket</button>
   <button class="btn ghost" style="flex:1" onclick="printOrderSlip('${id}')">Pickup Slip</button>`;
  m.appendChild(d)}};
const _pf43=productForm;
productForm=function(id){_pf43(id);if(!id)return;
 const m=document.querySelector(".modal .mbody")||document.querySelector(".modal");
 if(m&&!m.querySelector(".p0label")){const b=document.createElement("button");
  b.className="btn ghost p0label";b.style.cssText="width:100%;margin-top:8px";b.textContent="Barcode Label";
  b.onclick=()=>barcodeLabels(id);m.appendChild(b)}};
