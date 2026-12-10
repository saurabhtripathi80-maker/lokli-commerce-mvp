begin;

-- The privileged implementation is created/replaced directly in the private schema
-- by 20261210120000. Do not ALTER ... SET SCHEMA: an earlier migration already
-- created the private function and moving the public version would collide with it.
revoke all on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)
  from public, anon, authenticated;
grant execute on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)
  to authenticated;

-- Expose only an invoker wrapper through the Data API.
create or replace function public.create_lokli_order_pos_partial_sale(
  p_store_order_id uuid,
  p_request_id uuid,
  p_items jsonb,
  p_customer_note text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.create_lokli_order_pos_partial_sale(
    p_store_order_id,
    p_request_id,
    p_items,
    p_customer_note
  );
$function$;

revoke all on function public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)
  from public, anon;
grant execute on function public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)
  to authenticated;

commit;
