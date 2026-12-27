import Link from 'next/link';
import { Boxes } from 'lucide-react';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import { Empty, FilterChips, Pill } from '@/components/ui';
import { dayDiff } from '@/lib/claims';
import { todayIst } from '@/lib/day';
import { loadProjects } from '@/lib/design-server';
import { fixText, lotSum, stepName, WAIT_NAME, WAITS, waitOf, type Piece, type Wait } from '@/lib/fabrication';
import { loadBoard, loadLoads, loadLots, loadZones, PIECE, toPiece } from '@/lib/fabrication-server';
import { fmtDay, fmtNum } from '@/lib/format';
import { loadRights } from '@/lib/rights';
import { requireActive } from '@/lib/session';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import SelectAll from '../../dcc/SelectAll';
import { ProjectPick } from '../../contracts/parts';
import { PageTitle } from '../../supply-chain/PageTitle';
import { fixPieces, putOnLoad, releasePieces, revisionFits, stepPieces } from '../actions';
import { kilos, NoSight } from '../parts';
import { PiecePanel } from './PiecePanel';
import { findWords } from '@/lib/find-words';

export type SP = { all?: string; p?: string; at?: string; f?: string; job?: string; zone?: string; q?: string; page?: string; id?: string; edit?: string; new?: string };
const SIZE = 100;

