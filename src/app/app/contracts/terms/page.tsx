import Link from 'next/link';
import { AlarmClock, FileSignature, TrendingUp } from 'lucide-react';
import { Bar, Empty, Pill, SidePanel, Stat, StatGrid } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay, fmtNum, pctText } from '@/lib/format';
import { FORMS, penalty } from '@/lib/claims';
import { loadProjectNames, loadTerms, type TermRow } from '@/lib/claims-server';
import { STATUS_TR } from '@/lib/finance';
import { tx } from '@/lib/tx';
import { PageTitle } from '../../supply-chain/PageTitle';
import { saveTerms } from '../actions';
import TermsForm from './TermsForm';

/** One card per client contract: its time limits, the end of the work against the programme, and what a delay costs. */
export default async function TermsPage(props: { searchParams: Promise<{ id?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive(), { data: org } = await supabase.rpc('current_org');
  const [{ data: contracts }, terms, projects, { data: ends }, { data: events }, { data: can }, { data: sees }] = await Promise.all([
    supabase.from('fin_prime_contracts').select('id, project_id, number, title, client_name, currency, status, start_date, end_date, fin_prime_sov(amount, co_id), fin_prime_cos(status, fin_prime_co_lines(revenue_amount))').neq('status', 'void').order('number').limit(300),
    loadTerms(supabase), loadProjectNames(supabase), supabase.rpc('ct_forecast'),
    supabase.from('fin_change_events').select('project_id, eot_granted_days').gt('eot_granted_days', 0).neq('status', 'void').limit(1000),
    supabase.rpc('has_perm', { p_org: org, p_key: 'contracts.terms.manage' }), supabase.rpc('can_see_price'),
  ]);
  // People who may not see prices still see the time limits: the card then stands on the terms alone.
  const list = (contracts?.length ? contracts : terms.list.map((t) => ({ id: t.contract_id, project_id: t.project_id, number: '', title: '', client_name: null, currency: '', status: 'active', end_date: null, fin_prime_sov: [], fin_prime_cos: [] }))) as any[];
  const finish = new Map(((ends ?? []) as { project_id: string; finish: string | null }[]).map((e) => [e.project_id, e.finish])), by = new Map(terms.list.map((t) => [t.contract_id, t]));
  const cards = list.map((k) => {
    const t = by.get(k.id) as TermRow | undefined, amount = (k.fin_prime_sov ?? []).filter((s: any) => !s.co_id).reduce((a: number, s: any) => a + Number(s.amount), 0);
    const extra = (k.fin_prime_cos ?? []).filter((c: any) => c.status === 'approved').reduce((a: number, c: any) => a + (c.fin_prime_co_lines ?? []).reduce((x: number, l: any) => x + Number(l.revenue_amount), 0), 0);
    const granted = (events ?? []).filter((e) => e.project_id === k.project_id).reduce((a, e) => a + Number(e.eot_granted_days), 0);
    return { k, t, amount, extraPct: amount ? (extra / amount) * 100 : 0, granted, forecast: finish.get(k.project_id) ?? null, pen: penalty({ end: k.end_date, granted, forecast: k.status === 'active' ? finish.get(k.project_id) ?? null : null, amount, ratePct: t?.delay_rate_pct ?? null, capPct: t?.delay_cap_pct ?? null }) };
  }).sort((a, b) => b.pen.days - a.pen.days || String(a.k.number).localeCompare(String(b.k.number)));
  const late = cards.filter((c) => c.pen.days > 0), empty = cards.filter((c) => !c.t), sel = cards.find((c) => c.k.id === searchParams.id), near = cards.filter((c) => c.t?.quantity_limit_pct && c.extraPct >= c.t.quantity_limit_pct * 0.75);
  const D = ({ l, v }: { l: string; v: number | null | undefined }) => <span className="rounded-lg border border-border px-2 py-1.5 text-center"><b className="block text-[15px] font-semibold tabular-nums">{v ?? '—'}</b><span className="block text-[10px] leading-tight text-muted">{l}</span></span>;
  return (
    <div>
      <PageTitle title={tx('Contract terms')} sub={tx('The time limits every claim, instruction and penalty is counted from')} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label={tx('Programme ends after the contract')} value={late.length} tone={late.length ? 'danger' : 'ok'} icon={AlarmClock} sub={late[0] ? tx('Longest: {p}, {n} days', { p: projects.of(late[0].k.project_id)?.name, n: late[0].pen.days }) : tx('Every programme ends in time')} />
          <Stat label={tx('Extra work near its limit')} value={near.length} tone={near.length ? 'warn' : 'ok'} icon={TrendingUp} sub={tx('Approved changes against the limit in the contract')} />
          <Stat label={tx('Terms not entered')} value={empty.length} tone={empty.length ? 'warn' : 'ok'} icon={FileSignature} sub={tx('The usual limits of FIDIC 2017 are used until then')} />
        </StatGrid>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {cards.map(({ k, t, amount, extraPct, granted, forecast, pen }) => { const p = projects.of(k.project_id); return (
            <section key={k.id} className={`card flex flex-col gap-3 p-4 ${pen.days ? 'border-danger/60' : ''}`}>
              <header className="flex items-start gap-3"><div className="min-w-0 flex-1"><h2 className="truncate text-[15px] font-semibold">{p ? p.name : k.title}</h2><p className="truncate text-[12px] text-muted">{[p?.job_no, k.number, k.client_name].filter(Boolean).join(' · ')}</p></div><Pill tone={k.status === 'active' ? 'gold' : 'muted'}>{t ? FORMS[t.form] : STATUS_TR[k.status] ?? k.status}</Pill></header>
              {t ? <div className="grid grid-cols-5 gap-1.5"><D l={tx('notice')} v={t.notice_days} /><D l={tx('claim')} v={t.claim_days} /><D l={tx('answer')} v={t.answer_days} /><D l={tx('in writing')} v={t.confirm_days} /><D l={tx('silence')} v={t.silence_days} /></div> : <p className="rounded-lg border border-dashed border-warn/60 px-3 py-2 text-[12px] text-warn">{tx('No terms entered for this contract.')}</p>}
              {k.end_date && <dl className="grid grid-cols-3 gap-2 text-[13px]">
                <div><dt className="text-[11px] text-muted">{tx('Contract end')}</dt><dd className="tabular-nums">{fmtDay(pen.end)}</dd>{granted > 0 && <dd className="text-[11px] text-muted">{tx('{n} days added', { n: granted })}</dd>}</div>
                <div><dt className="text-[11px] text-muted">{tx('Programme end')}</dt><dd className={`tabular-nums ${pen.days ? 'font-semibold text-danger' : ''}`}>{fmtDay(forecast)}</dd>{pen.days > 0 && <dd className="text-[11px] text-danger">{tx('{n} days late', { n: pen.days })}</dd>}</div>
                <div><dt className="text-[11px] text-muted">{tx('Penalty if nothing changes')}</dt><dd className="tabular-nums">{sees !== true ? '—' : pen.amount ? `${fmtNum(pen.amount, 0)} ${k.currency}` : t?.delay_rate_pct ? '0' : '—'}</dd>{pen.capped && <dd className="text-[11px] text-danger">{tx('at its highest')}</dd>}</div>
              </dl>}
              {!!t?.quantity_limit_pct && amount > 0 && <div><p className="mb-1 flex justify-between text-[12px]"><span className="text-muted">{tx('Approved extra work')}</span><span className="tabular-nums">{pctText(fmtNum(extraPct, 1))} / {pctText(fmtNum(t.quantity_limit_pct, 0))}</span></p><Bar value={Math.max(0, extraPct)} max={Number(t.quantity_limit_pct)} tone={extraPct >= t.quantity_limit_pct ? 'danger' : extraPct >= t.quantity_limit_pct * 0.75 ? 'warn' : 'ok'} /></div>}
              {t?.key_points && <ul className="list-disc space-y-0.5 ps-4 text-[12px] text-muted">{t.key_points.split('\n').filter(Boolean).slice(0, 4).map((x) => <li key={x}>{x}</li>)}</ul>}
              <footer className="mt-auto flex flex-wrap gap-3 text-[12px]"><Link href={`/app/contracts/terms?id=${k.id}`} scroll={false} className="text-gold hover:underline">{t ? can ? tx('Change the terms') : tx('All terms') : tx('Enter the terms')}</Link><Link href={`/app/contracts/claims?p=${k.project_id}&tab=all`} className="text-gold hover:underline">{tx('Claims')}</Link><Link href={`/app/cost/contracts?p=${k.project_id}`} className="text-gold hover:underline">{tx('Prices and payments')}</Link></footer>
            </section>); })}
        </div>
        {!cards.length && <div className="card"><Empty title={tx('No client contract yet')} action={<Link href="/app/cost/contracts" className="btn-gold">{tx('Contracts')}</Link>} /></div>}
      </div>
      {sel && (
        <SidePanel wide title={projects.of(sel.k.project_id)?.name ?? sel.k.title} sub={[sel.k.number, sel.k.client_name].filter(Boolean).join(' · ')} close="/app/contracts/terms">
          {can ? <TermsForm id={sel.k.id} init={sel.t ?? null} action={saveTerms} /> : sel.t ? <dl className="grid gap-3 text-[13px]">{([[tx('Form of contract'), FORMS[sel.t.form]], [tx('Law'), sel.t.law], [tx('Where disputes are settled'), sel.t.forum], [tx('Defects period (months)'), sel.t.defects_months], [tx('Interest for late payment (% a year)'), sel.t.late_pct], [tx('Work may stop after (days)'), sel.t.stop_days], [tx('Points to remember'), sel.t.key_points]] as [string, any][]).map(([l, v]) => <div key={l}><dt className="text-[11px] text-muted">{l}</dt><dd className="whitespace-pre-wrap">{v ?? '—'}</dd></div>)}</dl> : <Empty title={tx('No terms entered for this contract.')} />}
        </SidePanel>)}
    </div>
  );
}
