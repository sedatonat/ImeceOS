-- Negotiating a change: offer rounds of both sides, a decision per line (accepted, rejected, later), a conditional hold, and the agreed amount in the same record.
insert into public.permissions(key, module, name_en, name_tr) values
  ('maliyet.change_negotiation.change', 'maliyet', 'Change negotiation: record offers, agree and hold', 'Değişiklik pazarlığı: teklif gir, anlaş ve beklet')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'maliyet.change_negotiation.change' from public.access_profiles p where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

create table public.fin_co_rounds (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null default public.current_org() references public.organizations(id),
  prime_co_id      uuid references public.fin_prime_cos(id) on delete cascade,
  commitment_co_id uuid references public.fin_commitment_cos(id) on delete cascade,
  round_no         int not null default 1,
  side             text not null check (side in ('us', 'them')),
  offered_on       date not null default current_date,
  amount           numeric(18,2) not null,
  schedule_days    int,
  valid_until      date,
  note             text check (length(note) <= 1000),
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  check (num_nonnulls(prime_co_id, commitment_co_id) = 1),
  check (valid_until is null or valid_until >= offered_on)
);
create unique index fin_co_rounds_prime on public.fin_co_rounds(prime_co_id, round_no) where prime_co_id is not null;
create unique index fin_co_rounds_commitment on public.fin_co_rounds(commitment_co_id, round_no) where commitment_co_id is not null;
create index fin_co_rounds_org on public.fin_co_rounds(org_id);
create index fin_co_rounds_created_by on public.fin_co_rounds(created_by);
create trigger aa_fill_org before insert or update on public.fin_co_rounds for each row execute function public.core_fill_wall('org_id', 'prime_co_id:fin_prime_cos:id', 'commitment_co_id:fin_commitment_cos:id');
alter table public.fin_co_rounds enable row level security;
revoke all on public.fin_co_rounds from anon;
revoke update on public.fin_co_rounds from authenticated;   -- an offer is not rewritten; a wrong one is removed and entered again
create policy org_wall on public.fin_co_rounds as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.fin_co_rounds as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
create policy price_wall on public.fin_co_rounds as restrictive for select to authenticated using ((select public.can_see_price()));
create policy read on public.fin_co_rounds for select to authenticated using (public.is_org_member(org_id));
create policy add on public.fin_co_rounds for insert to authenticated with check (created_by = (select auth.uid()) and public.has_perm(org_id, 'maliyet.change_negotiation.change'));
create policy remove on public.fin_co_rounds for delete to authenticated using (created_by = (select auth.uid()) and public.has_perm(org_id, 'maliyet.change_negotiation.change'));

