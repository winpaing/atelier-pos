vOrders=function(){
 if(orderFilter==="overdue"){ordQuick="overdue";orderFilter="all"}
 const q=searchQ.toLowerCase(),t=today(),active=activeOrders();
 const counts={doing:db.orders.filter(o=>ordSegOf(o)==="doing"&&o.status!=="Cancelled").length,
  pickup:db.orders.filter(o=>o.status==="Ready").length,
  done:db.orders.filter(o=>o.status==="Delivered").length};
 const quicks=[["overdue","ရက်ကျော်",active.filter(isOverdue).length],
  ["due","ယနေ့အပ်ရန်",active.filter(o=>o.deliveryDate===t).length],
  ["fitting","အစမ်းဝတ်ရန်",active.filter(o=>o.fittingDate===t).length]];
 let list=db.orders.filter(o=>{
  if(o.status==="Cancelled"&&!q)return false;
  if(!q&&ordSegOf(o)!==ordSeg)return false;
  if(ordQuick==="overdue"&&!isOverdue(o))return false;
  if(ordQuick==="due"&&o.deliveryDate!==t)return false;
  if(ordQuick==="fitting"&&o.fittingDate!==t)return false;
  return !q||o.no.toLowerCase().includes(q)||custName(o.customerId).toLowerCase().includes(q)
   ||o.garments.some(g=>g.type.toLowerCase().includes(q))});
 list.sort((a,b)=>ordSeg==="done"
  ?(b.deliveryDate||"").localeCompare(a.deliveryDate||"")
  :(a.deliveryDate||"").localeCompare(b.deliveryDate||""));
 const groups=ordSeg==="done"&&!q
  ?[["အပ်ပြီးသား",list,""]]
  :[["ရက်ကျော်ပြီး",list.filter(isOverdue),"red"],
    ["ဒီနေ့",list.filter(o=>!isOverdue(o)&&o.deliveryDate===t),""],
    ["မနက်ဖြန်",list.filter(o=>o.deliveryDate===offsetDate(1)),""],
    ["ဒီအပတ်",list.filter(o=>o.deliveryDate>offsetDate(1)&&o.deliveryDate<=offsetDate(7)),""],
    ["နောက်ပိုင်း",list.filter(o=>o.deliveryDate>offsetDate(7)),""]];
 const body=list.length?groups.filter(g=>g[1].length).map(([title,os,cls])=>
   `<div class="grouphead ${cls}">${title}<span class="cnt">${os.length}</span></div>${glist(os.map(o=>orderRow13(o,false)).join(""))}`).join("")
  :`<div class="empty">${q?"မတွေ့ပါ":"ဒီအမျိုးအစားမှာ အော်ဒါ မရှိပါ"}<br><button class="btn gold" onclick="orderForm()">+ အော်ဒါအသစ်</button></div>`;
 $("#main").innerHTML=pageHead("အော်ဒါ",`လုပ်ဆောင်ဆဲ ${counts.doing} ခု · လာယူရန် ${counts.pickup} ခု`,
  `<button class="btn gold addbtn" onclick="orderForm()">+ အော်ဒါအသစ်</button>`)
 +searchRow("အော်ဒါနံပါတ် / ဖောက်သည် / အထည် ရှာပါ","vOrders")
 +`<div class="seg">${ORD_SEGS.map(([v,label])=>
   `<button class="${ordSeg===v?"sel":""}" onclick="ordSeg='${v}';vOrders()">${label} (${counts[v]})</button>`).join("")}</div>
  <div class="chipbar">${quicks.map(([v,label,n])=>
   `<button class="fchip ${ordQuick===v?"sel":""}" onclick="ordQuick=ordQuick==='${v}'?'':'${v}';vOrders()">${label} <b>${n}</b></button>`).join("")}</div>`
 +body;
};

/* ---------- Customers ---------- */
let custFilter="all";
const custBal=c=>db.orders.filter(o=>o.customerId===c.id&&!["Delivered","Cancelled"].includes(o.status))
 .reduce((a,o)=>a+balOf(o),0);
const custActive=c=>db.orders.filter(o=>o.customerId===c.id&&!["Delivered","Cancelled"].includes(o.status));
