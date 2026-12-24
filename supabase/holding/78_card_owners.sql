-- İmece Holding: owners for the demo cards and routines that never had one (docs/organizasyon/EKIP.md). Needs 0150 and 64_task_owners.sql.
-- What every changed row held before is kept in demo_feed.card_backup; the block at the end of this file puts it back.
-- Past copies of the routines get a natural past: done on their day by the new owner, one in twelve missed. The copies of today stay open.
-- Only cards made by the demo loaders and by the routines; the older cards of project 10001 (from meetings and the coordination board) stay as they are.
-- Triggers are skipped (replica mode), so nobody gets a message for every card. Re-runnable: only rows without an owner are touched.
begin;
set local session_replication_role = replica;
create table if not exists demo_feed.card_backup (kind text, id uuid, was jsonb not null, saved_at timestamptz not null default now(), primary key (kind, id));

create or replace function pg_temp.org() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create or replace function pg_temp.who(p text) returns uuid language sql stable as $$ select user_id from public.hr_employees where org_id = pg_temp.org() and position_code = p $$;
-- p: primary code, f: fallback code when the record is older than the primary person's start date.
create or replace function pg_temp.at(p text, f text, t timestamptz) returns uuid language sql stable as $$
  select pg_temp.who(case when (select start_date from public.hr_employees where org_id = pg_temp.org() and position_code = p) <= t::date then p else f end) $$;
create or replace function pg_temp.one(codes text[], k uuid) returns text language sql immutable as $$ select codes[1 + abs(hashtext(k::text)) % array_length(codes, 1)] $$;
create or replace function pg_temp.chief(job text, t timestamptz) returns uuid language sql stable as $$
  select case when job in ('20003', '20005', '20009') then pg_temp.at('ALT-SS1', 'MT-01', t) else pg_temp.at('INS-SS1', 'MT-02', t) end $$;
create or replace function pg_temp.pm(job text, t timestamptz) returns uuid language sql stable as $$
  select pg_temp.at(case when job in ('20003', '20005', '20009') then 'ALT-PM1' when job in ('20002', '20010') then 'IQ-MD' when job in ('20004', '20008') then 'RU-MD' when job in ('20007', '20012') then 'DE-MD' else 'INS-PM1' end, 'GMY-PRJ', t) $$;
-- Who does the work, by subject. h: always the same half for the same card.
create or replace function pg_temp.doer(space text, job text, type text, title text, k uuid, t timestamptz) returns uuid language sql stable as $$
  select case
    when type = 'EPC' or title ~* 'zemin etüdü' then pg_temp.pm(job, t)
    when title ~* 'as-built' or title ~* 'çizim' and h then pg_temp.at('MT-03', 'MT-01', t)
    when title ~* 'vinç' then pg_temp.at(case when h then 'MAK-01' else 'ISG-02' end, 'MT-01', t)
    when title ~* 'yangın pompası' and h or title ~* 'eğitim' then pg_temp.at('ISG-01', 'MT-02', t)
    when title ~* 'kuyu' and h or title ~* 'basınç test|kalibrasyon' then pg_temp.at('KL-02', 'MT-01', t)
    when title ~* 'metraj' and h then pg_temp.at('TK-01', 'MT-01', t)
    when title ~* 'ankraj' and h then pg_temp.at('KL-01', 'MT-01', t)
    when title ~* 'metraj|ankraj|çizim' or title ~* 'kablo' and h then pg_temp.at('MT-01', 'MT-02', t)
    when title ~* 'havalandırma|yangın pompası|kablo|detay' or title ~* 'şaft' and h then pg_temp.at('MT-02', 'MT-01', t)
    when space like '%PRC' then pg_temp.at(pg_temp.one(array['SA-01', 'SA-02', 'SA-03'], k), 'SA-MD', t)
    else pg_temp.chief(job, t) end
  from (select abs(hashtext(k::text)) % 2 = 0 as h) x $$;

