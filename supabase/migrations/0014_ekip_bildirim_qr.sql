-- M7 · Team membership, NCR notifications, room QR tracking.
-- Team: role (lead / member / deputy), automatic membership rule, assignment routing.
-- Notifications: in-app record + e-mail (Resend), personal preferences, quiet hours, daily digest, delay escalation (cron).

-- ── Teams ──
alter table public.teams
  add column if not exists description text,
  add column if not exists route_mode text not null default 'lead_first' check (route_mode in ('all', 'lead_first', 'round_robin')),
  add column if not exists auto_department text,                 -- active users in this department are members automatically
  add column if not exists auto_title text,                      -- and whose title contains this (if empty, department is enough)
  add column if not exists is_active boolean not null default true;
alter table public.team_members
  add column if not exists role text not null default 'member' check (role in ('lead', 'member', 'deputy')),
  add column if not exists source text not null default 'manual' check (source in ('manual', 'rule')),
  add column if not exists deputy_until date,
  add column if not exists created_at timestamptz not null default now();
create index if not exists team_members_user on public.team_members(user_id);

-- ── NCR assignee role (responsible / approver / watcher) ──
alter table public.ncr_assignees drop constraint if exists ncr_assignees_role_check;
alter table public.ncr_assignees add constraint ncr_assignees_role_check check (role in ('responsible', 'approver', 'watcher'));

-- ── Notifications ──
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event text not null,
  title text not null,
  body text,
  link text,
  ncr_id uuid references public.ncr(id) on delete cascade,
  critical boolean not null default false,
  dedupe_key text unique,                                         -- so the same reminder is not sent twice
  email_wanted boolean not null default false,
  emailed_at timestamptz,
  read_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists notifications_user on public.notifications(user_id, read_at, created_at desc);
create index if not exists notifications_mail on public.notifications(email_wanted, emailed_at) where emailed_at is null;

-- Channel rules per event (admin edits). In-app is always on.
create table if not exists public.notify_rules (
  event text primary key,
  label text not null,
  recipients text not null,
  timing text not null,
  email boolean not null default true,
  push boolean not null default false,
  digest boolean not null default false,
  sort int not null default 0
);
insert into public.notify_rules (event, label, recipients, timing, email, push, digest, sort) values
  ('assigned', 'NCR açıldı · size / ekibinize atandı', 'Sorumlular, ekip lideri', 'Hemen', true, true, false, 1),
  ('mention', 'Sizden bahsedildi (@)', 'Bahsedilen kişi', 'Hemen', true, true, false, 2),
  ('entry', 'Sohbete yeni giriş', 'Sorumlular, takipçiler', 'Toplu · 15 dk', false, false, true, 3),
  ('stage', 'Aşama değişti', 'Açan, sorumlular', 'Hemen', true, false, true, 4),
  ('pending', 'Sizde bekleyen iş var', 'Aşamanın sahibi', 'Hemen', true, true, false, 5),
  ('due', 'Termin yaklaşıyor', 'Sorumlular', '2 gün ve 1 gün kala', true, true, true, 6),
  ('overdue', 'Termin geçti · eskalasyon', 'Sorumlular, ekip lideri, yukarı kademe', 'Her gün 09:00', true, true, true, 7),
  ('approval', 'Kapanış onayı bekleniyor', 'Onaylayan (müşavir / işveren)', 'Hemen', true, false, false, 8),
  ('closed', 'Kapandı · iptal edildi', 'Açan, takipçiler', 'Hemen', false, false, true, 9)
on conflict (event) do nothing;

-- Personal preferences: e-mail / instant per category; in-app cannot be turned off.
create table if not exists public.notify_prefs (
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('assigned', 'mention', 'due', 'follow', 'team')),
  email boolean not null default true,
  push boolean not null default true,
  primary key (user_id, category)
);
create table if not exists public.notify_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  quiet_on boolean not null default true,
  quiet_from time not null default '22:00',
  quiet_to time not null default '07:00',
  digest_on boolean not null default true,
  last_digest_on date
);

-- ── Room QR tracking ──
alter table public.site_locations
  add column if not exists qr_printed_at timestamptz,
  add column if not exists qr_scans int not null default 0,
  add column if not exists qr_last_scan_at timestamptz,
  add column if not exists qr_rev int not null default 1;

-- ── Security ──
alter table public.notifications enable row level security;
drop policy if exists "bildirim: kendi okur" on public.notifications;
drop policy if exists "bildirim: aktif yazar" on public.notifications;
drop policy if exists "bildirim: kendi günceller" on public.notifications;
drop policy if exists "bildirim: kendi siler" on public.notifications;
create policy "bildirim: kendi okur" on public.notifications for select using (user_id = auth.uid());
create policy "bildirim: aktif yazar" on public.notifications for insert with check (public.is_active());
create policy "bildirim: kendi günceller" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "bildirim: kendi siler" on public.notifications for delete using (user_id = auth.uid());

alter table public.notify_rules enable row level security;
drop policy if exists "kural: aktif okur" on public.notify_rules;
drop policy if exists "kural: admin yazar" on public.notify_rules;
create policy "kural: aktif okur" on public.notify_rules for select using (public.is_active());
create policy "kural: admin yazar" on public.notify_rules for all using (public.is_admin()) with check (public.is_admin());

do $$ declare t text; begin
  foreach t in array array['notify_prefs', 'notify_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "tercih: aktif okur" on public.%I', t);
    execute format('drop policy if exists "tercih: kendi yazar" on public.%I', t);
    -- The sender of a notification must be able to read the recipient's preference; only the owner changes it.
    execute format('create policy "tercih: aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "tercih: kendi yazar" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;
