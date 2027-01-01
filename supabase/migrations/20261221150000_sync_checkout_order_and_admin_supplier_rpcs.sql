-- Align critical checkout/order RPC behavior with the verified dev version,
-- and keep Admin supplier relationship controls from including manufacturer profiles.
CREATE OR REPLACE FUNCTION public.create_lokli_organization_email_invitation(p_organization_id uuid, p_email text, p_role text DEFAULT 'staff'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid(); v_actor_role text; v_email text:=lower(btrim(coalesce(p_email,''))); v_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then raise exception 'Enter a valid email address' using errcode='22023'; end if;
 if p_role is null or p_role not in ('owner','admin','manager','staff','viewer') then raise exception 'Invalid organization role' using errcode='22023'; end if;
 perform 1 from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'Organization not found' using errcode='P0002'; end if;
 select role into v_actor_role from public.organization_memberships where organization_id=p_organization_id and user_id=v_actor and status='active' for update;
 if v_actor_role is null or v_actor_role not in ('owner','admin') then raise exception 'Only an active organization owner or admin can invite members' using errcode='42501'; end if;
 if p_role in ('owner','admin') and v_actor_role<>'owner' then raise exception 'Only an organization owner can invite an owner or admin' using errcode='42501'; end if;
 if exists(select 1 from auth.users u join public.organization_memberships om on om.user_id=u.id where om.organization_id=p_organization_id and lower(u.email)=v_email and om.status in ('active','invited')) then
  raise exception 'This user is already a member or has a pending membership' using errcode='23505';
 end if;
 insert into public.organization_invitations(organization_id,email,role,status,invited_by,expires_at)
 values(p_organization_id,v_email,p_role,'pending',v_actor,now()+interval '7 days')
 on conflict(organization_id,email) where status='pending'
 do update set role=excluded.role,invited_by=excluded.invited_by,expires_at=excluded.expires_at,updated_at=now()
 returning id into v_id;
 return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.manage_lokli_store_order(p_store_order_id uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_item record;
  v_inventory public.store_inventory%rowtype;
  v_available numeric(14,3);
  v_accept numeric(14,3);
  v_unavailable numeric(14,3);
  v_previous_status text;
  v_reserved_total numeric(14,3) := 0;
  v_new_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_order_id is null or p_action not in (
    'accept','reject','preparing','ready_for_dispatch','out_for_delivery','delivered','cancel'
  ) then
    raise exception 'Invalid order action' using errcode = '22023';
  end if;
  if p_note is not null and length(btrim(p_note)) > 500 then
    raise exception 'Note must be 500 characters or fewer' using errcode = '22023';
  end if;

  select * into v_order
  from public.store_orders
  where id = p_store_order_id
  for update;

  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if not private.has_store_permission(v_order.store_id, 'orders.manage') then
    raise exception 'You do not have permission to manage orders for this store' using errcode = '42501';
  end if;

  v_previous_status := v_order.status;

  if p_action = 'accept' then
    if v_order.status <> 'placed' then
      raise exception 'Only newly placed orders can be accepted' using errcode = '23514';
    end if;

    for v_item in
      select oi.id, oi.sku_id, oi.quantity
      from public.store_order_items oi
      where oi.store_order_id = v_order.id and oi.store_id = v_order.store_id
      order by oi.id
      for update
    loop
      v_accept := 0;
      if v_item.sku_id is not null then
        insert into public.store_inventory(store_id, sku_id)
        values (v_order.store_id, v_item.sku_id)
        on conflict (store_id, sku_id) do nothing;

        select * into v_inventory
        from public.store_inventory
        where store_id = v_order.store_id and sku_id = v_item.sku_id
        for update;

        v_available := greatest(0, v_inventory.on_hand_quantity - v_inventory.reserved_quantity);
        v_accept := least(v_item.quantity, v_available);
      end if;
      v_unavailable := v_item.quantity - v_accept;

      if v_accept > 0 then
        perform public.record_lokli_inventory_movement(
          v_order.store_id, v_item.sku_id, 'reservation', v_accept,
          'store_order', v_order.id, 'Order accepted; stock reserved'
        );
      end if;

      update public.store_order_items
      set accepted_quantity = v_accept,
          unavailable_quantity = v_unavailable,
          reserved_quantity = v_accept,
          fulfilment_status = case
            when v_accept = 0 then 'unavailable'
            when v_unavailable = 0 then 'reserved'
            else 'partially_available'
          end
      where id = v_item.id;

      v_reserved_total := v_reserved_total + v_accept;
    end loop;

    update public.store_orders
    set status = 'accepted', accepted_at = now(), updated_at = now()
    where id = v_order.id;
    v_new_status := 'accepted';

  elsif p_action = 'reject' then
    if v_order.status <> 'placed' then
      raise exception 'Only newly placed orders can be rejected' using errcode = '23514';
    end if;
    update public.store_orders set status='rejected', cancelled_at=now(), updated_at=now()
    where id=v_order.id;
    v_new_status := 'rejected';

  elsif p_action = 'preparing' then
    if v_order.status <> 'accepted' then raise exception 'Order must be accepted before preparation' using errcode='23514'; end if;
    update public.store_orders set status='preparing', updated_at=now() where id=v_order.id;
    v_new_status := 'preparing';

  elsif p_action = 'ready_for_dispatch' then
    if v_order.status <> 'preparing' then raise exception 'Order must be preparing before it is marked ready' using errcode='23514'; end if;
    update public.store_orders set status='ready_for_dispatch', updated_at=now() where id=v_order.id;
    v_new_status := 'ready_for_dispatch';

  elsif p_action = 'out_for_delivery' then
    if v_order.status <> 'ready_for_dispatch' then raise exception 'Order must be ready before dispatch' using errcode='23514'; end if;
    if v_order.billing_status <> 'billed' then
      raise exception 'Create the POS bill before dispatching this order' using errcode='23514';
    end if;
    update public.store_orders set status='out_for_delivery', updated_at=now() where id=v_order.id;
    v_new_status := 'out_for_delivery';

  elsif p_action = 'delivered' then
    if v_order.status <> 'out_for_delivery' then raise exception 'Only dispatched orders can be marked delivered' using errcode='23514'; end if;
    if v_order.billing_status <> 'billed' then
      raise exception 'Order must be billed before it can be delivered' using errcode='23514';
    end if;
    update public.store_orders set status='delivered', delivered_at=now(), updated_at=now() where id=v_order.id;
    update public.store_order_items
    set fulfilment_status = case when reserved_quantity > 0 then 'fulfilled' else fulfilment_status end
    where store_order_id=v_order.id and store_id=v_order.store_id;
    v_new_status := 'delivered';

  elsif p_action = 'cancel' then
    if v_order.status not in ('accepted','preparing','ready_for_dispatch') then
      raise exception 'This order can no longer be cancelled from its current status' using errcode='23514';
    end if;
    if v_order.billing_status = 'billed' then
      raise exception 'This order is already billed. Complete the refund workflow before cancellation.' using errcode='23514';
    end if;
    for v_item in
      select oi.id, oi.sku_id, oi.reserved_quantity
      from public.store_order_items oi
      where oi.store_order_id=v_order.id and oi.store_id=v_order.store_id
        and oi.reserved_quantity > 0
      order by oi.id
      for update
    loop
      perform public.record_lokli_inventory_movement(
        v_order.store_id, v_item.sku_id, 'release', v_item.reserved_quantity,
        'store_order', v_order.id, 'Order cancelled; reservation released'
      );
      update public.store_order_items
      set reserved_quantity=0, fulfilment_status='released'
      where id=v_item.id;
    end loop;
    update public.store_orders set status='cancelled', cancelled_at=now(), updated_at=now()
    where id=v_order.id;
    v_new_status := 'cancelled';
  end if;

  insert into public.store_order_events(
    store_order_id, store_id, event_type, previous_status, new_status, note, metadata, created_by
  ) values (
    v_order.id, v_order.store_id, v_new_status,
    v_previous_status, v_new_status,
    nullif(btrim(p_note), ''),
    jsonb_build_object('reserved_quantity', v_reserved_total),
    v_user_id
  );

  return jsonb_build_object(
    'store_order_id', v_order.id,
    'store_id', v_order.store_id,
    'previous_status', v_previous_status,
    'status', v_new_status,
    'reserved_quantity', v_reserved_total
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.place_lokli_checkout(p_address_id uuid, p_customer_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_customer_id uuid := (select auth.uid());
  v_cart_id uuid;
  v_address jsonb;
  v_checkout_id uuid;
  v_checkout_number text;
  v_order_id uuid;
  v_order_number text;
  v_item_count integer;
  v_valid_count integer;
  v_group_subtotal bigint := 0;
  v_group_tax bigint := 0;
  v_store_subtotal bigint;
  v_store_tax bigint;
  v_line_gross bigint;
  v_line_tax bigint;
  v_order_count integer := 0;
  v_orders jsonb := '[]'::jsonb;
  v_store record;
  v_item record;
begin
  if v_customer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_address_id is null then
    raise exception 'A delivery address is required' using errcode = '22023';
  end if;

  if p_customer_note is not null and length(btrim(p_customer_note)) > 500 then
    raise exception 'Customer note must be 500 characters or fewer' using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'recipient_name', a.recipient_name,
    'phone', a.phone,
    'address_line1', a.address_line1,
    'address_line2', a.address_line2,
    'landmark', a.landmark,
    'locality', a.locality,
    'city', a.city,
    'state', a.state,
    'postal_code', a.postal_code,
    'delivery_instructions', a.delivery_instructions
  )
  into v_address
  from public.customer_addresses a
  where a.id = p_address_id and a.user_id = v_customer_id;

  if v_address is null then
    raise exception 'Delivery address not found for this customer' using errcode = '42501';
  end if;

  select c.id into v_cart_id
  from public.carts c
  where c.customer_id = v_customer_id and c.status = 'active'
  for update;

  if v_cart_id is null then
    raise exception 'No active cart found' using errcode = 'P0002';
  end if;

  select count(*)::integer into v_item_count
  from public.cart_items ci where ci.cart_id = v_cart_id;

  if v_item_count = 0 then
    raise exception 'Cart is empty' using errcode = '22023';
  end if;

  -- Lock the cart lines and current commercial records against concurrent edits.
  perform 1 from public.cart_items ci
  where ci.cart_id = v_cart_id
  for update;

  perform 1
  from public.cart_items ci
  join public.store_product_offers o on o.id = ci.offer_id
  join public.stores s on s.id = o.store_id
  join public.organizations org on org.id = s.organization_id
  join public.product_skus sku on sku.id = o.sku_id
  join public.products p on p.id = sku.product_id
  join public.retailer_assortments ra
    on ra.retailer_organization_id = s.organization_id and ra.sku_id = sku.id
  where ci.cart_id = v_cart_id
    and ci.store_id = o.store_id
    and ci.sku_id = o.sku_id
    and o.status = 'published'
    and o.available_for_sale = true
    and s.status = 'active'
    and org.status = 'active'
    and org.organization_type = 'retailer'
    and sku.status = 'active'
    and p.status = 'active'
    and ra.status in ('selected', 'active')
  for share of o, s, org, sku, p, ra;

  select count(*)::integer into v_valid_count
  from public.cart_items ci
  join public.store_product_offers o on o.id = ci.offer_id
  join public.stores s on s.id = o.store_id
  join public.organizations org on org.id = s.organization_id
  join public.product_skus sku on sku.id = o.sku_id
  join public.products p on p.id = sku.product_id
  join public.retailer_assortments ra
    on ra.retailer_organization_id = s.organization_id and ra.sku_id = sku.id
  where ci.cart_id = v_cart_id
    and ci.store_id = o.store_id
    and ci.sku_id = o.sku_id
    and o.status = 'published'
    and o.available_for_sale = true
    and s.status = 'active'
    and org.status = 'active'
    and org.organization_type = 'retailer'
    and sku.status = 'active'
    and p.status = 'active'
    and ra.status in ('selected', 'active');

  if v_valid_count <> v_item_count then
    raise exception 'One or more cart items are no longer available. Refresh your cart.' using errcode = '23514';
  end if;

  select
    coalesce(sum(pg_catalog.round(o.selling_price_paise * ci.quantity)::bigint), 0),
    coalesce(sum(
      case when sku.gst_rate > 0
        then pg_catalog.round(
          pg_catalog.round(o.selling_price_paise * ci.quantity)
          - (pg_catalog.round(o.selling_price_paise * ci.quantity) / (1 + sku.gst_rate / 100))
        )::bigint
        else 0
      end
    ), 0)
  into v_group_subtotal, v_group_tax
  from public.cart_items ci
  join public.store_product_offers o on o.id = ci.offer_id
  join public.product_skus sku on sku.id = ci.sku_id
  where ci.cart_id = v_cart_id;

  v_checkout_number := 'LK' || pg_catalog.to_char(pg_catalog.now(), 'YYMMDD') || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.checkout_groups (
    customer_id, checkout_number, status, payment_status,
    item_subtotal_paise, discount_total_paise, delivery_total_paise,
    tax_total_paise, grand_total_paise
  ) values (
    v_customer_id, v_checkout_number, 'placed', 'pending',
    v_group_subtotal, 0, 0, v_group_tax, v_group_subtotal
  )
  returning id into v_checkout_id;

  for v_store in
    select s.id as store_id, s.organization_id
    from public.cart_items ci
    join public.store_product_offers o on o.id = ci.offer_id
    join public.stores s on s.id = ci.store_id
    where ci.cart_id = v_cart_id
    group by s.id, s.organization_id
    order by s.id
  loop
    select
      coalesce(sum(pg_catalog.round(o.selling_price_paise * ci.quantity)::bigint), 0),
      coalesce(sum(
        case when sku.gst_rate > 0
          then pg_catalog.round(
            pg_catalog.round(o.selling_price_paise * ci.quantity)
            - (pg_catalog.round(o.selling_price_paise * ci.quantity) / (1 + sku.gst_rate / 100))
          )::bigint
          else 0
        end
      ), 0)
    into v_store_subtotal, v_store_tax
    from public.cart_items ci
    join public.store_product_offers o on o.id = ci.offer_id
    join public.product_skus sku on sku.id = ci.sku_id
    where ci.cart_id = v_cart_id and ci.store_id = v_store.store_id;

    v_order_number := 'LS' || pg_catalog.to_char(pg_catalog.now(), 'YYMMDD') || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));

    insert into public.store_orders (
      checkout_group_id, store_id, organization_id, customer_id, order_number,
      status, payment_status, item_subtotal_paise, discount_total_paise,
      delivery_fee_paise, tax_total_paise, grand_total_paise,
      delivery_address_snapshot, customer_note
    ) values (
      v_checkout_id, v_store.store_id, v_store.organization_id, v_customer_id, v_order_number,
      'placed', 'pending', v_store_subtotal, 0, 0, v_store_tax, v_store_subtotal,
      v_address, nullif(btrim(p_customer_note), '')
    )
    returning id into v_order_id;

    for v_item in
      select
        ci.offer_id, ci.sku_id, ci.quantity,
        o.selling_price_paise,
        p.title, p.brand_name,
        sku.sku_code, sku.barcode, sku.pack_size_label, sku.quantity_unit, sku.gst_rate
      from public.cart_items ci
      join public.store_product_offers o on o.id = ci.offer_id
      join public.product_skus sku on sku.id = ci.sku_id
      join public.products p on p.id = sku.product_id
      where ci.cart_id = v_cart_id and ci.store_id = v_store.store_id
      order by ci.created_at, ci.id
    loop
      v_line_gross := pg_catalog.round(v_item.selling_price_paise * v_item.quantity)::bigint;
      v_line_tax := case when v_item.gst_rate > 0
        then pg_catalog.round(v_line_gross - (v_line_gross / (1 + v_item.gst_rate / 100)))::bigint
        else 0
      end;

      insert into public.store_order_items (
        store_order_id, store_id, offer_id, sku_id,
        product_title_snapshot, brand_name_snapshot, sku_code_snapshot,
        barcode_snapshot, pack_size_snapshot, quantity_unit_snapshot,
        gst_rate_snapshot, quantity, unit_price_paise,
        discount_paise, tax_paise, line_total_paise
      ) values (
        v_order_id, v_store.store_id, v_item.offer_id, v_item.sku_id,
        v_item.title, v_item.brand_name, v_item.sku_code,
        v_item.barcode, v_item.pack_size_label, v_item.quantity_unit,
        v_item.gst_rate, v_item.quantity, v_item.selling_price_paise,
        0, v_line_tax, v_line_gross
      );
    end loop;

    v_order_count := v_order_count + 1;
    v_orders := v_orders || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'store_order_id', v_order_id,
      'store_id', v_store.store_id,
      'order_number', v_order_number,
      'item_subtotal_paise', v_store_subtotal,
      'tax_total_paise', v_store_tax,
      'payment_status', 'pending'
    ));
  end loop;

  update public.carts set status = 'converted' where id = v_cart_id;

  return pg_catalog.jsonb_build_object(
    'checkout_group_id', v_checkout_id,
    'checkout_number', v_checkout_number,
    'customer_id', v_customer_id,
    'store_order_count', v_order_count,
    'item_subtotal_paise', v_group_subtotal,
    'tax_total_paise', v_group_tax,
    'delivery_total_paise', 0,
    'grand_total_paise', v_group_subtotal,
    'payment_status', 'pending',
    'store_orders', v_orders
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_manage_lokli_supplier_relationship(p_relationship_id uuid, p_is_active boolean, p_is_preferred boolean, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid(); v_before public.retailer_supplier_relationships%rowtype; v_after public.retailer_supplier_relationships%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.supplier.manage') then raise exception 'Supplier management permission required' using errcode='42501'; end if;
 if p_relationship_id is null or p_is_active is null or p_is_preferred is null or length(btrim(coalesce(p_reason,'')))<5 or length(btrim(p_reason))>1000 then raise exception 'Relationship, status and a reason of 5 to 1000 characters are required' using errcode='22023'; end if;
 select r.* into v_before from public.retailer_supplier_relationships r join public.organizations s on s.id=r.supplier_organization_id where r.id=p_relationship_id and s.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=s.id) for update of r;
 if not found then raise exception 'Supplier-retailer relationship not found' using errcode='P0002'; end if;
 if p_is_preferred and not p_is_active then raise exception 'An inactive relationship cannot be preferred' using errcode='22023'; end if;
 if p_is_preferred then update public.retailer_supplier_relationships set is_preferred=false,updated_by=v_actor,updated_at=now() where buyer_organization_id=v_before.buyer_organization_id and id<>v_before.id and is_preferred; end if;
 update public.retailer_supplier_relationships set is_active=p_is_active,is_preferred=p_is_preferred,updated_by=v_actor,updated_at=now() where id=p_relationship_id returning * into v_after;
 insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state) values(v_actor,'company_admin.supplier.relationship_changed',btrim(p_reason),jsonb_build_object('relationship_id',v_before.id,'supplier_organization_id',v_before.supplier_organization_id,'buyer_organization_id',v_before.buyer_organization_id,'is_active',v_before.is_active,'is_preferred',v_before.is_preferred),jsonb_build_object('relationship_id',v_after.id,'supplier_organization_id',v_after.supplier_organization_id,'buyer_organization_id',v_after.buyer_organization_id,'is_active',v_after.is_active,'is_preferred',v_after.is_preferred));
 return jsonb_build_object('id',v_after.id,'is_active',v_after.is_active,'is_preferred',v_after.is_preferred);
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_lokli_company_admin_supplier_relationships(p_supplier_organization_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.read') then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'retailer_organization_id',b.id,'retailer_name',b.name,'relationship_active',r.is_active,'is_preferred',r.is_preferred,'contact_name',r.contact_name,'contact_phone',r.contact_phone,'contact_email',r.contact_email,'supplier_address',r.supplier_address,'payment_terms_days',r.payment_terms_days,'internal_notes',r.internal_notes,'created_at',r.created_at,'updated_at',r.updated_at) order by b.name),'[]'::jsonb)
 into v_result from public.retailer_supplier_relationships r join public.organizations b on b.id=r.buyer_organization_id
 where r.supplier_organization_id=p_supplier_organization_id and exists(select 1 from public.organizations s where s.id=r.supplier_organization_id and s.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=s.id));
 return v_result;
end;
$function$;
