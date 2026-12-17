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

-- ============================================================================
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
