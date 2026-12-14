-- Demo names: İmece Holding, projects named by type. Run after the other holding seeds. Idempotent.
begin;
update projects p set name = v.n from (values ('10001','Karma Kullanım Projesi'),('10002','Rafineri Genişletme'),('20001','Bahçe Konutları'),('20002','840 MW Doğalgaz Santrali'),('20003','62 km Otoyol'),('20004','Alışveriş Merkezi (Kazan)'),('20005','Nehir Köprüsü'),('20006','600 Yataklı Hastane'),('20007','Konut ve Ofis Kulesi'),('20008','450 MW Enerji Santrali'),('20009','Viyadük ve Kavşak'),('20010','Alışveriş Merkezi (Erbil)'),('20011','1200 Daireli Sosyal Konut'),('20012','Lojistik Merkezi')) v(j,n) where p.job_no = v.j;
update lg_project l set name = p.name from projects p where l.name in ('İmece proje '||p.job_no||' (demo)', 'Ankatepe proje '||p.job_no||' (demo)');
update organizations set name = 'İmece Holding' where name in ('My organisation', 'Ankatepe Holding (demo)');
update org_units set name = case when name like 'Ankatepe Holding%' then 'İmece Holding · İstanbul' else replace(name,'Ankatepe','İmece') end where name like '%Ankatepe%';
update crm_tenders set title = replace(title,'Ankatepe','İmece') where title like '%Ankatepe%';
update pr_settings set employer_name = replace(employer_name,'Ankatepe','İmece') where employer_name like '%Ankatepe%';
update documents_register set originator = replace(originator,'Ankatepe','İmece') where originator like '%Ankatepe%';
update logistics_costs set issued_to = replace(issued_to,'Ankatepe','İmece') where issued_to like '%Ankatepe%';
update customs set importer = replace(importer,'Ankatepe','İmece') where importer like '%Ankatepe%';
update eq_assets set yard = replace(yard,'Ankatepe','İmece') where yard like '%Ankatepe%';
-- Short titles: the whole database is a demo, so the "(demo)" suffix is dropped from names and titles.
do $$
declare r record;
begin
  for r in select col.table_name t, col.column_name c from information_schema.columns col join information_schema.tables tb using (table_schema, table_name)
    where col.table_schema='public' and tb.table_type='BASE TABLE' and col.data_type in ('text','character varying') and col.is_generated='NEVER'
      and col.column_name ~ '(^|_)(name|title|subject)(_|$)' loop
    execute format('update public.%I set %I = btrim(regexp_replace(%I, %L, '''', ''gi'')) where %I ~* %L', r.t, r.c, r.c, '\s*\((örnek )?demo[^)]*\)', r.c, '\((örnek )?demo[^)]*\)');
  end loop;
end $$;
-- Issued invoices and posted journals are frozen by guard triggers: descriptions only, guards back on in the same transaction.
alter table acc_sales_invoices disable trigger acc_sales_guard;
alter table acc_journals disable trigger acc_journal_guard;
update acc_sales_invoices set description = btrim(regexp_replace(replace(description,'Ankatepe','İmece'), '\s*\((örnek )?demo[^)]*\)', '', 'gi')) where description ~* 'Ankatepe|\((örnek )?demo';
update acc_journals set description = btrim(regexp_replace(replace(description,'Ankatepe','İmece'), '\s*\((örnek )?demo[^)]*\)', '', 'gi')) where description ~* 'Ankatepe|\((örnek )?demo';
alter table acc_sales_invoices enable trigger acc_sales_guard;
alter table acc_journals enable trigger acc_journal_guard;
commit;
