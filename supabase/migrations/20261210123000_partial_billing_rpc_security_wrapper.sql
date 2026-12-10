begin;

-- Keep the privileged implementation in the non-exposed private schema.
alter function public.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)
  set schema private;

revoke all on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)
  from public, anon;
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
