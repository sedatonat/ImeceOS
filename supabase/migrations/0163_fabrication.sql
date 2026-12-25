-- Fabrication and erection: every steel, precast and pipe piece with the step it waits for, what is on a truck, and whether the crane can be called.
-- Drawings, welds, cranes and gate records are read from where they already stand. Two more gaps are closed here: who still works from an old revision
-- of a drawing, and the register of scaffolds and other temporary works with the tag that anybody on site can scan.

-- ───────────── Module, permissions, department profile ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values ('fabrication', 'Fabrication and erection', 'İmalat ve montaj', false) on conflict do nothing;
insert into public.org_modules(org_id, module) select id, 'fabrication' from public.organizations on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('fabrication.records.view', 'fabrication', 'Fabrication: see pieces, loads and erection zones', 'İmalat: parçaları, sevkleri ve montaj bölgelerini gör'),
  ('fabrication.plan.change', 'fabrication', 'Fabrication: enter work, pieces and erection zones', 'İmalat: iş, parça ve montaj bölgesi gir'),
  ('fabrication.steps.change', 'fabrication', 'Fabrication: move pieces to the next step', 'İmalat: parçayı sıradaki adıma geçir'),
  ('fabrication.checks.change', 'fabrication', 'Fabrication: inspect pieces, release a correction', 'İmalat: parçayı kontrol et, düzeltmeyi kapat'),
  ('fabrication.loads.change', 'fabrication', 'Fabrication: send and receive loads', 'İmalat: sevkiyatı gönder ve teslim al'),
  ('hse.scaffolds.change', 'hse', 'Scaffolds and temporary works: enter, hand over, check', 'İskele ve geçici yapılar: gir, teslim et, kontrol et')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$perform core_module_profile(p_org, 'financing', 'financing_staff', 'Finansman', '{}');$a$; begin
  if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
  if position('fabrication_staff' in d) = 0 then execute replace(d, a, a || $b$
  perform core_module_profile(p_org, 'fabrication', 'fabrication_staff', 'İmalat ve montaj', array['fabrication.records.view']);$b$); end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, 'hse.scaffolds.change' from public.access_profiles a where a.code = 'standard' or a.is_system and a.code = 'org_admin' on conflict do nothing;

