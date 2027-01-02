create or replace function private.company_admin_campaign_audience_count(p_level text, p_targeting jsonb)
returns bigint
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_count bigint;
  v_state text := nullif(btrim(p_targeting->>'state'),'');
  v_area text := nullif(btrim(p_targeting->>'area'),'');
begin
  if not private.is_platform_admin() then
    raise exception 'Platform admin permission required' using errcode='42501';
  end if;

  if p_level='time_session' then
    select count(*) into v_count from public.profiles p
    where p.role::text='customer' and p.account_status::text='active';
  elsif p_level in ('all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state') then
    select count(*) into v_count from public.profiles p
    where private.is_lokli_customer_in_campaign_segment(p.id,p_level,p_targeting);
  elsif p_level in ('all_retailers','new_retailers','retailers','suppliers','manufacturers') then
    select count(distinct o.id) into v_count
    from public.organizations o
    where o.status='active'
      and o.organization_type=case
        when p_level in ('all_retailers','new_retailers','retailers') then 'retailer'
        when p_level='suppliers' then 'supplier'
        else 'manufacturer'
      end
      and (p_level<>'new_retailers' or o.created_at>=now()-coalesce(nullif(p_targeting->>'new_retailer_days','')::int,30)*interval '1 day')
      and (v_state is null or exists(
        select 1 from public.stores s where s.organization_id=o.id and lower(s.state)=lower(v_state)
      ))
      and (v_area is null or exists(
        select 1 from public.stores s where s.organization_id=o.id and lower(s.locality)=lower(v_area)
      ));
  else
    v_count:=0;
  end if;

  return coalesce(v_count,0);
end;
$function$;

revoke all on function private.company_admin_campaign_audience_count(text,jsonb) from public, anon;
grant execute on function private.company_admin_campaign_audience_count(text,jsonb) to authenticated, service_role;
