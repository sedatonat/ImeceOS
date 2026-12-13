-- 0028 · Task Management: work type hierarchy (Jira: Work type hierarchy)
-- Level names are editable, work types are assigned to levels, new levels are added above epic.
-- Rule (same as Jira): an item links only under an item one level higher. -1 subtask, 0 standard item, 1 epic are fixed.
create table if not exists public.tm_levels (
  level int primary key check (level >= -1),
  name text not null
);
insert into public.tm_levels(level, name) values (-1, 'Alt görev'), (0, 'Standart iş'), (1, 'Epic'), (2, 'Girişim')
on conflict (level) do nothing;
-- Leave no level used by a work type but undefined
insert into public.tm_levels(level, name)
select distinct t.level, 'Seviye ' || t.level from public.tm_work_types t
where not exists (select 1 from public.tm_levels l where l.level = t.level);

alter table public.tm_levels enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'tm_levels' and policyname = 'tm_read') then
    create policy tm_read on public.tm_levels for select to authenticated using (public.is_active());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'tm_levels' and policyname = 'tm_write') then
    create policy tm_write on public.tm_levels for all to authenticated using (public.is_admin()) with check (public.is_admin());
  end if;
end $$;

-- Linking rule in the database too: the parent must be exactly one level higher
create or replace function public.tm_parent_level_check() returns trigger language plpgsql as $$
declare cl int; pl int;
begin
  if new.parent_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.parent_id is not distinct from old.parent_id and new.type_code = old.type_code then return new; end if;
  select level into cl from public.tm_work_types where code = new.type_code;
  select t.level into pl from public.tm_items i join public.tm_work_types t on t.code = i.type_code where i.id = new.parent_id;
  if cl is not null and pl is not null and pl <> cl + 1 then
    raise exception 'Hiyerarşi: % tipindeki iş yalnız bir üst seviyedeki (%) işin altına bağlanabilir', new.type_code, cl + 1;
  end if;
  return new;
end $$;
create or replace trigger tm_parent_level_check before insert or update of parent_id, type_code on public.tm_items for each row execute function public.tm_parent_level_check();
