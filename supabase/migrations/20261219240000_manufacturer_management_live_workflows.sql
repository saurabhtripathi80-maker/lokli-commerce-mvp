-- Manufacturer Management: real compliance, catalogue imports, pricing,
-- fulfilment intelligence, quality, returns, territory, credit and recalls.
create table if not exists private.manufacturer_compliance_documents (
 id uuid primary key default gen_random_uuid(),
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 document_type text not null check (document_type in ('gst','pan','fssai','iso','agmark','trade_license','factory_license','other')),
 document_name text not null,
 document_reference text,
 document_path text,
 issued_on date,
 expires_on date,
 verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','expired')),
 verification_note text,
 verified_by uuid,
 verified_at timestamptz,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (expires_on is null or issued_on is null or expires_on >= issued_on)
);
create index if not exists manufacturer_compliance_expiry_idx on private.manufacturer_compliance_documents(manufacturer_organization_id,expires_on);

create table if not exists private.manufacturer_price_lists (
 id uuid primary key default gen_random_uuid(),
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 name text not null,
 currency_code text not null default 'INR' check(currency_code='INR'),
 valid_from timestamptz not null,
 valid_until timestamptz,
 status text not null default 'active' check(status in ('draft','active','paused','expired')),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(valid_until is null or valid_until > valid_from)
);
create table if not exists private.manufacturer_price_list_items (
 id uuid primary key default gen_random_uuid(),
 price_list_id uuid not null references private.manufacturer_price_lists(id) on delete cascade,
 manufacturer_product_listing_id uuid not null references public.manufacturer_product_listings(id) on delete cascade,
 retailer_organization_id uuid references public.organizations(id) on delete cascade,
 minimum_quantity numeric not null default 1 check(minimum_quantity > 0),
 unit_price_paise bigint not null check(unit_price_paise >= 0),
 discount_percent numeric not null default 0 check(discount_percent between 0 and 100),
 created_at timestamptz not null default now(),
 unique(price_list_id,manufacturer_product_listing_id,retailer_organization_id,minimum_quantity)
);
create index if not exists manufacturer_price_list_retailer_idx on private.manufacturer_price_list_items(retailer_organization_id,price_list_id);

