begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'purchase-invoices',
  'purchase-invoices',
  false,
  20971520,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.purchase_invoice_intakes (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  file_path text not null unique,
  original_file_name text not null,
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 20971520),
  status text not null default 'uploaded'
    check (status in ('uploaded','extracting','needs_review','approved','rejected','failed','converted_to_grn')),
  supplier_name text,
  supplier_gstin text,
  invoice_number text,
  invoice_date date,
  currency_code text not null default 'INR' check (currency_code = 'INR'),
  extracted_data jsonb not null default '{}'::jsonb,
  reviewed_data jsonb not null default '{}'::jsonb,
  extraction_warnings jsonb not null default '[]'::jsonb,
  extraction_provider text,
  extraction_model text,
  extraction_completed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  review_note text,
  goods_receipt_id uuid references public.purchase_goods_receipts(id) on delete restrict,
  content_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_invoice_intakes_file_path_store_scope
    check (split_part(file_path, '/', 1) = store_id::text),
  constraint purchase_invoice_intakes_review_state
    check (
      (status not in ('approved','converted_to_grn') or (reviewed_by is not null and reviewed_at is not null))
      and (status <> 'converted_to_grn' or goods_receipt_id is not null)
    )
);

create index if not exists purchase_invoice_intakes_store_created_idx
  on public.purchase_invoice_intakes(store_id, created_at desc);
create index if not exists purchase_invoice_intakes_store_status_idx
  on public.purchase_invoice_intakes(store_id, status, created_at desc);

alter table public.purchase_invoice_intakes enable row level security;

revoke all on public.purchase_invoice_intakes from anon, authenticated;
grant select, insert, update on public.purchase_invoice_intakes to authenticated;

drop policy if exists purchase_invoice_intakes_store_read on public.purchase_invoice_intakes;
create policy purchase_invoice_intakes_store_read
on public.purchase_invoice_intakes for select to authenticated
using (private.has_store_permission(store_id, 'inventory.read'));

drop policy if exists purchase_invoice_intakes_store_upload on public.purchase_invoice_intakes;
create policy purchase_invoice_intakes_store_upload
on public.purchase_invoice_intakes for insert to authenticated
with check (
  uploaded_by = (select auth.uid())
  and status = 'uploaded'
  and reviewed_by is null
  and goods_receipt_id is null
  and private.has_store_permission(store_id, 'inventory.adjust')
);

drop policy if exists purchase_invoice_intakes_store_review on public.purchase_invoice_intakes;
create policy purchase_invoice_intakes_store_review
on public.purchase_invoice_intakes for update to authenticated
using (
  private.has_store_permission(store_id, 'inventory.adjust')
  and status in ('uploaded','needs_review','failed')
)
with check (
  private.has_store_permission(store_id, 'inventory.adjust')
  and status in ('uploaded','needs_review','rejected')
  and reviewed_by is null
  and goods_receipt_id is null
);

drop policy if exists purchase_invoice_files_store_upload on storage.objects;
create policy purchase_invoice_files_store_upload
on storage.objects for insert to authenticated
with check (
  bucket_id = 'purchase-invoices'
  and (storage.foldername(name))[1] is not null
  and private.has_store_permission(((storage.foldername(name))[1])::uuid, 'inventory.adjust')
);

drop policy if exists purchase_invoice_files_store_read on storage.objects;
create policy purchase_invoice_files_store_read
on storage.objects for select to authenticated
using (
  bucket_id = 'purchase-invoices'
  and (storage.foldername(name))[1] is not null
  and private.has_store_permission(((storage.foldername(name))[1])::uuid, 'inventory.read')
);

drop policy if exists purchase_invoice_files_store_delete on storage.objects;
create policy purchase_invoice_files_store_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'purchase-invoices'
  and (storage.foldername(name))[1] is not null
  and private.has_store_permission(((storage.foldername(name))[1])::uuid, 'inventory.adjust')
);

commit;