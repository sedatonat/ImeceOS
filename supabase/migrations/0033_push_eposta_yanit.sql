-- 0033 · Instant notification (web push) + e-mail replies landing in the NCR chat
-- Depends on: 0014_ekip_bildirim_qr.sql (notifications, notify_rules), 0013_ncr_saha_akisi.sql (ncr_entries)

-- ── Device subscriptions: several per person (phone, desktop, tablet) ──
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  label text,                                   -- like "iPhone · Safari", "Mac · Chrome"
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  fail_count int not null default 0
);
create index if not exists push_subscriptions_user on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "push: kendi okur" on public.push_subscriptions;
drop policy if exists "push: kendi ekler" on public.push_subscriptions;
drop policy if exists "push: kendi siler" on public.push_subscriptions;
create policy "push: kendi okur" on public.push_subscriptions for select using (user_id = auth.uid());
create policy "push: kendi ekler" on public.push_subscriptions for insert with check (user_id = auth.uid() and public.is_active());
create policy "push: kendi siler" on public.push_subscriptions for delete using (user_id = auth.uid());
-- Sending is done only on the server with the service role (nobody can read another user's subscription).

-- ── Instant channel status on the notification record (push held during quiet hours goes out via cron) ──
alter table public.notifications add column if not exists push_wanted boolean not null default false;
alter table public.notifications add column if not exists pushed_at timestamptz;
create index if not exists notifications_push on public.notifications(push_wanted, pushed_at) where pushed_at is null;

-- ── Chat entries arriving as e-mail replies ──
-- ncr_entries.meta: { via: 'email', from: '<address>', message_id: '<id>', subject: '...' }
-- So the same e-mail is not processed twice (if Resend retries):
create unique index if not exists ncr_entries_email_msg on public.ncr_entries ((meta->>'message_id')) where meta->>'via' = 'email';