create table if not exists private.manufacturer_warehouses (
 id uuid primary key default gen_random_uuid(),
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 warehouse_code text not null,
 name text not null,
 address_line text not null,
 locality text,
 city text not null,
 state text not null,
 postal_code text not null,
 contact_name text,
 contact_phone text,
 is_primary boolean not null default false,
 is_active boolean not null default true,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(manufacturer_organization_id,warehouse_code)
);
create table if not exists private.manufacturer_territories (
 id uuid primary key default gen_random_uuid(),
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 territory_name text not null,
 state text not null,
 city text,
 postal_codes text[] not null default '{}',
 delivery_days text[] not null default '{}',
 warehouse_id uuid references private.manufacturer_warehouses(id) on delete set null,
 lead_time_days integer not null default 1 check(lead_time_days >= 0),
 minimum_order_value_paise bigint not null default 0 check(minimum_order_value_paise >= 0),
 is_active boolean not null default true,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists private.manufacturer_quality_checks (
 id uuid primary key default gen_random_uuid(),
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 store_id uuid references public.stores(id) on delete set null,
 sku_id uuid not null references public.product_skus(id),
 batch_number text not null,
 check_type text not null check(check_type in ('incoming','in_process','pre_dispatch','complaint')),
 result text not null check(result in ('pass','fail','conditional','pending')),
 inspected_quantity numeric check(inspected_quantity is null or inspected_quantity >= 0),
 rejected_quantity numeric not null default 0 check(rejected_quantity >= 0),
 defect_code text,
 notes text,
 inspected_by uuid not null,
 inspected_at timestamptz not null default now(),
 created_at timestamptz not null default now()
);
create index if not exists manufacturer_quality_batch_idx on private.manufacturer_quality_checks(manufacturer_organization_id,batch_number,inspected_at desc);

create table if not exists private.manufacturer_return_claims (
 id uuid primary key default gen_random_uuid(),
 claim_number text not null unique,
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 buyer_organization_id uuid not null references public.organizations(id),
 purchase_order_id uuid references public.purchase_orders(id),
 invoice_id uuid references public.purchase_supplier_invoices(id),
 claim_type text not null check(claim_type in ('shortage','damage','wrong_item','quality','expiry','other')),
 status text not null default 'submitted' check(status in ('submitted','under_review','approved','rejected','credit_note_issued','closed')),
 reason text not null,
 requested_amount_paise bigint not null default 0 check(requested_amount_paise >= 0),
 approved_amount_paise bigint not null default 0 check(approved_amount_paise >= 0),
 resolution_note text,
 created_by uuid not null,
 reviewed_by uuid,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists private.manufacturer_return_claim_items (
 id uuid primary key default gen_random_uuid(),
 claim_id uuid not null references private.manufacturer_return_claims(id) on delete cascade,
 purchase_order_item_id uuid references public.purchase_order_items(id),
 sku_id uuid references public.product_skus(id),
 batch_number text,
 claimed_quantity numeric not null check(claimed_quantity > 0),
 approved_quantity numeric not null default 0 check(approved_quantity >= 0),
 unit_rate_paise bigint not null default 0 check(unit_rate_paise >= 0),
 reason text
);

create table if not exists private.manufacturer_product_recalls (
 id uuid primary key default gen_random_uuid(),
 recall_number text not null unique,
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 title text not null,
 reason text not null,
 severity text not null check(severity in ('low','medium','high','critical')),
 status text not null default 'issued' check(status in ('draft','issued','in_progress','completed','cancelled')),
 issued_at timestamptz not null default now(),
 target_resolution_date date,
 closed_at timestamptz,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists private.manufacturer_product_recall_items (
 id uuid primary key default gen_random_uuid(),
 recall_id uuid not null references private.manufacturer_product_recalls(id) on delete cascade,
 product_id uuid not null references public.products(id),
 sku_id uuid references public.product_skus(id),
 batch_number text,
 affected_quantity numeric check(affected_quantity is null or affected_quantity >= 0),
 created_at timestamptz not null default now()
);

create table if not exists private.manufacturer_catalog_imports (
 id uuid primary key default gen_random_uuid(),
 manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 source_file_name text not null,
 total_rows integer not null,
 imported_rows integer not null default 0,
 skipped_rows integer not null default 0,
 error_rows jsonb not null default '[]'::jsonb,
 imported_by uuid not null,
 created_at timestamptz not null default now()
);

-- All tables remain in the non-exposed private schema; no direct client table grants.
revoke all on private.manufacturer_compliance_documents,private.manufacturer_price_lists,private.manufacturer_price_list_items,
 private.manufacturer_warehouses,private.manufacturer_territories,private.manufacturer_quality_checks,
 private.manufacturer_return_claims,private.manufacturer_return_claim_items,private.manufacturer_product_recalls,
 private.manufacturer_product_recall_items,private.manufacturer_catalog_imports from public,anon,authenticated;

create or replace function public.manage_lokli_company_admin_manufacturer_workspace(
 p_manufacturer_organization_id uuid,
 p_action text,
 p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_id uuid;
 v_row jsonb;
 v_item jsonb;
 v_listing_id uuid;
 v_product_id uuid;
 v_sku_id uuid;
 v_import_id uuid;
 v_total int:=0;
 v_imported int:=0;
 v_skipped int:=0;
 v_errors jsonb:='[]'::jsonb;
 v_claim_number text;
 v_recall_number text;
 v_org_id uuid:=p_manufacturer_organization_id;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then
  raise exception 'Company Admin manufacturer management permission required' using errcode='42501';
 end if;
 if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=v_org_id) then
  raise exception 'Manufacturer profile not found' using errcode='P0002';
 end if;
 if jsonb_typeof(coalesce(p_payload,'{}'::jsonb))<>'object' then raise exception 'Payload must be a JSON object' using errcode='22023'; end if;

 case p_action
 when 'add_compliance_document' then
  insert into private.manufacturer_compliance_documents(manufacturer_organization_id,document_type,document_name,document_reference,document_path,issued_on,expires_on,created_by)
  values(v_org_id,p_payload->>'document_type',btrim(p_payload->>'document_name'),nullif(btrim(p_payload->>'document_reference'),''),nullif(btrim(p_payload->>'document_path'),''),nullif(p_payload->>'issued_on','')::date,nullif(p_payload->>'expires_on','')::date,v_actor)
  returning id into v_id;
  v_row:=jsonb_build_object('id',v_id,'status','pending');
 when 'verify_compliance_document' then
  update private.manufacturer_compliance_documents set verification_status=p_payload->>'verification_status',
   verification_note=nullif(btrim(p_payload->>'verification_note'),''),verified_by=v_actor,verified_at=now(),updated_at=now()
  where id=(p_payload->>'document_id')::uuid and manufacturer_organization_id=v_org_id
   and p_payload->>'verification_status' in ('verified','rejected');
  if not found then raise exception 'Document not found or invalid verification status' using errcode='P0002'; end if;
  v_row:=jsonb_build_object('id',p_payload->>'document_id','status',p_payload->>'verification_status');
 when 'bulk_import_catalogue' then
  if jsonb_typeof(p_payload->'rows')<>'array' or jsonb_array_length(p_payload->'rows')>1000 then raise exception 'Provide up to 1000 catalogue rows' using errcode='22023'; end if;
  v_total:=jsonb_array_length(p_payload->'rows');
  insert into private.manufacturer_catalog_imports(manufacturer_organization_id,source_file_name,total_rows,imported_by)
  values(v_org_id,coalesce(nullif(p_payload->>'source_file_name',''),'catalogue-import.csv'),v_total,v_actor) returning id into v_import_id;
  for v_item in select value from jsonb_array_elements(p_payload->'rows') loop
   begin
    select ps.id,ps.product_id into v_sku_id,v_product_id from public.product_skus ps
    where upper(ps.sku_code)=upper(btrim(v_item->>'sku_code')) and ps.status='active'
    limit 1;
    if v_sku_id is null then raise exception 'SKU code not found or inactive'; end if;
    if v_item ? 'product_name' and exists(select 1 from public.products p where p.id=v_product_id and lower(p.title)<>lower(btrim(v_item->>'product_name'))) then
      raise exception 'Product name does not match the matched SKU';
    end if;
    select mpl.id into v_listing_id from public.manufacturer_product_listings mpl
      where mpl.manufacturer_organization_id=v_org_id and mpl.sku_id=v_sku_id limit 1;
    if v_listing_id is null then
      insert into public.manufacturer_product_listings(manufacturer_organization_id,product_id,sku_id,wholesale_price_paise,minimum_order_quantity,availability_status,is_newly_added,published_at,created_by)
      values(v_org_id,v_product_id,v_sku_id,(v_item->>'wholesale_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),'active',true,now(),v_actor);
    else
      update public.manufacturer_product_listings set wholesale_price_paise=(v_item->>'wholesale_price_paise')::bigint,
       minimum_order_quantity=coalesce((v_item->>'minimum_order_quantity')::numeric,1),availability_status='active',updated_at=now()
      where id=v_listing_id;
    end if;
    v_imported:=v_imported+1;
   exception when others then
    v_skipped:=v_skipped+1;
    v_errors:=v_errors||jsonb_build_array(jsonb_build_object('row',v_total-v_skipped+1,'sku_code',v_item->>'sku_code','error',sqlerrm));
   end;
   v_sku_id:=null; v_product_id:=null; v_listing_id:=null;
  end loop;
  update private.manufacturer_catalog_imports set imported_rows=v_imported,skipped_rows=v_skipped,error_rows=v_errors where id=v_import_id;
  v_row:=jsonb_build_object('import_id',v_import_id,'total_rows',v_total,'imported_rows',v_imported,'skipped_rows',v_skipped,'errors',v_errors);
 when 'create_price_list' then
  insert into private.manufacturer_price_lists(manufacturer_organization_id,name,valid_from,valid_until,status,created_by)
  values(v_org_id,btrim(p_payload->>'name'),(p_payload->>'valid_from')::timestamptz,nullif(p_payload->>'valid_until','')::timestamptz,coalesce(p_payload->>'status','active'),v_actor)
  returning id into v_id;
  for v_item in select value from jsonb_array_elements(coalesce(p_payload->'items','[]'::jsonb)) loop
   select id into v_listing_id from public.manufacturer_product_listings
   where id=(v_item->>'listing_id')::uuid and manufacturer_organization_id=v_org_id;
   if v_listing_id is null then raise exception 'Price list item does not belong to this manufacturer'; end if;
   insert into private.manufacturer_price_list_items(price_list_id,manufacturer_product_listing_id,retailer_organization_id,minimum_quantity,unit_price_paise,discount_percent)
   values(v_id,v_listing_id,nullif(v_item->>'retailer_organization_id','')::uuid,coalesce((v_item->>'minimum_quantity')::numeric,1),(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'discount_percent')::numeric,0));
  end loop;
  v_row:=jsonb_build_object('id',v_id,'item_count',jsonb_array_length(coalesce(p_payload->'items','[]'::jsonb)));
 when 'create_warehouse' then
  insert into private.manufacturer_warehouses(manufacturer_organization_id,warehouse_code,name,address_line,locality,city,state,postal_code,contact_name,contact_phone,is_primary,created_by)
  values(v_org_id,btrim(p_payload->>'warehouse_code'),btrim(p_payload->>'name'),btrim(p_payload->>'address_line'),nullif(p_payload->>'locality',''),btrim(p_payload->>'city'),btrim(p_payload->>'state'),btrim(p_payload->>'postal_code'),nullif(p_payload->>'contact_name',''),nullif(p_payload->>'contact_phone',''),coalesce((p_payload->>'is_primary')::boolean,false),v_actor)
  returning id into v_id;
  v_row:=jsonb_build_object('id',v_id);
 when 'create_territory' then
  insert into private.manufacturer_territories(manufacturer_organization_id,territory_name,state,city,postal_codes,delivery_days,warehouse_id,lead_time_days,minimum_order_value_paise,created_by)
  values(v_org_id,btrim(p_payload->>'territory_name'),btrim(p_payload->>'state'),nullif(p_payload->>'city',''),coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'postal_codes','[]'::jsonb))),'{}'),coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'delivery_days','[]'::jsonb))),'{}'),nullif(p_payload->>'warehouse_id','')::uuid,coalesce((p_payload->>'lead_time_days')::int,1),coalesce((p_payload->>'minimum_order_value_paise')::bigint,0),v_actor)
  returning id into v_id;
  v_row:=jsonb_build_object('id',v_id);
 when 'record_quality_check' then
  insert into private.manufacturer_quality_checks(manufacturer_organization_id,store_id,sku_id,batch_number,check_type,result,inspected_quantity,rejected_quantity,defect_code,notes,inspected_by)
  values(v_org_id,nullif(p_payload->>'store_id','')::uuid,(p_payload->>'sku_id')::uuid,btrim(p_payload->>'batch_number'),coalesce(p_payload->>'check_type','pre_dispatch'),p_payload->>'result',nullif(p_payload->>'inspected_quantity','')::numeric,coalesce((p_payload->>'rejected_quantity')::numeric,0),nullif(p_payload->>'defect_code',''),nullif(p_payload->>'notes',''),v_actor)
  returning id into v_id;
  v_row:=jsonb_build_object('id',v_id);
 when 'create_return_claim' then
  v_claim_number:='MRC-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into private.manufacturer_return_claims(claim_number,manufacturer_organization_id,buyer_organization_id,purchase_order_id,invoice_id,claim_type,reason,requested_amount_paise,created_by)
  values(v_claim_number,v_org_id,(p_payload->>'buyer_organization_id')::uuid,nullif(p_payload->>'purchase_order_id','')::uuid,nullif(p_payload->>'invoice_id','')::uuid,p_payload->>'claim_type',btrim(p_payload->>'reason'),coalesce((p_payload->>'requested_amount_paise')::bigint,0),v_actor)
  returning id into v_id;
  for v_item in select value from jsonb_array_elements(coalesce(p_payload->'items','[]'::jsonb)) loop
   insert into private.manufacturer_return_claim_items(claim_id,purchase_order_item_id,sku_id,batch_number,claimed_quantity,unit_rate_paise,reason)
   values(v_id,nullif(v_item->>'purchase_order_item_id','')::uuid,nullif(v_item->>'sku_id','')::uuid,nullif(v_item->>'batch_number',''),(v_item->>'claimed_quantity')::numeric,coalesce((v_item->>'unit_rate_paise')::bigint,0),nullif(v_item->>'reason',''));
  end loop;
  v_row:=jsonb_build_object('id',v_id,'claim_number',v_claim_number);
 when 'review_return_claim' then
  update private.manufacturer_return_claims set status=p_payload->>'status',approved_amount_paise=coalesce((p_payload->>'approved_amount_paise')::bigint,approved_amount_paise),resolution_note=nullif(p_payload->>'resolution_note',''),reviewed_by=v_actor,reviewed_at=now(),updated_at=now()
  where id=(p_payload->>'claim_id')::uuid and manufacturer_organization_id=v_org_id and p_payload->>'status' in ('under_review','approved','rejected','credit_note_issued','closed');
  if not found then raise exception 'Return claim not found or invalid status' using errcode='P0002'; end if;
  v_row:=jsonb_build_object('id',p_payload->>'claim_id','status',p_payload->>'status');
 when 'create_recall' then
  v_recall_number:='MR-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into private.manufacturer_product_recalls(recall_number,manufacturer_organization_id,title,reason,severity,status,target_resolution_date,created_by)
  values(v_recall_number,v_org_id,btrim(p_payload->>'title'),btrim(p_payload->>'reason'),p_payload->>'severity',coalesce(p_payload->>'status','issued'),nullif(p_payload->>'target_resolution_date','')::date,v_actor)
  returning id into v_id;
  for v_item in select value from jsonb_array_elements(coalesce(p_payload->'items','[]'::jsonb)) loop
   insert into private.manufacturer_product_recall_items(recall_id,product_id,sku_id,batch_number,affected_quantity)
   values(v_id,(v_item->>'product_id')::uuid,nullif(v_item->>'sku_id','')::uuid,nullif(v_item->>'batch_number',''),nullif(v_item->>'affected_quantity','')::numeric);
  end loop;
  v_row:=jsonb_build_object('id',v_id,'recall_number',v_recall_number);
 when 'update_recall_status' then
  update private.manufacturer_product_recalls set status=p_payload->>'status',closed_at=case when p_payload->>'status'='completed' then now() else null end,updated_at=now()
  where id=(p_payload->>'recall_id')::uuid and manufacturer_organization_id=v_org_id and p_payload->>'status' in ('issued','in_progress','completed','cancelled');
  if not found then raise exception 'Recall not found or invalid status' using errcode='P0002'; end if;
  v_row:=jsonb_build_object('id',p_payload->>'recall_id','status',p_payload->>'status');
 when 'update_trade_terms' then
  update private.manufacturer_profiles set payment_mode=p_payload->>'payment_mode',credit_days=coalesce((p_payload->>'credit_days')::int,0),credit_limit_paise=coalesce((p_payload->>'credit_limit_paise')::bigint,0),updated_by=v_actor,updated_at=now()
  where organization_id=v_org_id and p_payload->>'payment_mode' in ('cash','credit')
   and (p_payload->>'payment_mode'<>'credit' or (coalesce((p_payload->>'credit_days')::int,0)>0 and coalesce((p_payload->>'credit_limit_paise')::bigint,0)>0));
  if not found then raise exception 'Invalid trade terms or manufacturer not found' using errcode='22023'; end if;
  v_row:=jsonb_build_object('payment_mode',p_payload->>'payment_mode','credit_days',p_payload->>'credit_days','credit_limit_paise',p_payload->>'credit_limit_paise');
 else
  raise exception 'Unsupported manufacturer workspace action: %',p_action using errcode='22023';
 end case;

 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.manufacturer_workspace.'||p_action,'Manufacturer workspace workflow action',null,jsonb_build_object('manufacturer_organization_id',v_org_id,'result',v_row));
 return v_row;
