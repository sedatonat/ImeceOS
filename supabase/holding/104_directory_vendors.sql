-- 104: the demo vendors of the demo company become firms of the TradeArtery directory (Sedat's decision, 2026-12-28).
-- Runs after a sync with TradeArtery. The firms are chosen by rule from the vendor list; their names are not written in this public file.
-- A demo vendor keeps its id, so its orders, quotes and invoices stay with it; its name is replaced everywhere it is written.
-- Contact person, e-mail and bank account were invented and are emptied. Blacklisted and liquidated demo vendors become merely passive:
-- a real firm must not carry such a statement. The status reason on the card says that the records are fictional.
-- Can be run again: it finds nothing the second time.
begin;
set local statement_timeout = 0;
create temp table _kind(ord int, word text, look text, cat text) on commit drop;
insert into _kind values
  (1, 'yemek|tabldot', 'yemek|catering|gıda', 'GIDA'), (2, 'taşıma', 'nakliy|taşıma|lojistik', 'LOJISTIK'), (3, 'laboratuvar', 'laboratuvar|test|ölçüm', 'BT'), (4, 'atık', 'atık|geri dönüşüm|çevre|temizlik', 'TEMIZLIK'),
  (5, 'vinç', 'vinç|caraskal|kaldırma', 'MAKINE'), (6, 'asansör', 'asansör|yürüyen', 'MAKINE'), (7, 'trafo', 'trafo|transformat|jenerat', 'ELEKTRIK'), (8, 'zayıf akım', 'kamera|yangın alg|zayıf akım|data|otomasyon', 'BT'),
  (9, 'elektrik|volt|kablo', 'kablo|pano|elektrik', 'ELEKTRIK'), (10, 'hvac|haustechnik|iklim', 'klima|havalandırma|ısıtma|soğutma', 'MEKANIK'), (11, 'tesisat|mekanik', 'vana|boru|tesisat|pompa', 'MEKANIK'),
  (12, 'isg', 'iş güvenliği|baret|eldiven|iş elbise', 'GUVENLIK'), (13, 'hırdavat', 'el alet|hırdavat|cıvata', 'HIRDAVAT'), (14, 'akaryakıt', 'yağ|yakıt|petrol|kaynak|gaz', 'KIMYA'),
  (15, 'kalıp', 'kalıp|iskele', 'INSAAT'), (16, 'cephe', 'cephe|doğrama|alüminyum|cam', 'INSAAT'), (17, 'ince iş|ausbau', 'seramik|parke|kapı|boya|alçı', 'INCISLER'), (18, 'yalıtım', 'yalıtım|izolasyon|tuğla|membran', 'INSAAT'),
  (19, 'hafriyat', 'hafriyat|zemin|kazık|geotekstil|iş makine', 'INSAAT'), (20, 'demir|metal|montaj', 'demir|çelik|profil|sac', 'METAL'), (21, 'beton', 'beton|çimento|agrega', 'INSAAT'), (99, '', 'inşaat|yapı', 'INSAAT');

create temp table _pair on commit drop as
  select v.id, v.name was, v.legal_name was_legal, v.country, k.look, k.cat, null::uuid firm, null::text name
  from vendors v join lateral (select * from _kind k where lower(translate(v.name, 'Iİ', 'ıi')) ~ k.word order by k.ord limit 1) k on true
  where v.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and v.source is null and v.status <> 'merged';
create temp table _firm on commit drop as
  select v.*, lower(translate(v.name || ' ' || coalesce(v.materials, ''), 'Iİ', 'ıi')) words from vendors v
  where v.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and v.source = 'tradeartery' and v.status = 'candidate' and v.source_hash is not null
    and v.phone is not null and v.website is not null and length(v.name) between 4 and 45 and v.name !~* '\menka|demo|örnek';
-- The directory has no firm in Iraq and few in Germany: a Turkish exporter takes their place.
do $$ declare p record; f uuid; begin
  for p in select * from _pair order by was loop
    select id into f from _firm x where x.id not in (select firm from _pair where firm is not null)
      and x.country in ('Türkiye', case p.country when 'RU' then 'Russia' when 'DE' then 'Germany' else 'Türkiye' end)
      and (x.words ~ p.look or p.cat = any(x.category_codes))
      order by (x.words ~ p.look) and p.cat = any(x.category_codes) desc, x.country = case p.country when 'RU' then 'Russia' when 'DE' then 'Germany' else 'Türkiye' end desc, x.words ~ p.look desc, md5(x.source_id) limit 1;
    if f is null then raise exception 'No firm of the directory for %', p.was; end if;
    update _pair set firm = f, name = (select name from _firm where id = f) where id = p.id;
  end loop;
end $$;

-- The directory's own row makes room for the vendor that takes its identity. A row that is already used somewhere stops the script here.
delete from vendors where id in (select firm from _pair);

set local session_replication_role = replica;
create temp table _swap on commit drop as
  select was_legal a, name b from _pair where was_legal is not null and was_legal <> was union select was, name from _pair;
create function pg_temp.swapped(t text, inside_json boolean) returns text language plpgsql as $$
declare r record; begin
  for r in select a, b from _swap order by length(a) desc, a loop
    if strpos(t, r.a) > 0 then t := replace(t, r.a, case when inside_json then replace(replace(r.b, '\', '\\'), '"', '\"') else r.b end); end if;
  end loop;
  return t;
end $$;
do $$ declare c record; pat text; begin
  select string_agg(regexp_replace(a, '([.()\[\]+*?|^$\\])', '\\\1', 'g'), '|') into pat from _swap;
  for c in select k.table_name t, k.column_name f, k.data_type = 'jsonb' j from information_schema.columns k join information_schema.tables b using (table_schema, table_name)
    where k.table_schema = 'public' and b.table_type = 'BASE TABLE' and k.data_type in ('text', 'jsonb') and k.is_generated = 'NEVER' and k.table_name not in ('vendors', 'audit_log') loop
    if c.j then execute format('update public.%I set %I = pg_temp.swapped(%I::text, true)::jsonb where %I::text ~ $1', c.t, c.f, c.f, c.f) using pat;
    else execute format('update public.%I set %I = pg_temp.swapped(%I, false) where %I ~ $1', c.t, c.f, c.f, c.f) using pat; end if;
  end loop;
end $$;
update vendors v set name = f.name, legal_name = f.legal_name, city = f.city, country = case f.country when 'Russia' then 'RU' when 'Germany' then 'DE' else 'TR' end,
  website = f.website, phone = f.phone, address = f.address, materials = f.materials, brands = f.brands, source = f.source, source_id = f.source_id, source_hash = f.source_hash, source_synced_at = f.source_synced_at,
  contact_name = null, email = null, bank_iban = null, notes = null, tax_no = case when v.tax_no is null or v.tax_no like 'DEMO-%' then v.tax_no else 'DEMO-' || left(md5(v.id::text), 8) end,
  status = case when v.status in ('blacklist', 'disabled') then 'passive' else v.status end, status_reason = 'Demo: kayıtlar kurgusaldır'
from _pair p join _firm f on f.id = p.firm where v.id = p.id;
set local session_replication_role = origin;
commit;
