import { PageHead } from '@/components/Shell';
import { Field, Pill, Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { createOrg, renameOrg, switchOrg } from './actions';
import { tx } from '@/lib/tx';

export default async function OrgHome() {
  const { supabase, user, orgId, orgName, can, installation, orgAdmin } = await requireOrg();
  const [{ data: all }, { data: mine }] = await Promise.all([
    supabase.from('organizations').select('id, name, status').order('name'),
    supabase.from('org_members').select('org_id').eq('user_id', user.id).eq('status', 'active').eq('kind', 'member'),
  ]);
  const member = new Set((mine ?? []).map((m) => m.org_id));
  return (
    <div>
      <PageHead title={tx('Organisation')} kicker={orgName} status={<Pill tone={orgAdmin ? 'ok' : 'muted'}>{orgAdmin ? tx('Organisation administrator') : tx('Authorised member')}</Pill>} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
        <Section title={tx('Name')}>
          <form action={renameOrg} className="flex flex-wrap gap-2">
            <input name="name" defaultValue={orgName} className="input min-w-0 flex-1" disabled={!can.org} aria-label={tx('Organisation name')} />
            {can.org && <button className="btn-gold">{tx('Save')}</button>}
          </form>
        </Section>
        <Section title={tx('Organisations')} sub={tx('Each organisation sees its own records')} pad={false}>
          <ul className="divide-y divide-border/70">
            {(all ?? []).map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                {o.id === orgId ? <Pill tone="gold">{tx('You are here')}</Pill>
                  : member.has(o.id) ? <form action={switchOrg}><input type="hidden" name="org" value={o.id} /><input type="hidden" name="to" value="/company" /><button className="btn-ghost !py-1 text-[12px]">{tx('Switch to this organisation')}</button></form>
                  : <span className="text-[12px] text-muted">{tx('you are not a member')}</span>}
              </li>))}
          </ul>
        </Section>
        {installation && (
          <Section title={tx('New organisation')} sub={tx('Only the installation administrator can open one')} className="lg:col-span-2">
            <form action={createOrg} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field label={tx('Organisation name')} required><input name="name" required className="input" /></Field>
              <Field label={tx('Administrator\'s e-mail')} required hint={tx('Must be a registered and approved account')}><input name="email" type="email" required className="input" /></Field>
              <button className="btn-gold">{tx('Open organisation')}</button>
            </form>
          </Section>)}
      </div>
    </div>
  );
}
