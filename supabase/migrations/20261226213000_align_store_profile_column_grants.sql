-- Align store table privileges with the retailer profile's least-privilege RLS model.
-- Authenticated users may update only the profile fields exposed by the retailer
-- settings flow; row-level policy stores_update_authorized_staff still scopes
-- those updates to stores where the user has store.settings.manage.
-- Anonymous store access is served through the approved marketplace RPCs, not
-- direct access to the stores base table.

REVOKE ALL PRIVILEGES ON TABLE public.stores FROM anon;

-- Remove broad table-level update and non-operational privileges from
-- authenticated users. Existing SELECT/INSERT/DELETE privileges and their
-- RLS policies remain unchanged.
REVOKE UPDATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLE public.stores
  FROM authenticated;

-- Match the Dev column-level allowlist used by the Store Profile form.
GRANT UPDATE (
  store_code,
  name,
  address_line1,
  address_line2,
  locality,
  city,
  state,
  postal_code,
  delivery_radius_km,
  latitude,
  longitude,
  updated_at
)
ON TABLE public.stores
TO authenticated;
