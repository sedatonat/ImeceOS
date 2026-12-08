import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, Props, SidePanel } from '@/components/ui';
import { AUDIT_KIND, AUDIT_STATUS, CAR_NEXT, CAR_STATUS, GRADE, QC, today } from '@/lib/qaqc';
import { Chips, Empty, F, Flash, Head, NotInstalled, VendorSelect, lookups } from '../ui';
import { addFinding, createAudit, moveFinding, setAudit } from '../actions';

export const dynamic = 'force-dynamic';

function FindingCard({ f, L, rc, back }: { f: any; L: any; rc: any[]; back: string }) {
  const late = f.status !== 'CLOSED' && f.due_date && f.due_date < today();
  return (
    <details className="card p-0">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3">
        <span className={`pill ${GRADE[f.grade]?.c}`}>{GRADE[f.grade]?.l}</span><span className="code">{f.number}</span>
        <span className="min-w-0 flex-1 truncate text-[14px]">{f.description}</span>
        <span className={`text-[12px] ${late ? 'text-danger' : 'text-muted'}`}>{f.due_date}</span><Pill tone={CAR_STATUS[f.status]?.tone}>{CAR_STATUS[f.status]?.l}</Pill>
      </summary>
      <div className="space-y-3 border-t border-border/70 p-4 text-[13px]">
        <Props rows={[['Madde', f.requirement], ['Firma', L.vn[f.vendor_id]], ['Sorumlu', f.owner_name], ['Kök neden', rc.find((r) => r.code === f.root_cause)?.name], ['Etkinlik', f.effective === null ? null : f.effective ? `Etkin · ${f.verified_at}` : 'Etkin değil']]} />
        {f.status !== 'CLOSED' && (
          <form action={moveFinding.bind(null, f.id)} className="space-y-2"><input type="hidden" name="back" value={back} />
            <F l="Düzeltme (anlık)"><input name="correction" defaultValue={f.correction ?? ''} className="input" /></F>
            <F l="Düzeltici faaliyet (tekrarı önler)"><textarea name="corrective_action" defaultValue={f.corrective_action ?? ''} rows={2} className="input" /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l="Kök neden"><select name="root_cause" defaultValue={f.root_cause ?? ''} className="input"><option value="">—</option>{rc.map((r) => <option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></F>
              <F l="Sorumlu"><input name="owner_name" defaultValue={f.owner_name ?? ''} className="input" /></F>
            </div>
            {f.status === 'VERIFY' && <F l="Etkinlik doğrulaması"><select name="effective" className="input"><option value="yes">Etkin · kapat</option><option value="no">Etkin değil · faaliyete geri</option></select></F>}
            <div className="flex gap-2"><button className="btn-ghost">Kaydet</button>{CAR_NEXT[f.status] && <button name="to" value={CAR_NEXT[f.status]} className="btn-gold">{CAR_STATUS[CAR_NEXT[f.status]].l} →</button>}</div>
          </form>)}
      </div>
    </details>
  );
}

/** Denetim programı (iç / taşeron / tedarikçi / işveren) ve bulgular (CAR). ISO 9001 9.2 ve 10.2: düzeltme → düzeltici faaliyet → etkinlik doğrulaması. */
export default async function Audits({ searchParams: sp }: { searchParams: { tab?: string; id?: string; new?: string; ok?: string; err?: string; warn?: string } }) {
  const { supabase } = await requireActive();
  const L = await lookups(supabase);
  if (!L.ok) return <NotInstalled />;
  const [{ data: au }, { data: fi }, { data: rc }] = await Promise.all([
    supabase.from('qc_audits').select('*').order('planned_on', { ascending: false }),
    supabase.from('qc_findings').select('*').order('created_at', { ascending: false }),
    supabase.from('qc_root_causes').select('code, name').eq('is_active', true).order('sort'),
  ]);
  const audits = au ?? [], finds = fi ?? [], tab = sp.tab === 'car' ? 'car' : 'audits';
  const cur = audits.find((a: any) => a.id === sp.id);
  const open = finds.filter((f: any) => f.status !== 'CLOSED');
  return (
    <div className="min-w-0">
      <Head kicker="denetim · CAR" title="Denetimler ve düzeltici faaliyetler"
        sub="İç denetim, taşeron / tedarikçi denetimi ve işveren denetimleri planlanır; her bulgu bir CAR (düzeltici faaliyet talebi) olur. Kapanış için düzeltici faaliyetin etkinliği doğrulanır; etkin değilse faaliyete geri döner.">
        <Link href={`${QC}/audits?new=1`} className="btn-gold">Denetim planla</Link>
      </Head>
      <Flash sp={sp} />
      <div className="space-y-4 p-4 sm:p-6">
        <Chips items={[['audits', 'Denetim programı', audits.length], ['car', 'Bulgular · CAR', open.length]]} cur={tab} href={(k) => `${QC}/audits${k === 'car' ? '?tab=car' : ''}`} />
        {tab === 'audits' ? (audits.length ? (
          <div className="card overflow-x-auto"><table className="tbl min-w-[820px]">
            <thead><tr><th>No</th><th>Denetim</th><th>Tür</th><th>Denetlenen</th><th>Plan</th><th>Bulgu</th><th>Durum</th></tr></thead>
            <tbody>{audits.map((a: any) => { const fs = finds.filter((f: any) => f.audit_id === a.id); return (
              <tr key={a.id}><td><Link href={`${QC}/audits?id=${a.id}`} className="code hover:text-gold">{a.number}</Link></td>
                <td><Link href={`${QC}/audits?id=${a.id}`} className="hover:text-gold">{a.title}</Link><span className="block text-[11px] text-muted">{a.standard}</span></td>
                <td className="text-[12px]">{AUDIT_KIND[a.kind]}</td><td className="text-[12px]">{L.vn[a.auditee_vendor_id] ?? (a.project_id ? L.pj[a.project_id]?.job_no : 'Firma geneli')}</td>
                <td className={`text-[12px] tabular-nums ${a.status === 'PLANNED' && a.planned_on < today() ? 'text-danger' : ''}`}>{a.planned_on}</td>
                <td className="text-[12px]">{fs.length ? `${fs.length} · ${fs.filter((f: any) => f.status !== 'CLOSED').length} açık` : '—'}</td>
                <td><Pill tone={AUDIT_STATUS[a.status]?.tone}>{AUDIT_STATUS[a.status]?.l}</Pill></td></tr>); })}</tbody></table></div>) : <Empty t="Denetim yok" />)
          : (
            <div className="space-y-2">
              {finds.length ? finds.map((f: any) => <FindingCard key={f.id} f={f} L={L} rc={rc ?? []} back={`${QC}/audits?tab=car`} />) : <Empty t="Bulgu yok" />}
              <form action={addFinding} className="card grid gap-2 p-4 sm:grid-cols-4">
                <p className="font-semibold sm:col-span-4">Denetimsiz bulgu (saha gözlemi, müşteri şikâyeti)</p>
                <F l="Derece"><select name="grade" className="input">{Object.entries(GRADE).map(([k, g]) => <option key={k} value={k}>{g.l}</option>)}</select></F>
                <F l="Proje"><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
                <F l="Madde"><input name="requirement" className="input" /></F>
                <F l="Termin"><DateField name="due_date" className="input" /></F>
                <F l="Bulgu" className="sm:col-span-4"><textarea name="description" required rows={2} className="input" /></F>
                <div className="sm:col-span-4"><button className="btn-gold">CAR aç</button></div>
              </form>
            </div>)}
      </div>

      {sp.new && (
        <SidePanel title="Denetim planla" close={`${QC}/audits`}>
          <form action={createAudit} className="space-y-3">
            <F l="Başlık"><input name="title" required className="input" placeholder="Proje kalite planı iç denetimi · Q1" /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l="Tür"><select name="kind" className="input">{Object.entries(AUDIT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
              <F l="Tarih"><DateField name="planned_on" className="input" /></F>
              <F l="Proje"><select name="project_id" className="input"><option value="">Firma geneli</option>{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
              <F l="Denetlenen firma"><VendorSelect vendors={L.vendors} name="auditee_vendor_id" /></F>
            </div>
            <F l="Standart / kriter"><input name="standard" className="input" placeholder="ISO 9001:2015 · proje kalite planı" /></F>
            <F l="Kapsam"><textarea name="scope" rows={2} className="input" /></F>
            <F l="Baş denetçi"><input name="lead_auditor" className="input" /></F>
            <button className="btn-gold w-full">Planla</button>
          </form>
        </SidePanel>)}

      {cur && (
        <SidePanel wide title={<><span className="code me-2">{cur.number}</span>{cur.title}</>} sub={`${AUDIT_KIND[cur.kind]} · ${cur.standard ?? ''} · ${cur.planned_on ?? ''}`} close={`${QC}/audits`}>
          <div className="space-y-4">
            <Props rows={[['Durum', <Pill key="s" tone={AUDIT_STATUS[cur.status]?.tone}>{AUDIT_STATUS[cur.status]?.l}</Pill>], ['Kapsam', cur.scope], ['Denetlenen', L.vn[cur.auditee_vendor_id] ?? L.pj[cur.project_id]?.name], ['Baş denetçi', cur.lead_auditor], ['Yapıldı', cur.done_on], ['Özet', cur.summary]]} />
            <form action={setAudit.bind(null, cur.id)} className="flex flex-wrap items-end gap-2">
              <F l="Özet" className="min-w-[240px] flex-1"><input name="summary" defaultValue={cur.summary ?? ''} className="input" /></F>
              {Object.entries(AUDIT_STATUS).filter(([k]) => k !== cur.status).map(([k, s]) => <button key={k} name="to" value={k} className="btn-ghost">{s.l}</button>)}
            </form>
            <p className="font-semibold">Bulgular</p>
            {finds.filter((f: any) => f.audit_id === cur.id).map((f: any) => <FindingCard key={f.id} f={f} L={L} rc={rc ?? []} back={`${QC}/audits?id=${cur.id}`} />)}
            <form action={addFinding} className="card grid gap-2 p-4 sm:grid-cols-3"><input type="hidden" name="audit_id" value={cur.id} />
              <F l="Derece"><select name="grade" className="input">{Object.entries(GRADE).map(([k, g]) => <option key={k} value={k}>{g.l}</option>)}</select></F>
              <F l="Madde"><input name="requirement" className="input" placeholder="ISO 9001 8.5.1" /></F>
              <F l="Termin"><DateField name="due_date" className="input" /></F>
              <F l="Firma"><VendorSelect vendors={L.vendors} /></F>
              <F l="Sorumlu"><input name="owner_name" className="input" /></F>
              <F l="Kök neden"><select name="root_cause" className="input"><option value="">—</option>{(rc ?? []).map((r: any) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></F>
              <F l="Bulgu" className="sm:col-span-3"><textarea name="description" required rows={2} className="input" /></F>
              <div className="sm:col-span-3"><button className="btn-gold">Bulgu ekle</button></div>
            </form>
          </div>
        </SidePanel>)}
    </div>
  );
}
