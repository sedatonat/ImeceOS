import DateField from '@/components/DateField';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { STAGES, kraljic, KRAL_ORDER } from '@/lib/procstages';
import { saveSchedule, saveStages } from '../actions';

/** Satın alma takvimi (MAS/MEM): paket başına 11 aşama · baz / tahmin / gerçek. Gerçek tarih yoksa ve tahmin bazı geçtiyse kırmızı. */
export default async function Takvim({ searchParams }: { searchParams: { p?: string; k?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: sched }, { data: st }, { data: projects }, { data: mrs }, { data: pos }] = await Promise.all([
    supabase.from('proc_schedule').select('*').order('package_code'),
    supabase.from('proc_schedule_stages').select('*'),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('mr').select('id, number').order('created_at', { ascending: false }).limit(300),
    supabase.from('po').select('id, number').order('created_at', { ascending: false }).limit(300),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const cell = (sid: string, s: number) => st?.find((x) => x.schedule_id === sid && x.stage === s);
  const sel = sched?.find((x) => x.id === searchParams.p);
  const kq = (p: any) => kraljic(p.supply_risk, p.profit_impact);
  const rowsAll = [...(sched ?? [])].sort((a: any, b: any) => (KRAL_ORDER[kq(a)?.k ?? 'z'] ?? 9) - (KRAL_ORDER[kq(b)?.k ?? 'z'] ?? 9) || a.package_code.localeCompare(b.package_code));
  const list = searchParams.k ? rowsAll.filter((p: any) => (kq(p)?.k ?? 'none') === searchParams.k) : rowsAll;
  const RISK = [[1, 'Düşük'], [2, 'Orta'], [3, 'Yüksek']] as const;
  return (
    <div>
      <PageHead title="Satın alma takvimi" kicker="Paket bazında 11 aşama · baz / tahmin / gerçek · gecikme kırmızı"><Link href="/app/expediting" className="btn-ghost">Takip panosu</Link></PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <section className="card p-3">
          <p className="kicker mb-2">Zorluk derecesi (Kraljic) · tedarik riski × kâr etkisi · sıralama stratejik → rutin</p>
          <div className="flex flex-wrap gap-2 text-[12px]">
            {[['strategic', 'Stratejik'], ['bottleneck', 'Darboğaz'], ['leverage', 'Kaldıraç'], ['routine', 'Rutin'], ['none', 'Derecesiz']].map(([k, l]) => { const n = rowsAll.filter((p: any) => (kq(p)?.k ?? 'none') === k).length; return <Link key={k} href={searchParams.k === k ? '?' : `?k=${k}`} className={`rounded-full border px-3 py-1 ${searchParams.k === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{l} · {n}</Link>; })}
          </div>
          <p className="mt-2 text-[11px] text-muted">Stratejik: erken başlat, alternatif kaynak, haftalık takip · Darboğaz: tampon stok, uzun teslim izleme · Kaldıraç: rekabet, toplu alım · Rutin: katalog, minimum stok.</p>
        </section>
        <section className="card overflow-x-auto p-2">
          <table className="tbl text-[11px]"><thead><tr><th>Paket</th><th>Başlık</th><th>Kritiklik</th><th>Kraljic</th><th className="text-end">Tedarik (hf)</th>{STAGES.map((s, i) => <th key={i} className="!px-1 text-center">{i + 1}. {s}</th>)}</tr></thead>
            <tbody>{list.map((p: any) => (
              <tr key={p.id}><td><Link href={`?p=${p.id}`} className="font-mono text-gold">{p.package_code}</Link></td><td>{p.title}</td><td>{p.criticality === 'long_lead' ? 'Uzun termin' : p.criticality === 'critical' ? 'Kritik' : 'Normal'}</td><td className={kq(p)?.tone ?? 'text-muted'} title={kq(p)?.note}>{kq(p)?.l ?? '—'}</td><td className="text-end">{p.lead_weeks ?? ''}</td>
                {STAGES.map((_, i) => { const c = cell(p.id, i + 1); const late = c && !c.actual && ((c.forecast ?? c.baseline) ?? '9999') < today; const slip = c?.baseline && c?.forecast && c.forecast > c.baseline;
                  return <td key={i} className={`!px-1 text-center ${c?.actual ? 'text-ok' : late ? 'text-danger' : slip ? 'text-warn' : 'text-muted'}`}>{c?.actual ? fmtDate(c.actual) : c?.forecast ? fmtDate(c.forecast) : c?.baseline ? fmtDate(c.baseline) : '·'}</td>; })}</tr>))}</tbody></table>
          {!sched?.length && <p className="p-3 text-sm text-muted">Paket yok.</p>}
        </section>

        {(sched ?? []).length > 0 && (() => {
          const all = (st ?? []).flatMap((c) => [c.baseline, c.forecast, c.actual]).filter(Boolean) as string[];
          if (!all.length) return null;
          const min = Date.parse(all.reduce((a, b) => (a < b ? a : b))) - 7 * 864e5, max = Date.parse(all.reduce((a, b) => (a > b ? a : b))) + 7 * 864e5;
          const W = 900, LBL = 150, x = (d: string) => LBL + ((Date.parse(d) - min) / (max - min)) * (W - LBL - 10);
          const rows = sel ? STAGES.map((s, i) => ({ k: `${i + 1}. ${s}`, cs: [cell(sel.id, i + 1)].filter(Boolean) as any[] })) : list.map((p: any) => ({ k: `${kq(p) ? kq(p)!.l[0] + ' · ' : ''}${p.package_code}`, cs: (st ?? []).filter((c) => c.schedule_id === p.id) }));
          const H = 22 * rows.length + 30;
          const months: string[] = []; for (let t = min; t <= max; t += 30 * 864e5) months.push(new Date(t).toISOString().slice(0, 7));
          return (
            <section className="card overflow-x-auto p-3">
              <p className="mb-1 font-semibold">{sel ? `${sel.package_code} · aşama grafiği` : 'Tüm paketler · bir bakışta'} <span className="ms-2 text-[11px] font-normal text-muted">◆ baz · ◆ tahmin · ● gerçek · | bugün</span></p>
              <svg width={W} height={H} className="text-[10px]">
                {months.map((m) => <g key={m}><line x1={x(m + '-01')} x2={x(m + '-01')} y1={14} y2={H} stroke="rgb(var(--c-border))" /><text x={x(m + '-01') + 2} y={10} fill="rgb(var(--c-muted))">{m}</text></g>)}
                <line x1={x(today)} x2={x(today)} y1={12} y2={H} stroke="rgb(var(--c-danger))" strokeDasharray="3 3" />
                {rows.map((r, i) => { const y = 30 + i * 22; const bs = r.cs.map((c) => c.baseline).filter(Boolean).sort(); const fs = r.cs.map((c) => c.forecast ?? c.baseline).filter(Boolean).sort(); return (
                  <g key={r.k}>
                    <text x={0} y={y + 4} fill="rgb(var(--c-ink))">{r.k.length > 24 ? r.k.slice(0, 23) + '…' : r.k}</text>
                    {bs.length > 1 && <line x1={x(bs[0])} x2={x(bs[bs.length - 1])} y1={y} y2={y} stroke="rgb(var(--c-muted))" strokeWidth={6} opacity={0.35} />}
                    {fs.length > 1 && <line x1={x(fs[0])} x2={x(fs[fs.length - 1])} y1={y + 6} y2={y + 6} stroke="rgb(var(--c-warn))" strokeWidth={3} opacity={0.7} />}
                    {r.cs.map((c, j) => <g key={j}>
                      {c.baseline && <rect x={x(c.baseline) - 3} y={y - 3} width={6} height={6} transform={`rotate(45 ${x(c.baseline)} ${y})`} fill="rgb(var(--c-muted))" />}
                      {c.forecast && <rect x={x(c.forecast) - 3} y={y + 3} width={6} height={6} transform={`rotate(45 ${x(c.forecast)} ${y + 6})`} fill="rgb(var(--c-warn))" />}
                      {c.actual && <circle cx={x(c.actual)} cy={y} r={4} fill="rgb(var(--c-ok))" />}
                      {!c.actual && (c.forecast ?? c.baseline) && (c.forecast ?? c.baseline) < today && <circle cx={x((c.forecast ?? c.baseline)!)} cy={y} r={5} fill="none" stroke="rgb(var(--c-danger))" />}
                    </g>)}
                  </g>); })}
              </svg>
            </section>);
        })()}
        {sel && (
          <form action={saveStages} className="card overflow-x-auto p-4">
            <input type="hidden" name="schedule_id" value={sel.id} />
            <p className="kicker">{sel.package_code} · {sel.title}</p>
            <div className="mt-2 flex gap-2"><select name="mr_id" defaultValue={sel.mr_id ?? ''} className="input !w-64"><option value="">MR bağla</option>{(mrs ?? []).map((m) => <option key={m.id} value={m.id}>{m.number}</option>)}</select><select name="po_id" defaultValue={sel.po_id ?? ''} className="input !w-64"><option value="">PO bağla</option>{(pos ?? []).map((m) => <option key={m.id} value={m.id}>{m.number}</option>)}</select>
              <select name="supply_risk" defaultValue={sel.supply_risk ?? ''} className="input !w-44"><option value="">Tedarik riski</option>{RISK.map(([v, l]) => <option key={v} value={v}>Risk: {l}</option>)}</select>
              <select name="profit_impact" defaultValue={sel.profit_impact ?? ''} className="input !w-44"><option value="">Kâr etkisi</option>{RISK.map(([v, l]) => <option key={v} value={v}>Etki: {l}</option>)}</select>
              <input name="lead_weeks" defaultValue={sel.lead_weeks ?? ''} placeholder="Tedarik (hafta)" className="input !w-32" />
              <select name="criticality" defaultValue={sel.criticality ?? 'normal'} className="input !w-36"><option value="normal">Normal</option><option value="long_lead">Uzun termin</option><option value="critical">Kritik</option></select></div>
            <table className="tbl mt-2"><thead><tr><th>Aşama</th><th>Baz</th><th>Tahmin</th><th>Gerçek</th></tr></thead>
              <tbody>{STAGES.map((s, i) => { const c = cell(sel.id, i + 1); return <tr key={i}><td>{i + 1}. {s}</td><td><DateField name={`b${i + 1}`} defaultValue={c?.baseline ?? ''} className="input !py-0.5" /></td><td><DateField name={`f${i + 1}`} defaultValue={c?.forecast ?? ''} className="input !py-0.5" /></td><td><DateField name={`a${i + 1}`} defaultValue={c?.actual ?? ''} className="input !py-0.5" /></td></tr>; })}</tbody></table>
            <button className="btn-gold mt-2">Kaydet</button>
          </form>
        )}
        <form action={saveSchedule} className="card grid gap-2 p-4 sm:grid-cols-6">
          <p className="kicker sm:col-span-6">Yeni paket</p>
          <select name="project_id" className="input">{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select>
          <input name="package_code" required placeholder="Paket kodu (PH06)" className="input" /><input name="title" required placeholder="Başlık" className="input sm:col-span-2" /><input name="wps_code" placeholder="WPS" className="input" />
          <select name="criticality" className="input"><option value="normal">Normal</option><option value="long_lead">Uzun termin</option><option value="critical">Kritik</option></select>
          <select name="supply_risk" className="input"><option value="">Tedarik riski</option>{RISK.map(([v, l]) => <option key={v} value={v}>Risk: {l}</option>)}</select>
          <select name="profit_impact" className="input"><option value="">Kâr etkisi</option>{RISK.map(([v, l]) => <option key={v} value={v}>Etki: {l}</option>)}</select>
          <input name="lead_weeks" placeholder="Tedarik süresi (hafta)" className="input" />
          <button className="btn-gold sm:col-span-6 sm:w-32">Ekle</button>
        </form>
      </div>
    </div>
  );
}
