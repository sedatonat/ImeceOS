-- Organizasyon şemasındaki modül kutularının proje bazlı sayıları. security invoker: herkes yalnız RLS'in gösterdiğini sayar.
create or replace function public.org_module_counts()
returns table (project_id uuid, module text, pos int, label text, n bigint)
language sql stable security invoker set search_path = public as $$
  select project_id, 'wms', 0, 'Depo', count(*) from public.warehouses where project_id is not null group by project_id
  union all
  select project_id, 'wms', 1, 'Ambar belgesi', count(*) from public.stock_docs where project_id is not null group by project_id
  union all
  select project_id, 'wms', 2, 'Taslak belge', count(*) from public.stock_docs where project_id is not null and status = 'draft' group by project_id
  union all
  select project_id, 'gorev', 3, 'Açık koordinasyon işi', count(*) from public.coord_items where project_id is not null and closed_at is null and status <> 'done' group by project_id
  union all
  select project_id, 'gorev', 4, 'Açık aksiyon', count(*) from public.meeting_actions where project_id is not null and status = 'open' group by project_id
  union all
  select project_id, 'hse', 5, 'Açık İSG olayı', count(*) from public.hse_events where project_id is not null and status <> 'closed' group by project_id
  union all
  select project_id, 'hse', 6, 'Açık iş izni', count(*) from public.work_permits where project_id is not null and closed_at is null group by project_id
  union all
  select project_id, 'hse', 7, 'Risk değerlendirmesi', count(*) from public.hse_risk_assessments where project_id is not null group by project_id
  union all
  select project_id, 'saha', 8, 'Günlük rapor', count(*) from public.daily_reports where project_id is not null group by project_id
  union all
  select project_id, 'saha', 9, 'Beton siparişi', count(*) from public.concrete_orders where project_id is not null group by project_id
  union all
  select project_id, 'saha', 10, 'Açık saha turu', count(*) from public.walkdowns where project_id is not null and status = 'open' group by project_id
  union all
  select project_id, 'equipment', 11, 'Ekipman', count(*) from public.eq_assets where project_id is not null group by project_id
  union all
  select project_id, 'equipment', 12, 'Arızalı ekipman', count(*) from public.eq_assets where project_id is not null and status = 'BREAKDOWN' group by project_id
  union all
  select project_id, 'equipment', 13, 'Açık iş emri', count(*) from public.eq_work_orders where project_id is not null and status not in ('DONE', 'CANCELLED') group by project_id
  union all
  select project_id, 'equipment', 14, 'Bekleyen talep', count(*) from public.eq_requests where project_id is not null and status = 'REQUESTED' group by project_id
  union all
  select project_id, 'dokuman', 15, 'Doküman', count(*) from public.dc_documents where project_id is not null group by project_id
  union all
  select project_id, 'dokuman', 16, 'Yazışma', count(*) from public.dc_mail where project_id is not null group by project_id
  union all
  select project_id, 'acc', 17, 'Satış faturası', count(*) from public.acc_sales_invoices where project_id is not null group by project_id
  union all
  select project_id, 'acc', 18, 'Tahsil edilmemiş', count(*) from public.acc_sales_invoices where project_id is not null and status = 'issued' group by project_id
  union all
  select project_id, 'payroll', 19, 'Puantaj kaydı', count(*) from public.timesheets where project_id is not null group by project_id
  union all
  select project_id, 'hr', 20, 'Personel kaydı', count(*) from public.member_profiles where project_id is not null group by project_id
  union all
  select project_id, 'hr', 21, 'Ekip', count(*) from public.teams where project_id is not null group by project_id
$$;
revoke all on function public.org_module_counts() from public, anon;
grant execute on function public.org_module_counts() to authenticated;
insert into ops.schema_versions(version) values ('0066_org_module_counts') on conflict do nothing;
