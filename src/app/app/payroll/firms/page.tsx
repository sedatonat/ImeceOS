import Link from 'next/link';
import { CircleCheck, FileX2, UsersRound, WalletCards } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import Files from '@/components/Files';
import { PageHead } from '@/components/Shell';
import { Empty, Pill, Props, SDot, Section, SidePanel, Stat, StatGrid, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { loadVendors } from '@/lib/completions-server';
import { loadProjects } from '@/lib/design-server';
import { addMonths, monthLabel } from '@/lib/finance';
import { periodLabel } from '@/lib/equipment';
import { fmtDay, fmtNum } from '@/lib/format';
import { askFirm, declareBy, firmState, FIRM_STATE, payBy, TROUBLE, type FirmState } from '@/lib/labour';
import { loadDeclarations, loadDeclareDay, loadFirmMonths } from '@/lib/labour-server';
import { loadRights } from '@/lib/rights';
import { todayIst } from '@/lib/supply-chain-server';
import { L, tx } from '@/lib/tx';
import { dropDeclaration } from '../declaration-actions';
import DeclarationForm from '../DeclarationForm';
import { PayNav } from '../nav';

type SP = { p?: string; v?: string; m?: string; edit?: string };
const TONE: Record<FirmState, Tone> = { none: 'muted', wait: 'muted', missing: 'danger', few: 'warn', unpaid: 'danger', declared: 'ok', ok: 'ok' };
const LEGEND: [Tone, string][] = L([['ok', 'Declared'], ['muted', 'Not due yet'], ['warn', 'Too few people'], ['danger', 'Not declared or not paid']]);

/** Who worked on our sites, who declared them and who paid the premiums. The main contractor answers for what the subcontractor leaves out. */
export default async function FirmDeclarations({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'payroll'), head = <><PageHead title={tx('Subcontractor social security')} kicker={tx('Türkiye · the main contractor answers for unpaid premiums')} /><PayNav at="/app/payroll/firms" /></>;
  if (!rights.has('payroll.declarations.view')) return <div>{head}<div className="p-4 sm:p-6"><div className="card"><Empty title={tx('You cannot see the declarations')} text={tx('This page needs the right “Social security declarations and minimum labour: see”.')} /></div></div></div>;
  const from = addMonths(today.slice(0, 7), -6), months = Array.from({ length: 6 }, (_, i) => addMonths(from, i)), [seen, all, vendors, projects, { day }] = await Promise.all([loadFirmMonths(supabase, from), loadDeclarations(supabase, { from }), loadVendors(supabase), loadProjects(supabase), loadDeclareDay(supabase)]);
  const decl = all.filter((d) => d.vendor_id), key = (p: string, v: string | null, m: string) => `${p}|${v}|${m}`, S = new Map(seen.map((s) => [key(s.project_id, s.vendor_id, s.period), s])), D = new Map(decl.map((d) => [key(d.project_id, d.vendor_id, d.period), d]));
  const pairs = [...new Set([...seen.filter((s) => months.includes(s.period)), ...decl].map((x) => `${x.project_id}|${x.vendor_id}`))].map((k) => { const [p, v] = k.split('|'); return { p, v, site: projects.of(p), firm: vendors.name(v) ?? '—', cells: months.map((m) => { const s = S.get(key(p, v, m)), d = D.get(key(p, v, m)); return { m, s, d, st: firmState(s, d, today, day) }; }) }; })
    .sort((a, b) => (a.site?.job_no ?? '').localeCompare(b.site?.job_no ?? '') || a.firm.localeCompare(b.firm, 'tr'));
  const cells = pairs.flatMap((r) => r.cells.map((c) => ({ ...c, r }))), of = (...s: FirmState[]) => cells.filter((c) => s.includes(c.st)), url = (o: Partial<SP>) => `/app/payroll/firms${Object.values(o).some(Boolean) ? `?${new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][])}` : ''}`;
  const due = months.filter((m) => payBy(m) < today).at(-1)!, last = cells.filter((c) => c.m === due && c.st !== 'none'), fine = last.filter((c) => c.st === 'ok'), can = rights.has('payroll.declarations.change'), todo = of(...TROUBLE).sort((a, b) => a.m.localeCompare(b.m) || TROUBLE.indexOf(a.st) - TROUBLE.indexOf(b.st));
  const sel = sp.p && sp.v && sp.m ? cells.find((c) => c.r.p === sp.p && c.r.v === sp.v && c.m === sp.m) : undefined, here = sel ? url({ p: sel.r.p, v: sel.r.v, m: sel.m }) : '', letter = sel && TROUBLE.includes(sel.st) ? askFirm(sel.st, { firm: sel.r.firm, site: sel.r.site?.name ?? '', month: periodLabel(sel.m), seen: sel.s?.people ?? 0, named: sel.d?.people ?? 0 }) : '';
  const say = (c: (typeof cells)[number]) => (c.st === 'few' ? tx('{n} declared, {m} on site', { n: c.d!.people, m: c.s!.people }) : c.st === 'missing' ? tx('was due on {d}', { d: fmtDay(declareBy(c.m, day)) }) : tx('was to be paid by {d}', { d: fmtDay(payBy(c.m)) }));
  return (
    <div>{head}
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('No declaration')} value={of('missing').length} icon={FileX2} tone={of('missing').length ? 'danger' : 'ok'} sub={tx('due on day {n} of the next month', { n: day })} />
          <Stat label={tx('Premium not paid')} value={of('unpaid').length} icon={WalletCards} tone={of('unpaid').length ? 'danger' : 'ok'} sub={of('unpaid').length ? `${fmtNum(of('unpaid').reduce((a, c) => a + Number(c.d!.premium ?? 0), 0), 0)} TRY` : tx('every premium that was due is paid')} />
          <Stat label={tx('Too few people')} value={of('few').length} icon={UsersRound} tone={of('few').length ? 'warn' : 'ok'} sub={tx('declared against our timesheets')} />
          <Stat label={tx('In order in {m}', { m: monthLabel(due) })} value={`${fine.length}/${last.length}`} icon={CircleCheck} bar={last.length ? { v: fine.length, max: last.length, tone: 'ok' } : undefined} sub={tx('declared and paid')} />
        </StatGrid>
        {todo.length > 0 && <Section title={tx('To settle with the firms')} n={todo.length} pad={false}><ul className="divide-y divide-border/60">{todo.map((c) => (
          <li key={`${c.r.p}${c.r.v}${c.m}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 text-[13px] lg:grid-cols-[minmax(0,1fr)_260px_170px]">
            <Link href={url({ p: c.r.p, v: c.r.v, m: c.m })} scroll={false} className="min-w-0 hover:text-gold"><span className="block truncate font-medium">{c.r.firm}</span><span className="block truncate text-[12px] text-muted">{c.r.site?.name} · {monthLabel(c.m)}</span></Link>
            <span className="hidden text-[12px] text-muted lg:block">{say(c)}</span><span className="text-end"><Pill tone={TONE[c.st]}>{FIRM_STATE[c.st]}</Pill></span>
          </li>))}</ul></Section>}
        <Section title={tx('Firms on our sites')} sub={tx('People a day by our timesheets; the dot shows the declaration')} n={pairs.length} pad={false}>
          {pairs.length ? <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Firm')}</th>{months.map((m, i) => <th key={m} className={`!text-center ${i < 3 ? 'max-sm:hidden' : ''}`}>{monthLabel(m)}</th>)}</tr></thead>
            <tbody>{pairs.map((r) => <tr key={`${r.p}${r.v}`}><td><span className="block font-medium">{r.firm}</span><span className="block text-[12px] text-muted">{r.site?.name}</span></td>
              {r.cells.map((c, i) => <td key={c.m} className={`text-center tabular-nums ${i < 3 ? 'max-sm:hidden' : ''}`}>{c.st === 'none' ? <span className="text-muted">—</span> : <Link href={url({ p: r.p, v: r.v, m: c.m })} scroll={false} title={FIRM_STATE[c.st]} className={`inline-flex min-w-[64px] items-center justify-center gap-1.5 rounded-lg border px-2 py-1 hover:border-gold ${sel === cells.find((x) => x.r === r && x.m === c.m) ? 'border-gold bg-gold/10' : 'border-transparent'}`}><SDot tone={TONE[c.st]} />{c.s?.people ?? c.d?.people ?? '—'}</Link>}</td>)}</tr>)}</tbody></table>
            <p className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-2.5 text-[12px] text-muted">{LEGEND.map(([t, k]) => <span key={k} className="inline-flex items-center gap-1.5"><SDot tone={t} />{k}</span>)}</p></div>
            : <Empty title={tx('No subcontractor crew on a site in Türkiye')} text={tx('The firm of a crew is set in Yesterday’s result, under “Whose crew is it?”.')} />}
        </Section>
      </div>

      {sel && <SidePanel title={sel.r.firm} sub={`${sel.r.site?.name ?? ''} · ${monthLabel(sel.m)}`} close={url({})} actions={can && sel.d && !sp.edit ? <Link href={url({ p: sel.r.p, v: sel.r.v, m: sel.m, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link> : undefined}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={TONE[sel.st]}>{FIRM_STATE[sel.st]}</Pill>{TROUBLE.includes(sel.st) && <span className="text-[12px] text-muted">{say(sel)}</span>}</div>
          <Props title={tx('On our timesheets')} rows={sel.s ? [[tx('Working days'), sel.s.days], [tx('People a day'), sel.s.people], [tx('Man-days'), fmtNum(sel.s.man_days, 0)]] : [[tx('Working days'), '—']]} />
          {sel.d && !sp.edit && <Props title={tx('On the declaration')} rows={[[tx('People'), sel.d.people], [tx('Premium days'), fmtNum(sel.d.days, 0)], [tx('Earnings subject to premium'), `${fmtNum(sel.d.base, 0)} TRY`], [tx('Premium amount'), sel.d.premium === null ? '—' : `${fmtNum(sel.d.premium, 0)} TRY`], [tx('Premium paid on'), fmtDay(sel.d.paid_on)], ...(sel.d.note ? [[tx('Note'), sel.d.note] as [string, string]] : [])]} />}
          {can && (!sel.d || sp.edit) && <div><p className="mb-2 text-[13px] font-semibold">{tx('The declaration of the firm')}</p><DeclarationForm project={sel.r.p} vendor={sel.r.v} period={sel.m} d={sel.d} back={here} today={today} /></div>}
          {letter && <div className="space-y-2"><p className="text-[13px] font-semibold">{tx('Text for the firm')}</p><pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-canvas p-3 font-sans text-[13px]">{letter}</pre><CopyText text={letter} label={tx('Copy the text')} /></div>}
          {sel.d && <Section title={tx('Files')} sub={tx('The accepted declaration, the service list and the payment receipt')}><Files supabase={supabase} type="pr_declaration" id={sel.d.id} back={here} can={can} /></Section>}
          {can && sel.d && !sp.edit && <form action={dropDeclaration}><input type="hidden" name="id" value={sel.d.id} /><input type="hidden" name="back" value={here} /><ConfirmButton className="text-[12px] text-danger" title={tx('Delete this declaration?')} message={tx('The month counts as not declared again.')}>{tx('Delete')}</ConfirmButton></form>}
        </div></SidePanel>}
    </div>
  );
}
