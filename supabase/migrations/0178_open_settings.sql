-- 0178: the last records that a person without the right could still change past the screens: settings of document control, reviews, vendor documents,
-- recipients of letters, order milestones, meetings and followers of a card.

-- ───────────── Permission for the settings of document control ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('dokuman.settings.change', 'dokuman', 'Document control settings: companies, distribution, lists, templates', 'Doküman yönetimi ayarları: firmalar, dağıtım, listeler, şablonlar')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$'dokuman.reads.change') and a.code = 'standard'$a$; begin
  if position('dokuman.settings.change' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(d, a, $b$'dokuman.reads.change', 'dokuman.settings.change') and a.code = 'standard'$b$);
  end if;
end $do$;
-- Whoever works with documents today keeps the settings; other companies (the profile "external") never had them.
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, 'dokuman.settings.change' from public.access_profiles a
   where a.code <> 'external' and (a.is_system and a.code = 'org_admin'
      or exists (select 1 from public.profile_permissions p where p.profile_id = a.id and p.permission = 'dokuman.reads.change'))
on conflict do nothing;

-- ───────────── The guard: more than one parent, and tables where org_id is a company of document control ─────────────
create or replace function public.core_check_any() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  o jsonb := to_jsonb(case when tg_op = 'INSERT' then new else old end);
  -- With a tenant_id, org_id is not our organisation but a company in the list of document control.
  v_org uuid := coalesce(case when r ? 'tenant_id' then (r->>'tenant_id')::uuid else (r->>'org_id')::uuid end, current_org());
  v_project uuid := (r->>'project_id')::uuid;
  v_found uuid; v_parent text; v_first text; k text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  foreach v_parent in array string_to_array(tg_argv[0], ',') loop
    execute format('select (to_jsonb(p)->>''project_id'')::uuid from public.%I p where p.id = $1', split_part(v_parent, '.', 1)) into v_found using (r->>split_part(v_parent, '.', 2))::uuid;
    v_project := coalesce(v_found, v_project);
  end loop;
  for i in 1 .. tg_nargs - 1 loop
    k := tg_argv[i];
    if left(k, 1) = '@' then
      if (r->>substr(k, 2))::uuid = auth.uid() and (o->>substr(k, 2))::uuid = auth.uid() then return case when tg_op = 'DELETE' then old else new end; end if;
      continue;
    end if;
    v_first := coalesce(v_first, k);
    if coalesce(k = any(string_to_array(current_setting('ime.may', true), ' ')), false) or has_perm(v_org, k, null, v_project) then return case when tg_op = 'DELETE' then old else new end; end if;
  end loop;
  raise exception 'You are not authorised: % (%)', coalesce((select name_tr from permissions where key = v_first), tg_table_name), coalesce(v_first, tg_table_name) using errcode = '42501';
end $$;

-- A review is carried by those who run reviews and by the people who were asked in it. Taking a line out stays with the first group.
create or replace function public.dc_check_review() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); o jsonb := to_jsonb(case when tg_op = 'INSERT' then new else old end); v_project uuid; v_org uuid;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  select project_id, org_id into v_project, v_org from dc_reviews where id = (r->>'review_id')::uuid;
  v_org := coalesce(v_org, current_org());
  if has_perm(v_org, 'dokuman.dc_reviews.change', null, v_project) or has_perm(v_org, 'dokuman.dc_reviews.create', null, v_project)
     or tg_op <> 'DELETE' and r->>'review_id' = o->>'review_id' and exists (select 1 from dc_review_tasks t where t.review_id = (r->>'review_id')::uuid and t.user_id = auth.uid())
  then return case when tg_op = 'DELETE' then old else new end; end if;
  raise exception 'You are not authorised: % (%)', (select name_tr from permissions where key = 'dokuman.dc_reviews.change'), 'dokuman.dc_reviews.change' using errcode = '42501';
end $$;
revoke all on function public.dc_check_review() from public, anon, authenticated;

