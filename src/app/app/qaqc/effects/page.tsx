import Link from 'next/link';
import { ClipboardCheck, Repeat, ShieldCheck, ThumbsDown } from 'lucide-react';
import SelectAll from '@/app/app/dcc/SelectAll';
import { Bar, Empty, Field, FilterChips, Pill, Props, Section, SidePanel, Stat, StatGrid, StatusTabs, type Tone } from '@/components/ui';
import { addDays } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { loadVendors } from '@/lib/completions-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { EFFECT_STATES, FIX_KIND, FIX_KINDS, byNeed, holds, loadEffects, stateOf, watched, type Effect, type EffectState, type Hold } from '@/lib/effects';
import { fmtDay, pctText } from '@/lib/format';
import { NCR_BASE } from '@/lib/ncr';
import { chronicRule } from '@/lib/ncr-ageing';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import { L, tx } from '@/lib/tx';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { judge } from './actions';

type SP = { v?: string; p?: string; c?: string; k?: string; id?: string };
const SAME = L({ cause_vendor: 'the same cause at the same firm', cause: 'the same cause', vendor: 'another report about the same firm' }) as Record<string, string>;

/** Whether the corrections of closed quality reports kept the fault away: what came again, what has to be judged, and which kind of correction holds. */
export default async function Effects(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), today = todayIst();
  const [rows, projects, vendors, people, rights, rule, causes] = await Promise.all([loadEffects(supabase, addDays(today, -365)), loadProjects(supabase), loadVendors(supabase), loadPeople(supabase), loadRights(supabase, 'qaqc'), chronicRule(supabase),
    supabase.from('qc_root_causes').select('code, name').then((r) => new Map((r.data ?? []).map((c: any) => [c.code as string, c.name as string])))]);
  const cause = (c: string | null) => (c ? causes.get(c) ?? c : tx('no cause written')), can = rights.has('qaqc.ncr.change');
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ v: sp.v, p: sp.p, c: sp.c, k: sp.k, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/qaqc/effects${q ? `?${q}` : ''}`; };
  const site = rows.filter((e) => !sp.p || e.project_id === sp.p), all = site.filter((e) => (!sp.c || e.cause === sp.c) && (!sp.k || (e.fix_kind ?? 'none') === sp.k));
  const groups = new Map<EffectState, Effect[]>(EFFECT_STATES.map((k) => [k, all.filter((e) => stateOf(e, today) === k).sort(byNeed)])), of = (k: EffectState) => groups.get(k)!;
  const view = EFFECT_STATES.find((k) => k === sp.v) ?? EFFECT_STATES.find((k) => of(k).length) ?? 'due', list = of(view), seen = all.filter((e) => watched(e, today)), again = seen.filter((e) => e.again > 0);
  const kinds = holds(site.filter((e) => !sp.c || e.cause === sp.c), today, (e) => e.fix_kind), byCause = holds(site.filter((e) => !sp.k || (e.fix_kind ?? 'none') === sp.k), today, (e) => e.cause).reverse(), best = kinds.filter((k) => k.n >= 5)[0], blank = site.filter((e) => !e.fix_kind).length;
  const sel = rows.find((e) => e.id === sp.id) ?? null, quiet = view === 'due' ? list.filter((e) => !e.again) : [], pick = can && quiet.length > 1;
  const TAB: Record<EffectState, { l: string; tone?: Tone }> = { due: { l: tx('To judge now'), tone: 'warn' }, back: { l: tx('Called good, came again'), tone: 'danger' }, failed: { l: tx('Did not hold') }, held: { l: tx('It held') }, wait: { l: tx('Check comes later') } };
  const Since = ({ e }: { e: Effect }) => e.again ? <Pill tone="danger">{e.again === 1 ? tx('seen again on {d}', { d: fmtDay(e.again_on) }) : tx('{n} times since {d}', { n: e.again, d: fmtDay(e.again_on) })}</Pill> : <Pill tone={e.until_on < today ? 'ok' : 'muted'}>{e.until_on < today ? tx('did not come again') : tx('quiet so far')}</Pill>;
  const Table = ({ title, sub, rows: hs, name, href, cur }: { title: string; sub: string; rows: Hold[]; name: (k: string) => string; href: (k: string) => string; cur?: string }) => <Section title={title} sub={sub} pad={false}>{!hs.length ? <Empty compact title={tx('Not enough reports yet')} /> : <ul className="divide-y divide-border/60">{hs.slice(0, 8).map((h) => <li key={h.key}><Link href={href(h.key)} scroll={false} className={`block px-4 py-2.5 text-[13px] hover:bg-surface-2/50 ${cur === h.key ? 'bg-gold/10' : ''}`}>
    <span className="flex items-baseline justify-between gap-3"><span className="min-w-0">{name(h.key)}</span><span className="shrink-0 tabular-nums"><b className="font-medium">{pctText(h.pct)}</b> <span className="text-[12px] text-muted">{tx('of {n}', { n: h.n })}</span></span></span><span className="mt-1.5 block"><Bar value={h.pct} tone={h.pct < 50 ? 'danger' : h.pct < 75 ? 'warn' : 'ok'} h={5} /></span></Link></li>)}</ul>}</Section>;
  return (
    <div>
      <PageTitle title={tx('Did the correction hold?')} sub={tx('Closed quality reports of the last twelve months, judged by what came after them')}><ProjectPick list={projects.live} cur={sp.p} keep={{ v: sp.v, c: sp.c, k: sp.k }} /></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid>
          <Stat label={tx('To judge now')} value={of('due').length} icon={ClipboardCheck} tone={of('due').length ? 'warn' : 'ok'} sub={tx('{n} of them came again already', { n: of('due').filter((e) => e.again).length })} href={url({ v: 'due' })} />
          <Stat label={tx('Came again')} value={seen.length ? pctText(Math.round((again.length / seen.length) * 100)) : '—'} icon={Repeat} tone={seen.length && again.length / seen.length > 0.33 ? 'danger' : undefined} sub={tx('{a} of {b} reports, within {d} days', { a: again.length, b: seen.length, d: rule.window_days })} />
          <Stat label={tx('Called good, came again')} value={of('back').length} icon={ThumbsDown} tone={of('back').length ? 'danger' : 'ok'} sub={tx('the good result needs a second look')} href={url({ v: 'back' })} />
          <Stat label={tx('What holds best')} value={best ? <span className="text-[17px] leading-snug">{FIX_KIND[best.key as keyof typeof FIX_KIND]}</span> : '—'} icon={ShieldCheck} tone={best ? 'ok' : undefined} sub={best ? tx('{p} of {n} corrections kept the fault away', { p: pctText(best.pct), n: best.n }) : tx('needs five judged reports of one kind')} />
        </StatGrid>
        <FilterChips chips={[sp.c ? { label: cause(sp.c), href: url({ c: undefined }) } : null, sp.k ? { label: sp.k === 'none' ? tx('kind of correction missing') : FIX_KIND[sp.k as keyof typeof FIX_KIND] ?? sp.k, href: url({ k: undefined }) } : null].filter((x): x is { label: string; href: string } => !!x)} />

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="card">
            <div className="px-2"><StatusTabs cur={view} href={(k) => url({ v: k })} tabs={EFFECT_STATES.map((k) => ({ k, ...TAB[k], n: of(k).length, tone: of(k).length ? TAB[k].tone : undefined }))} /></div>
            {!list.length ? <Empty title={tx('Nothing here')} text={view === 'due' ? tx('A closed report comes here on the day of its check, or as soon as the same fault is seen again.') : undefined} />
              : <form action={judge} data-reset><input type="hidden" name="back" value={url({})} />
                {pick && <div className="flex flex-wrap items-end gap-3 border-b border-border/60 bg-surface-2/40 px-4 py-3"><SelectAll name="id" /><label className="min-w-0 flex-1 basis-56 text-[12px] text-muted">{tx('How do you know?')}<input name="note" maxLength={400} className="input mt-1" placeholder={tx('e.g. ten pours checked, none out of tolerance')} /></label><button name="result" value="effective" className="btn-gold">{tx('These held')}</button></div>}
                <ul className="divide-y divide-border/60">{list.slice(0, 100).map((e) => <li key={e.id} className={`flex items-start gap-3 px-4 py-3 text-[13px] ${sel?.id === e.id ? 'bg-gold/10' : ''}`}>
                  {pick && <span className="w-4 shrink-0 pt-0.5">{!e.again && <input type="checkbox" name="id" value={e.id} aria-label={e.number} />}</span>}
                  <Link href={url({ id: e.id })} scroll={false} className="grid min-w-0 flex-1 grid-cols-1 gap-x-4 gap-y-1.5 hover:text-gold lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_190px]">
                    <span className="min-w-0"><b className="block font-medium">{e.title}</b><span className="block text-[12px] text-muted">{[e.number, projects.of(e.project_id)?.name, vendors.name(e.vendor_id)].filter(Boolean).join(' · ')}</span></span>
                    <span className="min-w-0 text-ink"><span className="block">{e.fix_kind ? FIX_KIND[e.fix_kind] : cause(e.cause)}</span><span className="block truncate text-[12px] text-muted" title={e.fix ?? ''}>{e.fix ?? tx('no correction written')}</span></span>
                    <span className="lg:text-end"><Since e={e} /><span className="mt-1 block text-[12px] text-muted">{e.result ? tx('judged on {d}', { d: fmtDay(e.checked_on) }) : tx('closed on {d}', { d: fmtDay(e.closed_on) })}</span></span></Link></li>)}</ul>
                {list.length > 100 && <p className="border-t border-border/60 px-4 py-3 text-[13px] text-muted">{tx('The first 100 of {n}. Choose a project or a cause to see fewer.', { n: list.length })}</p>}</form>}
          </div>
          <div className="space-y-4">
            <Table title={tx('Which correction holds?')} sub={tx('How often the fault stayed away, by kind')} rows={kinds} name={(k) => FIX_KIND[k as keyof typeof FIX_KIND]} href={(k) => url({ k: sp.k === k ? undefined : k, id: undefined })} cur={sp.k} />
            {blank > 0 && <p className="px-1 text-[12px] text-muted"><Link href={url({ k: 'none', v: undefined })} className="hover:text-ink hover:underline">{tx('{n} reports do not say which kind it was', { n: blank })} →</Link></p>}
            <Table title={tx('Which cause comes back?')} sub={tx('The weakest first')} rows={byCause} name={cause} href={(k) => url({ c: sp.c === k ? undefined : k, id: undefined })} cur={sp.c} />
            <p className="px-1 text-[12px] text-muted">{tx('Counted as the same fault: {what}, within {n} days after closing.', { what: SAME[rule.same_by], n: rule.window_days })} <Link href="/app/qaqc/chronic-policy" className="text-gold hover:underline">{tx('Change the rule')}</Link></p>
          </div>
        </div>
      </div>

      {sel && <SidePanel wide title={sel.title} sub={[sel.number, projects.of(sel.project_id)?.name, vendors.name(sel.vendor_id)].filter(Boolean).join(' · ')} close={url({})}>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><Since e={sel} />{sel.result && <Pill tone={sel.result === 'effective' ? (stateOf(sel, today) === 'back' ? 'warn' : 'ok') : 'danger'}>{sel.result === 'effective' ? tx('called good') : tx('did not hold')}</Pill>}<Link href={`${NCR_BASE}/${sel.id}`} className="text-[13px] text-gold hover:underline">{tx('Open the report')} →</Link></div>
          <Props rows={[[tx('Cause'), cause(sel.cause)], [tx('What was done'), sel.fix ?? '—'], [tx('Kind of correction'), sel.fix_kind ? FIX_KIND[sel.fix_kind] : '—'], [tx('Raised and closed'), `${fmtDay(sel.raised_on)} – ${fmtDay(sel.closed_on)}`], [tx('Day of the check'), sel.check_on ? fmtDay(sel.check_on) : '—'],
            ...(sel.result ? [[tx('Judged by'), `${people.name(sel.checked_by)} · ${fmtDay(sel.checked_on)}`] as [string, string]] : []), ...(sel.note ? [[tx('How do we know?'), sel.note] as [string, string]] : [])]} />
          {sel.again > 0 && <Section title={tx('The same fault afterwards')} n={sel.again} sub={tx('Between {a} and {b}', { a: fmtDay(addDays(sel.closed_on, 1)), b: fmtDay(sel.until_on < today ? sel.until_on : today) })} pad={false}><ul className="divide-y divide-border/60 text-[13px]">{(sel.again_list ?? []).map((a) => <li key={a.id}><Link href={`${NCR_BASE}/${a.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-2/50"><span className="min-w-0"><span className="block truncate">{a.title}</span><span className="block text-[12px] text-muted">{a.number}</span></span><span className="shrink-0 tabular-nums text-muted">{fmtDay(a.on)}</span></Link></li>)}</ul></Section>}
          {can && <Section title={sel.result ? tx('Judge it again') : tx('Did it hold?')} sub={sel.again ? tx('The fault came again: a good result needs a reason') : undefined}>
            <form key={`${sel.id}${sel.result}`} action={judge} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={sel.id} /><input type="hidden" name="back" value={url({ id: sel.id })} />
              <Field label={tx('Result')}><select name="result" defaultValue={sel.result ?? ''} className="input"><option value="">{tx('Not judged yet')}</option><option value="effective">{tx('It held')}</option><option value="not_effective">{tx('It did not hold')}</option></select></Field>
              <Field label={tx('Kind of correction')}><select name="kind" defaultValue={sel.fix_kind ?? ''} className="input"><option value="">—</option>{FIX_KINDS.map((k) => <option key={k} value={k}>{FIX_KIND[k]}</option>)}</select></Field>
              <Field label={tx('How do you know, or what will be done now?')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={sel.note ?? ''} className="input" /></Field>
              <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">{sel.result === 'not_effective' && <Link href={`/app/tasks/new?${new URLSearchParams({ title: tx('A better correction for {n}: {t}', { n: sel.number, t: sel.title }), records: `NCR:${sel.number}`, due: addDays(today, 14) })}`} className="btn-ghost">{tx('Open a task for it')}</Link>}<button className="btn-gold">{tx('Save')}</button></div></form></Section>}
        </div></SidePanel>}
    </div>
  );
}
