import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { Days, HourMap, num, Rows, share } from '@/components/StatParts';
import { requireAdmin } from '@/lib/session';
import { appByKey } from '@/lib/apps';
import { fmtDateTime } from '@/lib/format';
import { tx } from '@/lib/tx';

type Totals = { users: number; seconds: number; views: number };
type Report = {
  now: Totals; before: Totals; members: number;
  daily: { day: string; users: number; views: number }[];
  hours: { dow: number; hour: number; n: number }[];
  modules: { name: string; seconds: number; views: number; users: number }[];
  screens: { name: string; module: string; views: number; users: number; seconds: number }[];
};
type Person = { name: string; department: string; active_days: number; workdays: number; seconds: number; peak_hour: number | null; top_screen: string | null; last_at: string | null };

const hours = (s: number) => (s < 60 ? tx('{n} s', { n: Math.round(s) }) : s < 3600 ? tx('{n} min', { n: Math.round(s / 60) }) : tx('{h} h {m} min', { h: Math.floor(s / 3600), m: Math.round((s % 3600) / 60) }));
const AREAS: Record<string, string> = { area_home: 'Module picker', area_org: 'Organisation structure', area_account: 'My account', area_management: 'Management boards' };
const isArea = (k: string) => k in AREAS || k === 'other';
const moduleName = (k: string) => appByKey(k)?.name ?? (AREAS[k] ? tx(AREAS[k]) : tx('Other'));
const hourRange = (h: number | null) => (h === null ? '—' : `${String(h).padStart(2, '0')}–${String((h + 1) % 24).padStart(2, '0')}`);
function change(now: number, before: number) {
  if (!before) return tx('No earlier data');
  const p = Math.round(((now - before) / before) * 100);
  return tx('{p}% against the previous period', { p: p > 0 ? `+${p}` : String(p) });
}

