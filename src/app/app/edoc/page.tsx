import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { Empty, Field, MoreFields, Props, Section, SidePanel, StatusPill, StatusTabs, Timeline } from '@/components/ui';
import { dbMessage } from '@/lib/db-message';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime, fmtMoney, amountInput } from '@/lib/format';
import { PROVIDERS } from '@/lib/edoc/providers';
import { WITHHOLDING_CODES } from '@/lib/edoc/sources';
import { cancelDoc, deleteDraft, draftFromBilling, draftFromShipment, draftManual, processNow, refreshDoc, saveSettings, sendDoc } from './actions';
import DeleteButton from '@/components/DeleteButton';

const ST: Record<string, string> = L({ draft: 'Draft', queued: 'Queued', sent: 'Sent', accepted: 'Accepted', rejected: 'Rejected', cancelled: 'Cancelled' });
const KIND: Record<string, string> = L({ efatura: 'e-Invoice', earsiv: 'e-Archive', eirsaliye: 'e-Despatch' });
const EV: Record<string, string> = L({ number: 'Number given', request: 'Asked for', sent: 'Sent', status: 'Answer', cancel: 'Cancelled', answer: 'Answer', error: 'Failed' });
const TABS = L([['giden', 'Outgoing documents'], ['gelen', 'Incoming invoices'], ['ayar', 'Settings']] as const);

type SP = { sekme?: string; durum?: string; q?: string; id?: string; yeni?: string };

/** Receiver fields: tax no. / national ID, title, tax office, address. First and last name for a national ID. */
function Receiver({ name }: { name?: string }) {
  return (
    <>
      <Field label={tx('Receiver tax no. / national ID')} required><input data-code name="c_id" required inputMode="numeric" className="input" /></Field>
      <Field label={tx('Receiver title')} required={false}><input name="c_name" defaultValue={name} className="input" /></Field>
      <MoreFields title={tx('Receiver details')} what={tx('tax office, address; first and last name for a person')}>
      <Field label={tx('Tax office')}><input name="c_tax_office" className="input" /></Field>
      <Field label={tx('Province')}><input name="c_city" className="input" /></Field>
      <Field label={tx('District')}><input name="c_district" className="input" /></Field>
      <Field label={tx('Address')}><input name="c_street" className="input" /></Field>
      <Field label={tx('First name (if national ID)')}><input name="c_first_name" className="input" /></Field>
      <Field label={tx('Last name (if national ID)')}><input name="c_family_name" className="input" /></Field>
      </MoreFields>
    </>
  );
}

