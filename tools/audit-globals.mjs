#!/usr/bin/env node
/* Duplicate-global audit for classic scripts.
   All loaded scripts share one global lexical scope: a duplicate
   top-level const/let/class (or lexical-vs-function collision) is a
   SyntaxError in the browser. Concatenating in index.html load order
   and parsing (not executing) reproduces exactly that check.
   Function/var redeclarations and monkey-patch assignments are legal
   but must stay intentional: counts are pinned below, so a new
   overwrite fails this audit until it is reviewed and documented. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
if ((html.match(/<\/head>/g) || []).length !== 1) throw new Error("duplicate </head>");
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)]
  .map(m => m[1].split("?")[0]).filter(s => !/^https?:/.test(s));
const EXPECTED_ORDER = ["js/icons.js","js/core.js","js/orders-helpers.js","js/app.js",
  "js/counter.js","js/home.js","js/orders.js","js/customers.js","js/stock.js",
  "js/reports.js","supabase-js.min.js","js/sync.js","js/staff.js","js/i18n.js",
  "js/features.js","js/qrcode.min.js","js/fitting.js","js/p0.js","js/zreport.js",
  "js/p0fix.js","js/archive.js"];
if (JSON.stringify(scripts) !== JSON.stringify(EXPECTED_ORDER))
  throw new Error("script load order changed: " + scripts.join(","));

const sources = scripts.map(s => fs.readFileSync(path.join(root, s), "utf8"));
try { new Function(sources.join("\n;\n")); }
catch (e) { throw new Error("duplicate global lexical declaration: " + e.message); }

/* Top-level (column 0) function/var declarations must be unique. */
const decl = new Map();
scripts.forEach((file, i) => {
  if (file.endsWith(".min.js")) return;
  for (const m of sources[i].matchAll(/^(?:function|var)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (decl.has(m[1])) throw new Error(`duplicate function/var ${m[1]}: ${decl.get(m[1])} + ${file}`);
    decl.set(m[1], file);
  }
});

/* Intentional monkey-patch assignments (name -> count). Load order above
   is the contract: later layers wrap/replace earlier ones, capturing the
   previous implementation in a uniquely-named const (_vPOS, _vPOS7, ...).
   Adding an overwrite requires updating this table deliberately. */
const PATCHES = {save:1,renderNav:2,vDashboard:3,vPOS:4,checkout:2,showReceipt:2,
  vOrders:4,orderCard:1,saveOrder:1,setStatus:2,addPayment:1,orderDetail:6,
  vReports:5,vSettings:6,exportData:1,adjustStock:1,productForm:2,customerForm:1,
  measureForm:2,measureHistory:1,orderForm:2,renderMF:2,mfSetUnit:1,saveMeasure2:1,renderOW:1,
  owNext:1,owSave:1,cartQty:1,openPaySheet:1,renderPaySheet:1,vCustomers:2,
  customerProfile:1,vProducts:3,render:2,go:1,openModal:1,setLang:1,fmtDate:1,
  money:1,slipModal:1,printOrderSlip:1,setDiscount:1,refundSale:1,doRefundSale:1,
  staffAccount:1};
const seen = {};
scripts.forEach((file, i) => {
  if (file.endsWith(".min.js")) return;
  for (const m of sources[i].matchAll(/^([A-Za-z_$][\w$]*)=(?:async )?function/gm))
    seen[m[1]] = (seen[m[1]] || 0) + 1;
});
for (const [k, v] of Object.entries(seen))
  if (PATCHES[k] !== v) throw new Error(`undocumented overwrite ${k}: ${v} (documented ${PATCHES[k] || 0})`);
for (const k of Object.keys(PATCHES))
  if (!seen[k]) throw new Error(`documented overwrite ${k} no longer exists`);

console.log(`audit-globals OK: ${scripts.length} scripts, 0 duplicate lexical globals, ` +
  `${decl.size} unique function/var, ${Object.keys(seen).length} documented patch targets`);
