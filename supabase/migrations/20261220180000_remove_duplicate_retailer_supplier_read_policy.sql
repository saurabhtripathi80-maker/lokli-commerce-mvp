-- Remove an exactly duplicated SELECT policy without changing effective access.
-- retailer_supplier_relationships_member_read and retailer_supplier_relationships_select
-- have identical roles and USING predicates; PostgreSQL combines permissive policies with OR.
drop policy if exists retailer_supplier_relationships_select on public.retailer_supplier_relationships;
