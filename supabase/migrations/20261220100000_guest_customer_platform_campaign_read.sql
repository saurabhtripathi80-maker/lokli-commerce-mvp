-- Allow guest visitors to see only active campaigns explicitly targeted to all customers.
-- Authenticated customer requests retain the existing personalized targeting and holdout assignment flow.
create or replace function public.get_lokli_customer_platform_campaigns()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_campaign record;
  v_group text;
  v_result jsonb := '[]'::jsonb;
begin
  if v_user is null then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'description', c.description,
          'campaign_type', c.campaign_type,
          'starts_at', c.starts_at,
          'ends_at', c.ends_at,
          'audience_level', c.audience_level
        ) order by c.created_at desc
      ),
      '[]'::jsonb
    )
    into v_result
    from private.company_admin_platform_campaigns c
    where c.status = 'active'
      and now() >= c.starts_at
      and now() < c.ends_at
      and c.audience_level = 'all_customers';
    return v_result;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_user
      and p.role::text = 'customer'
      and p.account_status::text = 'active'
  ) then
    raise exception 'Active customer account required' using errcode = '42501';
  end if;

  for v_campaign in
    select c.*
    from private.company_admin_platform_campaigns c
    where c.status = 'active'
      and now() >= c.starts_at
      and now() < c.ends_at
      and c.audience_level in (
        'all_customers','new_customers','first_order_customers','repeat_customers',
        'inactive_customers','high_value_customers','area','state','time_session'
      )
      and private.is_lokli_customer_in_campaign_segment(v_user,c.audience_level,c.targeting)
    order by c.created_at desc
  loop
    select a.audience_group into v_group
    from private.company_admin_campaign_audience_assignments a
    where a.campaign_id = v_campaign.id and a.user_id = v_user;

    if v_group is null then
      v_group := case
        when coalesce(nullif(v_campaign.targeting->>'holdout_percent','')::int,0) > 0
          and mod(abs(hashtextextended(v_campaign.id::text || ':' || v_user::text,0)),100)
            < least(50,greatest(0,(v_campaign.targeting->>'holdout_percent')::int))
        then 'holdout'
        else 'exposed'
      end;
      insert into private.company_admin_campaign_audience_assignments(campaign_id,user_id,audience_group)
      values(v_campaign.id,v_user,v_group)
      on conflict do nothing;
      select a.audience_group into v_group
      from private.company_admin_campaign_audience_assignments a
      where a.campaign_id = v_campaign.id and a.user_id = v_user;
    end if;

    if v_group = 'exposed' then
      insert into private.company_admin_campaign_events(campaign_id,user_id,event_type,audience_group)
      values(v_campaign.id,v_user,'impression','exposed')
      on conflict do nothing;
      v_result := v_result || jsonb_build_array(jsonb_build_object(
        'id',v_campaign.id,
        'name',v_campaign.name,
        'description',v_campaign.description,
        'campaign_type',v_campaign.campaign_type,
        'starts_at',v_campaign.starts_at,
        'ends_at',v_campaign.ends_at,
        'audience_level',v_campaign.audience_level
      ));
    end if;
  end loop;
  return v_result;
end;
$function$;

revoke all on function public.get_lokli_customer_platform_campaigns() from public, anon;
grant execute on function public.get_lokli_customer_platform_campaigns() to anon, authenticated;
