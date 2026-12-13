-- SOPS008XA · Board K34 · Logistics vehicle tracking: tables + demo data (fictitious companies)
-- Links to the existing mr/rfq/po/shipment tables are via code fields for now (mr_code, rfq_code, po_code); to be converted to FKs once the repo is accessible.
begin;

create table if not exists lg_project (code text primary key, name text not null, country text, city text, lat numeric, lng numeric, client text);
create table if not exists lg_carrier (code text primary key, name text not null, country text, owner_name text, phone text, rating numeric, fleet int, founded int);
create table if not exists lg_transport_contract (code text primary key, carrier_code text references lg_carrier(code), project_code text, tmr_code text, trfq_code text, lane text,
  valid_from date, valid_to date, currency text default 'EUR', rate_basis text check (rate_basis in ('TRIP','KM','TON')), rate numeric, oog_surcharge text,
  detention_per_day numeric, penalty_per_day numeric, free_days_unloading int, insurance text, status text, signed_by text, tmr jsonb, trfq jsonb);
create table if not exists lg_vehicle (id text primary key, carrier_code text references lg_carrier(code), plate text, type text check (type in ('TRUCK','TIR','TRAILER')), model text, year int, gps_device_id text);
create table if not exists lg_trailer (id text primary key, carrier_code text references lg_carrier(code), plate text, type text check (type in ('CURTAIN','REEFER','CONTAINER','FLATBED','LOWBED','EXT_LOWBED','MODULAR')), model text, length_m numeric, width_m numeric, axles int, payload_t numeric);
create table if not exists lg_driver (id text primary key, carrier_code text references lg_carrier(code), name text, phone text, licence text, src_licence text, languages text, experience_y int);
create table if not exists lg_trip (code text primary key, project_code text, corridor text, corridor_name text, route_km int, km_done int,
  vehicle_id text references lg_vehicle(id), trailer_id text references lg_trailer(id), driver_id text references lg_driver(id), co_driver text,
  load_type text check (load_type in ('FTL','OOG','LTL')), status text check (status in ('PLANNED','LOADING','IN_TRANSIT','BORDER','CUSTOMS','ON_FERRY','DELAYED','ARRIVED','UNLOADED')),
  origin text, destination text, lat numeric, lng numeric, place text, next_point text, last_ping timestamptz, last_src text check (last_src in ('DRV','OPS','TEL','SIM')),
  departed_at timestamptz, eta_contract timestamptz, eta_carrier timestamptz, eta_system timestamptz, ros date, ros_risk boolean,
  transport_po_code text, contract_code text references lg_transport_contract(code), freight_eur numeric, transport_po jsonb, oog jsonb, documents jsonb);
create table if not exists lg_trip_leg (trip_code text references lg_trip(code) on delete cascade, seq int, name text, lat numeric, lng numeric, border_point text, primary key (trip_code, seq));
create table if not exists lg_consignment (id bigserial primary key, trip_code text references lg_trip(code) on delete cascade, owner text check (owner in ('OWN','THIRD_PARTY')),
  shipment_code text, package_code text, po_code text, po_line_no int, mr_code text, rfq_code text, supplier text, item_code text, description text, qty numeric, uom text,
  weight_kg numeric, volume_m3 numeric, wps_code text, third_party_name text, pickup text, drop_point text);
create table if not exists lg_handling_unit (id bigserial primary key, trip_code text references lg_trip(code) on delete cascade, mark_no text, l_m numeric, w_m numeric, h_m numeric, weight_kg numeric, cog_note text);
create table if not exists lg_position_event (id bigserial primary key, trip_code text references lg_trip(code) on delete cascade, ts timestamptz, lat numeric, lng numeric, place text, source text, speed_kmh numeric);
create table if not exists lg_driver_report (id bigserial primary key, trip_code text references lg_trip(code) on delete cascade, ts timestamptz, kind text, text text);
create table if not exists lg_trip_task (key text primary key, trip_code text references lg_trip(code) on delete cascade, title text, assignee text, role text, status text, due date, priority text);
create table if not exists lg_trip_note (id bigserial primary key, trip_code text references lg_trip(code) on delete cascade, ts timestamptz, author text, text text);
-- demo chain (until moved into the existing tables)
create table if not exists lg_demo_chain (code text primary key, kind text, project_code text, body jsonb);
alter table lg_trip enable row level security; alter table lg_consignment enable row level security; alter table lg_position_event enable row level security;
alter table lg_driver_report enable row level security; alter table lg_trip_task enable row level security; alter table lg_trip_note enable row level security;
alter table lg_carrier enable row level security; alter table lg_transport_contract enable row level security; alter table lg_vehicle enable row level security;
alter table lg_trailer enable row level security; alter table lg_driver enable row level security; alter table lg_trip_leg enable row level security; alter table lg_handling_unit enable row level security; alter table lg_demo_chain enable row level security; alter table lg_project enable row level security;

do $$ begin if not exists (select 1 from pg_policies where tablename='lg_carrier' and policyname='lg_carrier_read') then create policy lg_carrier_read on lg_carrier for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_transport_contract' and policyname='lg_transport_contract_read') then create policy lg_transport_contract_read on lg_transport_contract for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_vehicle' and policyname='lg_vehicle_read') then create policy lg_vehicle_read on lg_vehicle for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_trailer' and policyname='lg_trailer_read') then create policy lg_trailer_read on lg_trailer for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_driver' and policyname='lg_driver_read') then create policy lg_driver_read on lg_driver for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_trip' and policyname='lg_trip_read') then create policy lg_trip_read on lg_trip for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_trip_leg' and policyname='lg_trip_leg_read') then create policy lg_trip_leg_read on lg_trip_leg for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_consignment' and policyname='lg_consignment_read') then create policy lg_consignment_read on lg_consignment for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_handling_unit' and policyname='lg_handling_unit_read') then create policy lg_handling_unit_read on lg_handling_unit for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_position_event' and policyname='lg_position_event_read') then create policy lg_position_event_read on lg_position_event for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_driver_report' and policyname='lg_driver_report_read') then create policy lg_driver_report_read on lg_driver_report for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_trip_task' and policyname='lg_trip_task_read') then create policy lg_trip_task_read on lg_trip_task for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_trip_note' and policyname='lg_trip_note_read') then create policy lg_trip_note_read on lg_trip_note for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_demo_chain' and policyname='lg_demo_chain_read') then create policy lg_demo_chain_read on lg_demo_chain for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_project' and policyname='lg_project_read') then create policy lg_project_read on lg_project for select to authenticated using (true); end if; end $$;
do $$ begin if not exists (select 1 from pg_policies where tablename='lg_driver_report' and policyname='lg_driver_report_ins') then create policy lg_driver_report_ins on lg_driver_report for insert to authenticated with check (true); end if; end $$;
commit;