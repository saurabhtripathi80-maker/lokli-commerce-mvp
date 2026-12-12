-- Fail closed: generic inventory returns cannot add saleable stock.
-- Re-enable returns only with the approved physical intake, inspection,
-- disposition and batch-provenance workflow (see PR #44 contract design).

create or replace function private.guard_lokli_uninspected_inventory_return()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.movement_type = 'return' then
    raise exception
      'Customer return stock must use the controlled return intake workflow; generic return movements are disabled'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

drop trigger if exists inventory_movements_guard_uninspected_return
  on public.inventory_movements;

create trigger inventory_movements_guard_uninspected_return
before insert or update on public.inventory_movements
for each row
execute function private.guard_lokli_uninspected_inventory_return();

revoke all on function private.guard_lokli_uninspected_inventory_return() from public, anon, authenticated;
