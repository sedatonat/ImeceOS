-- 0061 · Year-end closing entry: income and cost accounts (classes 6 and 7) are emptied into 590 / 591.
-- Yıl sonu kapanış fişi: 6 ve 7. sınıf hesapların yıl bakiyesi kapatılır, sonuç 590 (kâr) ya da 591 (zarar) hesabına yazılır.
-- Sade yol: 690 ara hesabı ve vergi karşılığı (691/692) ayrıca kullanılmaz; vergi karşılığı gerekiyorsa kapanıştan önce elle fişlenir.

alter table public.acc_journals drop constraint if exists acc_journals_kind_check;
alter table public.acc_journals add constraint acc_journals_kind_check check (kind in ('manual','auto','reversal','opening','closing'));
create unique index if not exists acc_journals_one_closing on public.acc_journals(org_id, source_id)
  where kind = 'closing' and reversed_by is null;

create or replace function public.acc_close_year(p_year int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); y acc_fiscal_years%rowtype; v uuid; r record; res numeric := 0; n int := 0;
  a590 uuid; a591 uuid;
begin
  if not has_perm(v_org, 'acc.period.close') then raise exception 'Yetkiniz yok: yıl sonu kapanışı' using errcode = '42501'; end if;
  select * into y from acc_fiscal_years where org_id = v_org and year = p_year;
  if not found then raise exception '% mali yılı yok', p_year; end if;
  if y.status = 'closed' then raise exception '% mali yılı kapalı; kapanış fişi yıl kapanmadan yazılır', p_year; end if;
  if acc_period_closed(v_org, y.end_date) then raise exception 'Son dönem (%) kapalı; önce açın', to_char(y.end_date, 'MM.YYYY'); end if;
  if exists (select 1 from acc_journals where org_id = v_org and kind = 'closing' and source_id = y.id and reversed_by is null) then
    raise exception '% yılının kapanış fişi zaten var; yeniden yazmak için önce ters kayıtla iptal edin', p_year;
  end if;
  if exists (select 1 from acc_journals where org_id = v_org and status = 'draft' and entry_date between y.start_date and y.end_date) then
    raise exception 'Yılda taslak fiş var; önce kesinleştirin ya da silin';
  end if;
  select id into a590 from acc_accounts where org_id = v_org and code = '590';
  select id into a591 from acc_accounts where org_id = v_org and code = '591';
  if a590 is null or a591 is null then raise exception '590 / 591 hesapları hesap planında yok'; end if;

  insert into acc_journals(org_id, entry_date, description, kind, source_table, source_id)
  values (v_org, y.end_date, format('%s yılı kapanış fişi (6 ve 7. sınıf → 590 / 591)', p_year), 'closing', 'acc_fiscal_years', y.id)
  returning id into v;

  for r in
    select l.account_id, l.party_id, sum(l.debit - l.credit) as net
    from acc_journal_lines l join acc_journals j on j.id = l.journal_id and j.status = 'posted'
    join acc_accounts a on a.id = l.account_id
    where l.org_id = v_org and j.entry_date between y.start_date and y.end_date and left(a.code, 1) in ('6','7')
    group by 1, 2 having round(sum(l.debit - l.credit), 2) <> 0
  loop
    n := n + 1;
    insert into acc_journal_lines(org_id, journal_id, line_no, account_id, party_id, description, debit, credit)
    values (v_org, v, n, r.account_id, r.party_id, 'Yıl sonu kapanışı', greatest(-r.net, 0), greatest(r.net, 0));
    res := res - r.net;            -- credit-side net of results = profit
  end loop;
  if n = 0 then
    delete from acc_journals where id = v;
    raise exception '% yılında kapatılacak gelir / gider bakiyesi yok', p_year;
  end if;
  res := round(res, 2);
  if res <> 0 then
    insert into acc_journal_lines(org_id, journal_id, line_no, account_id, description, debit, credit)
    values (v_org, v, n + 1, case when res > 0 then a590 else a591 end,
            case when res > 0 then 'Dönem net kârı' else 'Dönem net zararı' end, greatest(-res, 0), greatest(res, 0));
  end if;
  update acc_journals set status = 'posted' where id = v;
  return v;
end $$;
revoke all on function public.acc_close_year(int) from public, anon;
grant execute on function public.acc_close_year(int) to authenticated;

-- The income statement shows the year's activity, not the closing entry that empties it.
create or replace function public.acc_income_statement(p_from date, p_to date)
returns table(grp text, grp_name text, amount numeric)
language sql stable set search_path = public as $$
  select left(v.account_code, 2), public.acc_group_name(left(v.account_code, 2)), sum(v.credit - v.debit)
  from public.v_acc_lines v
  where v.org_id = public.current_org() and v.entry_date between p_from and p_to and left(v.account_code, 1) in ('6','7')
    and v.kind <> 'closing'
  group by 1 order by 1;
$$;

insert into ops.schema_versions(version) values ('0061_year_end_closing') on conflict do nothing;
