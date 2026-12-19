const C="atelier-pos-v81";
const ASSETS=["./","./index.html","./css/app.css?v=81","./js/icons.js","./js/core.js","./js/orders-helpers.js","./js/app.js","./js/counter.js","./js/home.js","./js/orders.js","./js/customers.js","./js/stock.js","./js/reports.js","./js/sync.js?v=81","./js/staff.js","./js/i18n.js","./js/features.js","./js/qrcode.min.js","./js/fitting.js","./js/p0.js","./js/zreport.js","./js/p0fix.js","./js/archive.js","./manifest.json","./supabase-js.min.js"];
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>clients.claim())));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET"||new URL(e.request.url).origin!==location.origin)return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request)))});

/* v72 sync repair */
