-- Wave 3 policies switched on for the demo company (all default off). Run after 0092-0095. Idempotent.
begin;
insert into bid_eval_policy(org_id, coi_required)
  select id, true from organizations where name = 'İmece Holding'
  on conflict (org_id) do update set coi_required = true;
insert into proc_quote_policy(org_id, project_id, currency, threshold_amount, min_quotes, split_window_days)
  select id, null, 'TRY', 2500000, 3, 30 from organizations where name = 'İmece Holding'
  on conflict (org_id, project_id) do nothing;
insert into prequal_policy(org_id, required_for_activation, valid_months)
  select id, true, 24 from organizations where name = 'İmece Holding'
  on conflict (org_id) do nothing;
commit;
