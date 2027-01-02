alter table private.lokli_document_counters enable row level security;
revoke all on table private.lokli_document_counters from public,anon,authenticated;
revoke all on function private.on_lokli_supplier_campaign_completed() from public,anon,authenticated;
