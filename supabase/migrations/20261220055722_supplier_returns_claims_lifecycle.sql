-- Supplier goods-return and claim lifecycle, linked to the exact GRN lines.
create table if not exists public.supplier_return_claims (
 id uuid primary key default gen_random_uuid(),
 claim_number text not null unique,
 purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
 goods_receipt_id uuid not null references public.purchase_goods_receipts(id) on delete restrict,
 dispatch_id uuid not null references public.purchase_order_dispatches(id) on delete restrict,
 supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
 buyer_organization_id uuid not null references public.organizations(id) on delete restrict,
 status text not null default 'submitted' check(status in ('submitted','acknowledged','approved','rejected','collection_pending','received','credit_pending','credited','closed')),
 reason text not null check(reason in ('shortage','damage','wrong_item','expired','quality_issue','invoice_discrepancy','other')),
 description text not null check(length(btrim(description)) between 3 and 2000),
 evidence_reference text,
 supplier_response text,
 tracking_reference text,
 credit_note_reference text,
 raised_by uuid not null references auth.users(id),
 responded_by uuid references auth.users(id),
 responded_at timestamptz,
 closed_by uuid references auth.users(id),
 closed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.supplier_return_claim_items (
 id uuid primary key default gen_random_uuid(),
 claim_id uuid not null references public.supplier_return_claims(id) on delete cascade,
 receipt_item_id uuid not null references public.purchase_goods_receipt_items(id) on delete restrict,
 purchase_order_item_id uuid not null references public.purchase_order_items(id) on delete restrict,
 sku_id uuid not null references public.product_skus(id) on delete restrict,
 return_quantity numeric(14,3) not null check(return_quantity>0),
 line_reason text check(line_reason is null or length(btrim(line_reason))<=500),
 created_at timestamptz not null default now(),
 unique(claim_id,receipt_item_id)
);
create table if not exists public.supplier_return_claim_events (
 id uuid primary key default gen_random_uuid(),
 claim_id uuid not null references public.supplier_return_claims(id) on delete cascade,
 from_status text,
 to_status text not null,
 actor_organization_id uuid not null references public.organizations(id),
 actor_user_id uuid not null references auth.users(id),
 note text,
 created_at timestamptz not null default now()
);
create index if not exists supplier_return_claims_supplier_status_idx on public.supplier_return_claims(supplier_organization_id,status,created_at desc);
create index if not exists supplier_return_claims_buyer_status_idx on public.supplier_return_claims(buyer_organization_id,status,created_at desc);
create index if not exists supplier_return_claim_items_receipt_item_idx on public.supplier_return_claim_items(receipt_item_id);
create index if not exists supplier_return_claim_events_claim_idx on public.supplier_return_claim_events(claim_id,created_at);
alter table public.supplier_return_claims enable row level security;
alter table public.supplier_return_claim_items enable row level security;
alter table public.supplier_return_claim_events enable row level security;
drop policy if exists supplier_return_claims_party_read on public.supplier_return_claims;
create policy supplier_return_claims_party_read on public.supplier_return_claims for select to authenticated
using(private.is_lokli_org_member(supplier_organization_id,'supplier') or private.is_lokli_org_member(buyer_organization_id,'retailer'));
drop policy if exists supplier_return_claim_items_party_read on public.supplier_return_claim_items;
create policy supplier_return_claim_items_party_read on public.supplier_return_claim_items for select to authenticated
using(exists(select 1 from public.supplier_return_claims c where c.id=claim_id and (private.is_lokli_org_member(c.supplier_organization_id,'supplier') or private.is_lokli_org_member(c.buyer_organization_id,'retailer'))));
drop policy if exists supplier_return_claim_events_party_read on public.supplier_return_claim_events;
create policy supplier_return_claim_events_party_read on public.supplier_return_claim_events for select to authenticated
using(exists(select 1 from public.supplier_return_claims c where c.id=claim_id and (private.is_lokli_org_member(c.supplier_organization_id,'supplier') or private.is_lokli_org_member(c.buyer_organization_id,'retailer'))));
revoke all on public.supplier_return_claims,public.supplier_return_claim_items,public.supplier_return_claim_events from anon,authenticated;
grant select on public.supplier_return_claims,public.supplier_return_claim_items,public.supplier_return_claim_events to authenticated;

create or replace function public.create_lokli_supplier_return_claim(p_goods_receipt_id uuid,p_reason text,p_description text,p_evidence_reference text,p_items jsonb)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_receipt public.purchase_goods_receipts%rowtype;v_po public.purchase_orders%rowtype;v_claim_id uuid;v_item jsonb;
 v_receipt_item public.purchase_goods_receipt_items%rowtype;v_qty numeric;v_claimed numeric;v_claim_number text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_receipt from public.purchase_goods_receipts where id=p_goods_receipt_id for update;
 if not found then raise exception 'Goods receipt not found'; end if;
 select * into v_po from public.purchase_orders where id=v_receipt.purchase_order_id;
 if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can raise a return claim' using errcode='42501'; end if;
 if p_reason not in ('shortage','damage','wrong_item','expired','quality_issue','invoice_discrepancy','other')
  or p_description is null or length(btrim(p_description)) not between 3 and 2000
  or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then
  raise exception 'Enter a valid reason, description and at least one return line';
 end if;
 v_claim_number:='RET-'||to_char(clock_timestamp(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.supplier_return_claims(claim_number,purchase_order_id,goods_receipt_id,dispatch_id,supplier_organization_id,buyer_organization_id,reason,description,evidence_reference,raised_by)
 values(v_claim_number,v_po.id,v_receipt.id,v_receipt.dispatch_id,v_po.supplier_organization_id,v_po.buyer_organization_id,p_reason,btrim(p_description),nullif(btrim(p_evidence_reference),''),auth.uid())
 returning id into v_claim_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_receipt_item from public.purchase_goods_receipt_items where id=(v_item->>'receipt_item_id')::uuid and goods_receipt_id=v_receipt.id for update;
  if not found then raise exception 'Return line does not belong to this goods receipt'; end if;
  v_qty:=nullif(v_item->>'quantity','')::numeric;
  if v_qty is null or v_qty<=0 or v_qty>v_receipt_item.quantity_accepted then raise exception 'Return quantity must be positive and cannot exceed accepted GRN quantity'; end if;
  select coalesce(sum(ci.return_quantity),0) into v_claimed from public.supplier_return_claim_items ci join public.supplier_return_claims c on c.id=ci.claim_id
   where ci.receipt_item_id=v_receipt_item.id and c.status<>'rejected';
  if v_qty>v_receipt_item.quantity_accepted-v_claimed then raise exception 'Return quantity exceeds the remaining accepted quantity for this GRN line'; end if;
  insert into public.supplier_return_claim_items(claim_id,receipt_item_id,purchase_order_item_id,sku_id,return_quantity,line_reason)
  values(v_claim_id,v_receipt_item.id,v_receipt_item.purchase_order_item_id,v_receipt_item.sku_id,v_qty,nullif(left(btrim(v_item->>'reason'),500),''));
 end loop;
 if (select count(*) from public.supplier_return_claim_items where claim_id=v_claim_id)=0 then raise exception 'At least one valid return line is required'; end if;
 insert into public.supplier_return_claim_events(claim_id,from_status,to_status,actor_organization_id,actor_user_id,note)
 values(v_claim_id,null,'submitted',v_po.buyer_organization_id,auth.uid(),btrim(p_description));
 return v_claim_id;
end;
$function$;

create or replace function public.respond_lokli_supplier_return_claim(p_claim_id uuid,p_action text,p_note text default null,p_tracking_reference text default null,p_credit_note_reference text default null)
returns text language plpgsql security definer set search_path=''
as $function$
declare v_claim public.supplier_return_claims%rowtype;v_next text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_claim from public.supplier_return_claims where id=p_claim_id for update;
 if not found then raise exception 'Return claim not found'; end if;
 if not private.is_lokli_org_member(v_claim.supplier_organization_id,'supplier') then raise exception 'Only the linked supplier can respond' using errcode='42501'; end if;
 v_next:=case p_action when 'acknowledge' then 'acknowledged' when 'approve' then 'approved' when 'reject' then 'rejected'
  when 'schedule_collection' then 'collection_pending' when 'mark_received' then 'received'
  when 'request_credit' then 'credit_pending' when 'mark_credited' then 'credited' else null end;
 if v_next is null then raise exception 'Unsupported return claim action'; end if;
 if p_action in ('mark_received','request_credit') and v_claim.status not in ('approved','collection_pending','received') then raise exception 'Approve or schedule collection before processing the return'; end if;
 if p_action='mark_credited' and v_claim.status<>'credit_pending' then raise exception 'A credit must be pending before it can be marked credited'; end if;
 if p_action='acknowledge' and v_claim.status<>'submitted' then raise exception 'Only newly submitted claims can be acknowledged'; end if;
 if p_action in ('approve','reject','schedule_collection') and v_claim.status not in ('submitted','acknowledged') then raise exception 'This claim has already moved beyond supplier review'; end if;
 if p_action='mark_credited' and nullif(btrim(p_credit_note_reference),'') is null then raise exception 'Enter the credit note reference before marking the claim credited'; end if;
 update public.supplier_return_claims set status=v_next,supplier_response=coalesce(nullif(btrim(p_note),''),supplier_response),
  tracking_reference=coalesce(nullif(btrim(p_tracking_reference),''),tracking_reference),
  credit_note_reference=case when p_action='mark_credited' then btrim(p_credit_note_reference) else credit_note_reference end,
  responded_by=auth.uid(),responded_at=now(),updated_at=now() where id=p_claim_id;
 insert into public.supplier_return_claim_events(claim_id,from_status,to_status,actor_organization_id,actor_user_id,note)
 values(p_claim_id,v_claim.status,v_next,v_claim.supplier_organization_id,auth.uid(),nullif(btrim(p_note),''));
 return v_next;
end;
$function$;

create or replace function public.close_lokli_supplier_return_claim(p_claim_id uuid,p_note text default null)
returns text language plpgsql security definer set search_path=''
as $function$
declare v_claim public.supplier_return_claims%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_claim from public.supplier_return_claims where id=p_claim_id for update;
 if not found then raise exception 'Return claim not found'; end if;
 if not private.is_lokli_org_member(v_claim.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can close this claim' using errcode='42501'; end if;
 if v_claim.status not in ('credited','rejected') then raise exception 'A claim can be closed after credit or rejection'; end if;
 update public.supplier_return_claims set status='closed',closed_by=auth.uid(),closed_at=now(),updated_at=now() where id=p_claim_id;
 insert into public.supplier_return_claim_events(claim_id,from_status,to_status,actor_organization_id,actor_user_id,note)
 values(p_claim_id,v_claim.status,'closed',v_claim.buyer_organization_id,auth.uid(),nullif(btrim(p_note),''));
 return 'closed';
end;
$function$;
revoke all on function public.create_lokli_supplier_return_claim(uuid,text,text,text,jsonb) from public,anon;
revoke all on function public.respond_lokli_supplier_return_claim(uuid,text,text,text,text) from public,anon;
revoke all on function public.close_lokli_supplier_return_claim(uuid,text) from public,anon;
grant execute on function public.create_lokli_supplier_return_claim(uuid,text,text,text,jsonb) to authenticated;
grant execute on function public.respond_lokli_supplier_return_claim(uuid,text,text,text,text) to authenticated;
grant execute on function public.close_lokli_supplier_return_claim(uuid,text) to authenticated;
