-- Retailer-created suppliers receive a permanent organisation identity and remain pending until Company Admin activation.
create unique index if not exists organizations_normalized_gstin_uidx
  on public.organizations (regexp_replace(upper(btrim(gstin)), '[^A-Z0-9]', '', 'g'))
  where nullif(btrim(gstin), '') is not null;

create or replace function public.create_lokli_retailer_supplier(
  p_store_id uuid,
  p_supplier_name text,
  p_legal_name text default null,
  p_gstin text default null,
  p_contact_name text default null,
  p_contact_phone text default null,
  p_contact_email text default null,
  p_supplier_address text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_buyer uuid;
  v_name text := nullif(btrim(p_supplier_name), '');
  v_gstin text := nullif(regexp_replace(upper(btrim(coalesce(p_gstin, ''))), '[^A-Z0-9]', '', 'g'), '');
  v_phone text := nullif(btrim(p_contact_phone), '');
  v_email text := nullif(lower(btrim(p_contact_email)), '');
  v_supplier_id uuid;
  v_supplier_status text;
  v_supplier_name text;
  v_match_count integer := 0;
  v_created boolean := false;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_store_id is null or not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Supplier management permission required' using errcode='42501';
  end if;
  select s.organization_id into v_buyer
  from public.stores s
  where s.id=p_store_id and s.status='active'
    and exists(select 1 from public.organizations o where o.id=s.organization_id and o.organization_type='retailer');
  if v_buyer is null then raise exception 'Active retailer store not found' using errcode='P0002'; end if;
  if v_name is null or char_length(v_name) not between 2 and 160 then
    raise exception 'Supplier name must be between 2 and 160 characters' using errcode='22023';
  end if;
  if p_legal_name is not null and char_length(btrim(p_legal_name))>200 then raise exception 'Legal name is too long' using errcode='22023'; end if;
  if v_gstin is not null and v_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    raise exception 'Enter a valid 15-character GSTIN' using errcode='22023';
  end if;
  if v_phone is not null and v_phone !~ '^[+0-9() .-]{7,20}$' then raise exception 'Enter a valid supplier phone number' using errcode='22023'; end if;
  if v_email is not null and (char_length(v_email)>254 or v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$') then
    raise exception 'Enter a valid supplier email address' using errcode='22023';
  end if;
  if p_contact_name is not null and char_length(btrim(p_contact_name))>120 then raise exception 'Contact name is too long' using errcode='22023'; end if;
  if p_supplier_address is not null and char_length(btrim(p_supplier_address))>500 then raise exception 'Supplier address is too long' using errcode='22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    coalesce(v_gstin,lower(regexp_replace(v_name,'[[:space:]]+',' ','g'))||':'||coalesce(v_phone,'')||':'||coalesce(v_email,'')),0
  ));

  if v_gstin is not null then
    select count(*)::integer,(array_agg(o.id order by o.created_at))[1]
      into v_match_count,v_supplier_id
    from public.organizations o
    where o.organization_type='supplier'
      and regexp_replace(upper(btrim(coalesce(o.gstin,''))),'[^A-Z0-9]','','g')=v_gstin
      and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id);
  elsif v_phone is not null or v_email is not null then
    select count(distinct o.id)::integer,(array_agg(distinct o.id order by o.id))[1]
      into v_match_count,v_supplier_id
    from public.organizations o
    join public.retailer_supplier_relationships rel on rel.supplier_organization_id=o.id
    where o.organization_type='supplier'
      and lower(regexp_replace(btrim(o.name),'[[:space:]]+',' ','g'))=lower(regexp_replace(v_name,'[[:space:]]+',' ','g'))
      and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
      and ((v_phone is not null and regexp_replace(coalesce(rel.contact_phone,''),'[^0-9]','','g')=regexp_replace(v_phone,'[^0-9]','','g'))
        or (v_email is not null and lower(coalesce(rel.contact_email,''))=v_email));
  end if;

  if v_match_count>1 then
    raise exception 'More than one matching supplier identity exists. Ask Lokli Admin to resolve the duplicate before adding.' using errcode='23505';
  elsif v_match_count=1 then
    select o.status,o.name into v_supplier_status,v_supplier_name from public.organizations o where o.id=v_supplier_id;
    if v_supplier_status='suspended' then raise exception 'This supplier is suspended by Lokli Admin. Contact support.' using errcode='42501'; end if;
  else
    insert into public.organizations(name,organization_type,legal_name,gstin,status,created_by)
    values(v_name,'supplier',nullif(btrim(p_legal_name),''),v_gstin,'pending',v_actor)
    returning id,status,name into v_supplier_id,v_supplier_status,v_supplier_name;
    v_created:=true;
  end if;

  insert into public.retailer_supplier_relationships(
    buyer_organization_id,supplier_organization_id,contact_name,contact_phone,contact_email,
    supplier_address,payment_terms_days,is_preferred,is_active,created_by,updated_by
  ) values (
    v_buyer,v_supplier_id,nullif(btrim(p_contact_name),''),v_phone,v_email,
    nullif(btrim(p_supplier_address),''),0,false,true,v_actor,v_actor
  )
  on conflict(buyer_organization_id,supplier_organization_id) do update set
    contact_name=coalesce(excluded.contact_name,public.retailer_supplier_relationships.contact_name),
    contact_phone=coalesce(excluded.contact_phone,public.retailer_supplier_relationships.contact_phone),
    contact_email=coalesce(excluded.contact_email,public.retailer_supplier_relationships.contact_email),
    supplier_address=coalesce(excluded.supplier_address,public.retailer_supplier_relationships.supplier_address),
    is_active=true,updated_by=v_actor,updated_at=now();

  return jsonb_build_object('status',v_supplier_status,'supplier_name',v_supplier_name,
    'created',v_created,'admin_activation_required',v_supplier_status='pending');
