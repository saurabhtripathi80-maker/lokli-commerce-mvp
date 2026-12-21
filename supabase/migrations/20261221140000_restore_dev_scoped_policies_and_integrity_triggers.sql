-- Bring production's fresh replay in line with the active dev schema's scoped
-- membership/catalogue protections and the integrity triggers used by Lokli.
-- The policies below are tenant/role scoped; public reads are limited to active,
-- time-valid marketplace data.

create or replace function private.validate_retailer_assortment()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  org_type text;
  sku_is_active boolean;
begin
  select o.organization_type into org_type
  from public.organizations o
  where o.id = new.retailer_organization_id;

  if org_type is distinct from 'retailer' then
    raise exception 'Assortments can only belong to retailer organizations'
      using errcode = '23514';
  end if;

  select (s.status = 'active' and p.status = 'active')
    into sku_is_active
  from public.product_skus s
  join public.products p on p.id = s.product_id
  where s.id = new.sku_id;

  if sku_is_active is distinct from true then
    raise exception 'Only active product SKUs can be added to a retailer assortment'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

create or replace function private.prevent_self_membership_role_change()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if (select auth.uid()) = old.user_id and new.role is distinct from old.role then
    raise exception 'Users cannot change their own organization role' using errcode = '42501';
  end if;
  return new;
end;
$function$;

create or replace function private.set_catalogue_updated_at()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

create or replace function private.prevent_product_category_cycles()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  creates_cycle boolean := false;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'A product category cannot be its own parent'
      using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' then
    with recursive descendants(id) as (
      select c.id from public.product_categories c where c.parent_id = old.id
      union
      select c.id from public.product_categories c join descendants d on c.parent_id = d.id
    )
    select exists (select 1 from descendants d where d.id = new.parent_id)
      into creates_cycle;

    if creates_cycle then
      raise exception 'Category hierarchy cycle is not allowed'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

create or replace function private.apply_lokli_trade_invoice_due_date()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_po public.purchase_orders%rowtype;
begin
  if new.due_date is not null then return new; end if;
  select * into v_po from public.purchase_orders where id = new.purchase_order_id;
  if not found then return new; end if;

  if v_po.payment_mode_snapshot = 'credit' and coalesce(v_po.credit_days_snapshot, 0) > 0 then
    new.due_date := new.invoice_date + v_po.credit_days_snapshot;
  elsif v_po.payment_mode_snapshot in ('advance', 'cash_on_delivery') then
    new.due_date := new.invoice_date;
  end if;
  return new;
end;
$function$;

create or replace function public.accept_lokli_store_invitation(p_membership_id uuid)
returns boolean
language plpgsql
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_updated_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  update public.store_memberships
     set status = 'active', updated_at = now()
   where id = p_membership_id
     and user_id = v_user_id
     and status = 'invited';

  get diagnostics v_updated_count = row_count;
  return v_updated_count = 1;
end;
$function$;
revoke all on function public.accept_lokli_store_invitation(uuid) from public, anon;
grant execute on function public.accept_lokli_store_invitation(uuid) to authenticated;

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $function$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select * from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name = 'public' then
      begin
        select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
        execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception when others then
        raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
    end if;
  end loop;
end;
$function$;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();

drop trigger if exists prevent_self_organization_role_change on public.organization_memberships;
create trigger prevent_self_organization_role_change before update on public.organization_memberships
for each row execute function private.prevent_self_membership_role_change();

drop trigger if exists store_memberships_prevent_self_role_change on public.store_memberships;
create trigger store_memberships_prevent_self_role_change before update on public.store_memberships
for each row execute function private.prevent_self_membership_role_change();

drop trigger if exists product_categories_set_updated_at on public.product_categories;
create trigger product_categories_set_updated_at before insert or update on public.product_categories
for each row execute function private.set_catalogue_updated_at();

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at before insert or update on public.products
for each row execute function private.set_catalogue_updated_at();

