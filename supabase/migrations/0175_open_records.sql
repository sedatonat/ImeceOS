-- 0175: records that every active person of the company could change now ask for a permission.
-- Only permissions that exist already are used: a record asks for the right of the work it belongs to, or of a neighbouring work that writes it too.
-- A person who holds none of them (an outsider, somebody who only reads) can still read, and can no longer write.

-- Arguments: the parent as 'table.column' (its project decides for a right given in one project; '' = the row's own project), then the permissions, any one is enough.
-- '@column' = the row is the person's own. No permission at all = nobody writes it directly, only the program does.
create or replace function public.core_check_any() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  o jsonb := to_jsonb(case when tg_op = 'INSERT' then new else old end);
  v_org uuid := coalesce((r->>'org_id')::uuid, current_org());
  v_project uuid := (r->>'project_id')::uuid;
  v_first text; k text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_argv[0] <> '' then
    execute format('select (to_jsonb(p)->>''project_id'')::uuid from public.%I p where p.id = $1', split_part(tg_argv[0], '.', 1)) into v_project using (r->>split_part(tg_argv[0], '.', 2))::uuid;
  end if;
  for i in 1 .. tg_nargs - 1 loop
    k := tg_argv[i];
    if left(k, 1) = '@' then
      if (r->>substr(k, 2))::uuid = auth.uid() and (o->>substr(k, 2))::uuid = auth.uid() then return case when tg_op = 'DELETE' then old else new end; end if;
      continue;
    end if;
    v_first := coalesce(v_first, k);
    if coalesce(k = any(string_to_array(current_setting('ime.may', true), ' ')), false) or has_perm(v_org, k, null, v_project) then return case when tg_op = 'DELETE' then old else new end; end if;
  end loop;
  raise exception 'You are not authorised: % (%)', coalesce((select name_tr from permissions where key = v_first), tg_table_name), coalesce(v_first, tg_table_name) using errcode = '42501';
end $$;
revoke all on function public.core_check_any() from public, anon, authenticated;

do $do$
declare m record; v_args text;
begin
  for m in select * from (values
    -- Budget, forecast and changes
    ('budget_items',            '', 'maliyet.fin_budget_changes.change'),
    ('budget_lines',            '', 'maliyet.fin_budget_changes.change tender.handover.run'),
    ('budget_cost_codes',       '', 'maliyet.fin_budget_changes.change'),
    ('cost_codes',              '', 'maliyet.fin_budget_changes.change'),
    ('fin_cost_types',          '', 'maliyet.fin_budget_changes.change'),
    ('work_items',              '', 'maliyet.fin_budget_changes.change saha.pl_schedules.change'),
    ('wps_nodes',               '', 'maliyet.fin_budget_changes.change saha.pl_schedules.change'),
    ('cost_forecasts',          '', 'maliyet.fin_budget_changes.change'),
    ('fin_settings',            '', 'maliyet.fin_budget_changes.change'),
    ('fin_forecast',            '', 'maliyet.fin_budget_changes.change'),
    ('fin_forecast_snapshots',  '', 'maliyet.fin_budget_changes.change'),
    ('fin_cvr_adjustments',     '', 'maliyet.fin_budget_changes.change'),
    ('fin_periods',             '', 'maliyet.fin_budget_changes.change acc.period.close'),
    ('fin_budget_change_lines', 'fin_budget_changes.change_id', 'maliyet.fin_budget_changes.change maliyet.fin_budget_changes.create'),
    ('fin_change_events',       '', 'maliyet.fin_budget_changes.change contracts.claims.change contracts.instructions.change saha.tickets.decide'),
    ('fin_change_event_lines',  'fin_change_events.event_id', 'maliyet.fin_budget_changes.change contracts.claims.change contracts.instructions.change saha.tickets.decide'),
    ('fin_commitment_cos',      '', 'maliyet.change_negotiation.change maliyet.fin_budget_changes.change procurement.po.change'),
    ('fin_commitment_co_lines', 'fin_commitment_cos.co_id', 'maliyet.change_negotiation.change maliyet.fin_budget_changes.change procurement.po.change'),
    ('fin_prime_contracts',     '', 'maliyet.fin_budget_changes.change contracts.claims.change acc.party.manage acc.sales_invoice.post'),
    ('fin_prime_sov',           'fin_prime_contracts.contract_id', 'maliyet.fin_budget_changes.change contracts.claims.change'),
    ('fin_prime_cos',           '', 'maliyet.change_negotiation.change maliyet.fin_budget_changes.change contracts.claims.change'),
    ('fin_prime_co_lines',      'fin_prime_cos.co_id', 'maliyet.change_negotiation.change maliyet.fin_budget_changes.change contracts.claims.change'),
    ('fin_client_billings',     'fin_prime_contracts.contract_id', 'maliyet.hakedis.change acc.sales_invoice.post acc.receipt.post'),
    ('fin_client_billing_lines', '', 'maliyet.hakedis.change'),
    -- Lists of the company
    ('stock_codes',             '', 'anaveri.stock_codes.change'),
    ('material_groups',         '', 'anaveri.stock_codes.change anaveri.stock_code_groups.change'),
    ('commodity_codes',         '', 'anaveri.stock_codes.change anaveri.commodity_codes.import'),
    ('category_codes',          '', 'anaveri.stock_codes.change procurement.contract_policy.change'),
    ('units',                   '', 'anaveri.stock_codes.change'),
    ('unit_conversions',        '', 'anaveri.stock_codes.change'),
    ('divisions',               '', 'anaveri.job_numbers.change'),
    ('exchange_rates',          '', 'anaveri.currencies.change'),
    ('kpi_definitions',         '', 'procurement.kpi_targets.manage'),
    ('kpi_definition_history',  '', 'procurement.kpi_targets.manage'),
    ('kpi_notes',               '', 'rapor.saved_reports.create'),
    ('kpi_snapshots',           '', 'rapor.saved_reports.create'),
    ('routine_templates',       '', 'gorev.tm_items.change'),
    ('routine_runs',            '', 'gorev.tm_items.change'),
    ('module_records',          '', 'gorev.tm_items.change'),
    ('meeting_actions',         '', 'gorev.tm_items.change'),
    ('lessons_learned',         '', 'gorev.tm_items.change'),
    ('documents_register',      '', 'dokuman.dc_documents.change'),
    -- Purchasing
    ('rfq_lines',               'rfq.rfq_id', 'procurement.rfq.change procurement.rfq.create'),
    ('rfq_vendors',             'rfq.rfq_id', 'procurement.rfq.change procurement.rfq.create'),
    ('rfq_quotes',              'rfq.rfq_id', 'procurement.rfq.change procurement.rfq.new_round'),
    ('rfq_members',             'rfq.rfq_id', 'procurement.rfq.change procurement.rfq.create'),
    ('rfq_messages',            'rfq.rfq_id', 'procurement.rfq.change procurement.rfq.qa_manage'),
    ('rfq_awards',              '', 'procurement.rfq.change'),
    ('po_pack_items',           'po.po_id', 'procurement.po.change logistics.pack_items.change'),
    ('po_revisions',            'po.po_id', 'procurement.po.change procurement.po.approve procurement.po.rebaseline'),
    ('proc_schedule',           '', 'procurement.expediting_log.change procurement.po.change'),
    ('proc_schedule_stages',    'proc_schedule.schedule_id', 'procurement.expediting_log.change procurement.po.change'),
    ('coord_items',             '', 'procurement.expediting_log.change procurement.po.change'),
    ('coord_notes',             'coord_items.item_id', 'procurement.expediting_log.change procurement.po.change'),
    ('vendor_ratings',          '', 'procurement.vendor_scores.change procurement.vendors.change'),
    ('vendor_merges',           '', 'procurement.vendors.change'),
    ('authority_notices',       '', 'procurement.po.change dokuman.dc_mail.change'),
    -- Warehouse and transport
    ('locations',               'warehouses.warehouse_id', 'warehouse.warehouses.change warehouse.warehouses.create'),
    ('min_stock',               'warehouses.warehouse_id', 'warehouse.inventory_items.change'),
    ('cycle_count_items',       'cycle_counts.count_id', 'warehouse.cycle_counts.change warehouse.cycle_counts.create'),
    ('uosd',                    'stock_docs.receipt_id', 'warehouse.stock_docs.change warehouse.stock_docs.create'),
    ('uosd_items',              '', 'warehouse.stock_docs.change warehouse.stock_docs.create'),
    ('climate_logs',            '', 'warehouse.inventory_items.change'),
    ('scrap_sales',             '', 'warehouse.stock_docs.change'),
    ('subcon_material_moves',   '', 'warehouse.stock_docs.change'),
    ('truck_unloadings',        '', 'warehouse.stock_docs.change logistics.shipments.change'),
    ('truck_orders',            '', 'logistics.shipments.change'),
    ('inspections',             'shipments.shipment_id', 'logistics.shipments.change qaqc.qc_inspections.change'),
    ('lg_tracker',              '', 'logistics.trips.change'),
    ('lg_position_event',       '', 'logistics.trips.change'),
    ('lg_driver_report',        '', 'logistics.trips.change'),
    -- Site, quality and machines
    ('concrete_orders',         '', 'saha.daily_reports.change saha.daily_reports.create'),
    ('waste_tickets',           '', 'saha.daily_reports.change saha.daily_reports.create'),
    ('handovers',               '', 'saha.daily_reports.change saha.daily_reports.create'),
    ('site_locations',          '', 'qaqc.ncr.change qaqc.ncr.create saha.daily_reports.change'),
    ('site_plans',              '', 'qaqc.ncr.change qaqc.ncr.create saha.daily_reports.change'),
    ('ncr_entries',             'ncr.ncr_id', 'qaqc.ncr.change qaqc.ncr.create'),
    ('ncr_assignees',           'ncr.ncr_id', 'qaqc.ncr.change qaqc.ncr.create'),
    ('ncr_costs',               'ncr.ncr_id', 'qaqc.ncr.change'),
    ('ncr_links',               'ncr.ncr_id', 'qaqc.ncr.change qaqc.ncr.create'),
    ('qc_tests',                '', 'qaqc.qc_inspections.change qaqc.qc_inspections.create'),
    ('qc_findings',             '', 'qaqc.qc_inspections.change qaqc.qc_inspections.create'),
    ('eq_usage',                '', 'equipment.eq_assets.change saha.daily_reports.create'),
    ('eq_inspections',          '', 'equipment.eq_assets.change equipment.eq_work_orders.change'),
    ('eq_tool_checkouts',       '', 'equipment.eq_assets.change warehouse.handed.change'),
    ('equipment_logs',          '', 'equipment.equipment.change saha.daily_reports.create'),
    ('rentals',                 '', 'equipment.eq_assets.change equipment.rental_bills.change'),
    -- Votes and comments: each person's own
    ('feedback_votes',          '', '@user_id'),
    ('feedback_comments',       '', '@created_by'),
    ('record_comments',         '', '@author'),
    -- Written by the program only
    ('line_history',            '', '')
  ) as x(tbl, parent, keys) loop
    if exists (select 1 from unnest(string_to_array(m.keys, ' ')) k where k <> '' and left(k, 1) <> '@' and not exists (select 1 from public.permissions p where p.key = k)) then
      raise exception '0175: unknown permission for %: %', m.tbl, m.keys;
    end if;
    select string_agg(quote_literal(a), ', ') into v_args from unnest(array[m.parent] || array_remove(string_to_array(m.keys, ' '), '')) a;
    execute format('create or replace trigger ac_perm before insert or update or delete on public.%I for each row execute function public.core_check_any(%s)', m.tbl, v_args);
  end loop;
end $do$;

insert into ops.schema_versions(version) values ('0175_open_records') on conflict do nothing;
