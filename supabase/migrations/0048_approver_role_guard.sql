-- 0048: an approval step can only be decided by someone who holds that step's role.
-- Until now the check lived only in the app (canAct). Anyone allowed to "decide" could write
-- decision = 'approved' on any step, even for another person. Now the database checks it:
--   * the approver recorded on the step must be the signed-in user (nobody decides for someone else);
--   * the user must hold the role, or act under a running delegation from a holder, or be an admin
--     when nobody holds the role (same rule as the app);
--   * step "originator" is the preparer's own step and needs no extra role.
-- Imports and seeds (no signed-in user) are not checked.

create or replace function public.can_decide_role(p_user uuid, p_role text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_roles where org_id = public.current_org() and user_id = p_user and role_name = p_role)
      or exists (select 1 from delegations d
                  where d.to_user = p_user and current_date between d.start_date and d.end_date
                    and (d.role_name is null or d.role_name = p_role)
                    and exists (select 1 from user_roles r where r.org_id = public.current_org() and r.user_id = d.from_user and r.role_name = p_role))
      or (not exists (select 1 from user_roles where org_id = public.current_org() and role_name = p_role)
          and (public.is_admin() or public.is_org_admin(public.current_org())));
$$;

create or replace function public.approval_guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' then return new; end if;
  if new.decision = 'waiting' then return new; end if;
  if tg_op = 'UPDATE' and new.decision = old.decision and new.approver is not distinct from old.approver then return new; end if;
  if new.approver is distinct from auth.uid() then
    raise exception 'Onay adımını yalnız onaylayan kişinin kendisi işleyebilir.' using errcode = '42501';
  end if;
  if new.role_name <> 'originator' and not public.can_decide_role(auth.uid(), new.role_name) then
    raise exception 'Bu adım "%" rolünün; rolünüz ya da vekâletiniz yok.', new.role_name using errcode = '42501';
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['mr_approvals','po_approvals','stock_doc_approvals'] loop
    execute format('drop trigger if exists zz_approver_role on public.%I', t);
    execute format('create trigger zz_approver_role before insert or update on public.%I for each row execute function public.approval_guard_role()', t);
  end loop;
end $$;
