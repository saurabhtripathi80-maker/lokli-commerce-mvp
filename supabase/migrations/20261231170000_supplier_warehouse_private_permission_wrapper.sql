-- Keep the dispute authorization primitive inaccessible to browser roles.
-- Existing RLS policies call a narrow current-user wrapper instead.
revoke all on function private.has_platform_dispute_permission(uuid, text)
  from public, anon, authenticated, service_role;

create or replace function private.has_platform_dispute_permission_for_current_user(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.has_platform_dispute_permission((select auth.uid()), p_permission);
$function$;

revoke all on function private.has_platform_dispute_permission_for_current_user(text)
  from public, anon, authenticated, service_role;
grant execute on function private.has_platform_dispute_permission_for_current_user(text)
  to authenticated;

-- Rewrite existing policies that called the private primitive directly.
do $migration$
declare
  r record;
  using_expr text;
  check_expr text;
  command text;
begin
  for r in
    select n.nspname, c.relname, p.polname,
           pg_get_expr(p.polqual,p.polrelid) as qual_expr,
           pg_get_expr(p.polwithcheck,p.polrelid) as check_expr
    from pg_policy p
    join pg_class c on c.oid=p.polrelid
    join pg_namespace n on n.oid=c.relnamespace
    where coalesce(pg_get_expr(p.polqual,p.polrelid),'') like '%has_platform_dispute_permission%'
       or coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') like '%has_platform_dispute_permission%'
  loop
    using_expr := case when r.qual_expr is null then null else
      regexp_replace(r.qual_expr,
        'private\.has_platform_dispute_permission\(\s*\(?\s*SELECT auth\.uid\(\) AS uid\)?\s*,\s*''([^'']+)''::text\)',
        'private.has_platform_dispute_permission_for_current_user(''\1''::text)', 'g')
      end;
    check_expr := case when r.check_expr is null then null else
      regexp_replace(r.check_expr,
        'private\.has_platform_dispute_permission\(\s*\(?\s*SELECT auth\.uid\(\) AS uid\)?\s*,\s*''([^'']+)''::text\)',
        'private.has_platform_dispute_permission_for_current_user(''\1''::text)', 'g')
      end;
    command := format('alter policy %I on %I.%I', r.polname, r.nspname, r.relname);
    if using_expr is not null then command := command || format(' using (%s)', using_expr); end if;
    if check_expr is not null then command := command || format(' with check (%s)', check_expr); end if;
    execute command;
  end loop;
end
$migration$;
