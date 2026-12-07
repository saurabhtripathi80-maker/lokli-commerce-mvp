begin;

create unique index if not exists purchase_invoice_intakes_duplicate_guard
on public.purchase_invoice_intakes (
  store_id,
  lower(coalesce(supplier_gstin,'')),
  upper(regexp_replace(coalesce(invoice_number,''),'\\s','','g'))
)
where invoice_number is not null and btrim(invoice_number) <> ''
  and status <> 'rejected';

create table if not exists public.purchase_invoice_review_events (
  id uuid primary key default gen_random_uuid(),
  intake_id uuid not null references public.purchase_invoice_intakes(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('approved','rejected','sent_back_for_correction')),
  reviewed_snapshot jsonb not null,
  review_note text,
  created_at timestamptz not null default now()
);
alter table public.purchase_invoice_review_events enable row level security;
revoke all on public.purchase_invoice_review_events from anon, authenticated;
grant select on public.purchase_invoice_review_events to authenticated;
drop policy if exists purchase_invoice_review_events_store_read on public.purchase_invoice_review_events;
create policy purchase_invoice_review_events_store_read
on public.purchase_invoice_review_events for select to authenticated
using (private.has_store_permission(store_id,'inventory.history.read'));

create or replace function public.review_lokli_purchase_invoice(
  p_intake_id uuid,
  p_action text,
  p_reviewed_data jsonb,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_intake public.purchase_invoice_intakes%rowtype;
  v_lines jsonb;
  v_line jsonb;
  v_total numeric := 0;
  v_subtotal numeric := 0;
  v_tax numeric := 0;
  v_invoice_total numeric := 0;
  v_action text := lower(coalesce(p_action,''));
  v_sku uuid;
  v_qty numeric;
  v_rate numeric;
  v_taxable numeric;
  v_gst numeric;
  v_line_total numeric;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if v_action not in ('approve','reject','send_back') then raise exception 'Invalid review action'; end if;
  select * into v_intake from public.purchase_invoice_intakes where id=p_intake_id for update;
  if not found then raise exception 'Invoice intake not found'; end if;
  if not private.has_store_permission(v_intake.store_id,'inventory.adjust') then
    raise exception 'You do not have permission to review purchase invoices';
  end if;
  if v_intake.status not in ('uploaded','needs_review','failed') then
    raise exception 'Invoice is not in a reviewable state';
  end if;

  if v_action='reject' then
    update public.purchase_invoice_intakes
      set status='rejected', reviewed_by=v_user, reviewed_at=now(),
          review_note=nullif(btrim(coalesce(p_review_note,'')),''),
          updated_at=now()
      where id=p_intake_id;
    insert into public.purchase_invoice_review_events(intake_id,store_id,actor_user_id,action,reviewed_snapshot,review_note)
      values(p_intake_id,v_intake.store_id,v_user,'rejected',coalesce(p_reviewed_data,'{}'::jsonb),p_review_note);
    return jsonb_build_object('status','rejected');
  end if;

  if jsonb_typeof(p_reviewed_data) <> 'object' then raise exception 'Reviewed invoice data must be an object'; end if;
  v_lines := p_reviewed_data->'lines';
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines)=0 then
    raise exception 'At least one reviewed invoice line is required';
  end if;
  if nullif(btrim(coalesce(p_reviewed_data->>'supplier_name','')),'') is null
     or nullif(btrim(coalesce(p_reviewed_data->>'invoice_number','')),'') is null
     or nullif(btrim(coalesce(p_reviewed_data->>'invoice_date','')),'') is null then
    raise exception 'Supplier, invoice number and invoice date are required';
  end if;

  for v_line in select value from jsonb_array_elements(v_lines)
  loop
    v_sku := nullif(v_line->>'sku_id','')::uuid;
    v_qty := nullif(v_line->>'quantity','')::numeric;
    v_rate := nullif(v_line->>'unit_rate_paise','')::numeric;
    v_gst := coalesce(nullif(v_line->>'gst_rate','')::numeric,0);
    if v_sku is null or v_qty is null or v_qty<=0 or v_rate is null or v_rate<0 or v_gst<0 or v_gst>100 then
      raise exception 'Every line must have a matched SKU, positive quantity, valid unit rate and GST rate';
    end if;
    if not exists (
      select 1 from public.product_skus s
      join public.retailer_assortments a on a.sku_id=s.id
      where s.id=v_sku and a.store_id=v_intake.store_id
    ) then raise exception 'A reviewed SKU is not in this store assortment'; end if;
    v_taxable := round(v_qty*v_rate,0);
    v_line_total := round(v_taxable*(1+v_gst/100),0);
    v_subtotal := v_subtotal+v_taxable;
    v_tax := v_tax+(v_line_total-v_taxable);
  end loop;

  v_invoice_total := nullif(p_reviewed_data->>'invoice_total_paise','')::numeric;
  if v_invoice_total is null or v_invoice_total<0 then raise exception 'Invoice grand total is required'; end if;
  v_total := v_subtotal+v_tax+coalesce(nullif(p_reviewed_data->>'other_charges_paise','')::numeric,0)
             -coalesce(nullif(p_reviewed_data->>'discount_paise','')::numeric,0);
  if abs(v_total-v_invoice_total)>1 then
    raise exception 'Invoice total does not reconcile with reviewed line quantities, rates, GST, charges and discount';
  end if;

  update public.purchase_invoice_intakes
    set status=case when v_action='approve' then 'approved' else 'needs_review' end,
        supplier_name=nullif(btrim(p_reviewed_data->>'supplier_name'),''),
        supplier_gstin=nullif(upper(btrim(p_reviewed_data->>'supplier_gstin')),''),
        invoice_number=upper(btrim(p_reviewed_data->>'invoice_number')),
        invoice_date=(p_reviewed_data->>'invoice_date')::date,
        reviewed_data=p_reviewed_data,
        reviewed_by=case when v_action='approve' then v_user else null end,
        reviewed_at=case when v_action='approve' then now() else null end,
        review_note=nullif(btrim(coalesce(p_review_note,'')),''),
        updated_at=now()
    where id=p_intake_id;

  insert into public.purchase_invoice_review_events(intake_id,store_id,actor_user_id,action,reviewed_snapshot,review_note)
    values(p_intake_id,v_intake.store_id,v_user,
      case when v_action='approve' then 'approved' else 'sent_back_for_correction' end,
      p_reviewed_data,p_review_note);

  return jsonb_build_object(
    'status',case when v_action='approve' then 'approved' else 'needs_review' end,
    'subtotal_paise',v_subtotal,'tax_paise',v_tax,'calculated_total_paise',v_total,
    'invoice_total_paise',v_invoice_total
  );
end;
$$;

revoke all on function public.review_lokli_purchase_invoice(uuid,text,jsonb,text) from public, anon;
grant execute on function public.review_lokli_purchase_invoice(uuid,text,jsonb,text) to authenticated;

commit;