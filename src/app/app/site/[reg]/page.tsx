import { canWrite } from '@/lib/rights';
import { tx, uiLocale } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, Columns3, Flame, Gauge, HardHat, LayoutList, ListChecks, Scale, Search, ShieldCheck, Timer, Users, Wrench } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, FilterChips, MoreFields, Pill, Section, SidePanel, Spark, Stat, StatGrid, StatusPill, StatusTabs, Stepper, flowSteps, toneOf, Select, type Tone, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum, pctText, fmtDateTimeS, figureInput, figureMode } from '@/lib/format';
import { LATER, START, regByKey, type RF, type Reg } from '@/lib/registers';
import { roles, isClosed, weekBuckets } from '@/lib/reg-view';
import { loadEff } from '@/lib/perms';
import { istDay, todayIst } from '@/lib/day';
import { SITE_TZ, utcToZoned } from '@/lib/tz';
import { saveReg, setRegStatus, deleteReg, addEqLog } from '../actions';
import DeleteButton from '@/components/DeleteButton';

type SP = { id?: string; q?: string; s?: string; p?: string; t?: string; v?: string; g?: string; yeni?: string; all?: string };
const DAY = 864e5, LIMIT = 2000;
/** Rows drawn at first on a phone and on a screen; one link shows the rest. */
const FIRST = [40, 100], ALL = [300, 500];

