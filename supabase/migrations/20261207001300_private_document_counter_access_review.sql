alter table private.lokli_document_counters disable row level security;
revoke all on table private.lokli_document_counters from public,anon,authenticated;