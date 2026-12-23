-- Logistics pages (corridors, arrival calendar, document check, freight analysis, site gate).
-- 1) A day agreed with the site for unloading, separate from the estimated arrival.
-- 2) Two functions that change one trip: the agreed day and the document list. Trips have no update policy; these check
--    logistics.trips.change, stay inside the caller's organisation, and leave a note on the trip.
alter table public.lg_trip add column if not exists slot_day date;
comment on column public.lg_trip.slot_day is 'Unloading day agreed with the site; null = the estimated arrival counts';

insert into public.permissions(key, module, name_en, name_tr) values
  ('logistics.trips.change', 'logistics', 'Trip: change unloading day and documents', 'Sefer: boşaltma günü ve belgeleri değiştir')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select org_id, profile_id, 'logistics.trips.change' from public.profile_permissions where permission = 'logistics.shipments.change'
on conflict do nothing;

create or replace function public.lg_trip_change(p_trip text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_name text;
begin
  select org_id into v_org from lg_trip where code = p_trip and org_id = current_org();
  if v_org is null then raise exception 'Trip not found' using errcode = 'P0002'; end if;
  if core_is_external() or not has_perm(v_org, 'logistics.trips.change') then
    raise exception 'You may not change trips (logistics.trips.change)' using errcode = '42501';
  end if;
  select coalesce(nullif(trim(concat_ws(' ', first_name, last_name)), ''), email) into v_name from profiles where id = auth.uid();
  insert into lg_trip_note(trip_code, ts, author, text, org_id) values (p_trip, now(), coalesce(v_name, '—'), p_note, v_org);
end $$;

create or replace function public.lg_set_slot(p_trip text, p_day date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_day < current_date - 1 or p_day > current_date + 365 then raise exception 'The day must be between today and one year from now' using errcode = '22023'; end if;
  perform lg_trip_change(p_trip, case when p_day is null then 'Boşaltma günü kaldırıldı' else 'Boşaltma günü: ' || to_char(p_day, 'DD.MM.YYYY') end);
  update lg_trip set slot_day = p_day where code = p_trip and org_id = current_org();
end $$;

create or replace function public.lg_set_document(p_trip text, p_doc text, p_has boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_doc, '') not in ('CMR / e-CMR', 'Ticari fatura', 'Paket listesi', 'Taşıma PO (call-off)', 'T1 transit beyannamesi', 'Gabari izin belgesi', 'Güzergâh etüdü', 'Kaldırma planı') or p_has is null then
    raise exception 'Unknown document' using errcode = '22023';
  end if;
  perform lg_trip_change(p_trip, case when p_has then 'Belge tamamlandı: ' else 'Belge eksik işaretlendi: ' end || p_doc);
  update lg_trip t set documents = (case when jsonb_typeof(t.documents) = 'array' then t.documents else '[]'::jsonb end - p_doc) || case when p_has then jsonb_build_array(p_doc) else '[]'::jsonb end
   where code = p_trip and org_id = current_org();
end $$;

revoke all on function public.lg_trip_change(text, text) from public, anon, authenticated;
revoke all on function public.lg_set_slot(text, date), public.lg_set_document(text, text, boolean) from public, anon;
grant execute on function public.lg_set_slot(text, date), public.lg_set_document(text, text, boolean) to authenticated;

insert into ops.schema_versions(version) values ('0117_logistics_pages') on conflict do nothing;
