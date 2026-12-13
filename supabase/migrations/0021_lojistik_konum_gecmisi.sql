-- SOPS008XA · K35 · Location history and tracking devices
begin;
create table if not exists lg_tracker (code text primary key, kind text check (kind in ('TELEMATICS','GPS_TRACKER','PHONE','AIRTAG')), label text, serial text, provider text,
  vehicle_id text references lg_vehicle(id), trip_code text references lg_trip(code) on delete set null, cargo_ref text, poll_minutes int default 15,
  last_fetch timestamptz, active boolean default true, note text, created_at timestamptz default now());
alter table lg_position_event add column if not exists tracker_code text;
alter table lg_position_event add column if not exists event_type text;
alter table lg_position_event add column if not exists accuracy_m numeric;
create index if not exists lg_position_event_trip_ts on lg_position_event (trip_code, ts);
alter table lg_tracker enable row level security;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_tracker' and policyname='lg_tracker_read') then create policy lg_tracker_read on lg_tracker for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_tracker' and policyname='lg_tracker_write') then create policy lg_tracker_write on lg_tracker for all to authenticated using (true) with check (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_position_event' and policyname='lg_position_event_ins') then create policy lg_position_event_ins on lg_position_event for insert to authenticated with check (true); end if; end $$;
commit;