-- ───────────── Tables ─────────────
-- Work given to one shop: one kind of piece, one maker, one last day.
create table public.fb_lots (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  number     text not null,                                                                         -- given by the program
  title      text not null check (btrim(title) <> '' and length(title) <= 160),
  kind       text not null check (kind in ('steel', 'precast', 'spool')),
  has_cut    boolean not null default true,                                                         -- a precast piece is cast, not cut
  has_coat   boolean not null default true,                                                         -- painted or galvanised after the inspection
  vendor_id  uuid references public.vendors(id) on delete set null,                                 -- empty = our own shop
  po_id      uuid references public.po(id) on delete set null,
  due_on     date,                                                                                  -- the last piece leaves the shop
  note       text check (length(note) <= 1000),
  closed_on  date,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, number)
);
-- A part of the structure that one crane sets in one go.
create table public.fb_zones (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  name        text not null check (btrim(name) <> '' and length(name) <= 120),
  crane_on    date,                                                                                 -- the day the crane is called for
  per_day     numeric(6,1) check (per_day > 0 and per_day <= 1000),                                 -- pieces a crew sets in a day
  crane_id    uuid references public.eq_assets(id) on delete set null,                              -- its day rate is what a day of waiting costs
  activity_id uuid references public.pl_activities(id) on delete set null,
  location_id uuid references public.site_locations(id) on delete set null,
  note        text check (length(note) <= 1000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (project_id, name)
);
create table public.fb_loads (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  number     text not null,
  planned_on date,
  plate      text check (length(plate) <= 40),
  driver     text check (length(driver) <= 120),
  truck_id   uuid references public.truck_orders(id) on delete set null,                            -- the request at the gate: its hours are read from there
  sent_on    date,
  arrived_on date,
  note       text check (length(note) <= 1000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, number),
  check (arrived_on is null or sent_on is not null)
);
-- One row for one physical piece. "stage" is the last step that is done; what it waits for follows from it.
create table public.fb_pieces (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  lot_id      uuid not null references public.fb_lots(id) on delete cascade,
  zone_id     uuid references public.fb_zones(id) on delete set null,
  load_id     uuid references public.fb_loads(id) on delete set null,
  mark        text not null check (btrim(mark) <> '' and length(mark) <= 60),
  seq         int,                                                                                  -- its place in the order of erection
  name        text check (length(name) <= 160),                                                     -- column, girder, spool
  size        text check (length(size) <= 120),
  weight_kg   numeric(12,2) check (weight_kg >= 0),
  document_id uuid references public.dc_documents(id) on delete set null,
  made_rev_id uuid references public.dc_revisions(id) on delete set null,                           -- the revision that was valid when the work began
  line        text check (length(line) <= 80),                                                      -- its line or seam group in the weld log
  stage       text not null default 'todo' check (stage in ('todo', 'cut', 'made', 'checked', 'coated', 'sent', 'site', 'set')),
  stage_on    date,
  fix         text check (length(fix) <= 500),                                                      -- what has to be corrected; the piece does not move until then
  fix_on      date,
  fix_by      uuid references auth.users(id) on delete set null,
  note        text check (length(note) <= 500),
  token       text not null unique default encode(gen_random_bytes(9), 'hex'),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (project_id, mark)
);
create index fb_pieces_stage on public.fb_pieces(project_id, stage);
create table public.fb_moves (
  id       uuid primary key default gen_random_uuid(),
  org_id   uuid not null default public.current_org() references public.organizations(id),
  piece_id uuid not null references public.fb_pieces(id) on delete cascade,
  step     text not null check (step in ('todo', 'cut', 'made', 'checked', 'coated', 'sent', 'site', 'set', 'back', 'fix', 'fixed', 'rev', 'missing')),
  on_day   date not null,
  load_id  uuid references public.fb_loads(id) on delete set null,
  note     text,
  by_user  uuid default auth.uid() references auth.users(id) on delete set null,
  at       timestamptz not null default clock_timestamp()
);
create index fb_moves_day on public.fb_moves(org_id, step, on_day);
-- The designer looks at a changed drawing as well, so the person with the drawing list may read too. Pieces, loads and moves are written through functions only.
select public.core_setup_table(t, '(select public.has_perm(public.current_org(), ''fabrication.records.view'')) or (select public.has_perm(public.current_org(), ''design.plan.change''))', w)
  from (values ('fb_lots', 'fabrication.plan.change'), ('fb_zones', 'fabrication.plan.change'), ('fb_loads', null), ('fb_pieces', null), ('fb_moves', null)) v(t, w);

create or replace function public.fb__may(p_key text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare o uuid := current_org();
begin
  if not is_active() or core_is_external() or not has_perm(o, p_key) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  return o;
end $$;
create or replace function public.fb__number(p_org uuid, p_project uuid, p_kind text) returns text language sql security definer set search_path = public as $$
  select p_kind || '-' || p.job_no || '-' || lpad(next_doc_no(p_org, 'fb-' || p_kind || '-' || p.id)::text, 3, '0') from projects p where p.id = p_project and p.org_id = p_org $$;
create or replace function public.fb_lot_number() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.number := coalesce(fb__number(new.org_id, new.project_id, 'IM'), new.number); if new.kind = 'precast' then new.has_cut := false; end if;
  else
    new.number := old.number;
    if exists (select 1 from fb_pieces p where p.lot_id = old.id) then
      if new.project_id <> old.project_id then raise exception 'This job has pieces: its project cannot be changed.'; end if;
      if (new.kind, new.has_cut, new.has_coat) is distinct from (old.kind, old.has_cut, old.has_coat) and exists (select 1 from fb_pieces p where p.lot_id = old.id and p.stage <> 'todo') then raise exception 'Work on the pieces has started: the kind and the steps cannot be changed.'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger bb_number before insert or update on public.fb_lots for each row execute function public.fb_lot_number();
create or replace function public.fb_lot_keep() returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and exists (select 1 from fb_pieces p where p.lot_id = old.id and p.stage <> 'todo') then raise exception 'Work on its pieces has begun, so the job stays in the list. Close it instead.'; end if;
  return old;
end $$;
create trigger bb_keep before delete on public.fb_lots for each row execute function public.fb_lot_keep();
create or replace function public.fb_zone_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.project_id <> old.project_id and exists (select 1 from fb_pieces p where p.zone_id = old.id) then raise exception 'This zone has pieces: its project cannot be changed.'; end if;
  return new;
end $$;
create trigger bb_guard before update on public.fb_zones for each row execute function public.fb_zone_guard();

-- ───────────── Steps ─────────────
create or replace function public.fb_path(p_cut boolean, p_coat boolean) returns text[] language sql immutable parallel safe as $$
  select array_remove(array['todo', case when p_cut then 'cut' end, 'made', 'checked', case when p_coat then 'coated' end, 'sent', 'site', 'set'], null) $$;
-- The last step inside the shop: from here a piece can go on a truck.
create or replace function public.fb_ready(p_coat boolean) returns text language sql immutable parallel safe as $$ select case when p_coat then 'coated' else 'checked' end $$;
-- The revision a drawing is built from: the newest one that is released for work.
create or replace function public.fb__rev(p_doc uuid) returns uuid language sql stable security definer set search_path = public as $$
  select x.id from dc_revisions x where x.document_id = p_doc and en_rev_stage(x.purpose, x.doc_status, x.review_code, x.review_status, x.placeholder) = 3 order by x.created_at desc limit 1 $$;

-- p: { to, on, note }. Without "to" each piece goes to its own next step. One piece that may not move stops all of them, so that nothing is half done.
create or replace function public.fb_step(p_ids uuid[], p jsonb default '{}') returns int language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); d date := coalesce(nullif(p->>'on', '')::date, core_today()); steps boolean; checks boolean; r record; path text[]; i int; j int; k int; t text; rev uuid; n int := 0;
begin
  if not is_active() or core_is_external() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  steps := has_perm(org, 'fabrication.steps.change'); checks := has_perm(org, 'fabrication.checks.change');
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Choose at least one piece.'; end if;
  for r in select x.*, l.has_cut, l.has_coat from fb_pieces x join fb_lots l on l.id = x.lot_id where x.id = any(p_ids) and x.org_id = org order by x.mark for update of x loop
    if r.fix is not null then raise exception 'Piece % waits for a correction. Release that first.', r.mark; end if;
    path := fb_path(r.has_cut, r.has_coat); i := array_position(path, r.stage); t := coalesce(nullif(p->>'to', ''), path[i + 1]);
    if t is null then raise exception 'Piece % is erected already.', r.mark; end if;
    j := array_position(path, t); k := array_position(path, 'checked');
    if j is null then raise exception 'This step does not apply to piece %.', r.mark; end if;
    if j <= i then raise exception 'Piece % has passed this step already.', r.mark; end if;
    if t = 'sent' then raise exception 'Pieces leave the shop on a truck: put them on a load.'; end if;
    if not (case when t = 'checked' then checks else steps end) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
    if i < k and j > k then raise exception 'Piece % has not been inspected yet.', r.mark; end if;
    if t = 'site' and r.stage <> fb_ready(r.has_coat) then raise exception 'Piece % is not finished in the shop yet.', r.mark; end if;
    if t = 'site' and r.load_id is not null then raise exception 'Piece % is on a load: enter the arrival of the load.', r.mark; end if;
    if t = 'set' and r.stage <> 'site' then raise exception 'Piece % is not on site yet.', r.mark; end if;
    rev := r.made_rev_id;
    if r.stage = 'todo' and r.document_id is not null then
      rev := fb__rev(r.document_id);
      if rev is null then raise exception 'The drawing of piece % is not released for work yet.', r.mark; end if;
    end if;
    update fb_pieces set stage = t, stage_on = d, made_rev_id = rev, updated_by = auth.uid(), updated_at = now() where id = r.id;
    insert into fb_moves(org_id, piece_id, step, on_day, note) values (org, r.id, t, d, nullif(btrim(p->>'note'), ''));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Record not found'; end if;
  return n;
end $$;
-- One step back, when a step was entered by mistake.
create or replace function public.fb_back(p_ids uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); r record; path text[]; t text; n int := 0;
begin
  if not is_active() or core_is_external() then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  for r in select x.*, l.has_cut, l.has_coat from fb_pieces x join fb_lots l on l.id = x.lot_id where x.id = any(p_ids) and x.org_id = org order by x.mark for update of x loop
    if not has_perm(org, case when r.stage = 'checked' then 'fabrication.checks.change' else 'fabrication.steps.change' end) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
    if r.stage = 'todo' then raise exception 'Work on piece % has not begun.', r.mark; end if;
    if r.stage = 'sent' or r.stage in ('checked', 'coated', 'site') and r.load_id is not null then raise exception 'Piece % is on a load: change it there.', r.mark; end if;
    path := fb_path(r.has_cut, r.has_coat); t := path[array_position(path, r.stage) - 1];
    if r.stage = 'site' then t := fb_ready(r.has_coat); end if;
    update fb_pieces set stage = t, stage_on = coalesce((select m.on_day from fb_moves m where m.piece_id = r.id and m.step = t order by m.at desc limit 1), case when t = 'todo' then null else r.stage_on end),
      made_rev_id = case when t = 'todo' then null else made_rev_id end, updated_by = auth.uid(), updated_at = now() where id = r.id;
    insert into fb_moves(org_id, piece_id, step, on_day, note) values (org, r.id, 'back', core_today(), t);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Record not found'; end if;
  return n;
end $$;
-- Anybody who works with the pieces may stop one; only the inspector lets it go on.
create or replace function public.fb_fix(p_ids uuid[], p_what text) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := current_org(); r record; n int := 0;
begin
  if not is_active() or core_is_external() or not (has_perm(org, 'fabrication.steps.change') or has_perm(org, 'fabrication.checks.change') or has_perm(org, 'fabrication.loads.change')) then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if coalesce(btrim(p_what), '') = '' then raise exception 'Write what has to be corrected.'; end if;
  for r in select x.*, b.sent_on from fb_pieces x left join fb_loads b on b.id = x.load_id where x.id = any(p_ids) and x.org_id = org for update of x loop
    if r.stage = 'set' then raise exception 'Piece % is erected already.', r.mark; end if;
    update fb_pieces set fix = btrim(p_what), fix_on = core_today(), fix_by = auth.uid(), load_id = case when r.sent_on is null then null else load_id end, updated_by = auth.uid(), updated_at = now() where id = r.id;
    insert into fb_moves(org_id, piece_id, step, on_day, load_id, note) values (org, r.id, 'fix', core_today(), r.load_id, btrim(p_what));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Record not found'; end if;
  return n;
end $$;
-- p_rev: the correction brought the piece to the revision that is valid now.
create or replace function public.fb_fixed(p_ids uuid[], p_note text, p_rev boolean default false) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.checks.change'); r record; n int := 0;
begin
  for r in select x.* from fb_pieces x where x.id = any(p_ids) and x.org_id = org and x.fix is not null for update loop
    update fb_pieces set fix = null, fix_on = null, fix_by = null, made_rev_id = case when p_rev and stage <> 'todo' and document_id is not null then coalesce(fb__rev(document_id), made_rev_id) else made_rev_id end, updated_by = auth.uid(), updated_at = now() where id = r.id;
    insert into fb_moves(org_id, piece_id, step, on_day, load_id, note) values (org, r.id, 'fixed', core_today(), r.load_id, nullif(btrim(p_note), ''));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'No correction is open here.'; end if;
  return n;
end $$;
-- The change of the drawing does not touch these pieces: they count as made to the valid revision, with the reason beside it.
create or replace function public.fb_rev_fits(p_ids uuid[], p_note text) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.plan.change'); r record; v_rev uuid; n int := 0;
begin
  if coalesce(btrim(p_note), '') = '' then raise exception 'Write why the change does not touch the piece.'; end if;
  for r in select x.* from fb_pieces x where x.id = any(p_ids) and x.org_id = org and x.stage <> 'todo' and x.document_id is not null for update loop
    v_rev := fb__rev(r.document_id); continue when v_rev is null or v_rev = r.made_rev_id;
    update fb_pieces set made_rev_id = v_rev, updated_by = auth.uid(), updated_at = now() where id = r.id;
    insert into fb_moves(org_id, piece_id, step, on_day, note) values (org, r.id, 'rev', core_today(), (select x.rev from dc_revisions x where x.id = v_rev) || ' · ' || btrim(p_note));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'These pieces follow the valid revision already.'; end if;
  return n;
end $$;

-- ───────────── Entering pieces ─────────────
-- Rows of a parts list: mark, qty, name, size, weight, seq, zone, drawing, line, note. A quantity above one makes one piece each (K-12/1, K-12/2 …).
-- A mark that stands in this work already is brought up to date; what is empty in the row stays as it is.
create or replace function public.fb_pieces_save(p_lot uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.plan.change'); l fb_lots; r jsonb; x fb_pieces; v_mark text; v_qty int; m text; t text; z uuid; d uuid; i int; n int := 0; added int := 0; changed int := 0; zones int := 0;
begin
  select * into l from fb_lots where id = p_lot and org_id = org;
  if l.id is null then raise exception 'Record not found'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Write at least one piece.'; end if;
  if jsonb_array_length(p_rows) > 3000 then raise exception 'At most 3,000 rows at a time.'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    n := n + 1; v_mark := btrim(coalesce(r->>'mark', '')); v_qty := coalesce(nullif(r->>'qty', '')::numeric, 1)::int; z := null; d := null;
    if v_mark = '' then raise exception 'Row %: the mark of the piece is missing.', n; end if;
    if v_qty not between 1 and 200 then raise exception 'Row %: the number of pieces has to be between 1 and 200.', n; end if;
    t := nullif(btrim(r->>'zone'), '');
    if t is not null then
      select f.id into z from fb_zones f where f.project_id = l.project_id and lower(f.name) = lower(t);
      if z is null then insert into fb_zones(org_id, project_id, name) values (org, l.project_id, t) returning id into z; zones := zones + 1; end if;
    end if;
    t := nullif(btrim(r->>'drawing'), '');
    if t is not null then
      select c.id into d from dc_documents c where c.project_id = l.project_id and upper(c.number) = upper(t) limit 1;
      if d is null then raise exception 'Row %: drawing % is not in the register of this project.', n, t; end if;
    end if;
    for i in 1..v_qty loop
      m := case when v_qty = 1 then v_mark else v_mark || '/' || i end; x := null;
      select * into x from fb_pieces f where f.project_id = l.project_id and f.mark = m for update;
      if x.id is null then
        insert into fb_pieces(org_id, project_id, lot_id, zone_id, mark, seq, name, size, weight_kg, document_id, line, note)
          values (org, l.project_id, l.id, z, m, nullif(r->>'seq', '')::int, nullif(btrim(r->>'name'), ''), nullif(btrim(r->>'size'), ''), nullif(r->>'weight', '')::numeric, d, nullif(btrim(r->>'line'), ''), nullif(btrim(r->>'note'), ''));
        added := added + 1;
      elsif x.lot_id <> l.id then raise exception 'Row %: mark % stands in another job already.', n, m;
      else
        update fb_pieces set zone_id = coalesce(z, zone_id), seq = coalesce(nullif(r->>'seq', '')::int, seq), name = coalesce(nullif(btrim(r->>'name'), ''), name), size = coalesce(nullif(btrim(r->>'size'), ''), size),
          weight_kg = coalesce(nullif(r->>'weight', '')::numeric, weight_kg), document_id = coalesce(d, document_id), made_rev_id = case when d is not null and d is distinct from x.document_id and stage <> 'todo' then fb__rev(d) else made_rev_id end,
          line = coalesce(nullif(btrim(r->>'line'), ''), line), note = coalesce(nullif(btrim(r->>'note'), ''), note), updated_by = auth.uid(), updated_at = now() where id = x.id;
        changed := changed + 1;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('added', added, 'changed', changed, 'zones', zones);
end $$;
-- One piece by hand: every box counts, an empty one empties the value.
create or replace function public.fb_piece_save(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.plan.change'); x fb_pieces; z uuid := nullif(p->>'zone_id', '')::uuid; d uuid := nullif(p->>'document_id', '')::uuid;
begin
  select * into x from fb_pieces where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if coalesce(btrim(p->>'mark'), '') = '' then raise exception 'Enter the mark of the piece.'; end if;
  if exists (select 1 from fb_pieces f where f.project_id = x.project_id and f.mark = btrim(p->>'mark') and f.id <> x.id) then raise exception 'This mark stands on another piece of the project.'; end if;
  if z is not null and not exists (select 1 from fb_zones f where f.id = z and f.project_id = x.project_id) or d is not null and not exists (select 1 from dc_documents c where c.id = d and c.project_id = x.project_id) then raise exception 'Record not found'; end if;
  update fb_pieces set mark = btrim(p->>'mark'), zone_id = z, seq = nullif(p->>'seq', '')::int, name = nullif(btrim(p->>'name'), ''), size = nullif(btrim(p->>'size'), ''), weight_kg = nullif(p->>'weight_kg', '')::numeric, document_id = d,
    made_rev_id = case when d is null or stage = 'todo' then null when d is distinct from x.document_id then fb__rev(d) else made_rev_id end, line = nullif(btrim(p->>'line'), ''), note = nullif(btrim(p->>'note'), ''), updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
create or replace function public.fb_piece_drop(p_ids uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.plan.change'); m text; n int;
begin
  select x.mark into m from fb_pieces x where x.id = any(p_ids) and x.org_id = org and x.stage <> 'todo' order by x.mark limit 1;
  if m is not null then raise exception 'Work on piece % has begun, so it stays in the list.', m; end if;
  delete from fb_pieces where id = any(p_ids) and org_id = org; get diagnostics n = row_count;
  if n = 0 then raise exception 'Record not found'; end if;
  return n;
end $$;

-- ───────────── Loads ─────────────
create or replace function public.fb_load_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.loads.change'); b fb_loads; v uuid := nullif(p->>'id', '')::uuid; pr uuid := nullif(p->>'project_id', '')::uuid; tr uuid := nullif(p->>'truck_id', '')::uuid;
begin
  if v is not null then
    select * into b from fb_loads where id = v and org_id = org for update;
    if b.id is null then raise exception 'Record not found'; end if;
    pr := b.project_id;
  elsif not exists (select 1 from projects x where x.id = pr and x.org_id = org) then raise exception 'Choose the project.'; end if;
  if tr is not null and not exists (select 1 from truck_orders o where o.id = tr and o.org_id = org and o.project_id = pr) then raise exception 'Record not found'; end if;
  if v is null then
    insert into fb_loads(org_id, project_id, number, planned_on, plate, driver, truck_id, note)
      values (org, pr, fb__number(org, pr, 'SV'), nullif(p->>'planned_on', '')::date, nullif(btrim(p->>'plate'), ''), nullif(btrim(p->>'driver'), ''), tr, nullif(btrim(p->>'note'), '')) returning id into v;
  else
    update fb_loads set planned_on = nullif(p->>'planned_on', '')::date, plate = nullif(btrim(p->>'plate'), ''), driver = nullif(btrim(p->>'driver'), ''), truck_id = tr, note = nullif(btrim(p->>'note'), ''), updated_by = auth.uid(), updated_at = now() where id = v;
  end if;
  return v;
end $$;
-- Puts finished pieces on a load, or takes them off again while it still stands in the yard.
create or replace function public.fb_load_put(p_load uuid, p_ids uuid[], p_on boolean default true) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.loads.change'); b fb_loads; r record; n int := 0;
begin
  select * into b from fb_loads where id = p_load and org_id = org for update;
  if b.id is null then raise exception 'Record not found'; end if;
  if b.sent_on is not null then raise exception 'This load has left already.'; end if;
  for r in select x.*, l.has_coat, o.number as other from fb_pieces x join fb_lots l on l.id = x.lot_id left join fb_loads o on o.id = x.load_id where x.id = any(p_ids) and x.org_id = org order by x.mark for update of x loop
    if not p_on then update fb_pieces set load_id = null where id = r.id and load_id = b.id; n := n + 1; continue; end if;
    continue when r.load_id = b.id;
    if r.project_id <> b.project_id then raise exception 'Piece % belongs to another project.', r.mark; end if;
    if r.fix is not null then raise exception 'Piece % waits for a correction. Release that first.', r.mark; end if;
    if r.stage <> fb_ready(r.has_coat) then raise exception 'Piece % is not finished in the shop yet.', r.mark; end if;
    if r.load_id is not null then raise exception 'Piece % is on load % already.', r.mark, r.other; end if;
    update fb_pieces set load_id = b.id where id = r.id; n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.fb_load_send(p_load uuid, p_on date default null) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.loads.change'); b fb_loads; d date := coalesce(p_on, core_today()); n int;
begin
  select * into b from fb_loads where id = p_load and org_id = org for update;
  if b.id is null then raise exception 'Record not found'; end if;
  if b.sent_on is not null then raise exception 'This load has left already.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  with u as (update fb_pieces set stage = 'sent', stage_on = d, updated_by = auth.uid(), updated_at = now() where load_id = b.id returning id)
    insert into fb_moves(org_id, piece_id, step, on_day, load_id) select org, u.id, 'sent', d, b.id from u;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'There is nothing on this load yet.'; end if;
  update fb_loads set sent_on = d, updated_by = auth.uid(), updated_at = now() where id = b.id;
  return n;
end $$;
-- p: { on, missing: [piece], damaged: [{ id, what }] }. A piece that was not on the truck goes back to the shop's list and has to be looked for; a damaged one is on site but may not be erected.
create or replace function public.fb_load_arrive(p_load uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.loads.change'); b fb_loads; d date := coalesce(nullif(p->>'on', '')::date, core_today()); r record; w text;
begin
  select * into b from fb_loads where id = p_load and org_id = org for update;
  if b.id is null then raise exception 'Record not found'; end if;
  if b.sent_on is null then raise exception 'This load has not left yet.'; end if;
  if b.arrived_on is not null then raise exception 'The arrival is entered already.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if d < b.sent_on then raise exception 'The arrival is before the day it left.'; end if;
  for r in select x.id, l.has_coat, coalesce(p->'missing', '[]') ? x.id::text as gone, (select nullif(btrim(e->>'what'), '') from jsonb_array_elements(coalesce(p->'damaged', '[]')) e where e->>'id' = x.id::text limit 1) as bad
             from fb_pieces x join fb_lots l on l.id = x.lot_id where x.load_id = b.id for update of x loop
    if r.gone then
      w := 'Not on load ' || b.number;
      update fb_pieces set stage = fb_ready(r.has_coat), stage_on = d, load_id = null, fix = w, fix_on = d, fix_by = auth.uid(), updated_by = auth.uid(), updated_at = now() where id = r.id;
      insert into fb_moves(org_id, piece_id, step, on_day, load_id, note) values (org, r.id, 'missing', d, b.id, w);
    else
      update fb_pieces set stage = 'site', stage_on = d, fix = r.bad, fix_on = case when r.bad is not null then d end, fix_by = case when r.bad is not null then auth.uid() end, updated_by = auth.uid(), updated_at = now() where id = r.id;
      insert into fb_moves(org_id, piece_id, step, on_day, load_id) values (org, r.id, 'site', d, b.id);
      if r.bad is not null then insert into fb_moves(org_id, piece_id, step, on_day, load_id, note) values (org, r.id, 'fix', d, b.id, r.bad); end if;
    end if;
  end loop;
  update fb_loads set arrived_on = d, updated_by = auth.uid(), updated_at = now() where id = b.id;
end $$;
-- One step back for the whole load: the arrival, then the departure, then the load itself.
create or replace function public.fb_load_back(p_load uuid) returns text language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('fabrication.loads.change'); b fb_loads; m text;
begin
  select * into b from fb_loads where id = p_load and org_id = org for update;
  if b.id is null then raise exception 'Record not found'; end if;
  if b.arrived_on is not null then
    select x.mark into m from fb_pieces x where x.load_id = b.id and x.stage = 'set' order by x.mark limit 1;
    if m is not null then raise exception 'Piece % of this load is erected already.', m; end if;
    -- the ones that were not on the truck, unless they went on another one since
    update fb_pieces x set load_id = b.id where x.load_id is null and x.fix = 'Not on load ' || b.number and exists (select 1 from fb_moves v where v.piece_id = x.id and v.step = 'missing' and v.load_id = b.id);
    insert into fb_moves(org_id, piece_id, step, on_day, load_id, note) select org, x.id, 'back', core_today(), b.id, 'sent' from fb_pieces x where x.load_id = b.id;
    update fb_pieces set stage = 'sent', stage_on = b.sent_on, fix = null, fix_on = null, fix_by = null, updated_by = auth.uid(), updated_at = now() where load_id = b.id;
    update fb_loads set arrived_on = null, updated_by = auth.uid(), updated_at = now() where id = b.id;
    return 'arrival';
  elsif b.sent_on is not null then
    insert into fb_moves(org_id, piece_id, step, on_day, load_id, note) select org, x.id, 'back', core_today(), b.id, fb_ready(l.has_coat) from fb_pieces x join fb_lots l on l.id = x.lot_id where x.load_id = b.id;
    update fb_pieces x set stage = fb_ready(l.has_coat), stage_on = coalesce((select v.on_day from fb_moves v where v.piece_id = x.id and v.step = fb_ready(l.has_coat) order by v.at desc limit 1), x.stage_on), updated_by = auth.uid(), updated_at = now() from fb_lots l where l.id = x.lot_id and x.load_id = b.id;
    update fb_loads set sent_on = null, updated_by = auth.uid(), updated_at = now() where id = b.id;
    return 'departure';
  end if;
  update fb_pieces set load_id = null where load_id = b.id;
  delete from fb_loads where id = b.id;
  return 'load';
end $$;

-- ───────────── Reading ─────────────
create view public.v_fb_pieces with (security_invoker = true) as
  select p.*, l.number as lot_number, l.title as lot_title, l.kind, l.has_cut, l.has_coat, l.vendor_id, z.name as zone_name, z.crane_on, d.number as doc_number, d.title as doc_title, m.rev as made_rev,
         v.id as valid_rev_id, v.rev as valid_rev, v.on_day as valid_on, b.number as load_number, b.sent_on, b.arrived_on,
         case when p.stage = 'set' then null else (public.fb_path(l.has_cut, l.has_coat))[array_position(public.fb_path(l.has_cut, l.has_coat), p.stage) + 1] end as next,
         p.stage = public.fb_ready(l.has_coat) as ready,
         coalesce(v.id <> m.id and v.created_at > m.created_at, false) as old
    from public.fb_pieces p join public.fb_lots l on l.id = p.lot_id
    left join public.fb_zones z on z.id = p.zone_id left join public.fb_loads b on b.id = p.load_id
    left join public.dc_documents d on d.id = p.document_id left join public.dc_revisions m on m.id = p.made_rev_id
    left join lateral (select x.id, x.rev, x.created_at, coalesce(x.revision_date, x.created_at::date) as on_day from public.dc_revisions x
                        where x.document_id = p.document_id and public.en_rev_stage(x.purpose, x.doc_status, x.review_code, x.review_status, x.placeholder) = 3 order by x.created_at desc limit 1) v on true;
revoke all on public.v_fb_pieces from anon;
grant select on public.v_fb_pieces to authenticated;

-- Pieces per work and step, with their weight, and how many of them stand still.
create or replace function public.fb_board(p_project uuid default null) returns table(lot_id uuid, stage text, n int, kg numeric, fixes int, olds int, since date) language sql stable security invoker set search_path = public as $$
  with p as materialized (select x.lot_id, x.stage, x.weight_kg, x.fix, x.stage_on, x.document_id, x.made_rev_id from fb_pieces x where p_project is null or x.project_id = p_project),
    v as materialized (select d.document_id, r.id, r.created_at from (select distinct p.document_id from p where p.made_rev_id is not null) d
      cross join lateral (select x.id, x.created_at from dc_revisions x where x.document_id = d.document_id and en_rev_stage(x.purpose, x.doc_status, x.review_code, x.review_status, x.placeholder) = 3 order by x.created_at desc limit 1) r)
  select p.lot_id, p.stage, count(*)::int, coalesce(sum(p.weight_kg), 0), count(p.fix)::int, (count(*) filter (where v.id <> m.id and v.created_at > m.created_at))::int, min(p.stage_on)
    from p left join v on v.document_id = p.document_id left join dc_revisions m on m.id = p.made_rev_id group by 1, 2 $$;
-- How many pieces passed the inspection in the last four weeks: the pace of each shop.
create or replace function public.fb_pace(p_project uuid default null) returns table(lot_id uuid, n int, first_on date) language sql stable security invoker set search_path = public as $$
  select p.lot_id, (count(*) filter (where m.on_day > core_today() - 28))::int, min(m.on_day) from fb_moves m join fb_pieces p on p.id = m.piece_id
   where m.step = 'checked' and (p_project is null or p.project_id = p_project) group by 1 $$;
-- Each erection zone: what is set, what lies on site, and the first piece in the order that is missing. The crane works until it reaches that piece.
-- A piece that is finished in the shop counts as "coated" here, painted or not. owed_on: the last day on which a shop still owes a piece of the zone.
create or replace function public.fb_zone_state(p_project uuid default null) returns table(zone_id uuid, total int, kg numeric, set_n int, set_kg numeric, here_n int, here_kg numeric, road_n int, ready_n int, shop_n int, fix_n int, row_n int, row_kg numeric,
  gap_id uuid, gap_mark text, gap_stage text, gap_fix text, last_set date, owed_on date) language sql stable security invoker set search_path = public as $$
  with p as materialized (
    select x.zone_id, x.id, x.mark, case when x.stage = fb_ready(l.has_coat) then 'coated' else x.stage end as stage, x.fix, x.stage_on, l.due_on, coalesce(x.weight_kg, 0) as kg, x.stage = 'site' and x.fix is null as here, row_number() over (partition by x.zone_id order by x.seq nulls last, x.mark, x.id) as k
      from fb_pieces x join fb_lots l on l.id = x.lot_id where x.zone_id is not null and (p_project is null or x.project_id = p_project)),
    g as materialized (select distinct on (p.zone_id) p.zone_id, p.id, p.mark, p.stage, p.fix, p.k from p where p.stage <> 'set' and not p.here order by p.zone_id, p.k)
  select p.zone_id, count(*)::int, sum(p.kg), (count(*) filter (where p.stage = 'set'))::int, coalesce(sum(p.kg) filter (where p.stage = 'set'), 0), (count(*) filter (where p.here))::int, coalesce(sum(p.kg) filter (where p.here), 0),
         (count(*) filter (where p.stage = 'sent'))::int, (count(*) filter (where p.stage = 'coated'))::int, (count(*) filter (where p.stage in ('todo', 'cut', 'made', 'checked')))::int, count(p.fix)::int,
         (count(*) filter (where p.here and (g.k is null or p.k < g.k)))::int, coalesce(sum(p.kg) filter (where p.here and (g.k is null or p.k < g.k)), 0), g.id, g.mark, g.stage, g.fix, max(p.stage_on) filter (where p.stage = 'set'), max(p.due_on) filter (where p.stage in ('todo', 'cut', 'made', 'checked'))
    from p left join g on g.zone_id = p.zone_id group by p.zone_id, g.id, g.mark, g.stage, g.fix, g.k $$;

-- ───────────── Who still works from an old revision? ─────────────
-- Somebody looked at what the change does: nothing, the ones concerned were told, or it costs money.
create table public.en_rev_checks (
  revision_id uuid primary key references public.dc_revisions(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  document_id uuid not null references public.dc_documents(id) on delete cascade,
  effect      text not null check (effect in ('none', 'told', 'price')),
  note        text check (length(note) <= 1000),
  checked_by  uuid default auth.uid() references auth.users(id) on delete set null,
  checked_on  date not null default public.core_today()
);
select public.core_setup_table('en_rev_checks', null, 'design.plan.change');
create index if not exists po_lines_drawing on public.po_lines(drawing_no) where drawing_no is not null;
create index if not exists mr_lines_drawing on public.mr_lines(drawing_no) where drawing_no is not null;
-- Drawings that were revised lately, and how many still hold, make, order or inspect by an older revision.
create or replace function public.en_impact(p_from date, p_project uuid default null)
returns table(document_id uuid, project_id uuid, number text, title text, discipline text, revision_id uuid, rev text, on_day date, released boolean, before text, prints int, pieces int, waiting int, orders int, requests int, checks int, firms int, works int, effect text, note text, checked_on date)
language sql stable security invoker set search_path = public as $$
  with d as materialized (
    select d.id, d.project_id, d.number, d.title, d.discipline, r.id as rev_id, r.rev, r.created_at, coalesce(r.revision_date, r.created_at::date) as on_day, en_rev_stage(r.purpose, r.doc_status, r.review_code, r.review_status, r.placeholder) = 3 as released, o.rev as before
      from dc_documents d join dc_revisions r on r.id = d.current_rev_id
      cross join lateral (select x.rev from dc_revisions x where x.document_id = d.id and x.created_at < r.created_at and not coalesce(x.placeholder, false) order by x.created_at desc limit 1) o
     where d.status is distinct from 'void' and not coalesce(r.placeholder, false) and r.created_at >= p_from and (p_project is null or d.project_id = p_project)),
    pr as (select t.document_id, sum(t.copies)::int as n from dc_prints t join d on d.id = t.document_id join dc_revisions x on x.id = t.revision_id where t.returned_on is null and x.id <> d.rev_id and x.created_at < d.created_at group by 1),
    pc as (select f.document_id, (count(*) filter (where f.stage <> 'todo' and f.made_rev_id <> d.rev_id))::int as n, (count(*) filter (where f.stage = 'todo'))::int as w from fb_pieces f join d on d.id = f.document_id group by 1),
    od as (select d.id as document_id, count(distinct o.id)::int as n from d join po_lines l on l.drawing_no = d.number join po o on o.id = l.po_id and o.project_id = d.project_id and o.status in ('waiting', 'approved') and o.created_at < d.created_at group by 1),
    rq as (select d.id as document_id, count(distinct q.id)::int as n from d join mr_lines l on l.drawing_no = d.number or l.spec_doc_id = d.id join mr q on q.id = l.mr_id and q.project_id = d.project_id and q.status in ('draft', 'waiting', 'approved') and q.created_at < d.created_at group by 1),
    ck as (select d.id as document_id, count(*)::int as n from d join dc_revisions x on x.document_id = d.id and x.id <> d.rev_id join qc_inspections q on q.dc_revision_id = x.id and q.status not in ('CLOSED', 'CANCELLED') group by 1),
    fm as (select m.document_id, count(distinct c.org_id)::int as n from dc_mail_docs m join d on d.id = m.document_id join dc_revisions x on x.id = m.revision_id and x.created_at < d.created_at join dc_mail_recipients c on c.mail_id = m.mail_id join dc_orgs g on g.id = c.org_id and not g.is_home
            where not exists (select 1 from dc_mail_docs m2 join dc_mail_recipients c2 on c2.mail_id = m2.mail_id where m2.revision_id = d.rev_id and c2.org_id = c.org_id) group by 1),
    wk as (select n.document_id, count(*)::int as n from en_needs n join d on d.id = n.document_id join pl_activities a on a.id = n.activity_id and coalesce(a.progress, 0) < 100 group by 1)
  select d.id, d.project_id, d.number, d.title, d.discipline, d.rev_id, d.rev, d.on_day, d.released, d.before, coalesce(pr.n, 0), coalesce(pc.n, 0), coalesce(pc.w, 0), coalesce(od.n, 0), coalesce(rq.n, 0), coalesce(ck.n, 0), coalesce(fm.n, 0), coalesce(wk.n, 0), e.effect, e.note, e.checked_on
    from d left join pr on pr.document_id = d.id left join pc on pc.document_id = d.id left join od on od.document_id = d.id left join rq on rq.document_id = d.id left join ck on ck.document_id = d.id left join fm on fm.document_id = d.id left join wk on wk.document_id = d.id
    left join en_rev_checks e on e.revision_id = d.rev_id $$;

-- The same for one drawing, name by name: who holds a copy, which piece, order, request and inspection still follows the older revision.
create or replace function public.en_impact_of(p_document uuid)
returns table(kind text, id uuid, title text, sub text, n int, on_day date, by_rev text)
language sql stable security invoker set search_path = public as $$
  with d as (select x.id, x.project_id, x.number, r.id as rev_id, r.created_at from dc_documents x join dc_revisions r on r.id = x.current_rev_id where x.id = p_document)
  select 'print', t.id, t.holder, nullif(concat_ws(' · ', l.name, t.place), ''), t.copies, t.handed_on, x.rev from d join dc_prints t on t.document_id = d.id join dc_revisions x on x.id = t.revision_id left join site_locations l on l.id = t.location_id where t.returned_on is null and x.id <> d.rev_id and x.created_at < d.created_at
  union all select 'piece', f.id, f.mark, j.title, 1, f.stage_on, x.rev from d join fb_pieces f on f.document_id = d.id join fb_lots j on j.id = f.lot_id left join dc_revisions x on x.id = f.made_rev_id where f.stage <> 'todo' and f.made_rev_id <> d.rev_id
  union all select 'order', o.id, o.number, max(v.name), count(*)::int, o.created_at::date, null from d join po_lines l on l.drawing_no = d.number join po o on o.id = l.po_id and o.project_id = d.project_id and o.status in ('waiting', 'approved') and o.created_at < d.created_at left join vendors v on v.id = o.vendor_id group by o.id
  union all select 'request', q.id, q.number, q.title, count(*)::int, q.created_at::date, null from d join mr_lines l on l.drawing_no = d.number or l.spec_doc_id = d.id join mr q on q.id = l.mr_id and q.project_id = d.project_id and q.status in ('draft', 'waiting', 'approved') and q.created_at < d.created_at group by q.id
  union all select 'check', q.id, q.number, q.title, 1, coalesce(q.planned_at, q.created_at)::date, x.rev from d join dc_revisions x on x.document_id = d.id and x.id <> d.rev_id join qc_inspections q on q.dc_revision_id = x.id and q.status not in ('CLOSED', 'CANCELLED')
  union all select 'firm', g.id, max(g.name), max(w.number), 1, max(w.sent_at)::date, max(x.rev) from d join dc_mail_docs m on m.document_id = d.id join dc_revisions x on x.id = m.revision_id and x.created_at < d.created_at join dc_mail w on w.id = m.mail_id join dc_mail_recipients c on c.mail_id = m.mail_id join dc_orgs g on g.id = c.org_id and not g.is_home
     where not exists (select 1 from dc_mail_docs m2 join dc_mail_recipients c2 on c2.mail_id = m2.mail_id where m2.revision_id = d.rev_id and c2.org_id = c.org_id) group by g.id
  union all select 'work', a.id, a.name, a.code, 1, a.start_date, null from d join en_needs k on k.document_id = d.id join pl_activities a on a.id = k.activity_id and coalesce(a.progress, 0) < 100 $$;

-- ───────────── Scaffolds and temporary works ─────────────
create table public.hse_scaffolds (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  number      text not null,                                                                        -- the tag
  kind        text not null check (kind in ('scaffold', 'mobile', 'shoring', 'excavation', 'platform')),
  title       text not null check (btrim(title) <> '' and length(title) <= 160),                    -- where it stands and what it is for
  location_id uuid references public.site_locations(id) on delete set null,
  vendor_id   uuid references public.vendors(id) on delete set null,                                -- who builds it; empty = our own people
  height_m    numeric(6,1) check (height_m > 0),
  max_kg      int check (max_kg > 0),                                                               -- load on one square metre
  drawn       boolean not null default false,                                                       -- it needs the calculation or drawing of an engineer
  drawn_by    text check (length(drawn_by) <= 160),
  drawn_on    date,
  every_days  int not null default 7 check (every_days between 1 and 31),
  contact     text check (length(contact) <= 120),                                                  -- whom to call; stands on the tag
  status      text not null default 'building' check (status in ('building', 'in_use', 'closed', 'gone')),
  handed_on   date,                                                                                 -- first release
  next_on     date,                                                                                 -- the next check
  strike_on   date,                                                                                 -- it may be taken down
  gone_on     date,
  token       text not null unique default encode(gen_random_bytes(9), 'hex'),
  note        text check (length(note) <= 1000),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz,
  unique (org_id, number)
);
create table public.hse_scaffold_checks (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  scaffold_id uuid not null references public.hse_scaffolds(id) on delete cascade,
  kind        text not null check (kind in ('release', 'weekly', 'weather', 'changed', 'strike')),
  on_day      date not null,
  ok          boolean not null,
  failed      text[] not null default '{}',                                                         -- the points that were not in order
  remark      text check (length(remark) <= 1000),
  person      text not null check (btrim(person) <> '' and length(person) <= 120),                  -- who looked at it
  by_user     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index hse_scaffold_checks_day on public.hse_scaffold_checks(scaffold_id, on_day);
select public.core_setup_table('hse_scaffolds', null, null), public.core_setup_table('hse_scaffold_checks', null, null);

create or replace function public.hse_scaffold_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('hse.scaffolds.change'); x hse_scaffolds; v uuid := nullif(p->>'id', '')::uuid; pr uuid := nullif(p->>'project_id', '')::uuid; loc uuid := nullif(p->>'location_id', '')::uuid; ven uuid := nullif(p->>'vendor_id', '')::uuid; k text := p->>'kind';
begin
  if v is not null then
    select * into x from hse_scaffolds where id = v and org_id = org for update;
    if x.id is null then raise exception 'Record not found'; end if;
    pr := x.project_id;
  elsif not exists (select 1 from projects y where y.id = pr and y.org_id = org) then raise exception 'Choose the project.'; end if;
  if coalesce(btrim(p->>'title'), '') = '' then raise exception 'Write where it stands.'; end if;
  if loc is not null and not exists (select 1 from site_locations y where y.id = loc and y.project_id = pr) or ven is not null and not exists (select 1 from vendors y where y.id = ven and y.org_id = org) then raise exception 'Record not found'; end if;
  if v is null then
    insert into hse_scaffolds(org_id, project_id, number, kind, title) values (org, pr, fb__number(org, pr, 'SK'), k, btrim(p->>'title')) returning id into v;
  end if;
  update hse_scaffolds set kind = k, title = btrim(p->>'title'), location_id = loc, vendor_id = ven, height_m = nullif(p->>'height_m', '')::numeric, max_kg = nullif(p->>'max_kg', '')::int, drawn = coalesce((p->>'drawn')::boolean, false),
    drawn_by = nullif(btrim(p->>'drawn_by'), ''), drawn_on = nullif(p->>'drawn_on', '')::date, every_days = coalesce(nullif(p->>'every_days', '')::int, 7), contact = nullif(btrim(p->>'contact'), ''), note = nullif(btrim(p->>'note'), ''), updated_by = auth.uid(), updated_at = now() where id = v;
  return v;
end $$;
-- p: { kind, on, ok, failed: [], remark, person }. Good: it is open until the next check. Not good: nobody goes up until it is checked again.
create or replace function public.hse_scaffold_check(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('hse.scaffolds.change'); x hse_scaffolds; k text := p->>'kind'; d date := coalesce(nullif(p->>'on', '')::date, core_today()); good boolean := coalesce((p->>'ok')::boolean, false); bad text[] := array(select jsonb_array_elements_text(coalesce(p->'failed', '[]'))); w text := nullif(btrim(p->>'remark'), '');
begin
  select * into x from hse_scaffolds where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if x.status = 'gone' then raise exception 'It was taken down already.'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if coalesce(btrim(p->>'person'), '') = '' then raise exception 'Write who looked at it.'; end if;
  if good and cardinality(bad) > 0 then raise exception 'A point is not in order, so it cannot be released.'; end if;
  if not good and w is null and cardinality(bad) = 0 then raise exception 'Write what is not in order.'; end if;
  if x.status = 'building' and k <> 'release' then raise exception 'It has not been handed over yet.'; end if;
  if x.status <> 'building' and k = 'release' then k := 'changed'; end if;
  if k = 'release' and good and x.drawn and x.drawn_on is null then raise exception 'It needs the calculation of an engineer. Enter that first.'; end if;
  if k = 'release' and good and x.max_kg is null then raise exception 'Enter how much it carries before it is handed over.'; end if;
  if d < (select max(c.on_day) from hse_scaffold_checks c where c.scaffold_id = x.id) then raise exception 'A later check is entered already.'; end if;
  insert into hse_scaffold_checks(org_id, scaffold_id, kind, on_day, ok, failed, remark, person) values (org, x.id, k, d, good, bad, w, btrim(p->>'person'));
  if k = 'strike' then update hse_scaffolds set strike_on = case when good then d end, updated_by = auth.uid(), updated_at = now() where id = x.id;
  elsif good then update hse_scaffolds set status = 'in_use', handed_on = coalesce(handed_on, d), next_on = d + every_days, updated_by = auth.uid(), updated_at = now() where id = x.id;
  else update hse_scaffolds set status = case when status = 'building' then status else 'closed' end, next_on = null, updated_by = auth.uid(), updated_at = now() where id = x.id; end if;
end $$;
-- After a storm, an earthquake or a long stop every scaffold of the site is looked at again before anybody goes up.
create or replace function public.hse_scaffold_storm(p_project uuid) returns int language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('hse.scaffolds.change'); n int;
begin
  update hse_scaffolds set next_on = core_today() - 1, updated_by = auth.uid(), updated_at = now() where project_id = p_project and org_id = org and status = 'in_use'
    and not exists (select 1 from hse_scaffold_checks c where c.scaffold_id = hse_scaffolds.id and c.on_day = core_today() and c.ok);
  get diagnostics n = row_count; return n;
end $$;
create or replace function public.hse_scaffold_gone(p_id uuid, p_on date default null) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('hse.scaffolds.change'); x hse_scaffolds; d date := coalesce(p_on, core_today());
begin
  select * into x from hse_scaffolds where id = p_id and org_id = org for update;
  if x.id is null then raise exception 'Record not found'; end if;
  if d > core_today() then raise exception 'This day has not come yet.'; end if;
  if x.kind = 'shoring' and x.handed_on is not null and x.strike_on is null then raise exception 'Nobody has released it for taking down yet.'; end if;
  update hse_scaffolds set status = 'gone', gone_on = d, next_on = null, updated_by = auth.uid(), updated_at = now() where id = x.id;
end $$;
create or replace function public.hse_scaffold_drop(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare org uuid := fb__may('hse.scaffolds.change');
begin
  if exists (select 1 from hse_scaffold_checks c join hse_scaffolds x on x.id = c.scaffold_id where x.id = p_id and x.org_id = org) then raise exception 'It has been checked, so it stays in the register. Enter that it was taken down.'; end if;
  delete from hse_scaffolds where id = p_id and org_id = org;
  if not found then raise exception 'Record not found'; end if;
end $$;
-- What the tag says to anybody who scans it, without an account: may I go up? No name, no project, no company.
create or replace function public.hse_tag(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', x.number, 'kind', x.kind, 'title', x.title, 'max_kg', x.max_kg, 'height_m', x.height_m, 'contact', x.contact, 'next_on', x.next_on, 'last_on', (select max(c.on_day) from hse_scaffold_checks c where c.scaffold_id = x.id and c.kind <> 'strike'),
           'state', case when x.status = 'in_use' and x.next_on < core_today() then 'late' else x.status end)
    from hse_scaffolds x where x.token = p_token and length(p_token) = 18 $$;

-- ───────────── Files ─────────────
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := $q$when 'fin_cheque' then 'maliyet.cash.change'$q$; begin
  if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  if position('fb_piece' in d) = 0 then execute replace(d, a, a || $q$ when 'fb_piece' then 'fabrication.steps.change' when 'fb_load' then 'fabrication.loads.change' when 'hse_scaffold' then 'hse.scaffolds.change'$q$); end if;
end $do$;

-- ───────────── Reminders ─────────────
-- A week before the crane: to whoever planned the zone and whoever runs the work that still owes pieces. The evening before a check of a scaffold: to whoever checked it last.
create or replace function public.fb_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); n int := 0; k int;
begin
  for r in
    select z.org_id, w.who, 'fabrication' as module, 'The crane is called and pieces are missing: ' || z.name || ' · ' || to_char(z.crane_on, 'DD.MM.YYYY') as title, '/app/fabrication/zones?id=' || z.id as link, 'fbcrane:' || z.id || ':' || z.crane_on as rec
      from fb_zones z cross join lateral (select z.created_by as who union select l.created_by from fb_pieces p join fb_lots l on l.id = p.lot_id where p.zone_id = z.id and (p.stage not in ('site', 'set') or p.fix is not null)) w
     where z.crane_on between today + 1 and today + 7 and exists (select 1 from fb_pieces p where p.zone_id = z.id and (p.stage not in ('site', 'set') or p.fix is not null and p.stage <> 'set'))
    union all select x.org_id, coalesce(c.by_user, x.created_by), 'hse', 'A scaffold has to be checked: ' || x.number || ' · ' || to_char(x.next_on, 'DD.MM.YYYY'), '/app/site/scaffolds?id=' || x.id, 'hsescaf:' || x.id || ':' || x.next_on
      from hse_scaffolds x left join lateral (select v.by_user from hse_scaffold_checks v where v.scaffold_id = x.id order by v.on_day desc, v.created_at desc limit 1) c on true where x.status = 'in_use' and x.next_on between today - 1 and today + 1 loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'fb-remind';
    perform cron.schedule('fb-remind', '54 5 * * *', 'select public.fb_remind()');
  end if;
end $$;

revoke all on function public.fb__may(text), public.fb__number(uuid, uuid, text), public.fb__rev(uuid), public.fb_lot_number(), public.fb_zone_guard(), public.fb_remind() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('fb_path', 'fb_ready', 'fb_step', 'fb_back', 'fb_fix', 'fb_fixed', 'fb_rev_fits', 'fb_pieces_save', 'fb_piece_save', 'fb_piece_drop', 'fb_load_save', 'fb_load_put',
      'fb_load_send', 'fb_load_arrive', 'fb_load_back', 'fb_board', 'fb_pace', 'fb_zone_state', 'en_impact', 'en_impact_of', 'hse_scaffold_save', 'hse_scaffold_check', 'hse_scaffold_storm', 'hse_scaffold_gone', 'hse_scaffold_drop', 'hse_tag') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function public.hse_tag(text) to anon;

insert into ops.schema_versions(version) values ('0163_fabrication') on conflict do nothing;
