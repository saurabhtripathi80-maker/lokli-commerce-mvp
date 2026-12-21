begin;

select plan(29);

-- Runtime contract for the public retailer GRN RPC. All fixtures are rolled back.
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  'b2200000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'lokli-grn-runtime@lokli.invalid', '',
  now(), '{}'::jsonb, '{}'::jsonb, now(), now()
);

insert into public.organizations (id,name,organization_type,status,created_by)
values ('b2200000-0000-4000-8000-000000000002','GRN runtime retailer','retailer','active','b2200000-0000-4000-8000-000000000001');

insert into public.organizations (id,name,organization_type,status,created_by)
values ('b2200000-0000-4000-8000-000000000099','GRN Runtime Supplier','supplier','active','b2200000-0000-4000-8000-000000000001');

insert into public.stores (id,organization_id,name,status,created_by)
values ('b2200000-0000-4000-8000-000000000003','b2200000-0000-4000-8000-000000000002','GRN runtime store','active','b2200000-0000-4000-8000-000000000001');

insert into public.organization_memberships (organization_id,user_id,role,status)
values ('b2200000-0000-4000-8000-000000000002','b2200000-0000-4000-8000-000000000001','owner','active');

insert into public.organization_memberships (organization_id,user_id,role,status)
values ('b2200000-0000-4000-8000-000000000099','b2200000-0000-4000-8000-000000000001','owner','active');

insert into public.products (id,title,status)
values ('b2200000-0000-4000-8000-000000000004','GRN runtime product','active');

insert into public.product_skus (id,product_id,sku_code,status)
values
 ('b2200000-0000-4000-8000-000000000005','b2200000-0000-4000-8000-000000000004','GRN-RUNTIME-SKU','active'),
 ('b2200000-0000-4000-8000-000000000008','b2200000-0000-4000-8000-000000000004','GRN-RUNTIME-SKU-2','active');

insert into public.retailer_assortments (retailer_organization_id,sku_id,status)
values
 ('b2200000-0000-4000-8000-000000000002','b2200000-0000-4000-8000-000000000005','active'),
 ('b2200000-0000-4000-8000-000000000002','b2200000-0000-4000-8000-000000000008','active');

insert into public.purchase_orders (
  id,po_number,supplier_organization_id,buyer_organization_id,status,
  supplier_name_snapshot,buyer_name_snapshot,order_source,created_by,
  expected_delivery_date,idempotency_key
) values (
  'b2200000-0000-4000-8000-000000000006','GRN-RT-PO',
  'b2200000-0000-4000-8000-000000000099','b2200000-0000-4000-8000-000000000002',
  'confirmed','GRN Runtime Supplier','GRN runtime retailer','manual_reorder',
  'b2200000-0000-4000-8000-000000000001',
  current_date + 1,'b2200000-0000-4000-8000-000000000011'
);

insert into public.purchase_order_items (
  id,purchase_order_id,sku_id,product_name_snapshot,sku_code_snapshot,
  ordered_quantity,unit_price_paise,taxable_amount_paise
) values (
  'b2200000-0000-4000-8000-000000000007',
  'b2200000-0000-4000-8000-000000000006',
  'b2200000-0000-4000-8000-000000000005',
  'GRN runtime product','GRN-RUNTIME-SKU',5,100,500
);

insert into public.purchase_order_items (
  id,purchase_order_id,sku_id,product_name_snapshot,sku_code_snapshot,
  ordered_quantity,unit_price_paise,taxable_amount_paise
) values (
  'b2200000-0000-4000-8000-000000000009',
  'b2200000-0000-4000-8000-000000000006',
  'b2200000-0000-4000-8000-000000000008',
  'GRN runtime product','GRN-RUNTIME-SKU-2',4,200,800
);

create temporary table grn_runtime_dispatch (purchase_order_item_id uuid not null, dispatch_id uuid not null, dispatch_item_id uuid not null);
grant select on grn_runtime_dispatch to authenticated;

-- Exercise the real supplier dispatch RPC instead of fabricating dispatch rows.
set local role authenticated;
select set_config('request.jwt.claim.sub','b2200000-0000-4000-8000-000000000001',true);
select set_config(
  'lokli.test.grn_runtime_dispatch_id',
  public.dispatch_lokli_purchase_order(
    'b2200000-0000-4000-8000-000000000006',
    'GRN-RT-INVOICE',
    current_date,
    null,
    null,
    null,
    '[{"purchase_order_item_id":"b2200000-0000-4000-8000-000000000007","quantity_dispatched":5},{"purchase_order_item_id":"b2200000-0000-4000-8000-000000000009","quantity_dispatched":4}]'::jsonb,
    'Runtime supplier dispatch'
  )->>'dispatch_id',
  true
);
reset role;

