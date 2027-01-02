import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { fmtDateTime, amountInput } from '@/lib/format';
import { saveKpiDef } from '../actions';
import { tx } from '@/lib/tx';

/** KPI glossary: formula, source field, weighting, overlap, target, version history. When the formula changes the old version goes to history. */
export default async function Sozluk() {
  const { supabase, profile } = await requireActive();
  const may = await canWrite(supabase, ['kpi_definitions']);
  const [{ data: defs }, { data: hist }] = await Promise.all([supabase.from('kpi_definitions').select('*').order('family').order('code'), supabase.from('kpi_definition_history').select('*').order('changed_at', { ascending: false })]);
  const canEdit = ['admin', 'manager'].includes(profile.role);
  return (
    <div>
      <PageHead title={tx('KPI glossary')} kicker={tx('Each criterion\'s formula, source field, weight, overlapping criteria and version history in one place')}><Link href="/app/kpi" className="btn-ghost">{tx('KPI centre')}</Link></PageHead>
      <div className="grid gap-3 p-4 sm:p-6 xl:grid-cols-2">
        {(defs ?? []).map((d) => (
          <May key={d.code} write={may('kpi_definitions')}><form key={d.code} action={saveKpiDef} className="card space-y-2 p-4">
            <input type="hidden" name="code" value={d.code} />
            <div className="flex items-center gap-2"><span className="font-mono text-gold">{d.code}</span><input name="name" defaultValue={d.name} disabled={!canEdit} className="input !py-1 font-semibold" /><span className="pill border-border text-muted">v{d.version}</span><span className="pill border-border text-muted">{d.family}</span></div>
            <label className="block text-[11px] text-muted">{tx('Formula')}<textarea name="formula" defaultValue={d.formula} disabled={!canEdit} rows={3} className="input mt-1" /></label>
            <label className="block text-[11px] text-muted">{tx('Source fields')}<input name="source" defaultValue={d.source} disabled={!canEdit} className="input mt-1" /></label>
            <div className="grid grid-cols-4 gap-2">
              <label className="text-[11px] text-muted">{tx('Weighting')}<select name="weighting" defaultValue={d.weighting} disabled={!canEdit} className="input mt-1"><option value="both">{tx('Count + amount')}</option><option value="count">{tx('Count')}</option><option value="amount">{tx('Amount')}</option></select></label>
              <label className="text-[11px] text-muted">{tx('Target %')}<input inputMode="decimal" name="target_pct" defaultValue={amountInput(d.target_pct, 6)} disabled={!canEdit} className="input mt-1" /></label>
              <label className="text-[11px] text-muted">{tx('Composite weight')}<input inputMode="decimal" name="weight" defaultValue={amountInput(d.weight, 6)} disabled={!canEdit} className="input mt-1" /></label>
              <label className="flex items-end gap-2 text-[11px] text-muted"><input type="checkbox" name="active" defaultChecked={d.active} disabled={!canEdit} /> {tx('Active')}</label>
            </div>
            <label className="block text-[11px] text-muted">{tx('Overlap note')}<input name="overlap_note" defaultValue={d.overlap_note ?? ''} disabled={!canEdit} className="input mt-1" /></label>
            <label className="block text-[11px] text-muted">{tx('Example / note')}<input name="notes" defaultValue={d.notes ?? ''} disabled={!canEdit} className="input mt-1" /></label>
            {canEdit && <div className="flex gap-2"><input name="reason" placeholder={tx('Reason if the formula changed')} className="input !py-1" /><button className="btn-gold">{tx('Save')}</button></div>}
            {(hist ?? []).filter((h) => h.code === d.code).map((h) => <p key={h.id} className="text-[11px] text-muted">v{h.version} · {fmtDateTime(h.changed_at)} · {h.reason}: <i>{h.formula}</i></p>)}
          </form></May>))}
      </div>
    </div>
  );
}