export default async function Edoc(props: { searchParams: Promise<SP> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const has = async (k: string) => !!(await supabase.rpc('has_perm', { p_org: org, p_key: k })).data;
  const sekme = searchParams.sekme ?? 'giden';
  if (sekme === 'gelen') redirect('/app/edoc/incoming');
  const [canView, canPrepare, canSend, canSettings] = await Promise.all(
    ['edoc.documents.view', 'edoc.documents.prepare', 'edoc.documents.send', 'edoc.settings.manage'].map(has));

  if (!canView && !canSettings) {
    return (
      <div>
        <PageHead title={tx('E-document')} kicker={tx('e-Invoice · e-Archive · e-Despatch')} />
        <div className="p-6"><Empty title={tx('You are not allowed to view e-documents')} text={tx('An organisation admin or finance approval profile is required.')} /></div>
      </div>
    );
  }

  const [{ data: docs }, { data: settings }, { data: outbox }] = await Promise.all([
    supabase.from('edoc_documents').select('id, kind, scenario, type_code, status, number, ettn, issue_date, currency, receiver_vkn, receiver_name, payable_amount, source_type, answer_note, created_at').order('created_at', { ascending: false }).limit(500),
    supabase.from('edoc_settings').select('*').eq('org_id', org).maybeSingle(),
    supabase.from('edoc_outbox').select('document_id, op, state, attempts, last_error, next_at').in('state', ['pending', 'working', 'dead']).limit(500),
  ]);
  const durum = searchParams.durum ?? 'hepsi';
  const q = (searchParams.q ?? '').toLocaleLowerCase('tr-TR');
  const list = (docs ?? []).filter((d) => (durum === 'hepsi' || d.status === durum) && (!q || `${d.number ?? ''} ${d.receiver_name} ${d.receiver_vkn}`.toLocaleLowerCase('tr-TR').includes(q)));
  const count = (s: string) => (docs ?? []).filter((d) => d.status === s).length;
  const pending = (id: string) => (outbox ?? []).find((o) => o.document_id === id);
  const sel = searchParams.id ? (docs ?? []).find((d) => d.id === searchParams.id) : undefined;
  const [{ data: events }, { data: billings }, { data: shipments }] = await Promise.all([
    sel ? supabase.from('edoc_events').select('kind, detail, created_at').eq('document_id', sel.id).order('created_at') : Promise.resolve({ data: [] as any[] }),
    searchParams.yeni === 'hakedis' ? supabase.from('fin_client_billings').select('id, period_no, period_end, status, fin_prime_contracts(number, title, client_name, vat_wh_enabled)').in('status', ['certified', 'paid']).order('period_end', { ascending: false }).limit(100) : Promise.resolve({ data: [] as any[] }),
    searchParams.yeni === 'sevkiyat' ? supabase.from('shipments').select('id, scn, description').order('created_at', { ascending: false }).limit(100) : Promise.resolve({ data: [] as any[] }),
  ]);
  const href = (p: Partial<SP>) => `/app/edoc?${new URLSearchParams(Object.entries({ sekme, durum: searchParams.durum, q: searchParams.q, ...p }).filter(([, v]) => v) as [string, string][])}`;
  const testBand = !settings || settings.provider === 'mock' || settings.test_mode;

  return (
    <div>
      <PageHead title={tx('E-document')} kicker={tx('e-Invoice · e-Archive · e-Despatch · UBL-TR 1.2')}>
        {canPrepare && <Link href={href({ yeni: 'hakedis' })} scroll={false} className="btn-gold">{tx('Invoice from progress payment')}</Link>}
        {canPrepare && <Link href={href({ yeni: 'elle' })} scroll={false} className="btn-ghost">{tx('Manual invoice')}</Link>}
        {canPrepare && <Link href={href({ yeni: 'sevkiyat' })} scroll={false} className="btn-ghost">{tx('Despatch note')}</Link>}
      </PageHead>
      {testBand && <p className="border-b border-warn px-4 py-1.5 text-[12px] text-warn">{tx('Trial mode: documents are not sent to the Revenue Administration. For real sending choose an integrator in the Settings tab (src/lib/edoc/providers/README.md).')}</p>}
      <div className="space-y-4 p-4 sm:p-6">
        <nav className="flex gap-1 border-b border-border text-[13px]" aria-label={tx('E-document tabs')}>
          {TABS.map(([k, l]) => <Link key={k} href={k === 'gelen' ? '/app/edoc/incoming' : `/app/edoc?sekme=${k}`} className={`-mb-px border-b-2 px-3 py-2 ${sekme === k ? 'border-gold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}
        </nav>

        {sekme === 'giden' && (
          <>
            <StatusTabs cur={durum} href={(k) => href({ durum: k })} tabs={[
              { k: 'hepsi', l: tx('All documents') }, { k: 'draft', l: tx('Draft'), n: count('draft') }, { k: 'queued', l: tx('Queued'), n: count('queued'), tone: 'warn' },
              { k: 'sent', l: tx('Sent'), n: count('sent'), tone: 'info' }, { k: 'accepted', l: tx('Accepted'), tone: 'ok' }, { k: 'rejected', l: tx('Rejected'), n: count('rejected'), tone: 'danger' }, { k: 'cancelled', l: tx('Cancelled') }]} />
            <div className="flex flex-wrap items-center gap-2">
              <form className="flex gap-2"><input type="hidden" name="sekme" value="giden" /><input name="q" defaultValue={searchParams.q} placeholder={tx('Search number, receiver, tax no.')} className="input max-w-xs" /><button className="btn-ghost">{tx('Search')}</button></form>
              <form action={processNow} className="ml-auto"><button className="btn-ghost text-[12px]">{tx('Process queue now')}</button></form>
            </div>
            <div className="card overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{tx('Number')}</th><th>{tx('Type')}</th><th>{tx('Receiver')}</th><th>{tx('Date')}</th><th className="num">{tx('Payable')}</th><th>{tx('Status')}</th><th /></tr></thead>
                <tbody>{list.map((d) => {
                  const o = pending(d.id);
                  return (
                    <tr key={d.id}>
                      <td className="code"><Link href={href({ id: d.id })} scroll={false} className="text-gold hover:underline">{d.number ?? tx('unnumbered draft')}</Link></td>
                      <td>{KIND[d.kind]}{d.kind === 'efatura' ? ` · ${d.scenario === 'TICARI' ? tx('Commercial') : tx('Basic')}` : ''}{d.type_code !== 'SATIS' && d.type_code !== 'SEVK' ? ` · ${d.type_code}` : ''}</td>
                      <td>{d.receiver_name}<span className="block text-[11px] text-muted">{d.receiver_vkn}</span></td>
                      <td>{fmtDate(d.issue_date)}</td>
                      <td className="num">{d.payable_amount != null ? `${fmtMoney(d.payable_amount)} ${d.currency}` : '—'}</td>
                      <td><StatusPill s={d.status} label={ST[d.status]} />{o?.state === 'dead' && <span className="block text-[11px] text-danger">{tx('Could not send:')} {dbMessage(o.last_error ?? '')}</span>}{o && o.state !== 'dead' && o.attempts > 0 && <span className="block text-[11px] text-warn">{tx('attempt {n}', { n: o.attempts })} · {o.last_error}</span>}</td>
                      <td>
                        <div className="flex justify-end gap-2">
                          {d.status === 'draft' && canSend && <form action={sendDoc}><input type="hidden" name="id" value={d.id} /><button className="btn-gold !py-1 text-[12px]">{tx('Send')}</button></form>}
                          {d.status === 'queued' && canSend && o?.state === 'dead' && <form action={sendDoc}><input type="hidden" name="id" value={d.id} /><button className="btn-ghost !py-1 text-[12px]">{tx('Retry')}</button></form>}
                          {['queued', 'sent'].includes(d.status) && <form action={refreshDoc}><input type="hidden" name="id" value={d.id} /><button className="btn-ghost !py-1 text-[12px]">{tx('Refresh status')}</button></form>}
                          {d.number && <a href={`/app/edoc/xml/${d.id}`} className="btn-ghost !py-1 text-[12px]">XML</a>}
                        </div>
                      </td>
                    </tr>);
                })}</tbody>
              </table>
              {!list.length && <Empty compact title={tx('No e-documents')} text={canPrepare ? tx('Create an invoice draft from an approved progress payment or manually.') : undefined} />}
            </div>
          </>
        )}

        {sekme === 'ayar' && (
          <Section title={tx('Provider and company details')} sub={tx('Keys and passwords are not stored here: only the prefix of the server environment variables is entered.')}>
            <form action={saveSettings} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={tx('Provider')}><select name="provider" defaultValue={settings?.provider ?? 'mock'} className="input" disabled={!canSettings}>{PROVIDERS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}</select></Field>
              <Field label={tx('Environment variable prefix')} hint={tx('e.g. EDOC_COMPANY → EDOC_COMPANY_USERNAME, _PASSWORD, _URL, _ORG_ID')}><input name="env_prefix" defaultValue={settings?.env_prefix ?? ''} placeholder="EDOC_COMPANY" className="input" disabled={!canSettings} /></Field>
              <Field label={tx('Test mode')}><label className="flex items-center gap-2 py-2 text-[13px]"><input type="checkbox" name="test_mode" defaultChecked={settings?.test_mode ?? true} disabled={!canSettings} /> {tx('Use the integrator\'s test environment')}</label></Field>
              <Field label={tx('Company tax no.')} required><input data-code name="sender_vkn" defaultValue={settings?.sender_vkn ?? ''} inputMode="numeric" className="input" disabled={!canSettings} /></Field>
              <Field label={tx('Company title')} required><input name="sender_name" defaultValue={settings?.sender_name ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('Tax office')} required><input name="tax_office" defaultValue={settings?.tax_office ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('Address')}><input name="street" defaultValue={settings?.street ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('District')}><input name="district" defaultValue={settings?.district ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('Province')}><input name="city" defaultValue={settings?.city ?? ''} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('e-Invoice series prefix')} hint={tx('3 letters/digits')}><input name="invoice_prefix" defaultValue={settings?.invoice_prefix ?? 'IME'} maxLength={3} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('e-Archive series prefix')}><input name="archive_prefix" defaultValue={settings?.archive_prefix ?? 'IMA'} maxLength={3} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('e-Despatch series prefix')}><input name="despatch_prefix" defaultValue={settings?.despatch_prefix ?? 'IMI'} maxLength={3} className="input" disabled={!canSettings} /></Field>
              <Field label={tx('Responsible person')} hint={tx('Person who follows regulation changes')}><input name="responsible" defaultValue={settings?.responsible ?? ''} className="input" disabled={!canSettings} /></Field>
              {canSettings && <button className="btn-gold sm:col-span-2 lg:col-span-3">{tx('Save')}</button>}
            </form>
          </Section>
        )}
      </div>

      {sel && (
        <SidePanel title={sel.number ?? tx('Draft e-document')} sub={`${KIND[sel.kind]} · ${ST[sel.status]}`} close={href({})}>
          <Props rows={[
            ['ETTN', <span key="e" className="code">{sel.ettn}</span>], [tx('Receiver'), `${sel.receiver_name} (${sel.receiver_vkn})`], [tx('Date'), fmtDate(sel.issue_date)],
            [tx('Scenario / type'), `${sel.kind === 'earsiv' ? 'EARSIVFATURA' : sel.kind === 'eirsaliye' ? 'TEMELIRSALIYE' : sel.scenario + 'FATURA'} · ${sel.type_code}`],
            [tx('Payable'), sel.payable_amount != null ? `${fmtMoney(sel.payable_amount)} ${sel.currency}` : tx('Calculated when sent')],
            [tx('Source'), sel.source_type === 'client_billing' ? tx('Client progress payment') : sel.source_type === 'shipment' ? tx('Shipment') : sel.source_type === 'sales_invoice' ? tx('Sales invoice') : tx('Manual')],
            [tx('Provider note'), sel.answer_note ? dbMessage(sel.answer_note) : '—'],
          ]} />
          <p className="mt-4 text-[14px] font-semibold">{tx('Activity log')}</p>
          <Timeline items={(events ?? []).map((e: any) => ({ when: fmtDateTime(e.created_at), text: `${EV[e.kind] ?? e.kind}${e.detail ? ': ' + (e.detail === 'send' ? tx('to be sent') : e.detail === 'status' ? tx('its status') : dbMessage(e.detail.replace(/^cancel: /, ''))) : ''}`, tone: e.kind === 'error' ? 'danger' : undefined }))} />
          <div className="mt-4 flex flex-wrap gap-2">
            {sel.status === 'draft' && canPrepare && !sel.number && <form action={deleteDraft}><input type="hidden" name="id" value={sel.id} /><DeleteButton what={`${KIND[sel.kind]} · ${sel.receiver_name}`} className="btn-danger" whole>{tx('Delete draft')}</DeleteButton></form>}
            {['sent', 'accepted'].includes(sel.status) && canSend && (
              <form action={cancelDoc} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={sel.id} />
                <input name="reason" required placeholder={tx('Cancellation / objection reason')} className="input" />
                <button className="btn-danger">{tx('Cancel document')}</button></form>)}
          </div>
        </SidePanel>
      )}

      {searchParams.yeni === 'hakedis' && (
        <SidePanel title={tx('e-Invoice draft from progress payment')} sub={tx('Progress payment certified by the client · if the receiver is not an e-invoice user an e-archive invoice is issued')} close={href({})}>
          <form action={draftFromBilling} className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('Progress payment')} wide required><select name="billing_id" required className="input">{(billings ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.fin_prime_contracts?.number} · {tx('Progress payment {n}', { n: b.period_no })} · {fmtDate(b.period_end)} · {b.fin_prime_contracts?.client_name ?? ''}</option>)}</select></Field>
            <Receiver name={(billings ?? [])[0]?.fin_prime_contracts?.client_name ?? ''} />
            <Field label={tx('Scenario')}><select name="scenario" className="input" defaultValue="TICARI"><option value="TICARI">{tx('Commercial (receiver accepts/rejects)')}</option><option value="TEMEL">{tx('Basic')}</option></select></Field>
            <Field label={tx('VAT withholding')}><select name="wh_code" className="input" defaultValue=""><option value="">{tx('Per contract setting')}</option>{WITHHOLDING_CODES.map((w) => <option key={w.code} value={w.code}>{w.code} · {w.label}</option>)}</select></Field>
            <Field label={tx('Exchange rate (foreign currency contract)')} hint={tx('CBRT FX buying rate')}><input name="fx_rate" inputMode="decimal" className="input" /></Field>
            {!billings?.length && <p className="text-[13px] text-muted sm:col-span-2">{tx('No certified progress payments.')}</p>}
            <button className="btn-gold sm:col-span-2" disabled={!billings?.length}>{tx('Create draft')}</button>
          </form>
        </SidePanel>
      )}

      {searchParams.yeni === 'elle' && (
        <SidePanel title={tx('Manual invoice draft')} sub={tx('Single-line sales invoice')} close={href({})}>
          <form action={draftManual} className="grid gap-3 sm:grid-cols-2">
            <Receiver />
            <Field label={tx('Goods / service')} wide required><input name="item" required className="input" /></Field>
            <Field label={tx('Line quantity')}><input name="qty" defaultValue={amountInput(1)} inputMode="decimal" className="input" /></Field>
            <Field label={tx('Unit')}><select name="unit" className="input"><option value="C62">{tx('Piece')}</option><option value="MTR">{tx('Metre')}</option><option value="MTK">m²</option><option value="MTQ">m³</option><option value="KGM">kg</option><option value="TNE">{tx('Tonne')}</option><option value="HUR">{tx('Hour')}</option><option value="DAY">{tx('Day')}</option></select></Field>
            <Field label={tx('Unit price')} required><input name="price" required inputMode="decimal" className="input" /></Field>
            <Field label={tx('Currency')}><select name="currency" className="input"><option>TRY</option><option>USD</option><option>EUR</option></select></Field>
            <Field label={tx('VAT %')}><select name="vat" className="input" defaultValue="20"><option>20</option><option>10</option><option>1</option><option>0</option></select></Field>
            <MoreFields title={tx('Tax and scenario')} what={tx('exchange rate, exemption, withholding, scenario, note')}>
            <Field label={tx('Exchange rate (if foreign currency)')}><input name="fx_rate" inputMode="decimal" className="input" /></Field>
            <Field label={tx('Exemption code (VAT 0)')}><input name="exemption" placeholder={tx('e.g. 301')} className="input" /></Field>
            <Field label={tx('Exemption description')}><input name="exemption_reason" className="input" /></Field>
            <Field label={tx('Withholding code')}><select name="wh_code" className="input" defaultValue=""><option value="">{tx('None')}</option>{WITHHOLDING_CODES.map((w) => <option key={w.code} value={w.code}>{w.code} · {w.label}</option>)}</select></Field>
            <Field label={tx('Withholding rate %')} hint={tx('4/10 → 40')}><input name="wh_rate" defaultValue="40" inputMode="numeric" className="input" /></Field>
            <Field label={tx('Scenario')}><select name="scenario" className="input"><option value="TEMEL">{tx('Basic')}</option><option value="TICARI">{tx('Commercial')}</option></select></Field>
            <Field label={tx('Note')} wide><input name="note" className="input" /></Field>
            </MoreFields>
            <button className="btn-gold sm:col-span-2">{tx('Create draft')}</button>
          </form>
        </SidePanel>
      )}

      {searchParams.yeni === 'sevkiyat' && (
        <SidePanel title={tx('e-Despatch draft from shipment')} close={href({})}>
          <form action={draftFromShipment} className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('Shipment')} wide required><select name="shipment_id" required className="input">{(shipments ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.scn ?? '—'} · {s.description}</option>)}</select></Field>
            <Receiver />
            <Field label={tx('Vehicle plate')} required><input name="plate" required placeholder="34ABC123" className="input" /></Field>
            <Field label={tx('Driver national ID')}><input data-code name="driver_tckn" inputMode="numeric" className="input" /></Field>
            <Field label={tx('Driver first name')}><input name="driver_first" className="input" /></Field>
            <Field label={tx('Driver last name')}><input name="driver_last" className="input" /></Field>
            <button className="btn-gold sm:col-span-2" disabled={!shipments?.length}>{tx('Create draft')}</button>
          </form>
        </SidePanel>
      )}
    </div>
  );
}
