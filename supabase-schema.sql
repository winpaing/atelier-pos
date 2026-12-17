-- ============================================================================
-- Fashion Studio POS (Atelier POS) -- Supabase / PostgreSQL schema
-- App: https://winpaing.pages.dev/pos-fashion/
-- Plan: pos-fashion-plan-mm.md
--
-- STATUS: REVIEW / ACTIVATION FILE ONLY.
--   Do NOT run this against the existing Kanji Supabase project.
--   Create a SEPARATE Supabase project for the POS first, get owner approval,
--   then run this whole file once in that project's SQL Editor.
--   See SUPABASE-ACTIVATION.md for the step-by-step checklist.
--
-- Design rules
--   * Every table is prefixed pos_ and carries shop_id (multi-tenant).
--   * UUID primary keys, created_at / updated_at on every table.
--   * Money is numeric(12,2) in THB (shops.currency defaults to 'THB').
--   * Status "enums" are text + CHECK constraints (easy to extend later).
--   * Offline/idempotent sync keys: pos_sales.client_txn_id,
--     pos_payments.client_txn_id, pos_orders.client_txn_id,
--     pos_refunds.client_txn_id are UNIQUE per shop, so a retried sync
--     can never create a duplicate sale/payment. Human numbers
--     (sale_no / order_no / payment_no / refund_no) are UNIQUE per shop too.
--   * Composite foreign keys (shop_id, parent_id) -> parent (shop_id, id)
--     make it impossible to attach a row to another shop's parent row,
--     even if application code has a bug.
--   * RLS is ENABLED on every table. Policies are authenticated-only and
--     scoped by shop membership in pos_staff_profiles (auth_user_id =
--     auth.uid()). The anon role gets nothing. The service_role key
--     bypasses RLS and must NEVER be shipped to the browser/app.
--   * Idempotent-ish: CREATE TABLE/INDEX IF NOT EXISTS, DROP POLICY
--     IF EXISTS before CREATE POLICY, CREATE OR REPLACE FUNCTION.
--     Re-running is safe for policies/functions; it will NOT alter
--     columns of tables that already exist (use a migration for that).
--
-- Role model (pos_staff_profiles.role): owner | tailor | cashier
--   owner   : everything in own shop, incl. refunds, audit log, staff.
--   cashier : POS sales, payments, orders, customers, stock. No deletes.
--   tailor  : orders/garments/customers/measurements/stock viewing.
--             No access to sales, payments, refunds, cash sessions,
--             or the audit log (money stays hidden from tailors).
--   NOTE: RLS is row-level, not column-level. Cost columns such as
--   pos_products.cost_price / pos_order_garments.material_cost are still
--   readable by any shop member who can read that row. If cost hiding
--   becomes a hard requirement, expose tailor/cashier views without the
--   cost columns (Phase 2) instead of granting direct table reads.
-- ============================================================================

begin;

-- Helper functions below reference pos_staff_profiles before it exists;
-- defer body validation so the file runs top-to-bottom on a fresh project.
set check_function_bodies = off;

create extension if not exists pgcrypto;  -- gen_random_uuid()

-- ----------------------------------------------------------------------------
-- Helper functions
-- ----------------------------------------------------------------------------

-- updated_at maintenance
create or replace function public.pos_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Membership checks. SECURITY DEFINER so RLS policies can consult
-- pos_staff_profiles without recursive RLS evaluation. search_path is
-- pinned; the functions only ever answer about auth.uid() itself.
create or replace function public.pos_is_shop_member(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.pos_staff_profiles sp
    where sp.shop_id = p_shop_id
      and sp.auth_user_id = auth.uid()
      and sp.is_active
  );
$$;

create or replace function public.pos_shop_role(p_shop_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select sp.role
  from public.pos_staff_profiles sp
  where sp.shop_id = p_shop_id
    and sp.auth_user_id = auth.uid()
    and sp.is_active
  limit 1;
$$;

create or replace function public.pos_is_shop_owner(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.pos_shop_role(p_shop_id) = 'owner';
$$;

-- Storage object paths are '<shop_id>/<garment_id>/<file>' (see buckets at
-- the end). This helper extracts the shop folder safely: a malformed path
-- returns false instead of raising a cast error inside a policy.
create or replace function public.pos_storage_path_is_member(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_shop_id uuid;
begin
  begin
    v_shop_id := (storage.foldername(p_name))[1]::uuid;
  exception when others then
    return false;
  end;
  return public.pos_is_shop_member(v_shop_id);
end;
$$;

-- ============================================================================
-- 1. Shops + staff (tenancy root)
-- ============================================================================

create table if not exists public.pos_shops (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  slug            text not null unique,
  currency        text not null default 'THB' check (currency = 'THB'),
  timezone        text not null default 'Asia/Bangkok',
  phone           text,
  address         text,
  line_id         text,
  -- PromptPay receiving id (phone / national id / e-wallet id) shown as QR.
  -- This is a receiving identifier printed on receipts, not a secret.
  promptpay_id    text,
  promptpay_name  text,
  tax_id          text,
  vat_enabled     boolean not null default false,
  vat_rate        numeric(5,2) not null default 7.00
                    check (vat_rate >= 0 and vat_rate <= 100),
  receipt_footer  text,
  -- Free-form shop settings (deposit %, cancellation policy text, printer
  -- width, low-stock defaults, ...). Keep secrets OUT of this column.
  settings        jsonb not null default '{}'::jsonb,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.pos_staff_profiles (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  -- Supabase Auth user. One auth user may work in several shops, with a
  -- separate profile (and possibly a different role) per shop.
  auth_user_id    uuid references auth.users(id) on delete set null,
  display_name    text not null,
  role            text not null check (role in ('owner','tailor','cashier')),
  phone           text,
  -- Cashier discount ceiling enforced by the app (and auditable here).
  discount_limit_percent numeric(5,2) not null default 0
                    check (discount_limit_percent >= 0 and discount_limit_percent <= 100),
  -- NEVER store a plain-text PIN. The demo app PINs (1111/2222/3333) are
  -- local unlock only and must not become real credentials. If a PIN lock
  -- is kept, store only a strong hash computed server-side.
  pin_hash        text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, auth_user_id)
);

-- ============================================================================
-- 2. Customers + measurements (PDPA-relevant personal data)
-- ============================================================================

create table if not exists public.pos_customers (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  name            text not null,
  phone           text,
  line_id         text,
  email           text,
  address         text,
  note            text,  -- preferences, e.g. "waist tight fit"
  vip_level       text not null default 'normal'
                    check (vip_level in ('normal','vip','vvip')),
  -- Thailand PDPA: record consent before storing measurements/photos.
  pdpa_consent_at     timestamptz,
  pdpa_consent_method text check (pdpa_consent_method in
                    ('in_person','line','messenger','phone','form')),
  pdpa_withdrawn_at   timestamptz,
  -- Set when the customer exercises erasure: app must scrub name/phone/
  -- line_id/address/note and delete photos + measurements, keeping only
  -- anonymised financial rows the shop must retain for accounting.
  anonymized_at   timestamptz,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, created_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (created_by)
);

create table if not exists public.pos_measurements (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  customer_id     uuid not null,
  measured_at     date not null default current_date,
  -- One unit per record, always explicit: inch/cm mix-ups ruin garments.
  unit            text not null default 'inch' check (unit in ('inch','cm')),
  shoulder        numeric(6,2) check (shoulder >= 0),
  bust            numeric(6,2) check (bust >= 0),       -- bust / chest
  waist           numeric(6,2) check (waist >= 0),
  hip             numeric(6,2) check (hip >= 0),
  armhole         numeric(6,2) check (armhole >= 0),
  sleeve_length   numeric(6,2) check (sleeve_length >= 0),
  wrist           numeric(6,2) check (wrist >= 0),
  body_length     numeric(6,2) check (body_length >= 0),
  dress_length    numeric(6,2) check (dress_length >= 0),
  neck            numeric(6,2) check (neck >= 0),
  back_width      numeric(6,2) check (back_width >= 0),
  note            text,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, customer_id)
    references public.pos_customers(shop_id, id) on delete cascade,
  foreign key (shop_id, created_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (created_by)
);
-- Measurements are versioned: insert a new row when the body changes,
-- never overwrite history that an old order was cut from.

-- ============================================================================
-- 3. Products, variants, fabrics, stock movements
-- ============================================================================

create table if not exists public.pos_products (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  sku             text,
  name            text not null,
  category        text not null default 'ready_made'
                    check (category in ('ready_made','accessories','service','other')),
  description     text,
  base_price      numeric(12,2) not null default 0 check (base_price >= 0),
  cost_price      numeric(12,2) not null default 0 check (cost_price >= 0),
  photo_path      text,  -- storage path in a private bucket, not a public URL
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id)
);
create unique index if not exists pos_products_shop_sku_uidx
  on public.pos_products (shop_id, sku) where sku is not null;

create table if not exists public.pos_product_variants (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  product_id      uuid not null,
  size            text not null default 'Free',   -- XS..XXL / Free
  color           text not null default '',
  sku             text,
  barcode         text,
  price_override  numeric(12,2) check (price_override >= 0),
  cost_override   numeric(12,2) check (cost_override >= 0),
  -- Current on-hand. Every change must also write a pos_stock_moves row;
  -- the move ledger is the audit trail, this column is the fast read.
  stock_qty       integer not null default 0 check (stock_qty >= 0),
  low_stock_threshold integer check (low_stock_threshold >= 0),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, product_id, size, color),
  foreign key (shop_id, product_id)
    references public.pos_products(shop_id, id) on delete cascade
);
create unique index if not exists pos_product_variants_shop_barcode_uidx
  on public.pos_product_variants (shop_id, barcode) where barcode is not null;
create unique index if not exists pos_product_variants_shop_sku_uidx
  on public.pos_product_variants (shop_id, sku) where sku is not null;

create table if not exists public.pos_fabrics (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  sku             text,
  name            text not null,
  fabric_type     text,            -- silk / cotton / lace / satin ...
  color           text,
  stock_meters    numeric(12,3) not null default 0 check (stock_meters >= 0),
  cost_per_meter  numeric(12,2) not null default 0 check (cost_per_meter >= 0),
  price_per_meter numeric(12,2) check (price_per_meter >= 0),
  supplier        text,
  low_stock_meters numeric(12,3) not null default 3 check (low_stock_meters >= 0),
  photo_path      text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id)
);
create unique index if not exists pos_fabrics_shop_sku_uidx
  on public.pos_fabrics (shop_id, sku) where sku is not null;

