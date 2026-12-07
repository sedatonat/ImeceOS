-- 0027 · Task Management: Jira panosu (Board) ve kişisel izler
-- Jira'daki gibi: pano = TQL filtresi + kolon/statü eşlemesi + kolon kısıtı (WIP) + swimlane + kart ayarları + quick filter + çalışma günleri.
-- Ayrıca: yıldızlar (Starred), son görüntülenenler (Recent / Viewed), statüde kalma süresi (Days in column).
-- Tekrar çalıştırılabilir.

-- ───────────── Pano ─────────────
create table if not exists public.tm_boards (
  id uuid primary key default gen_random_uuid(),
  space_id uuid references public.tm_spaces(id) on delete cascade,      -- Location (Jira: alan ya da kişi)
  name text not null,
  filter text not null default '',                                     -- TQL (Jira: board filter)
  admins uuid[] not null default '{}',                                 -- Board administrators
  columns jsonb not null default '[]',                                 -- [{name, statuses:[code], min, max}]
  constraint_type text not null default 'none' check (constraint_type in ('none','count','count_nosub')),
  swimlane text not null default 'none' check (swimlane in ('none','query','story','assignee','epic','space')),
  swimlane_queries jsonb not null default '[]',                        -- [{name, tql}]
  card_color text not null default 'none' check (card_color in ('none','type','priority','assignee','query')),
  card_colors jsonb not null default '[]',                             -- query: [{tql, color}]
  card_fields text[] not null default '{}',                            -- en fazla 3 ek alan
  days_in_column boolean not null default true,                        -- Kanban'da varsayılan açık
  quick_filters jsonb not null default '[]',                           -- [{name, tql, description}]
  working_days jsonb not null default '{"tz":"Europe/Istanbul","days":[1,2,3,4,5],"off":[]}',
  hide_done_days int not null default 14,                              -- Done kolonundan düşme (gün), 0 = hiç
  estimation text not null default 'none',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists tm_boards_space on public.tm_boards(space_id);

-- ───────────── Yıldız ve son görüntülenenler ─────────────
create table if not exists public.tm_stars (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('space','board','filter','item')),
  ref text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
create table if not exists public.tm_views (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('space','board','filter','item')),
  ref text not null,
  at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
create index if not exists tm_views_recent on public.tm_views(user_id, kind, at desc);

-- ───────────── Statüde kalma süresi (Days in column) ─────────────
alter table public.tm_items add column if not exists status_changed_at timestamptz;
update public.tm_items set status_changed_at = coalesce(status_changed_at, updated_at, created_at) where status_changed_at is null;
create or replace function public.tm_status_clock() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then new.status_changed_at := now(); end if;
  return new;
end $$;
drop trigger if exists tm_status_clock on public.tm_items;
create trigger tm_status_clock before insert or update of status on public.tm_items for each row execute function public.tm_status_clock();

-- Filtre açıklaması (Jira filtrelerinde var)
alter table public.tm_filters add column if not exists description text;

-- ───────────── Varsayılan pano ─────────────
-- Alanın iş tiplerinin iş akışlarındaki statüler; her statü bir kolon (İptal hariç, Backlog panoda gizli).
create or replace function public.tm_default_columns(p_space uuid) returns jsonb language sql stable as $$
  with wf as (
    select distinct coalesce(t.workflow_code, 'STANDARD') as code
    from public.tm_items i left join public.tm_work_types t on t.code = i.type_code
    where i.space_id = p_space
    union select 'STANDARD'
  ), st as (
    select distinct s.code, s.name, s.sort
    from wf join public.tm_workflows w on w.code = wf.code
    cross join lateral unnest(w.statuses) as u(code)
    join public.tm_statuses s on s.code = u.code
    where s.code not in ('CANCELLED','BACKLOG')
  )
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'statuses', jsonb_build_array(code), 'min', null, 'max', null) order by sort), '[]'::jsonb) from st
$$;

create or replace function public.tm_space_board() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.tm_boards(space_id, name, filter, admins, columns, quick_filters)
  values (new.id, new.key || ' panosu', 'space = ' || new.key || ' ORDER BY rank', array_remove(array[new.lead_id], null),
          public.tm_default_columns(new.id),
          '[{"name":"Sadece benim","tql":"assignee = currentUser()","description":"Bana atananlar"},{"name":"Son güncellenen","tql":"updated >= -1d","description":"Son 1 günde değişenler"}]');
  return new;
end $$;
drop trigger if exists tm_space_board on public.tm_spaces;
create trigger tm_space_board after insert on public.tm_spaces for each row execute function public.tm_space_board();

insert into public.tm_boards(space_id, name, filter, admins, columns, quick_filters)
select s.id, s.key || ' panosu', 'space = ' || s.key || ' ORDER BY rank', array_remove(array[s.lead_id], null), public.tm_default_columns(s.id),
       '[{"name":"Sadece benim","tql":"assignee = currentUser()","description":"Bana atananlar"},{"name":"Son güncellenen","tql":"updated >= -1d","description":"Son 1 günde değişenler"}]'::jsonb
from public.tm_spaces s
where not exists (select 1 from public.tm_boards b where b.space_id = s.id);

-- Eski alan WIP ayarları pano kolonlarının max değerine taşınır
update public.tm_boards b set columns = coalesce((
  select jsonb_agg(case when (s.wip ? (c->'statuses'->>0)) then jsonb_set(c, '{max}', to_jsonb((s.wip->>(c->'statuses'->>0))::int)) else c end)
  from jsonb_array_elements(b.columns) c
), b.columns), constraint_type = 'count'
from public.tm_spaces s
where s.id = b.space_id and s.wip is not null and s.wip <> '{}'::jsonb and b.constraint_type = 'none';

-- ───────────── Yetki ─────────────
alter table public.tm_boards enable row level security;
alter table public.tm_stars enable row level security;
alter table public.tm_views enable row level security;
drop policy if exists tm_read on public.tm_boards;
drop policy if exists tm_write on public.tm_boards;
drop policy if exists tm_ins on public.tm_boards;
create policy tm_read on public.tm_boards for select to authenticated using (public.is_active());
-- Pano ayarı: Jira'daki gibi pano yöneticisi, alan lideri/yöneticisi veya site yöneticisi
create policy tm_write on public.tm_boards for update to authenticated using (
  public.is_admin() or auth.uid() = any(admins)
  or exists (select 1 from public.tm_spaces s where s.id = tm_boards.space_id and s.lead_id = auth.uid())
  or exists (select 1 from public.tm_space_members m where m.space_id = tm_boards.space_id and m.user_id = auth.uid() and m.role in ('admin','lead'))
) with check (public.is_active());
create policy tm_ins on public.tm_boards for insert to authenticated with check (public.is_active() and not public.tm_is_external());
drop policy if exists tm_del on public.tm_boards;
create policy tm_del on public.tm_boards for delete to authenticated using (public.is_admin() or auth.uid() = any(admins));

drop policy if exists tm_own on public.tm_stars;
create policy tm_own on public.tm_stars for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists tm_own on public.tm_views;
create policy tm_own on public.tm_views for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
