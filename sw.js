const C="atelier-pos-v86";
const ASSETS=["./","./index.html","./css/app.css?v=86","./js/icons.js?v=86","./js/core.js?v=86","./js/orders-helpers.js?v=86","./js/app.js?v=86","./js/counter.js?v=86","./js/home.js?v=86","./js/orders.js?v=86","./js/customers.js?v=86","./js/stock.js?v=86","./js/reports.js?v=86","./js/sync.js?v=86","./js/staff.js?v=86","./js/i18n.js?v=86","./js/features.js?v=86","./js/qrcode.min.js?v=86","./js/fitting.js?v=86","./js/p0.js?v=86","./js/zreport.js?v=86","./js/p0fix.js?v=86","./js/archive.js?v=86","./manifest.json","./supabase-js.min.js?v=86"];
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>clients.claim())));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET"||new URL(e.request.url).origin!==location.origin)return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request)))});

/* v86: all shell assets versioned ?v=86 — bump cache name + every ?v= together */
