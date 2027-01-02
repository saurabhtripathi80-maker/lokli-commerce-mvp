create table if not exists public.supplier_invoice_adjustment_note_items (
 id uuid primary key default gen_random_uuid(),
 adjustment_note_id uuid not null references public.supplier_invoice_adjustment_notes(id) on delete cascade,
 invoice_item_id uuid not null references public.purchase_supplier_invoice_items(id),
 purchase_order_item_id uuid not null references public.purchase_order_items(id),
 sku_id uuid not null,
 product_name_snapshot text not null,
 sku_code_snapshot text not null,
 adjustment_quantity numeric(14,3) not null check(adjustment_quantity>0),
 unit_rate_paise bigint not null check(unit_rate_paise>=0),
 taxable_amount_paise bigint not null check(taxable_amount_paise>=0),
 gst_rate numeric(6,3) not null check(gst_rate>=0 and gst_rate<=100),
 cgst_paise bigint not null default 0 check(cgst_paise>=0),
 sgst_paise bigint not null default 0 check(sgst_paise>=0),
 igst_paise bigint not null default 0 check(igst_paise>=0),
 cess_paise bigint not null default 0 check(cess_paise>=0),
 reason text not null check(length(btrim(reason))>=3),
 line_total_paise bigint generated always as (taxable_amount_paise+cgst_paise+sgst_paise+igst_paise+cess_paise) stored,
 created_at timestamptz not null default now(),
 constraint supplier_adjustment_item_tax_split check(not ((cgst_paise>0 or sgst_paise>0) and igst_paise>0))
);
create index if not exists supplier_adjustment_note_items_note_idx on public.supplier_invoice_adjustment_note_items(adjustment_note_id);
create index if not exists supplier_adjustment_note_items_invoice_line_idx on public.supplier_invoice_adjustment_note_items(invoice_item_id);
alter table public.supplier_invoice_adjustment_note_items enable row level security;
drop policy if exists supplier_adjustment_note_items_party_read on public.supplier_invoice_adjustment_note_items;
create policy supplier_adjustment_note_items_party_read on public.supplier_invoice_adjustment_note_items
 for select to authenticated using (
  exists(select 1 from public.supplier_invoice_adjustment_notes n where n.id=adjustment_note_id
   and (private.is_lokli_org_member(n.supplier_organization_id,'supplier') or private.is_lokli_org_member(n.buyer_organization_id,'retailer')))
 );
revoke all on public.supplier_invoice_adjustment_note_items from anon,authenticated;