-- ───────────── Two functions write companies for people without that permission ─────────────
do $do$ declare d text; f record; begin
  for f in select * from (values
    ('public.dc_ensure_home()', $a$insert into dc_orgs$a$, $a$returning id into h;$a$),
    ('public.user_invite_org(text,text,text)', $a$insert into dc_orgs$a$, $a$returning dc_orgs.id into id;$a$)) x(fn, first, last) loop
    d := pg_get_functiondef(f.fn::regprocedure);
    continue when position('ime.may' in d) > 0;
    if position(f.first in d) = 0 or position(f.last in d) = 0 then raise exception 'patch: %', f.fn; end if;
    d := replace(d, f.first, $b$perform set_config('ime.may', 'dokuman.settings.change', true); $b$ || f.first);
    execute replace(d, f.last, f.last || $b$ perform set_config('ime.may', '', true);$b$);
  end loop;
end $do$;

-- ───────────── Which permission each record asks for ─────────────
do $do$ declare m record; v_args text; t text; begin
  for m in select * from (values
    ('dc_orgs',            '', 'dokuman.settings.change'),
    ('dc_org_members',     '', 'dokuman.settings.change'),
    ('dc_project_orgs',    '', 'dokuman.settings.change'),
    ('dc_dist_rules',      '', 'dokuman.settings.change'),
    ('dc_lists',           '', 'dokuman.settings.change'),
    ('dc_mail_types',      '', 'dokuman.settings.change'),
    ('dc_review_sets',     '', 'dokuman.settings.change'),
    ('dc_wf_templates',    '', 'dokuman.settings.change'),
    ('dc_sd_packages',     '', 'dokuman.dc_documents.change dokuman.dc_documents.create'),
    ('dc_sd_history',      'vdr_items.item_id', 'dokuman.dc_documents.change dokuman.dc_documents.create dokuman.dc_reviews.change'),
    ('vdr_items',          'po.po_id', 'dokuman.dc_documents.change dokuman.dc_documents.create dokuman.dc_reviews.change procurement.po.change procurement.expediting_log.change'),
    ('dc_mail_docs',       'dc_mail.mail_id', 'dokuman.dc_mail.change dokuman.dc_mail.create'),
    ('dc_mail_links',      'dc_mail.mail_id', 'dokuman.dc_mail.change dokuman.dc_mail.create'),
    ('milestones',         'po.doc_id,mr.doc_id', 'procurement.po.change procurement.mr.change procurement.expediting_log.change'),
    ('tm_meetings',        '', 'gorev.tm_items.create gorev.tm_items.change'),
    ('tm_watchers',        'tm_items.item_id', '@user_id gorev.tm_items.change')
  ) as x(tbl, parent, keys) loop
    if exists (select 1 from unnest(string_to_array(m.keys, ' ')) k where left(k, 1) <> '@' and not exists (select 1 from public.permissions p where p.key = k)) then
      raise exception '0178: unknown permission for %: %', m.tbl, m.keys;
    end if;
    select string_agg(quote_literal(a), ', ') into v_args from unnest(array[m.parent] || string_to_array(m.keys, ' ')) a;
    execute format('create or replace trigger ac_perm before insert or update or delete on public.%I for each row execute function public.core_check_any(%s)', m.tbl, v_args);
  end loop;
  foreach t in array array['dc_review_docs', 'dc_review_steps', 'dc_review_tasks', 'dc_review_comments', 'dc_wf_doc_steps'] loop
    execute format('create or replace trigger ac_perm before insert or update or delete on public.%I for each row execute function public.dc_check_review()', t);
  end loop;
end $do$;
-- Everybody marks a letter as read for himself; who receives it is decided by those who write letters.
create or replace trigger ac_perm before insert or delete or update of mail_id, user_id, org_id, kind on public.dc_mail_recipients
  for each row execute function public.core_check_any('dc_mail.mail_id', 'dokuman.dc_mail.change', 'dokuman.dc_mail.create');
create or replace trigger ac_perm_own before update on public.dc_mail_recipients
  for each row execute function public.core_check_any('dc_mail.mail_id', '@user_id', 'dokuman.dc_mail.change', 'dokuman.dc_mail.create');

insert into ops.schema_versions(version) values ('0178_open_settings') on conflict do nothing;
