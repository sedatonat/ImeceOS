-- 0176: screens can ask beforehand whether the person may write a record type, so that they do not offer a button that would be refused.
-- Read from the guards of 0175 themselves, so there is no second list to keep. Without a project: a right in any project is enough.
create or replace function public.core_can_write(p_tables text[], p_project uuid default null) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid := current_org(); v_table text; v_args text[]; v_out text[] := '{}';
begin
  foreach v_table in array p_tables loop
    select string_to_array(encode(z.tgargs, 'escape'), '\000') into v_args
      from pg_trigger z where z.tgfoid = 'public.core_check_any'::regproc and z.tgrelid = to_regclass('public.' || quote_ident(v_table));
    -- Not guarded here, or one's own rows are open to everybody: nothing to hide.
    if v_args is null or exists (select 1 from unnest(v_args[2:]) a where left(a, 1) = '@') then v_out := v_out || v_table;
    elsif exists (select 1 from unnest(v_args[2:]) k where k <> '' and (
      has_perm(v_org, k, null, p_project)
      or (p_project is null and exists (select 1 from projects p where p.org_id = v_org and has_perm(v_org, k, null, p.id))))) then v_out := v_out || v_table;
    end if;
  end loop;
  return v_out;
end $$;
revoke all on function public.core_can_write(text[], uuid) from public, anon;
grant execute on function public.core_can_write(text[], uuid) to authenticated;

insert into ops.schema_versions(version) values ('0176_can_write') on conflict do nothing;
