import { canWrite } from '@/lib/rights';
import { tx, L } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MapPin, Check, X } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Pill, StatusPill, Stepper, StatusMark, Select, May } from '@/components/ui';
import Tabs from '@/components/Tabs';
import { requireActive, displayName } from '@/lib/session';
import { loadEff } from '@/lib/perms';
import { fmtDate, fmtDateTime, fmtMoney, fmtDateTimeS } from '@/lib/format';
import { NCR_MOD, NCR_BASE, STAGES, NEXT, BACK, SEVERITY, CATEGORY, LINK_TYPES, stageIdx, stageLabel, sevLabel, sevCls, KIND_LABEL } from '@/lib/ncr';
import { signed } from '@/lib/ncr-server';
import Composer from '../Composer';
import { lessonDraftHref } from '@/lib/lessons';
import { saveDetail, addLinkForm, acceptLink, removeLink, removeAssignee, saveCost, advance, removeEntry, saveDisposition, saveEffectiveness } from '../actions';
import { todayIst } from '@/lib/day';
import { numberInput } from '@/lib/number';
import DeleteButton from '@/components/DeleteButton';
import ConfirmButton from '@/components/ConfirmButton';

const DISP: [string, string][] = L([['use_as_is', 'Use as is'], ['rework', 'Rework (bring to specification)'], ['repair', 'Repair (permanent deviation)'], ['scrap', 'Scrap / remove'], ['return_to_vendor', 'Return to vendor']]);

const DISC: [string, string][] = L([['CIV', 'Civil'], ['STR', 'Steel / structural'], ['ARC', 'Architectural'], ['MEC', 'Mechanical'], ['PIP', 'Piping'], ['ELE', 'Electrical'], ['INS', 'Instrumentation'], ['HVAC', 'HVAC'], ['GEN', 'General']]);

