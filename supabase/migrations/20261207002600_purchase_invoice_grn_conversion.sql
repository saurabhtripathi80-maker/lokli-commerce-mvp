begin;

create table if not exists public.purchase_invoice_grns (
  id uuid primary key default gen_random_uuid(),
  grn_number text not null unique,
  intake_id uuid not null unique references public.purchase_invoice_intakes(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  supplier_name text not null,
  supplier_gstin text,
  invoice_number text not null,
  invoice_date date not null,
  invoice_total_paise bigint not null check(invoice_total_paise>=0),
  subtotal_paise bigint not null check(subtotal_paise>=0),
  tax_paise bigint not null check(tax_paise>=0),
  other_charges_paise bigint not null default 0,
  discount_paise bigint not null default 0,
  received_by uuid not null references auth.users(id),
  received_at timestamptz not null default now(),
  idempotency_key uuid not null unique
);
create table if not exists public.purchase_invoice_grn_items (
  id uuid primary key default gen_random_uuid(),
  grn_id uuid not null references public.purchase_invoice_grns(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  product_name_snapshot text not null,
  sku_code_snapshot text not null,
  hsn_code text,
  quantity numeric(14,3) not null check(quantity>0),
  free_quantity numeric(14,3) not null default 0 check(free_quantity>=0),
  unit_rate_paise bigint not null check(unit_rate_paise>=0),
  gst_rate numeric(5,2) not null check(gst_rate>=0 and gst_rate<=100),
  batch_number text not null,
  manufactured_on date,
  expires_on date,
  taxable_amount_paise bigint not null check(taxable_amount_paise>=0),
  tax_amount_paise bigint not null check(tax_amount_paise>=0),
  line_total_paise bigint not null check(line_total_paise>=0),
  created_at timestamptz not null default now(),
  check(expires_on is null or manufactured_on is null or expires_on>=manufactured_on)
);
alter table public.purchase_invoice_grns enable row level security;
alter table public.purchase_invoice_grn_items enable row level security;
revoke all on public.purchase_invoice_grns,public.purchase_invoice_grn_items from anon,authenticated;
grant select on public.purchase_invoice_grns,public.purchase_invoice_grn_items to authenticated;
drop policy if exists purchase_invoice_grns_store_read on public.purchase_invoice_grns;
create policy purchase_invoice_grns_store_read on public.purchase_invoice_grns for select to authenticated
using(private.has_store_permission(store_id,'inventory.read'));
drop policy if exists purchase_invoice_grn_items_store_read on public.purchase_invoice_grn_items;
create policy purchase_invoice_grn_items_store_read on public.purchase_invoice_grn_items for select to authenticated
using(private.has_store_permission(store_id,'inventory.read'));

create or replace function public.convert_lokli_purchase_invoice_to_grn(
 p_intake_id uuid,
 p_idempotency_key uuid
) returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 v_user uuid := auth.uid();
 v_intake public.purchase_invoice_intakes%rowtype;
 v_data jsonb;
 v_line jsonb;
 v_lines jsonb;
 v_sku uuid;
 v_qty numeric;
 v_free numeric;
 v_rate numeric;
 v_gst numeric;
 v_taxable bigint;
 v_tax bigint;
 v_line_total bigint;
 v_grn_id uuid := gen_random_uuid();
 v_grn_number text;
 v_item_id uuid;
 v_batch_id uuid;
 v_movement_id uuid;
 v_movement jsonb;
 v_fy text;
 v_subtotal bigint := 0;
 v_total_tax bigint := 0;
 v_total bigint;
 v_expected bigint;
 v_other bigint;
 v_discount bigint;
 v_receipt_count integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
 select * into v_intake from public.purchase_invoice_intakes where id=p_intake_id for update;
 if not found then raise exception 'Purchase invoice not found'; end if;
 if not private.has_store_permission(v_intake.store_id,'inventory.adjust') then
   raise exception 'Inventory adjustment permission required' using errcode='42501';
 end if;
 if v_intake.status='converted_to_grn' then
   select id,grn_number into v_grn_id,v_grn_number from public.purchase_invoice_grns where intake_id=p_intake_id;
   return jsonb_build_object('status','converted_to_grn','grn_id',v_grn_id,'grn_number',v_grn_number,'already_converted',true);
 end if;
 if v_intake.status<>'approved' or v_intake.reviewed_by is null then
   raise exception 'Invoice must be explicitly reviewed and approved before GRN';
 end if;
 if exists(select 1 from public.purchase_invoice_grns where idempotency_key=p_idempotency_key) then
   select id,grn_number into v_grn_id,v_grn_number from public.purchase_invoice_grns where idempotency_key=p_idempotency_key;
   return jsonb_build_object('status','converted_to_grn','grn_id',v_grn_id,'grn_number',v_grn_number,'already_converted',true);
 end if;
 v_data:=v_intake.reviewed_data;
 v_lines:=v_data->'lines';
 if jsonb_typeof(v_lines)<>'array' or jsonb_array_length(v_lines)=0 then raise exception 'Approved invoice has no reviewed lines'; end if;
 v_expected:=nullif(v_data->>'invoice_total_paise','')::bigint;
 v_other:=coalesce(nullif(v_data->>'other_charges_paise','')::bigint,0);
 v_discount:=coalesce(nullif(v_data->>'discount_paise','')::bigint,0);
 if v_expected is null or v_expected<0 then raise exception 'Invoice grand total is missing'; end if;
 v_fy:=case when extract(month from (now() at time zone 'Asia/Kolkata'))>=4 then to_char(now() at time zone 'Asia/Kolkata','YYYY')||'-'||right((extract(year from (now() at time zone 'Asia/Kolkata'))::integer+1)::text,2) else (extract(year from (now() at time zone 'Asia/Kolkata'))::integer-1)::text||'-'||right(to_char(now() at time zone 'Asia/Kolkata','YYYY'),2) end;
 v_grn_number:='LOK/GRN/INV/'||v_fy||'/'||substr(replace(v_grn_id::text,'-',''),1,8);
 insert into public.purchase_invoice_grns(id,grn_number,intake_id,store_id,supplier_name,supplier_gstin,invoice_number,invoice_date,invoice_total_paise,subtotal_paise,tax_paise,other_charges_paise,discount_paise,received_by,idempotency_key)
 values(v_grn_id,v_grn_number,p_intake_id,v_intake.store_id,v_intake.supplier_name,v_intake.supplier_gstin,v_intake.invoice_number,v_intake.invoice_date,v_expected,0,0,v_other,v_discount,v_user,p_idempotency_key);

 for v_line in select value from jsonb_array_elements(v_lines)
 loop
   v_sku:=nullif(v_line->>'sku_id','')::uuid;
   v_qty:=nullif(v_line->>'quantity','')::numeric;
   v_free:=coalesce(nullif(v_line->>'free_quantity','')::numeric,0);
   v_rate:=nullif(v_line->>'unit_rate_paise','')::numeric;
   v_gst:=coalesce(nullif(v_line->>'gst_rate','')::numeric,0);
   if v_sku is null or v_qty is null or v_qty<=0 or v_free<0 or v_rate is null or v_rate<0 then raise exception 'Invalid reviewed invoice line'; end if;
   if nullif(btrim(coalesce(v_line->>'batch_number','')),'') is null then raise exception 'Batch / lot number is required for every stock line'; end if;
   if not exists(select 1 from public.product_skus s join public.retailer_assortments a on a.sku_id=s.id where s.id=v_sku and a.store_id=v_intake.store_id and s.status='active') then raise exception 'SKU is not active in this store assortment'; end if;
   if nullif(v_line->>'expires_on','') is not null and (v_line->>'expires_on')::date<current_date then raise exception 'Expired stock cannot be received into saleable inventory'; end if;
   v_taxable:=round(v_qty*v_rate)::bigint;
   v_tax:=round(v_taxable*v_gst/100)::bigint;
   v_line_total:=v_taxable+v_tax;
   v_subtotal:=v_subtotal+v_taxable;
   v_total_tax:=v_total_tax+v_tax;
   insert into public.purchase_invoice_grn_items(grn_id,store_id,sku_id,product_name_snapshot,sku_code_snapshot,hsn_code,quantity,free_quantity,unit_rate_paise,gst_rate,batch_number,manufactured_on,expires_on,taxable_amount_paise,tax_amount_paise,line_total_paise)
   select v_grn_id,v_intake.store_id,v_sku,p.title,s.sku_code,nullif(v_line->>'hsn_code',''),v_qty,v_free,v_rate::bigint,v_gst,btrim(v_line->>'batch_number'),nullif(v_line->>'manufactured_on','')::date,nullif(v_line->>'expires_on','')::date,v_taxable,v_tax,v_line_total
   from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku;
   v_item_id:=gen_random_uuid();
   insert into public.inventory_batches(store_id,sku_id,batch_number,manufactured_on,expires_on,quantity_received,remaining_quantity)
   values(v_intake.store_id,v_sku,btrim(v_line->>'batch_number'),nullif(v_line->>'manufactured_on','')::date,nullif(v_line->>'expires_on','')::date,v_qty+v_free,v_qty+v_free)
   returning id into v_batch_id;
   v_movement:=public.record_lokli_inventory_movement(v_intake.store_id,v_sku,'inward',v_qty+v_free,'purchase_invoice_grn',v_grn_id,'Purchase invoice '||v_intake.invoice_number);
   select m.id into v_movement_id from public.inventory_movements m where m.store_id=v_intake.store_id and m.sku_id=v_sku and m.reference_type='purchase_invoice_grn' and m.reference_id=v_grn_id order by m.created_at desc,m.id desc limit 1;
   update public.inventory_batches set source_movement_id=v_movement_id where id=v_batch_id;
 end loop;
 v_total:=v_subtotal+v_total_tax+v_other-v_discount;
 if abs(v_total-v_expected)>1 then raise exception 'Approved invoice totals no longer reconcile with GRN'; end if;
 update public.purchase_invoice_grns set subtotal_paise=v_subtotal,tax_paise=v_total_tax where id=v_grn_id;
 update public.purchase_invoice_intakes set status='converted_to_grn',goods_receipt_id=null,updated_at=now() where id=p_intake_id;
 insert into public.purchase_invoice_review_events(intake_id,store_id,actor_user_id,action,reviewed_snapshot,review_note)
 values(p_intake_id,v_intake.store_id,v_user,'approved',v_data,'Inventory posted via GRN '||v_grn_number);
 return jsonb_build_object('status','converted_to_grn','grn_id',v_grn_id,'grn_number',v_grn_number,'subtotal_paise',v_subtotal,'tax_paise',v_total_tax,'invoice_total_paise',v_expected);
end;
$$;
revoke all on function public.convert_lokli_purchase_invoice_to_grn(uuid,uuid) from public,anon;
grant execute on function public.convert_lokli_purchase_invoice_to_grn(uuid,uuid) to authenticated;

commit;