create table if not exists public.pos_stock_moves (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  -- Exactly one stock item per move: a variant (pieces) or a fabric (meters).
  variant_id      uuid,
  fabric_id       uuid,
  qty_change      numeric(12,3) not null check (qty_change <> 0),
  qty_before      numeric(12,3),
  qty_after       numeric(12,3),
  reason          text not null check (reason in (
                    'purchase','sale','return','damage','adjustment',
                    'order_cutting','cancel_restock','refund_restock')),
  ref_type        text check (ref_type in ('sale','order','refund','manual')),
  ref_id          uuid,            -- sale/order/refund id that caused the move
  note            text,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (num_nonnulls(variant_id, fabric_id) = 1),
  foreign key (shop_id, variant_id)
    references public.pos_product_variants(shop_id, id) on delete restrict,
  foreign key (shop_id, fabric_id)
    references public.pos_fabrics(shop_id, id) on delete restrict,
  foreign key (shop_id, created_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (created_by)
);
-- Stock moves are an append-only ledger: RLS below grants SELECT + INSERT
-- only. Corrections are new 'adjustment' rows, never edits or deletes.

-- ============================================================================
-- 4. Tailoring orders + garments + photos
--    Production status and payment status are deliberately separate:
--    a garment can be Ready while the balance is still unpaid.
--    App label mapping: new=အပ်ထား cutting=ပိတ်စဖြတ် sewing=ချုပ်နေ
--    fitting=Fitting alteration=ပြင်ဆင် qc=QC စစ် ready=ပြီးပြီ
--    delivered=ယူပြီး on_hold=ရပ်ထား rework=ပြန်လုပ် cancelled=ဖျက်သိမ်း
-- ============================================================================

create table if not exists public.pos_orders (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  order_no        text not null,             -- human number, e.g. ORD-1001
  client_txn_id   text not null,             -- offline idempotency key
  customer_id     uuid not null,
  measurement_id  uuid,                      -- source version, if any
  -- IMMUTABLE copy of the measurements used for THIS order. Later edits to
  -- the customer's measurements must never change a garment already cut.
  measurement_snapshot jsonb not null default '{}'::jsonb,
  production_status text not null default 'new' check (production_status in (
                    'new','quotation_approved','cutting','sewing','fitting',
                    'alteration','qc','ready','delivered',
                    'on_hold','rework','cancelled')),
  payment_status  text not null default 'unpaid' check (payment_status in (
                    'unpaid','deposit_paid','paid','partially_refunded','refunded')),
  -- Quotation + customer approval (price agreed BEFORE cutting).
  quotation_version     integer not null default 1 check (quotation_version >= 1),
  quotation_total       numeric(12,2) check (quotation_total >= 0),
  quotation_approved_at timestamptz,
  quotation_approval_method text check (quotation_approval_method in
                    ('signature','line','messenger','in_person')),
  cancellation_policy   text,  -- e.g. deposit non-refundable after cutting
  subtotal        numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  total_amount    numeric(12,2) not null default 0 check (total_amount >= 0),
  deposit_due     numeric(12,2) not null default 0 check (deposit_due >= 0),
  -- Maintained by the app from verified pos_payments minus pos_refunds.
  amount_paid     numeric(12,2) not null default 0 check (amount_paid >= 0),
  balance_amount  numeric(12,2) generated always as
                    (total_amount - amount_paid) stored,
  fitting_date    date,
  delivery_date   date,
  tailor_id       uuid,
  note            text,
  delivered_at    timestamptz,
  cancelled_at    timestamptz,
  cancel_reason   text,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, order_no),
  unique (shop_id, client_txn_id),
  check (discount_amount <= subtotal + total_amount),  -- sanity, app is source of truth
  foreign key (shop_id, customer_id)
    references public.pos_customers(shop_id, id) on delete restrict,
  foreign key (shop_id, measurement_id)
    references public.pos_measurements(shop_id, id) on delete set null (measurement_id),
  foreign key (shop_id, tailor_id)
    references public.pos_staff_profiles(shop_id, id) on delete set null (tailor_id),
  foreign key (shop_id, created_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (created_by)
);

create table if not exists public.pos_order_garments (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  order_id        uuid not null,
  sort_order      integer not null default 0,
  garment_type    text not null,             -- dress / blouse / longyi ...
  description     text,
  -- Structured design spec, e.g.
  -- {"neckline":"V","sleeve":"sleeveless","collar":"none",
  --  "darts":"waist x2","pockets":"none","lining":"yes",
  --  "closure":"zip","length":"","note":""}
  design_spec     jsonb not null default '{}'::jsonb,
  status          text not null default 'new' check (status in (
                    'new','quotation_approved','cutting','sewing','fitting',
                    'alteration','qc','ready','delivered',
                    'on_hold','rework','cancelled')),
  -- Fabric ownership: shop fabric deducts stock, customer fabric does not.
  fabric_source   text not null default 'shop'
                    check (fabric_source in ('shop','customer','none')),
  fabric_id       uuid,
  fabric_meters   numeric(12,3) not null default 0 check (fabric_meters >= 0),
  customer_fabric_received_meters numeric(12,3) check
                    (customer_fabric_received_meters >= 0),
  customer_fabric_returned_meters numeric(12,3) check
                    (customer_fabric_returned_meters >= 0),
  tailoring_fee     numeric(12,2) not null default 0 check (tailoring_fee >= 0),
  fabric_charge     numeric(12,2) not null default 0 check (fabric_charge >= 0),
  accessories_charge numeric(12,2) not null default 0
                    check (accessories_charge >= 0),
  line_total      numeric(12,2) generated always as
                    (tailoring_fee + fabric_charge + accessories_charge) stored,
  -- Costing / profit (owner-facing; see column-level RLS note in header).
  material_cost   numeric(12,2) not null default 0 check (material_cost >= 0),
  labour_cost     numeric(12,2) not null default 0 check (labour_cost >= 0),
  assigned_tailor_id uuid,
  -- Fitting/alteration history: append-only JSON array of
  -- {"date":"2026-12-20","changes":"waist -1 inch","assigned_to":"...",
  --  "due_date":"...","done_at":null}
  alteration_history jsonb not null default '[]'::jsonb,
  -- QC checklist, e.g. {"stitch":true,"size":true,"closure":true,
  --                     "clean":false,"iron":false}
  qc_checklist    jsonb not null default '{}'::jsonb,
  qc_passed_at    timestamptz,
  qc_checked_by   uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  check (fabric_source <> 'shop' or fabric_id is not null or fabric_meters = 0),
  foreign key (shop_id, order_id)
    references public.pos_orders(shop_id, id) on delete cascade,
  foreign key (shop_id, fabric_id)
    references public.pos_fabrics(shop_id, id) on delete set null (fabric_id),
  foreign key (shop_id, assigned_tailor_id)
    references public.pos_staff_profiles(shop_id, id) on delete set null (assigned_tailor_id),
  foreign key (shop_id, qc_checked_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (qc_checked_by)
);

create table if not exists public.pos_garment_photos (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  garment_id      uuid not null,
  order_id        uuid,  -- denormalised for fast order-detail queries
  photo_type      text not null default 'reference' check (photo_type in (
                    'reference','sketch','fitting','qc','delivery','other')),
  -- Path inside the PRIVATE bucket 'pos-garment-photos':
  --   <shop_id>/<garment_id>/<uuid>.<ext>
  -- Never a public URL. Serve via short-lived signed URLs only.
  storage_path    text not null unique,
  caption         text,
  mime_type       text,
  size_bytes      bigint check (size_bytes >= 0),
  uploaded_by     uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, garment_id)
    references public.pos_order_garments(shop_id, id) on delete cascade,
  foreign key (shop_id, order_id)
    references public.pos_orders(shop_id, id) on delete cascade,
  foreign key (shop_id, uploaded_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (uploaded_by)
);

-- ============================================================================
-- 5. Cash sessions, sales, payments, refunds
-- ============================================================================

create table if not exists public.pos_cash_sessions (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  register_name   text not null default 'main',
  status          text not null default 'open' check (status in ('open','closed')),
  opened_by       uuid,
  opened_at       timestamptz not null default now(),
  opening_cash    numeric(12,2) not null default 0 check (opening_cash >= 0),
  closed_by       uuid,
  closed_at       timestamptz,
  expected_cash   numeric(12,2) check (expected_cash >= 0),
  counted_cash    numeric(12,2) check (counted_cash >= 0),
  difference_amount numeric(12,2) generated always as
                    (counted_cash - expected_cash) stored,
  note            text,  -- required by app when difference <> 0
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  check (status = 'open' or closed_at is not null),
  foreign key (shop_id, opened_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (opened_by),
  foreign key (shop_id, closed_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (closed_by)
);
-- One open drawer per register per shop.
create unique index if not exists pos_cash_sessions_one_open_uidx
  on public.pos_cash_sessions (shop_id, register_name) where status = 'open';

create table if not exists public.pos_sales (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  sale_no         text not null,             -- receipt no, e.g. R-2001
  client_txn_id   text not null,             -- offline idempotency key
  customer_id     uuid,
  cashier_id      uuid,
  cash_session_id uuid,
  status          text not null default 'completed' check (status in (
                    'completed','voided','refunded','partially_refunded')),
  subtotal        numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  discount_percent numeric(5,2) not null default 0
                    check (discount_percent >= 0 and discount_percent <= 100),
  vat_amount      numeric(12,2) not null default 0 check (vat_amount >= 0),
  total_amount    numeric(12,2) not null default 0 check (total_amount >= 0),
  amount_tendered numeric(12,2) check (amount_tendered >= 0),
  change_amount   numeric(12,2) check (change_amount >= 0),
  -- Summary of the tender used; the authoritative rows are pos_payments.
  payment_method  text check (payment_method in
                    ('cash','promptpay','bank_transfer','card','mixed','other')),
  sold_at         timestamptz not null default now(),
  voided_at       timestamptz,
  voided_by       uuid,
  void_reason     text,
  note            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, sale_no),
  unique (shop_id, client_txn_id),
  foreign key (shop_id, customer_id)
    references public.pos_customers(shop_id, id) on delete set null (customer_id),
  foreign key (shop_id, cashier_id)
    references public.pos_staff_profiles(shop_id, id) on delete set null (cashier_id),
  foreign key (shop_id, cash_session_id)
    references public.pos_cash_sessions(shop_id, id) on delete set null (cash_session_id),
  foreign key (shop_id, voided_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (voided_by)
);

create table if not exists public.pos_sale_items (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  sale_id         uuid not null,
  product_id      uuid,
  variant_id      uuid,
  -- Snapshots: the receipt must stay true even if the product is renamed
  -- or repriced later.
  name_snapshot   text not null,
  sku_snapshot    text,
  size_snapshot   text,
  color_snapshot  text,
  qty             integer not null check (qty > 0),
  unit_price      numeric(12,2) not null check (unit_price >= 0),
  unit_cost       numeric(12,2) not null default 0 check (unit_cost >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  line_total      numeric(12,2) generated always as
                    (qty * unit_price - discount_amount) stored,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, sale_id)
    references public.pos_sales(shop_id, id) on delete cascade,
  foreign key (shop_id, product_id)
    references public.pos_products(shop_id, id) on delete set null (product_id),
  foreign key (shop_id, variant_id)
    references public.pos_product_variants(shop_id, id) on delete set null (variant_id)
);

create table if not exists public.pos_payments (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  payment_no      text,                      -- optional human number
  client_txn_id   text not null,             -- offline idempotency key
  -- Exactly one target: a tailoring order (deposit/balance) or a POS sale.
  order_id        uuid,
  sale_id         uuid,
  cash_session_id uuid,
  amount          numeric(12,2) not null check (amount > 0),
  method          text not null check (method in
                    ('cash','promptpay','bank_transfer','card','other')),
  -- Fake-slip rule: a customer slip screenshot is evidence, not proof.
  -- Only mark 'verified' after the money is seen in the bank app/alert.
  status          text not null default 'pending_verification' check (status in
                    ('pending_verification','verified','rejected')),
  slip_storage_path text,  -- private bucket 'pos-payment-slips', same path rule
  bank_ref        text,
  note            text,                      -- e.g. deposit / balance
  received_by     uuid,
  verified_by     uuid,
  verified_at     timestamptz,
  paid_at         timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, client_txn_id),
  check (num_nonnulls(order_id, sale_id) = 1),
  check (status <> 'verified' or verified_at is not null),
  foreign key (shop_id, order_id)
    references public.pos_orders(shop_id, id) on delete restrict,
  foreign key (shop_id, sale_id)
    references public.pos_sales(shop_id, id) on delete restrict,
  foreign key (shop_id, cash_session_id)
    references public.pos_cash_sessions(shop_id, id) on delete set null (cash_session_id),
  foreign key (shop_id, received_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (received_by),
  foreign key (shop_id, verified_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (verified_by)
);
create unique index if not exists pos_payments_shop_payment_no_uidx
  on public.pos_payments (shop_id, payment_no) where payment_no is not null;

create table if not exists public.pos_refunds (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  refund_no       text,
  client_txn_id   text not null,             -- offline idempotency key
  order_id        uuid,
  sale_id         uuid,
  payment_id      uuid,                      -- original payment, if known
  amount          numeric(12,2) not null check (amount > 0),
  method          text not null check (method in
                    ('cash','promptpay','bank_transfer','card','other')),
  reason          text not null,             -- always required
  status          text not null default 'pending' check (status in
                    ('pending','approved','completed','rejected')),
  restock         boolean not null default false,
  requested_by    uuid,
  approved_by     uuid,                      -- owner approval required
  approved_at     timestamptz,
  processed_by    uuid,
  processed_at    timestamptz,
  note            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, id),
  unique (shop_id, client_txn_id),
  check (num_nonnulls(order_id, sale_id) >= 1),
  check (status not in ('approved','completed') or approved_at is not null),
  foreign key (shop_id, order_id)
    references public.pos_orders(shop_id, id) on delete restrict,
  foreign key (shop_id, sale_id)
    references public.pos_sales(shop_id, id) on delete restrict,
  foreign key (shop_id, payment_id)
    references public.pos_payments(shop_id, id) on delete set null (payment_id),
  foreign key (shop_id, requested_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (requested_by),
  foreign key (shop_id, approved_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (approved_by),
  foreign key (shop_id, processed_by)
    references public.pos_staff_profiles(shop_id, id) on delete set null (processed_by)
);
create unique index if not exists pos_refunds_shop_refund_no_uidx
  on public.pos_refunds (shop_id, refund_no) where refund_no is not null;

-- ============================================================================
-- 6. Audit log (append-only, owner-readable)
-- ============================================================================

create table if not exists public.pos_audit_log (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.pos_shops(id) on delete cascade,
  actor_staff_id  uuid,
  actor_auth_user_id uuid,                   -- auth.uid() at write time
  action          text not null,             -- price_change / refund / void ...
  table_name      text not null,
  record_id       uuid,
  old_values      jsonb,
  new_values      jsonb,
  reason          text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (shop_id, actor_staff_id)
    references public.pos_staff_profiles(shop_id, id) on delete set null (actor_staff_id)
);
-- No UPDATE/DELETE policies: audit rows cannot be edited from the app.

-- ============================================================================
-- 7. Indexes (shop-scoped lookups the app actually does)
-- ============================================================================

create index if not exists pos_staff_profiles_auth_idx
  on public.pos_staff_profiles (auth_user_id) where is_active;
create index if not exists pos_customers_shop_phone_idx
  on public.pos_customers (shop_id, phone);
create index if not exists pos_measurements_customer_idx
  on public.pos_measurements (shop_id, customer_id, measured_at desc);
create index if not exists pos_product_variants_product_idx
  on public.pos_product_variants (shop_id, product_id) where is_active;
create index if not exists pos_stock_moves_variant_idx
  on public.pos_stock_moves (shop_id, variant_id, created_at desc);
create index if not exists pos_stock_moves_fabric_idx
  on public.pos_stock_moves (shop_id, fabric_id, created_at desc);
create index if not exists pos_orders_status_delivery_idx
  on public.pos_orders (shop_id, production_status, delivery_date);
create index if not exists pos_orders_customer_idx
  on public.pos_orders (shop_id, customer_id, created_at desc);
create index if not exists pos_orders_fitting_idx
  on public.pos_orders (shop_id, fitting_date);
create index if not exists pos_order_garments_order_idx
  on public.pos_order_garments (shop_id, order_id, sort_order);
create index if not exists pos_order_garments_tailor_idx
  on public.pos_order_garments (shop_id, assigned_tailor_id, status);
create index if not exists pos_garment_photos_garment_idx
  on public.pos_garment_photos (shop_id, garment_id);
create index if not exists pos_sales_shop_sold_idx
  on public.pos_sales (shop_id, sold_at desc);
create index if not exists pos_sale_items_sale_idx
  on public.pos_sale_items (shop_id, sale_id);
create index if not exists pos_payments_order_idx
  on public.pos_payments (shop_id, order_id, paid_at desc);
create index if not exists pos_payments_sale_idx
  on public.pos_payments (shop_id, sale_id, paid_at desc);
create index if not exists pos_refunds_status_idx
  on public.pos_refunds (shop_id, status, created_at desc);
create index if not exists pos_audit_log_record_idx
  on public.pos_audit_log (shop_id, table_name, record_id, created_at desc);

-- ============================================================================
-- 8. Triggers: updated_at everywhere + shop_id can never change
-- ============================================================================

create or replace function public.pos_prevent_shop_change()
returns trigger
language plpgsql
as $$
begin
  if new.shop_id is distinct from old.shop_id then
    raise exception 'shop_id is immutable (table %)', tg_table_name;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
  all_tables text[] := array[
    'pos_shops','pos_staff_profiles','pos_customers','pos_measurements',
    'pos_products','pos_product_variants','pos_fabrics','pos_stock_moves',
    'pos_orders','pos_order_garments','pos_garment_photos','pos_payments',
    'pos_sales','pos_sale_items','pos_refunds','pos_cash_sessions',
    'pos_audit_log'
  ];
begin
  foreach t in array all_tables loop
    execute format('drop trigger if exists %I on public.%I',
                   t || '_touch_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I
         for each row execute function public.pos_touch_updated_at()',
      t || '_touch_updated_at', t);
    if t <> 'pos_shops' then
      execute format('drop trigger if exists %I on public.%I',
                     t || '_shop_immutable', t);
      execute format(
        'create trigger %I before update on public.%I
           for each row execute function public.pos_prevent_shop_change()',
        t || '_shop_immutable', t);
    end if;
  end loop;
end $$;

-- ============================================================================
-- 9. Row Level Security
--    Authenticated-only. Every policy is scoped to shop membership via
--    pos_staff_profiles. There are deliberately NO anon policies, so the
--    public anon/publishable key alone can read and write nothing.
-- ============================================================================

do $$
declare
  t text;
  all_tables text[] := array[
    'pos_shops','pos_staff_profiles','pos_customers','pos_measurements',
    'pos_products','pos_product_variants','pos_fabrics','pos_stock_moves',
    'pos_orders','pos_order_garments','pos_garment_photos','pos_payments',
    'pos_sales','pos_sale_items','pos_refunds','pos_cash_sessions',
    'pos_audit_log'
  ];
  -- Any active member (owner/tailor/cashier): select/insert/update.
  -- Delete stays owner-only so staff mistakes are recoverable.
  member_tables text[] := array[
    'pos_customers','pos_measurements','pos_products',
    'pos_product_variants','pos_fabrics','pos_orders',
    'pos_order_garments','pos_garment_photos'
  ];
  -- Money tables: owner + cashier only. Tailors never see takings.
  money_tables text[] := array[
    'pos_sales','pos_sale_items','pos_payments','pos_cash_sessions'
  ];
begin
  foreach t in array all_tables loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  foreach t in array member_tables loop
    execute format('drop policy if exists %I on public.%I', t || '_select_member', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using (public.pos_is_shop_member(shop_id))',
      t || '_select_member', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_member', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated
         with check (public.pos_is_shop_member(shop_id))',
      t || '_insert_member', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_member', t);
    execute format(
      'create policy %I on public.%I for update to authenticated
         using (public.pos_is_shop_member(shop_id))
         with check (public.pos_is_shop_member(shop_id))',
      t || '_update_member', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_owner', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated
         using (public.pos_is_shop_owner(shop_id))',
      t || '_delete_owner', t);
  end loop;

  foreach t in array money_tables loop
    execute format('drop policy if exists %I on public.%I', t || '_select_money', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using (public.pos_shop_role(shop_id) in (''owner'',''cashier''))',
      t || '_select_money', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_money', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated
         with check (public.pos_shop_role(shop_id) in (''owner'',''cashier''))',
      t || '_insert_money', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_money', t);
    execute format(
      'create policy %I on public.%I for update to authenticated
         using (public.pos_shop_role(shop_id) in (''owner'',''cashier''))
         with check (public.pos_shop_role(shop_id) in (''owner'',''cashier''))',
      t || '_update_money', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_owner', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated
         using (public.pos_is_shop_owner(shop_id))',
      t || '_delete_owner', t);
  end loop;
end $$;

-- Shops: members read their shop, owner updates settings. Creating or
-- deleting a shop is a bootstrap/admin action (SQL Editor / service role),
-- never something the app does with a user token.
drop policy if exists pos_shops_select_member on public.pos_shops;
create policy pos_shops_select_member on public.pos_shops
  for select to authenticated
  using (public.pos_is_shop_member(id));
drop policy if exists pos_shops_update_owner on public.pos_shops;
create policy pos_shops_update_owner on public.pos_shops
  for update to authenticated
  using (public.pos_is_shop_owner(id))
  with check (public.pos_is_shop_owner(id));

-- Staff profiles: you can see yourself and (as owner) your whole team.
-- Only the owner adds/changes/removes staff. The first owner row is
-- inserted during bootstrap from the SQL Editor (see bottom of file).
drop policy if exists pos_staff_profiles_select_self_or_owner
  on public.pos_staff_profiles;
create policy pos_staff_profiles_select_self_or_owner
  on public.pos_staff_profiles
  for select to authenticated
  using (auth_user_id = auth.uid() or public.pos_is_shop_owner(shop_id));
drop policy if exists pos_staff_profiles_insert_owner
  on public.pos_staff_profiles;
create policy pos_staff_profiles_insert_owner on public.pos_staff_profiles
  for insert to authenticated
  with check (public.pos_is_shop_owner(shop_id));
drop policy if exists pos_staff_profiles_update_owner
  on public.pos_staff_profiles;
create policy pos_staff_profiles_update_owner on public.pos_staff_profiles
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
drop policy if exists pos_staff_profiles_delete_owner
  on public.pos_staff_profiles;
create policy pos_staff_profiles_delete_owner on public.pos_staff_profiles
  for delete to authenticated
  using (public.pos_is_shop_owner(shop_id));

-- Stock moves: append-only ledger for members.
drop policy if exists pos_stock_moves_select_member on public.pos_stock_moves;
create policy pos_stock_moves_select_member on public.pos_stock_moves
  for select to authenticated
  using (public.pos_is_shop_member(shop_id));
drop policy if exists pos_stock_moves_insert_member on public.pos_stock_moves;
create policy pos_stock_moves_insert_member on public.pos_stock_moves
  for insert to authenticated
  with check (public.pos_is_shop_member(shop_id));
-- (no update/delete policies on purpose)

-- Refunds: cashier/owner may request + read; only the owner may approve,
-- complete, reject (update) or delete. This enforces owner approval in
-- the database, not just by hiding a button.
drop policy if exists pos_refunds_select_money on public.pos_refunds;
create policy pos_refunds_select_money on public.pos_refunds
  for select to authenticated
  using (public.pos_shop_role(shop_id) in ('owner','cashier'));
drop policy if exists pos_refunds_insert_money on public.pos_refunds;
create policy pos_refunds_insert_money on public.pos_refunds
  for insert to authenticated
  with check (public.pos_shop_role(shop_id) in ('owner','cashier')
              and status = 'pending');
drop policy if exists pos_refunds_update_owner on public.pos_refunds;
create policy pos_refunds_update_owner on public.pos_refunds
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
drop policy if exists pos_refunds_delete_owner on public.pos_refunds;
create policy pos_refunds_delete_owner on public.pos_refunds
  for delete to authenticated
  using (public.pos_is_shop_owner(shop_id));

-- Audit log: members append entries for their own shop; only owner reads.
drop policy if exists pos_audit_log_select_owner on public.pos_audit_log;
create policy pos_audit_log_select_owner on public.pos_audit_log
  for select to authenticated
  using (public.pos_is_shop_owner(shop_id));
drop policy if exists pos_audit_log_insert_member on public.pos_audit_log;
create policy pos_audit_log_insert_member on public.pos_audit_log
  for insert to authenticated
  with check (public.pos_is_shop_member(shop_id)
              and actor_auth_user_id = auth.uid());
-- (no update/delete policies on purpose)

-- Table privileges: RLS decides row access, but the roles still need the
-- base grants. anon gets nothing at all.
revoke all on
  public.pos_shops, public.pos_staff_profiles, public.pos_customers,
  public.pos_measurements, public.pos_products, public.pos_product_variants,
  public.pos_fabrics, public.pos_stock_moves, public.pos_orders,
  public.pos_order_garments, public.pos_garment_photos, public.pos_payments,
  public.pos_sales, public.pos_sale_items, public.pos_refunds,
  public.pos_cash_sessions, public.pos_audit_log
from anon;
grant select, insert, update, delete on
  public.pos_shops, public.pos_staff_profiles, public.pos_customers,
  public.pos_measurements, public.pos_products, public.pos_product_variants,
  public.pos_fabrics, public.pos_stock_moves, public.pos_orders,
  public.pos_order_garments, public.pos_garment_photos, public.pos_payments,
  public.pos_sales, public.pos_sale_items, public.pos_refunds,
  public.pos_cash_sessions, public.pos_audit_log
to authenticated;

revoke execute on function public.pos_is_shop_member(uuid) from public, anon;
revoke execute on function public.pos_shop_role(uuid) from public, anon;
revoke execute on function public.pos_is_shop_owner(uuid) from public, anon;
revoke execute on function public.pos_storage_path_is_member(text) from public, anon;
grant execute on function public.pos_is_shop_member(uuid) to authenticated;
grant execute on function public.pos_shop_role(uuid) to authenticated;
grant execute on function public.pos_is_shop_owner(uuid) to authenticated;
grant execute on function public.pos_storage_path_is_member(text) to authenticated;

-- ============================================================================
-- 10. Storage buckets (PRIVATE) for garment photos + payment slips
--     Path convention (enforced by the policies below):
--       pos-garment-photos/<shop_id>/<garment_id>/<uuid>.<ext>
--       pos-payment-slips/<shop_id>/<payment-or-order-id>/<uuid>.<ext>
--     Buckets are private: no public URLs, ever. The app must request
--     short-lived signed URLs after the user is signed in. Customer
--     reference/fitting photos and bank slips are PDPA personal data.
--     If this section errors because Storage is not provisioned yet,
--     create the two buckets in Dashboard > Storage (Private), then
--     re-run just this section.
-- ============================================================================

create or replace function public.pos_storage_path_is_owner(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_shop_id uuid;
begin
  begin
    v_shop_id := (storage.foldername(p_name))[1]::uuid;
  exception when others then
    return false;
  end;
  return public.pos_is_shop_owner(v_shop_id);
end;
$$;
revoke execute on function public.pos_storage_path_is_owner(text) from public, anon;
grant execute on function public.pos_storage_path_is_owner(text) to authenticated;

insert into storage.buckets (id, name, public)
values ('pos-garment-photos', 'pos-garment-photos', false),
       ('pos-payment-slips',  'pos-payment-slips',  false)
on conflict (id) do update set public = false;

drop policy if exists pos_garment_photos_select_member on storage.objects;
create policy pos_garment_photos_select_member on storage.objects
  for select to authenticated
  using (bucket_id = 'pos-garment-photos'
         and public.pos_storage_path_is_member(name));
drop policy if exists pos_garment_photos_insert_member on storage.objects;
create policy pos_garment_photos_insert_member on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pos-garment-photos'
              and public.pos_storage_path_is_member(name));
drop policy if exists pos_garment_photos_update_member on storage.objects;
create policy pos_garment_photos_update_member on storage.objects
  for update to authenticated
  using (bucket_id = 'pos-garment-photos'
         and public.pos_storage_path_is_member(name))
  with check (bucket_id = 'pos-garment-photos'
              and public.pos_storage_path_is_member(name));
drop policy if exists pos_garment_photos_delete_owner on storage.objects;
create policy pos_garment_photos_delete_owner on storage.objects
  for delete to authenticated
  using (bucket_id = 'pos-garment-photos'
         and public.pos_storage_path_is_owner(name));

-- Slips contain bank details: owner + cashier only, delete owner-only.
-- (Membership alone is not enough, so check the role via the path shop.)
create or replace function public.pos_storage_path_role(p_name text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_shop_id uuid;
begin
  begin
    v_shop_id := (storage.foldername(p_name))[1]::uuid;
  exception when others then
    return null;
  end;
  return public.pos_shop_role(v_shop_id);
end;
$$;
revoke execute on function public.pos_storage_path_role(text) from public, anon;
grant execute on function public.pos_storage_path_role(text) to authenticated;

drop policy if exists pos_payment_slips_select_money on storage.objects;
create policy pos_payment_slips_select_money on storage.objects
  for select to authenticated
  using (bucket_id = 'pos-payment-slips'
         and public.pos_storage_path_role(name) in ('owner','cashier'));
drop policy if exists pos_payment_slips_insert_money on storage.objects;
create policy pos_payment_slips_insert_money on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pos-payment-slips'
              and public.pos_storage_path_role(name) in ('owner','cashier'));
drop policy if exists pos_payment_slips_delete_owner on storage.objects;
create policy pos_payment_slips_delete_owner on storage.objects
  for delete to authenticated
  using (bucket_id = 'pos-payment-slips'
         and public.pos_storage_path_is_owner(name));

-- Atelier POS: one-time bootstrap RPC.
-- Run ONCE in Supabase Dashboard > SQL Editor (project: fashion-pos).
-- Why: RLS lets only existing shop owners create shops/staff, so the very
-- first shop+owner needs this SECURITY DEFINER function. It only ever
-- creates a shop for the signed-in user themselves, and only if they do
-- not already belong to a shop.
create or replace function public.pos_bootstrap_shop(p_shop_name text, p_display_name text)
returns table (shop_id uuid, staff_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_shop uuid;
  v_staff uuid;
  v_slug text;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;
  select sp.shop_id, sp.id into v_shop, v_staff
    from public.pos_staff_profiles sp
   where sp.auth_user_id = v_user and sp.is_active
   limit 1;
  if v_shop is not null then
    return query select v_shop, v_staff;
    return;
  end if;
  v_slug := 'shop-' || substr(replace(v_user::text, '-', ''), 1, 12);
  insert into public.pos_shops (name, slug)
  values (coalesce(nullif(trim(p_shop_name), ''), 'Atelier Fashion Studio'), v_slug)
  returning id into v_shop;
  insert into public.pos_staff_profiles
    (shop_id, auth_user_id, display_name, role, discount_limit_percent)
  values
    (v_shop, v_user,
     coalesce(nullif(trim(p_display_name), ''), 'Owner'), 'owner', 100)
  returning id into v_staff;
  return query select v_shop, v_staff;
end;
$$;
revoke execute on function public.pos_bootstrap_shop(text, text) from public, anon;
grant execute on function public.pos_bootstrap_shop(text, text) to authenticated;

commit;

-- ============================================================================
-- BOOTSTRAP TEMPLATE -- run manually AFTER creating Auth users, with real
-- values substituted. Kept commented so this file never creates data.
-- (SQL Editor runs as a privileged role and bypasses RLS, which is exactly
--  what first-shop/first-owner creation needs. Do this once, carefully.)
-- ============================================================================
-- insert into public.pos_shops (name, slug, promptpay_id, promptpay_name)
-- values ('<SHOP NAME>', '<shop-slug>', '<PROMPTPAY ID>', '<RECEIVER NAME>')
-- returning id;  -- copy the shop id for the next step
--
-- insert into public.pos_staff_profiles
--   (shop_id, auth_user_id, display_name, role, discount_limit_percent)
-- values
--   ('<SHOP UUID>', '<OWNER AUTH USER UUID>',   '<Owner name>',   'owner',   100),
--   ('<SHOP UUID>', '<TAILOR AUTH USER UUID>',  '<Tailor name>',  'tailor',  0),
--   ('<SHOP UUID>', '<CASHIER AUTH USER UUID>', '<Cashier name>', 'cashier', 5);

-- ============================================================================
-- VERIFICATION QUERIES -- run after activation, expect: 17 tables, all
-- rowsecurity = true, policies present, both buckets public = false.
-- ============================================================================
-- select tablename, rowsecurity from pg_tables
--  where schemaname = 'public' and tablename like 'pos\_%' order by 1;
-- select tablename, policyname, cmd, roles from pg_policies
--  where schemaname = 'public' and tablename like 'pos\_%'
--  order by 1, 2;
-- select id, public from storage.buckets where id like 'pos-%';

-- ============================================================================
-- 11. Staff invites + role management (also in staff-invites.sql;
--     run that file once on existing projects)
-- ============================================================================
-- Atelier POS: staff invites + role management.
-- Run ONCE in Supabase Dashboard > SQL Editor (project: fashion-pos).
-- Safe to re-run (idempotent). Run this BEFORE invited staff sign in,
-- otherwise they would be offered "create your own shop" instead of
-- joining yours.
--
-- Flow: owner invites by email (Settings > ဝန်ထမ်း) -> staff signs in
-- with that exact email (Google or email/password) -> app calls
-- pos_claim_staff_invite() -> profile created in owner's shop with the
-- invited role. Roles: owner (all) | cashier (POS/customers/orders,
-- no reports/settings) | tailor (orders/measurements, no money tables
-- per existing RLS money-table policies).

-- 1. Remember each staff member's email on their profile (for display).
alter table public.pos_staff_profiles
  add column if not exists email text;
create unique index if not exists pos_staff_profiles_shop_email_idx
  on public.pos_staff_profiles (shop_id, lower(email))
  where email is not null;

-- 2. Invites table.
create table if not exists public.pos_staff_invites (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.pos_shops(id) on delete cascade,
  email        text not null,
  display_name text,
  role         text not null check (role in ('owner','tailor','cashier')),
  status       text not null default 'pending'
               check (status in ('pending','accepted','cancelled')),
  invited_by   uuid,
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  expires_at   timestamptz not null default (now() + interval '30 days'),
  foreign key (shop_id, invited_by)
    references public.pos_staff_profiles(shop_id, id)
    on delete set null (invited_by)
);
create unique index if not exists pos_staff_invites_pending_idx
  on public.pos_staff_invites (shop_id, lower(email))
  where status = 'pending';

alter table public.pos_staff_invites enable row level security;
-- Only the shop owner manages invites. Invitees never read this table
-- directly; claiming happens through the SECURITY DEFINER RPC below.
drop policy if exists pos_staff_invites_owner_all on public.pos_staff_invites;
create policy pos_staff_invites_owner_all on public.pos_staff_invites
  for all to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
revoke all on public.pos_staff_invites from anon;
grant select, insert, update, delete on public.pos_staff_invites to authenticated;

-- 3. Claim: signed-in user joins the shop that invited their email.
create or replace function public.pos_claim_staff_invite()
returns table (shop_id uuid, staff_id uuid, staff_role text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_user  uuid := auth.uid();
  v_email text;
  v_inv   public.pos_staff_invites%rowtype;
  v_staff uuid;
  v_name  text;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;
  -- Already an active member somewhere: nothing to claim.
  select sp.shop_id, sp.id, sp.role into shop_id, staff_id, staff_role
    from public.pos_staff_profiles sp
   where sp.auth_user_id = v_user and sp.is_active
   order by sp.created_at
   limit 1;
  if staff_id is not null then
    return next;
    return;
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_user;
  if v_email is null then
    return;
  end if;
  select * into v_inv
    from public.pos_staff_invites i
   where lower(i.email) = v_email
     and i.status = 'pending'
     and i.expires_at > now()
   order by i.created_at
   limit 1
   for update;
  if v_inv.id is null then
    -- A concurrent claim may have just created the profile while this
    -- call waited on the invite row lock; re-check before giving up.
    select sp.shop_id, sp.id, sp.role into shop_id, staff_id, staff_role
      from public.pos_staff_profiles sp
     where sp.auth_user_id = v_user and sp.is_active
     order by sp.created_at
     limit 1;
    if staff_id is not null then
      return next;
    end if;
    return; -- no invite: caller falls back to create-own-shop
  end if;
  v_name := coalesce(nullif(trim(v_inv.display_name), ''),
                     split_part(v_email, '@', 1));
  -- Two unique indexes guard profiles: (shop_id, auth_user_id) and the
  -- partial (shop_id, lower(email)). ON CONFLICT can name only one
  -- arbiter, so a pre-existing row matching the OTHER index (e.g. an
  -- inactive profile, or one created under a different auth identity
  -- with the same email) raised unique_violation and the claim failed.
  -- Find either row first and adopt/reactivate it; the invitee proved
  -- ownership of the invited email by signing in with it.
  select sp.id into v_staff
    from public.pos_staff_profiles sp
   where sp.shop_id = v_inv.shop_id
     and (sp.auth_user_id = v_user or lower(sp.email) = v_email)
   order by (sp.auth_user_id = v_user) desc, sp.created_at
   limit 1
   for update;
  if v_staff is not null then
    update public.pos_staff_profiles sp
       set auth_user_id = v_user,
           role = v_inv.role,
           display_name = v_name,
           email = v_email,
           discount_limit_percent =
             case when v_inv.role = 'owner' then 100
                  else sp.discount_limit_percent end,
           is_active = true
     where sp.id = v_staff;
  else
    begin
      insert into public.pos_staff_profiles
        (shop_id, auth_user_id, display_name, role, email,
         discount_limit_percent, is_active)
      values
        (v_inv.shop_id, v_user, v_name, v_inv.role, v_email,
         case when v_inv.role = 'owner' then 100 else 0 end, true)
      returning id into v_staff;
    exception when unique_violation then
      -- Lost a race with a concurrent claim: adopt the winning row.
      select sp.id into v_staff
        from public.pos_staff_profiles sp
       where sp.shop_id = v_inv.shop_id
         and (sp.auth_user_id = v_user or lower(sp.email) = v_email)
       order by (sp.auth_user_id = v_user) desc, sp.created_at
       limit 1;
      if v_staff is null then
        raise;
      end if;
      update public.pos_staff_profiles sp
         set auth_user_id = v_user, role = v_inv.role,
             display_name = v_name, email = v_email, is_active = true
       where sp.id = v_staff;
    end;
  end if;
  update public.pos_staff_invites
     set status = 'accepted', accepted_at = now()
   where id = v_inv.id;
  shop_id := v_inv.shop_id;
  staff_id := v_staff;
  staff_role := v_inv.role;
  return next;
end;
$$;
revoke execute on function public.pos_claim_staff_invite() from public, anon;
grant execute on function public.pos_claim_staff_invite() to authenticated;

-- 3b. Pending invite for the signed-in email (read-only). The app uses
-- this to BLOCK shop creation when an invite exists but claiming did
-- not complete, instead of silently offering "create your own shop".
create or replace function public.pos_pending_staff_invite()
returns table (shop_id uuid, staff_role text, expires_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid();
  if v_email is null then
    return;
  end if;
  return query
    select i.shop_id, i.role, i.expires_at
      from public.pos_staff_invites i
     where lower(i.email) = v_email
       and i.status = 'pending'
     order by i.created_at
     limit 1;
end;
$$;
revoke execute on function public.pos_pending_staff_invite() from public, anon;
grant execute on function public.pos_pending_staff_invite() to authenticated;

-- 4. Bootstrap now checks invites first, so invited staff join the
--    owner's shop instead of creating a new one.
create or replace function public.pos_bootstrap_shop(p_shop_name text, p_display_name text)
returns table (shop_id uuid, staff_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user  uuid := auth.uid();
  v_shop  uuid;
  v_staff uuid;
  v_slug  text;
  v_claim record;
begin
  if v_user is null then
    raise exception 'not signed in';
  end if;
  select * into v_claim from public.pos_claim_staff_invite() limit 1;
  if v_claim.staff_id is not null then
    return query select v_claim.shop_id, v_claim.staff_id;
    return;
  end if;
  select sp.shop_id, sp.id into v_shop, v_staff
    from public.pos_staff_profiles sp
   where sp.auth_user_id = v_user and sp.is_active
   limit 1;
  if v_shop is not null then
    return query select v_shop, v_staff;
    return;
  end if;
  v_slug := 'shop-' || substr(replace(v_user::text, '-', ''), 1, 12);
  insert into public.pos_shops (name, slug)
  values (coalesce(nullif(trim(p_shop_name), ''), 'Atelier Fashion Studio'), v_slug)
  returning id into v_shop;
  insert into public.pos_staff_profiles
    (shop_id, auth_user_id, display_name, role, email, discount_limit_percent)
  values
    (v_shop, v_user,
     coalesce(nullif(trim(p_display_name), ''), 'Owner'), 'owner',
     (select lower(u.email) from auth.users u where u.id = v_user), 100)
  returning id into v_staff;
  return query select v_shop, v_staff;
end;
$$;
revoke execute on function public.pos_bootstrap_shop(text, text) from public, anon;
grant execute on function public.pos_bootstrap_shop(text, text) to authenticated;

-- 5. Owner changes a staff role (guards: owner-only, not yourself,
--    never demote the last owner).
create or replace function public.pos_staff_set_role(p_staff_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.pos_staff_profiles%rowtype;
  v_owners int;
begin
  if p_role not in ('owner','tailor','cashier') then
    raise exception 'bad role';
  end if;
  select * into v_target from public.pos_staff_profiles
   where id = p_staff_id and is_active;
  if v_target.id is null then
    raise exception 'staff not found';
  end if;
  if not public.pos_is_shop_owner(v_target.shop_id) then
    raise exception 'owner only';
  end if;
  if v_target.auth_user_id = auth.uid() then
    raise exception 'cannot change your own role';
  end if;
  if v_target.role = 'owner' and p_role <> 'owner' then
    select count(*) into v_owners from public.pos_staff_profiles
     where shop_id = v_target.shop_id and role = 'owner' and is_active;
    if v_owners <= 1 then
      raise exception 'cannot demote the last owner';
    end if;
  end if;
  update public.pos_staff_profiles
     set role = p_role,
         discount_limit_percent = case when p_role = 'owner' then 100
                                       else discount_limit_percent end
   where id = p_staff_id;
end;
$$;
revoke execute on function public.pos_staff_set_role(uuid, text) from public, anon;
grant execute on function public.pos_staff_set_role(uuid, text) to authenticated;

-- 6. Owner removes staff (soft: is_active=false keeps history/FKs).
create or replace function public.pos_staff_remove(p_staff_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.pos_staff_profiles%rowtype;
  v_owners int;
begin
  select * into v_target from public.pos_staff_profiles
   where id = p_staff_id and is_active;
  if v_target.id is null then
    raise exception 'staff not found';
  end if;
  if not public.pos_is_shop_owner(v_target.shop_id) then
    raise exception 'owner only';
  end if;
  if v_target.auth_user_id = auth.uid() then
    raise exception 'cannot remove yourself';
  end if;
  if v_target.role = 'owner' then
    select count(*) into v_owners from public.pos_staff_profiles
     where shop_id = v_target.shop_id and role = 'owner' and is_active;
    if v_owners <= 1 then
      raise exception 'cannot remove the last owner';
    end if;
  end if;
  update public.pos_staff_profiles set is_active = false where id = p_staff_id;
end;
$$;
revoke execute on function public.pos_staff_remove(uuid) from public, anon;
grant execute on function public.pos_staff_remove(uuid) to authenticated;

-- (section 7 RLS hardening, same as staff-invites.sql)
-- 7. RLS HARDENING: role rights enforced in the database, not just UI.
--    owner   : everything in own shop.
--    cashier : POS/customers/orders + ONLY own sales/payments/cash/refunds
--              (no reports data, no shop settings, no staff, no costs).
--    tailor  : orders/measurements/customers(read) only; NO money tables,
--              NO order totals/fees/costs (views without money columns),
--              no products/fabrics write, no settings/staff.
-- ============================================================================

create or replace function public.pos_my_staff_id(p_shop_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select sp.id from public.pos_staff_profiles sp
   where sp.shop_id = p_shop_id and sp.auth_user_id = auth.uid() and sp.is_active
   limit 1;
$$;
revoke execute on function public.pos_my_staff_id(uuid) from public, anon;
grant execute on function public.pos_my_staff_id(uuid) to authenticated;

-- Views without money/cost columns (member-checked in WHERE).
create or replace view public.pos_products_staff
  with (security_invoker = false) as
  select id, shop_id, sku, name, category, description, base_price,
         0::numeric as cost_price, photo_path, low_stock_threshold,
         is_active, created_at, updated_at
    from public.pos_products
   where public.pos_is_shop_member(shop_id);
create or replace view public.pos_fabrics_staff
  with (security_invoker = false) as
  select id, shop_id, sku, name, fabric_type, color, stock_meters,
         0::numeric as cost_per_meter, price_per_meter, photo_path,
         low_stock_meters, is_active, created_at, updated_at
    from public.pos_fabrics
   where public.pos_is_shop_member(shop_id);
create or replace view public.pos_orders_tailor
  with (security_invoker = false) as
  select id, shop_id, order_no, client_txn_id, customer_id, measurement_id,
         measurement_snapshot, production_status,
         'unpaid'::text as payment_status,
         0::numeric as quotation_total, null::timestamptz as quotation_approved_at,
         0::numeric as subtotal, 0::numeric as discount_amount,
         0::numeric as total_amount, 0::numeric as deposit_due,
         0::numeric as amount_paid, fitting_date, delivery_date, tailor_id,
         note, created_by, created_at, updated_at
    from public.pos_orders
   where public.pos_is_shop_member(shop_id);
create or replace view public.pos_order_garments_tailor
  with (security_invoker = false) as
  select id, shop_id, order_id, sort_order, garment_type, description,
         design_spec, status, fabric_source, fabric_id, fabric_meters,
         customer_fabric_received_meters, customer_fabric_returned_meters,
         0::numeric as tailoring_fee, 0::numeric as fabric_charge,
         0::numeric as accessories_charge, 0::numeric as material_cost,
         0::numeric as labour_cost, assigned_tailor_id, alteration_history,
         qc_checklist, qc_passed_at, qc_checked_by, created_at, updated_at
    from public.pos_order_garments
   where public.pos_is_shop_member(shop_id);
revoke all on public.pos_products_staff, public.pos_fabrics_staff,
  public.pos_orders_tailor, public.pos_order_garments_tailor from anon;
grant select on public.pos_products_staff, public.pos_fabrics_staff,
  public.pos_orders_tailor, public.pos_order_garments_tailor to authenticated;

-- Replace broad member/money policies with role-scoped ones.
do $$
declare t text;
begin
  foreach t in array array[
    'pos_customers','pos_measurements','pos_products','pos_product_variants',
    'pos_fabrics','pos_orders','pos_order_garments','pos_garment_photos',
    'pos_sales','pos_sale_items','pos_payments','pos_cash_sessions',
    'pos_refunds','pos_stock_moves']
  loop
    execute format('drop policy if exists %I on public.%I', t||'_select_member', t);
    execute format('drop policy if exists %I on public.%I', t||'_insert_member', t);
    execute format('drop policy if exists %I on public.%I', t||'_update_member', t);
    execute format('drop policy if exists %I on public.%I', t||'_select_money', t);
    execute format('drop policy if exists %I on public.%I', t||'_insert_money', t);
    execute format('drop policy if exists %I on public.%I', t||'_update_money', t);
    execute format('drop policy if exists %I on public.%I', t||'_delete_owner', t);
    execute format('drop policy if exists %I on public.%I', t||'_role_select', t);
    execute format('drop policy if exists %I on public.%I', t||'_role_insert', t);
    execute format('drop policy if exists %I on public.%I', t||'_role_update', t);
    execute format('drop policy if exists %I on public.%I', t||'_role_delete', t);
  end loop;
end $$;

-- Customers: all read; owner+cashier write; owner delete.
create policy pos_customers_role_select on public.pos_customers
  for select to authenticated using (public.pos_is_shop_member(shop_id));
create policy pos_customers_role_insert on public.pos_customers
  for insert to authenticated
  with check (public.pos_shop_role(shop_id) in ('owner','cashier'));
create policy pos_customers_role_update on public.pos_customers
  for update to authenticated
  using (public.pos_shop_role(shop_id) in ('owner','cashier'))
  with check (public.pos_shop_role(shop_id) in ('owner','cashier'));
create policy pos_customers_role_delete on public.pos_customers
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

-- Measurements: all read; owner+tailor write; owner delete.
create policy pos_measurements_role_select on public.pos_measurements
  for select to authenticated using (public.pos_is_shop_member(shop_id));
create policy pos_measurements_role_insert on public.pos_measurements
  for insert to authenticated
  with check (public.pos_shop_role(shop_id) in ('owner','tailor'));
create policy pos_measurements_role_update on public.pos_measurements
  for update to authenticated
  using (public.pos_shop_role(shop_id) in ('owner','tailor'))
  with check (public.pos_shop_role(shop_id) in ('owner','tailor'));
create policy pos_measurements_role_delete on public.pos_measurements
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

-- Products/fabrics (cost columns): owner only direct; staff use *_staff views.
create policy pos_products_role_select on public.pos_products
  for select to authenticated using (public.pos_is_shop_owner(shop_id));
create policy pos_products_role_insert on public.pos_products
  for insert to authenticated with check (public.pos_is_shop_owner(shop_id));
create policy pos_products_role_update on public.pos_products
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
create policy pos_products_role_delete on public.pos_products
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));
create policy pos_fabrics_role_select on public.pos_fabrics
  for select to authenticated using (public.pos_is_shop_owner(shop_id));
create policy pos_fabrics_role_insert on public.pos_fabrics
  for insert to authenticated with check (public.pos_is_shop_owner(shop_id));
create policy pos_fabrics_role_update on public.pos_fabrics
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
create policy pos_fabrics_role_delete on public.pos_fabrics
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

-- Variants: all read (stock); owner insert/delete; owner+cashier update
-- (trigger below limits cashier to stock_qty only).
create policy pos_product_variants_role_select on public.pos_product_variants
  for select to authenticated using (public.pos_is_shop_member(shop_id));
create policy pos_product_variants_role_insert on public.pos_product_variants
  for insert to authenticated with check (public.pos_is_shop_owner(shop_id));
create policy pos_product_variants_role_update on public.pos_product_variants
  for update to authenticated
  using (public.pos_shop_role(shop_id) in ('owner','cashier'))
  with check (public.pos_shop_role(shop_id) in ('owner','cashier'));
create policy pos_product_variants_role_delete on public.pos_product_variants
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

-- Orders/garments: owner+cashier direct (money); tailor via *_tailor views
-- for reads, but may UPDATE status fields (trigger limits columns).
create policy pos_orders_role_select on public.pos_orders
  for select to authenticated
  using (public.pos_shop_role(shop_id) in ('owner','cashier'));
create policy pos_orders_role_insert on public.pos_orders
  for insert to authenticated
  with check (public.pos_shop_role(shop_id) in ('owner','cashier'));
create policy pos_orders_role_update on public.pos_orders
  for update to authenticated
  using (public.pos_is_shop_member(shop_id))
  with check (public.pos_is_shop_member(shop_id));
create policy pos_orders_role_delete on public.pos_orders
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));
create policy pos_order_garments_role_select on public.pos_order_garments
  for select to authenticated
  using (public.pos_shop_role(shop_id) in ('owner','cashier'));
create policy pos_order_garments_role_insert on public.pos_order_garments
  for insert to authenticated
  with check (public.pos_shop_role(shop_id) in ('owner','cashier'));
create policy pos_order_garments_role_update on public.pos_order_garments
  for update to authenticated
  using (public.pos_is_shop_member(shop_id))
  with check (public.pos_is_shop_member(shop_id));
create policy pos_order_garments_role_delete on public.pos_order_garments
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));
create policy pos_garment_photos_role_select on public.pos_garment_photos
  for select to authenticated using (public.pos_is_shop_member(shop_id));
create policy pos_garment_photos_role_insert on public.pos_garment_photos
  for insert to authenticated with check (public.pos_is_shop_member(shop_id));
create policy pos_garment_photos_role_update on public.pos_garment_photos
  for update to authenticated
  using (public.pos_is_shop_member(shop_id))
  with check (public.pos_is_shop_member(shop_id));
create policy pos_garment_photos_role_delete on public.pos_garment_photos
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

-- Money: owner all; cashier ONLY own rows (no reports aggregate access);
-- tailor nothing.
create policy pos_sales_role_select on public.pos_sales
  for select to authenticated
  using (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and cashier_id = public.pos_my_staff_id(shop_id)));
create policy pos_sales_role_insert on public.pos_sales
  for insert to authenticated
  with check (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and cashier_id = public.pos_my_staff_id(shop_id)));
create policy pos_sales_role_update on public.pos_sales
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and cashier_id = public.pos_my_staff_id(shop_id)))
  with check (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and cashier_id = public.pos_my_staff_id(shop_id)));
create policy pos_sales_role_delete on public.pos_sales
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

create policy pos_sale_items_role_select on public.pos_sale_items
  for select to authenticated
  using (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier' and exists (
            select 1 from public.pos_sales s
             where s.id = sale_id
               and s.cashier_id = public.pos_my_staff_id(shop_id))));
create policy pos_sale_items_role_insert on public.pos_sale_items
  for insert to authenticated
  with check (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier' and exists (
            select 1 from public.pos_sales s
             where s.id = sale_id
               and s.cashier_id = public.pos_my_staff_id(shop_id))));
