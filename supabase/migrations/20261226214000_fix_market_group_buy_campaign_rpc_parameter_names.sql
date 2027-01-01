begin;

-- PostgREST resolves RPC arguments by their names. The previous public wrapper
-- had the correct argument types but no argument names, so named RPC calls
-- from the retailer Group Buying form could not be resolved.
drop function if exists public.create_lokli_market_group_buy_campaign(
  uuid, text, text, timestamptz, timestamptz, jsonb
);

create function public.create_lokli_market_group_buy_campaign(
  p_store_id uuid,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_items jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $function$
  select private.create_lokli_market_group_buy_campaign(
    p_store_id, p_title, p_description, p_starts_at, p_ends_at, p_items
  );
$function$;

revoke all on function public.create_lokli_market_group_buy_campaign(
  uuid, text, text, timestamptz, timestamptz, jsonb
) from public, anon;

grant execute on function public.create_lokli_market_group_buy_campaign(
  uuid, text, text, timestamptz, timestamptz, jsonb
) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
