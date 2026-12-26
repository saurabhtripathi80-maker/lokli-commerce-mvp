-- Lock down manufacturer Admin and retailer discovery RPCs on a fresh database replay.
revoke all on function public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text) from public,anon;
grant execute on function public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text) to authenticated;

revoke all on function public.get_lokli_retailer_new_manufacturer_brands() from public,anon;
grant execute on function public.get_lokli_retailer_new_manufacturer_brands() to authenticated;
