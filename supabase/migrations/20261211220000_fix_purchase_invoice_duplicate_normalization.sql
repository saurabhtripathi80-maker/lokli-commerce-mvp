begin;

-- Rebuild the active invoice duplicate guard with correct whitespace normalization.
-- If previously accepted duplicates collide under the corrected key, fail safely
-- and require a manual duplicate review rather than silently deleting/merging rows.
do $migration$
begin
  if exists (
    select 1
    from public.purchase_invoice_intakes i
    where i.invoice_number is not null
      and btrim(i.invoice_number) <> ''
      and i.status <> 'rejected'
    group by
      i.store_id,
      coalesce(
        nullif(upper(regexp_replace(btrim(coalesce(i.supplier_gstin,'')), '[[:space:]]+', '', 'g')), ''),
        upper(regexp_replace(btrim(coalesce(i.supplier_name,'')), '[[:space:]]+', '', 'g'))
      ),
      upper(regexp_replace(btrim(i.invoice_number), '[[:space:]]+', '', 'g'))
    having count(*) > 1
  ) then
    raise exception 'Cannot rebuild purchase invoice duplicate guard: existing active duplicate invoice identities require manual review';
  end if;
end;
$migration$;

drop index if exists public.purchase_invoice_intakes_duplicate_guard;

create unique index purchase_invoice_intakes_duplicate_guard
on public.purchase_invoice_intakes (
  store_id,
  coalesce(
    nullif(upper(regexp_replace(btrim(coalesce(supplier_gstin,'')), '[[:space:]]+', '', 'g')), ''),
    upper(regexp_replace(btrim(coalesce(supplier_name,'')), '[[:space:]]+', '', 'g'))
  ),
  upper(regexp_replace(btrim(coalesce(invoice_number,'')), '[[:space:]]+', '', 'g'))
)
where invoice_number is not null and btrim(invoice_number) <> ''
  and status <> 'rejected';

commit;
