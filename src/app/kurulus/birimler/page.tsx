import { PageHead } from '@/components/Shell';
import { Empty, Field, Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { addUnit, removeUnit, saveUnit } from '../actions';
import { KINDS, tree } from '../tree';

export default async function Units() {
  const { supabase, orgId, orgName, can } = await requireOrg();
  const { data } = await supabase.from('org_units').select('id, parent_id, kind, name').eq('org_id', orgId);
  const units = tree(data ?? []);
  const parents = (self?: string) => [<option key="" value="">— En üst —</option>, ...units.filter((u) => u.id !== self).map((u) => <option key={u.id} value={u.id}>{u.path}</option>)];
  const kinds = Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>);
  return (
    <div>
      <PageHead title="Birim ağacı" kicker={orgName} />
      <div className="space-y-4 p-4 sm:p-6">
        {can.units && (
          <Section title="Birim ekle">
            <form action={addUnit} className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
              <Field label="Ad" required><input name="name" required className="input" /></Field>
              <Field label="Tür"><select name="kind" className="input" defaultValue="department">{kinds}</select></Field>
              <Field label="Bağlı olduğu birim"><select name="parent_id" className="input">{parents()}</select></Field>
              <button className="btn-gold">Ekle</button>
            </form>
          </Section>)}
        <Section title="Ağaç" pad={false}>
          {!units.length && <Empty title="Henüz birim yok" text="Şirket, şube, departman, şantiye ve ambarları istediğiniz derinlikte kurabilirsiniz." />}
          <ul className="divide-y divide-border/70">
            {units.map((u) => (
              <li key={u.id} className="px-4 py-2 text-[13px]" style={{ paddingInlineStart: 16 + u.depth * 22 }}>
                <details>
                  <summary className="cursor-pointer"><span className="font-medium">{u.name}</span> <span className="text-[11px] text-muted">{KINDS[u.kind]}</span></summary>
                  {can.units && (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <form action={saveUnit} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={u.id} />
                        <input name="name" defaultValue={u.name} className="input w-56" aria-label="Ad" />
                        <select name="kind" defaultValue={u.kind} className="input w-40" aria-label="Tür">{kinds}</select>
                        <select name="parent_id" defaultValue={u.parent_id ?? ''} className="input w-56" aria-label="Bağlı olduğu birim">{parents(u.id)}</select>
                        <button className="btn-ghost">Kaydet</button>
                      </form>
                      <form action={removeUnit}><input type="hidden" name="id" value={u.id} /><button className="btn-danger">Sil</button></form>
                    </div>)}
                </details>
              </li>))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
