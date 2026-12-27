import { canWrite } from '@/lib/rights';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx, sys } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Pill, Props, Select, SidePanel, May } from '@/components/ui';
import { AUDIT_KIND, AUDIT_STATUS, CAR_NEXT, CAR_STATUS, GRADE, QC, today } from '@/lib/qaqc';
import { Chips, Empty, F, Head, NotInstalled, VendorSelect, lookups } from '../ui';
import { addFinding, createAudit, moveFinding, setAudit } from '../actions';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

function FindingCard({ f, L, rc, back, write }: { f: any; L: any; rc: any[]; back: string; write: boolean }) {
  const late = f.status !== 'CLOSED' && f.due_date && f.due_date < today();
  return (
    <details className="card p-0">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-3">
        <span className={`pill ${GRADE[f.grade]?.c}`}>{GRADE[f.grade]?.l}</span><span className="code">{f.number}</span>
        <span className="min-w-0 flex-1 truncate text-[14px]">{f.description}</span>
        <span className={`text-[12px] ${late ? 'text-danger' : 'text-muted'}`}>{f.due_date ? fmtDay(f.due_date) : ''}</span><Pill tone={CAR_STATUS[f.status]?.tone}>{CAR_STATUS[f.status]?.l}</Pill>
      </summary>
      <div className="space-y-3 border-t border-border/70 p-4 text-[13px]">
        <Props rows={[[tx('Line item no.'), f.requirement], [tx('Company'), L.vn[f.vendor_id]], [tx('Responsible'), f.owner_name], [tx('Root cause'), rc.find((r) => r.code === f.root_cause)?.name], [tx('Effectiveness'), f.effective === null ? null : f.effective ? tx('Effective · {date}', { date: fmtDay(f.verified_at) }) : tx('Ineffective')]]} />
        {f.status !== 'CLOSED' && (
          <May write={write}><form action={moveFinding.bind(null, f.id)} className="space-y-2"><input type="hidden" name="back" value={back} />
            <F l={tx('Correction (immediate)')}><input name="correction" defaultValue={f.correction ?? ''} className="input" /></F>
            <F l={tx('Corrective action (prevents recurrence)')}><textarea name="corrective_action" defaultValue={f.corrective_action ?? ''} rows={2} className="input" /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l={tx('Root cause')}><Select name="root_cause" defaultValue={f.root_cause ?? ''} className="input"><option value="">—</option>{rc.map((r) => <option key={r.code} value={r.code}>{r.code} · {sys(r.name)}</option>)}</Select></F>
              <F l={tx('Responsible')}><input name="owner_name" defaultValue={f.owner_name ?? ''} className="input" /></F>
            </div>
            {f.status === 'VERIFY' && <F l={tx('Effectiveness verification')}><select name="effective" className="input"><option value="yes">{tx('Effective · close')}</option><option value="no">{tx('Not effective · back to action')}</option></select></F>}
            <div className="flex gap-2"><button className="btn-ghost">{tx('Save')}</button>{CAR_NEXT[f.status] && <button name="to" value={CAR_NEXT[f.status]} className="btn-gold">{CAR_STATUS[CAR_NEXT[f.status]].l} →</button>}</div>
          </form></May>)}
      </div>
    </details>
  );
}

