-- Keep unauthenticated callers out of privileged membership, supplier and admin RPCs.
-- Public marketplace read RPCs remain available to guests by design.
revoke all on function public.accept_lokli_organization_invitation(uuid) from public, anon;
revoke all on function public.admin_create_lokli_manufacturer_offer(uuid,text,text,text,numeric,bigint,timestamptz,timestamptz,boolean) from public, anon;
revoke all on function public.admin_create_lokli_manufacturer_product(uuid,text,text,uuid,text,text,text,text,text,numeric,bigint,bigint,numeric,text,numeric) from public, anon;
revoke all on function public.get_lokli_retailer_suppliers(uuid) from public, anon;
revoke all on function public.list_lokli_company_admin_manufacturers(integer) from public, anon;
