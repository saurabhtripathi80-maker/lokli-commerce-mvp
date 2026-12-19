-- Governed platform-control registry with two-person approval.
create table if not exists private.company_admin_platform_controls (
  control_key text primary key,
  display_name text not null,
  description text not null,
  is_enabled boolean not null default true,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  change_reason text not null default 'Initial safe default'
);
create table if not exists private.company_admin_platform_control_requests (
  id uuid primary key default gen_random_uuid(),
  control_key text not null references private.company_admin_platform_controls(control_key),
  proposed_value boolean not null,
  reason text not null check (length(btrim(reason)) >= 5),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_reason text,
  applied_at timestamptz
);
create index if not exists company_admin_control_requests_pending_idx on private.company_admin_platform_control_requests(status, requested_at desc);
insert into private.company_admin_platform_controls(control_key,display_name,description,is_enabled,change_reason) values
 ('customer_checkout_enabled','Customer checkout','Allow customers to submit online marketplace checkouts.',true,'Preserve current platform behaviour'),
 ('retailer_onboarding_enabled','Retailer onboarding','Allow new retailer organisations to complete onboarding.',true,'Preserve current platform behaviour'),
 ('supplier_onboarding_enabled','Supplier onboarding','Allow new supplier organisations to complete onboarding.',true,'Preserve current platform behaviour'),
 ('platform_promotions_enabled','Platform promotions','Allow Lokli platform campaigns and coupon promotions to run.',true,'Preserve current platform behaviour')
on conflict (control_key) do nothing;
revoke all on private.company_admin_platform_controls from public, anon, authenticated;
revoke all on private.company_admin_platform_control_requests from public, anon, authenticated;

create or replace function public.list_lokli_company_admin_platform_controls()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
 if v_actor is null or not exists (select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and g.staff_role='super_admin') then raise exception 'Super Admin permission required' using errcode='42501'; end if;
 return jsonb_build_object(
  'controls',(select coalesce(jsonb_agg(jsonb_build_object('control_key',c.control_key,'display_name',c.display_name,'description',c.description,'is_enabled',c.is_enabled,'updated_at',c.updated_at,'change_reason',c.change_reason) order by c.display_name),'[]'::jsonb) from private.company_admin_platform_controls c),
  'requests',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'control_key',r.control_key,'display_name',c.display_name,'proposed_value',r.proposed_value,'reason',r.reason,'requested_by',r.requested_by,'requested_at',r.requested_at,'status',r.status,'reviewed_by',r.reviewed_by,'reviewed_at',r.reviewed_at,'review_reason',r.review_reason) order by r.requested_at desc),'[]'::jsonb) from private.company_admin_platform_control_requests r join private.company_admin_platform_controls c using(control_key) where r.status='pending')
 );
end; $$;

create or replace function public.request_lokli_company_admin_platform_control(p_control_key text,p_proposed_value boolean,p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_id uuid;
begin
 if v_actor is null or not exists (select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and g.staff_role='super_admin') then raise exception 'Super Admin permission required' using errcode='42501'; end if;
 if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'A reason of at least 5 characters is required' using errcode='22023'; end if;
 if not exists(select 1 from private.company_admin_platform_controls where control_key=p_control_key) then raise exception 'Unknown platform control' using errcode='22023'; end if;
 if exists(select 1 from private.company_admin_platform_control_requests where control_key=p_control_key and status='pending') then raise exception 'A pending request already exists for this control' using errcode='23505'; end if;
 insert into private.company_admin_platform_control_requests(control_key,proposed_value,reason,requested_by) values(p_control_key,p_proposed_value,btrim(p_reason),v_actor) returning id into v_id;
 insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state,request_id)
 select v_actor,'platform_control.requested',btrim(p_reason),jsonb_build_object('control_key',c.control_key,'is_enabled',c.is_enabled),jsonb_build_object('request_id',v_id,'proposed_value',p_proposed_value) from private.company_admin_platform_controls c where c.control_key=p_control_key;
 return v_id;
end; $$;

create or replace function public.review_lokli_company_admin_platform_control(p_request_id uuid,p_approve boolean,p_reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_req private.company_admin_platform_control_requests%rowtype; v_before boolean;
begin
 if v_actor is null or not exists (select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and g.staff_role='super_admin') then raise exception 'Super Admin permission required' using errcode='42501'; end if;
 if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'A review reason of at least 5 characters is required' using errcode='22023'; end if;
 select * into v_req from private.company_admin_platform_control_requests where id=p_request_id for update;
 if not found or v_req.status <> 'pending' then raise exception 'Pending control request not found' using errcode='22023'; end if;
 if v_req.requested_by=v_actor then raise exception 'A different Super Admin must review this request' using errcode='42501'; end if;
 select is_enabled into v_before from private.company_admin_platform_controls where control_key=v_req.control_key for update;
 update private.company_admin_platform_control_requests set status=case when p_approve then 'approved' else 'rejected' end, reviewed_by=v_actor, reviewed_at=now(), review_reason=btrim(p_reason), applied_at=case when p_approve then now() else null end where id=p_request_id;
 if p_approve then update private.company_admin_platform_controls set is_enabled=v_req.proposed_value,updated_by=v_actor,updated_at=now(),change_reason=btrim(p_reason) where control_key=v_req.control_key; end if;
 insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state,request_id)
 values(v_actor,case when p_approve then 'platform_control.approved_and_applied' else 'platform_control.rejected' end,btrim(p_reason),jsonb_build_object('control_key',v_req.control_key,'is_enabled',v_before,'request_id',p_request_id),jsonb_build_object('control_key',v_req.control_key,'is_enabled',case when p_approve then v_req.proposed_value else v_before end,'request_status',case when p_approve then 'approved' else 'rejected' end),p_request_id);
 return true;
end; $$;
revoke all on function public.list_lokli_company_admin_platform_controls() from public,anon;
revoke all on function public.request_lokli_company_admin_platform_control(text,boolean,text) from public,anon;
revoke all on function public.review_lokli_company_admin_platform_control(uuid,boolean,text) from public,anon;
grant execute on function public.list_lokli_company_admin_platform_controls() to authenticated;
grant execute on function public.request_lokli_company_admin_platform_control(text,boolean,text) to authenticated;
grant execute on function public.review_lokli_company_admin_platform_control(uuid,boolean,text) to authenticated;