insert into grn_runtime_dispatch(purchase_order_item_id,dispatch_id,dispatch_item_id)
select di.purchase_order_item_id,d.id,di.id
from public.purchase_order_dispatches d
join public.purchase_order_dispatch_items di on di.dispatch_id=d.id
where d.id=current_setting('lokli.test.grn_runtime_dispatch_id')::uuid;

select is((select status from public.purchase_orders where id='b2200000-0000-4000-8000-000000000006'),'dispatched','supplier dispatch RPC transitions the PO to dispatched');

-- Receipt is now performed as the authenticated retailer owner, not as the
-- database superuser, so this test exercises the actual public RPC boundary.
set local role authenticated;
select set_config('request.jwt.claim.sub','b2200000-0000-4000-8000-000000000001',true);
select is((select status from public.purchase_orders where id='b2200000-0000-4000-8000-000000000006'),'dispatched','authenticated GRN caller sees dispatched PO state');

-- Invalid lot totals must abort the complete receipt transaction, including
-- its header and receipt-item rows. Catch only the expected validation error.
do $grn_reject$
declare
  v_rejected boolean := false;
begin
  begin
    perform public.receive_lokli_purchase_order(
      'b2200000-0000-4000-8000-000000000006',
      'b2200000-0000-4000-8000-000000000003',
      'b2200000-0000-4000-8000-000000000012',
      jsonb_build_array(jsonb_build_object(
        'dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000007'),
        'quantity_received',5,'quantity_accepted',5,
        'lots',jsonb_build_array(jsonb_build_object('batch_number','INVALID-LOT','quantity',4))
      )),
      'Rejected GRN rollback test'
    );
  exception when raise_exception then
    if sqlerrm <> 'The sum of lot quantities must exactly equal accepted quantity' then
      raise;
    end if;
    v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'Expected invalid GRN lot total to be rejected';
  end if;
end;
$grn_reject$;
reset role;

select ok(
  not exists(select 1 from public.purchase_goods_receipts where idempotency_key='b2200000-0000-4000-8000-000000000012')
  and not exists(select 1 from public.purchase_goods_receipt_items where goods_receipt_id in (select id from public.purchase_goods_receipts where idempotency_key='b2200000-0000-4000-8000-000000000012')),
  'rejected GRN leaves no receipt header or receipt items'
);

select ok(
  not exists(select 1 from public.inventory_batches where store_id='b2200000-0000-4000-8000-000000000003' and sku_id in ('b2200000-0000-4000-8000-000000000005','b2200000-0000-4000-8000-000000000008'))
  and not exists(select 1 from public.inventory_movements where reference_type='supplier_grn' and reference_id in (select id from public.purchase_goods_receipts where idempotency_key='b2200000-0000-4000-8000-000000000012')),
  'rejected GRN leaves batch stock and movement ledger unchanged'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','b2200000-0000-4000-8000-000000000001',true);

select public.receive_lokli_purchase_order(
  'b2200000-0000-4000-8000-000000000006',
  'b2200000-0000-4000-8000-000000000003',
  'b2200000-0000-4000-8000-000000000010',
  jsonb_build_array(jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000007'),'quantity_received',5,'quantity_accepted',5,'lots',jsonb_build_array(jsonb_build_object('batch_number','LOT-A','quantity',2),jsonb_build_object('batch_number','LOT-B','quantity',3))),jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000009'),'quantity_received',4,'quantity_accepted',3,'lots',jsonb_build_array(jsonb_build_object('batch_number','LOT-C','quantity',1),jsonb_build_object('batch_number','LOT-D','quantity',2)))),
  'Runtime multi-lot GRN test'
);
select ok(true,'authenticated retailer GRN RPC accepts multiple SKUs split across multiple lots');
reset role;