export default async function Register(props: { params: Promise<{ reg: string }>; searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  if (params.reg === 'ir') redirect('/app/qaqc/inspections'); // old IR register → QA/QC inspection requests (0028_qaqc migrates)
  if (params.reg === 'dokuman') redirect('/app/dcc/documents'); // old DCC register → new register (0022_dcc migrates)
  const r = regByKey(params.reg);
  if (!r) notFound();
  const { supabase, user, profile } = await requireActive();
  const may = await canWrite(supabase, ['equipment_logs', r.table]);
  const eff = await loadEff(supabase, user.id, profile.role);
  const MK = `saha/${r.key}`, mod = eff.mod(MK), own = may(r.table), can = { ...mod, create: mod.create && own, edit: mod.edit && own, delete: mod.delete && own }, acc = (k: string) => eff.field(MK, k);
  const vis = r.fields.filter((f) => acc(f.key) !== 'hidden');
  const R = roles(r, vis);

  // Project filter on the server; status / type / search / overdue filters in memory — so the summary cards stay independent of the filter.
  const dated = r.fields.some((f) => f.key === r.order && (f.type === 'date' || f.type === 'datetime')); // newest first, so that a long register loses its oldest records and not the open ones
  let q: any = supabase.from(r.table).select('*').order(r.order, { ascending: !dated }).limit(LIMIT);
  if (sp.p) q = q.eq('project_id', sp.p);
  const [{ data: base }, { data: projects }, { data: vendors }, cur, logs] = await Promise.all([
    q, supabase.from('projects').select('id, job_no, name').order('job_no'), supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name').limit(2000),
    sp.id ? supabase.from(r.table).select('*').eq('id', sp.id).maybeSingle() : Promise.resolve({ data: null }),
    sp.id && r.key === 'ekipman' ? supabase.from('equipment_logs').select('*').eq('equipment_id', sp.id).order('log_date', { ascending: false }).limit(200) : Promise.resolve({ data: null }),
  ]);
  const all: any[] = base ?? [];
  const rec: any = (cur as any).data;
  const projName = new Map((projects ?? []).map((p) => [p.id, `${p.job_no} · ${p.name}`]));
  const vendName = new Map((vendors ?? []).map((v) => [v.id, v.name]));
  const ref = (fd: RF): [string, string][] | undefined => fd.options ?? (fd.ref === 'projects' ? (projects ?? []).map((p) => [p.id, `${p.job_no} · ${p.name}`]) : fd.ref === 'vendors' ? (vendors ?? []).map((v) => [v.id, v.name]) : undefined);
  const label = (fd: RF | undefined, v: any): string => {
    if (!fd || v === null || v === undefined || v === '') return '—';
    if (fd.options) return fd.options.find(([k]) => k === String(v))?.[1] ?? (v === 'general' ? tx('General worker') : String(v));
    if (fd.ref === 'projects') return projName.get(v) ?? '—';
    if (fd.ref === 'vendors' || /vendor_id|buyer_id|carrier_id/.test(fd.key)) return vendName.get(v) ?? '—';
    if (fd.type === 'date') return fmtDate(v);
    if (fd.type === 'datetime') return fmtDateTimeS(v);
    if (fd.type === 'num') return fmtNum(v, 1);
    return String(v);
  };
  const stLabel = (v: string) => r.status?.flow.find(([k]) => k === v)?.[1] ?? v;
  const nowIso = new Date().toISOString(), today = todayIst(), month = today.slice(0, 7);
  const late = (x: any) => (r.key === 'izin' && x.status === 'open' && x.valid_to && x.valid_to < nowIso) || (r.key === 'ncr' && !['closed', 'void'].includes(x.status) && x.due_date && x.due_date < today) || (r.key === 'ekipman' && x.next_service_hours && Number(x.hour_meter) >= Number(x.next_service_hours)) || (!!r.due && !!x[r.due] && istDay(x[r.due]) < today && !(r.done ?? []).includes(x[r.status?.key ?? 'status'])) || (!r.due && !!r.status && !isClosed(r, x) && !!x.due_date && String(x.due_date) < today);
  const open = (x: any) => !!r.status && !isClosed(r, x);

  // Filters
  const txt = vis.filter((f) => (!f.type || f.type === 'area') && !f.options && !f.ref);
  const needle = sp.q?.toLocaleLowerCase('tr-TR').trim();
  const rows = all.filter((x) =>
    (!sp.s || !r.status || x[r.status.key] === sp.s) &&
    (!sp.t || !R.type || x[R.type.key] === sp.t) &&
    (sp.g !== '1' || late(x)) &&
    (!needle || txt.some((f) => String(x[f.key] ?? '').toLocaleLowerCase('tr-TR').includes(needle)) || String(vendName.get(x.vendor_id) ?? '').toLocaleLowerCase('tr-TR').includes(needle)));
  const preStatus = all.filter((x) => (!sp.t || !R.type || x[R.type.key] === sp.t) && (sp.g !== '1' || late(x)) && (!needle || txt.some((f) => String(x[f.key] ?? '').toLocaleLowerCase('tr-TR').includes(needle))));
  const stN = (k: string) => preStatus.filter((x) => x[r.status!.key] === k).length;

  const href = (patch: Partial<SP>) => { const u = new URLSearchParams(); Object.entries({ q: sp.q, p: sp.p, s: sp.s, t: sp.t, v: sp.v, g: sp.g, ...patch }).forEach(([k, v]) => v && u.set(k, v)); const t = u.toString(); return `/app/site/${r.key}${t ? '?' + t : ''}`; };
  const cut = sp.all ? ALL : FIRST;
  const close = href({ id: undefined, yeni: undefined });
  const lateRows = all.filter(late);
  const openRows = all.filter(open);
  const dates = all.map((x) => istDay(R.date ? x[R.date.key] : x.created_at));
  const weeks = weekBuckets(dates, 12);
  const thisMonth = dates.filter((d) => d && String(d).slice(0, 7) === month).length;
  const multiProj = !sp.p && new Set(all.map((x) => x.project_id)).size > 1;
  const stats = kpis(r, all, { lateRows, openRows, weeks, thisMonth, today, nowIso, href, R });

  // Breakdown (if there is a type field)
  const dist = R.type ? R.type.options!.map(([k, l]) => ({ k, l, n: all.filter((x) => x[R.type!.key] === k).length })).filter((d) => d.n > 0).sort((a, b) => b.n - a.n) : [];
  const distMax = Math.max(1, ...dist.map((d) => d.n));
  const sevDist = R.sev ? R.sev.options!.map(([k, l]) => ({ k, l, n: openRows.filter((x) => x[R.sev!.key] === k).length, tone: toneOf(k) })) : [];

  const chips = [
    sp.t && R.type ? { label: <>{R.type.label}: {label(R.type, sp.t)}</>, href: href({ t: undefined }) } : null,
    sp.g === '1' ? { label: tx('Overdue only'), href: href({ g: undefined }) } : null,
    sp.q ? { label: <>“{sp.q}”</>, href: href({ q: undefined }) } : null,
    sp.p ? { label: <>{tx('Project:')}{' '}{projName.get(sp.p) ?? '—'}</>, href: href({ p: undefined }) } : null,
  ].filter(Boolean) as { label: any; href: string }[];
  const board = sp.v === 'pano' && !!r.status;
  const titleOf = (x: any) => {
    const t = R.title ? x[R.title.key] : null;
    if (t) return String(t).split('\n')[0];
    if (r.key === 'arac') return `${x.origin ?? '?'} → ${x.destination ?? '?'}`;
    return R.type ? label(R.type, x[R.type.key]) : String(x[R.num?.key ?? 'id'] ?? tx('Record'));
  };
  const subOf = (x: any) => [R.type && R.title ? null : null, R.place && x[R.place.key] ? x[R.place.key] : null, R.party && x[R.party.key] ? label(R.party, x[R.party.key]) : null, R.person && x[R.person.key] ? x[R.person.key] : null, multiProj ? projName.get(x.project_id) : null].filter(Boolean).join(' · ');
  const showForm = !!rec || sp.yeni === '1';
  const recTitle = rec ? `${rec[R.num?.key ?? 'number'] ?? ''}${rec[R.num?.key ?? 'number'] ? ' · ' : ''}${titleOf(rec)}` : tx('New record');
  const nextStep = rec && r.status ? (() => { const f = r.status.flow.filter(([k]) => !['void', 'cancelled', 'disputed', 'suspended'].includes(k)); const i = f.findIndex(([k]) => k === rec[r.status!.key]); return i >= 0 && i < f.length - 1 ? f[i + 1] : null; })() : null;

  const Field = ({ fd }: { fd: RF }) => {
    // A new record can be prefilled from the address: ?yeni=1&f_title=… (e.g. "Save as lesson" on a closed NCR).
    const raw = rec?.[fd.key] ?? (rec ? undefined : (sp as Record<string, string | undefined>)[`f_${fd.key}`]) ?? (fd.key === 'project_id' ? sp.p ?? projects?.[0]?.id : fd.type === 'date' && /requested_date|event|work|issued|walk_date|start_date|pour_date|ticket_date|sale_date|unload_date|log_date|move_date/.test(fd.key) ? today : rec ? '' : START[r.key]?.[fd.key] ?? '');
    const v = Array.isArray(raw) ? raw.join(fd.type === 'area' ? '\n' : ', ') : raw;
    const o = ref(fd);
    const cls = fd.type === 'area' ? 'sm:col-span-3' : fd.half ? '' : 'sm:col-span-2';
    const ro = acc(fd.key) !== 'write' || (rec ? !can.edit : !can.create);
    return (
      <label className={`block text-[12px] text-muted ${cls}`}>{fd.label}{fd.required && <span className="text-gold"> *</span>}{ro && <span className="ms-1 text-[10px]" title={tx('You do not have write permission in this area')}>🔒</span>}
        {o ? <Select name={fd.key} disabled={ro} defaultValue={v === null || v === undefined ? '' : String(v)} className="input mt-1"><option value="">—</option>{o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          : fd.type === 'area' ? <textarea name={fd.key} disabled={ro} defaultValue={v ?? ''} rows={3} className="input mt-1" />
          : fd.type === 'date' ? <DateField name={fd.key} disabled={ro} defaultValue={v ?? ''} className="input mt-1" />
          : <input name={fd.key} disabled={ro} defaultValue={fd.type === 'datetime' ? utcToZoned(v, SITE_TZ) : fd.type === 'num' || fd.type === 'int' ? figureInput(fd.key, v, fd.type === 'int') : v ?? ''} type={fd.type === 'datetime' ? 'datetime-local' : 'text'} inputMode={fd.type === 'num' || fd.type === 'int' ? figureMode(fd.key, fd.type === 'int') : undefined} placeholder={fd.key === 'number' && r.prefix ? tx('{v0}-{v1}-#### (automatic if empty)', { v0: r.prefix, v1: today.slice(0, 4) }) : ''} className="input mt-1" />}
      </label>
    );
  };
  // A new record asks for what is known now; the rest waits folded until it is needed.
  const rest = rec ? [] : vis.filter((f) => LATER[r.key]?.includes(f.key)), now = vis.filter((f) => !rest.includes(f));
  const short = now.filter((f) => f.type !== 'area'), long = now.filter((f) => f.type === 'area');

  // What kind it is and how grave share one column, one under the other.
  const kindIds = [R.type && R.title ? R.type : null, R.sev ?? null].filter(Boolean) as RF[], kinds = kindIds.length > 0;
  const RowCells = ({ x }: { x: any }) => (
    <>
      {R.num && <td className="code whitespace-nowrap">{x[R.num.key] ?? '—'}</td>}
      <td className="min-w-[160px] max-w-[420px]">
        <Link href={href({ id: x.id })} scroll={false} title={titleOf(x)} className="line-clamp-2 font-medium text-ink hover:text-gold">{titleOf(x)}</Link>
        {subOf(x) && <span title={subOf(x)} className="line-clamp-1 break-all text-[12px] text-muted">{subOf(x)}</span>}
      </td>
      {kinds && <td className="max-w-[150px] space-y-1">{kindIds.map((k) => (x[k.key] ? <span key={k.key} className="block truncate" title={`${k.label}: ${label(k, x[k.key])}`}><Pill tone={toneOf(x[k.key])} dot={k !== R.sev}>{label(k, x[k.key])}</Pill></span> : null))}</td>}
      {R.extra.map((c) => <td key={c.key} className={c.type === 'num' || c.type === 'int' ? 'num' : 'max-w-[170px]'}>{c.options && x[c.key] ? <Pill tone={toneOf(x[c.key])}>{label(c, x[c.key])}</Pill> : label(c, x[c.key])}</td>)}
      {R.date && <td className="max-w-[130px] text-muted"><Ago v={x[R.date.key]} fd={R.date} today={today} /></td>}
      {r.status && <td className="max-w-[170px]"><span className="inline-flex max-w-full flex-wrap items-center gap-1.5 [&>span]:!whitespace-normal"><StatusPill s={x[r.status.key]} label={stLabel(x[r.status.key])} />{late(x) && <Pill tone="danger" dot={false}>{tx('late')}</Pill>}</span></td>}
    </>
  );

  return (
    <div>
      <PageHead title={r.title} kicker={r.kicker}>
        {can.create && <Link href={href({ yeni: '1', id: undefined })} scroll={false} className="btn-gold">{tx('+ New record')}</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={4}>{stats.map((s, i) => <Stat key={i} {...s} />)}</StatGrid>

        <div className="grid gap-4 min-[1880px]:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-3">
            {r.status && (
              <StatusTabs cur={sp.s ?? ''} href={(k) => href({ s: k || undefined })}
                tabs={[{ k: '', l: tx('All'), n: preStatus.length }, ...r.status.flow.map(([k, l]) => ({ k, l, n: stN(k), tone: toneOf(k) })).filter((t) => t.n > 0 || !['void', 'cancelled', 'disputed', 'suspended'].includes(t.k))]} />)}
            <div className="flex flex-wrap items-center gap-2">
              <form className="flex flex-1 flex-wrap items-center gap-2">
                {Object.entries({ s: sp.s, t: sp.t, v: sp.v, g: sp.g }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
                <span className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-xs"><Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q} placeholder={tx('Search {what}, place, company…', { what: R.title?.label ?? tx('Record') })} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
                {(projects?.length ?? 0) > 1 && <select name="p" defaultValue={sp.p ?? ''} className="input !w-auto max-w-[220px]"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>}
                <button className="btn-ghost !py-2">{tx('Search')}</button>
              </form>
              {lateRows.length > 0 && <Link href={href({ g: sp.g === '1' ? undefined : '1' })} scroll={false} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[12px] ${sp.g === '1' ? 'border-danger bg-danger/15 text-danger' : 'border-danger/40 text-danger hover:bg-danger/10'}`}><AlertTriangle size={13} />{lateRows.length}{' '}{tx('past due')}</Link>}
              {r.status && <div className="seg">
                <Link href={href({ v: undefined })} scroll={false} className={!board ? 'on' : ''} title={tx('List')}><LayoutList size={15} /></Link>
                <Link href={href({ v: 'pano' })} scroll={false} className={board ? 'on' : ''} title={tx('Board')}><Columns3 size={15} /></Link>
              </div>}
            </div>
            {dist.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 min-[1880px]:hidden">
                {dist.map((d) => <Link key={d.k} href={href({ t: sp.t === d.k ? undefined : d.k })} scroll={false} className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] transition ${sp.t === d.k ? 'border-gold bg-gold/15 text-ink' : 'border-border text-muted hover:border-gold/50 hover:text-ink'}`}><span className={`h-1.5 w-1.5 rounded-full ${DOT[toneOf(d.k) === 'muted' ? 'gold' : toneOf(d.k)]}`} />{d.l}<b className="tabular-nums text-ink">{d.n}</b></Link>)}
              </div>)}
            <FilterChips chips={chips} clear={chips.length > 1 ? `/app/site/${r.key}${sp.v ? '?v=' + sp.v : ''}` : undefined} />

            {!rows.length ? (
              <section className="card">
                <Empty title={chips.length || sp.s ? tx('No records match the filter') : tx('No records yet')} text={chips.length || sp.s ? tx('Clear the filters and try again.') : r.help[0]}
                  action={chips.length || sp.s ? <Link href={`/app/site/${r.key}`} className="btn-ghost">{tx('Reset filters')}</Link> : can.create ? <Link href={href({ yeni: '1' })} className="btn-gold">{tx('+ Open the first record')}</Link> : undefined} />
              </section>
            ) : board ? (
              <div className="flex gap-3 overflow-x-auto pb-2">
                {r.status!.flow.filter(([k]) => !['void', 'cancelled'].includes(k) || rows.some((x) => x[r.status!.key] === k)).map(([k, l]) => {
                  const col = rows.filter((x) => x[r.status!.key] === k);
                  return (
                    <div key={k} className="w-[280px] shrink-0 rounded-2xl border border-border bg-surface-2/40 p-2">
                      <p className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-[12px] font-semibold"><span className={`h-2 w-2 rounded-full ${DOT[toneOf(k)]}`} />{l}<span className="ms-auto rounded-full bg-surface px-1.5 text-[11px] text-muted">{col.length}</span></p>
                      <div className="space-y-2">
                        {col.slice(0, 60).map((x) => (
                          <Link key={x.id} href={href({ id: x.id })} scroll={false} className={`block rounded-xl border bg-surface p-3 transition hover:border-layer/60 ${late(x) ? 'border-danger/50' : 'border-border'} ${sp.id === x.id ? 'ring-1 ring-gold' : ''}`}>
                            <div className="flex items-center gap-2 text-[11px] text-muted">{R.num && <span className="code">{x[R.num.key]}</span>}<span className="ms-auto">{R.date ? <Ago v={x[R.date.key]} fd={R.date} today={today} /> : null}</span></div>
                            <p className="mt-1 line-clamp-2 text-[13px] font-medium">{titleOf(x)}</p>
                            {subOf(x) && <p className="mt-0.5 truncate text-[11px] text-muted">{subOf(x)}</p>}
                            <div className="mt-2 flex flex-wrap gap-1">{R.type && R.title && x[R.type.key] && <Pill tone={toneOf(x[R.type.key])}>{label(R.type, x[R.type.key])}</Pill>}{R.sev && x[R.sev.key] && <Pill tone={toneOf(x[R.sev.key])} dot={false}>{label(R.sev, x[R.sev.key])}</Pill>}{late(x) && <Pill tone="danger" dot={false}>{tx('late')}</Pill>}</div>
                          </Link>))}
                        {!col.length && <p className="px-2 py-4 text-center text-[12px] text-muted">—</p>}
                      </div>
                    </div>);
                })}
              </div>
            ) : (
              <section className="card overflow-hidden">
                {/* Phone: card list */}
                <ul className="divide-y divide-border sm:hidden">
                  {rows.slice(0, cut[0]).map((x) => (
                    <li key={x.id}><Link href={href({ id: x.id })} scroll={false} className="block px-4 py-3">
                      <div className="flex items-center gap-2 text-[11px] text-muted">{R.num && <span className="code">{x[R.num.key]}</span>}<span className="ms-auto">{R.date ? <Ago v={x[R.date.key]} fd={R.date} today={today} /> : null}</span></div>
                      <p className="mt-0.5 truncate font-medium">{titleOf(x)}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{r.status && <StatusPill s={x[r.status.key]} label={stLabel(x[r.status.key])} />}{R.type && R.title && x[R.type.key] && <Pill tone={toneOf(x[R.type.key])}>{label(R.type, x[R.type.key])}</Pill>}{late(x) && <Pill tone="danger" dot={false}>{tx('late')}</Pill>}</div>
                    </Link></li>))}
                </ul>
                <div className="hidden max-h-[calc(100vh-360px)] min-h-[200px] overflow-auto sm:block">
                  <table className="tbl tbl-sticky min-w-full [&_td]:!px-2 [&_th]:!px-2">
                    <thead><tr>
                      {R.num && <th>{R.num.label}</th>}<th>{R.title?.label ?? R.type?.label ?? tx('Record')}</th>
                      {kinds && <th>{kindIds.map((k) => k.label).join(' / ')}</th>}
                      {R.extra.map((c) => <th key={c.key} className={c.type === 'num' || c.type === 'int' ? 'text-end' : ''}>{c.label}</th>)}
                      {R.date && <th>{R.date.label}</th>}{r.status && <th>{tx('Status')}</th>}
                    </tr></thead>
                    <tbody>{rows.slice(0, cut[1]).map((x) => <tr key={x.id} className={sp.id === x.id ? '[&>td]:!bg-gold/10' : ''}><RowCells x={x} /></tr>)}</tbody>
                  </table>
                </div>
                <p className="border-t border-border px-4 py-2 text-[12px] text-muted">{rows.length.toLocaleString(uiLocale())}{' '}{tx('records')}{rows.length !== all.length ? tx(' · total {n}', { n: all.length.toLocaleString(uiLocale()) }) : ''}{[['sm:hidden', cut[0]], ['hidden sm:inline', cut[1]]].map(([c, n]) => rows.length > Number(n) && <span key={c} className={String(c)}>{tx(' · the first {n} are shown', { n: fmtNum(Number(n), 0) })}{!sp.all && <Link href={href({ all: '1' })} scroll={false} className="ms-2 text-gold hover:underline">{tx('Show more')}</Link>}</span>)}{all.length >= LIMIT ? tx(' · only the newest {n} are read; choose a project to go further back', { n: LIMIT.toLocaleString(uiLocale()) }) : ''}</p>
              </section>
            )}
          </div>

          {/* Right rail: breakdown, overdue, usage note */}
          <aside className="hidden space-y-4 min-[1880px]:block">
            {dist.length > 0 && (
              <Section title={tx('{v0} breakdown', { v0: R.type!.label })} sub={tx('{v0} records', { v0: all.length })} pad={false}>
                <ul className="p-2">{dist.map((d) => (
                  <li key={d.k}><Link href={href({ t: sp.t === d.k ? undefined : d.k })} scroll={false} className={`block rounded-lg px-2.5 py-2 transition hover:bg-surface-2 ${sp.t === d.k ? 'bg-gold/10' : ''}`}>
                    <span className="flex items-center gap-2 text-[13px]"><span className="min-w-0 flex-1 truncate">{d.l}</span><span className="tabular-nums text-muted">{d.n}</span></span>
                    <span className="mt-1.5 block"><Bar value={d.n} max={distMax} tone={toneOf(d.k) === 'muted' ? 'gold' : toneOf(d.k)} h={5} /></span>
                  </Link></li>))}</ul>
              </Section>)}
            {sevDist.length > 0 && openRows.length > 0 && (
              <Section title={tx('Open records · {v0}', { v0: R.sev!.label.toLowerCase() })}>
                <Bar segments={sevDist.filter((s) => s.n).map((s) => ({ v: s.n, tone: s.tone === 'muted' ? 'info' : s.tone, label: `${s.l}: ${s.n}` }))} h={8} />
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">{sevDist.map((s) => <span key={s.k} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${DOT[s.tone === 'muted' ? 'info' : s.tone]}`} />{s.l} <b className="tabular-nums">{s.n}</b></span>)}</div>
              </Section>)}
            {lateRows.length > 0 && (
              <Section title={tx('Overdue items')} sub={tx('Open records past due date / validity')} action={<Link href={href({ g: '1' })} scroll={false} className="text-[12px] text-gold hover:underline">{tx('All')}</Link>} pad={false}>
                <ul className="p-2">{lateRows.slice(0, 5).map((x) => (
                  <li key={x.id}><Link href={href({ id: x.id })} scroll={false} className="flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-surface-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" /><span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{titleOf(x)}</span><span className="block truncate text-[11px] text-muted">{x[R.num?.key ?? 'number']} · {lateText(r, x, today, nowIso)}</span></span>
                  </Link></li>))}</ul>
              </Section>)}
            <Section title={tx('Last 12 weeks')} sub={tx('Weekly records by {v0} date', { v0: R.date?.label ?? tx('Record') })}>
              <div className="flex items-end justify-between gap-3"><Spark values={weeks} h={44} /><div className="text-end"><p className="text-[22px] font-semibold tabular-nums leading-none">{weeks[11]}</p><p className="text-[11px] text-muted">{tx('this week')}</p></div></div>
            </Section>
            <details className="card p-4 text-[12px] text-muted"><summary className="cursor-pointer select-none font-medium text-ink">{tx('How does this register work?')}</summary><div className="mt-2 space-y-1.5">{r.help.map((h, i) => <p key={i}>{h}</p>)}</div></details>
          </aside>
        </div>
      </div>

      {showForm && (
        <SidePanel close={close} wide={r.key === 'ekipman'} title={recTitle}
          sub={rec ? <span className="inline-flex flex-wrap items-center gap-1.5">{r.status && <StatusPill s={rec[r.status.key]} label={stLabel(rec[r.status.key])} />}{R.type && rec[R.type.key] && <Pill tone={toneOf(rec[R.type.key])}>{label(R.type, rec[R.type.key])}</Pill>}{late(rec) && <Pill tone="danger" dot={false}>{tx('late')}</Pill>}<span>{projName.get(rec.project_id)}</span></span> : r.kicker}>
          {rec && r.status && (
            <div className="mb-5 rounded-2xl border border-border bg-surface-2/40 p-3">
              <Stepper steps={flowSteps(r.status.flow, rec[r.status.key])} />
              {can.edit && <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                {nextStep && <StatusBtn r={r} id={rec.id} to={nextStep[0]} gold>{tx('Next step:')}{' '}{nextStep[1]} →</StatusBtn>}
                {r.status.flow.filter(([k]) => k !== rec[r.status!.key] && k !== nextStep?.[0]).map(([k, l]) => <StatusBtn key={k} r={r} id={rec.id} to={k}>{l}</StatusBtn>)}
              </div>}
            </div>)}
          <form action={saveReg} className="space-y-5">
            <input type="hidden" name="_r" value={r.key} />{rec && <input type="hidden" name="_id" value={rec.id} />}
            <fieldset><legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Record details')}</legend>
              <div className="grid items-end gap-3 sm:grid-cols-3">{short.map((fd) => <Field key={fd.key} fd={fd} />)}</div></fieldset>
            {long.length > 0 && <fieldset><legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx('Description and activities')}</legend>
              <div className="grid gap-3 sm:grid-cols-3">{long.map((fd) => <Field key={fd.key} fd={fd} />)}</div></fieldset>}
            {rest.length > 0 && <MoreFields cols={3} what={rest.slice(0, 4).map((f) => f.label).join(', ')} open={rest.some((f) => !!(sp as Record<string, string | undefined>)[`f_${f.key}`])}>{rest.map((fd) => <Field key={fd.key} fd={fd} />)}</MoreFields>}
            {(rec ? can.edit : can.create) ? <div className="sticky bottom-0 -mx-5 flex items-center gap-2 border-t border-border bg-surface px-5 py-3"><button className="btn-gold">{rec ? tx('Save changes') : tx('Open record')}</button><Link href={close} scroll={false} className="btn-ghost">{tx('Cancel')}</Link><span className="ms-auto text-[11px] text-muted"><span className="text-gold">*</span>{' '}{tx('required')}</span></div> : <p className="text-[12px] text-muted">{tx('You have view-only permission on this record.')}</p>}
          </form>
          {rec && can.delete && <form action={deleteReg} className="mt-2 text-end"><input type="hidden" name="_r" value={r.key} /><input type="hidden" name="_id" value={rec.id} /><DeleteButton what={recTitle} className="text-[12px] text-danger hover:underline">{tx('Delete record')}</DeleteButton></form>}
          {r.key === 'ekipman' && rec && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="mb-2 font-semibold">{tx('Usage / fuel / service records')}</p>
              {rec.next_service_hours && Number(rec.hour_meter) >= Number(rec.next_service_hours) && <p className="mb-2 text-sm text-warn">{tx('Service is due (meter')}{' '}{fmtNum(rec.hour_meter)} ≥ {fmtNum(rec.next_service_hours)}).</p>}
              <May write={may('equipment_logs')} hide><form action={addEqLog} className="grid gap-2 sm:grid-cols-9">
                <input type="hidden" name="equipment_id" value={rec.id} />
                <DateField name="log_date" defaultValue={today} className="input" />
                <select name="kind" className="input"><option value="usage">{tx('Usage')}</option><option value="fuel">{tx('Fuel use')}</option><option value="service">{tx('Service')}</option><option value="breakdown">{tx('Breakdown')}</option></select>
                <input name="meter_reading" placeholder={tx('Meter')} className="input" /><input name="hours" placeholder={tx('Working h')} className="input" /><input name="idle_hours" placeholder={tx('Idle h')} className="input" />
                <input name="fuel_lt" placeholder={tx('Fuel l')} className="input" /><input name="operator" placeholder={tx('Operator')} className="input" /><input name="wps_code" placeholder="WPS" className="input" /><button className="btn-gold">{tx('Add')}</button>
              </form></May>
              <div className="overflow-x-auto"><table className="tbl mt-3"><thead><tr><th>{tx('Date')}</th><th>{tx('Type / kind')}</th><th className="text-end">{tx('Meter')}</th><th className="text-end">{tx('Run hours')}</th><th className="text-end">{tx('Idle')}</th><th className="text-end">{tx('Fuel use')}</th><th>{tx('Operator')}</th><th>WPS</th></tr></thead>
                <tbody>{((logs as any).data ?? []).map((l: any) => <tr key={l.id}><td>{fmtDate(l.log_date)}</td><td>{({ usage: tx('Usage'), fuel: tx('Fuel use'), service: tx('Service'), breakdown: tx('Breakdown') } as any)[l.kind]}</td><td className="text-end">{fmtNum(l.meter_reading)}</td><td className="text-end">{fmtNum(l.hours, 1)}</td><td className="text-end">{fmtNum(l.idle_hours, 1)}</td><td className="text-end">{fmtNum(l.fuel_lt)}</td><td>{l.operator}</td><td>{l.wps_code}</td></tr>)}</tbody></table></div>
              {(() => { const L = (logs as any).data ?? []; const h = L.reduce((a: number, l: any) => a + Number(l.hours ?? 0), 0), i = L.reduce((a: number, l: any) => a + Number(l.idle_hours ?? 0), 0), fu = L.reduce((a: number, l: any) => a + Number(l.fuel_lt ?? 0), 0); return <p className="mt-2 text-[12px] text-muted">{tx('Total working')}{' '}{fmtNum(h, 1)}{' '}{tx('h · idle')}{' '}{fmtNum(i, 1)}{' '}{tx('h · utilisation')}{' '}{h + i ? fmtNum((h / (h + i)) * 100) : '—'}{tx('% · fuel')}{' '}{fmtNum(fu)}{' '}{tx('l')}{h ? tx(' · {n} l/h', { n: fmtNum(fu / h, 1) }) : ''}</p>; })()}
            </div>)}
        </SidePanel>)}
    </div>
  );
}

