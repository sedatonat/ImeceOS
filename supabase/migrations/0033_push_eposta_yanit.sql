-- 0033 · Anlık bildirim (web push) + e-posta yanıtının NCR sohbetine düşmesi
-- Bağımlılık: 0014_ekip_bildirim_qr.sql (notifications, notify_rules), 0013_ncr_saha_akisi.sql (ncr_entries)

-- ── Cihaz abonelikleri: kişi başına birden fazla (telefon, masaüstü, tablet) ──
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  label text,                                   -- "iPhone · Safari", "Mac · Chrome" gibi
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
-- Gönderim yalnız sunucuda service role ile yapılır (başka kullanıcının aboneliğini kimse okuyamaz).

-- ── Bildirim kaydında anlık kanal durumu (sessiz saatte bekletilen push cron ile gider) ──
alter table public.notifications add column if not exists push_wanted boolean not null default false;
alter table public.notifications add column if not exists pushed_at timestamptz;
create index if not exists notifications_push on public.notifications(push_wanted, pushed_at) where pushed_at is null;

-- ── E-posta yanıtı ile gelen sohbet girişleri ──
-- ncr_entries.meta: { via: 'email', from: '<adres>', message_id: '<id>', subject: '...' }
-- Aynı e-posta iki kez işlenmesin (Resend tekrar denerse):
create unique index if not exists ncr_entries_email_msg on public.ncr_entries ((meta->>'message_id')) where meta->>'via' = 'email';
