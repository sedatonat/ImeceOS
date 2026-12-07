-- SOPS008XA · M1: SCM mail arşivinden çıkan fikirler — KPI motoru (sözlük, dondurma, itiraz), geri bildirim ve yol haritası, tedarikçi mükerrer birleştirme
create table if not exists public.kpi_definitions (
  code text primary key, name text not null, family text not null default 'Satın alma', formula text not null, source text not null,
  weighting text not null default 'both', overlap_note text, target_pct numeric(5,2), weight numeric(5,2) not null default 1, version int not null default 1,
  active boolean not null default true, notes text, updated_at timestamptz not null default now()
);
create table if not exists public.kpi_definition_history (
  id uuid primary key default gen_random_uuid(), code text not null references public.kpi_definitions(code) on delete cascade,
  version int not null, formula text not null, changed_by uuid default auth.uid(), changed_at timestamptz not null default now(), reason text
);
create table if not exists public.kpi_snapshots (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade, period text not null,
  kpi_code text not null, version int not null, num_count numeric not null default 0, den_count numeric not null default 0,
  num_amount numeric not null default 0, den_amount numeric not null default 0, detail jsonb, frozen_by uuid default auth.uid(), frozen_at timestamptz not null default now(),
  unique (project_id, period, kpi_code)
);
create table if not exists public.kpi_notes (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id) on delete cascade, period text not null, kpi_code text not null,
  ref_type text not null, ref_id uuid, ref_label text, kind text not null default 'explanation', reason_code text, body text not null,
  status text not null default 'open', decided_by uuid, decided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(), ticket_no serial, module text not null, kind text not null default 'idea', title text not null, body text,
  page_url text, status text not null default 'new', priority text not null default 'normal', release_version text, release_note text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.feedback_votes (feedback_id uuid not null references public.feedback(id) on delete cascade, user_id uuid not null default auth.uid(), created_at timestamptz not null default now(), primary key (feedback_id, user_id));
create table if not exists public.feedback_comments (id uuid primary key default gen_random_uuid(), feedback_id uuid not null references public.feedback(id) on delete cascade, body text not null, created_by uuid default auth.uid(), created_at timestamptz not null default now());
alter table public.vendors add column if not exists status_reason text, add column if not exists status_date date, add column if not exists merged_into uuid references public.vendors(id);
create table if not exists public.vendor_merges (
  id uuid primary key default gen_random_uuid(), from_id uuid not null references public.vendors(id), to_id uuid not null references public.vendors(id),
  reason text not null, status text not null default 'requested', requested_by uuid default auth.uid(), requested_at timestamptz not null default now(),
  decided_by uuid, decided_at timestamptz, moved jsonb
);

do $$ declare t text; begin
  foreach t in array array['kpi_definitions','kpi_definition_history','kpi_snapshots','kpi_notes','feedback','feedback_votes','feedback_comments','vendor_merges'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "aktif okur" on public.%I', t);
    execute format('drop policy if exists "aktif yazar" on public.%I', t);
    execute format('drop policy if exists "aktif günceller" on public.%I', t);
    execute format('drop policy if exists "aktif siler" on public.%I', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "aktif siler" on public.%I for delete using (public.is_active())', t);
  end loop; end $$;

insert into public.kpi_definitions(code, name, family, formula, source, weighting, overlap_note, target_pct, weight) values
 ('COMP','Rekabetçi alım','Satın alma','Rekabetçi RFQ veya e-ihale ile verilen onaylı siparişler / tüm onaylı siparişler. Tek teklifçi kalsa bile rekabetçi RFQ yapıldıysa sayılır.','po.bidding_type ∈ {competitive, e_auction}','both','TRACE ile çakışır: elle ihale her ikisinde de düşürür (çift ceza uyarısı).',80,2),
 ('TRACE','İzlenebilirlik','Satın alma','1 − (saha grubunun kendi girişimi veya RFQ''suz tek kaynak siparişler / tüm onaylı siparişler).','po.bidding_type, po.rfq_id','both','COMP ile çakışır.',90,1),
 ('RFQS','RFQ başarısı','Satın alma','RFQ''ya bağlı onaylı siparişlerde: en az 3 tedarikçi davet edildi, en az 2 teklif geldi ve tüm teklifçilerde teknik değerlendirme dolu.','rfq_vendors (davet, teklif, tech_result)','both',null,75,2),
 ('TBE','Teknik değerlendirme kullanımı','Satın alma','Teklif veren tedarikçilerden teknik değerlendirmesi girilmiş olanlar / teklif veren tedarikçiler.','rfq_vendors.tech_result','count',null,95,1),
 ('ERPONLY','Yalnızca sistemden alım','Finans','Siparişe bağlı faturalar / tüm faturalar. Siparişsiz fatura = satın almayı atlayan doğrudan ödeme.','invoices.po_id','both',null,98,1),
 ('IMPOSED','Dayatılmış onay (ters)','Finans','1 − (fatura tarihinden sonra onaylanan siparişler / faturası olan siparişler). Bölgesel varyant: ödeme tarihi sipariş onayından önce.','invoices.invoice_date, po_approvals.decided_at','both',null,95,2),
 ('WHS','Ambar girişi (ödenen–gelen)','Ambar','Malzeme siparişlerinde: ambara giren tutar / faturası onaylanmış veya ödenmiş tutar. Hizmet satırları hariç.','v_match (received_qty × fiyat) ve invoice_lines','amount','SO hakedişi ayrı ölçülür (SOREC).',90,2),
 ('BA','Çerçeve anlaşma kapsamı','Satın alma','Çerçeve anlaşma çekişi olan onaylı siparişler / tüm onaylı siparişler.','po.bidding_type = framework veya blanket_id','both',null,30,1),
 ('SOREC','Hizmet kabul ilerlemesi','Saha','Hizmet/taşeron sözleşmelerinde son onaylı hakediş kümülatif tutarı / sözleşme tutarı. Elle yüzde girilmez; hakediş metrajından gelir.','hakedis_lines','amount',null,null,1),
 ('URG','Acil talep oranı (ters)','Planlama','1 − (acil/kritik talepler / tüm talepler). Proje sonundaki plansız alımları görünür kılar.','mr.urgency','count',null,90,1)
on conflict (code) do nothing;
