# Fashion Studio POS — Supabase Activation Guide

> App: https://winpaing.pages.dev/pos-fashion/
> Schema file: `supabase-schema.sql` · Bootstrap RPC: `bootstrap-rpc.sql`
> Sync layer: `supabase-sync.js` (local-first, demo mode when signed out)
>
> **အခြေအနေ / Status (2026-12-17):** Supabase project **fashion-pos**
> (ref `tvmfszkhdcgvqlbwptuk`, https://tvmfszkhdcgvqlbwptuk.supabase.co)
> ဖွင့်ပြီးပြီ၊ schema run ပြီးပြီ (table ၁၇ ခု, RLS + policy ၆၂ ခု)။
> App ထဲမှာ publishable key ထည့်ပြီးပြီ (public key — RLS က ကာကွယ်တယ်)။
>
> **ကျန်တဲ့ အဆင့် ၂ ခုပဲ:**
> 1. Dashboard → SQL Editor မှာ `bootstrap-rpc.sql` ကို **တစ်ကြိမ်** run ပါ
>    (ပထမဆုံး ဆိုင်+owner ဖန်တီးခွင့်ပေးတဲ့ function)။
> 2. App မှာ **Staff Sign in → Account ဖွင့်မယ်** (owner email+password) →
>    email confirm လုပ်ပြီး sign in ဝင် → **ဆိုင် Setup** နှိပ်ပါ။
>    ပြီးရင် Settings → Cloud Sync မှာ "Local data ကို Cloud တင်မယ်" နဲ့
>    demo seed တင်မလား၊ အလွတ်က စမလား ရွေးပါ။
>
> နောက်ဝန်ထမ်းများ: owner က Supabase Auth မှာ user ဖန်တီးပေးပြီး
> `pos_staff_profiles` မှာ role (tailor/cashier) နဲ့ ထည့်ပေးရမယ်။
> Public sign-up ကို owner account ဖွင့်ပြီးရင် ပိတ်ထားသင့်တယ်။
>
> Sync ဖြစ်တာ: products/variants, fabrics, customers, measurements,
> orders/garments, sales/items, payments, refunds, stock moves,
> cash sessions, audit log။ Garment photo (data URL) တွေကတော့
> device ထဲမှာပဲ ကျန်သေးတယ် — Storage upload က နောက်အဆင့်။
> Offline မှာ queue စောင့်ပြီး internet ပြန်ရရင် အလိုအလျောက် sync လုပ်တယ်။

---

## ၀။ အရင်ဆုံး သဘောတူရမယ့်အချက်များ / Decisions to approve first

| # | ဆုံးဖြတ်ချက် / Decision | အကြံပြုချက် / Recommendation |
|---|---|---|
| 1 | Supabase project အသစ် သပ်သပ်ဖွင့်မလား | **ဖွင့်ပါ — Kanji project နဲ့ လုံးဝ မရောပါနဲ့။** POS data (customer ကိုယ်တိုင်း၊ ဓာတ်ပုံ၊ ငွေစာရင်း) က Kanji app data နဲ့ သပ်သပ် ခွဲထားရမယ်။ Create a **separate** project; never reuse the kanji-mastery project. |
| 2 | Project region | ဆိုင်က ထိုင်းမှာဆိုရင် အနီးဆုံး region (ဥပမာ Singapore) ရွေးပါ — latency နည်း၊ data တည်နေရာ ရှင်းတယ်။ Pick the region closest to the shop (e.g. Singapore for Thailand). |
| 3 | Free tier နဲ့ စမလား၊ paid လား | စမ်းသပ်ကာလ free ရတယ်၊ ဒါပေမယ့် **ဆိုင်အစစ် data ဝင်လာရင် paid tier budget ထည့်ပါ** (backup/PITR အပိုင်းကြည့်)။ Free tier က production အာမခံချက် မဟုတ်ဘူး။ |
| 4 | ဘယ်သူတွေ login ဝင်မလဲ | Owner / Tailor / Cashier တစ်ယောက်ချင်း **ကိုယ်ပိုင် email + password**။ Demo PIN (1111/2222/3333) ကို real credential အဖြစ် မသုံးရ။ |
| 5 | Customer data စထည့်မယ့်အချိန် | PDPA consent လုပ်ထုံး (အပိုင်း ၇) သဘောတူပြီးမှ အစစ် customer data ထည့်ပါ။ အရင်ဆုံး demo data နဲ့ပဲ စမ်းပါ။ |

---

## ၁။ Supabase project အသစ် ဖွင့်ခြင်း / Create the project

1. Supabase dashboard မှာ **New project** ဖွင့်ပါ — နာမည်ကို ရှင်းရှင်းပေးပါ၊
   ဥပမာ `pos-fashion` (Kanji project နဲ့ မမှားအောင်)။
2. Database password ကို **password manager / secure vault ထဲမှာပဲ** သိမ်းပါ —
   chat ထဲ၊ code ထဲ၊ ဒီ doc ထဲ မရေးရ။
3. Region ရွေးပါ (အပိုင်း ၀ #2)။ Project ဖန်တီးပြီးရင် ခဏ စောင့်ပါ။
4. **Authentication → Providers / Settings** မှာ:
   - Email provider ဖွင့်ထားပါ။
   - **Public sign-up ပိတ်ပါ** (Allow new users to sign up = OFF) — ဝန်ထမ်းတွေကို
     owner ကပဲ ဖန်တီးပေးမယ်၊ အပြင်လူ ကိုယ့်ဘာသာ account ဖွင့်လို့မရအောင်။
   - Email confirmation ကို ဆိုင်သုံးပုံအလိုက် ဆုံးဖြတ်ပါ (owner က တိုက်ရိုက်
     ဖန်တီးပေးရင် confirm လုပ်ပြီးသား အဖြစ် ထားလို့ရတယ်)။

> ⚠️ Project URL နဲ့ anon/publishable key က app ထဲ ထည့်ဖို့ ဖြစ်တယ် (RLS က
> ကာကွယ်ထားလို့ browser မှာ ပေါ်နေတာ အန္တရာယ်မဟုတ်)။ ဒါပေမယ့်
> **service_role key က လုံးဝ လျှို့ဝှက်ချက်** — app/code/chat ထဲ ဘယ်တော့မှ
> မထည့်ရ၊ RLS ကို ကျော်ပြီး data အကုန် ဖတ်/ဖျက်လို့ရတယ်။
> The anon key is safe in the app **only because RLS is on**.
> The service_role key bypasses RLS — never ship it to the browser.

## ၂။ Schema SQL ပြေးခြင်း / Run the schema

1. Dashboard → **SQL Editor** → New query။
2. `supabase-schema.sql` ဖိုင်တစ်ခုလုံးကို copy ကူးထည့်ပြီး **Run** နှိပ်ပါ။
   - Table ၁၇ ခု (`pos_shops` … `pos_audit_log`)၊ RLS policy အားလုံး၊
     private storage bucket ၂ ခု (`pos-garment-photos`,
     `pos-payment-slips`) တစ်ခါတည်း ဖန်တီးပေးတယ်။
   - ဖိုင်က idempotent-ish ဖြစ်လို့ မှားပြီး နှစ်ခါပြေးမိရင်လည်း policy/
     function တွေ ပျက်မသွားဘူး (ရှိပြီးသား table column တွေတော့
     မပြောင်းပေးဘူး — အဲဒါအတွက် migration သပ်သပ်လိုတယ်)။
3. Storage section မှာ error တက်ရင်: Dashboard → **Storage** မှာ bucket
   ၂ ခုကို **Private** အဖြစ် အရင်ဖန်တီးပြီး schema ရဲ့ အပိုင်း ၁၀ ကိုပဲ
   ပြန်ပြေးပါ။
4. စစ်ဆေးရန် — schema ဖိုင်အောက်ဆုံးက verification query ၃ ခု ပြေးပါ။
   မျှော်လင့်ရလဒ်: table ၁၇ ခု၊ `rowsecurity = true` အကုန်၊
   bucket ၂ ခု `public = false`။

## ၃။ ဝန်ထမ်း Auth user များ ဖန်တီးခြင်း / Create staff auth users

1. Dashboard → **Authentication → Users → Add user** နဲ့ တစ်ယောက်ချင်း
   ဖန်တီးပါ: Owner, Tailor, Cashier (လူအစစ်ရှိသလောက်)။
2. တစ်ယောက်ချင်း **ကိုယ်ပိုင် email + ခိုင်မာတဲ့ password** သုံးပါ။
   Password ကို သက်ဆိုင်သူကိုယ်တိုင် သတ်မှတ်/ပြောင်းခိုင်းပါ — chat ထဲကနေ
   မပို့ရ၊ မမျှဝေရ။
3. User တစ်ယောက်ချင်းရဲ့ **User UID** (UUID) ကို မှတ်ထားပါ — နောက်အဆင့်မှာ
   လိုတယ်။ UID က လျှို့ဝှက်ချက်မဟုတ်ပေမယ့် public မှာလည်း မတင်ပါနဲ့။

## ၄။ ဆိုင် + ဝန်ထမ်း profile ထည့်ခြင်း / Insert shop + staff profiles

SQL Editor မှာ အောက်က template ကို **တန်ဖိုးအစစ်တွေ အစားထိုးပြီး**
ပြေးပါ (schema ဖိုင်အောက်ဆုံးမှာလည်း ဒီ template ပါတယ်)။
ဒီအဆင့်က SQL Editor ကနေ ပြေးမှ ရတယ် — app ထဲက login ဝင်ရုံနဲ့
ပထမဆုံး shop/owner ကို ဖန်တီးလို့မရအောင် တမင် ပိတ်ထားတယ်။

```sql
insert into public.pos_shops (name, slug, promptpay_id, promptpay_name)
values ('<SHOP NAME>', '<shop-slug>', '<PROMPTPAY ID>', '<RECEIVER NAME>')
returning id;  -- ဒီ shop id ကို copy ယူပြီး အောက်မှာ သုံးပါ

insert into public.pos_staff_profiles
  (shop_id, auth_user_id, display_name, role, discount_limit_percent)
values
  ('<SHOP UUID>', '<OWNER AUTH USER UUID>',   '<Owner name>',   'owner',   100),
  ('<SHOP UUID>', '<TAILOR AUTH USER UUID>',  '<Tailor name>',  'tailor',  0),
  ('<SHOP UUID>', '<CASHIER AUTH USER UUID>', '<Cashier name>', 'cashier', 5);
```

- `role` က `owner` / `tailor` / `cashier` သုံးမျိုးပဲ ရတယ်။
- `discount_limit_percent` — cashier discount အများဆုံး % (ဥပမာ 5)။
- PromptPay ID က ဘောင်ချာမှာ QR ပြဖို့ receiving ID ပဲ၊ လျှို့ဝှက်ချက်
  မဟုတ်ဘူး — ဒါပေမယ့် မှန်ကန်တဲ့ ဆိုင်အကောင့် ဖြစ်ဖို့ နှစ်ခါ စစ်ပါ
  (ငွေ တကယ်ဝင်တာ bank app မှာ စစ်ပြီးမှ payment ကို verified မှတ်ရမယ်၊
  slip screenshot က အတု ဖြစ်နိုင်တယ်)။

## ၅။ App မှာ URL / anon key ထည့်ခြင်း / Connect the app

> ⚠️ လက်ရှိ app က localStorage demo ပဲ ရှိသေးတယ် — Supabase ချိတ်တဲ့
> code ကို သပ်သပ် ရေးပြီး စမ်းပြီးမှ ဒီအဆင့် လုပ်ရမယ်။ Key ထည့်ရုံနဲ့
> cloud sync ဖြစ်မလာဘူး။ The current app is local-only; the Supabase
> data layer still has to be built and tested before this step.

Code အဆင်သင့်ဖြစ်ရင်:

1. Dashboard → **Settings → API** က **Project URL** နဲ့
   **anon / publishable key** ကို ယူပါ။
2. App settings ထဲ ထည့်ပါ (ဆိုင်တစ်ဆိုင်ချင်း setting အဖြစ် — code ထဲ
   hardcode လုပ်ပြီး repo ထဲ commit မလုပ်ပါနဲ့၊ နောက်ဆိုင်တွေ အတွက်လည်း
   ဒီပုံစံပဲ သုံးရမှာ)။
3. **service_role key ကို လုံးဝ မထည့်ပါနဲ့။** App က user login token +
   anon key နဲ့ပဲ အလုပ်လုပ်ရမယ်၊ RLS က ဆိုင်အလိုက် ခွဲပေးတယ်။
4. Login စမ်းပါ: owner အကောင့်နဲ့ ဝင်ပြီး ကိုယ့်ဆိုင်ပဲ မြင်ရလား စစ်ပါ။

## ၆။ RLS စမ်းသပ်ခြင်း / Test RLS before real data

အစစ် customer data မထည့်ခင် အောက်ပါ စမ်းသပ်မှုတွေ **အကုန် အောင်မှ**
ဆက်လုပ်ပါ။ (Demo/test data နဲ့ စမ်းပါ။)

| # | စမ်းသပ်မှု / Test | မျှော်လင့်ရလဒ် / Expected |
|---|---|---|
| 1 | Login မဝင်ဘဲ (anon key သက်သက်နဲ့) `pos_customers` ဖတ်ကြည့် | **0 rows / denied** — ဘာမှ မမြင်ရ |
| 2 | Owner login နဲ့ ကိုယ့်ဆိုင် data ဖတ်/ရေး | ရတယ် |
| 3 | ဒုတိယဆိုင် (test shop) ဖန်တီးပြီး ပထမဆိုင်ဝန်ထမ်းနဲ့ ဒုတိယဆိုင် data ဖတ်ကြည့် | **0 rows** — ဆိုင်ချင်း data မရောရ |
| 4 | Tailor login နဲ့ `pos_payments` / `pos_sales` / `pos_cash_sessions` ဖတ်ကြည့် | **0 rows** — tailor က ငွေစာရင်း မမြင်ရ |
| 5 | Cashier က refund ဖန်တီး → status က `pending` ပဲ ဖြစ်ရမယ်၊ approve လုပ်ကြည့် | ဖန်တီးရတယ်၊ **approve မရရ** (owner ပဲ ရမယ်) |
| 6 | Cashier/tailor က customer/order ဖျက်ကြည့် | **မရရ** — delete က owner ပဲ |
| 7 | `pos_stock_moves` / `pos_audit_log` ကို update/delete လုပ်ကြည့် | **မရရ** — append-only ledger |
| 8 | Garment photo upload ပြီး public URL နဲ့ ဖွင့်ကြည့် / login မဝင်ဘဲ signed URL မပါဘဲ ဖွင့်ကြည့် | **မရရ** — private bucket၊ signed URL (သက်တမ်းတို) နဲ့ပဲ ရမယ် |
| 9 | တူညီတဲ့ `client_txn_id` နဲ့ sale/payment နှစ်ခါ ပို့ကြည့် (offline retry ပုံစံ) | ဒုတိယအကြိမ် **unique error** — နှစ်ထပ် မဖြစ်ရ |
| 10 | တခြားဆိုင် customer_id နဲ့ order ဖန်တီးကြည့် | **foreign key error** — composite FK က တားတယ် |

တစ်ခုခု မအောင်ရင် ရပ်ပြီး policy ကို ပြင်ပါ — အစစ် data မထည့်ပါနဲ့ဦး။

## ၇။ PDPA (ထိုင်း privacy) / PDPA handling

ကိုယ်တိုင်း၊ ဓာတ်ပုံ၊ ဖုန်းနံပါတ်၊ LINE ID တွေက personal data ဖြစ်တယ်။

- **Consent အရင်ယူပါ** — customer အသစ်ဖွင့်တိုင်း ကိုယ်တိုင်း/ဓာတ်ပုံ
  သိမ်းထားဖို့ သဘောတူချက် တောင်းပြီး `pdpa_consent_at` +
  `pdpa_consent_method` မှာ မှတ်ပါ။ သဘောမတူရင် မသိမ်းပါနဲ့။
- **လိုသလောက်ပဲ သိမ်းပါ** — အလုပ်အတွက် မလိုတဲ့ အချက်အလက် မတောင်းရ။
- **မြင်ခွင့် ကန့်သတ်ပါ** — RLS role ခွဲထားပြီးသား (tailor က ငွေမမြင်၊
  အပြင်လူ ဘာမှ မမြင်)။ ဝန်ထမ်းထွက်သွားရင် `is_active = false` လုပ်ပြီး
  Auth user ကိုပါ ပိတ်/ဖျက်ပါ။
- **ဖျက်ပေးဖို့ တောင်းရင်** — customer တောင်းလာရင် နာမည်/ဖုန်း/LINE/
  လိပ်စာ/note ကို scrub လုပ်ပြီး `anonymized_at` မှတ်၊ ကိုယ်တိုင်း +
  ဓာတ်ပုံတွေ ဖျက်ပါ။ စာရင်းကိုင်/အခွန်အတွက် သိမ်းရမယ့် ငွေမှတ်တမ်းကိုတော့
  လူအမည် မပါဘဲ (anonymised) သိမ်းထားလို့ရတယ်။
- **Photo/slip** — private bucket ထဲမှာပဲ ထားပြီး signed URL သက်တမ်းတိုနဲ့
  ပြပါ။ Facebook/LINE ပေါ် customer ဓာတ်ပုံ တင်ချင်ရင် သပ်သပ်
  သဘောတူချက် ထပ်ယူပါ။
- ဒါက ဥပဒေ အကြံပေးချက် မဟုတ်ဘူး — ဆိုင်အစစ် ဖွင့်ချိန်မှာ ထိုင်း PDPA
  လိုအပ်ချက်ကို သက်ဆိုင်ရာ ကျွမ်းကျင်သူနဲ့ အတည်ပြုပါ။

## ၈။ Backup / PITR / Backup and recovery

- **Free tier** — အလိုအလျောက် backup/PITR အာမခံချက် မရှိသလောက်
  သဘောထားပါ။ Plan အတိုင်း **နေ့စဉ် export** (database + photo) ကို
  ဆိုင်ရှင် သိမ်းတဲ့နေရာ (ဥပမာ Google Drive) ကို ပို့တဲ့ လုပ်ထုံး ထားပါ။
  App ထဲက JSON backup export က အဲဒီအတွက် အစပဲ ဖြစ်တယ်။
- **Paid tier** — ဆိုင်အစစ် data ဝင်လာရင် daily backup + Point-in-Time
  Recovery (PITR) ပါတဲ့ plan ကို budget ထဲ ထည့်ပါ။ လက်ရှိ ဈေးနှုန်း/
  retention ကို Supabase pricing page မှာ activation မလုပ်ခင် ပြန်စစ်ပါ
  (ဒီ doc ရေးချိန်က ဈေးကို အတည်မယူပါနဲ့)။
- **Restore စမ်းပါ** — backup ရှိရုံ မလုံလောက်ဘူး။ Test project တစ်ခုမှာ
  export ကို ပြန်တင်ကြည့်ပြီး data ပြန်ရတာ သေချာမှ backup ကို ယုံပါ။
  သုံးလတစ်ခါလောက် ပြန်စမ်းပါ။
- **Storage photo** — database backup မှာ photo file တွေ မပါဘူး။
  Bucket ထဲက ဖိုင်တွေကို သပ်သပ် copy/export လုပ်တဲ့ လုပ်ထုံး လိုတယ်။

## ၉။ Go-live checklist / နောက်ဆုံး စစ်ဆေးချက်

- [ ] Owner အတည်ပြုချက် ရပြီး (အပိုင်း ၀ ဆုံးဖြတ်ချက် ၅ ခု)
- [ ] သပ်သပ် Supabase project ဖွင့်ပြီး (Kanji project မဟုတ်)၊ region ရွေးပြီး
- [ ] Public sign-up ပိတ်ပြီး၊ ဝန်ထမ်း auth user တွေ ဖန်တီးပြီး
- [ ] `supabase-schema.sql` ပြေးပြီး၊ verification query ၃ ခု အောင်ပြီး
- [ ] Shop + staff profile ထည့်ပြီး၊ role/discount limit စစ်ပြီး
- [ ] App Supabase data layer ရေးပြီး စမ်းပြီး (localStorage demo ကနေ
      migrate လုပ်တဲ့ အစီအစဉ် အပါအဝင်)
- [ ] RLS စမ်းသပ်မှု ၁၀ ခု အကုန် အောင်ပြီး (အပိုင်း ၆)
- [ ] PDPA consent လုပ်ထုံး သဘောတူပြီး၊ ဝန်ထမ်းတွေ သိပြီး
- [ ] Backup export လုပ်ထုံး + restore စမ်းသပ်ပြီး၊ paid tier ဆုံးဖြတ်ပြီး
- [ ] Demo PIN တွေ ဖယ်ပြီး / real login နဲ့ အစားထိုးပြီး
- [ ] PromptPay QR ကို ငွေပမာဏသေးသေးနဲ့ အစမ်း လွှဲကြည့်ပြီး bank မှာ
      တကယ်ဝင်တာ စစ်ပြီး

## ၁၀။ Rollback / ပြန်ဆုတ်ရရင်

- Activation မအောင်မြင်ရင် app က localStorage demo အတိုင်း ဆက်သုံးလို့
  ရတယ် — Supabase project ကို pause/delete လုပ်လိုက်ရုံပဲ၊ ဆိုင် data
  မပျက်ဘူး (အစစ် data မထည့်ရသေးခင်)။
- အစစ် data ဝင်ပြီးမှ ပြဿနာတက်ရင် **မဖျက်ပါနဲ့** — အရင်ဆုံး export
  အပြည့် ထုတ်သိမ်းပြီး မှ ဆုံးဖြတ်ပါ။

---

*ရေးဆွဲသူ — Muse (manager) · Schema — `supabase-schema.sql` ·
Final approval — ဆိုင်ရှင်/Designer + owner*

## Staff roles (v21)
Run `staff-invites.sql` ONCE in SQL Editor BEFORE invited staff sign in.
It adds invites table, claim/bootstrap RPCs, role-change/remove RPCs, and
RLS hardening (cashier = own money rows only, no reports/settings/costs;
tailor = no money tables or order totals/fees via money-free views).
Then owner: Settings > ဝန်ထမ်း > invite by email + role. Staff signs in
with that exact email (Google or email) and joins the owner's shop.
Fabric unit: Settings > ပိတ်စ ယူနစ် (ကိုက် default / ပေ / မီတာ); stored in metres.
