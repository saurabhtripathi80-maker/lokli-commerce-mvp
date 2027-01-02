begin;

-- These helpers and review actions are for authenticated platform administrators.
-- Their function bodies also enforce admin identity; remove unnecessary anonymous RPC access.
revoke execute on function public.is_lokli_platform_admin() from anon;
revoke execute on function public.review_lokli_catalog_import_row(uuid, text, text) from anon;
revoke execute on function public.review_lokli_product_submission(uuid, text, text, text) from anon;

commit;
