import { canWrite } from '@/lib/rights';
import { Dial } from '@/components/LiquidParts';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtDateTime, pctText } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { computeKpis, pct, DAY_KPIS, LOWER_KPIS } from '@/lib/kpi';
import { rag } from '@/lib/vendorscore';
import { sampleSize, sufficiency, defaultMinN } from '@/lib/kpi-sufficiency';
import { Pill, Select, May } from '@/components/ui';
import { freezeMonth, addKpiNote, decideKpiNote, saveKpiTarget } from './actions';
import { tx, L } from '@/lib/tx';
import { lastMonths } from '@/lib/procurement';
import { todayIst } from '@/lib/day';

const REASONS: [string, string][] = L([['client', 'Client-imposed / nominated vendor'], ['sanction', 'Sanctions'], ['maf', 'Approved product (MAF), no alternative'], ['urgent', 'Urgent purchase'], ['dominant', 'Single / dominant vendor in the market'], ['registration', 'Manufacturer project registration'], ['price', 'Price difference / budget'], ['data', 'Data error'], ['other', 'Other']]);
const N = (v: number | null, d = 1) => (v === null ? '—' : pctText(fmtNum(v, d)));
const M = (v: number) => (Math.abs(v) >= 1e6 ? tx('{a} M', { a: fmtNum(v / 1e6, 1) }) : fmtNum(v, 0));

