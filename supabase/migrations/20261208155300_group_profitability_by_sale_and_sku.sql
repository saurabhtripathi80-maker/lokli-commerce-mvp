create or replace function public.get_lokli_store_profitability_report(p_store_id uuid,p_from_date date,p_to_date date)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_id is null or p_from_date is null or p_to_date is null or p_to_date<p_from_date or p_to_date>p_from_date+366 then raise exception 'A valid date range of up to 367 days is required' using errcode='22023'; end if;
 if not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required' using errcode='42501'; end if;
 with sale_groups as (
  select psi.sale_id,psi.store_id,psi.sku_id,sum(psi.quantity)::numeric(14,3) quantity,sum(psi.line_total_paise)::bigint line_total_paise,sum(psi.tax_paise)::bigint tax_paise
  from public.pos_sale_items psi join public.pos_sales ps on ps.id=psi.sale_id and ps.store_id=psi.store_id
  where psi.store_id=p_store_id and ps.status='completed' and ps.created_at >= (p_from_date::timestamp at time zone 'Asia/Kolkata') and ps.created_at < ((p_to_date+1)::timestamp at time zone 'Asia/Kolkata')
  group by psi.sale_id,psi.store_id,psi.sku_id
 ), movement_costs as (
  select ps.id sale_id,im.sku_id,coalesce(sum(bc.quantity) filter(where bc.unit_cost_paise is not null),0)::numeric(14,3) known_quantity,
   coalesce(sum(bc.cost_total_paise) filter(where bc.cost_total_paise is not null),0)::bigint known_cost_paise
  from public.pos_sales ps join public.inventory_movements im on im.store_id=ps.store_id
   and ((im.reference_type='pos_sale' and im.reference_id=ps.id and im.movement_type='sale') or (im.reference_type='store_order' and im.reference_id=ps.source_store_order_id and im.movement_type='fulfilment'))
  left join public.inventory_batch_consumptions bc on bc.movement_id=im.id and bc.store_id=im.store_id and bc.sku_id=im.sku_id
  where ps.store_id=p_store_id and ps.status='completed' and ps.created_at >= (p_from_date::timestamp at time zone 'Asia/Kolkata') and ps.created_at < ((p_to_date+1)::timestamp at time zone 'Asia/Kolkata')
  group by ps.id,im.sku_id
 ), item_costs as (
  select sg.quantity,sg.line_total_paise,sg.tax_paise,coalesce(mc.known_quantity,0)::numeric(14,3) known_quantity,coalesce(mc.known_cost_paise,0)::bigint known_cost_paise
  from sale_groups sg left join movement_costs mc on mc.sale_id=sg.sale_id and mc.sku_id=sg.sku_id
 ), summary as (
  select count(*)::integer sale_line_count,coalesce(sum(quantity),0)::numeric(14,3) units_sold,
   coalesce(sum(least(quantity,known_quantity)),0)::numeric(14,3) costed_units,coalesce(sum(greatest(quantity-known_quantity,0)),0)::numeric(14,3) unknown_cost_units,
   coalesce(sum(case when known_quantity>=quantity then known_cost_paise else 0 end),0)::bigint known_cogs_paise,
   coalesce(sum(case when known_quantity>=quantity then line_total_paise-tax_paise else 0 end),0)::bigint revenue_on_fully_costed_lines_paise,
   count(*) filter(where known_quantity>=quantity)::integer fully_costed_lines,count(*) filter(where known_quantity>0 and known_quantity<quantity)::integer partially_costed_lines,
   count(*) filter(where known_quantity=0)::integer uncosted_lines from item_costs
 )
 select jsonb_build_object('store_id',p_store_id,'from_date',p_from_date,'to_date',p_to_date,'sale_line_count',sale_line_count,'units_sold',units_sold,
  'costed_units',costed_units,'unknown_cost_units',unknown_cost_units,'cost_coverage_percent',case when units_sold=0 then null else round(costed_units/units_sold*100,2) end,
  'known_cogs_paise',known_cogs_paise,'revenue_on_fully_costed_lines_paise',revenue_on_fully_costed_lines_paise,
  'gross_profit_on_fully_costed_lines_paise',revenue_on_fully_costed_lines_paise-known_cogs_paise,'fully_costed_lines',fully_costed_lines,
  'partially_costed_lines',partially_costed_lines,'uncosted_lines',uncosted_lines,
  'methodology','FIFO batch cost, ex-GST. Gross profit is reported only for fully costed sale/SKU groups; manual inward batches without recorded cost remain uncosted.')
 into v_result from summary;
 return v_result;
end; $$;