/** Audit programme (internal / subcontractor / vendor / employer) and findings (CAR). ISO 9001 9.2 and 10.2: correction → corrective action → effectiveness verification. */
export default async function Audits(props: { searchParams: Promise<{ all?: string; tab?: string; id?: string; new?: string; ok?: string; err?: string; warn?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['qc_findings', '@quality', '@quality']);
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
      <Head kicker={tx('audit · CAR')} title={tx('Audits and corrective actions')}
        sub={tx('Internal, subcontractor / vendor and employer audits are planned; each finding becomes a CAR (corrective action request). Closing requires the effectiveness of the corrective action to be verified; if not effective it goes back to action.')}>
        <May write={may('@quality')} hide><Link href={`${QC}/audits?new=1`} className="btn-gold">{tx('Plan an audit')}</Link></May>
      </Head>
      <div className="space-y-4 p-4 sm:p-6">
        <Chips items={[['audits', tx('Audit programme'), audits.length], ['car', tx('Findings · CAR'), open.length]]} cur={tab} href={(k) => `${QC}/audits${k === 'car' ? '?tab=car' : ''}`} />
        {tab === 'audits' ? (audits.length ? (
          <div className="card overflow-x-auto"><table className="tbl min-w-[820px]">
            <thead><tr><th>{tx('No.')}</th><th>{tx('Audit')}</th><th>{tx('Type / kind')}</th><th>{tx('Auditee')}</th><th>{tx('Plan')}</th><th>{tx('Finding')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{firstRows(audits, sp).map((a: any) => { const fs = finds.filter((f: any) => f.audit_id === a.id); return (
              <tr key={a.id}><td><Link href={`${QC}/audits?id=${a.id}`} className="code hover:text-gold">{a.number}</Link></td>
                <td><Link href={`${QC}/audits?id=${a.id}`} className="hover:text-gold">{a.title}</Link><span className="block text-[11px] text-muted">{a.standard}</span></td>
                <td className="text-[12px]">{AUDIT_KIND[a.kind]}</td><td className="text-[12px]">{L.vn[a.auditee_vendor_id] ?? (a.project_id ? L.pj[a.project_id]?.job_no : tx('Company-wide'))}</td>
                <td className={`text-[12px] tabular-nums ${a.status === 'PLANNED' && a.planned_on < today() ? 'text-danger' : ''}`}>{fmtDay(a.planned_on)}</td>
                <td className="text-[12px]">{fs.length ? tx('{v0} · {v1} open', { v0: fs.length, v1: fs.filter((f: any) => f.status !== 'CLOSED').length }) : '—'}</td>
                <td><Pill tone={AUDIT_STATUS[a.status]?.tone}>{AUDIT_STATUS[a.status]?.l}</Pill></td></tr>); })}</tbody></table><MoreRows of={audits.length} /></div>) : <Empty t={tx('No audits')} />)
          : (
            <div className="space-y-2">
              {finds.length ? finds.map((f: any) => <FindingCard write={may('qc_findings')} key={f.id} f={f} L={L} rc={rc ?? []} back={`${QC}/audits?tab=car`} />) : <Empty t={tx('No findings')} />}
              <May write={may('qc_findings')} hide><form action={addFinding} className="card grid gap-2 p-4 sm:grid-cols-4">
                <p className="font-semibold sm:col-span-4">{tx('Findings without an audit (site observation, customer complaint)')}</p>
                <F l={tx('Grade')}><select name="grade" className="input">{Object.entries(GRADE).map(([k, g]) => <option key={k} value={k}>{g.l}</option>)}</select></F>
                <F l={tx('Project')}><select name="project_id" className="input">{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
                <F l={tx('Clause')}><input name="requirement" className="input" /></F>
                <F l={tx('Target date')}><DateField name="due_date" className="input" /></F>
                <F l={tx('Finding')} className="sm:col-span-4"><textarea name="description" required rows={2} className="input" /></F>
                <div className="sm:col-span-4"><button className="btn-gold">{tx('Open CAR')}</button></div>
              </form></May>
            </div>)}
      </div>

      {sp.new && (
        <SidePanel title={tx('Plan an audit')} close={`${QC}/audits`}>
          <May write={may('@quality')} hide><form action={createAudit} className="space-y-3">
            <F l={tx('Title')}><input name="title" required className="input" placeholder={tx('Project quality plan internal audit · Q1')} /></F>
            <div className="grid grid-cols-2 gap-2">
              <F l={tx('Type / kind')}><select name="kind" className="input">{Object.entries(AUDIT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
              <F l={tx('Date')}><DateField name="planned_on" className="input" /></F>
              <F l={tx('Project')}><select name="project_id" className="input"><option value="">{tx('Company-wide')}</option>{L.projects.map((p: any) => <option key={p.id} value={p.id}>{p.job_no}</option>)}</select></F>
              <F l={tx('Audited company')}><VendorSelect vendors={L.vendors} name="auditee_vendor_id" /></F>
            </div>
            <F l={tx('Standard / criteria')}><input name="standard" className="input" placeholder={tx('ISO 9001:2015 · project quality plan')} /></F>
            <F l={tx('Scope')}><textarea name="scope" rows={2} className="input" /></F>
            <F l={tx('Lead auditor')}><input name="lead_auditor" className="input" /></F>
            <button className="btn-gold w-full">{tx('Plan it')}</button>
          </form></May>
        </SidePanel>)}

      {cur && (
        <SidePanel wide title={<><span className="code me-2">{cur.number}</span>{cur.title}</>} sub={`${AUDIT_KIND[cur.kind]} · ${cur.standard ?? ''} · ${cur.planned_on ? fmtDay(cur.planned_on) : ''}`} close={`${QC}/audits`}>
          <div className="space-y-4">
            <Props rows={[[tx('Status'), <Pill key="s" tone={AUDIT_STATUS[cur.status]?.tone}>{AUDIT_STATUS[cur.status]?.l}</Pill>], [tx('Scope'), cur.scope], [tx('Audited'), L.vn[cur.auditee_vendor_id] ?? L.pj[cur.project_id]?.name], [tx('Lead auditor'), cur.lead_auditor], [tx('Performed'), cur.done_on && fmtDay(cur.done_on)], [tx('Summary'), cur.summary]]} />
            <May write={may('@quality')}><form action={setAudit.bind(null, cur.id)} className="flex flex-wrap items-end gap-2">
              <F l={tx('Summary')} className="min-w-[240px] flex-1"><input name="summary" defaultValue={cur.summary ?? ''} className="input" /></F>
              {Object.entries(AUDIT_STATUS).filter(([k]) => k !== cur.status).map(([k, s]) => <button key={k} name="to" value={k} className="btn-ghost">{s.l}</button>)}
            </form></May>
            <p className="font-semibold">{tx('Findings')}</p>
            {finds.filter((f: any) => f.audit_id === cur.id).map((f: any) => <FindingCard write={may('qc_findings')} key={f.id} f={f} L={L} rc={rc ?? []} back={`${QC}/audits?id=${cur.id}`} />)}
            <May write={may('qc_findings')} hide><form action={addFinding} className="card grid gap-2 p-4 sm:grid-cols-3"><input type="hidden" name="audit_id" value={cur.id} />
              <F l={tx('Grade')}><select name="grade" className="input">{Object.entries(GRADE).map(([k, g]) => <option key={k} value={k}>{g.l}</option>)}</select></F>
              <F l={tx('Clause')}><input name="requirement" className="input" placeholder="ISO 9001 8.5.1" /></F>
              <F l={tx('Target date')}><DateField name="due_date" className="input" /></F>
              <F l={tx('Company')}><VendorSelect vendors={L.vendors} /></F>
              <F l={tx('Responsible')}><input name="owner_name" className="input" /></F>
              <F l={tx('Root cause')}><select name="root_cause" className="input"><option value="">—</option>{(rc ?? []).map((r: any) => <option key={r.code} value={r.code}>{sys(r.name)}</option>)}</select></F>
              <F l={tx('Finding')} className="sm:col-span-3"><textarea name="description" required rows={2} className="input" /></F>
              <div className="sm:col-span-3"><button className="btn-gold">{tx('Add finding')}</button></div>
            </form></May>
          </div>
        </SidePanel>)}
    </div>
  );
}
