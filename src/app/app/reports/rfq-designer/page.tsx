import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import ConfirmButton from '@/components/ConfirmButton';
import { requireActive, displayName } from '@/lib/session';
import { DESIGN_GRID, DESIGN_KEY, designChoice, designParams } from '@/lib/report-defs';
import { runGrid, cellText, OPS, type Col } from '@/lib/grid';
import { aboutReport } from '@/lib/report-list';
import { tx } from '@/lib/tx';
import ReportNav, { allReports } from '../ReportNav';
import FieldPicker from './FieldPicker';
import { saveTemplate, deleteTemplate } from './actions';

type SP = Record<string, string | string[] | undefined>;
const PREVIEW = 100;

/** RFQ report designer: ready templates, fields, complex filter, grouping, preview, save and create. */
export default async function RfqDesigner(props: { searchParams: Promise<SP> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const one = (k: string) => [searchParams[k] ?? []].flat()[0] ?? '';
  const [{ data: templates }, { data: org }] = await Promise.all([supabase.from('rfq_report_templates').select('*').order('label'), supabase.rpc('current_org')]);
  const ids = Array.from(new Set((templates ?? []).flatMap((x: any) => [x.created_by, x.updated_by]).filter(Boolean)));
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const who = (id?: string | null) => { const p = (people ?? []).find((x: any) => x.id === id); return p ? displayName(p) : ''; };
  const [{ data: canSave }, { data: projects }] = await Promise.all([
    supabase.rpc('has_perm', { p_org: org, p_key: 'rapor.rfq_report_templates.create' }),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
  ]);

  // The state comes from the address; without one the chosen or the default template is loaded.
  const typed = !!searchParams.col;
  const tpl: any = (templates ?? []).find((x: any) => x.id === one('tpl')) ?? (typed ? undefined : (templates ?? []).find((x: any) => x.is_default));
  const saved: any = tpl?.config ?? {};
  const choice = typed || !tpl ? designChoice((k) => [searchParams[k] ?? []].flat())
    : { cols: saved.cols ?? [], group: saved.group ?? '', rules: saved.rules ?? [], op: saved.op ?? 'and' };
  const columns = choice.cols.map((k: string) => DESIGN_GRID.columns.find((c) => c.key === k)).filter(Boolean) as Col[];
  const prj = one('prj');
  const run = !!(one('preview') || one('tpl') || tpl);
  const result = run ? await runGrid(supabase, DESIGN_GRID, { ...designParams(choice), prj }, true) : null;
  const rows = result?.rows ?? [];
  const groupCol = DESIGN_GRID.columns.find((c) => c.key === choice.group);
  const groups = new Map<string, any[]>();
  if (groupCol) rows.forEach((r) => { const k = cellText(groupCol, r[groupCol.key]) || '—'; groups.set(k, [...(groups.get(k) ?? []), r]); });
  const sums = columns.filter((c) => c.type === 'num' && !c.key.endsWith('_pct'));

  // Template list, one filter per column.
  const flag = (v: boolean) => (v ? 'true' : 'false');
  const listed = (templates ?? []).filter((x: any) => {
    const has = (v: string, k: string) => !one(k) || v.toLocaleLowerCase().includes(one(k).toLocaleLowerCase());
    return has(x.label, 't_label') && has(who(x.created_by), 't_by') && has(who(x.updated_by), 't_upd') && (!one('t_edit') || flag(x.allow_editing) === one('t_edit')) && (!one('t_def') || flag(x.is_default) === one('t_def'));
  });
  const yesNo = (name: string) => <select name={name} defaultValue={one(name)} className="input !py-0.5 text-[11px]"><option value="">{tx('All')}</option><option value="true">{tx('Yes')}</option><option value="false">{tx('No')}</option></select>;
  const filter = (name: string) => <input name={name} defaultValue={one(name)} className="input !py-0.5 text-[11px]" />;
  const rules = [...choice.rules, ...Array(Math.max(0, 6 - choice.rules.length)).fill({ c: '', o: 'cs', v: '' })].slice(0, 6);
  const table = (list: any[]) => (
    <div className="overflow-x-auto"><table className="tbl min-w-full"><thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
      <tbody>{list.map((r) => <tr key={r.id}>{columns.map((c) => <td key={c.key} className={`whitespace-nowrap ${c.type === 'num' ? 'num' : ''}`}>{cellText(c, r[c.key]) || '—'}</td>)}</tr>)}</tbody></table></div>
  );

  return (
    <div>
      <PageHead title={tx('RFQ report designer')} back={allReports()} kicker={aboutReport('designer')}><ReportNav current="designer" /></PageHead>
      <div className="p-4 sm:p-6">
        <section className="space-y-3">
          <details className="card p-3" open={!run}>
            <summary className="kicker cursor-pointer">{tx('Ready Templates')}</summary>
            <form method="get" className="overflow-x-auto">
              <table className="tbl min-w-full">
                <thead>
                  <tr><th>{tx('Template Label')}</th><th>{tx('Created By')}</th><th>{tx('Updated By')}</th><th>{tx('Allow Editing')}</th><th>{tx('Is Default?')}</th><th /></tr>
                  <tr><th>{filter('t_label')}</th><th>{filter('t_by')}</th><th>{filter('t_upd')}</th><th>{yesNo('t_edit')}</th><th>{yesNo('t_def')}</th><th><button className="btn-ghost !py-0.5">{tx('Find')}</button></th></tr>
                </thead>
                <tbody>
                  {listed.map((x: any) => (
                    <tr key={x.id}>
                      <td>{x.label}</td><td>{who(x.created_by)}</td><td>{who(x.updated_by)}</td>
                      <td><input type="checkbox" checked={x.allow_editing} readOnly disabled /></td>
                      <td><input type="checkbox" checked={x.is_default} readOnly disabled /></td>
                      <td><Link href={`?tpl=${x.id}${prj ? `&prj=${prj}` : ''}`} className="text-gold" aria-label={tx('Apply template')} title={tx('Apply template')}>→</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!listed.length && <p className="p-2 text-sm text-muted">{tx('No saved templates.')}</p>}
            </form>
          </details>

          <form key={tpl?.id ?? 'new'} method="get" className="card space-y-3 p-3">
            <input type="hidden" name="g" value={DESIGN_KEY} />
            <input type="hidden" name="fmt" value="xlsx" />
            <label className="flex items-center gap-2"><span className="label !mb-0">{tx('Project')}</span>
              <select name="prj" defaultValue={prj} className="input !w-auto !py-1"><option value="">{tx('All projects')}</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
            <FieldPicker fields={DESIGN_GRID.columns.map((c) => [c.key, c.label])} chosen={choice.cols} placeholder={tx('Search')} />
            <details open={choice.rules.length > 0}>
              <summary className="kicker cursor-pointer">{tx('Complex Filter Screen')}</summary>
              <div className="mt-2 flex items-center gap-2 text-[13px]">{tx('Rules')}
                <select name="advop" defaultValue={choice.op} className="input !w-auto !py-0.5"><option value="and">{tx('All (AND)')}</option><option value="or">{tx('Any (OR)')}</option></select></div>
              {rules.map((r: any, i: number) => (
                <div key={i} className="mt-1 grid grid-cols-[1fr_130px_1fr] gap-1">
                  <select name={`r_c${i}`} defaultValue={r.c} className="input !py-0.5"><option value="">—</option>{DESIGN_GRID.columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
                  <select name={`r_o${i}`} defaultValue={r.o} className="input !py-0.5">{OPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <input name={`r_v${i}`} defaultValue={r.v} className="input !py-0.5" />
                </div>
              ))}
            </details>
            <details open={!!choice.group}>
              <summary className="kicker cursor-pointer">{tx('Grouping')}</summary>
              <select name="grp" defaultValue={choice.group} className="input mt-2 !w-auto !py-1"><option value="">—</option>{DESIGN_GRID.columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
            </details>
            <div className="flex gap-2">
              <button name="preview" value="1" className="btn-ghost">{tx('Report Preview')}</button>
              <button formAction={`/api/grid`} className="btn-gold">{tx('Create Report')}</button>
            </div>
          </form>

          {run && (
            <>
              {canSave && (
                <form key={`save-${tpl?.id ?? 'new'}`} action={saveTemplate} className="card flex flex-wrap items-center gap-3 p-3">
                  {choice.cols.map((c: string) => <input key={c} type="hidden" name="col" value={c} />)}
                  <input type="hidden" name="grp" value={choice.group} />
                  <input type="hidden" name="advop" value={choice.op} />
                  {choice.rules.map((r: any, i: number) => <span key={i}><input type="hidden" name={`r_c${i}`} value={r.c} /><input type="hidden" name={`r_o${i}`} value={r.o} /><input type="hidden" name={`r_v${i}`} value={r.v} /></span>)}
                  <input name="label" required defaultValue={tpl?.label ?? ''} placeholder={tx('Template Label')} className="input !w-56 !py-1" />
                  <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" name="allow_editing" defaultChecked={!!tpl?.allow_editing} />{tx('Allow Editing')}</label>
                  <label className="flex items-center gap-1 text-[13px]"><input type="checkbox" name="is_default" defaultChecked={!!tpl?.is_default} />{tx('Is Default?')}</label>
                  <button className="btn-gold !py-1">{tx('Save Template')}</button>
                  <span className="text-[11px] text-muted">{tx('The template keeps the previewed fields, filter and grouping.')}</span>
                </form>
              )}
              {tpl && <form action={deleteTemplate}><input type="hidden" name="id" value={tpl.id} /><ConfirmButton title={tx('Delete this template?')} className="text-[12px] text-danger">{tx('Delete template')}</ConfirmButton></form>}
              <div className="card space-y-3 overflow-x-auto p-2">
                <p className="px-2 text-[12px] text-muted">{tx('{n} records', { n: result!.total })} · {tx('The preview shows the first {n} rows.', { n: PREVIEW })}</p>
                {result!.error && <p className="px-2 text-danger">{result!.error}</p>}
                {groupCol ? Array.from(groups).map(([k, list]) => (
                  <div key={k}>
                    <p className="px-2 font-medium">{groupCol.label}: {k} ({list.length}){sums.map((c) => ` · ${c.label}: ${cellText(c, list.reduce((a, r) => a + Number(r[c.key] ?? 0), 0))}`).join('')}</p>
                    {table(list.slice(0, PREVIEW))}
                  </div>
                )) : table(rows.slice(0, PREVIEW))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
