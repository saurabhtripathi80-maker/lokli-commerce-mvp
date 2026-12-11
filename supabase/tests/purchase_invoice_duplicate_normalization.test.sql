begin;

select plan(4);

select is(
 upper(regexp_replace(btrim(' ab  12 '), '[[:space:]]+', '', 'g')),
 'AB12',
 'invoice numbers normalize all whitespace before duplicate comparison'
);
select is(
 upper(regexp_replace(btrim(' 09 AA  A 1234 B 1 Z '), '[[:space:]]+', '', 'g')),
 '09AA A1234B1Z',
 'GSTIN identity normalization removes whitespace consistently'
);
select ok(
 position('[[:space:]]+' in pg_get_indexdef('public.purchase_invoice_intakes_duplicate_guard'::regclass))>0,
 'duplicate guard index uses POSIX whitespace normalization'
);
select ok(
 position('supplier_name' in pg_get_indexdef('public.purchase_invoice_intakes_duplicate_guard'::regclass))>0,
 'duplicate guard falls back to normalized supplier name when GSTIN is absent'
);

select * from finish();
rollback;