export default async function Usage(props: { searchParams: Promise<{ tab?: string; days?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireAdmin();
  const tab = searchParams.tab === 'people' ? 'people' : 'modules';
  const days = [7, 30, 90, 365].includes(Number(searchParams.days)) ? Number(searchParams.days) : 30;
  const head = <PageHead title={tx('Usage statistics')} kicker={tx('Admin')} sub={tx('Which modules and screens signed-in people use, for how long and at what hours. Only the screen address and active seconds are kept, never what a person typed or saw. Counting started on the day this screen was added.')} />;

  const { data: allowed } = await supabase.rpc('can_read_site_stats');
  if (!allowed) return <div>{head}<div className="p-4 sm:p-6"><Empty title={tx('Only installation administrators can see this report')} /></div></div>;

  const tabs = <StatusTabs cur={tab} href={(k) => `?tab=${k}&days=${days}`} tabs={[{ k: 'modules', l: tx('Modules and screens') }, { k: 'people', l: tx('People') }]} />;
  const periods = (
    <nav aria-label={tx('Period')} className="flex flex-wrap gap-2 text-[12px]">
      {([[7, tx('Last 7 days')], [30, tx('Last 30 days')], [90, tx('Last 90 days')], [365, tx('Last 12 months')]] as const).map(([n, l]) => (
        <a key={n} href={`?tab=${tab}&days=${n}`} aria-current={n === days ? 'true' : undefined} className={`rounded-lg border px-3 py-1 ${n === days ? 'border-gold bg-gold/10 text-gold' : 'border-border text-muted hover:text-ink'}`}>{l}</a>
      ))}
    </nav>
  );
  const { data, error } = tab === 'people' ? await supabase.rpc('usage_people', { p_days: days }) : await supabase.rpc('usage_report', { p_days: days });
  if (error || !data) return <div>{head}<div className="space-y-4 p-4 sm:p-6">{tabs}<Empty title={tx('The report could not be read')} text={error?.message} /></div></div>;

  if (tab === 'people') {
    const people = data as Person[];
    const status = (p: Person) => {
      const r = p.workdays ? p.active_days / p.workdays : 0;
      return p.active_days === 0 ? { l: tx('Not signing in'), c: 'text-danger' } : r >= 0.7 ? { l: tx('Strong'), c: 'text-ok' } : r >= 0.4 ? { l: tx('Regular'), c: 'text-info' } : { l: tx('Rare'), c: 'text-warn' };
    };
    return (
      <div>{head}
        <div className="space-y-4 p-4 sm:p-6">
          {tabs}{periods}
          <p className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-[12px] text-muted">{tx('This list shows individual people. It is for planning training and support, not for judging work. Opening it is written to the audit trail, and staff must be told about this use of the figures.')}</p>
          <Section title={tx('People')} pad={false}>
            {people.length ? <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>{tx('User')}</th><th>{tx('Department')}</th><th className="!text-end">{tx('Active days')}</th><th>{tx('Busiest hour')}</th><th>{tx('Most used screen')}</th><th className="!text-end">{tx('Active time')}</th><th>{tx('Last seen')}</th><th>{tx('Status')}</th></tr></thead>
              <tbody>{people.map((p, i) => <tr key={i}><td>{p.name}</td><td>{p.department || '—'}</td><td className="text-end tabular-nums">{p.active_days} / {p.workdays}</td><td className="tabular-nums">{hourRange(p.peak_hour)}</td><td className="max-w-[240px] truncate" title={p.top_screen ?? ''}>{p.top_screen ?? '—'}</td><td className="text-end tabular-nums">{p.seconds ? hours(p.seconds) : '—'}</td><td className="text-muted">{p.last_at ? fmtDateTime(p.last_at) : '—'}</td><td className={status(p).c}>{status(p).l}</td></tr>)}</tbody>
            </table></div> : <Empty compact title={tx('No usage recorded yet')} />}
          </Section>
        </div>
      </div>
    );
  }

  const r = data as Report;
  const mods = r.modules.filter((m) => !isArea(m.name)), areas = r.modules.filter((m) => isArea(m.name));
  const totalSecs = mods.reduce((a, m) => a + m.seconds, 0), areaSecs = areas.reduce((a, m) => a + m.seconds, 0);
  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        {tabs}{periods}
        <StatGrid>
          <Stat label={tx('Active people')} value={num(r.now.users)} sub={tx('{n} of {m} accounts', { n: num(r.now.users), m: num(r.members) })} />
          <Stat label={tx('Active time')} value={hours(r.now.seconds)} sub={change(r.now.seconds, r.before.seconds)} />
          <Stat label={tx('Screens opened')} value={num(r.now.views)} sub={change(r.now.views, r.before.views)} spark={r.daily.slice(-14).map((d) => d.views)} />
          <Stat label={tx('Average per active person')} value={r.now.users ? hours(r.now.seconds / r.now.users) : '—'} sub={tx('In this period')} />
        </StatGrid>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title={tx('Module use')} sub={tx('Active time')}>
            <Rows rows={mods.map((m) => ({ label: moduleName(m.name), n: m.seconds, note: `${share(m.seconds, totalSecs)} · ${tx('{n} people', { n: m.users })}` }))} />
          </Section>
          <Section title={tx('Most opened screens')}>
            <Rows rows={r.screens.slice(0, 10).map((s) => ({ label: s.name, n: s.views, note: moduleName(s.module) }))} />
          </Section>
        </div>
        <Section title={tx('Organisation and common areas')} sub={tx('Not modules: organisation structure, module picker, account and management boards. Active time')}>
          <Rows rows={areas.map((m) => ({ label: moduleName(m.name), n: m.seconds, note: `${share(m.seconds, areaSecs)} · ${tx('{n} people', { n: m.users })}` }))} />
        </Section>
        <Section title={tx('Active people by day')}><Days rows={r.daily.map((d) => ({ day: d.day, n: d.users }))} /></Section>
        <Section title={tx('Busiest hours')} sub={tx('Active half-minutes by weekday and hour, Istanbul time')}><HourMap cells={r.hours} /></Section>
      </div>
    </div>
  );
}