-- ───── 1. Routines ─────
create temp table routine_owner(title text primary key, code text) on commit drop;
insert into routine_owner values
  ('Lojistik raporu (yoldaki araçlar, gümrük beyanları)', 'LJ-01'),
  ('Beton raporu kontrolü', 'SA-01'), ('Minimum stok kontrolü ve otomatik talep onayı', 'SA-01'), ('Teklife / siparişe çıkmamış talep kalemleri (MR w/o RFQ/PO) kontrolü', 'SA-01'),
  ('Hurda / atık satış ihalesi hazırlığı', 'SA-01'), ('Sistem temizliği (açık kalmış MR/RFQ/PO)', 'SA-01'),
  ('Kaynak listesi ve sourcing raporu kontrolü', 'SA-02'), ('Taslakta kalan PO/SO''ların açılması', 'SA-02'), ('Tedarikçi havuzuna 1 yeni firma kazandırma', 'SA-02'), ('Birim fiyat analizi', 'SA-02'),
  ('Cevap bekleyen konuların ilgili taraflara duyurulması', 'SA-03'), ('Ödeme bekleyen siparişler kontrolü', 'SA-03'), ('Tedarikçi değerlendirme raporu eksiklerinin tamamlanması', 'SA-03'),
  ('Teslimat planı kontrolü (ETA girilmemiş / geciken kalemler)', 'SA-03'), ('Mükerrer firma kontrolü', 'SA-03'), ('Gaz ve yangın tüpleri siparişi', 'SA-03'),
  ('Satınalma raporunun hazırlanması ve yayını', 'SA-MD'), ('Bloklu tedarikçi kontrolü', 'SA-MD'), ('Satın alma takviminin güncellenmesi ve yayını', 'SA-MD'),
  ('Haftalık koordinasyon toplantısı (devreden / yeni / kapanan)', 'SA-MD'),
  ('Ödeme dosyası ve maliyet senkronizasyonu', 'PL-02'), ('KPI''ların dondurulması (ay kapanışı)', 'PL-02'), ('Koordinasyon panosu: termin ve durgunluk kontrolü', 'PL-01'),
  ('Resmi talimatların kapanış süresi kontrolü', 'KL-02'), ('Ölçüm aletleri kalibrasyon listesi kontrolü', 'KL-02'),
  ('Bekleyen malzeme kabul (MRR) onayları', 'KL-01'), ('Malzeme kabul raporlarının (MRR) eksiksiz arşivi', 'KL-01'),
  ('İSG eğitimleri katılım kontrolü', 'ISG-01'), ('MSDS kontrolü ve arşive yüklenmesi', 'ISG-01'), ('KKD çıkış fişlerinin personel birimine iletilmesi', 'ISG-01'),
  ('Saha yürüyüşü (düzen-temizlik-İSG)', 'ISG-02'), ('Atık / çöp hizmet siparişi ve atık raporu', 'ISG-02'), ('Gaz tüpleri raporu (dolu / boş / sahada)', 'ISG-02'),
  ('Mesajlaşma gruplarının kullanıcı kontrolü', 'BT-02'), ('Arşivde boş doküman kontrolü', 'MT-03'), ('Yeni malzeme kodlarının sisteme girişi', 'MT-01'),
  ('El aleti / telsiz zimmet takibi', 'MAK-01'), ('Ertesi günün beton siparişi', 'INS-SS1'), ('Gümrüklü araç boşaltma tutanağı (TUP)', 'LJ-02'),
  ('Konteyner ve kamyon siparişleri', 'LJ-01'), ('Sevk irsaliyesi bildirimi', 'LJ-01'), ('Ödeme bekleyen ambar ihtiyaçları için hatırlatma', 'MI-02');

insert into demo_feed.card_backup(kind, id, was)
  select 'rule', r.id, jsonb_build_object('assignee_id', r.assignee_id, 'replace_old', r.replace_old) from public.tm_recurrences r where r.org_id = pg_temp.org() and r.assignee_id is null
  on conflict do nothing;
insert into demo_feed.card_backup(kind, id, was)
  select 'card', i.id, jsonb_build_object('assignee_id', i.assignee_id, 'status', i.status, 'resolution', i.resolution, 'resolved_at', i.resolved_at, 'status_changed_at', i.status_changed_at,
      'archived_at', i.archived_at, 'updated_at', i.updated_at)
  from public.tm_items i where i.org_id = pg_temp.org() and i.source in ('holding', 'demo', 'recurrence') and i.assignee_id is null and i.resolved_at is null and i.archived_at is null
  on conflict do nothing;

-- The warehouse keeper takes what is not named above in the warehouse. A new copy closes yesterday's from now on.
update public.tm_recurrences r set replace_old = true,
    assignee_id = pg_temp.who(coalesce((select o.code from routine_owner o where o.title = r.title), case s.key when 'PRC' then 'SA-03' when 'QC' then 'KL-02' when 'LOG' then 'LJ-01' else 'INS-DP1' end))
  from public.tm_spaces s where s.id = r.space_id and r.org_id = pg_temp.org() and r.assignee_id is null;