export default async function NcrPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ sekme?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, profile } = await requireActive();
  const may = await canWrite(supabase, ['ncr_entries', 'ncr_links', 'ncr_assignees', 'ncr_costs']);
  const eff = await loadEff(supabase, user.id, profile.role);
  const canEdit = eff.can(NCR_MOD, 'edit');
  const { data: n } = await supabase.from('ncr').select('*, projects(job_no, name), vendors!ncr_vendor_id_fkey(name), site_locations(code, name, qr_token)').eq('id', params.id).maybeSingle();
  if (!n) notFound();
  const [{ data: entries }, { data: links }, { data: costs }, { data: asg }, { data: plan }, { data: vendors }, { data: atts }] = await Promise.all([
    supabase.from('ncr_entries').select('*, profiles(first_name, last_name, email), attachments(storage_path, file_name, category)').eq('ncr_id', n.id).order('created_at'),
    supabase.from('ncr_links').select('*').eq('ncr_id', n.id).order('created_at'),
    supabase.from('ncr_costs').select('*, cost_codes(name)').eq('ncr_id', n.id).order('cost_code'),
    supabase.from('ncr_assignees').select('*').eq('ncr_id', n.id).order('created_at'),
    n.plan_id ? supabase.from('site_plans').select('title, rev, storage_path').eq('id', n.plan_id).maybeSingle() : Promise.resolve({ data: null as any }),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name').limit(2000),
    supabase.from('attachments').select('id, storage_path, file_name, category').eq('doc_type', 'ncr').eq('doc_id', n.id).order('created_at'),
  ]);
  // Tablet / desktop: NCR list on the left (open ones in the same project)
  const { data: side } = await supabase.from('ncr').select('id, number, title, severity, status, due_date, site_locations(code)').eq('project_id', n.project_id).not('status', 'in', '(closed,void)').order('created_at', { ascending: false }).limit(40);
  // Assignee names
  const refs = (k: string) => (asg ?? []).filter((a) => a.kind === k).map((a) => a.ref);
  const [{ data: tms }, { data: prs }] = await Promise.all([
    refs('team').length ? supabase.from('teams').select('code, name').in('code', refs('team')) : Promise.resolve({ data: [] as any[] }),
    refs('user').length ? supabase.from('profiles').select('id, first_name, last_name, email, company').in('id', refs('user')) : Promise.resolve({ data: [] as any[] }),
  ]);
  const asgLabel = (a: any) => a.kind === 'team' ? tx('Crew · {v0}', { v0: tms?.find((t: any) => t.code === a.ref)?.name ?? a.ref }) : a.kind === 'user' ? (prs?.find((p: any) => p.id === a.ref) ? displayName(prs!.find((p: any) => p.id === a.ref)) : tx('Person')) : tx('Company · {v0}', { v0: vendors?.find((v) => v.id === a.ref)?.name ?? '—' });
  const urls = await signed(supabase, [...(atts ?? []).map((a) => a.storage_path), plan?.storage_path].filter(Boolean) as string[]);
  const tab = ['genel', 'detay', 'sohbet'].includes(searchParams.sekme ?? '') ? searchParams.sekme! : n.status === 'draft' ? 'sohbet' : 'genel';
  const right = tab === 'detay' ? 'detay' : 'genel';
  const loc: any = (n as any).site_locations;
  const media = (entries ?? []).filter((e) => ['photo', 'video', 'audio', 'file'].includes(e.kind));
  const late = n.due_date && !['closed', 'void'].includes(n.status) && n.due_date < todayIst();
  const daysLeft = n.due_date ? Math.ceil((new Date(n.due_date).getTime() - Date.now()) / 86400000) : null;
  const H = ({ n: name, v }: { n: string; v: string }) => <input type="hidden" name={name} value={v} />;

  const Media = ({ a, kind, cls = '' }: { a: any; kind: string; cls?: string }) => {
    const u = a?.storage_path ? urls[a.storage_path] : null;
    if (!u) return <div className={`flex items-center justify-center rounded-xl bg-surface-2 text-[11px] text-muted ${cls}`}>{KIND_LABEL[kind]}</div>;
    if (kind === 'photo') return <a href={u} target="_blank" rel="noreferrer" className={cls}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={u} alt={a.file_name} className="h-full w-full rounded-xl object-cover" /></a>;
    if (kind === 'video') return <video src={u} controls playsInline className={`rounded-xl bg-black ${cls}`} />;
    if (kind === 'audio') return <audio src={u} controls className="w-full" />;
    return <a href={u} target="_blank" rel="noreferrer" className={`flex items-center justify-center rounded-xl bg-surface-2 p-2 text-[12px] text-gold ${cls}`}>{a.file_name}</a>;
  };
  const MiniPlan = () => plan && n.pin_x != null ? (
    <Link href={`${NCR_BASE}/plan?ncr=${n.id}&back=${tab}`} className="relative block h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {urls[plan.storage_path] && <img src={urls[plan.storage_path]} alt={tx('Floor plan')} className="h-full w-full object-cover" />}
      <span style={{ left: `${Number(n.pin_x) * 100}%`, top: `${Number(n.pin_y) * 100}%` }} className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-full rounded-full rounded-es-none border-2 border-white bg-gold" />
    </Link>) : null;

  // ───────── Sohbet ─────────
  const Sohbet = () => (
    <div className="mx-auto flex max-w-2xl flex-col">
      <div className="space-y-2.5 p-4">
        {(entries ?? []).map((e: any) => {
          const mine = e.created_by === user.id;
          if (e.kind === 'system') return <p key={e.id} className="mx-auto w-fit max-w-[90%] rounded-xl bg-surface-2 px-3 py-1 text-center text-[12px] text-muted">{e.body} · {fmtDateTimeS(e.created_at)}</p>;
          return (
            <div key={e.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              {!mine && <span className="mb-0.5 px-1 text-[11px] text-muted">{e.profiles ? displayName(e.profiles) : '—'}</span>}
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[14px] leading-snug ${mine ? 'rounded-ee-md bg-gold text-on-gold' : 'rounded-es-md border border-border bg-surface'}`}>
                {e.kind !== 'text' && <Media a={e.attachments} kind={e.kind} cls={e.kind === 'audio' ? '' : 'block h-44 w-64'} />}
                {e.attachments?.category === 'closure' && <p className="mt-1 text-[11px] opacity-80">{tx('Closing evidence')}</p>}
                {e.body && <p className={e.kind !== 'text' ? 'mt-1' : ''}>{e.body}</p>}
              </div>
              <span className="mt-0.5 flex items-center gap-2 px-1 text-[10px] text-muted">{fmtDateTimeS(e.created_at)}{String(e.meta?.via ?? '').startsWith('email') && <span title={e.meta?.subject ?? undefined}>{tx('· by email')}</span>}
                {mine && canEdit && <May write={may('ncr_entries')}><form action={removeEntry}><H n="ncr_id" v={n.id} /><H n="entry_id" v={e.id} /><DeleteButton label={tx('Delete entry')} className="hover:text-danger">{tx('delete')}</DeleteButton></form></May>}</span>
            </div>);
        })}
        {!entries?.length && <p className="py-10 text-center text-sm text-muted">{tx('Add photo, video or audio, write a note. Start with / to link: /po 0412')}</p>}
        {n.status === 'draft' && (
          <div className="card mt-4 space-y-2 p-3 text-[13px]">
            <p className="font-semibold">{tx('To open the NCR')}</p>
            <p className={/^(Yeni|New) NCR/.test(n.title) ? 'text-warn' : 'text-ok'}>{/^(Yeni|New) NCR/.test(n.title) ? '○' : '✓'}{' '}{tx('Title ·')}{' '}<code>{tx('/title Ceramic joint gap')}</code></p>
            <p className={asg?.length ? 'text-ok' : 'text-warn'}>{asg?.length ? '✓' : '○'}{' '}{tx('At least one assignee ·')}{' '}<code>{tx('/assign Quality')}</code> <code>{tx('/assign Ali')}</code> <code>{tx('/assign Subcontractor B')}</code></p>
            <Link href={`?sekme=detay`} className="inline-block text-gold">{tx('Review the detail and open →')}</Link>
          </div>)}
      </div>
      {canEdit && may('ncr_entries') && !['closed', 'void'].includes(n.status) && <div className="sticky bottom-0"><Composer ncrId={n.id} category={n.status === 'action' ? 'closure' : 'evidence'} planHref={loc ? `${NCR_BASE}/plan?ncr=${n.id}&back=sohbet` : undefined} /></div>}
    </div>
  );

  // ───────── Detail: summary of the chat ─────────
  const linkGroups = [
    ...LINK_TYPES.map((t) => ({ key: t.key as string, label: t.label, dot: t.dot, items: (links ?? []).filter((l) => l.link_type === t.key).map((l) => ({ ref: l.ref, label: l.label ?? l.ref, suggested: l.suggested })) })),
    { key: 'cost', label: tx('Cost code'), dot: 'bg-ok', items: (costs ?? []).map((c: any) => ({ ref: c.cost_code, label: `${c.cost_code} · ${c.cost_codes?.name ?? ''}`, suggested: c.suggested })) },
  ];
  const Detay = () => (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4 p-4">
      <section className="card flex items-center gap-3 p-4">
        <MiniPlan />
        <div className="min-w-0 flex-1"><p className="kicker">{tx('Site location')}</p><p className="font-semibold">{loc ? `${loc.code} · ${loc.name}` : n.location ?? '—'}</p><p className="text-[12px] text-muted">{loc ? tx('Selected by QR') : tx('Typed manually')}{n.pin_x != null ? ' · ' + tx('pinned on plan') : ''}</p></div>
        {loc && <Link href={`${NCR_BASE}/plan?ncr=${n.id}&back=detay`} className="btn-ghost"><MapPin size={14} />{n.pin_x != null ? tx('Edit pin') : tx('Pin on plan')}</Link>}
      </section>
      <form action={saveDetail} className="card grid gap-3 p-4 sm:grid-cols-2">
        <H n="_id" v={n.id} /><H n="_bc" v="1" />
        <label className="text-[12px] text-muted sm:col-span-2">{tx('Title *')}<input name="title" required defaultValue={/^(Yeni|New) NCR/.test(n.title) ? '' : n.title} placeholder={tx('e.g. Ceramic joint gap out of specification')} disabled={!canEdit} className="input mt-1" /></label>
        <fieldset className="sm:col-span-2"><legend className="text-[12px] text-muted">{tx('Severity')}</legend>
          <div className="mt-1 grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">{SEVERITY.map(([k, l]) => <label key={k} className="cursor-pointer"><input type="radio" name="severity" value={k} defaultChecked={n.severity === k} disabled={!canEdit} className="peer sr-only" /><span className="block rounded-lg py-2 text-center text-[14px] peer-checked:bg-canvas peer-checked:font-semibold peer-checked:text-gold">{l}</span></label>)}</div></fieldset>
        <label className="text-[12px] text-muted">{tx('Category')}<Select name="category" defaultValue={n.category ?? ''} disabled={!canEdit} className="input mt-1"><option value="">—</option>{CATEGORY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
        <label className="text-[12px] text-muted">{tx('Discipline')}<Select name="discipline" defaultValue={n.discipline ?? ''} disabled={!canEdit} className="input mt-1"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
        <label className="text-[12px] text-muted sm:col-span-2">{tx('Description of the nonconformance')}<textarea name="description" rows={3} defaultValue={n.description ?? ''} disabled={!canEdit} className="input mt-1" /></label>
        <label className="text-[12px] text-muted">{tx('Target date')}<DateField name="due_date" defaultValue={n.due_date ?? ''} disabled={!canEdit} className="input mt-1" /></label>
        <label className="text-[12px] text-muted">{tx('Currency unit')}<Select name="currency" defaultValue={n.currency ?? 'TRY'} disabled={!canEdit} className="input mt-1">{['TRY', 'EUR', 'USD'].map((c) => <option key={c}>{c}</option>)}</Select></label>
        <label className="flex items-center gap-2 text-[14px] sm:col-span-2"><input type="checkbox" name="backcharge" defaultChecked={n.backcharge} disabled={!canEdit} className="h-5 w-5 accent-[rgb(var(--c-gold))]" />{tx('Charge to subcontractor (back-charge)')}</label>
        <label className="text-[12px] text-muted sm:col-span-2">{tx('Company to be charged')}<Select name="backcharge_vendor_id" defaultValue={n.backcharge_vendor_id ?? n.vendor_id ?? ''} disabled={!canEdit} className="input mt-1"><option value="">—</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></label>
        {canEdit && <div className="flex flex-wrap gap-2 sm:col-span-2"><button className="btn-gold">{tx('Save')}</button></div>}
      </form>
      <section className="card space-y-3 p-4">
        <div className="flex justify-between"><p className="kicker">{tx('Evidence ·')}{' '}{media.length}</p><Link href="?sekme=sohbet" className="text-[12px] text-gold">{tx('Add in chat')}</Link></div>
        <div className="grid grid-cols-3 gap-2">{media.filter((m) => m.kind !== 'audio').map((m: any) => <Media key={m.id} a={m.attachments} kind={m.kind} cls="block h-24 w-full" />)}</div>
        {media.filter((m) => m.kind === 'audio').map((m: any) => <Media key={m.id} a={m.attachments} kind="audio" />)}
        <p className="kicker pt-1">{tx('Notes')}</p>
        {(entries ?? []).filter((e) => e.kind === 'text').map((e: any) => <p key={e.id} className="rounded-lg bg-surface-2 px-3 py-2 text-[14px]">{e.body}</p>)}
        {!(entries ?? []).some((e) => e.kind === 'text') && <p className="text-[12px] text-muted">{tx('No notes yet.')}</p>}
      </section>
      <section className="card p-4">
        <p className="kicker mb-1">{tx('Links')}</p>
        <div className="grid gap-x-6 md:grid-cols-2">
          {linkGroups.map((g) => (
            <div key={g.key} className="border-t border-border/60 py-3">
              <p className="flex items-center gap-2 text-[14px] font-semibold"><span className={`h-2.5 w-2.5 rounded-sm ${g.dot}`} />{g.label} · {g.items.length}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {g.items.map((it) => (
                  <span key={it.ref} className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] ${it.suggested ? 'border border-dashed border-gold/70 text-gold' : 'bg-surface-2'}`}>
                    {it.suggested && tx('Suggestion:')}{it.label}
                    {canEdit && it.suggested && <May write={may('ncr_links')}><form action={acceptLink}><H n="ncr_id" v={n.id} /><H n="link_type" v={g.key} /><H n="ref" v={it.ref} /><button aria-label={tx('Confirm suggestion')} className="ms-1 hover:text-ok"><Check size={13} /></button></form></May>}
                    {canEdit && <May write={may('ncr_links')}><form action={removeLink}><H n="ncr_id" v={n.id} /><H n="link_type" v={g.key} /><H n="ref" v={it.ref} /><H n="label" v={it.label} /><button aria-label={tx('Remove link')} className="hover:text-danger"><X size={13} /></button></form></May>}
                  </span>))}
                {!g.items.length && <span className="text-[12px] text-muted">{tx('None yet')}</span>}
              </div>
              {canEdit && <form action={addLinkForm} className="mt-2 flex gap-1.5"><H n="ncr_id" v={n.id} /><H n="link_type" v={g.key} /><label className="sr-only" htmlFor={`q-${g.key}`}>{g.label}{' '}{tx('search')}</label><input id={`q-${g.key}`} name="q" placeholder={g.key === 'po' ? tx('PO number') : g.key === 'wps' ? tx('WPS code or name') : g.key === 'cost' ? tx('Cost code or name') : tx('Number or title')} className="input h-9 py-1" /><button className="btn-ghost h-9 py-1">{tx('+ Add')}</button></form>}
            </div>))}
        </div>
      </section>
      <section className="card space-y-3 p-4">
        <p className="kicker">{tx('Assignees · crew + person + company')}</p>
        <div className="flex flex-wrap gap-1.5">
          {(asg ?? []).map((a) => (
            <span key={a.kind + a.ref} className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] ${a.kind === 'team' ? 'bg-ink text-canvas' : 'border border-border'}`}>{asgLabel(a)}{a.role === 'approver' ? ' · ' + tx('approver') : a.role === 'watcher' ? tx(' · follower') : ''}
              {canEdit && <May write={may('ncr_assignees')}><form action={removeAssignee}><H n="ncr_id" v={n.id} /><H n="kind" v={a.kind} /><H n="ref" v={a.ref} /><H n="label" v={asgLabel(a)} /><button aria-label={tx('Unassign')} className="ms-1 opacity-70 hover:opacity-100"><X size={13} /></button></form></May>}</span>))}
          {!asg?.length && <span className="text-[12px] text-warn">{tx('No assignee')}</span>}
        </div>
        {canEdit && <form action={addLinkForm} className="flex max-w-lg flex-wrap gap-1.5"><H n="ncr_id" v={n.id} /><H n="link_type" v="assign" /><label htmlFor="q-asg" className="sr-only">{tx('Search assignee')}</label><input id="q-asg" name="q" placeholder={tx('Crew, person or company name')} className="input h-9 min-w-[180px] flex-1 py-1" /><select name="role" aria-label={tx('Role')} className="input h-9 w-36 py-1"><option value="responsible">{tx('Responsible party')}</option><option value="approver">{tx('Approving party')}</option><option value="watcher">{tx('Follower')}</option></select><button className="btn-ghost h-9 py-1">{tx('+ Assign')}</button></form>}
      </section>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Link href="?sekme=sohbet" className="btn-ghost">{tx('Back to chat')}</Link>
          {n.status === 'draft' && <form action={advance}><H n="_id" v={n.id} /><H n="to" v="open" /><button className="btn-gold">{tx('Open NCR and notify')}</button></form>}
          {n.status !== 'draft' && <Link href="?sekme=genel" className="btn-gold">{tx('General view')}</Link>}
        </div>)}
    </div>
  );

  // ───────── General: life cycle ─────────
  const stageAt = (k: string) => (entries ?? []).find((e) => e.kind === 'system' && e.body?.includes(`→ ${stageLabel(k)}`));
  const cur = stageIdx(n.status);
  const totEst = (costs ?? []).reduce((a: number, c: any) => a + Number(c.est_amount ?? 0), 0);
  const totAct = (costs ?? []).reduce((a: number, c: any) => a + Number(c.actual_amount ?? 0), 0);
  const closureN = (atts ?? []).filter((a) => a.category === 'closure').length;
  const nextTo = NEXT[n.status];
  const Genel = () => (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4 p-4">
      <section className="card p-4">
        <ol>
          {STAGES.map((s, i) => {
            const st = n.status === 'void' ? 'next' : i < cur ? 'done' : i === cur ? 'now' : 'next';
            const e = i === 0 ? { created_at: n.created_at } : stageAt(s.key);
            return (
              <li key={s.key} className="flex gap-3">
                <div className="flex w-7 shrink-0 flex-col items-center">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[12px] font-bold ${st === 'done' ? 'border-ok bg-ok text-canvas' : st === 'now' ? 'border-gold bg-gold text-on-gold' : 'border-border text-muted'}`}>{st === 'done' ? '✓' : i + 1}</span>
                  {i < STAGES.length - 1 && <span className={`min-h-[18px] w-0.5 flex-1 ${st === 'done' ? 'bg-ok' : 'bg-border'}`} />}
                </div>
                <div className="pb-3">
                  <p className={`text-[15px] font-semibold ${st === 'next' ? 'text-muted' : ''}`}>{s.label}</p>
                  <p className="text-[12px] text-muted">{s.owner}{st !== 'next' && e ? ` · ${fmtDateTime(e.created_at)}` : ''}</p>
                </div>
              </li>);
          })}
        </ol>
        {n.status === 'void' && <p className="pill border-danger/50 text-danger">{tx('Was cancelled')}</p>}
      </section>
      <div className="space-y-4">
        {canEdit && !['closed', 'void', 'draft'].includes(n.status) && (
          <section className="card space-y-3 border-2 border-gold p-4">
            <p className="kicker text-gold">{tx('Expected ·')}{' '}{stageLabel(n.status)}</p>
            <p className="text-[13px] text-muted">{STAGES[cur]?.need}</p>
            {n.root_cause && n.status !== 'open' && <p className="text-[14px]"><b>{tx('Root cause:')}</b> {n.root_cause}</p>}
            <form action={saveDetail} className="space-y-2">
              <H n="_id" v={n.id} />
              {n.status === 'open' && <label className="block text-[12px] text-muted">{tx('Root cause')}<textarea name="root_cause" rows={3} defaultValue={n.root_cause ?? ''} className="input mt-1" /></label>}
              {n.status === 'action' && <label className="block text-[12px] text-muted">{tx('Corrective / preventive action')}<textarea name="corrective_action" rows={3} defaultValue={n.corrective_action ?? ''} className="input mt-1" /></label>}
              {n.status === 'verify' && <label className="block text-[12px] text-muted">{tx('Verification note')}<textarea name="verification" rows={3} defaultValue={n.verification ?? ''} className="input mt-1" /></label>}
              {n.status === 'approval' && <label className="block text-[12px] text-muted">{tx('Approval note')}<textarea name="approval_note" rows={2} defaultValue={n.approval_note ?? ''} className="input mt-1" /></label>}
              <button className="btn-ghost">{tx('Save')}</button>
            </form>
            {n.status === 'action' && (
              <div className="rounded-xl border border-border">
                <p className="px-3 pt-2 text-[12px] text-muted">{tx('Closing evidence (after) ·')}{' '}{closureN}{' '}{tx('files')}</p>
                <div className="grid grid-cols-4 gap-1.5 px-3 pt-2">{(atts ?? []).filter((a) => a.category === 'closure').map((a) => { const e = media.find((m: any) => m.attachment_id === a.id); return <Media key={a.id} a={a} kind={e?.kind ?? 'photo'} cls="block h-16 w-full" />; })}</div>
                {may('ncr_entries') && <Composer ncrId={n.id} category="closure" compact />}
              </div>)}
            {nextTo && (
              <form action={advance} className="flex flex-wrap items-end gap-2">
                <H n="_id" v={n.id} /><H n="to" v={nextTo} />
                {nextTo === 'closed' && <label className="min-w-[200px] flex-1 text-[12px] text-muted">{tx('Approver (consultant / employer)')}<input name="approved_by" defaultValue={n.approved_by ?? ''} className="input mt-1" /></label>}
                <button className="btn-gold">{nextTo === 'action' ? tx('Send to corrective action') : nextTo === 'verify' ? tx('Send to verification') : nextTo === 'approval' ? tx('Send for closing approval') : tx('Approve and close')}</button>
              </form>)}
            <div className="flex flex-wrap gap-3 text-[12px]">
              {BACK[n.status] && <form action={advance}><H n="_id" v={n.id} /><H n="to" v={BACK[n.status]} /><button className="text-muted hover:text-ink">← {stageLabel(BACK[n.status])}{' '}{tx('— send back to this stage')}</button></form>}
              <form action={advance}><H n="_id" v={n.id} /><H n="to" v="void" /><ConfirmButton title={tx('Cancel “{a}”?', { a: n.number })} message={tx('It stays in the list as cancelled.')} confirmLabel={tx('Yes, cancel it')} className="text-muted hover:text-danger">{tx('Cancel NCR')}</ConfirmButton></form>
            </div>
          </section>)}
        {!['draft', 'void'].includes(n.status) && (
          <section className="card space-y-3 p-4">
            <div className="flex items-center justify-between gap-2"><p className="kicker">{tx('Decision · stopping the spread')}</p>{n.disposition ? <Pill tone="ok">{DISP.find(([k]) => k === n.disposition)?.[1]}</Pill> : <Pill tone="warn">{tx('no decision · cannot close')}</Pill>}</div>
            {canEdit && n.status !== 'closed' ? (
              <form action={saveDisposition} className="space-y-2">
                <H n="_id" v={n.id} />
                <label className="block text-[12px] text-muted">{tx('Containment: what happened to the other work in the same batch / area?')}<textarea name="containment" rows={2} defaultValue={n.containment ?? ''} placeholder={tx('e.g. same pour batch marked, area closed off')} className="input mt-1" /></label>
                <fieldset><legend className="text-[12px] text-muted">{tx('Decision')}</legend>
                  <div className="mt-1 grid gap-1 sm:grid-cols-2">{DISP.map(([k, l]) => <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-[13px] has-[:checked]:border-gold has-[:checked]:bg-gold/10"><input type="radio" name="disposition" value={k} defaultChecked={n.disposition === k} className="accent-[rgb(var(--c-gold))]" />{l}</label>)}</div></fieldset>
                <label className="block text-[12px] text-muted">{tx('Justification (required for use as is and repair: engineering assessment, employer approval if needed)')}<textarea name="disposition_note" rows={2} defaultValue={n.disposition_note ?? ''} className="input mt-1" /></label>
                <button className="btn-ghost">{tx('Save decision')}</button>
              </form>
            ) : (
              <div className="space-y-1 text-[13px]">
                {n.containment && <p><b>{tx('Containment:')}</b> {n.containment}</p>}
                {n.disposition_note && <p><b>{tx('Justification:')}</b> {n.disposition_note}</p>}
                {n.disposition_at && <p className="text-[12px] text-muted">{tx('Decision date')}{' '}{fmtDateTime(n.disposition_at)}</p>}
              </div>)}
          </section>)}
        {n.status === 'closed' && (
          <section className={`card space-y-3 p-4 ${!n.effectiveness_result && n.effectiveness_due && n.effectiveness_due < todayIst() ? 'border-2 border-danger' : ''}`}>
            <div className="flex items-center justify-between gap-2"><p className="kicker">{tx('Effectiveness check · after closing')}</p>
              {n.effectiveness_result ? <Pill tone={n.effectiveness_result === 'effective' ? 'ok' : 'danger'}>{n.effectiveness_result === 'effective' ? tx('Effective') : tx('Not effective')} · {fmtDate(n.effectiveness_checked_at)}</Pill> : <Pill tone={n.effectiveness_due && n.effectiveness_due < todayIst() ? 'danger' : 'warn'}>{tx('pending ·')}{' '}{fmtDate(n.effectiveness_due)}</Pill>}</div>
            <p className="text-[12px] text-muted">{tx('Did the corrective action prevent recurrence? On the check date we look for a repeat at the same location / subcontractor / material.')}</p>
            {canEdit && !n.effectiveness_result && (
              <form action={saveEffectiveness} className="grid gap-2 sm:grid-cols-2">
                <H n="_id" v={n.id} />
                <label className="text-[12px] text-muted">{tx('Check date')}<DateField name="effectiveness_due" defaultValue={n.effectiveness_due ?? ''} className="input mt-1" /></label>
                <label className="text-[12px] text-muted">{tx('Result')}<select name="effectiveness_result" defaultValue="" className="input mt-1"><option value="">{tx('— not checked yet —')}</option><option value="effective">{tx('Effective: no recurrence')}</option><option value="not_effective">{tx('Not effective: new NCR / action')}</option></select></label>
                <label className="text-[12px] text-muted sm:col-span-2">{tx('Note (required if not effective)')}<textarea name="effectiveness_note" rows={2} defaultValue={n.effectiveness_note ?? ''} className="input mt-1" /></label>
                <div className="sm:col-span-2"><button className="btn-ghost">{tx('Save')}</button></div>
              </form>)}
            {n.effectiveness_result && n.effectiveness_note && <p className="text-[13px]">{n.effectiveness_note}</p>}
          </section>)}
        {n.status === 'draft' && <section className="card p-4 text-[14px]">{tx('This NCR is still a draft.')}{' '}<Link href="?sekme=detay" className="text-gold">{tx('Check it in Detail and open it →')}</Link></section>}
        {n.status === 'closed' && <section className="card p-4 text-[14px]"><p className="font-semibold text-ok">{tx('Closed ·')}{' '}{fmtDate(n.closed_date)}</p><p className="text-muted">{tx('Approved by:')}{' '}{n.approved_by ?? '—'}</p>{n.verification && <p className="mt-1">{tx('Verification:')}{' '}{n.verification}</p>}<Link href={lessonDraftHref({ source: 'ncr', source_ref: n.number, title: n.title, project_id: n.project_id, vendor_id: n.vendor_id, area: 'kalite', what_happened: n.description, root_cause: n.root_cause })} className="mt-2 inline-block text-[13px] text-gold hover:underline">{tx('Save as lesson')} →</Link></section>}
        <section className="card p-4">
          <div className="flex items-center justify-between"><p className="kicker">{tx('Cost ·')}{' '}{n.currency}</p>{n.backcharge && <span className="pill border-warn/60 text-warn">{tx('Back-charge:')}{' '}{vendors?.find((v) => v.id === (n.backcharge_vendor_id ?? n.vendor_id))?.name ?? tx('no company selected')}</span>}</div>
          <div className="overflow-x-auto"><table className="tbl mt-2">
            {!canEdit && <thead><tr><th>{tx('Code')}</th><th className="text-end">{tx('Estimated')}</th><th className="text-end">{tx('Actual amount spent')}</th></tr></thead>}
            <tbody>
              {(costs ?? []).map((c: any) => {
                const code = <>{c.cost_code} <span className="text-muted">{c.cost_codes?.name}</span>{c.suggested && <span className="ms-1 text-[11px] text-gold">{tx('suggestion')}</span>}</>;
                return (
                  <tr key={c.cost_code}>
                    {canEdit ? (
                      <td colSpan={3}>
                        {code}
                        <May write={may('ncr_costs')}><form action={saveCost} className="mt-1.5 flex flex-wrap items-end gap-1.5">
                          <H n="ncr_id" v={n.id} /><H n="cost_code" v={c.cost_code} />
                          <label className="min-w-[88px] flex-1 text-[12px] text-muted">{tx('Estimated')}<input name="est_amount" defaultValue={numberInput(c.est_amount)} inputMode="decimal" className="input mt-0.5 h-8 py-1 text-end" /></label>
                          <label className="min-w-[88px] flex-1 text-[12px] text-muted">{tx('Actual amount spent')}<input name="actual_amount" defaultValue={numberInput(c.actual_amount)} inputMode="decimal" className="input mt-0.5 h-8 py-1 text-end" /></label>
                          <button className="btn-ghost h-8 px-3 py-1">{tx('Save')}</button>
                        </form></May>
                      </td>
                    ) : (<><td>{code}</td><td className="text-end">{fmtMoney(c.est_amount)}</td><td className="text-end">{fmtMoney(c.actual_amount)}</td></>)}
                  </tr>);
              })}
              {canEdit
                ? <tr><td colSpan={3}><div className="flex flex-wrap justify-between gap-x-3 font-semibold"><span>{tx('Total')}</span><span>{tx('Estimated')} {fmtMoney(totEst)}</span><span>{tx('Actual amount spent')} {fmtMoney(totAct)}</span></div></td></tr>
                : <tr><td className="font-semibold">{tx('Total')}</td><td className="text-end font-semibold">{fmtMoney(totEst)}</td><td className="text-end font-semibold">{fmtMoney(totAct)}</td></tr>}
            </tbody>
          </table></div>
          {!costs?.length && <p className="mt-2 text-[12px] text-muted">{tx('No cost code. In chat type')}{' '}<code>{tx('/cost 2310')}</code>{' '}{tx('or add it from Detail.')}</p>}
        </section>
        <Link href="?sekme=detay" className="card flex flex-wrap items-center gap-1.5 p-4 hover:border-layer/60">
          <span className="kicker w-full">{tx('Links · in detail ›')}</span>
          {linkGroups.map((g) => <span key={g.key} className="rounded-lg bg-surface-2 px-2 py-1 text-[12px]">{g.label} ×{g.items.filter((i) => !i.suggested).length}</span>)}
          <span className="rounded-lg bg-surface-2 px-2 py-1 text-[12px]">{tx('Responsible party')}{' '}{asg?.length ?? 0}</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div>
      <PageHead title={n.title} back={{ href: NCR_BASE, label: tx('NCR list') }}
        status={<><Pill tone={n.severity === 'critical' ? 'danger' : n.severity === 'major' ? 'warn' : 'muted'}>{sevLabel(n.severity)}</Pill><StatusMark s={n.status} label={stageLabel(n.status)} />{late && <Pill tone="danger">{-daysLeft!}{' '}{tx('days overdue')}</Pill>}</>}
        cells={[['NCR', <span key="n" className="code">{n.number}</span>], [tx('Project'), (n as any).projects?.job_no ?? '—'], [tx('Site location'), loc ? loc.code : n.location ?? '—'], [tx('Severity'), sevLabel(n.severity)], [tx('Target date'), n.due_date ? fmtDate(n.due_date) : '—']]}
        meta={<><span className="code text-ink">{n.number}</span><span>{(n as any).projects?.job_no ?? ''}</span><span>{loc ? `${loc.code} · ${loc.name}` : n.location ?? ''}</span>{n.due_date && <span className={late ? 'text-danger' : ''}>{tx('Target date')}{' '}{fmtDate(n.due_date)}{daysLeft !== null && !['closed', 'void'].includes(n.status) && !late ? tx(' · {v0} days', { v0: daysLeft }) : ''}</span>}</>} />
      <div className="hidden border-b border-border px-4 py-3 sm:block sm:px-6"><Stepper steps={n.status === 'void' ? [{ label: tx('Void'), state: 'bad' }] : STAGES.map((st, i) => ({ label: st.label, sub: st.owner !== '—' ? st.owner : undefined, state: i < stageIdx(n.status) ? 'done' : i === stageIdx(n.status) ? (st.key === 'closed' ? 'done' : 'current') : 'todo' }))} /></div>
      {/* Phone and tablet: General · Detail · Chat tabs. Desktop (xl): chat in the middle, General / Detail on the right. */}
      <div className="xl:hidden"><Tabs base={`${NCR_BASE}/${n.id}`} cur={tab} tabs={[['genel', tx('General')], ['detay', tx('Detail view')], ['sohbet', tx('Chat {n}', { n: (entries ?? []).filter((e) => e.kind !== 'system').length || '' }).trim()]]} /></div>
      <div className="flex">
        <nav aria-label={tx('Open NCR list')} className="hidden w-72 shrink-0 border-e border-border lg:block">
          <p className="kicker px-3 pt-3">{tx('Open NCRs in the project ·')}{' '}{side?.length ?? 0}</p>
          <div className="max-h-[calc(100vh-140px)] overflow-y-auto">
            {(side ?? []).map((x: any) => (
              <Link key={x.id} href={`${NCR_BASE}/${x.id}?sekme=${tab}`} className={`block border-b border-border/60 px-3 py-2.5 ${x.id === n.id ? 'border-s-[3px] border-s-gold bg-surface-2' : 'hover:bg-surface'}`}>
                <span className="flex items-center justify-between gap-2"><span className="text-[12px] font-semibold text-muted">{x.number}</span><span className={`pill ${sevCls(x.severity)}`}>{sevLabel(x.severity)}</span></span>
                <span className="block truncate text-[14px] font-semibold">{x.title}</span>
                <span className="block truncate text-[12px] text-muted">{x.site_locations?.code ?? ''} · {stageLabel(x.status)}</span>
              </Link>))}
          </div>
        </nav>
        <div className="min-w-0 flex-1 xl:flex">
          <div className={`${tab === 'sohbet' ? '' : 'hidden'} min-w-0 xl:block xl:flex-1`}><Sohbet /></div>
          <div className={`${tab === 'sohbet' ? 'hidden' : ''} xl:block xl:w-96 xl:shrink-0 xl:border-s xl:border-border`}>
            <div className="hidden gap-1 border-b border-border px-4 pt-3 xl:flex">
              {[['genel', tx('General')], ['detay', tx('Detail view')]].map(([k, l]) => <Link key={k} href={`?sekme=${k}`} scroll={false} className={`-mb-px border-b-2 px-3 py-1.5 text-[13px] ${right === k ? 'border-gold text-gold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
            </div>
            {right === 'detay' ? <Detay /> : <Genel />}
          </div>
        </div>
      </div>
    </div>
  );
}
