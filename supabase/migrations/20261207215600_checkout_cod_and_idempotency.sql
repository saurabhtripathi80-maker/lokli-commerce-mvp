alter table public.checkout_groups
  add column if not exists checkout_request_id uuid,
  add column if not exists payment_method text;

create unique index if not exists checkout_groups_customer_request_uidx
  on public.checkout_groups(customer_id, checkout_request_id)
  where checkout_request_id is not null;

alter table public.checkout_groups
  drop constraint if exists checkout_groups_payment_method_check;
alter table public.checkout_groups
  add constraint checkout_groups_payment_method_check
  check (payment_method is null or payment_method in ('cod'));

create or replace function public.place_lokli_checkout_v2(
  p_address_id uuid,
  p_customer_note text default null,
  p_payment_method text default 'cod',
  p_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_customer_id uuid := (select auth.uid());
  v_existing public.checkout_groups%rowtype;
  v_result jsonb;
begin
  if v_customer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'Checkout request ID is required' using errcode = '22023';
  end if;
  if p_payment_method is distinct from 'cod' then
    raise exception 'Only Cash on Delivery is currently available. Online payment is not enabled.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_customer_id::text || ':' || p_request_id::text, 0)
  );

  select * into v_existing
  from public.checkout_groups
  where customer_id = v_customer_id and checkout_request_id = p_request_id;

  if found then
    return pg_catalog.jsonb_build_object(
      'checkout_group_id', v_existing.id,
      'checkout_number', v_existing.checkout_number,
      'customer_id', v_existing.customer_id,
      'item_subtotal_paise', v_existing.item_subtotal_paise,
      'tax_total_paise', v_existing.tax_total_paise,
      'delivery_total_paise', v_existing.delivery_total_paise,
      'grand_total_paise', v_existing.grand_total_paise,
      'payment_method', v_existing.payment_method,
      'payment_status', v_existing.payment_status,
      'idempotent_replay', true,
      'store_orders', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'store_order_id', so.id,
          'store_id', so.store_id,
          'order_number', so.order_number,
          'item_subtotal_paise', so.item_subtotal_paise,
          'tax_total_paise', so.tax_total_paise,
          'delivery_fee_paise', so.delivery_fee_paise,
          'payment_status', so.payment_status
        ) order by so.created_at)
        from public.store_orders so where so.checkout_group_id = v_existing.id
      ), '[]'::jsonb)
    );
  end if;

  v_result := public.place_lokli_checkout(p_address_id, p_customer_note);

  update public.checkout_groups
  set checkout_request_id = p_request_id,
      payment_method = 'cod',
      payment_status = 'cod_due',
      updated_at = pg_catalog.now()
  where id = (v_result->>'checkout_group_id')::uuid
    and customer_id = v_customer_id;

  update public.store_orders
  set payment_status = 'cod_due',
      updated_at = pg_catalog.now()
  where checkout_group_id = (v_result->>'checkout_group_id')::uuid
    and customer_id = v_customer_id;

  return v_result || pg_catalog.jsonb_build_object(
    'payment_method', 'cod',
    'payment_status', 'cod_due',
    'idempotent_replay', false
  );
end;
$function$;

revoke all on function public.place_lokli_checkout_v2(uuid, text, text, uuid) from public, anon;
grant execute on function public.place_lokli_checkout_v2(uuid, text, text, uuid) to authenticated;