end;
$function$;

revoke all on function public.create_lokli_retailer_supplier(uuid,text,text,text,text,text,text,text) from public,anon;
grant execute on function public.create_lokli_retailer_supplier(uuid,text,text,text,text,text,text,text) to authenticated;

create or replace function public.get_lokli_retailer_suppliers(p_store_id uuid)
returns table(
 supplier_organization_id uuid,supplier_name text,legal_name text,gstin text,supplier_status text,
 relationship_id uuid,contact_name text,contact_phone text,contact_email text,supplier_address text,
 payment_terms_days integer,internal_notes text,is_preferred boolean,relationship_active boolean,
 purchase_order_count bigint,purchase_value_paise bigint,open_po_count bigint,dispatched_po_count bigint,
 received_po_count bigint,invoice_count bigint,invoiced_amount_paise bigint,paid_amount_paise bigint,
 outstanding_amount_paise bigint,overdue_invoice_count bigint,on_time_receipt_count bigint,
 total_receipt_count bigint,last_purchase_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $function$
declare v_buyer uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then
  raise exception 'Supplier management permission required' using errcode='42501';
 end if;
 select s.organization_id into v_buyer from public.stores s where s.id=p_store_id and s.status='active';
 if v_buyer is null then raise exception 'Active store not found'; end if;
 return query
 with supplier_set as (
  select o.id,o.name,o.legal_name,o.gstin,o.status from public.organizations o
  where o.organization_type='supplier' and o.status in ('active','pending')
   and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
   and (
    (o.status='active' and (
      exists(select 1 from public.purchase_orders po where po.supplier_organization_id=o.id and po.buyer_organization_id=v_buyer)
      or exists(select 1 from public.supplier_group_buy_campaigns c where c.supplier_organization_id=o.id and c.status in ('active','completed','closed'))
      or exists(select 1 from public.retailer_supplier_relationships r where r.buyer_organization_id=v_buyer and r.supplier_organization_id=o.id and r.is_active)
    ))
    or (o.status='pending' and exists(
      select 1 from public.retailer_supplier_relationships r
      where r.buyer_organization_id=v_buyer and r.supplier_organization_id=o.id and r.is_active
    ))
   )
 ), po_stats as (
  select po.supplier_organization_id,count(*) po_count,coalesce(sum(po.subtotal_paise),0)::bigint value_paise,
   count(*) filter(where po.status in ('pending_supplier_confirmation','confirmed','partially_dispatched')) open_count,
   count(*) filter(where po.status in ('dispatched','partially_received')) dispatched_count,
   count(*) filter(where po.status='received') received_count,max(po.created_at) last_at
  from public.purchase_orders po where po.buyer_organization_id=v_buyer group by po.supplier_organization_id
 ), invoice_stats as (
  select po.supplier_organization_id,count(i.id) invoice_count,coalesce(sum(i.invoice_total_paise),0)::bigint invoiced,
   coalesce(sum(i.paid_amount_paise),0)::bigint paid,
   count(i.id) filter(where i.payment_status not in ('paid','settled') and i.due_date<current_date) overdue
  from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id
  where po.buyer_organization_id=v_buyer group by po.supplier_organization_id
 ), receipt_stats as (
  select po.supplier_organization_id,count(distinct gr.id) filter(where gr.received_at::date<=po.expected_delivery_date) on_time,
   count(distinct gr.id) receipt_count
  from public.purchase_goods_receipts gr join public.purchase_orders po on po.id=gr.purchase_order_id
  where po.buyer_organization_id=v_buyer and po.expected_delivery_date is not null group by po.supplier_organization_id
 )
 select ss.id,ss.name,ss.legal_name,ss.gstin,ss.status,rel.id,rel.contact_name,rel.contact_phone,rel.contact_email,rel.supplier_address,
  coalesce(rel.payment_terms_days,0),rel.internal_notes,coalesce(rel.is_preferred,false),coalesce(rel.is_active,true),
  coalesce(ps.po_count,0),coalesce(ps.value_paise,0),coalesce(ps.open_count,0),coalesce(ps.dispatched_count,0),coalesce(ps.received_count,0),
  coalesce(ins.invoice_count,0),coalesce(ins.invoiced,0),coalesce(ins.paid,0),greatest(coalesce(ins.invoiced,0)-coalesce(ins.paid,0),0),
  coalesce(ins.overdue,0),coalesce(rs.on_time,0),coalesce(rs.receipt_count,0),ps.last_at
 from supplier_set ss
 left join public.retailer_supplier_relationships rel on rel.buyer_organization_id=v_buyer and rel.supplier_organization_id=ss.id
 left join po_stats ps on ps.supplier_organization_id=ss.id
 left join invoice_stats ins on ins.supplier_organization_id=ss.id
 left join receipt_stats rs on rs.supplier_organization_id=ss.id
 where coalesce(rel.is_active,true)=true
 order by coalesce(rel.is_preferred,false) desc,coalesce(ps.last_at,'-infinity'::timestamptz) desc,ss.name;
end;
$function$;
revoke all on function public.get_lokli_retailer_suppliers(uuid) from public,anon;
grant execute on function public.get_lokli_retailer_suppliers(uuid) to authenticated;
