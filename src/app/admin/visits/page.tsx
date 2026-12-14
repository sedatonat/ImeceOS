import { PageHead } from '@/components/Shell';
import { Bar, Donut, Empty, Section, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import AutoRefresh from '@/components/AutoRefresh';
import { requireAdmin } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { tx, uiLang, uiLocale } from '@/lib/tx';

type Count = { name: string; n: number };
type Totals = { sessions: number; visitors: number; views: number; seconds: number; per_session: number; bounce: number; guest_accounts: number };
type Report = {
  now: Totals; before: Totals; returning: number;
  daily: { day: string; sessions: number; views: number }[];
  hours: { dow: number; hour: number; n: number }[];
  sources: Count[]; devices: Count[]; countries: Count[];
  pages: { name: string; n: number; visitors: number; seconds: number | null; exits: number }[];
  flow: { first: string; second: string; n: number }[];
};
type Live = {
  online: number; last30: number; pages: Count[]; sources: Count[]; devices: Count[];
  visitors: { visitor: string; last: string; views: number; device: string; country: string; source: string }[];
  events: { at: string; path: string; device: string; country: string }[];
};

const num = (n: number) => n.toLocaleString(uiLocale());
const share = (n: number, total: number) => `${num(Math.round((n / Math.max(1, total)) * 1000) / 10)}%`;
const time = (s: number | null) => (s === null ? '—' : s < 60 ? tx('{n} s', { n: Math.round(s) }) : tx('{m} min {s} s', { m: Math.floor(s / 60), s: Math.round(s % 60) }));
const source = (s: string) => s || tx('Direct');
const device = (d: string) => (d === 'mobile' ? tx('Phone') : d === 'tablet' ? tx('Tablet') : tx('Desktop'));
const country = (c: string) => (c ? new Intl.DisplayNames([uiLang()], { type: 'region' }).of(c) ?? c : tx('Unknown'));
const TONES: Tone[] = ['gold', 'info', 'ok'];

/** Change against the previous period of the same length. */
function change(now: number, before: number) {
  if (!before) return tx('No earlier data');
  const p = Math.round(((now - before) / before) * 100);
  return tx('{p}% against the previous period', { p: p > 0 ? `+${p}` : String(p) });
}

/** Named counts with a proportion bar. */
function Rows({ rows }: { rows: { label: string; n: number; note?: string }[] }) {
  if (!rows.length) return <Empty compact title={tx('No visits yet')} />;
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="text-[13px]">
          <p className="mb-1 flex justify-between gap-3"><span className="min-w-0 truncate" title={r.label}>{r.label}</span><span className="shrink-0 tabular-nums">{r.note && <span className="me-2 text-muted">{r.note}</span>}<b>{num(r.n)}</b></span></p>
          <Bar value={r.n} max={max} h={4} />
        </li>
      ))}
    </ul>
  );
}

/** One column per day. */
function Days({ rows }: { rows: { day: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
  return (
    <div>
      <div className="flex h-32 items-end gap-px">
        {rows.map((r) => <span key={r.day} title={`${label(r.day)}: ${num(r.n)}`} className="min-w-0 flex-1 rounded-sm bg-gold" style={{ height: `${r.n ? Math.max(3, (r.n / max) * 100) : 1}%` }} />)}
      </div>
      {rows.length > 1 && <p className="mt-1 flex justify-between text-[11px] text-muted"><span>{label(rows[0].day)}</span><span>{label(rows[rows.length - 1].day)}</span></p>}
    </div>
  );
}

/** Views by weekday and hour (Istanbul time). */
function HourMap({ cells }: { cells: Report['hours'] }) {
  if (!cells.length) return <Empty compact title={tx('No visits yet')} />;
  const max = Math.max(...cells.map((c) => c.n));
  const at = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.n]));
  // 1 January 2024 was a Monday.
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i, 12)).toLocaleDateString(uiLocale(), { weekday: 'short' }));
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px] space-y-1 text-[10px] text-muted">
        {days.map((d, i) => (
          <div key={d} className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] items-center gap-1">
            <span>{d}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const n = at.get(`${i + 1}-${h}`) ?? 0;
              return <span key={h} title={`${d} ${h}:00 · ${num(n)}`} className={`h-4 rounded-sm ${n ? 'bg-gold' : 'bg-surface-2'}`} style={n ? { opacity: 0.25 + (0.75 * n) / max } : undefined} />;
            })}
          </div>
        ))}
        <div className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] gap-1"><span />{Array.from({ length: 24 }, (_, h) => <span key={h}>{h % 3 === 0 ? h : ''}</span>)}</div>
      </div>
    </div>
  );
}

const DeviceDonut = ({ rows }: { rows: Count[] }) => (rows.length
  ? <Donut unit={tx('sessions')} parts={rows.map((r, i) => ({ label: device(r.name), v: r.n, tone: TONES[i % 3] }))} />
  : <Empty compact title={tx('No visits yet')} />);