drop trigger if exists product_skus_set_updated_at on public.product_skus;
create trigger product_skus_set_updated_at before insert or update on public.product_skus
for each row execute function private.set_catalogue_updated_at();

drop trigger if exists retailer_assortments_set_updated_at on public.retailer_assortments;
create trigger retailer_assortments_set_updated_at before insert or update on public.retailer_assortments
for each row execute function private.set_catalogue_updated_at();

drop trigger if exists store_product_offers_set_updated_at on public.store_product_offers;
create trigger store_product_offers_set_updated_at before insert or update on public.store_product_offers
for each row execute function private.set_catalogue_updated_at();

drop trigger if exists product_categories_prevent_cycles on public.product_categories;
create trigger product_categories_prevent_cycles before insert or update of parent_id on public.product_categories
for each row execute function private.prevent_product_category_cycles();

drop trigger if exists retailer_assortments_validate on public.retailer_assortments;
create trigger retailer_assortments_validate before insert or update of retailer_organization_id, sku_id, status on public.retailer_assortments
for each row execute function private.validate_retailer_assortment();

drop trigger if exists store_product_offers_validate on public.store_product_offers;
create trigger store_product_offers_validate before insert or update of store_id, sku_id, status on public.store_product_offers
for each row execute function private.validate_store_product_offer();

drop trigger if exists apply_lokli_trade_terms_to_purchase_order on public.purchase_orders;
create trigger apply_lokli_trade_terms_to_purchase_order before insert on public.purchase_orders
for each row execute function private.apply_lokli_trade_terms_to_purchase_order();

drop trigger if exists apply_lokli_trade_invoice_due_date on public.purchase_supplier_invoices;
create trigger apply_lokli_trade_invoice_due_date before insert on public.purchase_supplier_invoices
for each row execute function private.apply_lokli_trade_invoice_due_date();

drop policy if exists organizations_update_admins on public.organizations;
create policy organizations_update_admins on public.organizations for update to authenticated
using (private.has_org_role(id, array['owner','admin']::text[]))
with check (private.has_org_role(id, array['owner','admin']::text[]));

drop policy if exists organization_memberships_select_self_or_admin on public.organization_memberships;
create policy organization_memberships_select_self_or_admin on public.organization_memberships for select to authenticated
using (user_id = (select auth.uid()) or private.has_org_role(organization_id, array['owner','admin']::text[]));

drop policy if exists organization_memberships_delete_admin_non_owner on public.organization_memberships;
create policy organization_memberships_delete_admin_non_owner on public.organization_memberships for delete to authenticated
using (role <> 'owner' and private.has_org_role(organization_id, array['owner','admin']::text[]));

drop policy if exists stores_insert_org_admins on public.stores;
create policy stores_insert_org_admins on public.stores for insert to authenticated
with check (created_by = (select auth.uid()) and private.has_org_role(organization_id, array['owner','admin']::text[]));

drop policy if exists organizations_select_members_or_creator on public.organizations;
create policy organizations_select_members_or_creator on public.organizations for select to authenticated
using (private.has_org_role(id, array['owner','admin','manager','staff','viewer']::text[])
  or (created_by = (select auth.uid()) and status = 'pending'));

drop policy if exists stores_delete_org_admins on public.stores;
create policy stores_delete_org_admins on public.stores for delete to authenticated
using (private.has_org_role(organization_id, array['owner','admin']::text[]));

drop policy if exists store_memberships_select_self_or_managers on public.store_memberships;
create policy store_memberships_select_self_or_managers on public.store_memberships for select to authenticated
using (user_id = (select auth.uid())
  or private.has_org_role(organization_id, array['owner','admin']::text[])
  or private.has_store_role(store_id, array['owner','admin','manager']::text[]));

drop policy if exists store_memberships_delete_org_or_store_admins on public.store_memberships;
create policy store_memberships_delete_org_or_store_admins on public.store_memberships for delete to authenticated
using (role <> 'owner'
  and (private.has_org_role(organization_id, array['owner','admin']::text[])
    or private.has_store_role(store_id, array['owner','admin']::text[])));