const DOT: Record<Tone, string> = { ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger', gold: 'bg-gold', info: 'bg-accent', muted: 'bg-muted' };

function StatusBtn({ r, id, to, gold, children }: { r: Reg; id: string; to: string; gold?: boolean; children: React.ReactNode }) {
  return (
    <form action={setRegStatus}><input type="hidden" name="_r" value={r.key} /><input type="hidden" name="_id" value={id} /><input type="hidden" name="to" value={to} />
      <button className={gold ? 'btn-gold !px-3 !py-1.5 text-[12px]' : `btn-ghost !px-3 !py-1 text-[12px] ${['void', 'cancelled'].includes(to) ? 'text-muted' : ''}`}>{children}</button></form>
  );
}

/** Date + relative expression ("3 days ago", "tomorrow"). */
function Ago({ v, fd, today }: { v: any; fd: RF; today: string }) {
  if (!v) return <>—</>;
  const d = istDay(String(v));
  const diff = Math.round((new Date(d + 'T00:00:00Z').getTime() - new Date(today + 'T00:00:00Z').getTime()) / DAY);
  const rel = diff === 0 ? tx('today') : diff === -1 ? tx('yesterday') : diff === 1 ? tx('tomorrow') : diff < 0 ? tx('{n} days ago', { n: -diff }) : tx('in {n} days', { n: diff });
  return <span title={rel}>{fd.type === 'datetime' ? fmtDateTimeS(v) : fmtDate(d)}<span className="ms-1.5 hidden text-[11px] opacity-70 xl:inline">{Math.abs(diff) <= 30 ? rel : ''}</span></span>;
}

function lateText(r: Reg, x: any, today: string, nowIso: string) {
  if (r.key === 'izin' && x.valid_to) { const h = Math.round((Date.parse(nowIso) - Date.parse(x.valid_to)) / 36e5); return h < 48 ? tx('expired {h} hours ago', { h }) : tx('expired {v0} days ago', { v0: Math.round(h / 24) }); }
  if (r.key === 'ekipman') return tx('service overdue · meter {v0}', { v0: fmtNum(x.hour_meter) });
  const due = x[r.due ?? 'due_date'];
  if (!due) return tx('late');
  const d = Math.round((Date.parse(today) - Date.parse(istDay(String(due)))) / DAY);
  return tx('{v0} days past due', { v0: d });
}

type StatP = React.ComponentProps<typeof Stat>;
/** Register-specific summary cards. General pattern: open · overdue · this month · a register-specific measure. */
function kpis(r: Reg, all: any[], c: { lateRows: any[]; openRows: any[]; weeks: number[]; thisMonth: number; today: string; nowIso: string; href: (p: Partial<SP>) => string; R: ReturnType<typeof roles> }): StatP[] {
  const sum = (k: string, rows = all) => rows.reduce((a, x) => a + Number(x[k] ?? 0), 0);
  const firstOpen = r.status?.flow.find(([k]) => !['draft'].includes(k))?.[0];
  const openS: StatP = { label: tx('Open records'), value: c.openRows.length, icon: Clock, tone: 'gold', sub: all.length ? tx('{v0}% of {v1} records in total', { v0: all.length, v1: Math.round((c.openRows.length / all.length) * 100) }) : tx('no records'), bar: all.length ? { v: all.length - c.openRows.length, max: all.length, tone: 'ok' } : undefined, href: firstOpen ? c.href({ s: firstOpen }) : undefined };
  const lateS: StatP = { label: tx('Late'), value: c.lateRows.length, icon: AlertTriangle, tone: c.lateRows.length ? 'danger' : 'ok', sub: c.lateRows.length ? tx('past due date or validity') : tx('no overdue records'), href: c.lateRows.length ? c.href({ g: '1' }) : undefined };
  const monthS: StatP = { label: tx('This month'), value: c.thisMonth, icon: CalendarDays, spark: c.weeks.slice(-8), sub: tx('last 8 weeks · this week {n}', { n: c.weeks[11] }) };
  const closedN = all.length - c.openRows.length;
  const doneS: StatP = { label: tx('Closed count'), value: closedN, icon: CheckCircle2, tone: 'ok', ring: all.length ? (closedN / all.length) * 100 : 0, sub: tx('closure rate') };

  switch (r.key) {
    case 'isg': {
      const lti = all.filter((x) => x.event_type === 'lti');
      const lastLti = lti.map((x) => x.event_date).filter(Boolean).sort().pop();
      const first = all.map((x) => x.event_date).filter(Boolean).sort()[0];
      const since = lastLti ?? first;
      const days = since ? Math.max(0, Math.round((Date.parse(c.today) - Date.parse(since)) / DAY)) : null;
      const nm = all.filter((x) => x.event_type === 'near_miss' || x.event_type === 'observation').length;
      const inj = all.filter((x) => ['first_aid', 'medical', 'lti'].includes(x.event_type)).length;
      return [
        { label: tx('Days without lost-time accident'), value: days ?? '—', icon: ShieldCheck, tone: lti.length && days !== null && days < 30 ? 'warn' : 'ok', sub: lastLti ? tx('last LTI {date}', { date: fmtDate(lastLti) }) : tx('no LTI in the records') },
        { label: tx('Near miss + observation'), value: nm, icon: HardHat, tone: 'info', sub: inj ? tx('{n} reports per injury', { n: fmtNum(nm / inj, 1) }) : tx('reporting culture indicator'), href: c.href({ t: 'near_miss' }) },
        { label: tx('Injury incidents'), value: inj, icon: AlertTriangle, tone: inj ? 'danger' : 'ok', sub: tx('LTI {v0} · lost days {v1}', { v0: lti.length, v1: sum('lost_days') }) },
        openS,
      ];
    }
    case 'izin': {
      const active = all.filter((x) => x.status === 'open' && (!x.valid_from || x.valid_from <= c.nowIso) && (!x.valid_to || x.valid_to >= c.nowIso));
      const endToday = active.filter((x) => x.valid_to && istDay(x.valid_to) === c.today);
      return [
        { label: tx('Permits valid now'), value: active.length, icon: Flame, tone: 'gold', sub: tx('{v0} different types', { v0: new Set(active.map((x) => x.permit_type)).size }), href: c.href({ s: 'open' }) },
        { label: tx('Ending today'), value: endToday.length, icon: Timer, tone: endToday.length ? 'warn' : 'muted', sub: tx('must be closed at end of shift') },
        { ...lateS, label: tx('Expired open permits') },
        monthS,
      ];
    }
    case 'ekipman': {
      const work = all.filter((x) => x.status === 'working').length;
      const live = all.filter((x) => x.status !== 'demob');
      return [
        { label: tx('Working'), value: `${work}/${live.length}`, icon: Gauge, tone: 'ok', ring: live.length ? (work / live.length) * 100 : 0, sub: tx('equipment on site'), href: c.href({ s: 'working' }) },
        { label: tx('Broken / in service'), value: all.filter((x) => ['breakdown', 'service'].includes(x.status)).length, icon: Wrench, tone: 'danger', href: c.href({ s: 'breakdown' }) },
        { ...lateS, label: tx('Due for service') },
        { label: tx('Daily cost'), value: fmtNum(sum('daily_rate', live)), icon: Scale, sub: tx('total of equipment on site') },
      ];
    }
    case 'puantaj': {
      const wk = new Date(Date.parse(c.today) - ((new Date(c.today).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
      const mh = (rows: any[]) => rows.reduce((a, x) => a + Number(x.headcount ?? 0) * (Number(x.hours ?? 0) + Number(x.overtime_hours ?? 0)), 0);
      const thisWk = all.filter((x) => x.work_date >= wk), td = all.filter((x) => x.work_date === c.today);
      const ot = thisWk.reduce((a, x) => a + Number(x.headcount ?? 0) * Number(x.overtime_hours ?? 0), 0);
      return [
        { label: tx('Man-hours this week'), value: fmtNum(mh(thisWk)), icon: Timer, tone: 'gold', spark: c.weeks.slice(-8), sub: tx('total {n}', { n: fmtNum(mh(all)) }) },
        { label: tx('On site today'), value: fmtNum(sum('headcount', td), 0), icon: Users, sub: tx('{n} crews', { n: new Set(td.map((x) => x.crew)).size }) },
        { label: tx('Overtime ratio'), value: pctText(mh(thisWk) ? Math.round((ot / mh(thisWk)) * 100) : 0), icon: Clock, tone: ot / Math.max(1, mh(thisWk)) > 0.2 ? 'warn' : 'muted', sub: tx('this week') },
        { label: tx('Subcontractor share'), value: pctText(all.length ? Math.round((mh(all.filter((x) => x.vendor_id)) / Math.max(1, mh(all))) * 100) : 0), icon: ListChecks, sub: tx('of man-hours') },
      ];
    }
  }
  const out: StatP[] = r.status ? [openS, lateS, monthS] : [monthS, { label: tx('Total records'), value: all.length, icon: ListChecks }];
  const q = c.R.qty && c.R.qty.type !== 'int' ? c.R.qty : null;
  if (q) out.push({ label: q.label, value: fmtNum(sum(q.key), 0), icon: Scale, sub: `${tx('total')}${all[0]?.unit ? ' · ' + all[0].unit : ''}` });
  else if (r.status) out.push(doneS);
  else out.push({ label: tx('This week'), value: c.weeks[11], icon: Clock });
  return out.slice(0, 4);
}