create policy pos_sale_items_role_update on public.pos_sale_items
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
create policy pos_sale_items_role_delete on public.pos_sale_items
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

create policy pos_payments_role_select on public.pos_payments
  for select to authenticated
  using (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and received_by = public.pos_my_staff_id(shop_id)));
create policy pos_payments_role_insert on public.pos_payments
  for insert to authenticated
  with check (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and received_by = public.pos_my_staff_id(shop_id)));
create policy pos_payments_role_update on public.pos_payments
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
create policy pos_payments_role_delete on public.pos_payments
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

create policy pos_cash_sessions_role_select on public.pos_cash_sessions
  for select to authenticated
  using (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and opened_by = public.pos_my_staff_id(shop_id)));
create policy pos_cash_sessions_role_insert on public.pos_cash_sessions
  for insert to authenticated
  with check (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and opened_by = public.pos_my_staff_id(shop_id)));
create policy pos_cash_sessions_role_update on public.pos_cash_sessions
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and opened_by = public.pos_my_staff_id(shop_id)))
  with check (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and opened_by = public.pos_my_staff_id(shop_id)));
create policy pos_cash_sessions_role_delete on public.pos_cash_sessions
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

-- Refunds: owner all; cashier own pending requests only.
drop policy if exists pos_refunds_select_money on public.pos_refunds;
drop policy if exists pos_refunds_insert_money on public.pos_refunds;
drop policy if exists pos_refunds_update_owner on public.pos_refunds;
drop policy if exists pos_refunds_delete_owner on public.pos_refunds;
create policy pos_refunds_role_select on public.pos_refunds
  for select to authenticated
  using (public.pos_is_shop_owner(shop_id)
      or (public.pos_shop_role(shop_id) = 'cashier'
          and requested_by = public.pos_my_staff_id(shop_id)));
