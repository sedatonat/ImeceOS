import { canWrite } from '@/lib/rights';
import { tx, L } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { saveDaily } from '../actions';
import { Field, SDot, StatusPill, SectionBar, type Tone, May } from '@/components/ui';
import { withOk } from '@/lib/fail';
import { only } from '@/lib/only';
import { todayIst } from '@/lib/day';

/** New report: saved with its own action (site/actions.ts); the common success banner shows on return. */
async function createDaily(f: FormData) {
  'use server';
  await withOk(() => saveDaily(f), tx('Daily report created. Add the work done and items, then send it.'));
}

// Keys are the stored values; only the labels are translated.
const WEATHER: Record<string, string> = L({ 'Açık': 'Sunny', 'Parçalı bulutlu': 'Partly cloudy', 'Kapalı': 'Overcast', 'Yağmurlu': 'Rainy', 'Karlı': 'Snowy', 'Sisli': 'Foggy', 'Fırtına': 'Storm' });
const DST: Record<string, [string, Tone]> = L({ draft: ['Draft', 'muted'], submitted: ['Sent off', 'warn'], approved: ['Signed off', 'ok'] });
const WD = L(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

/** Reports on the list at first; the rest waits behind a link. */
const SHOWN = 40;
export default async function Gunluk(props: { searchParams: Promise<{ p?: string; d?: string; all?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['daily_reports:create']);
  let q: any = supabase.from('daily_reports').select('id, project_id, report_date, weather, work_stopped_hours, status, projects(job_no)').order('report_date', { ascending: false }).order('id').limit(searchParams.all ? 200 : SHOWN);
  if (searchParams.p) q = q.eq('project_id', searchParams.p);
  const [{ data: rows }, { data: projects }] = await Promise.all([q, supabase.from('projects').select('id, job_no, name').order('job_no')]);
  // The people of the days on the list only: the whole register is far longer than one answer.
  const oldest = rows?.[rows.length - 1]?.report_date;
  let t: any = supabase.from('timesheets').select('project_id, work_date, headcount, hours, overtime_hours').gte('work_date', oldest ?? todayIst()).order('id').limit(20000);
  if (searchParams.p) t = t.eq('project_id', searchParams.p);
  const { data: ts } = (oldest ? await t : { data: [] }) as { data: { project_id: string; work_date: string; headcount: number; hours: number; overtime_hours: number }[] | null };
  const mh = (p: string, d: string) => (ts ?? []).filter((t) => t.project_id === p && t.work_date === d).reduce((a, t) => a + t.headcount * (Number(t.hours) + Number(t.overtime_hours)), 0);
  // Board item 44 remainder: calendar strip — last 21 days in the selected project; "missing" if there is no report (except Sunday).
  const sel = searchParams.p ?? projects?.[0]?.id;
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Istanbul' }));
  const days = Array.from({ length: 21 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - (20 - i)); return d; });
  const from = new Date(today); from.setDate(from.getDate() - 60);
  const { data: strip } = sel ? await supabase.from('daily_reports').select('id, report_date, status').eq('project_id', sel).gte('report_date', iso(from)).order('report_date').order('id') : { data: [] };
  const byDay = new Map((strip ?? []).map((r) => [r.report_date as string, r]));
  // Days count as missing from the first report on: a project that has just started owes nothing for the weeks before.
  const began = Array.from(byDay.keys()).sort()[0] as string | undefined, owed = (d: Date) => d.getDay() !== 0 && iso(d) < iso(today) && !!began && iso(d) > began && !byDay.has(iso(d));
  const missing = days.filter(owed).length;
  const hc = (p: string, d: string) => (ts ?? []).filter((t) => t.project_id === p && t.work_date === d).reduce((a, t) => a + t.headcount, 0);
  return (
    <div>
      <PageHead title={tx('Daily site report')} kicker={tx('Weather · manpower · equipment · work done · delay · incident · visitor · tomorrow\'s plan')} />
      <div className="px-4 pt-4 sm:px-6 sm:pt-6">
        <section className="card overflow-hidden">
          <SectionBar title={tx('Last 21 days')} sub={!began ? tx('No reports yet.') : missing ? tx('Report missing on {v0} working days · click a day: open the report or create one with that date', { v0: missing }) : tx('All working days have a report')}
            action={<form className="flex items-center gap-2"><select name="p" defaultValue={sel} className="input !w-56 !py-1 text-[12px]">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-ghost !py-1 text-[12px]">{tx('Show')}</button></form>} />
          <div className="flex gap-1.5 overflow-x-auto p-3">
            {days.map((d) => {
              const k = iso(d), r: any = byDay.get(k), sun = d.getDay() === 0, fut = k > iso(today), isToday = k === iso(today);
              const st = r ? DST[r.status] ?? [r.status, 'info' as Tone] : null;
              const href = r ? `/app/site/daily/${r.id}` : `/app/site/daily?p=${sel ?? ''}&d=${k}`;
              const tone: Tone = st ? st[1] : owed(d) ? 'danger' : 'muted';
              return (
                <a key={k} href={href} title={`${fmtDate(k)} · ${st ? st[0] : sun ? tx('Sunday') : owed(d) ? tx('No report') : ''}`}
                  className={`flex w-12 shrink-0 flex-col items-center gap-1 rounded-xl border py-2 text-center transition hover:border-layer/60 ${isToday ? 'border-layer bg-surface' : 'border-border'} ${sun ? 'opacity-50' : ''}`}>
                  <span className="font-mono text-[10px] uppercase text-muted">{WD[d.getDay()]}</span>
                  <span className="num text-[15px] font-semibold">{d.getDate()}</span>
                  <SDot tone={tone} />
                </a>);
            })}
          </div>
          <div className="flex flex-wrap gap-4 border-t border-border px-4 py-2 text-[11px] text-muted">
            {(['ok', 'warn', 'muted', 'danger'] as Tone[]).map((t) => <span key={t} className="flex items-center gap-1.5"><SDot tone={t} />{t === 'ok' ? tx('Signed off') : t === 'warn' ? tx('Sent off') : t === 'muted' ? tx('Draft / Sunday / today') : tx('Missing')}</span>)}
          </div>
        </section>
      </div>
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <May write={may('daily_reports:create')}><form action={createDaily} className="card space-y-3 p-4">
          <p className="font-semibold">{tx('New daily report')}</p>
          {/* Every field has a visible label (a placeholder does not replace a label; it disappears when typing). */}
          <Field label={tx('Project')} required><select name="project_id" required defaultValue={sel ?? only(projects)} className="input">{!sel && <option value="" disabled>{tx('Choose a project')}</option>}{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
          <Field label={tx('Report date')} required><DateField name="report_date" required defaultValue={searchParams.d ?? iso(today)} className="input" /></Field>
          <Field label={tx('Weather conditions')}><select name="weather" className="input"><option value="">—</option>{Object.entries(WEATHER).map(([w, l]) => <option key={w} value={w}>{l}</option>)}</select></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label={tx('Lowest °C')}><input name="temp_min" inputMode="decimal" className="input" /></Field>
            <Field label={tx('Highest °C')}><input name="temp_max" inputMode="decimal" className="input" /></Field>
            <Field label={tx('Wind')}><input name="wind" placeholder={tx('e.g. 20 km/h NW')} className="input" /></Field>
          </div>
          <Field label={tx('Stoppage (hours)')} hint={tx('Time not worked due to weather or other reasons')}><input name="work_stopped_hours" inputMode="decimal" placeholder="0" className="input" /></Field>
          <button className="btn-gold w-full">{tx('Create and go to detail')}</button>
          <p className="text-[12px] text-muted">{tx('Manpower comes from timesheets, equipment from usage records, HSE incidents and inspections from their registers into the report automatically.')}</p>
        </form></May>
        <section className="card overflow-x-auto p-3 lg:col-span-2">
          <table className="tbl"><thead><tr><th>{tx('Date')}</th><th>{tx('Project')}</th><th>{tx('Weather')}</th><th className="text-end">{tx('Headcount')}</th><th className="text-end">{tx('Man-hours')}</th><th className="text-end">{tx('Stop h')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{(rows ?? []).map((r: any) => <tr key={r.id}><td><Link href={`/app/site/daily/${r.id}`} className="text-gold">{fmtDate(r.report_date)}</Link></td><td>{r.projects?.job_no}</td><td>{WEATHER[r.weather] ?? r.weather}</td><td className="text-end">{hc(r.project_id, r.report_date)}</td><td className="text-end">{fmtNum(mh(r.project_id, r.report_date), 0)}</td><td className="text-end">{fmtNum(r.work_stopped_hours, 1)}</td><td><StatusPill s={r.status} label={DST[r.status]?.[0] ?? r.status} /></td></tr>)}</tbody></table>
          {!rows?.length && <p className="p-3 text-sm text-muted">{tx('No reports yet.')}</p>}
          {!searchParams.all && rows?.length === SHOWN && <p className="p-3 text-[13px]"><Link href={`/app/site/daily?all=1${searchParams.p ? `&p=${searchParams.p}` : ''}`} scroll={false} className="text-gold hover:underline">{tx('Show older reports')}</Link></p>}
        </section>
      </div>
    </div>
  );
}
