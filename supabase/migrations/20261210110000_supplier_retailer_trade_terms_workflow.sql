begin;

-- Versioned, party-scoped supplier-retailer commercial terms.
-- Direct table access stays revoked; all reads/writes go through narrow RPCs.
alter table public.supplier_retailer_trade_terms
  add column if not exists response_note text;

alter table public.supplier_retailer_trade_terms
  drop constraint if exists supplier_retailer_trade_terms_status_check;
alter table public.supplier_retailer_trade_terms
  add constraint supplier_retailer_trade_terms_status_check
  check (status in ('pending','accepted','rejected','revoked','expired','superseded'));

create or replace function public.propose_lokli_supplier_trade_terms(
  p_supplier_organization_id uuid,
  p_retailer_organization_id uuid,
  p_payment_mode text,
  p_credit_days integer default 0,
  p_credit_limit_paise bigint default 0,
  p_cash_discount_percent numeric default 0,
  p_cash_discount_within_days integer default 0,
  p_trade_discount_percent numeric default 0,
  p_minimum_order_value_paise bigint default 0,
  p_freight_terms text default null,
  p_returns_policy text default null,
  p_valid_from date default current_date,
  p_valid_until date default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.is_lokli_org_member(p_supplier_organization_id, 'supplier') then
    raise exception 'Active supplier organisation membership required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.organizations o
    where o.id = p_supplier_organization_id
      and o.organization_type = 'supplier'
      and o.status = 'active'
  ) then
    raise exception 'Active supplier organisation not found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organizations o
    where o.id = p_retailer_organization_id
      and o.organization_type = 'retailer'
      and o.status = 'active'
  ) then
    raise exception 'Active retailer organisation not found' using errcode = '22023';
  end if;
  if p_payment_mode not in ('cash','credit')
     or p_credit_days not between 0 and 365
     or p_credit_limit_paise < 0
     or p_cash_discount_percent not between 0 and 100
     or p_cash_discount_within_days not between 0 and 365
     or p_trade_discount_percent not between 0 and 100
     or p_minimum_order_value_paise < 0
     or p_valid_from is null
     or (p_valid_until is not null and (p_valid_until < p_valid_from or p_valid_until < current_date)) then
    raise exception 'Invalid commercial terms or validity period' using errcode = '22023';
  end if;
  if p_payment_mode = 'credit' and (p_credit_days <= 0 or p_credit_limit_paise <= 0) then
    raise exception 'Credit terms require positive credit days and credit limit' using errcode = '22023';
  end if;

  insert into public.supplier_retailer_trade_terms (
    supplier_organization_id, retailer_organization_id, status, payment_mode,
    credit_days, credit_limit_paise, cash_discount_percent, cash_discount_within_days,
    trade_discount_percent, minimum_order_value_paise, freight_terms, returns_policy,
    valid_from, valid_until
  ) values (
    p_supplier_organization_id, p_retailer_organization_id, 'pending', p_payment_mode,
    p_credit_days, p_credit_limit_paise, p_cash_discount_percent, p_cash_discount_within_days,
    p_trade_discount_percent, p_minimum_order_value_paise,
    nullif(left(btrim(coalesce(p_freight_terms,'')),500),''),
    nullif(left(btrim(coalesce(p_returns_policy,'')),1000),''),
    p_valid_from, p_valid_until
  )
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.respond_lokli_supplier_trade_terms(
  p_trade_terms_id uuid,
  p_action text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_terms public.supplier_retailer_trade_terms%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_action not in ('accept','reject') then
    raise exception 'Action must be accept or reject' using errcode = '22023';
  end if;

  -- Read the immutable party pair first, then serialize all state changes for
  -- this supplier-retailer pair BEFORE taking the row lock. This lock order
  -- avoids two acceptances deadlocking while each tries to update the other's row.
  select * into v_terms
  from public.supplier_retailer_trade_terms
  where id = p_trade_terms_id;
  if not found then raise exception 'Trade terms not found' using errcode = 'P0002'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_terms.supplier_organization_id::text || ':' || v_terms.retailer_organization_id::text,
      0
    )
  );

  select * into v_terms
  from public.supplier_retailer_trade_terms
  where id = p_trade_terms_id
  for update;
  if not found then raise exception 'Trade terms not found' using errcode = 'P0002'; end if;
  if not private.is_lokli_org_member(v_terms.retailer_organization_id, 'retailer') then
    raise exception 'Active retailer organisation membership required to respond' using errcode = '42501';
  end if;
  if v_terms.status <> 'pending' then
    raise exception 'Only pending trade terms can be accepted or rejected' using errcode = '22023';
  end if;
  if p_action = 'accept' then
    if v_terms.valid_from > current_date
       or (v_terms.valid_until is not null and v_terms.valid_until < current_date) then
      raise exception 'Trade terms are not currently within their validity period' using errcode = '22023';
    end if;

    -- Close any older accepted version at the day before this version starts.
    update public.supplier_retailer_trade_terms
    set valid_until = v_terms.valid_from - 1,
        updated_at = now()
    where supplier_organization_id = v_terms.supplier_organization_id
      and retailer_organization_id = v_terms.retailer_organization_id
      and status = 'accepted'
      and id <> v_terms.id
      and valid_from < v_terms.valid_from
      and (valid_until is null or valid_until >= v_terms.valid_from);

    -- Same-day or later accepted versions are retained as history but superseded.
    update public.supplier_retailer_trade_terms
    set status = 'superseded',
        responded_at = coalesce(responded_at, now()),
        updated_at = now()
    where supplier_organization_id = v_terms.supplier_organization_id
      and retailer_organization_id = v_terms.retailer_organization_id
      and status = 'accepted'
      and id <> v_terms.id
      and valid_from >= v_terms.valid_from;

    update public.supplier_retailer_trade_terms
    set status = 'accepted', responded_at = now(), updated_at = now()
    where id = v_terms.id;
  else
    update public.supplier_retailer_trade_terms
    set status = 'rejected', responded_at = now(), updated_at = now()
    where id = v_terms.id;
  end if;
  return true;
