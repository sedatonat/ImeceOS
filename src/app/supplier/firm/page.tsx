import { Pill } from '@/components/ui';
import { ago } from '@/lib/format';
import { tx } from '@/lib/tx';
import ConfirmButton from '@/components/ConfirmButton';
import { addPerson, changePerson, saveMe } from '../actions';
import { inside } from '../data';
import Frame from '../Frame';

type Person = { id: string; org: string; email: string; name: string | null; phone: string | null; role: 'owner' | 'member'; status: 'invited' | 'active' | 'blocked'; last_seen_at: string | null; me: boolean };

/** Who may sign in for the firm, and the own settings. */
export default async function SupplierFirm(props: { searchParams: Promise<{ as?: string }> }) {
  const { as } = await props.searchParams, { home, supabase } = await inside(as, '/supplier/firm'), me = home.me;
  const { data } = home.looking ? { data: [] } : await supabase.rpc('sp_people'), people = (data ?? []) as Person[];
  return (
    <Frame home={home} active="firm" as={as}>
      <h1 className="mb-4 text-[22px] sm:text-[25px]">{home.firms[0].name}</h1>
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-5">
          {home.firms.map((f) => { const mine = people.filter((p) => p.org === f.org), lead = f.role === 'owner' && !home.looking; return (
            <section key={f.org} className="card overflow-hidden">
              <div className="px-4 pb-2 pt-3.5"><h2 className="text-[15px]">{tx('People of your firm')}</h2><p className="text-muted">{tx('They see all RFQs of {company} and can send prices for {firm}.', { company: f.company, firm: f.name })}</p></div>
              <ul className="divide-y divide-border/70">{mine.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1 basis-52"><b className="font-medium">{p.name ?? p.email}</b>{p.me && <span className="text-muted"> ({tx('you')})</span>}<span className="block truncate text-muted">{p.email}{p.last_seen_at ? ` · ${ago(p.last_seen_at)}` : ''}</span></span>
                  <Pill tone={p.status === 'active' ? 'ok' : p.status === 'invited' ? 'warn' : 'muted'} dot={false}>{p.status === 'active' ? (p.role === 'owner' ? tx('In charge') : tx('Member')) : p.status === 'invited' ? tx('Not signed in yet') : tx('Closed')}</Pill>
                  {lead && !p.me && (
                    <form action={changePerson} className="flex gap-2"><input type="hidden" name="id" value={p.id} />
                      {p.status === 'active' && <button name="what" value={p.role === 'owner' ? 'member' : 'owner'} className="btn-ghost px-3 py-1 text-[12px]">{p.role === 'owner' ? tx('Make a member') : tx('Put in charge')}</button>}
                      {p.status === 'blocked' ? <button name="what" value="open" className="btn-ghost px-3 py-1 text-[12px]">{tx('Let in again')}</button>
                        : <ConfirmButton name="what" value="close" className="btn-ghost px-3 py-1 text-[12px]" title={tx('Close the account of {name}?', { name: p.name ?? p.email })} message={tx('The person can no longer sign in for your firm. You can let them in again.')}>{tx('Close')}</ConfirmButton>}
                    </form>)}
                </li>))}</ul>
              {lead && (
                <form action={addPerson} data-reset className="grid grid-cols-1 items-end gap-3 border-t border-border/70 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"><input type="hidden" name="org" value={f.org} />
                  <div><label className="label" htmlFor={`n-${f.org}`}>{tx('Name')}</label><input id={`n-${f.org}`} name="name" className="input" required maxLength={120} /></div>
                  <div><label className="label" htmlFor={`e-${f.org}`}>{tx('E-mail')}</label><input id={`e-${f.org}`} name="email" type="email" className="input" required /></div>
                  <button className="btn-ghost">{tx('Add a colleague')}</button>
                </form>)}
            </section>); })}
        </div>
        {me && (
          <section className="card p-4">
            <h2 className="text-[15px]">{tx('Your settings')}</h2><p className="mb-4 text-muted">{me.email}</p>
            <form action={saveMe} className="space-y-3">
              <div><label className="label" htmlFor="name">{tx('Your name')}</label><input id="name" name="name" className="input" defaultValue={me.name ?? ''} maxLength={120} autoComplete="name" /></div>
              <div><label className="label" htmlFor="phone">{tx('Phone')}</label><input id="phone" name="phone" type="tel" className="input" defaultValue={me.phone ?? ''} maxLength={40} autoComplete="tel" /></div>
              <div><label className="label" htmlFor="lang">{tx('Language of pages and e-mails')}</label><select id="lang" name="lang" className="input" defaultValue={me.lang}><option value="tr">Türkçe</option><option value="en">English</option></select></div>
              <label className="flex items-start gap-2.5 py-1"><input type="checkbox" name="mail_on" defaultChecked={me.mail_on} className="mt-1" /><span>{tx('E-mail me about messages and new price rounds')}<span className="block text-[12px] text-muted">{tx('Invitations, auctions and results always come by e-mail.')}</span></span></label>
              <button className="btn-gold w-full">{tx('Save')}</button>
            </form>
            <form action="/auth/signout?to=supplier" method="post" className="mt-3"><button className="btn-ghost w-full">{tx('Sign out')}</button></form>
          </section>)}
      </div>
    </Frame>
  );
}
