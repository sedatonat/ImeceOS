-- 0177: core_can_write also answers for the older guards, so that screens guarded before 0175 can hide what would be refused.
-- An item is a record type (read from its guard triggers; 'mr:create' asks for that action only), a permission ('module.record.action'),
-- or a group the row rules name: @admin, @org_admin, @equipment, @quality. A record type without such a guard counts as open.
create or replace function public.core_can_write(p_tables text[], p_project uuid default null) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid := current_org(); v_item text; v_table text; v_act text; z record; v_args text[]; v_keys text[]; v_guarded boolean; v_ok boolean; v_out text[] := '{}';
begin
  foreach v_item in array p_tables loop
    v_keys := '{}'; v_guarded := false; v_ok := false;
    if left(v_item, 1) = '@' then
      v_ok := case v_item when '@admin' then is_admin() when '@org_admin' then is_admin() or is_org_admin(v_org)
                          when '@equipment' then eq_is_dept() when '@quality' then qc_is_dept() else true end;
      if v_ok then v_out := v_out || v_item; end if;
      continue;
    end if;
    if v_item like '%.%.%' then v_keys := array[v_item]; v_guarded := true;
    else
      v_table := split_part(v_item, ':', 1); v_act := nullif(split_part(v_item, ':', 2), '');
      for z in select f.proname, t.tgargs from pg_trigger t join pg_proc f on f.oid = t.tgfoid
                where t.tgrelid = to_regclass('public.' || quote_ident(v_table)) and f.proname in ('core_check_any', 'core_check_action', 'core_check_child') loop
        v_args := string_to_array(encode(z.tgargs, 'escape'), '\000');
        v_guarded := true;
        if z.proname = 'core_check_any' then
          -- One's own rows are open to everybody: nothing to hide.
          if exists (select 1 from unnest(v_args[2:]) a where left(a, 1) = '@') then v_guarded := false; exit; end if;
          v_keys := v_keys || array(select a from unnest(v_args[2:]) a where a <> '');
        else
          -- Action guard: module.table.action. Line guard: module.parent.action.
          v_keys := v_keys || array(
            select v_args[1] || '.' || (case when z.proname = 'core_check_child' then v_args[2] else v_table end) || '.' || x
              from unnest(case when z.proname = 'core_check_action' and coalesce(v_args[2], '') <> '' then array[v_args[2]]
                               when v_act is not null then array[v_act] else array['create', 'change', 'delete'] end) x);
        end if;
      end loop;
    end if;
    if not v_guarded or exists (select 1 from unnest(v_keys) k where
         has_perm(v_org, k, null, p_project)
         or (p_project is null and exists (select 1 from projects p where p.org_id = v_org and has_perm(v_org, k, null, p.id)))) then v_out := v_out || v_item;
    end if;
  end loop;
  return v_out;
end $$;
revoke all on function public.core_can_write(text[], uuid) from public, anon;
grant execute on function public.core_can_write(text[], uuid) to authenticated;

insert into ops.schema_versions(version) values ('0177_can_write_older') on conflict do nothing;
