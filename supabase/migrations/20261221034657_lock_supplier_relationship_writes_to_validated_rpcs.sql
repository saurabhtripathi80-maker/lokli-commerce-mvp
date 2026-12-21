-- Prevent either trading party from forging or directly rewriting the other party's relationship.
-- Retailer and Admin write paths already go through SECURITY DEFINER RPCs that validate
-- store-level permission / platform permission and the target supplier organisation.
drop policy if exists retailer_supplier_relationships_member_write
  on public.retailer_supplier_relationships;

revoke insert, update on table public.retailer_supplier_relationships
  from authenticated;
