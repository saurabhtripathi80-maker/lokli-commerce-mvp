begin;
create or replace function private.require_lokli_verified_delivery_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_has_batches boolean;
  v_unfulfilled integer;
begin
  if new.status = 'delivered' and old.status is distinct from new.status then
    select count(*) filter (
      where oi.accepted_quantity > 0
        and oi.fulfilment_status <> 'fulfilled'
    )
    into v_unfulfilled
    from public.store_order_items oi
    where oi.store_order_id = new.id
      and oi.store_id = new.store_id;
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
    else
      if not exists (
        select 1 from public.store_order_delivery_verifications v
        where v.store_order_id = new.id
          and v.store_id = new.store_id
          and v.verified_at is not null
      ) then
        raise exception 'Customer OTP verification is required before delivery completion'
          using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function private.require_lokli_verified_delivery_completion()
  from public, anon, authenticated;
drop trigger if exists require_lokli_verified_delivery_completion on public.store_orders;
create trigger require_lokli_verified_delivery_completion
before update of status on public.store_orders
for each row
execute function private.require_lokli_verified_delivery_completion();
commit;
