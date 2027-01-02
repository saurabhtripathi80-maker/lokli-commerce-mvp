grant execute on function private.open_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function private.respond_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function private.resolve_lokli_supplier_invoice_dispute(uuid,text,text) to authenticated;
grant execute on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;