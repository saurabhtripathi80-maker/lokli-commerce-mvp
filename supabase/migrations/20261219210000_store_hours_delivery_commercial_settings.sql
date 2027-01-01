create table if not exists private.company_store_operating_hours (
 store_id uuid not null references public.stores(id) on delete cascade,
 day_of_week smallint not null check(day_of_week between 0 and 6),
 is_closed boolean not null default false,
 opens_at time,
 closes_at time,
 accepts_orders boolean not null default true,
 updated_at timestamptz not null default now(),
 primary key(store_id,day_of_week),
 check(is_closed or (opens_at is not null and closes_at is not null and opens_at<>closes_at))
);
create table if not exists private.company_store_delivery_zones (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete cascade,
 zone_name text not null check(char_length(btrim(zone_name)) between 2 and 120),
 locality text,
 postal_code text check(postal_code is null or postal_code ~ '^[0-9]{6}$'),
 delivery_fee numeric(12,2) not null default 0 check(delivery_fee>=0),
 minimum_order_value numeric(12,2) not null default 0 check(minimum_order_value>=0),
 estimated_delivery_minutes integer not null default 45 check(estimated_delivery_minutes between 5 and 1440),
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists company_store_delivery_zones_store_idx on private.company_store_delivery_zones(store_id,is_active);
create table if not exists private.company_store_commercial_settings (
 store_id uuid primary key references public.stores(id) on delete cascade,
 minimum_order_value numeric(12,2) not null default 0 check(minimum_order_value>=0),
 default_delivery_fee numeric(12,2) not null default 0 check(default_delivery_fee>=0),
 free_delivery_threshold numeric(12,2) check(free_delivery_threshold is null or free_delivery_threshold>=0),
 accepted_payment_methods text[] not null default array['cash','upi','online']::text[],
 gstin text,
 invoice_prefix text not null default 'LOK' check(invoice_prefix ~ '^[A-Za-z0-9-]{2,10}$'),
 invoice_footer text,
 return_window_hours integer not null default 24 check(return_window_hours between 0 and 720),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id),
 check(gstin is null or gstin ~ '^[0-9A-Z]{15}$'),
 check(accepted_payment_methods <@ array['cash','upi','card','online']::text[] and cardinality(accepted_payment_methods)>0)
);
create table if not exists private.company_store_configuration_audit (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete cascade,
 actor_user_id uuid not null references auth.users(id),
 before_state jsonb,
 after_state jsonb not null,
 created_at timestamptz not null default now()
);
alter table private.company_store_operating_hours enable row level security;
alter table private.company_store_delivery_zones enable row level security;
alter table private.company_store_commercial_settings enable row level security;
alter table private.company_store_configuration_audit enable row level security;
revoke all on private.company_store_operating_hours,private.company_store_delivery_zones,private.company_store_commercial_settings,private.company_store_configuration_audit from public,anon,authenticated;

create or replace function public.get_lokli_store_configuration(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=(select auth.uid());
begin
 if v_actor is null or not private.has_store_permission(p_store_id,'store.settings.manage') then
  raise exception 'Store settings permission required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'operating_hours',coalesce((select jsonb_agg(jsonb_build_object('day_of_week',h.day_of_week,'is_closed',h.is_closed,'opens_at',h.opens_at,'closes_at',h.closes_at,'accepts_orders',h.accepts_orders) order by h.day_of_week) from private.company_store_operating_hours h where h.store_id=p_store_id),'[]'::jsonb),
  'delivery_zones',coalesce((select jsonb_agg(jsonb_build_object('id',z.id,'zone_name',z.zone_name,'locality',z.locality,'postal_code',z.postal_code,'delivery_fee',z.delivery_fee,'minimum_order_value',z.minimum_order_value,'estimated_delivery_minutes',z.estimated_delivery_minutes,'is_active',z.is_active) order by z.zone_name) from private.company_store_delivery_zones z where z.store_id=p_store_id),'[]'::jsonb),
  'commercial',coalesce((select jsonb_build_object('minimum_order_value',c.minimum_order_value,'default_delivery_fee',c.default_delivery_fee,'free_delivery_threshold',c.free_delivery_threshold,'accepted_payment_methods',c.accepted_payment_methods,'gstin',c.gstin,'invoice_prefix',c.invoice_prefix,'invoice_footer',c.invoice_footer,'return_window_hours',c.return_window_hours) from private.company_store_commercial_settings c where c.store_id=p_store_id),
   jsonb_build_object('minimum_order_value',0,'default_delivery_fee',0,'free_delivery_threshold',null,'accepted_payment_methods',array['cash','upi','online'],'gstin',null,'invoice_prefix','LOK','invoice_footer',null,'return_window_hours',24))
 );
end;
$function$;