alter table public.fin_prime_co_lines add column asked_amount numeric(18,2), add column asked_cost numeric(18,2), add column decision text check (decision in ('accept', 'reject'));
alter table public.fin_commitment_co_lines add column asked_amount numeric(18,2), add column decision text check (decision in ('accept', 'reject'));
do $$ declare t text; begin
  foreach t in array array['fin_prime_cos', 'fin_commitment_cos'] loop
    execute format('alter table public.%I add column agreed_at timestamptz, add column agreed_by uuid references auth.users(id) on delete set null, add column hold_condition text check (length(hold_condition) between 1 and 500),
      add column hold_until date, add column hold_since date, add column split_from uuid references public.%I(id) on delete set null', t, t);
    execute format('create index %s_split_from on public.%I(split_from)', t, t);
    execute format('create index %s_agreed_by on public.%I(agreed_by)', t, t);
  end loop; end $$;

-- Offers only while the change is open; the number of the round is given here.
create or replace function public.fin_co_round_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text; r fin_co_rounds := case when tg_op = 'DELETE' then old else new end;
begin
  if r.prime_co_id is not null then select status into st from fin_prime_cos where id = r.prime_co_id for update;
  else select status into st from fin_commitment_cos where id = r.commitment_co_id for update; end if;
  if tg_op = 'DELETE' then
    if st in ('approved', 'rejected') then raise exception 'An offer of a decided change cannot be removed'; end if;
    return old;
  end if;
  if st not in ('draft', 'submitted', 'pending') then raise exception 'Offers can only be added to an open change'; end if;
  select coalesce(max(round_no), 0) + 1 into new.round_no from fin_co_rounds where coalesce(prime_co_id, commitment_co_id) = coalesce(new.prime_co_id, new.commitment_co_id);
  return new;
end $$;
create trigger ab_round_guard before insert or delete on public.fin_co_rounds for each row execute function public.fin_co_round_guard();
revoke all on function public.fin_co_round_guard() from public, anon, authenticated;

-- A change on hold cannot be approved until its condition is met and the hold is lifted.
create or replace function public.fin_co_hold_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.hold_condition is null then new.hold_until := null; new.hold_since := null;
  elsif new.hold_condition is distinct from old.hold_condition or new.hold_since is null then new.hold_since := coalesce(old.hold_since, current_date); end if;
  if new.status = 'approved' and old.status is distinct from 'approved' and new.hold_condition is not null then raise exception 'A change on hold cannot be approved: meet its condition first'; end if;
  return new;
end $$;
revoke all on function public.fin_co_hold_guard() from public, anon, authenticated;
create trigger ab_hold_guard before update on public.fin_prime_cos for each row execute function public.fin_co_hold_guard();
create trigger ab_hold_guard before update on public.fin_commitment_cos for each row execute function public.fin_co_hold_guard();

-- Agreement. p_lines: [{id, decision: accept|reject|later, amount}]. What was asked stays on the line, the agreed amount takes its place;
-- lines left for later move to a new draft change. Returns the new change, if any.
create or replace function public.fin_co_settle(p_side text, p_co uuid, p_lines jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare prime boolean := p_side = 'pco'; heads text := case when p_side = 'pco' then 'fin_prime_cos' else 'fin_commitment_cos' end; lines text := case when p_side = 'pco' then 'fin_prime_co_lines' else 'fin_commitment_co_lines' end;
  c record; total int; given int; taken int; later int; nid uuid; num text;
begin
  if p_side not in ('pco', 'cco') then raise exception 'Unknown kind of change'; end if;
  execute format('select id, org_id, project_id, status, title, number from %I where id = $1 for update', heads) into c using p_co;
  if c.id is null then raise exception 'Record not found'; end if;
  if not has_perm(c.org_id, 'maliyet.change_negotiation.change') then raise exception 'You are not authorized for this action' using errcode = '42501'; end if;
  if c.status not in ('draft', 'submitted', 'pending') then raise exception 'An agreement can only be saved on an open change'; end if;
  execute format('select count(*) from %I where co_id = $1', lines) into total using p_co;
  select count(distinct l->>'id'), count(*) filter (where l->>'decision' = 'accept'), count(*) filter (where l->>'decision' = 'later') into given, taken, later from jsonb_array_elements(p_lines) l
    where l->>'decision' in ('accept', 'reject', 'later') and (l->>'decision' <> 'accept' or l->>'amount' is not null);
  if total = 0 or given <> total or jsonb_array_length(p_lines) <> total then raise exception 'Every line needs a decision and an amount'; end if;
  if taken = 0 then raise exception 'Accept at least one line, or reject the change'; end if;

  if later > 0 then
    num := fin_next(c.project_id, upper(p_side), 4);
    if prime then insert into fin_prime_cos(project_id, contract_id, event_id, number, title, split_from) select project_id, contract_id, event_id, num, title, id from fin_prime_cos where id = p_co returning id into nid;
    else insert into fin_commitment_cos(project_id, po_id, event_id, number, title, split_from) select project_id, po_id, event_id, num, title, id from fin_commitment_cos where id = p_co returning id into nid; end if;
    execute format('update %I x set co_id = $1, decision = null from jsonb_array_elements($2) l where x.co_id = $3 and x.id = (l->>''id'')::uuid and l->>''decision'' = ''later''', lines) using nid, p_lines, p_co;
  end if;
  if prime then
    update fin_prime_co_lines x set asked_amount = coalesce(x.asked_amount, x.revenue_amount), asked_cost = coalesce(x.asked_cost, x.cost_amount), decision = l->>'decision',
      revenue_amount = case when l->>'decision' = 'accept' then (l->>'amount')::numeric else 0 end, cost_amount = case when l->>'decision' = 'accept' then case when x.decision = 'reject' then coalesce(x.asked_cost, 0) else x.cost_amount end else 0 end
      from jsonb_array_elements(p_lines) l where x.co_id = p_co and x.id = (l->>'id')::uuid;
    select count(*) into given from fin_prime_co_lines where co_id = p_co and decision is null;
  else
    update fin_commitment_co_lines x set asked_amount = coalesce(x.asked_amount, x.amount), decision = l->>'decision', amount = case when l->>'decision' = 'accept' then (l->>'amount')::numeric else 0 end
      from jsonb_array_elements(p_lines) l where x.co_id = p_co and x.id = (l->>'id')::uuid;
    select count(*) into given from fin_commitment_co_lines where co_id = p_co and decision is null;
  end if;
  if given > 0 then raise exception 'Every line needs a decision and an amount'; end if;   -- an id that is not a line of this change
  execute format('update %I set agreed_at = now(), agreed_by = auth.uid() where id = $1', heads) using p_co;
  return jsonb_build_object('id', nid, 'number', num);
end $$;
revoke all on function public.fin_co_settle(text, uuid, jsonb) from public, anon;
grant execute on function public.fin_co_settle(text, uuid, jsonb) to authenticated, service_role;

insert into ops.schema_versions(version) values ('0133_change_negotiation') on conflict do nothing;