end;
$function$;

create or replace function public.revoke_lokli_supplier_trade_terms(
  p_trade_terms_id uuid,
  p_reason text default null
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_terms public.supplier_retailer_trade_terms%rowtype;
  v_allowed boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  -- Share the pair-level lock with acceptance so revocation and acceptance
  -- cannot race into an ambiguous active-terms state.
  select * into v_terms
  from public.supplier_retailer_trade_terms
  where id = p_trade_terms_id;
  if not found then raise exception 'Trade terms not found' using errcode = 'P0002'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_terms.supplier_organization_id::text || ':' || v_terms.retailer_organization_id::text,
      0
    )
  );

  select * into v_terms
  from public.supplier_retailer_trade_terms
  where id = p_trade_terms_id
  for update;
  if not found then raise exception 'Trade terms not found' using errcode = 'P0002'; end if;

  v_allowed :=
    private.is_lokli_org_member(v_terms.supplier_organization_id, 'supplier')
    or private.is_lokli_org_member(v_terms.retailer_organization_id, 'retailer');
  if not v_allowed then
    raise exception 'Active supplier or retailer party membership required' using errcode = '42501';
  end if;
  if v_terms.status not in ('pending','accepted') then
    raise exception 'Only pending or accepted trade terms can be revoked' using errcode = '22023';
  end if;

  update public.supplier_retailer_trade_terms
  set status = 'revoked',
      response_note = nullif(left(btrim(coalesce(p_reason,'')),500),''),
      responded_at = now(),
      updated_at = now()
  where id = v_terms.id;
  return true;
end;
$function$;

