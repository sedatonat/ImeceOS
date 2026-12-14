-- 0086: three-point lead time per procurement package for the light Monte Carlo schedule risk (src/lib/sched-risk.ts).
-- Most likely = existing lead_weeks. Null optimistic / pessimistic = ±20 % around lead_weeks in the app. Additive only.
alter table public.proc_schedule
  add column if not exists lead_weeks_opt numeric(6,1) check (lead_weeks_opt is null or lead_weeks_opt >= 0),
  add column if not exists lead_weeks_pess numeric(6,1) check (lead_weeks_pess is null or lead_weeks_pess >= 0);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'proc_schedule_lead_range_order') then
    alter table public.proc_schedule add constraint proc_schedule_lead_range_order
      check (lead_weeks_opt is null or lead_weeks_pess is null or lead_weeks_opt <= lead_weeks_pess);
  end if;
end $$;

insert into ops.schema_versions(version) values ('0086_proc_schedule_lead_range') on conflict do nothing;
