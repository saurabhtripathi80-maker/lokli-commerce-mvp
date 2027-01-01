-- Restore the retailer supplier relationship write RPC as a replayable migration.
-- Direct table writes are intentionally revoked by the separate relationship-write hardening migration.
create or replace function public.save_lokli_retailer_supplier_relationship(
  p_store_id uuid, p_supplier_organization_id uuid,
  p_contact_name text default null, p_contact_phone text default null,
  p_contact_email text default null, p_supplier_address text default null,
  p_payment_terms_days integer default 0, p_internal_notes text default null,
  p_is_preferred boolean default false, p_is_active boolean default true
)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_buyer uuid; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Supplier management permission required' using errcode='42501';
  end if;
  select organization_id into v_buyer from public.stores where id=p_store_id and status='active';
  if v_buyer is null then raise exception 'Active store not found'; end if;
  if not exists(select 1 from public.organizations where id=p_supplier_organization_id and organization_type='supplier' and status='active') then
    raise exception 'Active supplier organisation not found';
  end if;
  if p_payment_terms_days is null or p_payment_terms_days not between 0 and 365 then raise exception 'Payment terms must be 0 to 365 days'; end if;
  if p_contact_name is not null and length(btrim(p_contact_name))>120 then raise exception 'Contact name is too long'; end if;
  if p_contact_phone is not null and p_contact_phone !~ '^[+0-9() .-]{7,20}$' then raise exception 'Enter a valid Indian phone number'; end if;
  if p_contact_email is not null and (length(p_contact_email)>254 or p_contact_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}$') then raise exception 'Enter a valid email address'; end if;
  if p_supplier_address is not null and length(p_supplier_address)>500 then raise exception 'Supplier address is too long'; end if;
  if p_internal_notes is not null and length(p_internal_notes)>2000 then raise exception 'Supplier notes are too long'; end if;
  insert into public.retailer_supplier_relationships(
    buyer_organization_id,supplier_organization_id,contact_name,contact_phone,contact_email,
    supplier_address,payment_terms_days,internal_notes,is_preferred,is_active,created_by,updated_by
  ) values (
    v_buyer,p_supplier_organization_id,nullif(btrim(p_contact_name),''),nullif(btrim(p_contact_phone),''),
    nullif(btrim(p_contact_email),''),nullif(btrim(p_supplier_address),''),p_payment_terms_days,
    nullif(btrim(p_internal_notes),''),coalesce(p_is_preferred,false),coalesce(p_is_active,true),auth.uid(),auth.uid()
  )
  on conflict (buyer_organization_id,supplier_organization_id) do update set
    contact_name=excluded.contact_name,contact_phone=excluded.contact_phone,contact_email=excluded.contact_email,
    supplier_address=excluded.supplier_address,payment_terms_days=excluded.payment_terms_days,
    internal_notes=excluded.internal_notes,is_preferred=excluded.is_preferred,is_active=excluded.is_active,
    updated_by=auth.uid(),updated_at=now()
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.save_lokli_retailer_supplier_relationship(uuid,uuid,text,text,text,text,integer,text,boolean,boolean) from public, anon;
grant execute on function public.save_lokli_retailer_supplier_relationship(uuid,uuid,text,text,text,text,integer,text,boolean,boolean) to authenticated;
