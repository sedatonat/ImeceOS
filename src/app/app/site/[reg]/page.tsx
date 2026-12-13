import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, Columns3, Flame, Gauge, HardHat, LayoutList, ListChecks, Scale, Search, ShieldCheck, Timer, Users, Wrench } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, FilterChips, Pill, Section, SidePanel, Spark, Stat, StatGrid, StatusPill, StatusTabs, Stepper, flowSteps, toneOf, type Tone } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { regByKey, type RF, type Reg } from '@/lib/registers';
import { roles, isClosed, weekBuckets } from '@/lib/reg-view';
import { loadEff } from '@/lib/perms';
import { saveReg, setRegStatus, deleteReg, addEqLog } from '../actions';

type SP = { id?: string; q?: string; s?: string; p?: string; t?: string; v?: string; g?: string; yeni?: string };
const DAY = 864e5;

export default async function Register({ params, searchParams: sp }: { params: { reg: string }; searchParams: SP }) {
  if (params.reg === 'ir') redirect('/app/qaqc/inspections'); // eski IR defteri → QA/QC muayene talepleri (0028_qaqc aktarır)
  if (params.reg === 'dokuman') redirect('/app/dcc/documents'); // eski DCC defteri → yeni kayıt defteri (0022_dcc aktarır)
  const r = regByKey(params.reg);
  if (!r) notFound();
  const { supabase, user, profile } = await requireActive();
  const eff = await loadEff(supabase, user.id, profile.role);
  const MK = `saha/${r.key}`, can = eff.mod(MK), acc = (k: string) => eff.field(MK, k);
  const vis = r.fields.filter((f) => acc(f.key) !== 'hidden');
  const R = roles(r, vis);

  // Proje süzgeci sunucuda; durum / tür / arama / gecikme süzgeçleri bellekte — özet kartları süzgeçten bağımsız kalsın.
  let q: any = supabase.from(r.table).select('*').order(r.order, { ascending: !/date|_at/.test(r.order) }).limit(2000);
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
    if (fd.options) return fd.options.find(([k]) => k === String(v))?.[1] ?? String(v);
    if (fd.ref === 'projects') return projName.get(v) ?? '—';
    if (fd.ref === 'vendors' || /vendor_id|buyer_id|carrier_id/.test(fd.key)) return vendName.get(v) ?? '—';
    if (fd.type === 'date') return fmtDate(v);
    if (fd.type === 'datetime') return String(v).slice(0, 16).replace('T', ' ');
    if (fd.type === 'num') return fmtNum(v, 1);
    return String(v);
  };
  const stLabel = (v: string) => r.status?.flow.find(([k]) => k === v)?.[1] ?? v;
  const now = new Date(), nowIso = now.toISOString(), today = nowIso.slice(0, 10), month = today.slice(0, 7);
  const late = (x: any) => (r.key === 'izin' && x.status === 'open' && x.valid_to && x.valid_to < nowIso) || (r.key === 'ncr' && !['closed', 'void'].includes(x.status) && x.due_date && x.due_date < today) || (r.key === 'ekipman' && x.next_service_hours && Number(x.hour_meter) >= Number(x.next_service_hours)) || (!!r.due && !!x[r.due] && String(x[r.due]).slice(0, 10) < today && !(r.done ?? []).includes(x[r.status?.key ?? 'status'])) || (!r.due && !!r.status && !isClosed(r, x) && !!x.due_date && String(x.due_date) < today);
  const open = (x: any) => !!r.status && !isClosed(r, x);

  // Süzgeçler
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
  const close = href({ id: undefined, yeni: undefined });
  const lateRows = all.filter(late);
  const openRows = all.filter(open);
  const dates = all.map((x) => (R.date ? x[R.date.key] : x.created_at));
  const weeks = weekBuckets(dates, 12);
  const thisMonth = dates.filter((d) => d && String(d).slice(0, 7) === month).length;
  const multiProj = !sp.p && new Set(all.map((x) => x.project_id)).size > 1;
  const stats = kpis(r, all, { lateRows, openRows, weeks, thisMonth, today, nowIso, href, R });

  // Dağılım (tür alanı varsa)
  const dist = R.type ? R.type.options!.map(([k, l]) => ({ k, l, n: all.filter((x) => x[R.type!.key] === k).length })).filter((d) => d.n > 0).sort((a, b) => b.n - a.n) : [];
  const distMax = Math.max(1, ...dist.map((d) => d.n));
  const sevDist = R.sev ? R.sev.options!.map(([k, l]) => ({ k, l, n: openRows.filter((x) => x[R.sev!.key] === k).length, tone: toneOf(k) })) : [];

  const chips = [
    sp.t && R.type ? { label: <>{R.type.label}: {label(R.type, sp.t)}</>, href: href({ t: undefined }) } : null,
    sp.g === '1' ? { label: 'Yalnız gecikenler', href: href({ g: undefined }) } : null,
    sp.q ? { label: <>“{sp.q}”</>, href: href({ q: undefined }) } : null,
    sp.p ? { label: <>Proje: {projName.get(sp.p) ?? '—'}</>, href: href({ p: undefined }) } : null,
  ].filter(Boolean) as { label: any; href: string }[];
  const board = sp.v === 'pano' && !!r.status;
  const titleOf = (x: any) => {
    const t = R.title ? x[R.title.key] : null;
    if (t) return String(t).split('\n')[0];
    if (r.key === 'arac') return `${x.origin ?? '?'} → ${x.destination ?? '?'}`;
    return R.type ? label(R.type, x[R.type.key]) : String(x[R.num?.key ?? 'id'] ?? 'Kayıt');
  };
  const subOf = (x: any) => [R.type && R.title ? null : null, R.place && x[R.place.key] ? x[R.place.key] : null, R.party && x[R.party.key] ? label(R.party, x[R.party.key]) : null, R.person && x[R.person.key] ? x[R.person.key] : null, multiProj ? projName.get(x.project_id) : null].filter(Boolean).join(' · ');
  const showForm = !!rec || sp.yeni === '1';
  const recTitle = rec ? `${rec[R.num?.key ?? 'number'] ?? ''}${rec[R.num?.key ?? 'number'] ? ' · ' : ''}${titleOf(rec)}` : 'Yeni kayıt';
  const nextStep = rec && r.status ? (() => { const f = r.status.flow.filter(([k]) => !['void', 'cancelled', 'disputed', 'suspended'].includes(k)); const i = f.findIndex(([k]) => k === rec[r.status!.key]); return i >= 0 && i < f.length - 1 ? f[i + 1] : null; })() : null;

  const Field = ({ fd }: { fd: RF }) => {
    const v = rec?.[fd.key] ?? (fd.key === 'project_id' ? sp.p ?? projects?.[0]?.id : fd.type === 'date' && /requested_date|event|work|issued|walk_date|start_date|pour_date|ticket_date|sale_date|unload_date|log_date|move_date/.test(fd.key) ? today : '');
    const o = ref(fd);
    const cls = fd.type === 'area' || !fd.half ? 'sm:col-span-2' : '';
    const ro = acc(fd.key) !== 'write' || (rec ? !can.edit : !can.create);
    return (
      <label className={`block text-[12px] text-muted ${cls}`}>{fd.label}{fd.required && <span className="text-gold"> *</span>}{ro && <span className="ms-1 text-[10px]" title="Bu alanda yazma yetkiniz yok">🔒</span>}
        {o ? <select name={fd.key} disabled={ro} defaultValue={v === null || v === undefined ? '' : String(v)} className="input mt-1"><option value="">—</option>{o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          : fd.type === 'area' ? <textarea name={fd.key} disabled={ro} defaultValue={v ?? ''} rows={3} className="input mt-1" />
          : fd.type === 'date' ? <DateField name={fd.key} disabled={ro} defaultValue={v ?? ''} className="input mt-1" />
          : <input name={fd.key} disabled={ro} defaultValue={fd.type === 'datetime' && v ? String(v).slice(0, 16) : v ?? ''} type={fd.type === 'datetime' ? 'datetime-local' : 'text'} inputMode={fd.type === 'num' || fd.type === 'int' ? 'decimal' : undefined} placeholder={fd.key === 'number' && r.prefix ? `${r.prefix}-${today.slice(0, 4)}-#### (boşsa otomatik)` : ''} className="input mt-1" />}
      </label>
    );
  };
  const short = vis.filter((f) => f.type !== 'area'), long = vis.filter((f) => f.type === 'area');

  const RowCells = ({ x }: { x: any }) => (
    <>
      {R.num && <td className="code whitespace-nowrap">{x[R.num.key] ?? '—'}</td>}
      <td className="min-w-[220px] max-w-[460px]">
        <Link href={href({ id: x.id })} scroll={false} className="block truncate font-medium text-ink hover:text-gold">{titleOf(x)}</Link>
        {subOf(x) && <span className="block truncate text-[12px] text-muted">{subOf(x)}</span>}
      </td>
      {R.type && R.title && <td className="max-w-[190px]">{x[R.type.key] ? <span className="block max-w-[190px] truncate" title={label(R.type, x[R.type.key])}><Pill tone={toneOf(x[R.type.key])}>{label(R.type, x[R.type.key])}</Pill></span> : '—'}</td>}
      {R.sev && <td>{x[R.sev.key] ? <Pill tone={toneOf(x[R.sev.key])} dot={false}>{label(R.sev, x[R.sev.key])}</Pill> : '—'}</td>}
      {R.extra.map((c) => <td key={c.key} className={c.type === 'num' || c.type === 'int' ? 'num' : 'whitespace-nowrap'}>{c.options && x[c.key] ? <Pill tone={toneOf(x[c.key])}>{label(c, x[c.key])}</Pill> : label(c, x[c.key])}</td>)}
      {R.date && <td className="whitespace-nowrap text-muted"><Ago v={x[R.date.key]} fd={R.date} today={today} /></td>}
      {r.status && <td><span className="inline-flex items-center gap-1.5"><StatusPill s={x[r.status.key]} label={stLabel(x[r.status.key])} />{late(x) && <Pill tone="danger" dot={false}>gecikti</Pill>}</span></td>}
    </>
  );

  return (
    <div>
      <PageHead title={r.title} kicker={r.kicker}>
        {can.create && <Link href={href({ yeni: '1', id: undefined })} scroll={false} className="btn-gold">+ Yeni kayıt</Link>}
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={4}>{stats.map((s, i) => <Stat key={i} {...s} />)}</StatGrid>

        <div className="grid gap-4 min-[1880px]:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-3">
            {r.status && (
              <StatusTabs cur={sp.s ?? ''} href={(k) => href({ s: k || undefined })}
                tabs={[{ k: '', l: 'Tümü', n: preStatus.length }, ...r.status.flow.map(([k, l]) => ({ k, l, n: stN(k), tone: toneOf(k) })).filter((t) => t.n > 0 || !['void', 'cancelled', 'disputed', 'suspended'].includes(t.k))]} />)}
            <div className="flex flex-wrap items-center gap-2">
              <form className="flex flex-1 flex-wrap items-center gap-2">
                {Object.entries({ s: sp.s, t: sp.t, v: sp.v, g: sp.g }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
                <span className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-xs"><Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q} placeholder={`${R.title?.label ?? 'Kayıt'}, yer, firma ara…`} className="w-full bg-transparent py-2 text-sm outline-none" /></span>
                {(projects?.length ?? 0) > 1 && <select name="p" defaultValue={sp.p ?? ''} className="input !w-auto max-w-[220px]"><option value="">Tüm projeler</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>}
                <button className="btn-ghost !py-2">Ara</button>
              </form>
              {lateRows.length > 0 && <Link href={href({ g: sp.g === '1' ? undefined : '1' })} scroll={false} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] ${sp.g === '1' ? 'border-danger bg-danger/15 text-danger' : 'border-danger/40 text-danger hover:bg-danger/10'}`}><AlertTriangle size={13} />{lateRows.length} gecikmiş</Link>}
              {r.status && <div className="seg">
                <Link href={href({ v: undefined })} scroll={false} className={!board ? 'on' : ''} title="Liste"><LayoutList size={15} /></Link>
                <Link href={href({ v: 'pano' })} scroll={false} className={board ? 'on' : ''} title="Pano"><Columns3 size={15} /></Link>
              </div>}
            </div>
            {dist.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 min-[1880px]:hidden">
                {dist.map((d) => <Link key={d.k} href={href({ t: sp.t === d.k ? undefined : d.k })} scroll={false} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] transition ${sp.t === d.k ? 'border-gold bg-gold/15 text-ink' : 'border-border text-muted hover:border-gold/50 hover:text-ink'}`}><span className={`h-1.5 w-1.5 rounded-full ${DOT[toneOf(d.k) === 'muted' ? 'gold' : toneOf(d.k)]}`} />{d.l}<b className="tabular-nums text-ink">{d.n}</b></Link>)}
              </div>)}
            <FilterChips chips={chips} clear={chips.length > 1 ? `/app/site/${r.key}${sp.v ? '?v=' + sp.v : ''}` : undefined} />

            {!rows.length ? (
              <section className="card">
                <Empty title={chips.length || sp.s ? 'Süzgece uyan kayıt yok' : 'Henüz kayıt yok'} text={chips.length || sp.s ? 'Süzgeçleri temizleyip yeniden deneyin.' : r.help[0]}
                  action={chips.length || sp.s ? <Link href={`/app/site/${r.key}`} className="btn-ghost">Süzgeçleri temizle</Link> : can.create ? <Link href={href({ yeni: '1' })} className="btn-gold">+ İlk kaydı aç</Link> : undefined} />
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
                            <div className="mt-2 flex flex-wrap gap-1">{R.type && R.title && x[R.type.key] && <Pill tone={toneOf(x[R.type.key])}>{label(R.type, x[R.type.key])}</Pill>}{R.sev && x[R.sev.key] && <Pill tone={toneOf(x[R.sev.key])} dot={false}>{label(R.sev, x[R.sev.key])}</Pill>}{late(x) && <Pill tone="danger" dot={false}>gecikti</Pill>}</div>
                          </Link>))}
                        {!col.length && <p className="px-2 py-4 text-center text-[12px] text-muted">—</p>}
                      </div>
                    </div>);
                })}
              </div>
            ) : (
              <section className="card overflow-hidden">
                {/* Telefon: kart listesi */}
                <ul className="divide-y divide-border sm:hidden">
                  {rows.slice(0, 300).map((x) => (
                    <li key={x.id}><Link href={href({ id: x.id })} scroll={false} className="block px-4 py-3">
                      <div className="flex items-center gap-2 text-[11px] text-muted">{R.num && <span className="code">{x[R.num.key]}</span>}<span className="ms-auto">{R.date ? <Ago v={x[R.date.key]} fd={R.date} today={today} /> : null}</span></div>
                      <p className="mt-0.5 truncate font-medium">{titleOf(x)}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{r.status && <StatusPill s={x[r.status.key]} label={stLabel(x[r.status.key])} />}{R.type && R.title && x[R.type.key] && <Pill tone={toneOf(x[R.type.key])}>{label(R.type, x[R.type.key])}</Pill>}{late(x) && <Pill tone="danger" dot={false}>gecikti</Pill>}</div>
                    </Link></li>))}
                </ul>
                <div className="hidden max-h-[calc(100vh-360px)] min-h-[200px] overflow-auto sm:block">
                  <table className="tbl tbl-sticky min-w-full">
                    <thead><tr>
                      {R.num && <th>{R.num.label}</th>}<th>{R.title?.label ?? R.type?.label ?? 'Kayıt'}</th>
                      {R.type && R.title && <th>{R.type.label}</th>}{R.sev && <th>{R.sev.label}</th>}
                      {R.extra.map((c) => <th key={c.key} className={c.type === 'num' || c.type === 'int' ? 'text-end' : ''}>{c.label}</th>)}
                      {R.date && <th>{R.date.label}</th>}{r.status && <th>Durum</th>}
                    </tr></thead>
                    <tbody>{rows.slice(0, 500).map((x) => <tr key={x.id} className={sp.id === x.id ? '[&>td]:!bg-gold/10' : ''}><RowCells x={x} /></tr>)}</tbody>
                  </table>
                </div>
                <p className="border-t border-border px-4 py-2 text-[12px] text-muted">{rows.length.toLocaleString('tr-TR')} kayıt{rows.length !== all.length ? ` · toplam ${all.length.toLocaleString('tr-TR')}` : ''}{rows.length > 500 ? ' · ilk 500 gösteriliyor' : ''}</p>
              </section>
            )}
          </div>

          {/* Sağ ray: dağılım, gecikenler, kullanım notu */}
          <aside className="hidden space-y-4 min-[1880px]:block">
            {dist.length > 0 && (
              <Section title={`${R.type!.label} dağılımı`} sub={`${all.length} kayıt`} pad={false}>
                <ul className="p-2">{dist.map((d) => (
                  <li key={d.k}><Link href={href({ t: sp.t === d.k ? undefined : d.k })} scroll={false} className={`block rounded-lg px-2.5 py-2 transition hover:bg-surface-2 ${sp.t === d.k ? 'bg-gold/10' : ''}`}>
                    <span className="flex items-center gap-2 text-[13px]"><span className="min-w-0 flex-1 truncate">{d.l}</span><span className="tabular-nums text-muted">{d.n}</span></span>
                    <span className="mt-1.5 block"><Bar value={d.n} max={distMax} tone={toneOf(d.k) === 'muted' ? 'gold' : toneOf(d.k)} h={5} /></span>
                  </Link></li>))}</ul>
              </Section>)}
            {sevDist.length > 0 && openRows.length > 0 && (
              <Section title={`Açık kayıtlar · ${R.sev!.label.toLowerCase()}`}>
                <Bar segments={sevDist.filter((s) => s.n).map((s) => ({ v: s.n, tone: s.tone === 'muted' ? 'info' : s.tone, label: `${s.l}: ${s.n}` }))} h={8} />
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">{sevDist.map((s) => <span key={s.k} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${DOT[s.tone === 'muted' ? 'info' : s.tone]}`} />{s.l} <b className="tabular-nums">{s.n}</b></span>)}</div>
              </Section>)}
            {lateRows.length > 0 && (
              <Section title="Gecikenler" sub="Termin / süre geçmiş açık kayıtlar" action={<Link href={href({ g: '1' })} scroll={false} className="text-[12px] text-gold hover:underline">Tümü</Link>} pad={false}>
                <ul className="p-2">{lateRows.slice(0, 5).map((x) => (
                  <li key={x.id}><Link href={href({ id: x.id })} scroll={false} className="flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-surface-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" /><span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{titleOf(x)}</span><span className="block truncate text-[11px] text-muted">{x[R.num?.key ?? 'number']} · {lateText(r, x, today, nowIso)}</span></span>
                  </Link></li>))}</ul>
              </Section>)}
            <Section title="Son 12 hafta" sub={`${R.date?.label ?? 'Kayıt'} tarihine göre haftalık kayıt`}>
              <div className="flex items-end justify-between gap-3"><Spark values={weeks} h={44} /><div className="text-end"><p className="text-[22px] font-semibold tabular-nums leading-none">{weeks[11]}</p><p className="text-[11px] text-muted">bu hafta</p></div></div>
            </Section>
            <details className="card p-4 text-[12px] text-muted"><summary className="cursor-pointer select-none font-medium text-ink">Bu defter nasıl çalışır?</summary><div className="mt-2 space-y-1.5">{r.help.map((h, i) => <p key={i}>{h}</p>)}</div></details>
          </aside>
        </div>
      </div>

      {showForm && (
        <SidePanel close={close} wide={r.key === 'ekipman'} title={recTitle}
          sub={rec ? <span className="inline-flex flex-wrap items-center gap-1.5">{r.status && <StatusPill s={rec[r.status.key]} label={stLabel(rec[r.status.key])} />}{R.type && rec[R.type.key] && <Pill tone={toneOf(rec[R.type.key])}>{label(R.type, rec[R.type.key])}</Pill>}{late(rec) && <Pill tone="danger" dot={false}>gecikti</Pill>}<span>{projName.get(rec.project_id)}</span></span> : r.kicker}>
          {rec && r.status && (
            <div className="mb-5 rounded-2xl border border-border bg-surface-2/40 p-3">
              <Stepper steps={flowSteps(r.status.flow, rec[r.status.key])} />
              {can.edit && <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                {nextStep && <StatusBtn r={r} id={rec.id} to={nextStep[0]} gold>Sonraki adım: {nextStep[1]} →</StatusBtn>}
                {r.status.flow.filter(([k]) => k !== rec[r.status!.key] && k !== nextStep?.[0]).map(([k, l]) => <StatusBtn key={k} r={r} id={rec.id} to={k}>{l}</StatusBtn>)}
              </div>}
            </div>)}
          <form action={saveReg} className="space-y-5">
            <input type="hidden" name="_r" value={r.key} />{rec && <input type="hidden" name="_id" value={rec.id} />}
            <fieldset><legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Kayıt bilgileri</legend>
              <div className="grid gap-3 sm:grid-cols-4">{short.map((fd) => <Field key={fd.key} fd={fd} />)}</div></fieldset>
            {long.length > 0 && <fieldset><legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Açıklama ve faaliyetler</legend>
              <div className="grid gap-3 sm:grid-cols-4">{long.map((fd) => <Field key={fd.key} fd={fd} />)}</div></fieldset>}
            {(rec ? can.edit : can.create) ? <div className="sticky bottom-0 -mx-5 flex items-center gap-2 border-t border-border bg-surface px-5 py-3"><button className="btn-gold">{rec ? 'Değişiklikleri kaydet' : 'Kaydı aç'}</button><Link href={close} scroll={false} className="btn-ghost">Vazgeç</Link><span className="ms-auto text-[11px] text-muted"><span className="text-gold">*</span> zorunlu</span></div> : <p className="text-[12px] text-muted">Bu kayıtta yalnız görme yetkiniz var.</p>}
          </form>
          {rec && can.delete && <form action={deleteReg} className="mt-2 text-end"><input type="hidden" name="_r" value={r.key} /><input type="hidden" name="_id" value={rec.id} /><button className="text-[12px] text-danger hover:underline">Kaydı sil</button></form>}
          {r.key === 'ekipman' && rec && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="mb-2 font-semibold">Kullanım / yakıt / servis kayıtları</p>
              {rec.next_service_hours && Number(rec.hour_meter) >= Number(rec.next_service_hours) && <p className="mb-2 text-sm text-warn">Servis zamanı geldi (sayaç {fmtNum(rec.hour_meter, 0)} ≥ {fmtNum(rec.next_service_hours, 0)}).</p>}
              <form action={addEqLog} className="grid gap-2 sm:grid-cols-9">
                <input type="hidden" name="equipment_id" value={rec.id} />
                <DateField name="log_date" defaultValue={today} className="input" />
                <select name="kind" className="input"><option value="usage">Kullanım</option><option value="fuel">Yakıt</option><option value="service">Servis</option><option value="breakdown">Arıza</option></select>
                <input name="meter_reading" placeholder="Sayaç" className="input" /><input name="hours" placeholder="Çalışma s." className="input" /><input name="idle_hours" placeholder="Rölanti s." className="input" />
                <input name="fuel_lt" placeholder="Yakıt lt" className="input" /><input name="operator" placeholder="Operatör" className="input" /><input name="wps_code" placeholder="WPS" className="input" /><button className="btn-gold">Ekle</button>
              </form>
              <table className="tbl mt-3"><thead><tr><th>Tarih</th><th>Tür</th><th className="text-end">Sayaç</th><th className="text-end">Çalışma</th><th className="text-end">Rölanti</th><th className="text-end">Yakıt</th><th>Operatör</th><th>WPS</th></tr></thead>
                <tbody>{((logs as any).data ?? []).map((l: any) => <tr key={l.id}><td>{fmtDate(l.log_date)}</td><td>{({ usage: 'Kullanım', fuel: 'Yakıt', service: 'Servis', breakdown: 'Arıza' } as any)[l.kind]}</td><td className="text-end">{fmtNum(l.meter_reading, 0)}</td><td className="text-end">{fmtNum(l.hours, 1)}</td><td className="text-end">{fmtNum(l.idle_hours, 1)}</td><td className="text-end">{fmtNum(l.fuel_lt, 0)}</td><td>{l.operator}</td><td>{l.wps_code}</td></tr>)}</tbody></table>
              {(() => { const L = (logs as any).data ?? []; const h = L.reduce((a: number, l: any) => a + Number(l.hours ?? 0), 0), i = L.reduce((a: number, l: any) => a + Number(l.idle_hours ?? 0), 0), fu = L.reduce((a: number, l: any) => a + Number(l.fuel_lt ?? 0), 0); return <p className="mt-2 text-[12px] text-muted">Toplam çalışma {fmtNum(h, 1)} s · rölanti {fmtNum(i, 1)} s · kullanım oranı {h + i ? fmtNum((h / (h + i)) * 100, 0) : '—'}% · yakıt {fmtNum(fu, 0)} lt{h ? ` · ${fmtNum(fu / h, 1)} lt/s` : ''}</p>; })()}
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

/** Tarih + göreli ifade ("3 gün önce", "yarın"). */
function Ago({ v, fd, today }: { v: any; fd: RF; today: string }) {
  if (!v) return <>—</>;
  const d = String(v).slice(0, 10);
  const diff = Math.round((new Date(d + 'T00:00:00Z').getTime() - new Date(today + 'T00:00:00Z').getTime()) / DAY);
  const rel = diff === 0 ? 'bugün' : diff === -1 ? 'dün' : diff === 1 ? 'yarın' : diff < 0 ? `${-diff} gün önce` : `${diff} gün sonra`;
  return <span title={rel}>{fd.type === 'datetime' ? String(v).slice(0, 16).replace('T', ' ') : fmtDate(d)}<span className="ms-1.5 hidden text-[11px] opacity-70 xl:inline">{Math.abs(diff) <= 30 ? rel : ''}</span></span>;
}

function lateText(r: Reg, x: any, today: string, nowIso: string) {
  if (r.key === 'izin' && x.valid_to) { const h = Math.round((Date.parse(nowIso) - Date.parse(x.valid_to)) / 36e5); return h < 48 ? `süre ${h} saat önce doldu` : `süre ${Math.round(h / 24)} gün önce doldu`; }
  if (r.key === 'ekipman') return `servis zamanı geçti · sayaç ${fmtNum(x.hour_meter, 0)}`;
  const due = x[r.due ?? 'due_date'];
  if (!due) return 'gecikti';
  const d = Math.round((Date.parse(today) - Date.parse(String(due).slice(0, 10))) / DAY);
  return `termin ${d} gün geçti`;
}

type StatP = React.ComponentProps<typeof Stat>;
/** Deftere özel özet kartları. Genel kalıp: açık · gecikmiş · bu ay · deftere özgü bir ölçü. */
function kpis(r: Reg, all: any[], c: { lateRows: any[]; openRows: any[]; weeks: number[]; thisMonth: number; today: string; nowIso: string; href: (p: Partial<SP>) => string; R: ReturnType<typeof roles> }): StatP[] {
  const sum = (k: string, rows = all) => rows.reduce((a, x) => a + Number(x[k] ?? 0), 0);
  const firstOpen = r.status?.flow.find(([k]) => !['draft'].includes(k))?.[0];
  const openS: StatP = { label: 'Açık kayıt', value: c.openRows.length, icon: Clock, tone: 'gold', sub: all.length ? `toplam ${all.length} kaydın %${Math.round((c.openRows.length / all.length) * 100)}'i` : 'kayıt yok', bar: all.length ? { v: all.length - c.openRows.length, max: all.length, tone: 'ok' } : undefined, href: firstOpen ? c.href({ s: firstOpen }) : undefined };
  const lateS: StatP = { label: 'Gecikmiş', value: c.lateRows.length, icon: AlertTriangle, tone: c.lateRows.length ? 'danger' : 'ok', sub: c.lateRows.length ? 'termin veya süre geçmiş' : 'geciken kayıt yok', href: c.lateRows.length ? c.href({ g: '1' }) : undefined };
  const monthS: StatP = { label: 'Bu ay', value: c.thisMonth, icon: CalendarDays, spark: c.weeks.slice(-8), sub: `son 8 hafta · bu hafta ${c.weeks[11]}` };
  const closedN = all.length - c.openRows.length;
  const doneS: StatP = { label: 'Kapanan', value: closedN, icon: CheckCircle2, tone: 'ok', ring: all.length ? (closedN / all.length) * 100 : 0, sub: 'kapanma oranı' };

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
        { label: 'Kayıp günlü kazasız gün', value: days ?? '—', icon: ShieldCheck, tone: lti.length && days !== null && days < 30 ? 'warn' : 'ok', sub: lastLti ? `son LTI ${fmtDate(lastLti)}` : 'kayıtlarda LTI yok' },
        { label: 'Ramak kala + gözlem', value: nm, icon: HardHat, tone: 'info', sub: inj ? `her yaralanmaya ${fmtNum(nm / inj, 1)} bildirim` : 'raporlama kültürü göstergesi', href: c.href({ t: 'near_miss' }) },
        { label: 'Yaralanmalı olay', value: inj, icon: AlertTriangle, tone: inj ? 'danger' : 'ok', sub: `LTI ${lti.length} · kayıp gün ${sum('lost_days')}` },
        openS,
      ];
    }
    case 'izin': {
      const active = all.filter((x) => x.status === 'open' && (!x.valid_from || x.valid_from <= c.nowIso) && (!x.valid_to || x.valid_to >= c.nowIso));
      const endToday = active.filter((x) => x.valid_to && String(x.valid_to).slice(0, 10) === c.today);
      return [
        { label: 'Şu an geçerli izin', value: active.length, icon: Flame, tone: 'gold', sub: `${new Set(active.map((x) => x.permit_type)).size} farklı tür`, href: c.href({ s: 'open' }) },
        { label: 'Bugün bitiyor', value: endToday.length, icon: Timer, tone: endToday.length ? 'warn' : 'muted', sub: 'vardiya sonunda kapatılmalı' },
        { ...lateS, label: 'Süresi geçmiş açık izin' },
        monthS,
      ];
    }
    case 'ekipman': {
      const work = all.filter((x) => x.status === 'working').length;
      const live = all.filter((x) => x.status !== 'demob');
      return [
        { label: 'Çalışıyor', value: `${work}/${live.length}`, icon: Gauge, tone: 'ok', ring: live.length ? (work / live.length) * 100 : 0, sub: 'sahadaki ekipman', href: c.href({ s: 'working' }) },
        { label: 'Arızalı / serviste', value: all.filter((x) => ['breakdown', 'service'].includes(x.status)).length, icon: Wrench, tone: 'danger', href: c.href({ s: 'breakdown' }) },
        { ...lateS, label: 'Servis zamanı gelen' },
        { label: 'Günlük maliyet', value: fmtNum(sum('daily_rate', live), 0), icon: Scale, sub: 'sahadaki ekipman toplamı' },
      ];
    }
    case 'puantaj': {
      const wk = new Date(Date.parse(c.today) - ((new Date(c.today).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
      const mh = (rows: any[]) => rows.reduce((a, x) => a + Number(x.headcount ?? 0) * (Number(x.hours ?? 0) + Number(x.overtime_hours ?? 0)), 0);
      const thisWk = all.filter((x) => x.work_date >= wk), td = all.filter((x) => x.work_date === c.today);
      const ot = thisWk.reduce((a, x) => a + Number(x.headcount ?? 0) * Number(x.overtime_hours ?? 0), 0);
      return [
        { label: 'Bu hafta adam-saat', value: fmtNum(mh(thisWk), 0), icon: Timer, tone: 'gold', spark: c.weeks.slice(-8), sub: `toplam ${fmtNum(mh(all), 0)}` },
        { label: 'Bugün sahada', value: fmtNum(sum('headcount', td), 0), icon: Users, sub: `${new Set(td.map((x) => x.crew)).size} ekip` },
        { label: 'Fazla mesai oranı', value: `%${mh(thisWk) ? Math.round((ot / mh(thisWk)) * 100) : 0}`, icon: Clock, tone: ot / Math.max(1, mh(thisWk)) > 0.2 ? 'warn' : 'muted', sub: 'bu hafta' },
        { label: 'Taşeron payı', value: `%${all.length ? Math.round((mh(all.filter((x) => x.vendor_id)) / Math.max(1, mh(all))) * 100) : 0}`, icon: ListChecks, sub: 'adam-saat içinde' },
      ];
    }
  }
  const out: StatP[] = r.status ? [openS, lateS, monthS] : [monthS, { label: 'Toplam kayıt', value: all.length, icon: ListChecks }];
  const q = c.R.qty && c.R.qty.type !== 'int' ? c.R.qty : null;
  if (q) out.push({ label: q.label, value: fmtNum(sum(q.key), 0), icon: Scale, sub: `toplam${all[0]?.unit ? ' · ' + all[0].unit : ''}` });
  else if (r.status) out.push(doneS);
  else out.push({ label: 'Bu hafta', value: c.weeks[11], icon: Clock });
  return out.slice(0, 4);
}
