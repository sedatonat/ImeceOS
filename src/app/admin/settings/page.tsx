import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { addAdminEmail, removeAdminEmail } from '../actions';
import Link from 'next/link';
import { tx } from '@/lib/tx';
import { directoryConnected } from '@/lib/tradeartery';
import { codesConnected } from '@/lib/material-code';

export default async function Settings() {
  const { supabase } = await requireAdmin();
  const { data: admins } = await supabase.from('admin_emails').select('email').order('email');
  const env = {
    service: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    resend: !!process.env.RESEND_API_KEY,
    codes: codesConnected(), firms: directoryConnected(),
    site: process.env.NEXT_PUBLIC_SITE_URL || '—',
  };
  const Row = ({ ok, title, text }: { ok: boolean | null; title: string; text: string }) => (
    <li className="flex gap-3 py-2">
      <span className={ok === null ? 'text-muted' : ok ? 'text-ok' : 'text-warn'}>{ok === null ? '○' : ok ? '●' : '▲'}</span>
      <span><span className="font-medium">{title}</span><span className="block text-[12px] text-muted">{text}</span></span>
    </li>
  );
  return (
    <div>
      <PageHead title={tx('Settings')} kicker="Admin" />
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-2">
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">{tx('Modules')}</p>
          <p className="mt-1 text-[12px] text-muted">{tx('Modules are now switched on and off per organisation.')}{' '}<Link href="/company/modules" className="text-gold hover:underline">{tx('Organisation › Modules →')}</Link></p>
        </section>
        <section className="card p-4">
          <p className="kicker">{tx('Sign-in methods')}</p>
          <ul className="mt-2 divide-y divide-border/60 text-sm">
            <Row ok title={tx('E-mail and password')} text={tx('On. Sign-up requires e-mail verification, then the account goes to admin approval.')} />
            <Row ok={null} title={tx('Sign in with Google')} text={tx('Create an OAuth client in Google Cloud and enter it in Supabase › Authentication › Sign In / Providers › Google.')} />
            <Row ok={null} title={tx('Sign in with Apple')} text={tx('Create a Services ID and key in Apple Developer and enter them in Supabase › Sign In / Providers › Apple.')} />
            <Row ok={false} title={tx('Guest access')} text={tx('Off (board decision). No page opens without an account.')} />
          </ul>
        </section>
        <section className="card p-4">
          <p className="kicker">{tx('Server settings')}</p>
          <ul className="mt-2 divide-y divide-border/60 text-sm">
            <Row ok={env.resend} title={tx('Approval e-mails (Resend)')} text={env.resend ? tx('On: approval and rejection e-mails are sent.') : tx('Off: approval still works, the user just gets no e-mail. Add RESEND_API_KEY.')} />
            <Row ok={env.service} title={tx('Server key')} text={env.service ? tx('Set.') : tx('Not set. It is only needed for e-mails, phone notices and a real e-invoice provider.')} />
            <Row ok={env.codes} title={tx('Material codes (malzemekodu.com)')} text={env.codes ? tx('On: stock codes can be requested from malzemekodu.com.') : tx('Off: no new stock code can be opened. Create a key on malzemekodu.com/gelistirici and add it as MALZEMEKODU_API_KEY.')} />
            <Row ok={env.firms} title={tx('Company list (TradeArtery)')} text={env.firms ? tx('On: a new vendor is also added to tradeartery.com.') : tx('Read only: new vendors stay in ImeceOS. Add TRADEARTERY_TOKEN to share them with tradeartery.com.')} />
            <Row ok title={tx('Site address')} text={env.site} />
          </ul>
        </section>
        <section className="card p-4 lg:col-span-2">
          <p className="kicker">{tx('Automatic admin e-mails')}</p>
          <p className="mt-1 text-[12px] text-muted">{tx('An account that signs up with one of these addresses is opened as admin without waiting for approval.')}</p>
          <ul className="mt-3 divide-y divide-border/60 text-sm">
            {(admins ?? []).map((a) => (
              <li key={a.email} className="flex items-center justify-between py-2"><span>{a.email}</span>
                <form action={removeAdminEmail}><input type="hidden" name="email" value={a.email} /><button className="text-[12px] text-danger">{tx('Remove')}</button></form></li>
            ))}
          </ul>
          <form action={addAdminEmail} className="mt-3 flex gap-2"><input name="email" placeholder={tx('sample@company.com')} className="input w-72" /><button className="btn-ghost">{tx('+ Add')}</button></form>
        </section>
      </div>
    </div>
  );
}
