-- A cash movement request key must identify one immutable payload.
-- The shift row is locked before this check, serializing retries within a shift.
CREATE OR REPLACE FUNCTION public.record_lokli_cash_register_movement(
  p_shift_id uuid,
  p_direction text,
  p_amount_paise bigint,
  p_reason text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_shift public.cash_register_shifts%rowtype;
  v_row public.cash_register_movements%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_shift
  from public.cash_register_shifts
  where id = p_shift_id
  for update;

  if not found or v_shift.cashier_id <> v_uid or v_shift.status <> 'open' then
    raise exception 'Open shift not found for this cashier' using errcode = '42501';
  end if;

  if not private.has_store_permission(v_shift.store_id, 'pos.sell') then
    raise exception 'Cash register permission denied' using errcode = '42501';
  end if;

  if p_direction not in ('paid_in','paid_out')
     or p_amount_paise is null
     or p_amount_paise <= 0
     or p_amount_paise > 100000000000 then
    raise exception 'Cash movement is invalid' using errcode = '22023';
  end if;

  if p_reason is null
     or length(btrim(p_reason)) < 3
     or length(p_reason) > 240
     or p_request_id is null then
    raise exception 'A reason and request ID are required' using errcode = '22023';
  end if;

  select * into v_row
  from public.cash_register_movements
  where shift_id = p_shift_id
    and request_id = p_request_id;

  if found then
    if v_row.store_id is distinct from v_shift.store_id
       or v_row.recorded_by is distinct from v_uid
       or v_row.direction is distinct from p_direction
       or v_row.amount_paise is distinct from p_amount_paise
       or v_row.reason is distinct from btrim(p_reason) then
      raise exception 'Request ID has already been used for a different cash movement' using errcode = '23505';
    end if;
    return to_jsonb(v_row);
  end if;

  insert into public.cash_register_movements(
    shift_id, store_id, direction, amount_paise, reason, request_id, recorded_by
  )
  values (
    p_shift_id, v_shift.store_id, p_direction, p_amount_paise, btrim(p_reason), p_request_id, v_uid
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$function$;

REVOKE ALL ON FUNCTION public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid) TO authenticated;