/** The parts list with its steps: choose what the pieces wait for, tick the ones that are done, press once. */
export default async function Pieces(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive(), rights = await loadRights(supabase, 'fabrication');
  if (!rights.has('fabrication.records.view')) return <div><PageTitle title={tx('Pieces')} /><div className="p-4 sm:p-6"><NoSight /></div></div>;
  const today = todayIst(), one = sp.id ? (await supabase.from('v_fb_pieces').select(PIECE).eq('id', sp.id).maybeSingle()).data : null, [projects, lots] = await Promise.all([loadProjects(supabase), loadLots(supabase)]), used = [...new Set(lots.map((l) => l.project_id))];
  const cur = projects.of(sp.p) ?? projects.of((one as any)?.project_id) ?? projects.of(lots.find((l) => l.id === sp.job)?.project_id) ?? projects.of(used[0]);
  if (!cur) return <div><PageTitle title={tx('Pieces')} /><div className="p-4 sm:p-6"><div className="card"><Empty icon={Boxes} title={tx('No piece yet')} text={tx('Open a shop job and paste its parts list.')} action={<Link href="/app/fabrication" className="btn-ghost">{tx('Shop board')}</Link>} /></div></div></div>;
  const at = (WAITS as string[]).includes(sp.at ?? '') ? sp.at as Wait : null, f = sp.f === 'fix' || sp.f === 'old' ? sp.f : null, mine = lots.filter((l) => l.project_id === cur.id), job = mine.find((l) => l.id === sp.job), page = Math.max(1, Number(sp.page) || 1), word = sp.q?.replace(/[%_,()*\\]/g, ' ').trim();
  let q: any = supabase.from('v_fb_pieces').select(PIECE, { count: 'exact' }).eq('project_id', cur.id);
  if (at === 'ready') q = q.eq('ready', true); else if (at === 'paint') q = q.eq('stage', 'checked').eq('ready', false); else if (at) q = q.eq('stage', ({ begin: 'todo', making: 'cut', inspect: 'made', road: 'sent', site: 'site', set: 'set' } as Record<string, string>)[at]);
  if (f === 'fix') q = q.not('fix', 'is', null); if (f === 'old') q = q.eq('old', true); if (job) q = q.eq('lot_id', job.id); if (sp.zone) q = q.eq('zone_id', sp.zone); q = findWords(q, word, ['mark', 'name', 'doc_number', 'line']);
  q = sp.zone ? q.order('seq', { nullsFirst: false }) : at && at !== 'begin' ? q.order('stage_on', { ascending: at !== 'set' }) : q;
  const [found, rows, zones, loads] = await Promise.all([q.order('mark').order('id').range((page - 1) * SIZE, page * SIZE - 1), loadBoard(supabase, cur.id), loadZones(supabase, cur.id), loadLoads(supabase, cur.id)]);
  const list = ((found.data ?? []) as any[]).map(toPiece), total = found.count ?? 0, sel = one ? toPiece(one) : null, sums = (job ? [job] : mine).map((l) => lotSum(l, rows)), n = (w: Wait) => sums.reduce((a, s) => a + (s.at[w]?.n ?? 0), 0), all = sums.reduce((a, s) => a + s.n, 0), fixes = sums.reduce((a, s) => a + s.fixes, 0), olds = sums.reduce((a, s) => a + s.olds, 0), exact = !sp.zone && !word;
  const url = (o: Partial<SP>) => { const x = new URLSearchParams(Object.entries({ p: cur.id, at: sp.at, f: sp.f, job: sp.job, zone: sp.zone, q: sp.q, ...o }).filter(([, v]) => v) as [string, string][]); return `/app/fabrication/pieces?${x}`; };
  // Joints of the lines that wait for an inspection: a spool is not finished while its welds are open
  const lines = at === 'inspect' ? [...new Set(list.map((p) => p.line).filter((x): x is string => !!x))] : [], joints = new Map<string, { n: number; ok: number }>();
  if (lines.length) for (const w of (await supabase.from('v_qc_welds').select('line, state').eq('project_id', cur.id).in('line', lines).order('id').limit(1000)).data ?? []) { const j = joints.get(w.line) ?? { n: 0, ok: 0 }; joints.set(w.line, { n: j.n + 1, ok: j.ok + (w.state === 'ok' ? 1 : 0) }); }
  const does = { steps: rights.has('fabrication.steps.change'), checks: rights.has('fabrication.checks.change'), loads: rights.has('fabrication.loads.change'), plan: rights.has('fabrication.plan.change') };
  const acts = f === 'fix' ? does.checks : f === 'old' ? does.plan || does.steps || does.checks : at === 'inspect' ? does.checks : at === 'ready' ? does.loads || does.steps : at && ['begin', 'making', 'paint', 'site'].includes(at) ? does.steps : false, nexts = [...new Set(list.map((p) => stepName(p.next ?? 'set', p.kind)))];
  const zone = zones.find((z) => z.id === sp.zone), yard = loads.filter((b) => !b.sent_on), chips = [job && { label: job.title, href: url({ job: undefined, page: undefined }) }, zone && { label: zone.name, href: url({ zone: undefined, page: undefined }) }, word && { label: `“${sp.q}”`, href: url({ q: undefined, page: undefined }) }].filter(Boolean) as { label: string; href: string }[];
  const Step = ({ k, label, c, tone }: { k: string; label: string; c: number | null; tone?: 'danger' }) => { const on = k === (f ?? at ?? ''); return <Link href={url({ at: ['fix', 'old', ''].includes(k) ? undefined : k, f: k === 'fix' || k === 'old' ? k : undefined, page: undefined })} scroll={false} aria-current={on ? 'true' : undefined} className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] transition ${on ? 'bg-ink font-medium text-canvas' : 'bg-surface-2 text-muted hover:text-ink'}`}>{label}{c !== null && <span className={`ms-1.5 tabular-nums ${on ? '' : c && tone ? 'text-danger' : 'opacity-70'}`}>{fmtNum(c, 0)}</span>}</Link>; };
  return (
    <div>
      <PageTitle title={tx('Pieces')} sub={tx('Choose what the pieces wait for, tick the ones that are done')}>
        <ProjectPick list={projects.list.filter((p) => used.includes(p.id))} cur={cur.id} keep={{ at: sp.at, f: sp.f }} one />
        {does.plan && <Link href={url({ new: '1' })} scroll={false} className="btn-ghost">{tx('Add a piece')}</Link>}
      </PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        <section className="card overflow-hidden">
          <nav className="tabrow gap-1.5 px-4 pt-3" aria-label={tx('What the pieces wait for')}><Step k="" label={tx('All')} c={exact ? all : null} />{WAITS.map((w) => <Step key={w} k={w} label={WAIT_NAME[w]} c={exact ? n(w) : null} />)}{(fixes > 0 || f === 'fix') && <Step k="fix" label={tx('Need a correction')} c={exact ? fixes : null} tone="danger" />}{(olds > 0 || f === 'old') && <Step k="old" label={tx('Older revision')} c={exact ? olds : null} tone="danger" />}</nav>
          <form className="grid grid-cols-2 gap-2 px-4 py-3 sm:flex sm:flex-wrap sm:items-center" data-nodraft><input type="hidden" name="p" value={cur.id} />{sp.at && <input type="hidden" name="at" value={sp.at} />}{sp.f && <input type="hidden" name="f" value={sp.f} />}
            <select name="job" defaultValue={sp.job ?? ''} aria-label={tx('Shop job')} className="input sm:!w-64"><option value="">{tx('All shop jobs')}</option>{mine.map((l) => <option key={l.id} value={l.id}>{l.number} · {l.title}</option>)}</select>
            <select name="zone" defaultValue={sp.zone ?? ''} aria-label={tx('Erection zone')} className="input sm:!w-52"><option value="">{tx('All erection zones')}</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
            <input name="q" defaultValue={sp.q ?? ''} placeholder={tx('Mark, name, drawing or line')} aria-label={tx('Mark, name, drawing or line')} className="input sm:!w-56" /><button className="btn-ghost">{tx('Search')}</button></form>
          {chips.length > 0 && <div className="px-4 pb-3"><FilterChips chips={chips} clear={url({ job: undefined, zone: undefined, q: undefined, page: undefined })} /></div>}
          {!list.length ? <Empty compact title={at === 'inspect' ? tx('No piece waits for an inspection') : f === 'fix' ? tx('No piece needs a correction') : f === 'old' ? tx('Every piece follows the valid revision') : tx('No piece here')} /> : <form>
            {/* The Enter key must not press the first of these buttons */}<button disabled hidden aria-hidden="true" />
            <input type="hidden" name="back" value={url({ page: sp.page })} /><input type="hidden" name="project_id" value={cur.id} />
            {acts && <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-border/70 bg-surface-2/40 px-4 py-2.5"><SelectAll name="piece" />
              <span className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
                {f === 'fix' ? <><ConfirmButton formAction={releasePieces} className="btn-gold" title={tx('Release the ticked pieces?')} reason={{ name: 'what', label: tx('What was done'), placeholder: tx('Hole drilled again, checked with the template') }} confirmLabel={tx('It may go on')}>{tx('Corrected, may go on')}</ConfirmButton>
                  {list.some((p) => p.old) && <ConfirmButton formAction={releasePieces} name="rev" value="on" className="btn-ghost" title={tx('Corrected to the new revision?')} message={tx('The ticked pieces count as made to the revision that is valid now.')} reason={{ name: 'what', label: tx('What was done') }} confirmLabel={tx('It may go on')}>{tx('Corrected to the new revision')}</ConfirmButton>}</>
                : f === 'old' ? <>{does.plan && <ConfirmButton formAction={revisionFits} className="btn-ghost" title={tx('The change does not touch these pieces?')} message={tx('They count as made to the valid revision, with your reason beside it.')} reason={{ name: 'what', label: tx('Why not'), required: true, placeholder: tx('Only the stair on axis 7 was changed') }} confirmLabel={tx('Save')}>{tx('The change does not touch them')}</ConfirmButton>}
                  <ConfirmButton formAction={fixPieces} className="btn-gold" title={tx('What has to be corrected?')} message={tx('The ticked pieces stand still until somebody releases them.')} reason={{ name: 'what', label: tx('What has to be corrected'), required: true }} confirmLabel={tx('Save')}>{tx('Has to be corrected')}</ConfirmButton></>
                : at === 'ready' ? <>{does.steps && <ConfirmButton formAction={stepPieces} name="to" value="site" className="btn-ghost" title={tx('Enter the arrival without a truck?')} message={tx('For a shop on the site: the ticked pieces count as arrived today.')} confirmLabel={tx('Enter')}>{tx('Is on site already')}</ConfirmButton>}
                  {does.loads && <><select name="load_id" defaultValue={yard[0]?.id ?? ''} aria-label={tx('Truckload')} className="input !w-52"><option value="">{tx('A new truckload')}</option>{yard.map((b) => <option key={b.id} value={b.id}>{b.number}{b.plate ? ` · ${b.plate}` : ''}</option>)}</select><button formAction={putOnLoad} className="btn-gold">{tx('Put on the truck')}</button></>}</>
                : <><span className="w-40"><DateField name="on" defaultValue={today} /></span>{at === 'inspect' && <ConfirmButton formAction={fixPieces} className="btn-ghost" title={tx('What has to be corrected?')} message={tx('The ticked pieces stand still until somebody releases them.')} reason={{ name: 'what', label: tx('What has to be corrected'), required: true }} confirmLabel={tx('Save')}>{tx('Has to be corrected')}</ConfirmButton>}
                  <button formAction={stepPieces} className="btn-gold">{nexts.length === 1 ? tx('Mark as “{step}”', { step: nexts[0] }) : tx('To the next step')}</button></>}</span></div>}
            <div className="overflow-x-auto"><table className="tbl sm:min-w-[900px]">
              <thead><tr>{acts && <th className="w-8"><span className="sr-only">{tx('Pick')}</span></th>}<th>{tx('Mark')}</th><th className="hidden sm:table-cell">{tx('Shop job')}</th><th className="hidden sm:table-cell">{tx('Erection zone')}</th><th className="hidden text-end sm:table-cell">{tx('Weight')}</th><th className="hidden sm:table-cell">{tx('Drawing')}</th><th>{tx('Waits for')}</th></tr></thead>
              <tbody>{firstRows(list, sp).map((p) => { const w = waitOf(p.stage, p.has_coat), j = p.line ? joints.get(p.line) : undefined, days = p.stage_on && w !== 'set' ? dayDiff(p.stage_on, today) : 0; return (
                <tr key={p.id} className={`align-top ${sel?.id === p.id ? 'bg-gold/10' : ''}`}>{acts && <td><input type="checkbox" name="piece" value={p.id} aria-label={p.mark} className="mt-1 h-4 w-4" /></td>}
                  <td><Link href={url({ id: p.id, page: sp.page })} scroll={false} className="block hover:text-gold"><span className="block font-medium">{p.mark}</span><span className="block text-[12px] text-muted">{[p.name, p.size].filter(Boolean).join(' · ')}</span></Link><span className="block text-[12px] text-muted sm:hidden">{[p.lot_title, p.zone_name, p.weight_kg ? kilos(p.weight_kg) : ''].filter(Boolean).join(' · ')}</span>
                    {j && j.ok < j.n && <Link href={`/app/qaqc/welds?p=${cur.id}&t=joints&q=${encodeURIComponent(p.line!)}`} className="block text-[12px] text-warn hover:underline">{tx('{a} of {b} welds accepted', { a: j.ok, b: j.n })}</Link>}{p.fix && <span className="block max-w-[420px] text-[12px] text-danger">{fixText(p.fix)}</span>}</td>
                  <td className="hidden max-w-[260px] sm:table-cell">{p.lot_title}<span className="block text-[12px] text-muted">{p.lot_number}</span></td><td className="hidden sm:table-cell">{p.zone_name ?? <span className="text-muted">—</span>}{p.crane_on && <span className="block text-[12px] text-muted">{tx('crane on {d}', { d: fmtDay(p.crane_on) })}</span>}</td>
                  <td className="hidden text-end tabular-nums sm:table-cell">{p.weight_kg ? kilos(p.weight_kg) : '—'}</td><td className="hidden sm:table-cell">{p.doc_number ? <><span className="code text-[12px]">{p.doc_number}</span><span className={`block text-[12px] ${p.old ? 'text-danger' : 'text-muted'}`}>{p.old ? tx('made to {a}, valid is {b}', { a: p.made_rev, b: p.valid_rev }) : p.made_rev ? tx('Rev {r}', { r: p.made_rev }) : p.valid_rev ? tx('Rev {r}', { r: p.valid_rev }) : tx('not released yet')}</span></> : <span className="text-muted">—</span>}</td>
                  <td>{p.fix ? <Pill tone="danger">{tx('Correction')}</Pill> : <Pill tone={w === 'set' ? 'ok' : w === 'inspect' ? 'warn' : 'muted'}>{WAIT_NAME[w]}</Pill>}<span className="mt-0.5 block text-[12px] text-muted">{p.load_number && w !== 'set' && w !== 'site' ? `${p.load_number} · ` : ''}{p.stage_on ? w === 'set' ? fmtDay(p.stage_on) : days > 1 ? tx('for {n} days', { n: days }) : fmtDay(p.stage_on) : ''}</span></td></tr>); })}</tbody></table><MoreRows of={list.length} /></div></form>}
          {total > SIZE && <p className="flex items-center justify-between border-t border-border/60 px-4 py-3 text-[13px] text-muted"><span>{tx('{a} to {b} of {n}', { a: (page - 1) * SIZE + 1, b: Math.min(page * SIZE, total), n: fmtNum(total, 0) })}</span><span className="flex gap-4">{page > 1 && <Link href={url({ page: String(page - 1) })} className="text-gold">{tx('Previous')}</Link>}{page * SIZE < total && <Link href={url({ page: String(page + 1) })} className="text-gold">{tx('Next')}</Link>}</span></p>}
        </section>
      </div>
      {(sel || (sp.new && does.plan)) && <PiecePanel s={supabase} p={sel as Piece | null} job={job?.id} jobs={mine.filter((l) => !l.closed_on)} zones={zones} yard={yard} does={does} edit={!!sp.edit || !sel} today={today} project={cur} close={url({ page: sp.page })} here={sel ? url({ id: sel.id, page: sp.page }) : url({ new: '1' })} />}
    </div>);
}
