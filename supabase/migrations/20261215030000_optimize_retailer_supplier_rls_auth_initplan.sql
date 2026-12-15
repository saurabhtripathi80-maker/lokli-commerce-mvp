-- The relationship table exists in the linked development database, but its
-- original creation migration is not present in this repository's clean replay.
-- Keep this optimization safe for clean installs; apply it only where the table
-- has actually been provisioned. Do not create a duplicate table here.
do $migration$
begin
  if to_regclass('public.retailer_supplier_relationships') is not null then
    execute 'drop policy if exists retailer_supplier_relationships_select on public.retailer_supplier_relationships';

    execute $policy$
      create policy retailer_supplier_relationships_select
      on public.retailer_supplier_relationships
      for select
      to authenticated
      using (
        exists (
          select 1
          from public.organization_memberships om
          where om.organization_id = retailer_supplier_relationships.buyer_organization_id
            and om.user_id = (select auth.uid())
            and om.status = 'active'
            and om.role = any (array['owner', 'admin', 'manager']::text[])
        )
      )
    $policy$;
  end if;
end
$migration$;
