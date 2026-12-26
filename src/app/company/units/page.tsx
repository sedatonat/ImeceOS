import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, Select } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { addUnit, removeUnit, saveUnit } from '../actions';
import { KINDS, tree } from '../tree';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

export default async function Units() {
  const { supabase, orgId, orgName, can } = await requireOrg();
  const { data } = await supabase.from('org_units').select('id, parent_id, kind, name, sees_group').eq('org_id', orgId);
  const units = tree(data ?? []);
  const group = new Set((data ?? []).filter((u) => u.sees_group).map((u) => u.id));
  const parents = (self?: string) => [<option key="" value="">{tx('— Top level —')}</option>, ...units.filter((u) => u.id !== self).map((u) => <option key={u.id} value={u.id}>{u.path}</option>)];
  const kinds = Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>);
  return (
    <div>
      <PageHead title={tx('Unit tree')} kicker={orgName} />
      <div className="space-y-4 p-4 sm:p-6">
        {can.units && (
          <Section title={tx('Add unit')}>
            <form action={addUnit} className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
              <Field label={tx('Name')} required><input name="name" required className="input" /></Field>
              <Field label={tx('Type')}><select name="kind" className="input" defaultValue="department">{kinds}</select></Field>
              <Field label={tx('Parent unit')}><select name="parent_id" className="input">{parents()}</select></Field>
              <button className="btn-gold">{tx('Add')}</button>
            </form>
          </Section>)}
        <Section title={tx('Tree')} pad={false}>
          {!units.length && <Empty title={tx('No units yet')} text={tx('You can set up companies, branches, departments, sites and warehouses to any depth.')} />}
          <ul className="divide-y divide-border/70">
            {units.map((u) => (
              <li key={u.id} className="px-4 py-2 text-[13px]" style={{ paddingInlineStart: 16 + u.depth * 22 }}>
                <details>
                  <summary className="cursor-pointer"><span className="font-medium">{u.name}</span> <span className="text-[11px] text-muted">{KINDS[u.kind]}</span></summary>
                  {can.units && (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <form action={saveUnit} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={u.id} />
                        <input name="name" defaultValue={u.name} className="input w-56" aria-label={tx('Name')} />
                        <Select name="kind" defaultValue={u.kind} className="input w-40" aria-label={tx('Type')}>{kinds}</Select>
                        <Select name="parent_id" defaultValue={u.parent_id ?? ''} className="input w-56" aria-label={tx('Parent unit')}>{parents(u.id)}</Select>
                        <label className="flex items-center gap-1.5 pb-2 text-[12px]"><input type="checkbox" name="sees_group" defaultChecked={group.has(u.id)} /> {tx('Sees the task spaces of all group companies')}</label>
                        <button className="btn-ghost">{tx('Save')}</button>
                      </form>
                      <form action={removeUnit}><input type="hidden" name="id" value={u.id} /><DeleteButton what={u.name} message={tx('Its message channel is deleted with it. This cannot be undone.')} className="btn-danger">{tx('Delete')}</DeleteButton></form>
                    </div>)}
                </details>
              </li>))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