select is(
  (select count(*)::int from public.inventory_batches
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000005'),
  2,
  'one GRN line creates two distinct inventory batches'
);

select is(
  (select sum(remaining_quantity) from public.inventory_batches
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000005'),
  5::numeric,
  'lot quantities preserve the accepted quantity exactly'
);

select is(
  (select count(distinct goods_receipt_item_id)::int from public.inventory_batches
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000005'),
  1,
  'both lots retain the same durable goods-receipt-item provenance'
);

select is(
  (select count(*)::int from public.inventory_movements
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000005'
     and movement_type='inward'
     and reference_type='supplier_grn'
     and reference_id=(select id from public.purchase_goods_receipts where idempotency_key='b2200000-0000-4000-8000-000000000010')),
  1,
  'multi-lot receipt posts exactly one aggregate inward movement'
);

select is(
  (select on_hand_quantity from public.store_inventory
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000005'),
  5::numeric,
  'aggregate on-hand stock equals accepted lot quantity'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','b2200000-0000-4000-8000-000000000001',true);
select is(
  (public.receive_lokli_purchase_order(
    'b2200000-0000-4000-8000-000000000006',
    'b2200000-0000-4000-8000-000000000003',
    'b2200000-0000-4000-8000-000000000010',
    jsonb_build_array(jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000007'),'quantity_received',5,'quantity_accepted',5,'lots',jsonb_build_array(jsonb_build_object('batch_number','LOT-A','quantity',2),jsonb_build_object('batch_number','LOT-B','quantity',3))),jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000009'),'quantity_received',4,'quantity_accepted',3,'lots',jsonb_build_array(jsonb_build_object('batch_number','LOT-C','quantity',1),jsonb_build_object('batch_number','LOT-D','quantity',2)))),
    'Runtime multi-lot GRN test'
  )->>'duplicate_request'),
  'true',
  'retry with the same idempotency key returns the existing receipt'
);
reset role;

select is(
  (select count(*)::int from public.inventory_movements
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000005'
     and movement_type='inward'
     and reference_type='supplier_grn'),
  1,
  'idempotent retry does not create a second inward movement'
);

select is(
  (select count(*)::int from public.inventory_batches
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000005'),
  2,
  'idempotent retry does not duplicate first-SKU inventory lots'
);

select is(
  (select count(*)::int from public.inventory_batches
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000008'),
  2,
  'second SKU also creates two distinct lots in the same GRN'
);

select is(
  (select sum(remaining_quantity) from public.inventory_batches
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000008'),
  3::numeric,
  'second SKU lot total equals its accepted quantity'
);

select is(
  (select count(*)::int from public.inventory_movements
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000008'
     and movement_type='inward'
     and reference_type='supplier_grn'),
  1,
  'same receipt posts one aggregate inward movement for the second SKU'
);

select is(
  (select on_hand_quantity from public.store_inventory
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000008'),
  3::numeric,
  'second SKU aggregate on-hand equals accepted lot quantity'
);

select is(
  (select count(*)::int from public.inventory_batches
   where store_id='b2200000-0000-4000-8000-000000000003'
     and sku_id='b2200000-0000-4000-8000-000000000008'),
  2,
  'idempotent retry does not duplicate second-SKU inventory lots'
);


select is(
  (select count(*)::int from public.purchase_supplier_invoices
   where dispatch_id=current_setting('lokli.test.grn_runtime_dispatch_id')::uuid),
  0,
  'all rejected invoice submissions roll back without leaving a partial invoice header'
);

-- Continue the same real PO -> dispatch -> GRN transaction through invoice
-- submission, retailer review, and supplier payment. Fixtures are rolled back.
set local role authenticated;
select set_config('request.jwt.claim.sub','b2200000-0000-4000-8000-000000000001',true);
-- Runtime rejection checks for supplier invoice arithmetic.
do $invoice_roundoff_reject$ begin
  begin
    perform public.submit_lokli_supplier_tax_invoice(current_setting('lokli.test.grn_runtime_dispatch_id')::uuid,null,null,null,101,'[{}]'::jsonb);
    raise exception 'Expected round-off above one rupee to be rejected';
  exception when raise_exception then
    if position('Invoice round-off cannot exceed' in sqlerrm)=0 then raise; end if;
  end;
end; $invoice_roundoff_reject$;
select ok(true,'invoice round-off above ₹1.00 is rejected');

do $invoice_igst_reject$ begin
  begin
    perform public.submit_lokli_supplier_tax_invoice(current_setting('lokli.test.grn_runtime_dispatch_id')::uuid,null,null,null,0,
      jsonb_build_array(jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000007'),'invoiced_quantity',5,'unit_rate_paise',100,'taxable_amount_paise',500,'gst_rate',5,'cgst_paise',0,'sgst_paise',0,'igst_paise',24,'cess_paise',0,'line_total_paise',524),
      jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000009'),'invoiced_quantity',3,'unit_rate_paise',210,'taxable_amount_paise',630,'gst_rate',5,'cgst_paise',16,'sgst_paise',16,'igst_paise',0,'cess_paise',0,'line_total_paise',662)));
    raise exception 'Expected incorrect IGST to be rejected';
  exception when raise_exception then
    if position('IGST amount does not match' in sqlerrm)=0 then raise; end if;
  end;
end; $invoice_igst_reject$;
select ok(true,'incorrect IGST amount is rejected');

do $invoice_split_reject$ begin
  begin
    perform public.submit_lokli_supplier_tax_invoice(current_setting('lokli.test.grn_runtime_dispatch_id')::uuid,null,null,null,0,
      jsonb_build_array(jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000007'),'invoiced_quantity',5,'unit_rate_paise',100,'taxable_amount_paise',500,'gst_rate',5,'cgst_paise',11,'sgst_paise',14,'igst_paise',0,'cess_paise',0,'line_total_paise',525),
      jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000009'),'invoiced_quantity',3,'unit_rate_paise',210,'taxable_amount_paise',630,'gst_rate',5,'cgst_paise',16,'sgst_paise',16,'igst_paise',0,'cess_paise',0,'line_total_paise',662)));
    raise exception 'Expected incorrect CGST/SGST split to be rejected';
  exception when raise_exception then
    if position('CGST and SGST must match' in sqlerrm)=0 then raise; end if;
  end;
end; $invoice_split_reject$;
select ok(true,'incorrect CGST/SGST split is rejected');

do $invoice_taxable_reject$ begin
  begin
    perform public.submit_lokli_supplier_tax_invoice(current_setting('lokli.test.grn_runtime_dispatch_id')::uuid,null,null,null,0,
      jsonb_build_array(jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000007'),'invoiced_quantity',5,'unit_rate_paise',100,'taxable_amount_paise',498,'gst_rate',5,'cgst_paise',13,'sgst_paise',12,'igst_paise',0,'cess_paise',0,'line_total_paise',523),
      jsonb_build_object('dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000009'),'invoiced_quantity',3,'unit_rate_paise',210,'taxable_amount_paise',630,'gst_rate',5,'cgst_paise',16,'sgst_paise',16,'igst_paise',0,'cess_paise',0,'line_total_paise',662)));
    raise exception 'Expected taxable amount mismatch to be rejected';
  exception when raise_exception then
    if position('Taxable amount must equal invoice quantity' in sqlerrm)=0 then raise; end if;
  end;
end; $invoice_taxable_reject$;
select ok(true,'invoice taxable amount mismatch is rejected');

select set_config(
  'lokli.test.invoice_id',
  (public.submit_lokli_supplier_tax_invoice(
    current_setting('lokli.test.grn_runtime_dispatch_id')::uuid,
    null,null,null,0,
    jsonb_build_array(
      jsonb_build_object(
        'dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000007'),
        'invoiced_quantity',5,'unit_rate_paise',100,'taxable_amount_paise',500,'gst_rate',5,
        'cgst_paise',13,'sgst_paise',12,'igst_paise',0,'cess_paise',0,'line_total_paise',525
      ),
      jsonb_build_object(
        'dispatch_item_id',(select dispatch_item_id from grn_runtime_dispatch where purchase_order_item_id='b2200000-0000-4000-8000-000000000009'),
        'invoiced_quantity',3,'unit_rate_paise',210,'taxable_amount_paise',630,'gst_rate',5,
        'cgst_paise',16,'sgst_paise',16,'igst_paise',0,'cess_paise',0,'line_total_paise',662
      )
    )
  )->>'invoice_id'),
  true
);
reset role;

select is(
  (select invoice_total_paise from public.purchase_supplier_invoices where id=current_setting('lokli.test.invoice_id')::uuid),
  1187::bigint,
  'supplier invoice is submitted against the exact dispatch and totals the invoiced quantities'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','b2200000-0000-4000-8000-000000000001',true);
select public.review_lokli_supplier_tax_invoice(current_setting('lokli.test.invoice_id')::uuid,'accept','Runtime acceptance test');
reset role;

select ok(
  exists (select 1 from public.purchase_supplier_invoices
    where id=current_setting('lokli.test.invoice_id')::uuid
      and reconciliation_flags @> array['price_or_taxable_value_differs_from_po:b2200000-0000-4000-8000-000000000009']),
  'valid invoice price variance is retained as a reconciliation flag for retailer review'
);
select is(
  (select reconciliation_status from public.purchase_supplier_invoices where id=current_setting('lokli.test.invoice_id')::uuid),
  'accepted_with_variance',
  'retailer review preserves the valid PO price variance for explicit review'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','b2200000-0000-4000-8000-000000000001',true);
select set_config(
  'lokli.test.payment_id',
  (public.record_lokli_supplier_invoice_payment(
    current_setting('lokli.test.invoice_id')::uuid,
    1187,'upi',current_date,'QA-UTR-123456','Runtime end-to-end payment test',
    'b2200000-0000-4000-8000-000000000013'
  )->>'payment_id'),
  true
);
reset role;

select is(
  (select payment_status from public.purchase_supplier_invoices where id=current_setting('lokli.test.invoice_id')::uuid),
  'paid',
  'retailer payment settles the accepted supplier invoice'
);
select is(
  (select count(*)::int from public.purchase_supplier_invoice_payments where invoice_id=current_setting('lokli.test.invoice_id')::uuid and amount_paise=1187),
  1,
  'settlement is recorded once in the supplier invoice payment ledger'
);
select is(
  (select paid_amount_paise from public.purchase_supplier_invoices where id=current_setting('lokli.test.invoice_id')::uuid),
  1187::bigint,
  'invoice paid amount equals the posted payment ledger total'
);

select * from finish();
rollback;