drop policy if exists store_memberships_insert_org_or_store_admins on public.store_memberships;
create policy store_memberships_insert_org_or_store_admins on public.store_memberships for insert to authenticated
with check (
  created_by = (select auth.uid())
  and (
    (role <> all (array['owner','admin']::text[])
      and (private.has_org_role(organization_id, array['owner','admin']::text[])
        or private.has_store_role(store_id, array['owner','admin']::text[])))
    or
    (role = any (array['owner','admin']::text[])
      and (private.has_org_role(organization_id, array['owner']::text[])
        or private.has_store_role(store_id, array['owner']::text[])))
  )
);

drop policy if exists product_categories_public_active_select on public.product_categories;
create policy product_categories_public_active_select on public.product_categories for select to anon, authenticated
using (is_active = true);

drop policy if exists market_group_buy_campaign_public_read on public.market_group_buy_campaigns;
create policy market_group_buy_campaign_public_read on public.market_group_buy_campaigns for select to anon, authenticated
using (status = 'active' and starts_at <= now() and ends_at > now());

drop policy if exists market_group_buy_item_public_read on public.market_group_buy_items;
create policy market_group_buy_item_public_read on public.market_group_buy_items for select to anon, authenticated
using (exists (
  select 1 from public.market_group_buy_campaigns c
  where c.id = market_group_buy_items.campaign_id
    and c.status = 'active' and c.starts_at <= now() and c.ends_at > now()
));

drop policy if exists supplier_retailer_terms_read_participants on public.supplier_retailer_trade_terms;
create policy supplier_retailer_terms_read_participants on public.supplier_retailer_trade_terms for select to authenticated
using (
  exists (select 1 from public.organization_memberships m
    where m.organization_id = supplier_retailer_trade_terms.supplier_organization_id
      and m.user_id = (select auth.uid()) and m.status = 'active')
  or
  exists (select 1 from public.organization_memberships m
    where m.organization_id = supplier_retailer_trade_terms.retailer_organization_id
      and m.user_id = (select auth.uid()) and m.status = 'active')
);

drop policy if exists supplier_retailer_terms_supplier_insert on public.supplier_retailer_trade_terms;
create policy supplier_retailer_terms_supplier_insert on public.supplier_retailer_trade_terms for insert to authenticated
with check (
  proposed_by = (select auth.uid()) and status = 'proposed'
  and responded_by is null and responded_at is null
  and exists (
    select 1 from public.organizations o
    join public.organization_memberships m on m.organization_id = o.id
    where o.id = supplier_retailer_trade_terms.supplier_organization_id
      and o.organization_type = 'supplier' and o.status = 'active'
      and m.user_id = (select auth.uid()) and m.status = 'active'
      and m.role = any (array['owner','admin','manager']::text[])
  )
  and exists (
    select 1 from public.organizations o
    where o.id = supplier_retailer_trade_terms.retailer_organization_id
      and o.organization_type = 'retailer' and o.status = 'active'
  )
);

drop policy if exists supplier_retailer_terms_retailer_respond on public.supplier_retailer_trade_terms;
create policy supplier_retailer_terms_retailer_respond on public.supplier_retailer_trade_terms for update to authenticated
using (
  status = 'proposed'
  and exists (
    select 1 from public.organization_memberships m
    where m.organization_id = supplier_retailer_trade_terms.retailer_organization_id
      and m.user_id = (select auth.uid()) and m.status = 'active'
      and m.role = any (array['owner','admin','manager']::text[])
  )
)
with check (
  status = any (array['accepted','rejected']::text[])
  and responded_by = (select auth.uid()) and responded_at is not null
  and exists (
    select 1 from public.organization_memberships m
    where m.organization_id = supplier_retailer_trade_terms.retailer_organization_id
      and m.user_id = (select auth.uid()) and m.status = 'active'
      and m.role = any (array['owner','admin','manager']::text[])
  )
);
