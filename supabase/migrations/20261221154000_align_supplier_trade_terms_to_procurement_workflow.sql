-- The trade-terms workflow uses cash/credit modes and free-text freight/returns
-- descriptions. Keep the dev contract compatible with existing supplier tests
-- while enforcing bounded percentages, days, text lengths and credit consistency.
alter table public.supplier_retailer_trade_terms
  drop constraint if exists supplier_retailer_trade_terms_payment_mode_check,
  drop constraint if exists supplier_retailer_trade_terms_freight_terms_check,
  drop constraint if exists supplier_retailer_trade_terms_returns_policy_check;

alter table public.supplier_retailer_trade_terms
  add constraint supplier_retailer_trade_terms_payment_mode_check
    check (payment_mode = any (array['cash','credit','advance','cash_on_delivery']::text[])),
  add constraint supplier_retailer_trade_terms_freight_terms_check
    check (freight_terms is null or length(freight_terms) <= 500),
  add constraint supplier_retailer_trade_terms_returns_policy_check
    check (returns_policy is null or length(returns_policy) <= 1000);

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
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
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
    where o.id = p_supplier_organization_id and o.organization_type = 'supplier' and o.status = 'active'
  ) then
    raise exception 'Active supplier organisation not found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organizations o
    where o.id = p_retailer_organization_id and o.organization_type = 'retailer' and o.status = 'active'
  ) then
    raise exception 'Active retailer organisation not found' using errcode = '22023';
  end if;
  if p_supplier_organization_id = p_retailer_organization_id
     or p_payment_mode not in ('cash','credit','advance','cash_on_delivery')
     or p_credit_days not between 0 and 90
     or p_credit_limit_paise < 0
     or p_cash_discount_percent not between 0 and 10
     or p_cash_discount_within_days not between 0 and 30
     or p_trade_discount_percent not between 0 and 50
     or p_minimum_order_value_paise < 0
     or length(coalesce(p_freight_terms,'')) > 500
     or length(coalesce(p_returns_policy,'')) > 1000
     or (p_cash_discount_percent = 0 and p_cash_discount_within_days <> 0)
     or (p_cash_discount_percent > 0 and p_cash_discount_within_days = 0)
     or (p_payment_mode = 'credit' and (p_credit_days <= 0 or p_credit_limit_paise <= 0))
     or (p_payment_mode <> 'credit' and p_credit_days <> 0)
     or p_valid_from is null
     or (p_valid_until is not null and (p_valid_until < p_valid_from or p_valid_until < current_date)) then
    raise exception 'Invalid commercial terms or validity period' using errcode = '22023';
  end if;

  insert into public.supplier_retailer_trade_terms (
    supplier_organization_id, retailer_organization_id, proposed_by, status, payment_mode,
    credit_days, credit_limit_paise, cash_discount_percent, cash_discount_within_days,
    trade_discount_percent, minimum_order_value_paise, freight_terms, returns_policy,
    valid_from, valid_until
  ) values (
    p_supplier_organization_id, p_retailer_organization_id, v_actor, 'pending', p_payment_mode,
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
