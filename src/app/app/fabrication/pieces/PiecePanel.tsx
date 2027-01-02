import Link from 'next/link';
import type { SupabaseClient } from '@supabase/supabase-js';
import ConfirmButton from '@/components/ConfirmButton';
import DateField from '@/components/DateField';
import DeleteButton from '@/components/DeleteButton';
import Files from '@/components/Files';
import { Field, Pill, Props, Select, SidePanel, Stepper, Timeline, type Step } from '@/components/ui';
import { loadPeople } from '@/lib/claims-server';
import { fixText, stagesOf, stepName, WAIT_NAME, waitOf, type Load, type Lot, type Piece, type Zone } from '@/lib/fabrication';
import { loadMoves } from '@/lib/fabrication-server';
import { istDay } from '@/lib/day';
import { fmtDateTime, fmtDay, amountInput } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import { backPieces, dropPieces, fixPieces, putOnLoad, releasePieces, revisionFits, savePiece, stepPieces } from '../actions';
import { kilos } from '../parts';

type Does = { steps: boolean; checks: boolean; loads: boolean; plan: boolean };

/** One piece: its way through the shop, the revision it was made to, its welds, photos and history. The QR label on it opens this panel. */
export async function PiecePanel({ s, p, job, jobs, zones, yard, does, edit, today, project, close, here }: { s: SupabaseClient; p: Piece | null; job?: string; jobs: Lot[]; zones: Zone[]; yard: Load[]; does: Does; edit: boolean; today: string; project: { id: string; name: string }; close: string; here: string }) {
  if (!p || (edit && does.plan)) return (
    <SidePanel title={p ? tx('Edit piece {m}', { m: p.mark }) : tx('Add a piece')} sub={p ? p.lot_title : project.name} close={p ? here : close}>
      {!p && !jobs.length ? <p className="text-[13px] text-muted">{tx('Open a shop job first.')}</p> : <form action={savePiece} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input type="hidden" name="back" value={p ? here : close} />{p ? <input type="hidden" name="id" value={p.id} /> : <Field label={tx('Shop job')} required wide><Select name="lot_id" required defaultValue={job ?? jobs[0]?.id} className="input">{jobs.map((l) => <option key={l.id} value={l.id}>{l.number} · {l.title}</option>)}</Select></Field>}
        <Field label={tx('Mark')} required><input name="mark" required maxLength={60} defaultValue={p?.mark} className="input" /></Field><Field label={tx('Name')}><input name="name" maxLength={160} defaultValue={p?.name ?? ''} placeholder={tx('Column, girder, spool')} className="input" /></Field>
        <Field label={tx('Size')}><input name="size" maxLength={120} defaultValue={p?.size ?? ''} className="input" /></Field><Field label={tx('Weight (kg)')}><input name="weight_kg" inputMode="decimal" defaultValue={amountInput(p?.weight_kg, 6)} className="input tabular-nums" /></Field>
        <Field label={tx('Erection zone')}><Select name="zone_id" defaultValue={p?.zone_id ?? ''} className="input"><option value="">—</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select></Field><Field label={tx('Place in the order of erection')}><input name="seq" inputMode="numeric" defaultValue={numberInput(p?.seq)} className="input tabular-nums" /></Field>
        <Field label={tx('Number of the drawing')} hint={tx('As it stands in the document register')}><input name="drawing" maxLength={120} defaultValue={p?.doc_number ?? ''} className="input" /></Field><Field label={tx('Line in the weld log')} hint={tx('Its welds are shown beside the piece')}><input name="line" maxLength={80} defaultValue={p?.line ?? ''} className="input" /></Field>
        <Field label={tx('Note')} wide><textarea name="note" rows={2} maxLength={500} defaultValue={p?.note ?? ''} className="input" /></Field>
        <button className="btn-gold sm:col-span-2">{tx('Save')}</button></form>}
      {p?.stage === 'todo' && <form action={dropPieces} className="mt-4 border-t border-border pt-4"><input type="hidden" name="piece" value={p.id} /><input type="hidden" name="back" value={close} /><DeleteButton what={p.mark} className="text-[13px] text-danger">{tx('Delete the piece')}</DeleteButton></form>}
    </SidePanel>);

  const [moves, people, welds] = await Promise.all([loadMoves(s, p.id), loadPeople(s), p.line ? s.from('v_qc_welds').select('state').eq('project_id', p.project_id).eq('line', p.line).order('id').limit(1000).then((r) => r.data ?? []) : []]);
  const w = waitOf(p.stage, p.has_coat), path = stagesOf(p).slice(1), at = path.indexOf(p.stage), day = new Map([...moves].reverse().map((m) => [m.step, m.on_day])), good = welds.filter((x: any) => x.state === 'ok').length;
  const steps: Step[] = path.map((x, i) => ({ label: stepName(x, p.kind), sub: i <= at ? fmtDay(day.get(x)) || undefined : undefined, state: i <= at ? 'done' : i === at + 1 ? (p.fix ? 'bad' : 'current') : 'todo' }));
  const go = p.next && !p.fix ? p.next === 'checked' ? does.checks : ['cut', 'made', 'coated', 'set'].includes(p.next) ? does.steps : false : false, H = () => <><input type="hidden" name="piece" value={p.id} /><input type="hidden" name="back" value={here} /></>;
  return (
    <SidePanel wide title={p.mark} sub={[p.name, p.size, p.weight_kg ? kilos(p.weight_kg) : null].filter(Boolean).join(' · ')} close={close} actions={does.plan && <Link href={`${here}&edit=1`} scroll={false} className="btn-ghost">{tx('Edit')}</Link>}>
      <div className="space-y-5">
        {p.fix ? <div className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-[13px]"><p className="font-medium">{tx('Needs correction')}</p><p className="mt-0.5">{fixText(p.fix)}</p>{p.fix_on && <p className="mt-0.5 text-[12px] text-muted">{tx('since {d}', { d: fmtDay(p.fix_on) })}</p>}
            {does.checks && <form className="mt-2 flex flex-wrap gap-2"><H /><ConfirmButton formAction={releasePieces} className="btn-gold" title={tx('Release the piece?')} reason={{ name: 'what', label: tx('What was done') }} confirmLabel={tx('It may go on')}>{tx('Corrected, may go on')}</ConfirmButton>{p.old && <ConfirmButton formAction={releasePieces} name="rev" value="on" className="btn-ghost" title={tx('Corrected to the new revision?')} message={tx('The piece counts as made to the revision that is valid now.')} reason={{ name: 'what', label: tx('What was done') }} confirmLabel={tx('It may go on')}>{tx('Corrected to the new revision')}</ConfirmButton>}</form>}</div>
          : <Pill tone={w === 'set' ? 'ok' : w === 'inspect' ? 'warn' : 'muted'}>{WAIT_NAME[w]}</Pill>}
        {p.old && <div className="rounded-xl border border-danger/40 px-3 py-2.5 text-[13px]"><p>{tx('It was begun to revision {a}. Revision {b} is valid since {d}.', { a: p.made_rev, b: p.valid_rev, d: fmtDay(p.valid_on) })}</p>
          <form className="mt-2 flex flex-wrap gap-2"><H />{does.plan && <ConfirmButton formAction={revisionFits} className="btn-ghost" title={tx('The change does not touch this piece?')} message={tx('It counts as made to the valid revision, with your reason beside it.')} reason={{ name: 'what', label: tx('Why not'), required: true }} confirmLabel={tx('Save')}>{tx('The change does not touch it')}</ConfirmButton>}</form></div>}
        <div className="overflow-x-auto"><Stepper steps={steps} /></div>

        {(go || (w === 'ready' && (does.loads || does.steps)) || (!p.fix && w !== 'set' && (does.steps || does.checks || does.loads))) && !p.fix && <form className="flex flex-wrap items-end gap-2 rounded-xl border border-border p-3"><button disabled hidden aria-hidden="true" /><H /><input type="hidden" name="project_id" value={p.project_id} />
          {go && <><span className="w-40"><Field label={tx('Day')}><DateField name="on" defaultValue={today} /></Field></span><button formAction={stepPieces} className="btn-gold">{stepName(p.next!, p.kind)}</button></>}
          {w === 'ready' && !p.load_id && does.loads && <><span className="w-52"><Field label={tx('Truckload')}><select name="load_id" defaultValue={yard[0]?.id ?? ''} className="input"><option value="">{tx('A new truckload')}</option>{yard.map((b) => <option key={b.id} value={b.id}>{b.number}{b.plate ? ` · ${b.plate}` : ''}</option>)}</select></Field></span><button formAction={putOnLoad} className="btn-gold">{tx('Put on the truck')}</button></>}
          <ConfirmButton formAction={fixPieces} className="btn-ghost" title={tx('What has to be corrected?')} message={tx('The piece stands still until somebody releases it.')} reason={{ name: 'what', label: tx('What has to be corrected'), required: true }} confirmLabel={tx('Save')}>{tx('Has to be corrected')}</ConfirmButton></form>}

        <Props rows={[[tx('Shop job'), <Link key="j" href={`/app/fabrication?job=${p.lot_id}`} className="text-gold hover:underline">{p.lot_title}</Link>],
          [tx('Erection zone'), p.zone_id ? <Link key="z" href={`/app/fabrication/zones?id=${p.zone_id}`} className="text-gold hover:underline">{p.zone_name}{p.seq ? ` · ${tx('number {n} in the order', { n: p.seq })}` : ''}</Link> : false], [tx('Crane'), p.crane_on ? fmtDay(p.crane_on) : false],
          [tx('Drawing'), p.document_id ? <Link key="d" href={`/app/dcc/documents/${p.document_id}`} className="text-gold hover:underline">{p.doc_number}{p.valid_rev ? ` · ${tx('Rev {r}', { r: p.valid_rev })}` : ` · ${tx('not released yet')}`}</Link> : false], [tx('Made to revision'), p.made_rev ?? false],
          [tx('Welds'), p.line ? <Link key="w" href={`/app/qaqc/welds?p=${p.project_id}&t=joints&q=${encodeURIComponent(p.line)}`} className={`hover:underline ${welds.length && good < welds.length ? 'text-warn' : 'text-gold'}`}>{welds.length ? tx('{a} of {b} accepted', { a: good, b: welds.length }) : tx('no weld is entered for {l}', { l: p.line })}</Link> : false],
          [tx('Truckload'), p.load_id ? <Link key="l" href={`/app/fabrication/loads?id=${p.load_id}`} className="text-gold hover:underline">{p.load_number}</Link> : false], [tx('Note'), p.note ?? false]]} />
        <div><p className="mb-2 text-[12px] font-semibold text-muted">{tx('Photos and papers')}</p><Files supabase={s} type="fb_piece" id={p.id} back={here} can={does.steps} /></div>
        <div><p className="mb-3 text-[12px] font-semibold text-muted">{tx('What happened')}</p><Timeline items={moves.map((m) => ({ when: `${fmtDay(m.on_day)}${m.on_day !== istDay(m.at) ? ` · ${tx('entered {d}', { d: fmtDateTime(m.at) })}` : ''}`, who: people.name(m.by_user), tone: m.step === 'fix' || m.step === 'missing' ? 'danger' as const : m.step === 'back' ? 'warn' as const : m.step === 'set' || m.step === 'checked' ? 'ok' as const : undefined, text: `${stepName(m.step, p.kind)}${m.step === 'back' ? ` → ${m.note === 'todo' ? tx('Not begun') : stepName((m.note ?? 'todo') as any, p.kind)}` : m.note && m.step !== 'missing' ? `: ${m.note}` : ''}` }))} /></div>
        <div className="flex flex-wrap gap-3 border-t border-border pt-4 text-[13px]"><a href={`/api/label/parca/${p.lot_id}?ids=${p.id}`} target="_blank" className="btn-ghost">{tx('Print the QR label')}</a>
          {p.stage !== 'todo' && !p.fix && !p.load_id && (p.stage === 'checked' ? does.checks : does.steps) && <form action={backPieces}><H /><ConfirmButton className="btn-ghost" title={tx('Take the last step back?')} message={tx('For a step that was entered by mistake. It stays in the history.')} confirmLabel={tx('Take back')}>{tx('One step back')}</ConfirmButton></form>}</div>
      </div>
    </SidePanel>);
}
