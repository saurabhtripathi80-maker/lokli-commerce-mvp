-- SKU-wise adjustment notes must be created through the validated v2 RPC.
-- Keep the legacy implementation available only to trusted SECURITY DEFINER callers
-- such as private.create_lokli_supplier_adjustment_note_v2.
revoke execute on function public.create_lokli_supplier_adjustment_note(
 uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint
) from authenticated;

revoke execute on function private.create_lokli_supplier_adjustment_note(
 uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint
) from authenticated;
