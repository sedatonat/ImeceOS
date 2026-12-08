import { PageHead } from '@/components/Shell';
import { Field, Pill, Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { createOrg, renameOrg, switchOrg } from './actions';

export default async function OrgHome() {
  const { supabase, user, orgId, orgName, can, installation, orgAdmin } = await requireOrg();
  const [{ data: all }, { data: mine }] = await Promise.all([
    supabase.from('organizations').select('id, name, status').order('name'),
    supabase.from('org_members').select('org_id').eq('user_id', user.id).eq('status', 'active').eq('kind', 'member'),
  ]);
  const member = new Set((mine ?? []).map((m) => m.org_id));
  return (
    <div>
      <PageHead title="Kuruluş" kicker={orgName} status={<Pill tone={orgAdmin ? 'ok' : 'muted'}>{orgAdmin ? 'Kuruluş yöneticisi' : 'Yetkili üye'}</Pill>} />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
        <Section title="Ad">
          <form action={renameOrg} className="flex flex-wrap gap-2">
            <input name="name" defaultValue={orgName} className="input min-w-0 flex-1" disabled={!can.org} aria-label="Kuruluş adı" />
            {can.org && <button className="btn-gold">Kaydet</button>}
          </form>
        </Section>
        <Section title="Kuruluşlar" sub="Her kuruluş kendi kayıtlarını görür" pad={false}>
          <ul className="divide-y divide-border/70">
            {(all ?? []).map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                {o.id === orgId ? <Pill tone="gold">Şu an buradasınız</Pill>
                  : member.has(o.id) ? <form action={switchOrg}><input type="hidden" name="org" value={o.id} /><input type="hidden" name="to" value="/kurulus" /><button className="btn-ghost !py-1 text-[12px]">Bu kuruluşa geç</button></form>
                  : <span className="text-[12px] text-muted">üye değilsiniz</span>}
              </li>))}
          </ul>
        </Section>
        {installation && (
          <Section title="Yeni kuruluş" sub="Yalnız kurulum yöneticisi açabilir" className="lg:col-span-2">
            <form action={createOrg} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field label="Kuruluş adı" required><input name="name" required className="input" /></Field>
              <Field label="Yöneticisinin e-postası" required hint="Kayıtlı ve onaylanmış bir hesap olmalı"><input name="email" type="email" required className="input" /></Field>
              <button className="btn-gold">Kuruluş aç</button>
            </form>
          </Section>)}
      </div>
    </div>
  );
}
