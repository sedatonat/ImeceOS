import Link from 'next/link';
import { BellRing, Hourglass, ShieldAlert, ShieldCheck, Wallet } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import CopyText from '@/components/CopyText';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Empty, Field, Pill, Props, Select, SidePanel, Stat, StatGrid, StatusTabs, Timeline, type Tone } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { byUrgency, DAMAGE_KINDS, DAMAGE_NAME, DSTATE_NAME, DSTATE_TONE, DSTEP_NAME, LAPSE_SOON, lookAt, nextText, openRisks, tooSmall, type Damage, type DamageKind, type DStep, type Hint, type Look } from '@/lib/damages';
import { loadBusySites, loadDamagePapers, loadDamages, loadDamageSteps, loadHints, loadPolicies } from '@/lib/damages-server';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { amountInput, fmtDay, fmtMoney, fmtNum, pctText } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { money, sums } from '../../financing/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { PeopleSelect, ProjectPick } from '../parts';
import { addPaper, dropDamage, dropPaper, reportDamage, saveDamage, skipHint, stepDamage, tickPaper, undoDamage } from './actions';
import { only } from '@/lib/only';

type SP = { all?: string; p?: string; t?: string; id?: string; new?: string; edit?: string; source?: string };
const CURRENCIES = ['TRY', 'USD', 'EUR', 'RUB', 'IQD'];