/** KPI center: live score (count and amount weighted side by side), composite score, month-end freeze and difference, contribution list, "if fixed" simulation, objection/explanation. */
export default async function Kpi(props: { searchParams: Promise<{ p?: string; ay?: string; k?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, profile } = await requireActive();
  const may = await canWrite(supabase, ['kpi_snapshots', 'kpi_notes']);
  const { data: projects } = await supabase.from('projects').select('id, job_no, name').order('job_no');
  const prj = projects?.find((p) => p.id === searchParams.p) ?? projects?.[0];
  if (!prj) return <div className="p-4 sm:p-6 text-sm text-muted">{tx('No projects.')}</div>;
  const months = lastMonths(todayIst()).reverse();
  const period = searchParams.ay ?? 'all';
  const [{ data: defs }, k, { data: snaps }, { data: notes }, { data: targets }, { data: people }] = await Promise.all([
    supabase.from('kpi_definitions').select('*').eq('active', true).order('weight', { ascending: false }),
    computeKpis(supabase, prj.id, prj.job_no, period),
    supabase.from('kpi_snapshots').select('*').eq('project_id', prj.id).eq('period', period),
    supabase.from('kpi_notes').select('*').eq('project_id', prj.id).eq('period', period).order('created_at', { ascending: false }),
    supabase.from('kpi_targets').select('*'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
  ]);
  const isDay = (code: string) => DAY_KPIS.includes(code);
  const who = (id?: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p ? [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email : null; };
  const tgtOf = (d: any) => { const t = (targets ?? []).find((x) => x.code === d.code); return { target: t ? Number(t.target) : d.target_pct === null || d.target_pct === undefined ? null : Number(d.target_pct), direction: (t?.direction ?? (isDay(d.code) || LOWER_KPIS.includes(d.code) ? 'lower' : 'higher')) as 'higher' | 'lower', amber: t ? Number(t.amber_band) : 10, owner: who(t?.owner), ownerId: t?.owner ?? '', kind: t?.kind ?? null, minN: t?.min_n ?? defaultMinN(d.code) }; };
  const V = (code: string, v: number | null) => (isDay(code) ? (v === null ? '—' : tx('{n} d', { n: fmtNum(v, 1) })) : N(v));
  const score = (code: string, w: string) => { const r = k[code]; if (!r) return null; if (isDay(code)) return r.den_count ? r.num_amount : null; const c = pct(r.num_count, r.den_count), a = pct(r.num_amount, r.den_amount); return w === 'count' ? c : w === 'amount' ? a : c === null ? a : a === null ? c : (c + a) / 2; };
  const inverse = (code: string) => ['TRACE', 'IMPOSED', 'URG'].includes(code);
  const rows = (defs ?? []).map((d) => { const s = score(d.code, d.weighting); const snap = snaps?.find((x) => x.kpi_code === d.code); const ss = snap && isDay(d.code) ? Number(snap.num_amount) : snap ? (d.weighting === 'count' ? pct(Number(snap.num_count), Number(snap.den_count)) : d.weighting === 'amount' ? pct(Number(snap.num_amount), Number(snap.den_amount)) : ((pct(Number(snap.num_count), Number(snap.den_count)) ?? 0) + (pct(Number(snap.num_amount), Number(snap.den_amount)) ?? 0)) / 2) : null; return { d, s, ss, r: k[d.code] }; });
  // Data sufficiency (0085): below the minimum n a KPI gets no target status and stays out of the composite score.
  const suf = (code: string, d: any) => sufficiency(sampleSize(k[code]), tgtOf(d).minN);
  const scored = rows.filter((x) => x.s !== null && !isDay(x.d.code) && suf(x.d.code, x.d).ok);
  const W = scored.reduce((a, x) => a + Number(x.d.weight), 0);
  const composite = W ? scored.reduce((a, x) => a + (x.s as number) * Number(x.d.weight), 0) / W : null;
  const sel = rows.find((x) => x.d.code === searchParams.k) ?? rows[0];
  const bad = (sel?.r?.items ?? []).filter((i) => !i.ok).sort((a, b) => b.amount - a.amount);
  const frozenAt = snaps?.[0]?.frozen_at;
  const changedSince = frozenAt && sel ? (sel.r?.items ?? []).filter((i) => { const f = ((snaps?.find((x) => x.kpi_code === sel.d.code)?.detail as any[]) ?? []).find((y) => y.id === i.ref_id); return !f || f.ok !== i.ok || Math.abs(f.a - Math.round(i.amount)) > 1; }) : [];
  const qs = (o: Record<string, string>) => '?' + new URLSearchParams({ p: prj.id, ay: period, ...(sel ? { k: sel.d.code } : {}), ...o }).toString();
  const color = (s: number | null, t: number | null) => (s === null ? 'text-muted' : t === null ? '' : s >= t ? 'text-ok' : s >= t - 10 ? 'text-warn' : 'text-danger');

  return (
    <div>
      <PageHead title={tx('KPI centre')} kicker={tx('Single score engine · count and amount weighted · month-end freeze · contribution and simulation · objection window')}>
        <Link href="/app/kpi/glossary" className="btn-ghost">{tx('KPI glossary')}</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <form className="flex flex-wrap items-center gap-2">
          <select name="p" defaultValue={prj.id} className="input !w-72">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
          <select name="ay" defaultValue={period} className="input !w-44"><option value="all">{tx('From project start')}</option>{months.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <button className="btn-ghost">{tx('Show project')}</button>
        </form>
        {period !== 'all' && <May write={may('kpi_snapshots')} hide><form action={freezeMonth} className="flex items-center gap-2"><input type="hidden" name="project_id" value={prj.id} /><input type="hidden" name="period" value={period} /><button className="btn-gold">{frozenAt ? tx('Re-freeze') : tx('Freeze month {period}', { period })}</button><span className="text-[11px] text-muted">{tx('Frozen values are used in the bulletin and ranking; records changed later are listed separately.')}</span></form></May>}
        <div className="grid gap-3 md:grid-cols-[260px_1fr]">
          <div className="card flex flex-col items-center justify-center p-4 text-center">
            <p className="kicker">{tx('Composite KPI score')}</p><div className="my-4"><Dial pct={composite ?? 0} value={composite === null ? '—' : fmtNum(composite, 1)} size={184} bad={composite !== null && composite < 65} /></div>
            <p className="text-[11px] text-muted">{tx('{length} criteria · weighted average', { length: scored.length })}{rows.some((x) => !suf(x.d.code, x.d).ok) ? ` · ${tx('insufficient data left out')}` : ''}</p>
            <p className="mt-2 text-[11px] text-muted">{frozenAt ? tx('Frozen: {frozenAt}', { frozenAt: fmtDateTime(frozenAt) }) : period === 'all' ? tx('Live (not frozen)') : tx('Not yet frozen this month')}</p>
          </div>
          <div className="card overflow-x-auto p-2">
            <table className="tbl"><thead><tr><th>{tx('Criterion')}</th><th className="text-end">{tx('Count weighted')}</th><th className="text-end">{tx('Amount weighted')}</th><th className="text-end">{tx('Score')}</th><th className="text-end">{tx('Target')}</th><th>{tx('Status')}</th><th className="text-end">{tx('Frozen value')}</th><th className="text-end">{tx('Difference')}</th><th className="text-end">{tx('Weight')}</th></tr></thead>
              <tbody>{rows.map(({ d, s, ss, r }) => (
                <tr key={d.code} className={sel?.d.code === d.code ? 'bg-surface-2' : ''}>
                  <td><Link href={qs({ k: d.code })} className="text-gold">{tx(d.name)}</Link> <span className="font-mono text-[10px] text-muted">{d.code} · v{d.version}</span>{d.overlap_note && <span className="ms-1 text-[10px] text-warn" title={d.overlap_note}>{tx('⚠ overlap')}</span>}</td>
                  <td className="text-end font-mono">{r ? `${N(pct(r.num_count, r.den_count))}` : '—'} <span className="text-[10px] text-muted">{r ? `${fmtNum(r.num_count, 0)}/${r.den_count}` : ''}</span></td>
                  <td className="text-end font-mono">{r ? N(pct(r.num_amount, r.den_amount)) : '—'}</td>
                  {(() => { const t = tgtOf(d); const sf = suf(d.code, d); const g = sf.ok ? rag(s, t.target, t.direction, t.amber) : null; return <>
                  <td className={`text-end font-mono font-semibold ${g === 'g' ? 'text-ok' : g === 'a' ? 'text-warn' : g === 'r' ? 'text-danger' : s === null ? 'text-muted' : ''}`}>{V(d.code, s)}</td>
                  <td className="text-end font-mono text-muted" title={t.owner ?? ''}>{t.target === null ? '—' : `${t.direction === 'lower' ? '≤' : '≥'} ${isDay(d.code) ? tx('{n} d', { n: fmtNum(t.target, 0) }) : pctText(fmtNum(t.target, 0))}`}</td>
                  <td>{!sf.ok ? <Pill tone="muted" title={tx('Fewer records than the minimum sample size; no target status is given.')}>{tx('Insufficient data')}</Pill> : g ? <Pill tone={g === 'g' ? 'ok' : g === 'a' ? 'warn' : 'danger'}>{g === 'g' ? tx('On target') : g === 'a' ? tx('Near target') : tx('Off target')}</Pill> : <span className="text-[11px] text-muted">—</span>}<span className="block text-[10px] text-muted">{tx('n = {n} · min {m}', { n: sf.n, m: sf.min })}</span>{t.owner && <span className="block text-[10px] text-muted">{t.owner}{t.kind ? ` · ${t.kind === 'leading' ? tx('leading') : tx('lagging')}` : ''}</span>}</td>
                  </>; })()}
                  <td className="text-end font-mono text-muted">{V(d.code, ss)}</td>
                  <td className={`text-end font-mono ${s !== null && ss !== null && Math.abs(s - ss) > 0.05 ? 'text-warn' : 'text-muted'}`}>{s !== null && ss !== null ? `${s - ss > 0 ? '+' : ''}${fmtNum(s - ss, 1)}` : '—'}</td>
                  <td className="text-end font-mono">{fmtNum(d.weight, 1)}</td></tr>))}</tbody></table>
            <p className="p-2 text-[11px] text-muted">{tx('In the amount-weighted score one large purchase can outweigh dozens of small ones; so the two are side by side. In "inverse" criteria (traceability, imposed approval, urgent requisition) a high score is good.')}{' '}{tx('Day-based criteria (MR to PO cycle, lead-time variance) are shown in days, lower is better, and stay out of the composite score.')}</p>
          </div>
        </div>
        {sel && (
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="card p-4">
              <p className="kicker">{sel.d.code} · {sel.d.family}</p><p className="text-lg font-semibold">{tx(sel.d.name)}</p>
              <p className="mt-1 text-[13px]">{sel.d.formula}</p>
              {sel.r?.avgSlip !== undefined && <p className="mt-1 text-[13px]">{tx('Average slip (days)')}: <b className="font-mono">{sel.r.avgSlip === null ? '—' : fmtNum(sel.r.avgSlip, 1)}</b></p>}
              {(() => { const t = tgtOf(sel.d); return <details className="mt-2"><summary className="cursor-pointer text-[12px] text-gold">{tx('Target, direction and owner')}</summary>
                <form action={saveKpiTarget} className="mt-2 grid gap-2 sm:grid-cols-3"><input type="hidden" name="code" value={sel.d.code} />
                  <label className="text-[11px] text-muted">{tx('Target')}<input name="target" inputMode="decimal" required defaultValue={numberInput(t.target)} className="input mt-1" /></label>
                  <label className="text-[11px] text-muted">{tx('Direction')}<select name="direction" defaultValue={t.direction} className="input mt-1"><option value="higher">{tx('Higher is better')}</option><option value="lower">{tx('Lower is better')}</option></select></label>
                  <label className="text-[11px] text-muted">{tx('Amber band')}<input name="amber_band" inputMode="decimal" defaultValue={numberInput(t.amber)} className="input mt-1" /></label>
                  <label className="text-[11px] text-muted">{tx('Owner')}<Select name="owner" defaultValue={t.ownerId} className="input mt-1"><option value="">—</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{[p.first_name, p.last_name].filter(Boolean).join(' ') || p.email}</option>)}</Select></label>
                  <label className="text-[11px] text-muted">{tx('Minimum sample size (n)')}<input name="min_n" type="number" step="1" min="0" defaultValue={t.minN ?? 5} className="input mt-1" /></label>
                  <label className="text-[11px] text-muted">{tx('Indicator type')}<Select name="kind" defaultValue={t.kind ?? 'lagging'} className="input mt-1"><option value="leading">{tx('Leading')}</option><option value="lagging">{tx('Lagging')}</option></Select></label>
                  <div className="flex items-end"><button className="btn-gold">{tx('Save target')}</button></div></form></details>; })()}<p className="mt-1 text-[11px] text-muted">{tx('Source:')} {sel.d.source}{sel.d.overlap_note ? tx(' · Overlap: {overlap_note}', { overlap_note: sel.d.overlap_note }) : ''}</p>
              <p className="mt-3 font-semibold">{tx('Records lowering the score · what if fixed?')}</p>
              <div className="overflow-x-auto"><table className="tbl mt-1"><thead><tr><th>{tx('Records')}</th><th>{tx('Cause')}</th><th className="text-end">{tx('Amount')}</th><th className="text-end">{tx('If fixed')}</th><th></th></tr></thead>
                <tbody>{bad.slice(0, 15).map((i) => { const r = sel.r!; const low = LOWER_KPIS.includes(sel.d.code); const ifC = pct(r.num_count + (low ? -1 : 1), r.den_count), ifA = pct(r.num_amount + (low ? -i.amount : i.amount), r.den_amount); return (
                  <tr key={i.ref_id + i.label}><td><Link href={i.href} className="font-mono text-[12px] text-gold">{i.label}</Link><p className="max-w-[220px] truncate text-[11px] text-muted">{i.sub}</p></td><td className="text-[12px]">{i.why}</td><td className="text-end font-mono">{isDay(sel.d.code) ? tx('{n} d', { n: fmtNum(i.amount, 0) }) : M(i.amount)}</td>
                    <td className="text-end font-mono text-[12px] text-ok">{isDay(sel.d.code) ? '—' : <>{N(ifC)} / {N(ifA)}</>}</td>
                    <td><details><summary className="cursor-pointer text-[11px] text-gold">{tx('explain')}</summary>
                      <May write={may('kpi_notes')} hide><form action={addKpiNote} className="mt-1 w-64 space-y-1"><input type="hidden" name="project_id" value={prj.id} /><input type="hidden" name="period" value={period} /><input type="hidden" name="kpi_code" value={sel.d.code} /><input type="hidden" name="ref_type" value={i.ref_type} /><input type="hidden" name="ref_id" value={i.ref_id} /><input type="hidden" name="ref_label" value={i.label} />
                        <select name="kind" className="input !py-1 text-[12px]"><option value="explanation">{tx('Description')}</option><option value="dispute">{tx('Objection (exclude from score)')}</option></select>
                        <select name="reason_code" className="input !py-1 text-[12px]">{REASONS.map(([k2, l]) => <option key={k2} value={k2}>{l}</option>)}</select>
                        <textarea name="body" required className="input !py-1 text-[12px]" placeholder={tx('Note')} /><button className="btn-gold !py-1 text-[12px]">{tx('Save')}</button></form></May></details></td></tr>); })}</tbody></table></div>
              {!bad.length && <p className="text-sm text-ok">{tx('No record lowers the score on this criterion.')}</p>}
            </section>
            <section className="space-y-3">
              {frozenAt && <div className="card p-4"><p className="font-semibold">{tx('Records changed after freezing · {length}', { length: changedSince.length })}</p><p className="text-[11px] text-muted">{tx('If a late approval, invoice link or correction changed the score, it shows here; the bulletin is issued with the frozen value.')}</p>
                <ul className="mt-2 text-[12px]">{changedSince.slice(0, 10).map((i) => <li key={i.ref_id} className="flex justify-between border-b border-border/60 py-1"><Link href={i.href} className="font-mono text-gold">{i.label}</Link><span className={i.ok ? 'text-ok' : 'text-danger'}>{i.ok ? tx('now compliant') : tx('no longer compliant')}</span></li>)}</ul></div>}
              <div className="card p-4"><p className="font-semibold">{tx('Explanations and objections · {a}', { a: notes?.length ?? 0 })}</p>
                <ul className="mt-2 space-y-2 text-[12px]">{(notes ?? []).map((n) => (
                  <li key={n.id} className="rounded-lg border border-border p-2"><div className="flex items-center gap-2"><span className="font-mono text-gold">{n.kpi_code}</span><b>{n.ref_label}</b><span className="text-muted">· {REASONS.find((r) => r[0] === n.reason_code)?.[1]}</span><span className={`ms-auto pill ${n.status === 'accepted' ? 'border-ok text-ok' : n.status === 'rejected' ? 'border-danger text-danger' : 'border-border text-muted'}`}>{n.kind === 'dispute' ? 'itiraz' : tx('explanation')} · {({ open: tx('open'), accepted: 'kabul', rejected: 'ret' } as any)[n.status]}</span></div>
                    <p className="mt-1">{n.body}</p>
                    {n.status === 'open' && ['admin', 'manager'].includes(profile.role) && <div className="mt-1 flex gap-2">{['accepted', 'rejected'].map((t) => <May key={t} write={may('kpi_notes')}><form key={t} action={decideKpiNote}><input type="hidden" name="id" value={n.id} /><input type="hidden" name="to" value={t} /><button className="text-[11px] text-gold">{t === 'accepted' ? tx('Accept') : tx('Reject')}</button></form></May>)}</div>}</li>))}</ul>
                {!notes?.length && <p className="text-[12px] text-muted">{tx('No notes for this period.')}</p>}</div>
            </section>
          </div>)}
      </div>
    </div>
  );
}
