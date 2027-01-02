alter table public.inventory_batches add column if not exists unit_cost_paise bigint;
alter table public.inventory_batches drop constraint if exists inventory_batches_unit_cost_paise_check;
alter table public.inventory_batches add constraint inventory_batches_unit_cost_paise_check check(unit_cost_paise is null or unit_cost_paise>=0);
create table if not exists public.inventory_batch_consumptions (
 id uuid primary key default gen_random_uuid(), movement_id uuid not null references public.inventory_movements(id) on delete cascade,
 batch_id uuid not null references public.inventory_batches(id) on delete restrict, store_id uuid not null references public.stores(id) on delete restrict,
 sku_id uuid not null references public.product_skus(id) on delete restrict, quantity numeric(14,3) not null check(quantity>0),
 unit_cost_paise bigint, cost_total_paise bigint, created_at timestamptz not null default now(), unique(movement_id,batch_id),
 check((unit_cost_paise is null and cost_total_paise is null) or (unit_cost_paise>=0 and cost_total_paise>=0))
);
create index if not exists inventory_batch_consumptions_store_idx on public.inventory_batch_consumptions(store_id,created_at desc);
alter table public.inventory_batch_consumptions enable row level security;
revoke all on public.inventory_batch_consumptions from public,anon,authenticated;
create or replace function private.set_lokli_inventory_batch_cost()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_cost bigint;
begin
 if new.unit_cost_paise is not null then return new; end if;
 if new.purchase_invoice_grn_item_id is not null then
  select case when (quantity+free_quantity)>0 then round(taxable_amount_paise/(quantity+free_quantity))::bigint end into v_cost
  from public.purchase_invoice_grn_items where id=new.purchase_invoice_grn_item_id;
 elsif new.goods_receipt_item_id is not null then
  select poi.unit_price_paise into v_cost from public.purchase_goods_receipt_items gri join public.purchase_order_items poi on poi.id=gri.purchase_order_item_id where gri.id=new.goods_receipt_item_id;
 end if;
 new.unit_cost_paise:=v_cost; return new;
end; $$;
revoke all on function private.set_lokli_inventory_batch_cost() from public,anon,authenticated;
drop trigger if exists lokli_inventory_batch_cost_snapshot on public.inventory_batches;
create trigger lokli_inventory_batch_cost_snapshot before insert on public.inventory_batches for each row execute function private.set_lokli_inventory_batch_cost();
update public.inventory_batches b set unit_cost_paise=case
 when b.purchase_invoice_grn_item_id is not null then (select case when (i.quantity+i.free_quantity)>0 then round(i.taxable_amount_paise/(i.quantity+i.free_quantity))::bigint end from public.purchase_invoice_grn_items i where i.id=b.purchase_invoice_grn_item_id)
 when b.goods_receipt_item_id is not null then (select poi.unit_price_paise from public.purchase_goods_receipt_items gri join public.purchase_order_items poi on poi.id=gri.purchase_order_item_id where gri.id=b.goods_receipt_item_id)
 else null end
where b.unit_cost_paise is null and (b.purchase_invoice_grn_item_id is not null or b.goods_receipt_item_id is not null);
create or replace function private.consume_lokli_inventory_batches()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_remaining numeric(14,3); v_batch record; v_take numeric(14,3);
begin
 if new.on_hand_delta>=0 or new.reference_type='batch_expiry_writeoff' then return new; end if;
 v_remaining:=abs(new.on_hand_delta);
 for v_batch in
  select b.id,b.remaining_quantity,b.unit_cost_paise from public.inventory_batches b
  where b.store_id=new.store_id and b.sku_id=new.sku_id and b.remaining_quantity>0
   and ((new.movement_type in ('sale','fulfilment') and (b.expires_on is null or b.expires_on>=((now() at time zone 'Asia/Kolkata')::date)))
    or (new.movement_type='expiry' and b.expires_on<=((now() at time zone 'Asia/Kolkata')::date)) or new.movement_type in ('damage','adjustment'))
  order by b.expires_on asc nulls last,b.created_at asc,b.id for update
 loop
  exit when v_remaining<=0; v_take:=least(v_remaining,v_batch.remaining_quantity);
  update public.inventory_batches set remaining_quantity=remaining_quantity-v_take where id=v_batch.id;
  if new.movement_type in ('sale','fulfilment') then
   insert into public.inventory_batch_consumptions(movement_id,batch_id,store_id,sku_id,quantity,unit_cost_paise,cost_total_paise)
   values(new.id,v_batch.id,new.store_id,new.sku_id,v_take,v_batch.unit_cost_paise,case when v_batch.unit_cost_paise is null then null else round(v_batch.unit_cost_paise*v_take)::bigint end)
   on conflict(movement_id,batch_id) do nothing;
  end if;
  v_remaining:=v_remaining-v_take;
 end loop;
 return new;
end; $$;
