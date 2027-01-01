create or replace function private.emit_lokli_supplier_operational_notification(p_org_id uuid,p_org_type text,p_event_type text,p_entity_type text,p_entity_id uuid,p_title text,p_body text,p_target_path text,p_metadata jsonb default '{}'::jsonb,p_dedupe_suffix text default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_recipient record;v_key text;
begin
 if p_org_id is null or p_org_type not in ('supplier','retailer') or p_entity_id is null then return; end if;
 for v_recipient in select distinct m.user_id from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org_id and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type=p_org_type
 loop
  v_key:=concat_ws(':',p_event_type,p_entity_type,p_entity_id::text,p_org_id::text,v_recipient.user_id::text,coalesce(p_dedupe_suffix,''));
  insert into public.supplier_operational_notifications(recipient_user_id,organization_id,organization_type,event_type,entity_type,entity_id,title,body,target_path,metadata,dedupe_key)
  values(v_recipient.user_id,p_org_id,p_org_type,p_event_type,p_entity_type,p_entity_id,left(p_title,160),left(p_body,500),p_target_path,coalesce(p_metadata,'{}'::jsonb),v_key)
  on conflict(dedupe_key) do nothing;
 end loop;
end;
$function$;
revoke all on function private.emit_lokli_supplier_operational_notification(uuid,text,text,text,uuid,text,text,text,jsonb,text) from public,anon,authenticated;
