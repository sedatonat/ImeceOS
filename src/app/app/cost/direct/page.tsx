import { canWrite } from '@/lib/rights';
import DateField from '@/components/DateField';
import { Download } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, Section, StatusPill, StatusTabs, May } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { needsOther } from '@/lib/approval';
import { fmtDate } from '@/lib/format';
import { COST_TYPES, ctName, DC_TYPE_TR, loadProjects, STATUS_TR } from '@/lib/finance';
import { Help, N0, ProjectBar } from '../nav';
import { importAccounting, importEquipmentCharges, saveDirectCost, setDirectCostStatus } from '../fin-actions';
import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';

/** Direct costs (Procore Direct Costs): cost without a contract — payroll, expense, cash, internal hire, journal adjustment. */
export default async function Dogrudan(props: { searchParams: Promise<{ all?: string; p?: string; durum?: string; tur?: string; mesaj?: string; id?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['fin_direct_costs:create', 'fin_direct_costs']);
  // A link from a journal entry names the record: open its project and show that one line.
  const one = searchParams.id ? (await supabase.from('fin_direct_costs').select('id, project_id').eq('id', searchParams.id).maybeSingle()).data : null;
  const { projects, pid } = await loadProjects(supabase, one?.project_id ?? searchParams.p);
  const [{ data: all }, { data: wps }, { data: vendors }, { count: eqN }] = await Promise.all([
    supabase.from('fin_direct_costs').select('*, vendors(name)').eq('project_id', pid).order('cost_date', { ascending: false }).limit(500),
    supabase.from('wps_nodes').select('code, name').order('code'),
    supabase.from('vendors').select('id, name').neq('status', 'candidate').order('name').limit(500),
    supabase.from('eq_charges').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('status', 'POSTED'),
  ]);
  const durum = searchParams.durum ?? 'all';
  const list = (all ?? []).filter((d) => (one ? d.id === one.id : (durum === 'all' || d.status === durum) && (!searchParams.tur || d.dc_type === searchParams.tur)));
  const cnt = (s: string) => (all ?? []).filter((d) => d.status === s).length;
  const tot = list.reduce((a, d) => a + (d.currency === 'TRY' ? Number(d.amount) : 0), 0);
  const imported = (all ?? []).filter((d) => d.source === 'equipment').length;
  const own = await needsOther(supabase, user.id, list.filter((d) => d.status === 'pending').map((d) => d.created_by), 'maliyet.fin_direct_costs.change');
  return (
    <div>
      <PageHead title={tx('Direct cost')} kicker={tx('Cost without contract · payroll, expense, cash, internal equipment hire, journal adjustment · WPS × cost type')}>
        <May write={may('fin_direct_costs:create')} hide><form action={importEquipmentCharges}><input type="hidden" name="project_id" value={pid} /><button className="btn-ghost" title={tx('{a} internal hire records finalised in Equipment; {imported} of them imported', { a: eqN ?? 0, imported })}><Download size={15} /> {tx('Import internal hire ({a})', { a: Math.max((eqN ?? 0) - imported, 0) })}</button></form></May>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        {searchParams.mesaj && <p className="card border-ok/40 p-3 text-[13px] text-ok">{searchParams.mesaj}</p>}
        <ProjectBar projects={projects} pid={pid} keep={{ durum }}>
          <select name="tur" defaultValue={searchParams.tur ?? ''} className="input !w-48"><option value="">{tx('All types')}</option>{Object.entries(DC_TYPE_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </ProjectBar>
        <Section title={tx('Import from accounting (labour / payroll, journal)')} sub={tx('Labour cost comes from accounting (C-15) · copy and paste from Excel · the same entry number is not imported twice')}>
          <May write={may('fin_direct_costs:create')} hide><form action={importAccounting} className="grid gap-2">
            <input type="hidden" name="project_id" value={pid} />
            <textarea name="rows" rows={5} className="input font-mono text-[12px]" placeholder={tx('date;entry no;WPS;type;description;amount;currency\n2026-10-31;MUH-2026-10-0412;01;LAB;October site payroll;935.000,00;TRY\n2026-10-31;MUH-2026-10-0413;03.01;LAB;October formwork crew (own staff);412.500,00;TRY')} />
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted"><button className="btn-gold">{tx('Import')}</button><span>{tx('Columns are separated by tab or semicolon; date as YYYY-MM-DD or DD.MM.YYYY; type LAB is taken as payroll, others as journal adjustment. Imported lines are already posted in accounting, so they arrive approved.')}</span></div>
          </form></May>
        </Section>
        <Section title={tx('New direct cost (manual)')} sub={tx('Expense, cash, other · labour is not entered manually · once approved it shows in columns H and K of the report · cannot be dated in a closed period')}>
          <datalist id="wps">{(wps ?? []).map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}</datalist>
          <May write={may('fin_direct_costs:create')}><form action={saveDirectCost} className="grid gap-2 sm:grid-cols-8">
            <input type="hidden" name="project_id" value={pid} />
            <DateField name="cost_date" defaultValue={todayIst()} className="input" />
            <select name="dc_type" defaultValue="EXPENSE" className="input">{Object.entries(DC_TYPE_TR).filter(([k]) => k !== 'PAYROLL').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="wps_code" list="wps" required placeholder={tx('WPS *')} className="input font-mono" />
            <select name="cost_type" className="input"><option value="">{tx('Cost type')}</option>{COST_TYPES.filter(([c]) => c !== 'LAB').map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select>
            <input name="description" required placeholder={tx('Description *')} className="input sm:col-span-2" />
            <input name="amount" required placeholder={tx('Amount *')} className="input text-end" />
            <input name="currency" defaultValue="TRY" className="input" />
            <select name="vendor_id" className="input sm:col-span-3"><option value="">{tx('Company (optional)')}</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <button className="btn-gold sm:col-span-1">{tx('Save')}</button>
          </form></May>
        </Section>
        <StatusTabs cur={one ? '' : durum} href={(k) => `/app/cost/direct?p=${pid}&durum=${k}${searchParams.tur ? `&tur=${searchParams.tur}` : ''}`} tabs={[{ k: 'all', l: tx('All'), n: all?.length }, { k: 'pending', l: tx('Pending approval'), n: cnt('pending'), tone: 'warn' }, { k: 'approved', l: tx('Approved'), n: cnt('approved'), tone: 'ok' }, { k: 'rejected', l: tx('Rejected'), n: cnt('rejected'), tone: 'danger' }]} />
        <May write={may('fin_direct_costs')}><form action={setDirectCostStatus} className="card overflow-x-auto">
          <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-3 py-2 text-[12px]">
            <span className="text-muted">{tx('Selected:')}</span>
            <button name="to" value="approved" className="btn-gold !py-1 text-[12px]">{tx('Approve')}</button>
            <button name="to" value="rejected" className="btn-danger !py-1 text-[12px]">{tx('Reject')}</button>
            <span className="ms-auto text-muted">{tx('TRY total in list')} <b className="tabular-nums text-ink">{N0(tot)}</b></span>
          </div>
          <table className="tbl tbl-sticky min-w-full"><thead><tr><th className="w-8"></th><th>{tx('No.')}</th><th>{tx('Date')}</th><th>{tx('Type')}</th><th>WPS</th><th>{tx('Cost type')}</th><th>{tx('Description')}</th><th>{tx('Company')}</th><th className="text-end">{tx('Amount')}</th><th>{tx('Curr.')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{firstRows(list, searchParams).map((d) => <tr key={d.id}>
              <td>{d.status === 'pending' && <input type="checkbox" name="ids" value={d.id} disabled={own && d.created_by === user.id} title={own && d.created_by === user.id ? tx('The preparer cannot approve') : ''} />}</td>
              <td className="code">{d.number}</td><td>{fmtDate(d.cost_date)}</td><td className="text-[12px]">{DC_TYPE_TR[d.dc_type]}{d.source === 'equipment' && <span className="ms-1 chip">EQ</span>}{d.source === 'accounting' && <span className="ms-1 chip" title={d.import_batch ?? ''}>MUH</span>}</td><td className="code">{d.wps_code}</td><td className="text-[12px]">{ctName(d.cost_type)}</td>
              <td>{d.description}</td><td className="text-[12px]">{(d as any).vendors?.name ?? '—'}</td><td className="text-end tabular-nums">{N0(Number(d.amount))}</td><td>{d.currency}</td><td><StatusPill s={d.status} label={STATUS_TR[d.status]} /></td></tr>)}</tbody></table><MoreRows of={list.length} />
          {!list.length && <Empty title={tx('No direct costs')} text={tx('Enter costs not tied to a contract here; import Equipment internal hire with one click.')} />}
        </form></May>
        <Help>
          <p><b>{tx('Labour')}</b> {tx('(payroll) cost is imported from accounting, not entered manually (C-15); each line is tracked by entry number and the same entry cannot be imported twice. There is no posting back to accounting for now.')}</p>
          <p><b>{tx('Direct Costs')}</b> {tx('(as in Procore):')} {tx('every cost without an order or contract (payroll, expense slip, cash, internal equipment hire, accounting adjustment). It does not appear in the report until approved.')}</p>
          <p><b>{tx('Import internal hire')}</b>{tx(': finalised (POSTED) internal hire records in Equipment are imported with their WPS as cost type EQP, approved; the same record is not imported twice (C-06). Segregation of duties: the person who entered a record cannot approve it (C-14).')}</p>
        </Help>
      </div>
    </div>
  );
}