create or replace function public.list_lokli_supplier_trade_terms(
  p_organization_id uuid
)
returns table (
  id uuid,
  supplier_organization_id uuid,
  retailer_organization_id uuid,
  status text,
  payment_mode text,
  credit_days integer,
  credit_limit_paise bigint,
  cash_discount_percent numeric,
  cash_discount_within_days integer,
  trade_discount_percent numeric,
  minimum_order_value_paise bigint,
  freight_terms text,
  returns_policy text,
  valid_from date,
  valid_until date,
  responded_at timestamptz,
  response_note text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_type text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.organization_type into v_type
  from public.organizations o
  where o.id = p_organization_id and o.status = 'active';
  if v_type not in ('supplier','retailer')
     or not private.is_lokli_org_member(p_organization_id, v_type) then
    raise exception 'Active party organisation membership required' using errcode = '42501';
  end if;

  return query
    select t.id,t.supplier_organization_id,t.retailer_organization_id,t.status,
      t.payment_mode,t.credit_days,t.credit_limit_paise,t.cash_discount_percent,
      t.cash_discount_within_days,t.trade_discount_percent,t.minimum_order_value_paise,
      t.freight_terms,t.returns_policy,t.valid_from,t.valid_until,t.responded_at,
      t.response_note,t.created_at,t.updated_at
    from public.supplier_retailer_trade_terms t
    where (v_type = 'supplier' and t.supplier_organization_id = p_organization_id)
       or (v_type = 'retailer' and t.retailer_organization_id = p_organization_id)
    order by t.created_at desc;
end;
$function$;


-- Minimal active-organisation directory for starting supplier-retailer terms.
-- Only active counterparties' public business identity fields are returned.
create or replace function public.get_lokli_trade_term_counterparties(
  p_organization_id uuid
)
returns table (id uuid, name text, organization_type text)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_type text;
  v_counterparty_type text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.organization_type into v_type
  from public.organizations o
  where o.id = p_organization_id and o.status = 'active';
  if v_type not in ('supplier','retailer')
     or not private.is_lokli_org_member(p_organization_id, v_type) then
    raise exception 'Active party organisation membership required' using errcode = '42501';
  end if;
  v_counterparty_type := case when v_type = 'supplier' then 'retailer' else 'supplier' end;
  return query
    select o.id,o.name,o.organization_type
    from public.organizations o
    where o.organization_type = v_counterparty_type
      and o.status = 'active'
    order by o.name;
end;
$function$;

revoke all on function public.get_lokli_trade_term_counterparties(uuid) from public, anon;
grant execute on function public.get_lokli_trade_term_counterparties(uuid) to authenticated;

-- Apply the currently accepted and effective terms to every newly created PO,
-- regardless of whether it came from manual reorder or a supplier group-buy flow.
create or replace function private.snapshot_lokli_trade_terms_on_po_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_terms public.supplier_retailer_trade_terms%rowtype;
begin
  select * into v_terms
  from public.supplier_retailer_trade_terms t
  where t.supplier_organization_id = new.supplier_organization_id
    and t.retailer_organization_id = new.buyer_organization_id
    and t.status = 'accepted'
    and t.valid_from <= current_date
    and (t.valid_until is null or t.valid_until >= current_date)
  order by t.valid_from desc, t.created_at desc
  limit 1;

  if found then
    new.trade_terms_id := v_terms.id;
    new.payment_mode_snapshot := v_terms.payment_mode;
    new.credit_days_snapshot := v_terms.credit_days;
    new.credit_limit_paise_snapshot := v_terms.credit_limit_paise;
    new.cash_discount_percent_snapshot := v_terms.cash_discount_percent;
    new.cash_discount_within_days_snapshot := v_terms.cash_discount_within_days;
    new.trade_discount_percent_snapshot := v_terms.trade_discount_percent;
    new.minimum_order_value_paise_snapshot := v_terms.minimum_order_value_paise;
    new.freight_terms_snapshot := v_terms.freight_terms;
    new.returns_policy_snapshot := v_terms.returns_policy;
  end if;
  return new;
end;
$function$;

create or replace function private.guard_lokli_po_trade_terms_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if old.trade_terms_id is distinct from new.trade_terms_id
     or old.payment_mode_snapshot is distinct from new.payment_mode_snapshot
     or old.credit_days_snapshot is distinct from new.credit_days_snapshot
     or old.credit_limit_paise_snapshot is distinct from new.credit_limit_paise_snapshot
     or old.cash_discount_percent_snapshot is distinct from new.cash_discount_percent_snapshot
     or old.cash_discount_within_days_snapshot is distinct from new.cash_discount_within_days_snapshot
     or old.trade_discount_percent_snapshot is distinct from new.trade_discount_percent_snapshot
     or old.minimum_order_value_paise_snapshot is distinct from new.minimum_order_value_paise_snapshot
     or old.freight_terms_snapshot is distinct from new.freight_terms_snapshot
     or old.returns_policy_snapshot is distinct from new.returns_policy_snapshot then
    raise exception 'Purchase order trade terms snapshots are immutable' using errcode = '55000';
  end if;
  return new;
end;
$function$;

drop trigger if exists purchase_orders_snapshot_trade_terms on public.purchase_orders;
create trigger purchase_orders_snapshot_trade_terms
before insert on public.purchase_orders
for each row execute function private.snapshot_lokli_trade_terms_on_po_insert();

drop trigger if exists purchase_orders_guard_trade_terms_snapshot on public.purchase_orders;
create trigger purchase_orders_guard_trade_terms_snapshot
before update on public.purchase_orders
for each row execute function private.guard_lokli_po_trade_terms_snapshot();

revoke all on function public.propose_lokli_supplier_trade_terms(uuid,uuid,text,integer,bigint,numeric,integer,numeric,bigint,text,text,date,date) from public, anon;
revoke all on function public.respond_lokli_supplier_trade_terms(uuid,text) from public, anon;
revoke all on function public.revoke_lokli_supplier_trade_terms(uuid,text) from public, anon;
revoke all on function public.list_lokli_supplier_trade_terms(uuid) from public, anon;
grant execute on function public.propose_lokli_supplier_trade_terms(uuid,uuid,text,integer,bigint,numeric,integer,numeric,bigint,text,text,date,date) to authenticated;
grant execute on function public.respond_lokli_supplier_trade_terms(uuid,text) to authenticated;
grant execute on function public.revoke_lokli_supplier_trade_terms(uuid,text) to authenticated;
grant execute on function public.list_lokli_supplier_trade_terms(uuid) to authenticated;

revoke all on function private.snapshot_lokli_trade_terms_on_po_insert() from public, anon, authenticated;
revoke all on function private.guard_lokli_po_trade_terms_snapshot() from public, anon, authenticated;

commit;
