begin;

select plan(3);

insert into auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
  ('d5300000-0000-4000-8000-000000000001','authenticated','authenticated',
   'team-list@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb);

insert into public.organizations (id,name,organization_type,status,created_by)
values
  ('d5300000-0000-4000-8000-000000000010','Team listing test mart','retailer','active',
   'd5300000-0000-4000-8000-000000000001');

insert into public.organization_memberships (organization_id,user_id,role,status)
values
  ('d5300000-0000-4000-8000-000000000010',
   'd5300000-0000-4000-8000-000000000001','staff','active');

insert into public.stores (id,organization_id,name,status,created_by)
values
  ('d5300000-0000-4000-8000-000000000011',
   'd5300000-0000-4000-8000-000000000010','Team listing test store','active',
   'd5300000-0000-4000-8000-000000000001');

insert into public.store_memberships (store_id,organization_id,user_id,role,status,created_by)
values
  ('d5300000-0000-4000-8000-000000000011',
   'd5300000-0000-4000-8000-000000000010',
   'd5300000-0000-4000-8000-000000000001','owner','active',
   'd5300000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.sub','d5300000-0000-4000-8000-000000000001',true);

select is(
  (select email from public.list_lokli_store_team_members(
    'd5300000-0000-4000-8000-000000000011'::uuid
  ) where user_id='d5300000-0000-4000-8000-000000000001'::uuid),
  'team-list@lokli.invalid',
  'team member listing returns the authenticated member email as text'
);

select is(
  (select role from public.list_lokli_store_team_members(
    'd5300000-0000-4000-8000-000000000011'::uuid
  ) where user_id='d5300000-0000-4000-8000-000000000001'::uuid),
  'owner',
  'team member listing returns the store role'
);

select is(
  (select status from public.list_lokli_store_team_members(
    'd5300000-0000-4000-8000-000000000011'::uuid
  ) where user_id='d5300000-0000-4000-8000-000000000001'::uuid),
  'active',
  'team member listing returns the active membership status'
);

reset role;
select * from finish();
rollback;
