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
