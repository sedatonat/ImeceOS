-- 0060 · Advisor findings after 0052–0059: fixed search_path, and no anonymous calls to HR / privacy functions.
-- Güvenlik danışmanı bulguları: sabit search_path; İK ve KVKK fonksiyonlarını giriş yapmamış kullanıcı çağıramaz.

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('proc_appr_table','proc_appr_col','stock_doc_final','acc_kind_of','acc_group_name',
      'acc_trial_balance','acc_ledger','acc_balance_sheet','acc_income_statement','hr_leave_earned','hr_leave_entitlement','it_sla_hours')
  loop
    execute format('alter function %s set search_path = public', f.sig);
  end loop;

  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('core_holders_of','core_privacy_erase','hr_account_choices','hr_complete_exit',
      'hr_employee_holdings','hr_employee_picker','hr_leave_parts','hr_open_private','hr_save_private','hr_working_days')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0060_function_hardening') on conflict do nothing;