end;
$function$;

revoke all on function public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_lokli_company_admin_manufacturer_workspace(uuid,text,jsonb) to authenticated;

create or replace function public.get_lokli_company_admin_manufacturer_workspace(p_manufacturer_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id) then raise exception 'Manufacturer profile not found' using errcode='P0002'; end if;
 select jsonb_build_object(
  'compliance_documents',coalesce((select jsonb_agg(to_jsonb(d) order by d.expires_on nulls last,d.created_at desc) from private.manufacturer_compliance_documents d where d.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'certificate_alerts',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'document_name',d.document_name,'expires_on',d.expires_on,'verification_status',d.verification_status,'days_to_expiry',d.expires_on-current_date) order by d.expires_on) from private.manufacturer_compliance_documents d where d.manufacturer_organization_id=p_manufacturer_organization_id and d.expires_on is not null and d.expires_on<=current_date+60 and d.verification_status<>'rejected'),'[]'::jsonb),
  'price_lists',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'name',l.name,'valid_from',l.valid_from,'valid_until',l.valid_until,'status',l.status,'items',(select count(*)::int from private.manufacturer_price_list_items i where i.price_list_id=l.id)) order by l.created_at desc) from private.manufacturer_price_lists l where l.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'warehouses',coalesce((select jsonb_agg(to_jsonb(w) order by w.is_primary desc,w.name) from private.manufacturer_warehouses w where w.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'territories',coalesce((select jsonb_agg(to_jsonb(t) order by t.territory_name) from private.manufacturer_territories t where t.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'quality_checks',coalesce((select jsonb_agg(to_jsonb(q) order by q.inspected_at desc) from (select * from private.manufacturer_quality_checks where manufacturer_organization_id=p_manufacturer_organization_id order by inspected_at desc limit 50) q),'[]'::jsonb),
  'return_claims',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('items',(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from private.manufacturer_return_claim_items i where i.claim_id=c.id)) order by c.created_at desc) from (select * from private.manufacturer_return_claims where manufacturer_organization_id=p_manufacturer_organization_id order by created_at desc limit 50) c),'[]'::jsonb),
  'recalls',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('items',(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from private.manufacturer_product_recall_items i where i.recall_id=r.id)) order by r.created_at desc) from (select * from private.manufacturer_product_recalls where manufacturer_organization_id=p_manufacturer_organization_id order by created_at desc limit 50) r),'[]'::jsonb),
  'credit', (select jsonb_build_object('payment_mode',mp.payment_mode,'credit_days',mp.credit_days,'credit_limit_paise',mp.credit_limit_paise,
    'outstanding_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id),0),
    'overdue_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id and i.due_date<current_date),0))
    from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id),
  'performance', (select jsonb_build_object(
    'po_count',count(*),
    'cancelled_count',count(*) filter(where po.status in ('cancelled','rejected')),
    'received_count',count(*) filter(where po.received_at is not null),
    'on_time_count',count(*) filter(where po.received_at is not null and po.expected_delivery_date is not null and po.received_at::date<=po.expected_delivery_date),
    'otif_pct',case when count(*) filter(where po.received_at is not null)=0 then null else round(100.0*count(*) filter(where po.received_at is not null and po.expected_delivery_date is not null and po.received_at::date<=po.expected_delivery_date)/count(*) filter(where po.received_at is not null),2) end,
    'fill_rate_pct',case when coalesce(sum(poi.ordered_quantity),0)=0 then null else round(100.0*coalesce(sum(di.quantity_dispatched),0)/sum(poi.ordered_quantity),2) end)
   from public.purchase_orders po left join public.purchase_order_items poi on poi.purchase_order_id=po.id
   left join public.purchase_order_dispatch_items di on di.purchase_order_item_id=poi.id
   where po.supplier_organization_id=p_manufacturer_organization_id)
 ) into v_result;
 return v_result;
end;
$function$;
revoke all on function public.get_lokli_company_admin_manufacturer_workspace(uuid) from public,anon;
grant execute on function public.get_lokli_company_admin_manufacturer_workspace(uuid) to authenticated;

-- Private bucket for certificates and compliance evidence.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('manufacturer-compliance-documents','manufacturer-compliance-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists manufacturer_compliance_admin_upload on storage.objects;
create policy manufacturer_compliance_admin_upload on storage.objects for insert to authenticated
with check(bucket_id='manufacturer-compliance-documents' and exists(
 select 1 from private.company_admin_grants g where g.user_id=auth.uid() and g.grant_status='active'
 and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])
) and (storage.foldername(name))[1] is not null);
drop policy if exists manufacturer_compliance_admin_read on storage.objects;
create policy manufacturer_compliance_admin_read on storage.objects for select to authenticated
using(bucket_id='manufacturer-compliance-documents' and exists(
 select 1 from private.company_admin_grants g where g.user_id=auth.uid() and g.grant_status='active'
 and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])
));