export default async function Visits({ searchParams }: { searchParams: { tab?: string; days?: string } }) {
  const { supabase } = await requireAdmin();
  const tab = ['live', 'traffic', 'behaviour'].includes(searchParams.tab ?? '') ? searchParams.tab! : 'overview';
  const days = [7, 30, 90, 365].includes(Number(searchParams.days)) ? Number(searchParams.days) : 30;
  const head = <PageHead title={tx('Site visits')} kicker={tx('Admin')} sub={tx('Visits by signed-out people and visitors without an account. Signed-in staff are not counted. No cookie, IP address or name is kept. Counting started on the day this screen was added.')} />;

  const { data: allowed } = await supabase.rpc('can_read_site_stats');
  if (!allowed) return <div>{head}<div className="p-4 sm:p-6"><Empty title={tx('Only installation administrators can see this report')} /></div></div>;

  const tabs = <StatusTabs cur={tab} href={(k) => `?tab=${k}&days=${days}`} tabs={[{ k: 'overview', l: tx('Overview') }, { k: 'live', l: tx('Live') }, { k: 'traffic', l: tx('Traffic') }, { k: 'behaviour', l: tx('Behaviour') }]} />;
  const { data, error } = tab === 'live' ? await supabase.rpc('site_live') : await supabase.rpc('site_report', { p_days: days });
  if (error || !data) return <div>{head}<div className="space-y-4 p-4 sm:p-6">{tabs}<Empty title={tx('The report could not be read')} text={error?.message} /></div></div>;

  if (tab === 'live') {
    const l = data as Live;
    return (
      <div>{head}
        <div className="space-y-4 p-4 sm:p-6">
          {tabs}
          <AutoRefresh seconds={30} />
          <StatGrid cols={3}>
            <Stat label={tx('Online now')} value={num(l.online)} sub={tx('Last 5 minutes')} tone="ok" />
            <Stat label={tx('Visitors, last 30 minutes')} value={num(l.last30)} sub={tx('This screen refreshes every 30 seconds')} />
            <Stat label={tx('Pages opened, last 30 minutes')} value={num(l.pages.reduce((a, p) => a + p.n, 0))} />
          </StatGrid>
          <div className="grid gap-4 lg:grid-cols-3">
            <Section title={tx('Pages being viewed')}><Rows rows={l.pages.map((p) => ({ label: p.name, n: p.n }))} /></Section>
            <Section title={tx('Traffic source')}><Rows rows={l.sources.map((p) => ({ label: source(p.name), n: p.n }))} /></Section>
            <Section title={tx('Device')}><DeviceDonut rows={l.devices} /></Section>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title={tx('Latest visitors')} sub={tx('Last 7 days')} pad={false}>
              {l.visitors.length ? <div className="overflow-x-auto"><table className="tbl min-w-full">
                <thead><tr><th>{tx('Visitor')}</th><th>{tx('Country')}</th><th>{tx('Device')}</th><th>{tx('Source')}</th><th className="!text-end">{tx('Pages')}</th><th>{tx('Last seen')}</th></tr></thead>
                <tbody>{l.visitors.map((v) => <tr key={v.visitor}><td className="font-mono text-[12px]">#{v.visitor.slice(0, 4)}</td><td>{country(v.country)}</td><td>{device(v.device)}</td><td>{source(v.source)}</td><td className="text-end tabular-nums">{num(v.views)}</td><td className="text-muted">{fmtDateTime(v.last)}</td></tr>)}</tbody>
              </table></div> : <Empty compact title={tx('No visits yet')} />}
            </Section>
            <Section title={tx('Live activity')} pad={false}>
              {l.events.length ? <div className="overflow-x-auto"><table className="tbl min-w-full">
                <thead><tr><th>{tx('Time')}</th><th>{tx('Page')}</th><th>{tx('Device')}</th><th>{tx('Country')}</th></tr></thead>
                <tbody>{l.events.map((e, i) => <tr key={i}><td className="text-muted">{fmtDateTime(e.at)}</td><td className="max-w-[260px] truncate">{e.path}</td><td>{device(e.device)}</td><td>{country(e.country)}</td></tr>)}</tbody>
              </table></div> : <Empty compact title={tx('No visits yet')} />}
            </Section>
          </div>
        </div>
      </div>
    );
  }

  const r = data as Report;
  const t = r.now, b = r.before;
  const periods = (
    <nav aria-label={tx('Period')} className="flex flex-wrap gap-2 text-[12px]">
      {([[7, tx('Last 7 days')], [30, tx('Last 30 days')], [90, tx('Last 90 days')], [365, tx('Last 12 months')]] as const).map(([n, l]) => (
        <a key={n} href={`?tab=${tab}&days=${n}`} aria-current={n === days ? 'true' : undefined} className={`rounded-full border px-3 py-1 ${n === days ? 'border-gold bg-gold/10 text-gold' : 'border-border text-muted hover:text-ink'}`}>{l}</a>
      ))}
    </nav>
  );

  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        {tabs}
        {periods}
        {tab === 'overview' && <>
          <StatGrid>
            <Stat label={tx('Sessions')} value={num(t.sessions)} sub={change(t.sessions, b.sessions)} spark={r.daily.slice(-14).map((d) => d.sessions)} />
            <Stat label={tx('Unique visitors')} value={num(t.visitors)} sub={change(t.visitors, b.visitors)} />
            <Stat label={tx('Page views')} value={num(t.views)} sub={change(t.views, b.views)} spark={r.daily.slice(-14).map((d) => d.views)} />
            <Stat label={tx('Entries without an account')} value={num(t.guest_accounts)} sub={change(t.guest_accounts, b.guest_accounts)} />
          </StatGrid>
          <Section title={tx('Sessions by day')}><Days rows={r.daily.map((d) => ({ day: d.day, n: d.sessions }))} /></Section>
          <Section title={tx('Busiest hours')} sub={tx('Page views by weekday and hour, Istanbul time')}><HourMap cells={r.hours} /></Section>
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title={tx('Most viewed pages')}><Rows rows={r.pages.slice(0, 6).map((p) => ({ label: p.name, n: p.n }))} /></Section>
            <Section title={tx('Top sources')}><Rows rows={r.sources.slice(0, 6).map((p) => ({ label: source(p.name), n: p.n }))} /></Section>
          </div>
        </>}
        {tab === 'traffic' && <>
          <StatGrid>
            <Stat label={tx('Sessions')} value={num(t.sessions)} sub={change(t.sessions, b.sessions)} />
            <Stat label={tx('Unique visitors')} value={num(t.visitors)} sub={change(t.visitors, b.visitors)} />
            <Stat label={tx('New visitors')} value={num(t.visitors - r.returning)} sub={share(t.visitors - r.returning, t.visitors)} />
            <Stat label={tx('Returning visitors')} value={num(r.returning)} sub={share(r.returning, t.visitors)} />
          </StatGrid>
          <Section title={tx('Sessions by day')}><Days rows={r.daily.map((d) => ({ day: d.day, n: d.sessions }))} /></Section>
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title={tx('Traffic source')}><Rows rows={r.sources.map((p) => ({ label: source(p.name), n: p.n, note: share(p.n, t.sessions) }))} /></Section>
            <Section title={tx('Country')}><Rows rows={r.countries.map((p) => ({ label: country(p.name), n: p.n, note: share(p.n, t.sessions) }))} /></Section>
            <Section title={tx('Device')}><DeviceDonut rows={r.devices} /></Section>
          </div>
        </>}
        {tab === 'behaviour' && <>
          <StatGrid cols={3}>
            <Stat label={tx('Average session length')} value={time(t.seconds)} sub={change(t.seconds, b.seconds)} />
            <Stat label={tx('Pages per session')} value={num(t.per_session)} sub={change(t.per_session, b.per_session)} />
            <Stat label={tx('One-page sessions')} value={`${num(t.bounce)}%`} sub={tx('Previous period: {v}%', { v: num(b.bounce) })} />
          </StatGrid>
          <Section title={tx('Pages')} sub={tx('Time on a page is measured until the next page; the last page of a session has none.')} pad={false}>
            {r.pages.length ? <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>{tx('Page')}</th><th className="!text-end">{tx('Views')}</th><th className="!text-end">{tx('Unique visitors')}</th><th className="!text-end">{tx('Average time')}</th><th className="!text-end">{tx('Exit rate')}</th></tr></thead>
              <tbody>{r.pages.map((p) => <tr key={p.name}><td className="max-w-[360px] truncate" title={p.name}>{p.name}</td><td className="text-end tabular-nums">{num(p.n)}</td><td className="text-end tabular-nums">{num(p.visitors)}</td><td className="text-end tabular-nums">{time(p.seconds)}</td><td className="text-end tabular-nums">{share(p.exits, p.n)}</td></tr>)}</tbody>
            </table></div> : <Empty compact title={tx('No visits yet')} />}
          </Section>
          <Section title={tx('First two steps')} sub={tx('Which page visitors open first, and where they go next')} pad={false}>
            {r.flow.length ? <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>{tx('First page')}</th><th>{tx('Second page')}</th><th className="!text-end">{tx('Sessions')}</th></tr></thead>
              <tbody>{r.flow.map((f) => <tr key={`${f.first} ${f.second}`}><td className="max-w-[280px] truncate">{f.first}</td><td className="max-w-[280px] truncate">{f.second}</td><td className="text-end tabular-nums">{num(f.n)}</td></tr>)}</tbody>
            </table></div> : <Empty compact title={tx('No visits yet')} />}
          </Section>
        </>}
      </div>
    </div>
  );
}
