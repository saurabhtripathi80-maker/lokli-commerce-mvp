begin;

-- Financial terms are controlled by organisation owners/admins, not operational staff.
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
  if not private.has_org_role(p_supplier_organization_id, array['owner','admin']::text[]) then
    raise exception 'Only supplier owners or admins can propose commercial terms' using errcode = '42501';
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
  if not private.has_org_role(v_terms.retailer_organization_id, array['owner','admin']::text[]) then
    raise exception 'Only retailer owners or admins can accept or reject commercial terms' using errcode = '42501';
  end if;
  if v_terms.status <> 'pending' then
    raise exception 'Only pending trade terms can be accepted or rejected' using errcode = '22023';
  end if;
  if p_action = 'accept' then
    if v_terms.valid_from > current_date
       or (v_terms.valid_until is not null and v_terms.valid_until < current_date) then
      raise exception 'Trade terms are not currently within their validity period' using errcode = '22023';
    end if;

    update public.supplier_retailer_trade_terms
    set valid_until = v_terms.valid_from - 1,
        updated_at = now()
    where supplier_organization_id = v_terms.supplier_organization_id
      and retailer_organization_id = v_terms.retailer_organization_id
      and status = 'accepted'
      and id <> v_terms.id
      and valid_from < v_terms.valid_from
      and (valid_until is null or valid_until >= v_terms.valid_from);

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
  if not (
    private.has_org_role(v_terms.supplier_organization_id, array['owner','admin']::text[])
    or private.has_org_role(v_terms.retailer_organization_id, array['owner','admin']::text[])
  ) then
    raise exception 'Only a supplier or retailer owner/admin can revoke commercial terms' using errcode = '42501';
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

commit;
