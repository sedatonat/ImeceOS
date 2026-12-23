-- İmece Holding: categories per department space, and card fields on the recurring work. Needs 0123. Re-runnable: only empty fields are filled.
-- Triggers are skipped (replica mode) so statuses, dates and the history stay as they are.
begin;
set local session_replication_role = replica;

update public.tm_spaces s set categories = v.c
  from (values
    ('PRC', array['Rapor', 'Talep takibi', 'Sipariş takibi', 'Tedarikçi', 'Fiyat ve maliyet', 'Sistem bakımı']),
    ('WH', array['Rapor', 'Giriş ve çıkış', 'Sayım', 'Stok kontrolü', 'Evrak ve arşiv', 'Güvenlik']),
    ('LOG', array['Rapor', 'Yoldaki araçlar', 'Gümrük', 'Taşıyıcı', 'Evrak ve arşiv']),
    ('SCM', array['Rapor', 'Koordinasyon', 'Veri kontrolü', 'Plan', 'Onay takibi']),
    ('QC', array['Muayene', 'Saha turu', 'Eğitim', 'Talimat takibi', 'Uygunsuzluk'])
  ) v(k, c)
 where s.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and (s.key = v.k or s.key like '%-' || v.k) and cardinality(s.categories) = 0;

-- Category by subject: the first pattern that fits, and only if the space has that category.
create or replace function pg_temp.cat(title text, cats text[]) returns text language sql immutable as $$
  select c from (values
    (1, 'gümrük|\mTUP\M', 'Gümrük'), (2, 'sayım', 'Sayım'), (3, 'taşıyıcı', 'Taşıyıcı'), (4, 'eğitim', 'Eğitim'), (5, 'yürüyüş', 'Saha turu'), (6, 'talimat', 'Talimat takibi'),
    (7, 'onay', 'Onay takibi'), (8, 'koordinasyon|mesajlaşma', 'Koordinasyon'), (9, 'takvim|plan', 'Plan'), (10, 'veri|KPI', 'Veri kontrolü'),
    (11, 'tedarikçi|firma', 'Tedarikçi'), (12, 'fiyat|maliyet|ödeme', 'Fiyat ve maliyet'), (13, 'temizli', 'Sistem bakımı'), (14, '\mMR\M|talep', 'Talep takibi'), (15, '\mPO\M|sipariş|teslimat', 'Sipariş takibi'),
    (16, 'arşiv|evrak|MSDS|irsaliye|form', 'Evrak ve arşiv'), (17, 'yangın|sıcaklık|kimyasal|KKD', 'Güvenlik'), (18, 'stok|surplus|yaşlandırma|yavaş|kullanma', 'Stok kontrolü'),
    (19, 'rapor', 'Rapor'), (20, 'transfer|giriş|çıkış|zimmet|konteyner|sipariş', 'Giriş ve çıkış')
  ) x(n, p, c) where title ~* p and c = any(cats) order by n limit 1 $$;

with n as (
  select r.id, 'R-' || lpad(row_number() over (order by s.key, r.created_at, r.id)::text, 3, '0') code, pg_temp.cat(r.title, s.categories) cat
    from public.tm_recurrences r join public.tm_spaces s on s.id = r.space_id where r.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2')
update public.tm_recurrences r set
    routine_code = coalesce(r.routine_code, n.code), category = coalesce(r.category, n.cat),
    time_class = coalesce(r.time_class, case r.freq when 'daily' then 'B' when 'nightly' then 'B' when 'weekly' then 'D' when 'biweekly' then 'D' else 'E' end),
    complexity = coalesce(r.complexity, case r.freq when 'daily' then 'D' when 'weekly' then 'C' else 'B' end),
    impact = coalesce(r.impact, case when r.title ~* 'gümrük|minimum|ödeme|teslimat|yangın|kimyasal|İSG' then 'A' when r.title ~* 'rapor|sayım|\mMR\M|\mPO\M' then 'B' else 'C' end)
  from n where n.id = r.id;

update public.tm_items i set
    routine_code = coalesce(i.routine_code, r.routine_code), category = coalesce(i.category, r.category), time_class = coalesce(i.time_class, r.time_class),
    complexity = coalesce(i.complexity, r.complexity), impact = coalesce(i.impact, r.impact)
  from public.tm_recurrences r where r.id = i.recurrence_id and r.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2';

-- Cards opened by hand or by the demo loaders in the department spaces.
update public.tm_items i set category = pg_temp.cat(i.title, s.categories)
  from public.tm_spaces s where s.id = i.space_id and s.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and i.category is null and pg_temp.cat(i.title, s.categories) is not null;
commit;
