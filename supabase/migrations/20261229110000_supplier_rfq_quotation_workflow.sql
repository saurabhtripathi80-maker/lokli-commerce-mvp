-- Supplier RFQ and quotation workflow. All writes are routed through caller-checked RPCs.
create table if not exists public.supplier_rfq_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique,
  buyer_organization_id uuid not null references public.organizations(id) on delete restrict,
  buyer_store_id uuid not null references public.stores(id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  description text,
  requested_delivery_date date,
  expires_at timestamptz not null,
  status text not null default 'open' check (status in ('open','awarded','closed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  awarded_quote_id uuid,
  awarded_purchase_order_id uuid references public.purchase_orders(id) on delete restrict,
  check (description is null or length(description)<=2000),
  check (expires_at > created_at)
);
create table if not exists public.supplier_rfq_invites (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.supplier_rfq_requests(id) on delete cascade,
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  status text not null default 'invited' check (status in ('invited','quoted','declined','awarded','not_selected')),
  invited_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (rfq_id,supplier_organization_id)
);
create table if not exists public.supplier_rfq_items (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.supplier_rfq_requests(id) on delete cascade,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  product_name_snapshot text not null,
  sku_code_snapshot text not null,
  pack_size_snapshot text,
  requested_quantity numeric(14,3) not null check (requested_quantity>0),
  unit text not null default 'unit' check (length(btrim(unit)) between 1 and 24),
  target_unit_price_paise bigint check (target_unit_price_paise is null or target_unit_price_paise>=0),
  notes text,
  created_at timestamptz not null default now(),
  unique (rfq_id,sku_id),
  check (notes is null or length(notes)<=500)
);
create table if not exists public.supplier_rfq_quotes (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.supplier_rfq_requests(id) on delete cascade,
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  quote_number text not null unique,
  version integer not null check (version>0),
  status text not null default 'submitted' check (status in ('submitted','accepted','rejected','withdrawn','superseded')),
  valid_until date not null,
  delivery_lead_days integer not null default 0 check (delivery_lead_days between 0 and 365),
  payment_terms text,
  notes text,
  subtotal_paise bigint not null default 0 check (subtotal_paise>=0),
  tax_total_paise bigint not null default 0 check (tax_total_paise>=0),
  total_paise bigint not null default 0 check (total_paise>=0),
  submitted_by uuid not null references auth.users(id) on delete restrict,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (rfq_id,supplier_organization_id,version),
  check (payment_terms is null or length(payment_terms)<=500),
  check (notes is null or length(notes)<=2000)
);
do $$
begin
 if not exists(select 1 from pg_constraint where conname='supplier_rfq_requests_awarded_quote_id_fkey' and conrelid='public.supplier_rfq_requests'::regclass) then
  alter table public.supplier_rfq_requests add constraint supplier_rfq_requests_awarded_quote_id_fkey foreign key (awarded_quote_id) references public.supplier_rfq_quotes(id) on delete set null;
 end if;
end $$;

create table if not exists public.supplier_rfq_quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.supplier_rfq_quotes(id) on delete cascade,
  rfq_item_id uuid not null references public.supplier_rfq_items(id) on delete restrict,
  unit_price_paise bigint not null check (unit_price_paise>0),
  minimum_order_quantity numeric(14,3) not null default 1 check (minimum_order_quantity>0),
  gst_rate numeric(5,2) not null default 0 check (gst_rate between 0 and 28),
  lead_days integer check (lead_days is null or lead_days between 0 and 365),
  line_subtotal_paise bigint not null check (line_subtotal_paise>=0),
  line_tax_paise bigint not null check (line_tax_paise>=0),
  notes text,
  created_at timestamptz not null default now(),
  unique (quote_id,rfq_item_id),
  check (notes is null or length(notes)<=500)
);
create table if not exists public.supplier_rfq_events (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null references public.supplier_rfq_requests(id) on delete cascade,
  quote_id uuid references public.supplier_rfq_quotes(id) on delete set null,
  actor_organization_id uuid references public.organizations(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  from_status text,
  to_status text,
  note text,
  created_at timestamptz not null default now(),
  check (length(btrim(event_type)) between 2 and 80),
  check (note is null or length(note)<=1000)
);

create index if not exists supplier_rfq_requests_buyer_status_idx on public.supplier_rfq_requests(buyer_organization_id,status,created_at desc);
create index if not exists supplier_rfq_requests_expiry_idx on public.supplier_rfq_requests(status,expires_at);
create index if not exists supplier_rfq_invites_supplier_status_idx on public.supplier_rfq_invites(supplier_organization_id,status,invited_at desc);
create index if not exists supplier_rfq_quotes_supplier_status_idx on public.supplier_rfq_quotes(supplier_organization_id,status,submitted_at desc);
create index if not exists supplier_rfq_events_rfq_created_idx on public.supplier_rfq_events(rfq_id,created_at desc);

alter table public.supplier_rfq_requests enable row level security;
alter table public.supplier_rfq_invites enable row level security;
alter table public.supplier_rfq_items enable row level security;
alter table public.supplier_rfq_quotes enable row level security;
alter table public.supplier_rfq_quote_items enable row level security;
alter table public.supplier_rfq_events enable row level security;

create or replace function private.can_read_supplier_rfq(p_rfq_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(
  select 1 from public.supplier_rfq_requests r
  where r.id=p_rfq_id and (
   private.has_org_role(r.buyer_organization_id,array['owner','admin','manager'])
   or exists(select 1 from public.supplier_rfq_invites i where i.rfq_id=r.id and private.has_org_role(i.supplier_organization_id,array['owner','admin','manager']))
  )
 );
$$;
create or replace function private.can_manage_supplier_rfq(p_rfq_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.supplier_rfq_requests r
  where r.id=p_rfq_id and private.has_org_role(r.buyer_organization_id,array['owner','admin','manager']));
$$;
create or replace function private.can_read_supplier_rfq_quote(p_quote_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.supplier_rfq_quotes q
  where q.id=p_quote_id and (
   private.can_read_supplier_rfq(q.rfq_id)
   or private.has_org_role(q.supplier_organization_id,array['owner','admin','manager'])
  ));
$$;
revoke all on function private.can_read_supplier_rfq(uuid) from public,anon;
revoke all on function private.can_manage_supplier_rfq(uuid) from public,anon;
revoke all on function private.can_read_supplier_rfq_quote(uuid) from public,anon;
grant execute on function private.can_read_supplier_rfq(uuid) to authenticated;
grant execute on function private.can_manage_supplier_rfq(uuid) to authenticated;
grant execute on function private.can_read_supplier_rfq_quote(uuid) to authenticated;

drop policy if exists supplier_rfq_requests_participant_read on public.supplier_rfq_requests;
create policy supplier_rfq_requests_participant_read on public.supplier_rfq_requests for select to authenticated using (private.can_read_supplier_rfq(id));
drop policy if exists supplier_rfq_invites_participant_read on public.supplier_rfq_invites;
create policy supplier_rfq_invites_participant_read on public.supplier_rfq_invites for select to authenticated using (private.can_read_supplier_rfq(rfq_id));
drop policy if exists supplier_rfq_items_participant_read on public.supplier_rfq_items;
create policy supplier_rfq_items_participant_read on public.supplier_rfq_items for select to authenticated using (private.can_read_supplier_rfq(rfq_id));
drop policy if exists supplier_rfq_quotes_participant_read on public.supplier_rfq_quotes;
create policy supplier_rfq_quotes_participant_read on public.supplier_rfq_quotes for select to authenticated using (private.can_read_supplier_rfq(rfq_id));
drop policy if exists supplier_rfq_quote_items_participant_read on public.supplier_rfq_quote_items;
create policy supplier_rfq_quote_items_participant_read on public.supplier_rfq_quote_items for select to authenticated using (private.can_read_supplier_rfq_quote(quote_id));
drop policy if exists supplier_rfq_events_participant_read on public.supplier_rfq_events;
create policy supplier_rfq_events_participant_read on public.supplier_rfq_events for select to authenticated using (private.can_read_supplier_rfq(rfq_id));

revoke all on public.supplier_rfq_requests,public.supplier_rfq_invites,public.supplier_rfq_items,public.supplier_rfq_quotes,public.supplier_rfq_quote_items,public.supplier_rfq_events from anon,authenticated;
grant select on public.supplier_rfq_requests,public.supplier_rfq_invites,public.supplier_rfq_items,public.supplier_rfq_quotes,public.supplier_rfq_quote_items,public.supplier_rfq_events to authenticated;

create or replace function private.create_lokli_supplier_rfq(
 p_store_id uuid,p_title text,p_description text,p_requested_delivery_date date,p_expires_at timestamptz,
 p_supplier_organization_ids uuid[],p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_user uuid:=auth.uid(); v_store public.stores%rowtype; v_buyer uuid; v_rfq uuid:=gen_random_uuid();
 v_item jsonb; v_sku public.product_skus%rowtype; v_product public.products%rowtype; v_supplier uuid;
 v_request_number text;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Purchasing permission required' using errcode='42501'; end if;
 select * into v_store from public.stores where id=p_store_id and status='active';
 if not found then raise exception 'Active retailer store not found'; end if;
 select o.id into v_buyer from public.organizations o where o.id=v_store.organization_id and o.organization_type='retailer' and o.status='active';
 if v_buyer is null then raise exception 'Active retailer organisation not found'; end if;
 if length(btrim(coalesce(p_title,''))) not between 3 and 160 then raise exception 'RFQ title must be 3 to 160 characters'; end if;
 if p_expires_at<=now() or p_expires_at>now()+interval '90 days' then raise exception 'RFQ expiry must be within the next 90 days'; end if;
 if p_requested_delivery_date is not null and p_requested_delivery_date<(now() at time zone 'Asia/Kolkata')::date then raise exception 'Requested delivery date cannot be in the past'; end if;
 if coalesce(array_length(p_supplier_organization_ids,1),0) not between 1 and 20 then raise exception 'Select between 1 and 20 suppliers'; end if;
 if (select count(distinct x) from unnest(p_supplier_organization_ids) x)<>array_length(p_supplier_organization_ids,1) then raise exception 'Remove duplicate suppliers from the RFQ'; end if;
 if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Add between 1 and 100 RFQ items'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x group by x->>'sku_id' having count(*)>1) then raise exception 'Each SKU can appear only once in an RFQ'; end if;
 v_request_number:='RFQ-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(v_rfq::text,'-',''),1,8));
 insert into public.supplier_rfq_requests(id,request_number,buyer_organization_id,buyer_store_id,title,description,requested_delivery_date,expires_at,created_by)
 values(v_rfq,v_request_number,v_buyer,p_store_id,btrim(p_title),nullif(btrim(coalesce(p_description,'')),''),p_requested_delivery_date,p_expires_at,v_user);
 for v_supplier in select x from unnest(p_supplier_organization_ids) as t(x) loop
  if not exists(select 1 from public.organizations o where o.id=v_supplier and o.organization_type='supplier' and o.status='active') then raise exception 'Every selected supplier must be active'; end if;
  insert into public.supplier_rfq_invites(rfq_id,supplier_organization_id) values(v_rfq,v_supplier);
 end loop;
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_sku from public.product_skus where id=(v_item->>'sku_id')::uuid and status='active';
  if not found then raise exception 'An RFQ line references an inactive or missing SKU'; end if;
  select * into v_product from public.products where id=v_sku.product_id and status='active';
  if not found then raise exception 'An RFQ line references an inactive product'; end if;
  if not exists(select 1 from public.retailer_assortments a where a.retailer_organization_id=v_buyer and a.sku_id=v_sku.id and a.status='active') then raise exception 'A selected SKU is not in this retailer assortment'; end if;
  if coalesce((v_item->>'quantity')::numeric,0)<=0 then raise exception 'Every RFQ line needs a positive quantity'; end if;
  insert into public.supplier_rfq_items(rfq_id,sku_id,product_name_snapshot,sku_code_snapshot,pack_size_snapshot,requested_quantity,unit,target_unit_price_paise,notes)
  values(v_rfq,v_sku.id,v_product.title,v_sku.sku_code,v_sku.pack_size_label,(v_item->>'quantity')::numeric,coalesce(nullif(btrim(v_item->>'unit'),''),'unit'),nullif(v_item->>'target_unit_price_paise','')::bigint,nullif(left(coalesce(v_item->>'notes',''),500),''));
 end loop;
 insert into public.supplier_rfq_events(rfq_id,actor_organization_id,actor_user_id,event_type,to_status,note)
 values(v_rfq,v_buyer,v_user,'rfq_created','open','RFQ created and suppliers invited');
 return v_rfq;
end;
$$;

create or replace function private.submit_lokli_supplier_rfq_quote(
 p_rfq_id uuid,p_supplier_organization_id uuid,p_valid_until date,p_delivery_lead_days integer,
 p_payment_terms text,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_user uuid:=auth.uid(); v_rfq public.supplier_rfq_requests%rowtype; v_quote uuid:=gen_random_uuid();
 v_version integer; v_item jsonb; v_rfq_item public.supplier_rfq_items%rowtype;
 v_qty numeric; v_rate bigint; v_moq numeric; v_gst numeric; v_line_sub bigint; v_line_tax bigint;
 v_subtotal bigint:=0; v_tax bigint:=0; v_count integer:=0; v_quote_number text;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_org_role(p_supplier_organization_id,array['owner','admin','manager']) then raise exception 'Supplier organisation access denied' using errcode='42501'; end if;
 select * into v_rfq from public.supplier_rfq_requests where id=p_rfq_id for update;
 if not found or v_rfq.status<>'open' or v_rfq.expires_at<=now() then raise exception 'RFQ is no longer open'; end if;
 if not exists(select 1 from public.supplier_rfq_invites i where i.rfq_id=p_rfq_id and i.supplier_organization_id=p_supplier_organization_id) then raise exception 'This supplier was not invited to the RFQ' using errcode='42501'; end if;
 if p_valid_until<current_date or p_valid_until>(now() at time zone 'Asia/Kolkata')::date+90 then raise exception 'Quote validity must be within the next 90 days'; end if;
 if p_delivery_lead_days not between 0 and 365 then raise exception 'Delivery lead time must be between 0 and 365 days'; end if;
 if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)<>(select count(*) from public.supplier_rfq_items where rfq_id=p_rfq_id) then raise exception 'Quote must include every RFQ line exactly once'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x group by x->>'rfq_item_id' having count(*)>1) then raise exception 'Duplicate RFQ quote line'; end if;
 update public.supplier_rfq_quotes set status='superseded',updated_at=now()
 where rfq_id=p_rfq_id and supplier_organization_id=p_supplier_organization_id and status='submitted';
 select coalesce(max(version),0)+1 into v_version from public.supplier_rfq_quotes where rfq_id=p_rfq_id and supplier_organization_id=p_supplier_organization_id;
 v_quote_number:='SQ-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(v_quote::text,'-',''),1,8));
 insert into public.supplier_rfq_quotes(id,rfq_id,supplier_organization_id,quote_number,version,valid_until,delivery_lead_days,payment_terms,notes,submitted_by)
 values(v_quote,p_rfq_id,p_supplier_organization_id,v_quote_number,v_version,p_valid_until,p_delivery_lead_days,left(nullif(btrim(coalesce(p_payment_terms,'')),''),500),left(nullif(btrim(coalesce(p_notes,'')),''),2000),v_user);
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_rfq_item from public.supplier_rfq_items where id=(v_item->>'rfq_item_id')::uuid and rfq_id=p_rfq_id;
  if not found then raise exception 'Quote line does not belong to this RFQ'; end if;
  v_rate:=(v_item->>'unit_price_paise')::bigint;v_moq:=coalesce(nullif(v_item->>'minimum_order_quantity','')::numeric,1);v_gst:=coalesce(nullif(v_item->>'gst_rate','')::numeric,0);
  if v_rate<=0 or v_moq<=0 or v_gst<0 or v_gst>28 then raise exception 'Enter a valid price, MOQ and GST rate'; end if;
  if v_moq>v_rfq_item.requested_quantity then raise exception 'Quoted MOQ exceeds the requested quantity for %',v_rfq_item.product_name_snapshot; end if;
  v_line_sub:=round(v_rfq_item.requested_quantity*v_rate)::bigint;v_line_tax:=round(v_line_sub*v_gst/100)::bigint;
  insert into public.supplier_rfq_quote_items(quote_id,rfq_item_id,unit_price_paise,minimum_order_quantity,gst_rate,lead_days,line_subtotal_paise,line_tax_paise,notes)
  values(v_quote,v_rfq_item.id,v_rate,v_moq,v_gst,nullif(v_item->>'lead_days','')::integer,v_line_sub,v_line_tax,left(nullif(btrim(coalesce(v_item->>'notes','')),''),500));
  v_subtotal:=v_subtotal+v_line_sub;v_tax:=v_tax+v_line_tax;v_count:=v_count+1;
 end loop;
 if v_count<>(select count(*) from public.supplier_rfq_items where rfq_id=p_rfq_id) then raise exception 'Quote line set is incomplete'; end if;
 update public.supplier_rfq_quotes set subtotal_paise=v_subtotal,tax_total_paise=v_tax,total_paise=v_subtotal+v_tax,updated_at=now() where id=v_quote;
 update public.supplier_rfq_invites set status='quoted',responded_at=now() where rfq_id=p_rfq_id and supplier_organization_id=p_supplier_organization_id;
 insert into public.supplier_rfq_events(rfq_id,quote_id,actor_organization_id,actor_user_id,event_type,to_status,note)
 values(p_rfq_id,v_quote,p_supplier_organization_id,v_user,'quote_submitted','submitted','Supplier submitted quotation version '||v_version);
 return v_quote;
end;
$$;

create or replace function private.accept_lokli_supplier_rfq_quote(
 p_quote_id uuid,p_store_id uuid,p_note text default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_user uuid:=auth.uid();v_quote public.supplier_rfq_quotes%rowtype;v_rfq public.supplier_rfq_requests%rowtype;
 v_store public.stores%rowtype;v_items jsonb;v_po jsonb;v_expected date;v_buyer uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Purchasing permission required' using errcode='42501'; end if;
 select * into v_quote from public.supplier_rfq_quotes where id=p_quote_id for update;
 if not found or v_quote.status<>'submitted' or v_quote.valid_until<current_date then raise exception 'Quote is no longer valid'; end if;
 select * into v_rfq from public.supplier_rfq_requests where id=v_quote.rfq_id for update;
 if not found or v_rfq.status<>'open' or v_rfq.expires_at<=now() then raise exception 'RFQ is no longer open'; end if;
 select * into v_store from public.stores where id=p_store_id and status='active';
 if not found or v_store.id<>v_rfq.buyer_store_id then raise exception 'Select the store that created this RFQ'; end if;
 v_buyer:=v_store.organization_id;
 if v_buyer<>v_rfq.buyer_organization_id then raise exception 'RFQ buyer organisation mismatch'; end if;
 select jsonb_agg(jsonb_build_object('sku_id',ri.sku_id,'quantity',ri.requested_quantity,'unit_price_paise',qi.unit_price_paise) order by ri.created_at,ri.id)
 into v_items
 from public.supplier_rfq_quote_items qi
 join public.supplier_rfq_items ri on ri.id=qi.rfq_item_id
 where qi.quote_id=v_quote.id and ri.rfq_id=v_rfq.id;
 if coalesce(jsonb_array_length(v_items),0)<>(select count(*) from public.supplier_rfq_items where rfq_id=v_rfq.id) then raise exception 'Accepted quotation does not cover all requested items'; end if;
 v_expected:=greatest(coalesce(v_rfq.requested_delivery_date,(now() at time zone 'Asia/Kolkata')::date),((now() at time zone 'Asia/Kolkata')::date+v_quote.delivery_lead_days));
 v_po:=public.create_lokli_manual_purchase_order(p_store_id,v_quote.supplier_organization_id,v_expected,v_items,left(coalesce(p_note,'Accepted quotation '||v_quote.quote_number),500),gen_random_uuid());
 update public.supplier_rfq_quotes set status='accepted',updated_at=now() where id=v_quote.id;
 update public.supplier_rfq_quotes set status='rejected',updated_at=now() where rfq_id=v_rfq.id and id<>v_quote.id and status='submitted';
 update public.supplier_rfq_requests set status='awarded',awarded_quote_id=v_quote.id,awarded_purchase_order_id=(v_po->>'purchase_order_id')::uuid,updated_at=now() where id=v_rfq.id;
 update public.supplier_rfq_invites set status=case when supplier_organization_id=v_quote.supplier_organization_id then 'awarded' else 'not_selected' end,responded_at=now() where rfq_id=v_rfq.id;
 insert into public.supplier_rfq_events(rfq_id,quote_id,actor_organization_id,actor_user_id,event_type,from_status,to_status,note)
 values(v_rfq.id,v_quote.id,v_buyer,v_user,'quote_accepted','open','awarded','Converted to purchase order '||coalesce(v_po->>'purchase_order_number',''));
 return v_po||jsonb_build_object('rfq_id',v_rfq.id,'quote_id',v_quote.id,'quote_number',v_quote.quote_number);
end;
$$;

create or replace function public.create_lokli_supplier_rfq(
 p_store_id uuid,p_title text,p_description text,p_requested_delivery_date date,p_expires_at timestamptz,
 p_supplier_organization_ids uuid[],p_items jsonb
) returns uuid language sql set search_path='' as $$
 select private.create_lokli_supplier_rfq($1,$2,$3,$4,$5,$6,$7);
$$;
create or replace function public.submit_lokli_supplier_rfq_quote(
 p_rfq_id uuid,p_supplier_organization_id uuid,p_valid_until date,p_delivery_lead_days integer,
 p_payment_terms text,p_notes text,p_items jsonb
) returns uuid language sql set search_path='' as $$
 select private.submit_lokli_supplier_rfq_quote($1,$2,$3,$4,$5,$6,$7);
$$;
create or replace function public.accept_lokli_supplier_rfq_quote(p_quote_id uuid,p_store_id uuid,p_note text default null)
returns jsonb language sql set search_path='' as $$
 select private.accept_lokli_supplier_rfq_quote($1,$2,$3);
$$;
revoke all on function private.create_lokli_supplier_rfq(uuid,text,text,date,timestamptz,uuid[],jsonb) from public,anon;
revoke all on function private.submit_lokli_supplier_rfq_quote(uuid,uuid,date,integer,text,text,jsonb) from public,anon;
revoke all on function private.accept_lokli_supplier_rfq_quote(uuid,uuid,text) from public,anon;
grant execute on function private.create_lokli_supplier_rfq(uuid,text,text,date,timestamptz,uuid[],jsonb) to authenticated;
grant execute on function private.submit_lokli_supplier_rfq_quote(uuid,uuid,date,integer,text,text,jsonb) to authenticated;
grant execute on function private.accept_lokli_supplier_rfq_quote(uuid,uuid,text) to authenticated;
revoke all on function public.create_lokli_supplier_rfq(uuid,text,text,date,timestamptz,uuid[],jsonb) from public,anon;
revoke all on function public.submit_lokli_supplier_rfq_quote(uuid,uuid,date,integer,text,text,jsonb) from public,anon;
revoke all on function public.accept_lokli_supplier_rfq_quote(uuid,uuid,text) from public,anon;
grant execute on function public.create_lokli_supplier_rfq(uuid,text,text,date,timestamptz,uuid[],jsonb) to authenticated;
grant execute on function public.submit_lokli_supplier_rfq_quote(uuid,uuid,date,integer,text,text,jsonb) to authenticated;
grant execute on function public.accept_lokli_supplier_rfq_quote(uuid,uuid,text) to authenticated;
