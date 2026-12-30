-- Testing-only delivery completion. This endpoint is hard-bound to lokli-dev's JWT issuer;
-- production JWTs cannot execute it. OTP verification remains enforced outside lokli-dev.
create or replace function public.complete_lokli_delivery_test_mode(
  p_store_order_id uuid,
  p_recipient_name text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_issuer text := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'iss',
    ''
  );
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v_issuer <> 'https://bfjbotflpnpaxqdobjwv.supabase.co/auth/v1' then
    raise exception 'One-click delivery completion is enabled only in the Lokli development project' using errcode = '42501';
  end if;
  if p_store_order_id is null then
    raise exception 'Store order is required' using errcode = '22023';
  end if;
  if p_recipient_name is not null and pg_catalog.length(pg_catalog.btrim(p_recipient_name)) > 120 then
    raise exception 'Recipient name must be 120 characters or fewer' using errcode = '22023';
  end if;
  if p_note is not null and pg_catalog.length(pg_catalog.btrim(p_note)) > 500 then
    raise exception 'Delivery note must be 500 characters or fewer' using errcode = '22023';
  end if;

  select * into v_order
  from public.store_orders
  where id = p_store_order_id
  for update;
  if not found then
    raise exception 'Store order not found' using errcode = 'P0002';
  end if;
  if v_order.delivery_assignee_user_id is distinct from v_user
     and not private.has_store_permission(v_order.store_id, 'orders.manage') then
    raise exception 'Only the assigned delivery member or store manager can complete this delivery' using errcode = '42501';
  end if;
  if v_order.status <> 'out_for_delivery' or v_order.billing_status <> 'billed' then
    raise exception 'Only billed orders already out for delivery can be marked delivered' using errcode = '23514';
  end if;

  update public.store_order_delivery_batch_items
  set status = 'delivered', delivered_quantity = quantity, updated_at = pg_catalog.now()
  where store_order_id = v_order.id and store_id = v_order.store_id;

  update public.store_order_delivery_batches
  set status = 'delivered', delivered_at = coalesce(delivered_at, pg_catalog.now()), updated_at = pg_catalog.now()
  where store_order_id = v_order.id and store_id = v_order.store_id
    and status = 'out_for_delivery';

  update public.store_order_items
  set fulfilment_status = 'fulfilled'
  where store_order_id = v_order.id and store_id = v_order.store_id
    and accepted_quantity > 0 and fulfilment_status in ('billed', 'fulfilled');

  update public.store_orders
  set status = 'delivered', delivered_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where id = v_order.id and store_id = v_order.store_id;

  insert into public.store_order_events(
    store_order_id, store_id, event_type, previous_status, new_status, note, metadata, created_by
  ) values (
    v_order.id, v_order.store_id, 'delivered', v_order.status, 'delivered',
    nullif(pg_catalog.btrim(p_note), ''),
    pg_catalog.jsonb_build_object(
      'completion_channel', 'dev_test_mode',
      'otp_verified', false,
      'test_mode', true,
      'recipient_name', nullif(pg_catalog.btrim(p_recipient_name), '')
    ),
    v_user
  );

  return pg_catalog.jsonb_build_object(
    'store_order_id', v_order.id,
    'status', 'delivered',
    'test_mode', true,
    'otp_required', false,
    'delivered_at', pg_catalog.now()
  );
end;
$function$;

revoke all on function public.complete_lokli_delivery_test_mode(uuid, text, text) from public, anon;
grant execute on function public.complete_lokli_delivery_test_mode(uuid, text, text) to authenticated;

-- Keep all fulfilment checks. Only the OTP proof check is skipped for JWTs
-- issued by lokli-dev; the production project continues to require OTP.
create or replace function private.require_lokli_verified_delivery_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_has_batches boolean;
  v_unfulfilled integer;
  v_issuer text := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'iss',
    ''
  );
  v_dev_test_mode boolean := v_issuer = 'https://bfjbotflpnpaxqdobjwv.supabase.co/auth/v1';
begin
  if new.status = 'delivered' and old.status is distinct from new.status then
    select count(*) filter (
      where oi.accepted_quantity > 0 and oi.fulfilment_status <> 'fulfilled'
    )
    into v_unfulfilled
    from public.store_order_items oi
    where oi.store_order_id = new.id and oi.store_id = new.store_id;

    if coalesce(v_unfulfilled, 0) > 0 then
      raise exception 'Every accepted item quantity must be fulfilled before delivery completion'
        using errcode = '23514';
    end if;

    select exists (
      select 1 from public.store_order_delivery_batches b
      where b.store_order_id = new.id and b.store_id = new.store_id
    ) into v_has_batches;

    if v_has_batches then
      if exists (
        select 1
        from public.store_order_items oi
        where oi.store_order_id = new.id
          and oi.store_id = new.store_id
          and oi.accepted_quantity > 0
          and coalesce((
            select sum(bi.delivered_quantity)
            from public.store_order_delivery_batch_items bi
            join public.store_order_delivery_batches b
              on b.id = bi.batch_id
             and b.store_order_id = bi.store_order_id
             and b.store_id = bi.store_id
            where bi.store_order_item_id = oi.id
              and bi.store_order_id = new.id
              and bi.store_id = new.store_id
              and bi.status = 'delivered'
              and b.status = 'delivered'
          ), 0) < oi.accepted_quantity
      ) then
        raise exception 'Every accepted item quantity must be included in a delivered batch'
          using errcode = '23514';
      end if;

      if not v_dev_test_mode and exists (
        select 1
        from public.store_order_items oi
        where oi.store_order_id = new.id
          and oi.store_id = new.store_id
          and oi.accepted_quantity > 0
          and coalesce((
            select sum(bi.delivered_quantity)
            from public.store_order_delivery_batch_items bi
            join public.store_order_delivery_batches b
              on b.id = bi.batch_id
             and b.store_order_id = bi.store_order_id
             and b.store_id = bi.store_id
            join public.store_order_delivery_batch_verifications v
              on v.batch_id = b.id
             and v.store_order_id = b.store_order_id
             and v.store_id = b.store_id
            where bi.store_order_item_id = oi.id
              and bi.store_order_id = new.id
              and bi.store_id = new.store_id
              and bi.status = 'delivered'
              and b.status = 'delivered'
              and v.verified_at is not null
          ), 0) < oi.accepted_quantity
      ) then
        raise exception 'Customer OTP verification is required for every delivered batch'
          using errcode = '23514';
      end if;
    elsif not v_dev_test_mode and not exists (
      select 1 from public.store_order_delivery_verifications v
      where v.store_order_id = new.id
        and v.store_id = new.store_id
        and v.verified_at is not null
    ) then
      raise exception 'Customer OTP verification is required before delivery completion'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function private.require_lokli_verified_delivery_completion()
  from public, anon, authenticated;
