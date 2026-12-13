import { Suspense } from 'react';
import ErrorBanner, { FormKeeper } from './ErrorBanner';
import OkBanner from './OkBanner';
import OrgBar from './OrgBar';
import ShellFrame from './ShellFrame';
import { Antet } from './ui';
import type { SApp, SGroup } from './Sidebar';
import { displayName, type Profile } from '@/lib/session';
import { getLang, t } from '@/lib/i18n';
import { APPS, APP_GROUPS, type Counts } from '@/lib/apps';
import { modOfPath } from '@/lib/perms';

const ver = process.env.NEXT_PUBLIC_APP_VERSION ?? '0.0.0';
const sha = (process.env.NEXT_PUBLIC_COMMIT_SHA ?? '').slice(0, 7);
const built = process.env.NEXT_PUBLIC_BUILD_TIME
  ? new Date(process.env.NEXT_PUBLIC_BUILD_TIME).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : 'dev';

/**
 * Kabuk (sunucu): her modülün kendi menüsünü (çeviri + yetki süzgeciyle) burada hazırlar.
 * Hangi menünün gösterileceğine istemci (ShellFrame) adres çubuğuna bakarak karar verir;
 * böylece modül seçim ekranından bir modüle geçince o modülün menüsü hemen gelir.
 */
export default function Shell({
  profile,
  counts,
  children,
  hidden,
  last,
  enabled,
  orgName,
}: {
  orgName?: string;
  hidden?: string[];
  profile: Profile;
  counts: Counts;
  children: React.ReactNode;
  path?: string;
  last?: string | null;
  enabled?: string[];
}) {
  const L = getLang();
  const role = t(profile.role === 'admin' ? 'Admin' : profile.role === 'manager' ? 'Yönetici' : 'Kullanıcı', L);
  const meta = (a: (typeof APPS)[number]): SApp => ({ key: a.key, name: t(a.name, L), icon: a.icon, tone: a.tone, home: a.home, group: a.group ? APP_GROUPS[a.group]?.name : undefined });

  // Her modülün menüsü: başlıklar çevrilir, görme yetkisi olmayan modüllerin satırları gizlenir.
  const menus: Record<string, SGroup[]> = {};
  for (const a of APPS) {
    const groups = a.groups(counts).map((g) => ({ ...g, title: g.title ? t(g.title, L) : g.title, items: g.items.map((it) => ({ ...it, label: t(it.label, L) })) }));
    menus[a.key] = hidden?.length
      ? groups.map((g) => ({ ...g, items: g.items.filter((it) => { const m = modOfPath(it.href.split('?')[0]); return !m || !hidden.includes(m.key); }) })).filter((g) => g.items.length)
      : groups;
  }

  return (
    <ShellFrame
      menus={menus}
      apps={APPS.filter((a) => !enabled || enabled.includes(a.key)).map(meta)}
      all={APPS.map(meta)}
      user={{ name: displayName(profile), role }}
      isAdmin={profile.role === 'admin'}
      pending={counts.pending}
      notif={counts.notif}
      lang={L}
      version={`Sürüm v${ver}${sha ? `·${sha}` : ''} · ${built}`}
      last={last}
      orgName={orgName}
      banner={<>{profile.read_only && <p role="status" className="border-b border-border bg-surface-2 px-4 py-1.5 text-center text-[12px] text-gold">Salt okunur deneme hesabı: her şeyi görebilirsiniz, veri ekleyemez ve değiştiremezsiniz.</p>}<Suspense fallback={null}><ErrorBanner /><OkBanner /><FormKeeper /></Suspense><Suspense fallback={null}><OrgBar /></Suspense></>}
    >
      {children}
    </ShellFrame>
  );
}

export function PageHead({ title, kicker, children, status, back, meta, cells, sub }: { title: string; kicker?: string; children?: React.ReactNode; status?: React.ReactNode; back?: { href: string; label: string }; meta?: React.ReactNode; cells?: [React.ReactNode, React.ReactNode][]; sub?: React.ReactNode }) {
  return <Antet title={t(title)} kicker={kicker} back={back} status={status} meta={meta} cells={cells} sub={sub} actions={children} />;
}