create policy pos_refunds_role_insert on public.pos_refunds
  for insert to authenticated
  with check (status = 'pending'
      and (public.pos_is_shop_owner(shop_id)
        or (public.pos_shop_role(shop_id) = 'cashier'
            and requested_by = public.pos_my_staff_id(shop_id))));
create policy pos_refunds_role_update on public.pos_refunds
  for update to authenticated
  using (public.pos_is_shop_owner(shop_id))
  with check (public.pos_is_shop_owner(shop_id));
create policy pos_refunds_role_delete on public.pos_refunds
  for delete to authenticated using (public.pos_is_shop_owner(shop_id));

-- Stock moves: append-only; owner+cashier read all, tailor own only;
-- insert must be attributed to yourself.
drop policy if exists pos_stock_moves_select_member on public.pos_stock_moves;
drop policy if exists pos_stock_moves_insert_member on public.pos_stock_moves;
create policy pos_stock_moves_role_select on public.pos_stock_moves
  for select to authenticated
  using (public.pos_shop_role(shop_id) in ('owner','cashier')
      or created_by = public.pos_my_staff_id(shop_id));
create policy pos_stock_moves_role_insert on public.pos_stock_moves
  for insert to authenticated
  with check (public.pos_is_shop_member(shop_id)
          and created_by = public.pos_my_staff_id(shop_id));