create temp table past on commit drop as
  select c.*, demo_feed.pct(c.id::text) < 8 as missed from (
    select i.id, i.org_id, i.status, r.assignee_id, r.freq, i.due_date, row_number() over (partition by r.id order by i.due_date desc, i.created_at desc) as n,
        (i.due_date + r.at_time::time + make_interval(mins => 15 + demo_feed.pct('t' || i.id) * greatest(20, extract(epoch from time '19:45' - r.at_time::time) / 60 - 15)::int / 100)) at time zone 'Europe/Istanbul' as done_at
      from public.tm_items i join public.tm_recurrences r on r.id = i.recurrence_id
      where i.org_id = pg_temp.org() and i.source in ('holding', 'demo', 'recurrence') and i.assignee_id is null and i.resolved_at is null and i.archived_at is null and i.status in ('TODO', 'RECURRING', 'IN_PROGRESS', 'ON_HOLD')) c
  where c.due_date < (now() at time zone 'Europe/Istanbul')::date and (c.freq = 'daily' or c.n > 1 or demo_feed.pct('n' || c.id) >= 25);

insert into public.tm_history(org_id, item_id, actor_id, field, old_value, new_value, at)
  select org_id, id, case when not missed then assignee_id end, case when missed then 'resolution' else 'status' end, status, case when missed then 'skipped' else 'DONE' end, case when missed then done_at + interval '14 hours' else done_at end from past;
update public.tm_checklist l set done = true from past p where l.item_id = p.id and not p.missed and not l.done;
update public.tm_items i set assignee_id = p.assignee_id, status = 'ARCHIVED', resolution = case when p.missed then 'skipped' else 'done' end, resolved_at = case when p.missed then p.done_at + interval '14 hours' else p.done_at end,
    archived_at = x.shut, status_changed_at = x.shut, updated_at = x.shut
  from past p, lateral (select (p.due_date + case when p.missed then 1 else 0 end + time '23:05') at time zone 'Europe/Istanbul' as shut) x where i.id = p.id;
update public.tm_items i set assignee_id = r.assignee_id from public.tm_recurrences r
  where r.id = i.recurrence_id and i.org_id = pg_temp.org() and i.source in ('holding', 'demo', 'recurrence') and i.assignee_id is null and i.resolved_at is null and i.archived_at is null;

-- ───── 2. Cards of the sites and of purchasing ─────
-- Work that was due more than three weeks ago was mostly finished a few days late; one in eight is still open. What is newer stays open with its owner.
create temp table finished on commit drop as
  select i.id, i.org_id, i.status, (i.due_date + 1 + demo_feed.pct('d' || i.id) % 9 + time '09:10' + make_interval(mins => demo_feed.pct('m' || i.id) * 5)) at time zone 'Europe/Istanbul' as done_at,
      pg_temp.doer(s.key, p.job_no, i.type_code, i.title, i.id, i.due_date) as who
    from public.tm_items i join public.tm_spaces s on s.id = i.space_id left join public.projects p on p.id = s.project_id
    where i.org_id = pg_temp.org() and i.source in ('holding', 'demo', 'recurrence') and i.assignee_id is null and i.resolved_at is null and i.archived_at is null and i.recurrence_id is null and i.type_code <> 'EPC'
      and i.status in ('TODO', 'IN_PROGRESS', 'ON_HOLD') and i.due_date < (now() at time zone 'Europe/Istanbul')::date - 21 and demo_feed.pct(i.id::text) >= 12;
insert into public.tm_history(org_id, item_id, actor_id, field, old_value, new_value, at) select org_id, id, who, 'status', status, 'DONE', done_at from finished;
update public.tm_checklist l set done = true from finished f where l.item_id = f.id and not l.done;
update public.tm_items i set assignee_id = f.who, status = 'DONE', resolution = 'done', resolved_at = f.done_at, status_changed_at = f.done_at, updated_at = f.done_at from finished f where i.id = f.id;

-- A card in approval belongs to the person who sent it. Finished packages without a closing day get one.
update public.tm_items i set assignee_id = coalesce(i.sent_by, pg_temp.doer(s.key, p.job_no, i.type_code, i.title, i.id, now())),
    resolved_at = case when i.status = 'DONE' then i.status_changed_at end, resolution = case when i.status = 'DONE' then 'done' else i.resolution end
  from public.tm_spaces s left join public.projects p on p.id = s.project_id
  where s.id = i.space_id and i.org_id = pg_temp.org() and i.source in ('holding', 'demo', 'recurrence') and i.assignee_id is null and i.resolved_at is null and i.archived_at is null;
commit;

/* To take it back:
begin;
set local session_replication_role = replica;
update public.tm_recurrences r set assignee_id = (b.was->>'assignee_id')::uuid, replace_old = (b.was->>'replace_old')::boolean from demo_feed.card_backup b where b.kind = 'rule' and b.id = r.id;
update public.tm_items i set assignee_id = w.assignee_id, status = w.status, resolution = w.resolution, resolved_at = w.resolved_at, status_changed_at = w.status_changed_at, archived_at = w.archived_at, updated_at = w.updated_at
  from demo_feed.card_backup b, lateral jsonb_populate_record(null::public.tm_items, b.was) w where b.kind = 'card' and b.id = i.id;
commit;
*/
