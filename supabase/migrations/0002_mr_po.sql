-- SOPS008XA · Batch 1: first MR and PO tabs

-- Order classification flags (MR and PO)
alter table public.mr add column if not exists cls_area_expediting boolean not null default false;
alter table public.mr add column if not exists cls_expediting boolean not null default false;
alter table public.mr add column if not exists cls_inspection boolean not null default false;
alter table public.mr add column if not exists cls_sds boolean not null default false;
alter table public.mr add column if not exists cls_supplier_quality boolean not null default false;
alter table public.mr add column if not exists budget_item text;           -- budget line item (BLIO); locked once sent for approval
alter table public.po add column if not exists cls_area_expediting boolean not null default false;
alter table public.po add column if not exists cls_expediting boolean not null default false;
alter table public.po add column if not exists cls_inspection boolean not null default false;
alter table public.po add column if not exists cls_sds boolean not null default false;
alter table public.po add column if not exists cls_supplier_quality boolean not null default false;
alter table public.po add column if not exists remarks text;
alter table public.po add column if not exists division text not null default '200';
alter table public.po add column if not exists commodity text not null default 'GEN';
alter table public.po add column if not exists print_template text default 'standard';

-- Extra line fields (line form)
alter table public.mr_lines add column if not exists buyer uuid references auth.users(id);
alter table public.mr_lines add column if not exists manufacturer text;
alter table public.mr_lines add column if not exists system_code text;
alter table public.mr_lines add column if not exists size_info text;
alter table public.mr_lines add column if not exists supplier_part_no text;
alter table public.mr_lines add column if not exists material_info text;
alter table public.po_lines add column if not exists tag_no text;
alter table public.po_lines add column if not exists drawing_no text;
alter table public.po_lines add column if not exists manufacturer text;
alter table public.po_lines add column if not exists supplier_part_no text;
alter table public.po_lines add column if not exists notes text;

-- Line change history (in-revision and cumulative history views)
create table if not exists public.line_history (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      uuid default auth.uid(),
  doc_type   text not null,            -- mr | po
  doc_id     uuid not null,
  line_id    uuid not null,
  rev        int,
  op         text not null,            -- add | edit | delete
  before     jsonb,
  after      jsonb
);
create index if not exists line_history_doc on public.line_history(doc_type, doc_id);

create or replace function public.track_line() returns trigger
language plpgsql security definer set search_path = public as $$
declare dt text := case when tg_table_name = 'mr_lines' then 'mr' else 'po' end;
        did uuid; r int;
begin
  if tg_op = 'DELETE' then
    did := (to_jsonb(old)->>(dt||'_id'))::uuid;
    insert into line_history(doc_type,doc_id,line_id,op,before) values (dt,did,old.id,'delete',to_jsonb(old));
    return old;
  end if;
  did := (to_jsonb(new)->>(dt||'_id'))::uuid;
  if tg_op = 'INSERT' then
    insert into line_history(doc_type,doc_id,line_id,op,after) values (dt,did,new.id,'add',to_jsonb(new));
  else
    insert into line_history(doc_type,doc_id,line_id,op,before,after)
    values (dt,did,new.id, case when new.deleted and not old.deleted then 'delete' else 'edit' end, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end $$;
drop trigger if exists mr_lines_track on public.mr_lines;
create trigger mr_lines_track after insert or update or delete on public.mr_lines for each row execute function public.track_line();
drop trigger if exists po_lines_track on public.po_lines;
create trigger po_lines_track after insert or update or delete on public.po_lines for each row execute function public.track_line();

-- Milestones (MR and PO)
create table if not exists public.milestones (
  id          uuid primary key default gen_random_uuid(),
  doc_type    text not null,           -- mr | po
  doc_id      uuid not null,
  title       text not null,
  notes       text,
  planned_date date,
  actual_date date,
  created_at  timestamptz not null default now()
);
create index if not exists milestones_doc on public.milestones(doc_type, doc_id);

-- Attachments (categorised: general, bid tabulation, wet-signed approval, material approval, invoice and delivery note, contract)
create table if not exists public.attachments (
  id          uuid primary key default gen_random_uuid(),
  doc_type    text not null,
  doc_id      uuid not null,
  category    text not null default 'general',
  file_name   text not null,
  storage_path text not null,
  size_bytes  bigint,
  uploaded_by uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists attachments_doc on public.attachments(doc_type, doc_id);

-- PO revision snapshots
create table if not exists public.po_revisions (
  id        uuid primary key default gen_random_uuid(),
  po_id     uuid not null references public.po(id) on delete cascade,
  rev       int not null,
  snapshot  jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

do $$
declare t text;
begin
  foreach t in array array['line_history','milestones','attachments','po_revisions']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "aktif okur" on public.%I', t);
    execute format('drop policy if exists "aktif yazar" on public.%I', t);
    execute format('drop policy if exists "aktif günceller" on public.%I', t);
    execute format('drop policy if exists "aktif siler" on public.%I', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "aktif siler" on public.%I for delete using (public.is_active())', t);
  end loop;
end $$;

-- Dedicated storage bucket for attachment files
insert into storage.buckets (id, name, public) values ('attachments','attachments', false) on conflict do nothing;
drop policy if exists "ekler: aktif okur" on storage.objects;
drop policy if exists "ekler: aktif yükler" on storage.objects;
drop policy if exists "ekler: aktif siler" on storage.objects;
create policy "ekler: aktif okur"   on storage.objects for select using (bucket_id = 'attachments' and public.is_active());
create policy "ekler: aktif yükler" on storage.objects for insert with check (bucket_id = 'attachments' and public.is_active());
create policy "ekler: aktif siler"  on storage.objects for delete using (bucket_id = 'attachments' and public.is_active());