-- Column guards (RLS is row-level; triggers stop staff editing money/
-- identity columns even on rows they may update).
create or replace function public.pos_guard_variant_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.pos_shop_role(new.shop_id) = 'cashier' and (
       new.shop_id is distinct from old.shop_id
    or new.product_id is distinct from old.product_id
    or new.size is distinct from old.size
    or new.color is distinct from old.color
    or new.sku is distinct from old.sku
    or new.barcode is distinct from old.barcode
    or new.price_override is distinct from old.price_override
    or new.cost_override is distinct from old.cost_override
    or new.low_stock_threshold is distinct from old.low_stock_threshold
    or new.is_active is distinct from old.is_active) then
    raise exception 'cashier may only change stock_qty';
  end if;
  return new;
end $$;
drop trigger if exists pos_guard_variant_update on public.pos_product_variants;
create trigger pos_guard_variant_update
  before update on public.pos_product_variants
  for each row execute function public.pos_guard_variant_update();

create or replace function public.pos_guard_order_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_role text := public.pos_shop_role(new.shop_id);
begin
  if v_role = 'tailor' and (
       new.shop_id is distinct from old.shop_id
    or new.order_no is distinct from old.order_no
    or new.client_txn_id is distinct from old.client_txn_id
    or new.customer_id is distinct from old.customer_id
    or new.measurement_id is distinct from old.measurement_id
    or new.measurement_snapshot is distinct from old.measurement_snapshot
    or new.payment_status is distinct from old.payment_status
    or new.quotation_total is distinct from old.quotation_total
    or new.subtotal is distinct from old.subtotal
    or new.discount_amount is distinct from old.discount_amount
    or new.total_amount is distinct from old.total_amount
    or new.deposit_due is distinct from old.deposit_due
    or new.amount_paid is distinct from old.amount_paid
    or new.created_by is distinct from old.created_by) then
    raise exception 'tailor may only change production status/dates/note';
  end if;
  if v_role = 'cashier' and (
       new.shop_id is distinct from old.shop_id
    or new.order_no is distinct from old.order_no
    or new.client_txn_id is distinct from old.client_txn_id
    or new.customer_id is distinct from old.customer_id
    or new.quotation_total is distinct from old.quotation_total
    or new.subtotal is distinct from old.subtotal
    or new.discount_amount is distinct from old.discount_amount
    or new.total_amount is distinct from old.total_amount
    or new.deposit_due is distinct from old.deposit_due
    or new.created_by is distinct from old.created_by) then
    raise exception 'cashier may not change order totals/identity';
  end if;
  return new;
