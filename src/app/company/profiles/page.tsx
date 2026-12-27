import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { addProfile, removeProfile, saveProfile } from '../actions';
import { tx, localName } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

export default async function Profiles(props: { searchParams: Promise<{ p?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, orgId, orgName, can, orgAdmin } = await requireOrg();
  const [{ data: rows }, { data: perms }, { data: modules }, { data: links }] = await Promise.all([
    supabase.from('access_profiles').select('id, name, is_system').eq('org_id', orgId).order('name'),
    supabase.from('permissions').select('key, module, name_en, name_tr').eq('retired', false).order('key'),
    supabase.from('modules').select('code, name_en, name_tr'),
    supabase.from('profile_permissions').select('profile_id, permission').eq('org_id', orgId),
  ]);
  const profiles = (rows ?? []).map((p) => (p.is_system ? { ...p, name: tx('Organisation administrator') } : p));
  const sel = (profiles ?? []).find((p) => p.id === searchParams.p) ?? (profiles ?? [])[0];
  const has = new Set((links ?? []).filter((l) => l.profile_id === sel?.id).map((l) => l.permission));
  const editable = !!sel && !sel.is_system && can.accessEdit;
  const groups = (modules ?? []).filter((m) => (perms ?? []).some((p) => p.module === m.code));
  return (
    <div>
      <PageHead title={tx('Permission profiles')} kicker={orgName} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Section title={tx('Profiles')} pad={false}>
            <ul className="divide-y divide-border/70">
              {(profiles ?? []).map((p) => (
                <li key={p.id}><Link href={`/company/profiles?p=${p.id}`} className={`block px-4 py-2.5 text-[13px] ${p.id === sel?.id ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2/60'}`}>{p.name}{p.is_system && <span className="ms-2 chip">{tx('fixed')}</span>}</Link></li>))}
            </ul>
          </Section>
          {can.accessEdit && (
            <form action={addProfile} className="flex gap-2">
              <input name="name" required placeholder={tx('New profile name')} className="input min-w-0 flex-1" />
              <button className="btn-ghost">{tx('Add')}</button>
            </form>)}
        </div>
        {sel && (
          <div className="space-y-3">
            <form action={saveProfile}>
              <input type="hidden" name="id" value={sel.id} />
              <Section title={sel.name} sub={sel.is_system ? tx('Fixed profile: cannot be changed') : tx('Ticked actions are open to everyone with this profile')} action={editable ? <button className="btn-gold">{tx('Save')}</button> : undefined}>
                {groups.map((m) => (
                  <fieldset key={m.code} className="mb-4 last:mb-0">
                    <legend className="label">{localName(m)}</legend>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {(perms ?? []).filter((p) => p.module === m.code).map((p) => (
                        <label key={p.key} className="flex items-start gap-2 text-[13px]">
                          <input key={`${sel.id}:${p.key}`} type="checkbox" name="perm" value={p.key} defaultChecked={has.has(p.key)} disabled={!editable || (m.code === 'core' && !orgAdmin)} className="mt-0.5" />
                          {m.code === 'core' && !orgAdmin && has.has(p.key) && <input type="hidden" name="perm" value={p.key} />}
                          <span>{localName(p)}<span className="block font-mono text-[10px] text-muted">{p.key}</span></span>
                        </label>))}
                    </div>
                  </fieldset>))}
              </Section>
            </form>
            {editable && <form action={removeProfile}><input type="hidden" name="id" value={sel.id} /><DeleteButton what={sel.name} className="btn-danger" message={tx('Those who hold it lose its rights. This cannot be undone.')}>{tx('Delete this profile')}</DeleteButton></form>}
            <p className="text-[12px] text-muted">{tx('“Create / change / delete / approve” permissions are enforced in the database. The old role rules (Admin › Permissions) also still apply: both must allow.')}</p>
          </div>)}
      </div>
    </div>
  );
}
