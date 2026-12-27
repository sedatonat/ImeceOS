import Link from 'next/link';
import { Files, FileWarning, QrCode, RefreshCw } from 'lucide-react';
import DateField from '@/components/DateField';
import { Empty, Field, FilterChips, Pill, SidePanel, Stat, StatGrid, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDay } from '@/lib/format';
import { like } from '@/lib/dcc';
import { curProject } from '@/lib/dcc-server';
import { dayDiff } from '@/lib/claims';
import { loadPeople } from '@/lib/claims-server';
import { isLate, mustCollect, PLACE_NAME, PSTATE_NAME, PSTATE_TONE, type Doc, type Print } from '@/lib/design';
import { loadNames, loadPrints, loadProjects } from '@/lib/design-server';
import { loadRights } from '@/lib/rights';
import { istDay, todayIst } from '@/lib/day';
import { tx } from '@/lib/tx';
import { PeopleSelect } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { handOut, takeBack } from './actions';
import { only } from '@/lib/only';

type SP = { p?: string; t?: string; q?: string; new?: string; doc?: string | string[]; dq?: string; labels?: string };

/** Paper copies out on site: which revision hangs where, and which one must be collected. */
export default async function Prints(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase, user } = await requireActive();
  const today = todayIst(), [projects, people, names, rights] = await Promise.all([loadProjects(supabase), loadPeople(supabase), loadNames(supabase), loadRights(supabase, 'dokuman')]);
  const cur = projects.of(sp.p) ?? projects.of((await curProject())), can = rights.has('dokuman.prints.change'), all = await loadPrints(supabase, cur?.id);
  const url = (o: Partial<Record<keyof SP, string | undefined>>) => { const x = new URLSearchParams(Object.entries({ p: sp.p ?? (sp.new ? cur?.id : undefined), t: sp.t, q: sp.q, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/dcc/prints${x.size ? `?${x}` : ''}`; };
  const q = (sp.q ?? '').toLocaleLowerCase('tr'), hit = (p: Print) => !q || `${p.number} ${p.title} ${p.holder ?? ''} ${p.place ?? ''} ${p.location_name ?? ''}`.toLocaleLowerCase('tr').includes(q);
  const out = all.filter((p) => !p.returned_on && hit(p)), old = out.filter(mustCollect), changing = out.filter((p) => p.state === 'changing'), back = all.filter((p) => p.returned_on && hit(p)), n = (xs: Print[]) => xs.reduce((a, p) => a + p.copies, 0);
  const TABS = [{ k: 'old', l: tx('Copies to collect'), tone: 'danger' as const, xs: old }, { k: 'out', l: tx('Out on site'), xs: out }, { k: 'back', l: PSTATE_NAME.returned, xs: back }];
  const tab = TABS.find((t) => t.k === sp.t) ?? (old.length ? TABS[0] : TABS[1]), list = [...tab.xs].sort((a, b) => (tab.k === 'back' ? b.returned_on!.localeCompare(a.returned_on!) : tab.k === 'old' ? a.handed_on.localeCompare(b.handed_on) : b.handed_on.localeCompare(a.handed_on))), shown = list.slice(0, 150);
  // the revision valid on site today, for "give the new one"
  const siteRev = new Map<string, string>();
  if (can && old.length) { const { data } = await supabase.from('v_en_documents').select('id, site_rev_id').in('id', [...new Set(old.map((p) => p.document_id))].slice(0, 200)); for (const d of data ?? []) if (d.site_rev_id) siteRev.set(d.id, d.site_rev_id); }
  const picked = [sp.doc ?? []].flat(), project = cur?.id;
  let docs: (Doc & { site_rev_id: string | null })[] = [], places: { id: string; code: string; name: string }[] = [];
  if (sp.new && can && project) {
    const sel = () => supabase.from('v_en_documents').select('id, project_id, number, title, discipline, last_stage, stage, place, next_on, site_rev, site_rev_id, cur_rev').eq('project_id', project);
    const [a, b, l] = await Promise.all([picked.length ? sel().in('id', picked) : null, sp.dq ? sel().or(`number.ilike.${like(sp.dq)},title.ilike.${like(sp.dq)}`).order('number').limit(40) : picked.length ? null : sel().eq('stage', 3).order('site_done', { ascending: false }).limit(15), supabase.from('site_locations').select('id, code, name').eq('project_id', project).order('code').limit(500)]);
    const seen = new Set<string>(); docs = [...(a?.data ?? []), ...(b?.data ?? [])].filter((d: any) => !seen.has(d.id) && !!seen.add(d.id)) as any; places = l.data ?? [];
  }
  const where = (p: Print) => [p.location_name ? `${p.location_code} ${p.location_name}` : null, p.place].filter(Boolean).join(' · ') || '—';
  return (
    <div>
      <PageTitle title={tx('Prints on site')} sub={tx('Which paper copy hangs where, and which one must be collected')}>
        <form className="flex flex-wrap gap-2" data-nodraft>
          {sp.p && <input type="hidden" name="p" value={sp.p} />}
          <input name="q" defaultValue={sp.q} placeholder={tx('Drawing, place or person')} aria-label={tx('Drawing, place or person')} className="input !w-52" /><button className="btn-ghost">{tx('Show')}</button>
        </form>
        {can && <Link href={url({ new: '1' })} scroll={false} className={sp.labels ? 'btn-ghost' : 'btn-gold'}>{tx('Hand out prints')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {sp.labels && <div className="card flex flex-wrap items-center gap-3 border-gold/50 px-4 py-3 text-[14px]"><QrCode size={20} className="text-gold" /><span className="min-w-0 flex-1">{tx('Stick the label on the paper: whoever scans it sees whether the copy is still valid.')}</span><a href={`/api/label/baski/${project ?? 'x'}?ids=${sp.labels}`} target="_blank" rel="noreferrer" className="btn-gold">{tx('Print the labels')}</a></div>}
        {cur && cur.id !== (await curProject()) && <FilterChips chips={[{ label: `${cur.job_no} · ${cur.name}`, href: url({ p: undefined }) }]} />}
        <StatGrid cols={3}>
          <Stat label={tx('Copies to collect')} value={n(old)} icon={FileWarning} tone={old.length ? 'danger' : 'ok'} sub={old.length ? tx('old copies of {n} drawings are still out', { n: new Set(old.map((p) => p.document_id)).size }) : tx('Every copy out there is valid')} href={url({ t: 'old' })} />
          <Stat label={tx('Out on site')} value={n(out)} icon={Files} sub={tx('copies of {n} drawings', { n: new Set(out.map((p) => p.document_id)).size })} href={url({ t: 'out' })} />
          <Stat label={tx('About to change')} value={n(changing)} icon={RefreshCw} tone={changing.length ? 'warn' : undefined} sub={tx('a new revision is with the reviewer')} href={url({ t: 'out' })} />
        </StatGrid>
        <section className="card overflow-hidden">
          <StatusTabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, n: t.xs.length, tone: t.xs.length ? t.tone : undefined }))} cur={tab.k} href={(k) => url({ t: k })} />
          {shown.length ? <ul className="divide-y divide-border/60">{shown.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <span className="min-w-0 flex-1 basis-64"><Link href={`/app/dcc/documents/${p.document_id}`} className="block text-[14px] font-medium hover:text-gold">{p.title}</Link><span className="block text-[12px] text-muted"><span className="code">{p.number}</span>{!cur && <> · {projects.of(p.project_id)?.job_no}</>}</span></span>
              <span className="min-w-0 basis-52 text-[13px]"><span className="block">{where(p)}</span><span className="block text-[12px] text-muted">{p.holder ?? '—'} · {p.copies === 1 ? tx('1 copy') : tx('{n} copies', { n: p.copies })} · {fmtDay(p.handed_on)}</span></span>
              <span className="basis-44 text-[13px]"><Pill tone={PSTATE_TONE[p.state]}>{PSTATE_NAME[p.state]}</Pill><span className="mt-1 block text-[12px] text-muted">{p.state === 'old' ? tx('Rev {a} is out, Rev {b} is valid since {d}', { a: p.rev, b: p.valid_rev ?? '', d: fmtDay(p.valid_since) }) : tx('Rev {r}', { r: p.rev })}{p.state === 'old' && p.last_scan_at && p.valid_since && istDay(p.last_scan_at) > p.valid_since && <span className="block text-danger">{tx('still scanned on {d}', { d: fmtDay(p.last_scan_at) })}</span>}</span></span>
              {can && !p.returned_on && <span className="flex flex-wrap gap-2"><a href={`/api/label/baski/${p.project_id}?ids=${p.id}`} target="_blank" rel="noreferrer" className="btn-ghost" aria-label={tx('Label of {n}', { n: p.number })} title={tx('Print the label')}><QrCode size={15} /></a>
                <form action={takeBack} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={url({})} /><button className="btn-ghost">{tx('It came back')}</button>{p.state === 'old' && siteRev.has(p.document_id) && <button name="again" value={siteRev.get(p.document_id)} className="btn-ghost">{tx('Give the new one')}</button>}</form></span>}
              {p.returned_on && <span className="text-[12px] text-muted">{fmtDay(p.returned_on)}</span>}
            </li>))}</ul> : <Empty title={tab.k === 'old' ? tx('No old copy is out there') : tx('No print here')} text={all.length ? undefined : tx('Write down each paper copy that goes to the site. When a new revision comes, this page tells you which copies to collect.')} />}
          {list.length > shown.length && <p className="border-t border-border px-4 py-3 text-center text-[12px] text-muted">{tx('The first {a} of {b} are shown.', { a: shown.length, b: list.length })}</p>}
        </section>
      </div>

      {sp.new && can && (
        <SidePanel wide title={tx('Hand out prints')} sub={cur ? `${cur.job_no} · ${cur.name}` : tx('Choose the project first.')} close={url({})}>
          {!project ? <form className="flex flex-wrap gap-2" data-nodraft><input type="hidden" name="new" value="1" /><select name="p" required defaultValue={only(projects.live)} className="input !w-72"><option value="">—</option>{projects.live.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select><button className="btn-gold">{tx('Continue')}</button></form> : <>
            <form className="flex flex-wrap gap-2" data-nodraft><input type="hidden" name="p" value={project} /><input type="hidden" name="new" value="1" />{picked.map((d) => <input key={d} type="hidden" name="doc" value={d} />)}<input name="dq" defaultValue={sp.dq} placeholder={tx('Search number or name')} aria-label={tx('Search number or name')} className="input min-w-0 flex-1" /><button className="btn-ghost">{tx('Search')}</button></form>
            <form action={handOut} className="mt-4 space-y-4">
              <input type="hidden" name="project_id" value={project} />
              <div><p className="mb-1 text-[12px] font-semibold text-muted">{sp.dq || picked.length ? tx('Tick the drawings') : tx('Newest drawings released for the site')}</p>
                {docs.length ? <ul className="max-h-[38vh] divide-y divide-border/60 overflow-y-auto rounded-xl border border-border">{docs.map((d) => (
                  <li key={d.id}><label className={`flex min-h-[44px] items-center gap-3 px-3 py-2 text-[13px] ${d.site_rev_id ? 'cursor-pointer' : 'opacity-60'}`}><input type="checkbox" name="doc" value={d.id} disabled={!d.site_rev_id} defaultChecked={picked.includes(d.id) && !!d.site_rev_id} />{d.site_rev_id && <input type="hidden" name={`rev_${d.id}`} value={d.site_rev_id} />}
                    <span className="min-w-0 flex-1"><span className="block">{d.title}</span><span className="block text-[12px] text-muted"><span className="code">{d.number}</span> · {names.disc(d.discipline)}</span></span><span className="shrink-0 text-end text-[12px]">{d.site_rev_id ? <>{tx('Rev {r}', { r: d.site_rev ?? '' })}{d.cur_rev !== d.site_rev && <span className="block text-warn">{tx('Rev {r} is on the way', { r: d.cur_rev ?? '' })}</span>}</> : <span className={isLate(d, today) ? 'text-danger' : 'text-muted'}>{PLACE_NAME[d.place]}</span>}</span></label></li>))}</ul>
                  : <p className="rounded-xl border border-border px-3 py-4 text-center text-[13px] text-muted">{tx('No drawing found. Only drawings released for the site can be handed out.')}</p>}</div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label={tx('Place')}><select name="location_id" className="input"><option value="">—</option>{places.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</select></Field>
                <Field label={tx('Place in words')} hint={tx('If it is not in the list')}><input name="place" maxLength={120} placeholder={tx('Site office, board')} className="input" /></Field>
                <Field label={tx('Who takes it')} hint={tx('Foreman, crew or subcontractor')}><input name="holder" maxLength={120} className="input" /></Field>
                <Field label={tx('Person in the system')} hint={tx('Hears it when the copy becomes old')}><PeopleSelect name="holder_id" list={people.list} /></Field>
                <Field label={tx('Copies of each')}><input name="copies" inputMode="numeric" defaultValue={1} className="input" /></Field>
                <Field label={tx('Handed out on')}><DateField name="handed_on" defaultValue={today} /></Field>
              </div>
              <button className="btn-gold w-full">{tx('Hand out')}</button>
            </form></>}
        </SidePanel>)}
    </div>
  );
}