end $$;
drop trigger if exists pos_guard_order_update on public.pos_orders;
create trigger pos_guard_order_update
  before update on public.pos_orders
  for each row execute function public.pos_guard_order_update();

create or replace function public.pos_guard_garment_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_role text := public.pos_shop_role(new.shop_id);
begin
  if v_role in ('tailor','cashier') and (
       new.shop_id is distinct from old.shop_id
    or new.order_id is distinct from old.order_id
    or new.tailoring_fee is distinct from old.tailoring_fee
    or new.fabric_charge is distinct from old.fabric_charge
    or new.accessories_charge is distinct from old.accessories_charge
    or new.material_cost is distinct from old.material_cost
    or new.labour_cost is distinct from old.labour_cost) then
    raise exception 'staff may not change garment fees/costs';
  end if;
  if v_role = 'tailor' and (
       new.garment_type is distinct from old.garment_type
    or new.design_spec is distinct from old.design_spec
    or new.fabric_source is distinct from old.fabric_source
    or new.fabric_id is distinct from old.fabric_id
    or new.fabric_meters is distinct from old.fabric_meters) then
    raise exception 'tailor may only change garment status/QC/alterations';
  end if;
  return new;
end $$;
drop trigger if exists pos_guard_garment_update on public.pos_order_garments;
create trigger pos_guard_garment_update
  before update on public.pos_order_garments
  for each row execute function public.pos_guard_garment_update();