create or replace function public.save_lokli_store_configuration(p_store_id uuid,p_configuration jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=(select auth.uid());
 v_before jsonb;
 v_after jsonb;
 v_row jsonb;
 v_methods text[];
begin
 if v_actor is null or not private.has_store_permission(p_store_id,'store.settings.manage') then
  raise exception 'Store settings permission required' using errcode='42501';
 end if;
 if jsonb_typeof(p_configuration)<>'object' then raise exception 'Configuration must be a JSON object' using errcode='22023'; end if;
 v_before:=public.get_lokli_store_configuration(p_store_id);
 if jsonb_typeof(coalesce(p_configuration->'operating_hours','[]'::jsonb))<>'array'
   or jsonb_typeof(coalesce(p_configuration->'delivery_zones','[]'::jsonb))<>'array'
   or jsonb_typeof(coalesce(p_configuration->'commercial','{}'::jsonb))<>'object' then
  raise exception 'Invalid store configuration sections' using errcode='22023';
 end if;
 v_methods:=array(select jsonb_array_elements_text(coalesce(p_configuration#>'{commercial,accepted_payment_methods}','["cash","upi","online"]'::jsonb)));
 if cardinality(v_methods)=0 or not v_methods <@ array['cash','upi','card','online']::text[] then
  raise exception 'Choose one or more supported payment methods' using errcode='22023';
 end if;
 if coalesce((p_configuration#>>'{commercial,minimum_order_value}')::numeric,0)<0
   or coalesce((p_configuration#>>'{commercial,default_delivery_fee}')::numeric,0)<0
   or coalesce((p_configuration#>>'{commercial,return_window_hours}')::integer,24) not between 0 and 720 then
  raise exception 'Invalid commercial settings' using errcode='22023';
 end if;
 delete from private.company_store_operating_hours where store_id=p_store_id;
 for v_row in select value from jsonb_array_elements(coalesce(p_configuration->'operating_hours','[]'::jsonb)) loop
  insert into private.company_store_operating_hours(store_id,day_of_week,is_closed,opens_at,closes_at,accepts_orders)
  values(p_store_id,(v_row->>'day_of_week')::smallint,coalesce((v_row->>'is_closed')::boolean,false),
   nullif(v_row->>'opens_at','')::time,nullif(v_row->>'closes_at','')::time,coalesce((v_row->>'accepts_orders')::boolean,true));
 end loop;
 delete from private.company_store_delivery_zones where store_id=p_store_id;
 for v_row in select value from jsonb_array_elements(coalesce(p_configuration->'delivery_zones','[]'::jsonb)) loop
  insert into private.company_store_delivery_zones(store_id,zone_name,locality,postal_code,delivery_fee,minimum_order_value,estimated_delivery_minutes,is_active)
  values(p_store_id,btrim(v_row->>'zone_name'),nullif(btrim(v_row->>'locality'),''),nullif(btrim(v_row->>'postal_code'),''),
   coalesce((v_row->>'delivery_fee')::numeric,0),coalesce((v_row->>'minimum_order_value')::numeric,0),
   coalesce((v_row->>'estimated_delivery_minutes')::integer,45),coalesce((v_row->>'is_active')::boolean,true));
 end loop;
 insert into private.company_store_commercial_settings(store_id,minimum_order_value,default_delivery_fee,free_delivery_threshold,accepted_payment_methods,gstin,invoice_prefix,invoice_footer,return_window_hours,updated_at,updated_by)
 values(p_store_id,coalesce((p_configuration#>>'{commercial,minimum_order_value}')::numeric,0),
  coalesce((p_configuration#>>'{commercial,default_delivery_fee}')::numeric,0),
  nullif(p_configuration#>>'{commercial,free_delivery_threshold}','')::numeric,v_methods,
  nullif(upper(btrim(p_configuration#>>'{commercial,gstin}')),''),coalesce(nullif(btrim(p_configuration#>>'{commercial,invoice_prefix}'),''),'LOK'),
  nullif(btrim(p_configuration#>>'{commercial,invoice_footer}'),''),coalesce((p_configuration#>>'{commercial,return_window_hours}')::integer,24),now(),v_actor)
 on conflict(store_id) do update set minimum_order_value=excluded.minimum_order_value,default_delivery_fee=excluded.default_delivery_fee,
  free_delivery_threshold=excluded.free_delivery_threshold,accepted_payment_methods=excluded.accepted_payment_methods,gstin=excluded.gstin,
  invoice_prefix=excluded.invoice_prefix,invoice_footer=excluded.invoice_footer,return_window_hours=excluded.return_window_hours,updated_at=now(),updated_by=v_actor;
 v_after:=public.get_lokli_store_configuration(p_store_id);
 insert into private.company_store_configuration_audit(store_id,actor_user_id,before_state,after_state) values(p_store_id,v_actor,v_before,v_after);
 return v_after;
end;
$function$;
revoke all on function public.get_lokli_store_configuration(uuid) from public,anon;
revoke all on function public.save_lokli_store_configuration(uuid,jsonb) from public,anon;
grant execute on function public.get_lokli_store_configuration(uuid) to authenticated;
grant execute on function public.save_lokli_store_configuration(uuid,jsonb) to authenticated;
