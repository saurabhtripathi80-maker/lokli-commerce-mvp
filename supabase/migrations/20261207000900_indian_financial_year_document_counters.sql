
create table if not exists private.lokli_document_counters (
  document_type text not null check(document_type in ('PO','GRN','DSP')),
  financial_year text not null,
  last_value bigint not null check(last_value>0),
  primary key(document_type,financial_year)
);
revoke all on table private.lokli_document_counters from public,anon,authenticated;

create or replace function private.next_lokli_document_number(p_kind text)
returns text language plpgsql volatile security definer set search_path=''
as $$
declare v_year integer:=extract(year from (now() at time zone 'Asia/Kolkata'))::integer;
        v_month integer:=extract(month from (now() at time zone 'Asia/Kolkata'))::integer;
        v_fy text; v_seq bigint;
begin
  if p_kind not in ('PO','GRN','DSP') then raise exception 'Unsupported document type'; end if;
  v_fy:=case when v_month>=4 then v_year::text||'-'||right((v_year+1)::text,2)
             else (v_year-1)::text||'-'||right(v_year::text,2) end;
  insert into private.lokli_document_counters(document_type,financial_year,last_value)
  values(p_kind,v_fy,1)
  on conflict(document_type,financial_year)
  do update set last_value=private.lokli_document_counters.last_value+1
  returning last_value into v_seq;
  return 'LOK/'||p_kind||'/'||v_fy||'/'||lpad(v_seq::text,6,'0');
end;
$$;
revoke all on function private.next_lokli_document_number(text) from public,anon,authenticated;
