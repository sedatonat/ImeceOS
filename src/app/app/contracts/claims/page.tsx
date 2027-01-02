import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { CalendarPlus, HandCoins, Hourglass, TriangleAlert } from 'lucide-react';
import DateField from '@/components/DateField';
import { Empty, Field, Section, SidePanel, Stat, StatGrid, StatusTabs, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum } from '@/lib/format';
import { CLAIM_STATUS, lossOf, stagesOf, STEP_NAME, type Claim, type Stage } from '@/lib/claims';
import { leftOf, loadClaimMoney, loadPeople, loadProjectNames } from '@/lib/claims-server';
import { ORIGIN_TR } from '@/lib/finance';
import { fetchAll } from '@/lib/fetch-all';
import { istDay, todayIst } from '@/lib/day';
import { tx, uiLocale } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { openClaim, startClock } from '../actions';
import { Left, ProjectPick, ProjectSelect } from '../parts';

type Row = Claim & { owner_id: string | null; created_by: string | null; evidence: number; eot_days: number | null; eot_granted_days: number | null; form: any };
const SEG: Record<Stage['state'], string> = { done: 'bg-ok', late: 'bg-warn', current: 'bg-gold', todo: 'bg-border', bad: 'bg-danger' };
const short = (n: number) => new Intl.NumberFormat(uiLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** All claims with the stage each one has reached, what is next and by when. */
export default async function Claims(props: { searchParams: Promise<{ p?: string; tab?: string; new?: string; title?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['fin_change_events']);
  const today = todayIst(), { data: org } = await supabase.rpc('current_org');
  const [{ data }, { data: loose }, projects, people, { data: can }] = await Promise.all([
    fetchAll<Row>(() => { const q = supabase.from('v_ct_claims').select('*'); return searchParams.p ? q.eq('project_id', searchParams.p) : q; }),
    (() => { const q = supabase.from('fin_change_events').select('id, project_id, number, title, created_at').eq('status', 'open').is('aware_date', null).eq('claim_status', 'none').order('created_at', { ascending: false }).limit(30); return searchParams.p ? q.eq('project_id', searchParams.p) : q; })(),
    loadProjectNames(supabase), loadPeople(supabase), supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.claims.change' }),
  ]);
  const money = await loadClaimMoney(supabase, data.map((d) => d.id));
  const G: Record<string, (r: Row) => boolean> = { us: (r) => !!r.step && r.step !== 'answer', them: (r) => r.step === 'answer', settled: (r) => !r.step, all: () => true };
  const tab = searchParams.tab && G[searchParams.tab] ? searchParams.tab : data.some(G.us) ? 'us' : 'all';
  const rows = data.filter(G[tab]).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.number.localeCompare(b.number));
  const late = data.filter((r) => r.step && r.step !== 'answer' && r.due && r.due < today), sum = (k: 'eot_days' | 'eot_granted_days') => data.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const per = new Map<string, { asked: number; agreed: number }>();
  for (const m of Array.from(money.values())) if (m.asked) { const x = per.get(m.currency || '—') ?? { asked: 0, agreed: 0 }; x.asked += m.asked; x.agreed += m.agreed; per.set(m.currency || '—', x); }
  const top = Array.from(per).sort((a, b) => b[1].asked - a[1].asked), qs = (o: Record<string, string | undefined>) => { const u = new URLSearchParams(); Object.entries({ p: searchParams.p, tab, ...o }).forEach(([k, v]) => v && u.set(k, v)); return `/app/contracts/claims?${u}`; };
  return (
    <div>
      <PageTitle title={tx('Claims')} sub={tx('From the day we became aware to the answer: where each claim stands and what is next')}>
        <ProjectPick list={projects.list} cur={searchParams.p} keep={{ tab: searchParams.tab }} />
        {can && <Link href={qs({ new: '1' })} scroll={false} className="btn-gold">{tx('Open a claim')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('Waiting for us')} value={data.filter(G.us).length} icon={Hourglass} href={qs({ tab: 'us' })} sub={tx('{n} waiting for the other side', { n: data.filter(G.them).length })} />
          <Stat label={tx('Our time has passed')} value={late.length} tone={late.length ? 'danger' : 'ok'} icon={TriangleAlert} sub={late[0] ? `${late[0].number} · ${late[0].title}` : tx('Nothing is late')} />
          <Stat label={tx('Extra time asked')} value={tx('{n} days', { n: sum('eot_days') })} icon={CalendarPlus} sub={tx('{n} days granted so far', { n: sum('eot_granted_days') })} />
          <Stat label={tx('Extra payment asked')} value={top[0] ? `${short(top[0][1].asked)} ${top[0][0]}` : '—'} icon={HandCoins} sub={top.length > 1 ? top.slice(1).map(([c, v]) => `${short(v.asked)} ${c}`).join(' · ') : top.length ? tx('{a} agreed', { a: `${short(top[0][1].agreed)} ${top[0][0]}` }) : tx('No amounts to show')} />
        </StatGrid>
        <StatusTabs cur={tab} href={(k) => qs({ tab: k })} tabs={[{ k: 'us', l: tx('Waiting for us'), n: data.filter(G.us).length }, { k: 'them', l: tx('Waiting for them'), n: data.filter(G.them).length }, { k: 'settled', l: tx('Ended'), n: data.filter(G.settled).length }, { k: 'all', l: tx('Everything'), n: data.length }]} />
        <div className="card overflow-x-auto"><table className="tbl min-w-full">
          <thead><tr><th>{tx('Claim')}</th><th>{tx('Where it stands')}</th><th>{tx('Next')}</th><th className="num">{tx('Days asked / granted')}</th><th className="num">{tx('Asked / agreed')}</th><th className="num">{tx('Evidence')}</th><th>{tx('In charge')}</th></tr></thead>
          <tbody>{rows.map((r) => {
            const p = projects.of(r.project_id), stages = stagesOf(r, today), m = money.get(r.id), left = leftOf(r.due, today);
            return (
              <tr key={r.id}>
                <td className="min-w-[230px]"><Link href={`/app/contracts/claims/${r.id}`} className="font-medium hover:text-gold">{r.title}</Link><span className="block text-[11px] text-muted">{r.number}{p ? ` · ${p.job_no} · ${p.name}` : ''}</span></td>
                <td className="min-w-[190px]"><span className="flex gap-1">{stages.map((s) => <span key={s.key} title={`${s.label}${s.on ? ` · ${fmtDay(s.on)}` : s.due ? ` · ${tx('by {d}', { d: fmtDay(s.due) })}` : ''}`} className={`h-2 flex-1 rounded-full ${SEG[s.state]}`} />)}</span><span className="mt-1 block text-[12px] text-muted">{CLAIM_STATUS[r.claim_status]}</span></td>
                <td className="min-w-[210px]">{r.step ? <>{r.due ? <Left days={left} /> : null}<span className="mt-0.5 block text-[13px] font-medium">{STEP_NAME[r.step]}</span><span className="block text-[11px] text-muted">{r.due ? lossOf({ kind: 'claim', step: r.step }, r.form) : tx('Enter the date the claim was sent, so that their time can be followed.')}</span></> : <span className="text-[13px] text-muted">—</span>}</td>
                <td className="num whitespace-nowrap">{r.eot_days || r.eot_granted_days ? `${fmtNum(r.eot_days ?? 0, 0)} / ${fmtNum(r.eot_granted_days ?? 0, 0)}` : '—'}</td>
                <td className="num whitespace-nowrap">{m?.asked ? <>{short(m.asked)} / {short(m.agreed)} <span className="text-[11px] text-muted">{m.currency}</span></> : '—'}</td>
                <td className={`num ${r.evidence ? '' : 'text-danger'}`}>{r.evidence}</td>
                <td className="whitespace-nowrap text-[13px]">{people.name(r.owner_id ?? r.created_by)}</td>
              </tr>);
          })}</tbody>
        </table>{!rows.length && <Empty title={tx('No claims here')} />}</div>
        {!!loose?.length && (
          <Section title={tx('Change events without a day we became aware')} sub={tx('No clock runs for them. Enter the day and the notice period starts.')} pad={false}>
            <ul className="divide-y divide-border/60">{loose.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-[13px]"><Link href={`/app/cost/changes/${e.id}`} className="min-w-0 flex-1 truncate hover:text-gold">{e.title}<span className="text-[11px] text-muted"> · {e.number} · {projects.of(e.project_id)?.job_no}</span></Link>
                {can && <May write={may('fin_change_events')} hide><form action={startClock} className="flex items-center gap-2"><input type="hidden" name="id" value={e.id} /><DateField name="aware_date" required defaultValue={istDay(e.created_at)} className="input !w-40 !py-1" /><button className="btn-ghost !py-1">{tx('Start the clock')}</button></form></May>}</li>))}</ul>
          </Section>)}
      </div>
      {searchParams.new && can && (
        <SidePanel title={tx('Open a claim')} sub={tx('It is also listed under change management; nothing is entered twice.')} close={qs({ new: undefined })}>
          <form action={openClaim} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tx('Project')} required wide><ProjectSelect list={projects.list} value={searchParams.p} required /></Field>
            <Field label={tx('What happened (title)')} required wide><input name="title" required maxLength={200} defaultValue={searchParams.title} className="input" placeholder={tx('Access road closed by the client')} /></Field>
            <Field label={tx('Day we became aware')} required hint={tx('The notice period of the contract starts on this day.')}><DateField name="aware_date" required defaultValue={today} /></Field>
            <Field label={tx('Cause')}><select name="origin" defaultValue="SITE" className="input">{Object.entries(ORIGIN_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Description')} wide><textarea name="description" rows={4} className="input" /></Field>
            <button className="btn-gold sm:col-span-2">{tx('Open')}</button>
          </form>
        </SidePanel>)}
    </div>
  );
}
