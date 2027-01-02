-- Align private delivery-proof object paths with per-batch verification.
-- Expected object path: <store_id>/<order_id>/<batch_id>/<filename>.
drop policy if exists lokli_delivery_proof_upload_assigned on storage.objects;
create policy lokli_delivery_proof_upload_assigned
on storage.objects for insert to authenticated
with check (
  bucket_id = 'delivery-proofs'
  and array_length(storage.foldername(name), 1) = 3
  and lower(storage.extension(name)) = any(array['jpg','jpeg','png','webp'])
  and exists (
    select 1
    from public.store_orders so
    join public.store_order_delivery_batches b
      on b.store_order_id = so.id and b.store_id = so.store_id
    where so.store_id::text = (storage.foldername(name))[1]
      and so.id::text = (storage.foldername(name))[2]
      and b.id::text = (storage.foldername(name))[3]
      and b.status = 'out_for_delivery'
      and so.status = 'out_for_delivery'
      and (
        b.delivery_assignee_user_id = (select auth.uid())
        or private.has_store_permission(so.store_id, 'orders.manage')
      )
  )
);

drop policy if exists lokli_delivery_proof_read_scoped on storage.objects;
create policy lokli_delivery_proof_read_scoped
on storage.objects for select to authenticated
using (
  bucket_id = 'delivery-proofs'
  and array_length(storage.foldername(name), 1) = 3
  and exists (
    select 1
    from public.store_orders so
    join public.store_order_delivery_batches b
      on b.store_order_id = so.id and b.store_id = so.store_id
    where so.store_id::text = (storage.foldername(name))[1]
      and so.id::text = (storage.foldername(name))[2]
      and b.id::text = (storage.foldername(name))[3]
      and (
        so.customer_id = (select auth.uid())
        or b.delivery_assignee_user_id = (select auth.uid())
        or private.has_store_permission(so.store_id, 'orders.read')
      )
  )
);

drop policy if exists lokli_delivery_proof_delete_assigned on storage.objects;
create policy lokli_delivery_proof_delete_assigned
on storage.objects for delete to authenticated
using (
  bucket_id = 'delivery-proofs'
  and array_length(storage.foldername(name), 1) = 3
  and exists (
    select 1
    from public.store_orders so
    join public.store_order_delivery_batches b
      on b.store_order_id = so.id and b.store_id = so.store_id
    where so.store_id::text = (storage.foldername(name))[1]
      and so.id::text = (storage.foldername(name))[2]
      and b.id::text = (storage.foldername(name))[3]
      and b.status = 'out_for_delivery'
      and so.status = 'out_for_delivery'
      and (
        b.delivery_assignee_user_id = (select auth.uid())
        or private.has_store_permission(so.store_id, 'orders.manage')
      )
  )
);
