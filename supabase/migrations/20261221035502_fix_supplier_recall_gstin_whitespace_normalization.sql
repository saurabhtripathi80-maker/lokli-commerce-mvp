do $migration$
declare
  v_definition text := pg_catalog.pg_get_functiondef(
    'public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text)'::regprocedure
  );
begin
  -- The prior function used a double-escaped \s pattern, which PostgreSQL's
  -- regex engine treated as a literal backslash+s instead of whitespace.
  -- POSIX space classes reliably normalize spaces, tabs and line breaks.
  v_definition := replace(
    v_definition,
    pg_catalog.chr(92) || pg_catalog.chr(92) || 's',
    '[[:space:]]'
  );
  if v_definition = pg_catalog.pg_get_functiondef(
    'public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text)'::regprocedure
  ) then
    raise exception 'Expected escaped whitespace pattern was not found; refusing a no-op migration';
  end if;
  execute v_definition;
end;
$migration$;