/** Damages an insurer pays for: told in time, with the papers he asks for, until the money is there. */
export default async function Damages(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive(), today = todayIst(), rights = await loadRights(supabase, 'contracts'), every = rights.has('contracts.damages.change'), add = every || rights.has('contracts.damages.create');
  // Whoever is in charge of a file carries it on, also without the general permission
  const may = (d: Damage) => every || (add && d.owner_id === user.id);
  const [projects, rows, policies, papers, steps, hints, people, busy] = await Promise.all([loadProjects(supabase), loadDamages(supabase), loadPolicies(supabase), loadDamagePapers(supabase), loadDamageSteps(supabase), every ? loadHints(supabase) : Promise.resolve([] as Hint[]), loadPeople(supabase), loadBusySites(supabase, today)]);
  const url = (o: Partial<SP>) => { const q = new URLSearchParams(Object.entries({ p: sp.p, t: sp.t, ...o }).filter(([, v]) => v) as [string, string][]).toString(); return `/app/contracts/damages${q ? `?${q}` : ''}`; };
  const byId = new Map(policies.map((p) => [p.id, p])), all = rows.map((d) => lookAt(d, byId, papers, steps, today)), mine = all.filter((l) => !sp.p || l.d.project_id === sp.p), open = mine.filter((l) => l.next !== 'closed').sort(byUrgency), tell = open.filter((l) => l.next === 'tell'), going = open.filter((l) => l.next !== 'tell'), closed = mine.filter((l) => l.next === 'closed').sort((a, b) => b.d.closed_on!.localeCompare(a.d.closed_on!));
  const TABS: { k: string; l: string; xs: Look[]; tone?: Tone }[] = [{ k: 'tell', l: tx('Tell the insurer'), xs: tell, tone: tell.some((l) => l.late) ? 'danger' : undefined }, { k: 'going', l: tx('With the insurer'), xs: going }, { k: 'closed', l: tx('Closed'), xs: closed }], tab = TABS.find((t) => t.k === sp.t) ?? (tell.length ? TABS[0] : going.length ? TABS[1] : TABS[2]);
  const wait = going.map((l) => [l.d.currency, (l.d.offered ?? l.money.expect ?? 0) - l.d.paid] as [string, number]).filter(([, n]) => n > 0), decide = going.filter((l) => ['offer', 'refused', 'claim'].includes(l.next)), year = today.slice(0, 4), paid = steps.filter((s) => ['paid', 'advance'].includes(s.kind) && s.amount && s.on_day.startsWith(year) && mine.some((l) => l.d.id === s.damage_id)).map((s) => [rows.find((d) => d.id === s.damage_id)!.currency, s.amount!] as [string, number]);
  const bare = policies.some((p) => p.terms) ? projects.live.filter((p) => (!sp.p || p.id === sp.p) && (!busy.size || busy.has(p.id))).map((p) => ({ p, kinds: openRisks(policies, p.id, today) })).filter((x) => x.kinds.length) : [];
  const tips = hints.filter((h) => !sp.p || h.project_id === sp.p), sites = [...new Set([...rows.map((d) => d.project_id), ...hints.map((h) => h.project_id)])], sel = all.find((l) => l.d.id === sp.id), from = hints.find((h) => h.source === sp.source), job = (id: string) => projects.of(id)?.job_no ?? '';
  const NextPill = ({ l }: { l: Look }) => <Pill tone={l.next === 'closed' ? DSTATE_TONE[l.d.state] : l.late || l.next === 'refused' ? 'danger' : l.next === 'tell' ? (l.days <= 2 ? 'warn' : 'gold') : ['offer', 'claim'].includes(l.next) ? 'gold' : 'info'}>{l.next === 'closed' ? DSTATE_NAME[l.d.state] : nextText(l)}</Pill>;
  return (
    <div>
      <PageTitle title={tx('Insurance damages')} sub={tx('The insurer pays only when he knows in time and gets his papers')}>
        {(sites.length > 1 || sp.p) && <ProjectPick list={projects.list.filter((p) => sites.includes(p.id) || p.id === sp.p)} cur={sp.p} />}
        {add && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Report a damage')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {!rows.length && !tips.length && !bare.length ? <div className="card"><Empty icon={ShieldAlert} title={tx('No damage is reported')} text={tx('A crane against a scaffold, water in a cable room, a stolen reel: report it on the same day. The page counts the days until the insurer has to know.')} action={add && <Link href={url({ new: '1' })} scroll={false} className="btn-gold">{tx('Report a damage')}</Link>} /></div> : <>
          <StatGrid>
            <Stat label={tx('The insurer does not know yet')} value={tell.length} icon={BellRing} tone={tell.some((l) => l.late) ? 'danger' : tell.length ? 'warn' : 'ok'} href={tell.length ? url({ t: 'tell' }) : undefined} sub={tell.some((l) => l.late) ? tx('{n} damages are past the last day', { n: tell.filter((l) => l.late).length }) : tell.length ? tx('the next has to be told by {d}', { d: fmtDay(tell[0].d.tell_by) }) : tx('every damage is told')} />
            <Stat label={tx('Our turn')} value={decide.length} icon={ShieldAlert} tone={decide.length ? 'warn' : 'ok'} href={decide.length ? url({ t: 'going' }) : undefined} sub={decide.length ? nextText(decide[0]) : tx('no offer or refusal waits for us')} />
            <Stat label={tx('Expected from insurers')} value={wait.length ? sums(wait) : '0'} icon={Hourglass} sub={tx('{n} open files', { n: going.length })} />
            <Stat label={tx('Paid this year')} value={paid.length ? sums(paid) : '0'} icon={Wallet} sub={tx('{n} payments', { n: paid.length })} />
          </StatGrid>
          {tips.length > 0 && <section className="card overflow-hidden"><header className="border-b border-border/70 px-4 py-3"><h2 className="text-[14px] font-semibold">{tx('Does the insurer have to know about these?')}</h2><p className="text-[12px] text-muted">{tx('Accidents and damaged goods of the last 60 days for which nobody has opened a file')}</p></header>
            <ul className="divide-y divide-border/60">{tips.slice(0, 6).map((h) => <li key={h.source} className="grid grid-cols-1 items-center gap-x-4 gap-y-2 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_auto]"><span className="min-w-0"><span className="block text-[13px]">{h.title}</span><span className="block text-[11px] text-muted">{[job(h.project_id), DAMAGE_NAME[h.kind], fmtDay(h.on_day), h.place, h.amount ? `${fmtMoney(h.amount)} ${h.currency ?? ''}` : null].filter(Boolean).join(' · ')}</span></span>
              <span className="flex flex-wrap items-start gap-2"><Link href={url({ source: h.source, new: '1' })} scroll={false} className="btn-ghost">{tx('Open a file')}</Link><details className="relative"><summary className="btn-ghost cursor-pointer list-none">{tx('Not for the insurer')}</summary><form action={skipHint} className="card absolute end-0 z-20 mt-1 flex w-72 flex-col gap-2 p-3"><input type="hidden" name="source" value={h.source} /><input type="hidden" name="back" value={url({})} /><Field label={tx('Why not for the insurer?')} required><input name="reason" required maxLength={300} placeholder={tx('Smaller than what we carry ourselves')} className="input" /></Field><button className="btn-ghost">{tx('Do not show it again')}</button></form></details></span></li>)}</ul>
            {tips.length > 6 && <p className="border-t border-border/60 px-4 py-2 text-[12px] text-muted">{tx('and {n} older ones', { n: tips.length - 6 })}</p>}</section>}
          <section className="card overflow-hidden">
            <StatusTabs cur={tab.k} href={(k) => url({ t: k })} tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.tone }))} />
            {tab.xs.length ? <div className="overflow-x-auto"><table className="tbl w-full"><thead><tr><th>{tx('Damage')}</th><th className="hidden md:table-cell">{tx('Insurance policy')}</th><th className="hidden text-end sm:table-cell">{tx('Amount')}</th><th className="hidden lg:table-cell">{tx('In charge')}</th><th className="hidden text-end sm:table-cell">{tab.k === 'closed' ? tx('Result') : tx('Next step')}</th></tr></thead>
              <tbody>{firstRows(tab.xs, sp).map((l) => { const d = l.d, amount = d.state === 'paid' ? d.paid : d.offered ?? d.claimed ?? d.guess; return <tr key={d.id} className={`group ${sel?.d.id === d.id ? 'bg-gold/10' : ''}`}><td><Link href={url({ id: d.id })} scroll={false} className="block"><span className="line-clamp-2 font-medium group-hover:text-gold">{d.what}</span><span className="block text-[11px] text-muted">{[d.number, DAMAGE_NAME[d.kind], fmtDay(d.on_day), d.place].filter(Boolean).join(' · ')}</span><span className="mt-1 block sm:hidden"><NextPill l={l} /></span></Link></td>
                <td className="hidden max-w-[260px] text-[13px] md:table-cell">{l.policy ? <><span className="block">{l.policy.title}</span><span className="block text-[11px] text-muted">{[l.policy.issuer, l.policy.ref_no].filter(Boolean).join(' · ')}</span></> : <span className="text-danger">{tx('no policy is chosen')}</span>}</td>
                <td className="hidden whitespace-nowrap text-end text-[13px] tabular-nums sm:table-cell">{amount !== null ? money(amount, d.currency) : '—'}<span className="block text-[11px] text-muted">{d.state === 'paid' ? tx('paid') : d.offered !== null ? tx('offered') : d.claimed !== null ? tx('asked for') : amount !== null ? tx('our guess') : ''}</span></td>
                <td className="hidden whitespace-nowrap text-[13px] lg:table-cell">{people.name(d.owner_id)}</td><td className="hidden text-end sm:table-cell"><NextPill l={l} />{l.next === 'closed' ? <span className="mt-0.5 block text-[11px] text-muted">{fmtDay(d.closed_on)}</span> : l.lapses <= LAPSE_SOON && <span className="mt-0.5 block text-[11px] text-danger">{tx('the claim lapses on {d}', { d: fmtDay(d.lapses_on) })}</span>}</td></tr>; })}</tbody></table><MoreRows of={tab.xs.length} /></div>
              : <Empty compact icon={ShieldCheck} title={tx('Nothing here')} />}
          </section>
          {bare.length > 0 && <section className="card overflow-hidden"><header className="border-b border-border/70 px-4 py-3"><h2 className="text-[14px] font-semibold">{tx('What no policy pays for today')}</h2><p className="text-[12px] text-muted">{tx('If this happens on one of these sites, we pay it ourselves')}</p></header>
            <ul className="divide-y divide-border/60">{bare.map(({ p, kinds }) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2.5 text-[13px]"><Link href={`/app/contracts/papers?p=${p.id}&kind=insurance`} className="hover:text-gold">{p.job_no} · {p.name}</Link><span className="flex flex-wrap gap-1.5">{kinds.map((k) => <Pill key={k} tone="muted">{DAMAGE_NAME[k]}</Pill>)}</span></li>)}</ul></section>}
        </>}
      </div>
      {add && sp.new ? <ReportForm /> : sel ? (sp.edit && may(sel.d) && !sel.d.closed_on ? <EditForm l={sel} /> : <Panel l={sel} />) : null}
    </div>);

  function ReportForm() {
    return (
      <SidePanel wide title={tx('Report a damage')} sub={from ? from.title : tx('Two minutes on the phone, while it can still be seen')} close={url({})}>
        <form action={reportDamage} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{from && <input type="hidden" name="source" value={from.source} />}
          {from ? <input type="hidden" name="project_id" value={from.project_id} /> : <Field label={tx('Project')} required wide><select name="project_id" required defaultValue={sp.p ?? only(projects.live)} className="input"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>}
          <Field label={tx('What was damaged?')} required><Select name="kind" required defaultValue={from?.kind ?? ''} className="input"><option value="">—</option>{DAMAGE_KINDS.map((k) => <option key={k} value={k}>{DAMAGE_NAME[k]}</option>)}</Select></Field>
          <Field label={tx('On which day?')} required><DateField name="on" required defaultValue={from?.on_day ?? today} /></Field>
          <Field label={tx('What happened?')} required wide><textarea name="what" required rows={3} maxLength={2000} defaultValue={from?.title ?? ''} placeholder={tx('The boom of the excavator hit the formwork of pier 3; two panels and a prop are bent.')} className="input" /></Field>
          <Field label={tx('Where did it happen?')} wide><input name="place" maxLength={200} defaultValue={from?.place ?? ''} className="input" /></Field>
          <Field label={tx('What will it cost, roughly?')} hint={tx('a guess is enough')}><input name="guess" inputMode="decimal" defaultValue={amountInput(from?.amount)} className="input tabular-nums" /></Field>
          <Field label={tx('Currency')}><Select name="currency" defaultValue={from?.currency ?? 'TRY'} className="input">{[...new Set([...CURRENCIES, from?.currency ?? 'TRY'])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <button className="btn-gold sm:col-span-2">{tx('Report it')}</button></form>
      </SidePanel>);
  }
  function EditForm({ l }: { l: Look }) {
    const d = l.d, list = policies.filter((p) => p.id === d.paper_id || ((!p.project_id || p.project_id === d.project_id) && p.status !== 'cancelled' && (p.issued_on ?? '') <= d.on_day && (p.expires_on ?? '9999') >= d.on_day));
    return (
      <SidePanel wide title={tx('Edit the file')} sub={d.number} close={url({ id: d.id })}>
        <form action={saveDamage} className="grid grid-cols-1 gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={url({ id: d.id })} />
          <Field label={tx('What was damaged?')}><Select name="kind" defaultValue={d.kind} className="input">{DAMAGE_KINDS.map((k) => <option key={k} value={k}>{DAMAGE_NAME[k]}</option>)}</Select></Field><Field label={tx('On which day?')} required><DateField name="on" required defaultValue={d.on_day} /></Field>
          <Field label={tx('What happened?')} required wide><textarea name="what" required rows={3} maxLength={2000} defaultValue={d.what} className="input" /></Field><Field label={tx('Where did it happen?')} wide><input name="place" maxLength={200} defaultValue={d.place ?? ''} className="input" /></Field>
          <Field label={tx('What will it cost, roughly?')}><input name="guess" inputMode="decimal" defaultValue={amountInput(d.guess)} className="input tabular-nums" /></Field><Field label={tx('Currency')}><Select name="currency" defaultValue={d.currency} className="input">{[...new Set([...CURRENCIES, d.currency])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label={tx('Insurance policy')} hint={tx('those in force on the day of the damage')} wide><Select name="paper_id" defaultValue={d.paper_id ?? ''} className="input"><option value="">—</option>{list.map((p) => <option key={p.id} value={p.id}>{[p.title, p.issuer, p.ref_no].filter(Boolean).join(' · ')}</option>)}</Select></Field>
          <Field label={tx('The insurer has to know by')} hint={tx('moves by itself with another policy')}><DateField name="tell_by" defaultValue={d.tell_by} /></Field><Field label={tx('File number of the insurer')}><input name="file_no" maxLength={80} defaultValue={d.file_no ?? ''} className="input" /></Field>
          <Field label={tx('In charge')} hint={tx('Gets the reminders')} wide><PeopleSelect name="owner_id" list={people.list} value={d.owner_id} /></Field><button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>
      </SidePanel>);
  }
  function Panel({ l }: { l: Look }) {
    const d = l.d, can = may(d), p = l.policy, t = p?.terms ?? null, here = url({ id: d.id }), own = papers.filter((x) => x.damage_id === d.id).sort((a, b) => a.sort - b.sort), log = steps.filter((s) => s.damage_id === d.id), isOpen = !d.closed_on, small = isOpen && tooSmall(d, p);
    const letter = [tx('Notice of a damage: {ref}', { ref: d.number }), '', tx('Policy: {p}', { p: p ? [p.title, p.ref_no].filter(Boolean).join(' · ') : '…' }), tx('Day and place: {d}, {w}', { d: fmtDay(d.on_day), w: [projects.of(d.project_id)?.name, d.place].filter(Boolean).join(', ') }), tx('What happened: {w}', { w: d.what }), d.guess ? tx('Expected damage: about {n}', { n: money(d.guess, d.currency) }) : '', '', tx('Please open a file, tell us its number and send an expert. We leave the place as it is until then, as far as safety allows.')].filter((x, i, a) => x || (i && a[i - 1])).join('\n');
    const Hidden = ({ kind }: { kind?: string }) => <><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={here} />{kind && <input type="hidden" name="kind" value={kind} />}</>, box = 'grid grid-cols-1 items-start gap-3 rounded-xl border border-border p-4 sm:grid-cols-2';
    return (
      <SidePanel wide title={d.number} sub={[projects.of(d.project_id)?.name, DAMAGE_NAME[d.kind], fmtDay(d.on_day)].filter(Boolean).join(' · ')} close={url({})} actions={<><Pill tone={DSTATE_TONE[d.state]}>{DSTATE_NAME[d.state]}</Pill>{can && isOpen && <Link href={url({ id: d.id, edit: '1' })} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}</>}>
        <div className="space-y-5">
          <p className="whitespace-pre-line text-[14px]">{d.what}</p>
          {isOpen && <p className={`text-[13px] font-medium ${l.late || l.next === 'refused' ? 'text-danger' : ''}`}>{nextText(l)}{l.next === 'tell' && t?.tell_who ? ` · ${t.tell_who}` : ''}</p>}
          {small && <p className="rounded-xl border border-gold/50 bg-gold/10 px-4 py-3 text-[13px]">{tx('We carry {n} of every damage ourselves, so the insurer would pay nothing for this one. Close the file, or tell him all the same if it may become bigger.', { n: money(l.money.carry ?? 0, d.currency) })}</p>}
          <Props rows={[[tx('Insurance policy'), p ? <Link key="p" href={`/app/contracts/papers?id=${p.id}`} className="text-gold hover:underline">{[p.title, p.issuer, p.ref_no].filter(Boolean).join(' · ')}</Link> : <span key="n" className="text-danger">{tx('no policy is chosen')}</span>], [tx('Place'), d.place ?? false], [tx('The insurer has to know by'), d.told_on ? false : fmtDay(d.tell_by)], [tx('Insurer told on'), d.told_on ? `${fmtDay(d.told_on)}${d.told_on > d.tell_by ? ` · ${tx('{n} days too late', { n: dayDiff(d.tell_by, d.told_on) })}` : ''}` : false], [tx('File number of the insurer'), d.file_no ?? false], [tx('Expert'), d.expert ? `${d.expert} · ${fmtDay(d.expert_on)}` : false], [tx('Our guess'), d.guess !== null ? money(d.guess, d.currency) : false], [tx('Amount asked for'), d.claimed !== null ? money(d.claimed, d.currency) : false], [tx('We carry ourselves'), l.money.carry ? money(l.money.carry, d.currency) : false], [tx('To be expected'), isOpen && l.money.expect ? money(l.money.expect, d.currency) : false], [tx('Offered'), d.offered !== null ? money(d.offered, d.currency) : false], [tx('Paid'), d.paid ? money(d.paid, d.currency) : false], [tx('The claim lapses on'), isOpen ? fmtDay(d.lapses_on) : false], [tx('In charge'), people.name(d.owner_id)], [tx('Reported by'), people.name(d.created_by)]]} />
          {isOpen && l.money.short !== null && l.money.short > 0.5 && <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[13px]">{tx('The offer is {n} lower than what the policy promises for this damage. Ask for the calculation of the expert before you accept.', { n: money(l.money.short, d.currency) })}</p>}
          {l.next === 'tell' && <CopyText text={letter} label={tx('Text for the insurer')} className="btn-ghost" />}
          {can && l.next === 'tell' && <form action={stepDamage} className={box}><Hidden kind="told" /><p className="text-[13px] font-semibold sm:col-span-2">{tx('The insurer has been told')}</p><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field><Field label={tx('File number of the insurer')} hint={tx('may be added later')}><input name="file_no" maxLength={80} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Enter as told')}</button></form>}
          {(own.length > 0 || (can && isOpen)) && <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('What the insurer asks for')} · {tx('{a} of {b} there', { a: own.filter((x) => x.got_on).length, b: own.length })}</p>
            <ul className="divide-y divide-border/60 text-[13px]">{own.map((x) => <li key={x.id} className="flex items-center justify-between gap-3 py-1.5"><span className="min-w-0"><span className={x.got_on ? 'text-muted' : ''}>{x.what}</span>{x.got_on && <span className="ms-2 text-[11px] text-muted">{fmtDay(x.got_on)}</span>}</span>
              {can && isOpen && <span className="flex shrink-0 items-center gap-3"><form action={tickPaper}><input type="hidden" name="paper" value={x.id} /><input type="hidden" name="back" value={here} />{x.got_on ? <button className="text-[12px] text-muted hover:text-ink">{tx('missing again')}</button> : <><input type="hidden" name="on" value={today} /><button className="text-[12px] text-gold hover:underline">{tx('it is there')}</button></>}</form>{!x.got_on && <form action={dropPaper}><input type="hidden" name="paper" value={x.id} /><input type="hidden" name="back" value={here} /><DeleteButton what={x.what} className="text-[12px] text-muted hover:text-danger">{tx('not needed')}</DeleteButton></form>}</span>}</li>)}</ul>
            {can && isOpen && <form action={addPaper} data-reset className="mt-2 flex gap-2"><Hidden /><input name="what" required maxLength={200} aria-label={tx('Another paper')} placeholder={tx('Another paper')} className="input min-w-0 flex-1" /><button className="btn-ghost">{tx('Add')}</button></form>}</div>}
          <div><p className="mb-1 text-[12px] font-semibold text-muted">{tx('Photos and papers')}</p><Files supabase={supabase} type="ct_damage" id={d.id} back={here} can={add} /></div>
          {can && isOpen && d.told_on && <NextForm key={`${l.next}${log.length}`} l={l} box={box} hidden={Hidden} />}
          {can && <Rest l={l} box={box} hidden={Hidden} />}
          {log.length > 0 && <div><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-[12px] font-semibold text-muted">{tx('What has happened')}</p>{can && <form action={undoDamage}><Hidden /><ConfirmButton className="text-[12px] text-muted hover:text-ink" title={tx('Take the last entry back?')} message={tx('It is removed, and the file stands where it stood before: {what}', { what: DSTEP_NAME[log[0].kind] })} confirmLabel={tx('Take it back')}>{tx('Take the last entry back')}</ConfirmButton></form>}</div><Timeline items={log.map((s: DStep) => ({ when: fmtDay(s.on_day), who: people.name(s.by_user), text: [DSTEP_NAME[s.kind], s.amount ? money(s.amount, d.currency) : null, s.note].filter(Boolean).join(' · '), tone: s.kind === 'refused' ? 'danger' as const : s.kind === 'paid' || s.kind === 'advance' ? 'ok' as const : 'info' as const }))} /></div>}
          {every && !log.length && <form action={dropDamage} className="border-t border-border pt-4"><Hidden /><DeleteButton what={d.number} className="text-[13px] text-danger">{tx('Delete')}</DeleteButton></form>}
        </div>
      </SidePanel>);
  }
  type Hid = (p: { kind?: string }) => React.JSX.Element;
  /** The step that comes next on this file: one form, already on the right thing. */
  function NextForm({ l, box, hidden: Hidden }: { l: Look; box: string; hidden: Hid }) {
    const d = l.d, expect = l.money.expect, set = l.next === 'papers' || l.next === 'claim' ? ['claimed', 'expert', 'offered', 'advance', 'refused'] : l.next === 'wait' ? ['offered', 'expert', 'advance', 'paid', 'refused', 'claimed'] : l.next === 'offer' ? ['paid', 'advance', 'offered', 'claimed', 'refused'] : ['open'];
    if (l.next === 'refused') return (
      <form action={stepDamage} className={box}><Hidden kind="open" /><p className="text-[13px] font-semibold sm:col-span-2">{tx('We object')}</p><p className="-mt-2 text-[12px] text-muted sm:col-span-2">{tx('In Türkiye the Insurance Arbitration Commission decides within months and costs little. The claim lapses on {d}.', { d: fmtDay(d.lapses_on) })}</p><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field><Field label={tx('With what reason?')}><input name="note" maxLength={1000} className="input" /></Field><button className="btn-gold sm:col-span-2">{tx('Open the file again')}</button></form>);
    return (
      <form action={stepDamage} data-reset className={box}><Hidden /><p className="text-[13px] font-semibold sm:col-span-2">{tx('What has happened?')}</p>
        <Field label={tx('Step')} wide><select name="kind" defaultValue={set[0]} className="input">{set.map((k) => <option key={k} value={k}>{DSTEP_NAME[k as DStep['kind']]}</option>)}</select></Field>
        <Field label={tx('Amount')} hint={tx('claimed, offered or paid')}><input name="amount" inputMode="decimal" defaultValue={amountInput(l.next === 'offer' ? (d.offered ?? 0) - d.paid || null : l.next === 'claim' || l.next === 'papers' ? d.guess : null)} className="input tabular-nums" /></Field><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field>
        <Field label={tx('Name of the expert')} hint={tx('only for his visit')}><input name="expert" maxLength={160} className="input" /></Field><Field label={tx('Note')} hint={tx('needed for a refusal')}><input name="note" maxLength={1000} className="input" /></Field>
        {expect !== null && expect > 0 && <p className="text-[12px] text-muted sm:col-span-2">{tx('By the policy about {n} is to be expected.', { n: money(expect, d.currency) })}</p>}
        <button className="btn-gold sm:col-span-2">{tx('Enter')}</button></form>);
  }
  /** What is needed seldom: a note, closing without a claim, opening again. */
  function Rest({ l, box, hidden: Hidden }: { l: Look; box: string; hidden: Hid }) {
    const d = l.d;
    return (
      <details className="text-[13px]"><summary className="cursor-pointer font-semibold">{tx('Note, close, open again')}</summary><div className="mt-3 space-y-3">
        <form action={stepDamage} data-reset className={box}><Hidden kind="note" /><Field label={tx('Note')} required wide><input name="note" required maxLength={1000} className="input" /></Field><button className="btn-ghost sm:col-span-2">{tx('Add the note')}</button></form>
        {!d.closed_on ? <form action={stepDamage} className={box}><Hidden kind="dropped" /><p className="font-semibold sm:col-span-2">{tx('We ask for nothing')}</p><Field label={tx('Why?')} required wide><input name="note" required maxLength={1000} placeholder={tx('Smaller than what we carry ourselves')} className="input" /></Field><button className="btn-ghost sm:col-span-2">{tx('Close the file')}</button></form>
          : <form action={stepDamage}><Hidden kind="open" /><ConfirmButton className="btn-ghost" title={tx('Open this file again?')} message={tx('It then stands among the open ones, with everything that was entered.')} confirmLabel={tx('Open again')}>{tx('Open again')}</ConfirmButton></form>}
      </div></details>);
  }
}
