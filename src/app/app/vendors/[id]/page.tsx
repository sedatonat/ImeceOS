import { sevLabel, stageLabel } from '@/lib/ncr';
import { formStamp, STAMP } from '@/lib/stale';
import { RFQ_STATUS, PO_STATUS, BIDDING, TECH_RESULT } from '@/lib/grids';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusPill, StatusMark, Pill, MoreFields, Select } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtMoney, fmtDate } from '@/lib/format';
import { VTYPE, VSTATUS, PASSIVE_REASONS, taxCheck, vendorBlockReason, blockText } from '@/lib/vendors';
import { VendorDocuments, Prequalification } from './Compliance';
import { saveVendor, changeVendorStatus } from '../actions';
import { SOURCE, directoryConnected, firmPage, readDirectory } from '@/lib/tradeartery';
import FirmSearch from './FirmSearch';
import Reminders from '@/components/Reminders';
import Bidding from './Bidding';
import Performance from './Performance';
import { tx, uiLocale, L } from '@/lib/tx';
import { todayIst } from '@/lib/day';
const INV_ST: Record<string, string> = L({ received: 'Received', matched: 'Matched', exception: 'Exception', approved: 'Approved', paid: 'Paid' });

const NEWEST = 8; // rows of a list before the rest is asked for

export default async function Vendor(props: { params: Promise<{ id: string }>; searchParams: Promise<{ all?: string; name?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user } = await requireActive();
  const isNew = params.id === 'new' || params.id === 'yeni'; // the second one stands in old links
  const { data: v } = isNew ? { data: null as any } : await supabase.from('vendors').select('*').eq('id', params.id).maybeSingle();
  if (!isNew && !v) notFound();
  const [{ data: pos }, { data: rv }, { data: rt }, { data: inv }, { data: ncr }, { data: target }] = isNew ? [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: null }] as any[] : await Promise.all([
    supabase.from('v_po').select('id, number, title, status, gross_total, currency, created_at, bidding_type').eq('vendor_id', v.id).order('created_at', { ascending: false }),
    supabase.from('rfq_vendors_r').select('rfq_id, status, quote_total, currency, tech_result, invited_at, passive_at, rfq(number, title, status)').eq('vendor_id', v.id).order('invited_at', { ascending: false, nullsFirst: false }),
    supabase.from('vendor_ratings').select('score, comment, created_at').eq('vendor_id', v.id).order('created_at', { ascending: false }),
    supabase.from('invoices').select('id, invoice_no, invoice_date, status, net_amount, currency').eq('vendor_id', v.id).order('invoice_date', { ascending: false }).limit(20),
    supabase.from('ncr').select('number, title, status, severity').eq('vendor_id', v.id),
    v?.merged_into ? supabase.from('vendors').select('id, name').eq('id', v.merged_into).single() : Promise.resolve({ data: null }),
  ]);
  const cut = <T,>(rows: T[] | null, list: string) => (searchParams.all === list ? rows ?? [] : (rows ?? []).slice(0, NEWEST));
  const more = (rows: unknown[] | null, list: string) => (rows?.length ?? 0) > NEWEST && <p className="pt-2 text-[12px]"><Link href={searchParams.all === list ? '?' : `?all=${list}`} scroll={false} className="text-gold">{searchParams.all === list ? tx('Show only the newest') : tx('Show all {n}', { n: rows!.length })}</Link></p>;
  const { data: pr } = isNew ? { data: [] as any[] } : await supabase.from('po').select('rfq_id').eq('vendor_id', v.id).not('rfq_id', 'is', null);
  const won = new Set((pr ?? []).map((p: any) => p.rfq_id));
  const quoted = (rv ?? []).filter((x: any) => x.quote_total !== null || x.status === 'quoted');
  const st = VSTATUS.find((x) => x[0] === v?.status);
  const tw = v ? taxCheck(v.country, v.tax_no) : null;
  const today = todayIst();
  // W3-01: unusable vendors (status or expired approval) cannot be invited or ordered from (0092).
  const block = v ? blockText(vendorBlockReason(v, today)) : null;
  const { data: org } = isNew ? { data: null } : await supabase.rpc('current_org');
  const { data: canBlock } = org ? await supabase.rpc('has_perm', { p_org: org, p_key: 'procurement.vendors.block' }) : { data: false };
  const shared = isNew && directoryConnected();
  const dir = isNew ? await readDirectory().catch(() => null) : null;
  const typed = isNew ? { name: searchParams.name } as Record<string, any> : v;
  const F = ({ n, l, half = true, ...p }: any) => <label className={`block text-[11px] text-muted ${half ? '' : 'sm:col-span-2'}`}>{l}{p.type === 'date' ? <DateField name={n} defaultValue={typed?.[n] ?? ''} className="input mt-1" /> : <input name={n} defaultValue={typed?.[n] ?? ''} className="input mt-1" {...p} />}</label>;
  return (
    <div>
      <PageHead back={{ href: '/app/vendors', label: tx('Vendors') }} status={!isNew && st ? <StatusMark s={v.status} label={st[1]} /> : undefined} title={isNew ? tx('New vendor') : v.name} kicker={isNew ? tx('Duplicates are checked before saving (tax no., similar name, Cyrillic–Latin)') : `${VTYPE.find((x) => x[0] === v.vendor_type)?.[1] ?? v.vendor_type}${st ? ` · ${st[1]}` : ''}${v.status_reason ? ` · ${v.status_reason}` : ''}${v.status_date ? ` · ${fmtDate(v.status_date)}` : ''}`}>
      </PageHead>
      {!isNew && block && <div className="mx-4 mt-4 sm:mx-6"><Pill tone="danger">{tx('Vendor cannot be used: {a}', { a: block })}</Pill></div>}
      {target && <div className="mx-4 mt-4 sm:mx-6 rounded-lg border border-warn/40 p-3 text-sm text-warn">{tx('This record was merged')}{' '}<Link href={`/app/vendors/${target.id}`} className="underline">{target.name}</Link>{' '}{tx('; new transactions are on that record.')}</div>}
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          {isNew && <FirmSearch dir={dir} name={searchParams.name ?? ''} shared={shared} />}
          {(!isNew || !dir || searchParams.name) && <form action={saveVendor} className="card grid gap-3 p-4 sm:grid-cols-4">
            {!isNew && <input type="hidden" name="id" value={v.id} />}
            {!isNew && <input type="hidden" name="_stamp" value={await formStamp(supabase, 'vendors', v.id, STAMP.vendors)} />}
            <F n="name" l={tx('Legal name *')} half={false} required />
            <label className="block text-[11px] text-muted">{tx('Item type')}<select name="vendor_type" defaultValue={v?.vendor_type ?? 'supplier'} className="input mt-1">{VTYPE.map(([k, l, d]) => <option key={k} value={k} title={d}>{l}</option>)}</select></label>
            <F n="tax_no" l={tx('Tax no.{a}', { a: tw ? ` · ⚠ ${tw}` : '' })} />
            <F n="country" l={`${tx('Country (TR, RU…)')}${shared ? ' *' : ''}`} required={shared} /><F n="city" l={`${tx('City')}${shared ? ' *' : ''}`} required={shared} /><F n="contact_name" l={tx('Contact name')} /><F n="email" l={tx('Email')} />
            <F n="phone" l={tx('Phone')} />
            {isNew && <F n="website" l={tx('Website')} />}
            {isNew && dir && <label className="block text-[11px] text-muted">{tx('Category')}{shared ? ' *' : ''}<select name="category_codes" required={shared} defaultValue="" className="input mt-1"><option value="">—</option>{Object.entries(dir.categories).map(([k, [tr, en]]) => <option key={k} value={k}>{uiLocale().startsWith('tr') ? tr : en}</option>)}</select></label>}
            {isNew && <F n="materials" l={tx('Materials / services')} half={false} />}
            <MoreFields what={[tx('Payment terms'), tx('Approved vendor until'), ...(dir ? [] : [tx('Category codes (comma-separated)')]), tx('Notes')].join(', ')}>
              <F n="payment_terms" l={tx('Payment terms')} /><F n="approved_until" l={tx('Approved vendor until')} type="date" />
              {!dir && <label className="block text-[11px] text-muted sm:col-span-full">{tx('Category codes (comma-separated)')}<input name="category_codes" defaultValue={(v?.category_codes ?? []).join(', ')} className="input mt-1" /></label>}
              <label className="block text-[11px] text-muted sm:col-span-full">{tx('Notes')}<textarea name="notes" defaultValue={v?.notes ?? ''} className="input mt-1" /></label>
            </MoreFields>
            <div className="flex items-center gap-3 sm:col-span-4"><button className="btn-gold">{isNew ? tx('Check and save') : tx('Save')}</button>{isNew && <label className="text-[12px] text-muted"><input type="checkbox" name="force" value="1" />{' '}{tx('Add anyway even if a similar record exists')}</label>}</div>
          </form>}
          {(v?.legal_name || v?.materials || v?.brands || v?.address || v?.website) && <section className="card space-y-1 p-4 text-sm">
            <p className="font-semibold">{tx('Company information')}</p>
            {[[tx('Trade name'), v.legal_name], [tx('Materials / services'), v.materials], [tx('Brands'), v.brands], [tx('Address'), v.address]].filter((x) => x[1]).map(([l, x]) => <p key={String(l)}><span className="text-muted">{l}: </span>{x}</p>)}
            <p className="flex flex-wrap gap-3 pt-1 text-[12px]">{/^https?:\/\//i.test(v.website ?? '') && <a href={v.website} target="_blank" rel="noopener noreferrer nofollow" className="text-gold">{tx('Website ↗')}</a>}
              {v.source === SOURCE && v.source_hash && <a href={firmPage(v.source_id)} target="_blank" rel="noopener noreferrer" className="text-gold">{tx('TradeArtery page ↗')}</a>}</p>
          </section>}
          {Object.keys(v?.details ?? {}).length > 0 && <section className="card p-4 text-sm">
            <p className="mb-2 font-semibold">{tx('More details')}</p>
            <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">{Object.entries(v.details as Record<string, string>).sort((a, b) => a[0].localeCompare(b[0], uiLocale())).map(([l, x]) => <div key={l}><dt className="text-[11px] text-muted">{l}</dt><dd className="break-words">{x}</dd></div>)}</dl>
          </section>}
          {!isNew && <>
            <section className="card overflow-x-auto p-3"><p className="mb-2 font-semibold">{tx('RFQ history · {a} invitations · {length} quotes · {length2} wins', { a: rv?.length ?? 0, length: quoted.length, length2: (rv ?? []).filter((x: any) => won.has(x.rfq_id)).length })}</p>
              <table className="tbl"><thead><tr><th>RFQ</th><th>{tx('Title')}</th><th>{tx('Invitation')}</th><th className="text-end">{tx('Quote')}</th><th>{tx('Technical')}</th><th>{tx('Deactivated on')}</th><th>{tx('Result')}</th></tr></thead>
                <tbody>{cut<any>(rv, 'rfq').map((x) => <tr key={x.rfq_id}><td><Link href={`/app/rfq/${x.rfq_id}`} className="font-mono text-[12px] text-gold">{x.rfq?.number}</Link></td><td className="text-[12px]">{x.rfq?.title}</td><td className="text-[12px]">{fmtDate(x.invited_at)}</td><td className="text-end font-mono">{x.quote_total !== null ? `${fmtMoney(x.quote_total)} ${x.currency ?? ''}` : '—'}</td><td className="text-[12px]">{x.tech_result ? TECH_RESULT.find(([k]) => k === x.tech_result)?.[1] ?? x.tech_result : <span className="text-warn">{tx('none')}</span>}</td><td className="text-[12px]">{fmtDate(x.passive_at)}</td><td className="text-[12px]">{won.has(x.rfq_id) ? <span className="text-ok">{tx('won')}</span> : x.rfq?.status === 'awarded' ? tx('another company won') : RFQ_STATUS.find(([k]) => k === x.rfq?.status)?.[1] ?? x.rfq?.status}</td></tr>)}</tbody></table>{more(rv, 'rfq')}</section>
            <Bidding supabase={supabase} vendor={v.id} demo={v.scored === false || v.sample === true} />
            <section className="card overflow-x-auto p-3"><p className="mb-2 font-semibold">{tx('Orders · {a}', { a: pos?.length ?? 0 })}</p>
              <table className="tbl"><tbody>{cut<any>(pos, 'po').map((p) => <tr key={p.id}><td><Link href={`/app/orders/${p.id}`} className="font-mono text-[12px] text-gold">{p.number}</Link></td><td>{p.title}</td><td className="text-[12px] text-muted">{BIDDING.find(([k]) => k === p.bidding_type)?.[1] ?? p.bidding_type}</td><td className="text-end font-mono">{fmtMoney(p.gross_total)} {p.currency}</td><td className="text-[12px]">{PO_STATUS.find(([k]) => k === p.status)?.[1] ?? p.status}</td><td className="text-[12px]">{fmtDate(p.created_at)}</td></tr>)}</tbody></table>{more(pos, 'po')}</section>
            <VendorDocuments supabase={supabase} vendorId={v.id} today={today} />
          </>}
        </div>
        {!isNew && <div className="space-y-4">
          <form action={changeVendorStatus} className="card space-y-2 p-4">
            <input type="hidden" name="id" value={v.id} /><p className="font-semibold">{tx('Status')}</p>
            <Select name="status" defaultValue={v.status} className="input">{VSTATUS.filter((x) => x[0] !== 'merged' && (canBlock || x[0] !== 'blacklist' || v.status === 'blacklist')).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <select name="reason" defaultValue={v.status_reason ?? ''} className="input"><option value="">{tx('Reason…')}</option>{PASSIVE_REASONS.map((r) => <option key={r}>{r}</option>)}</select>
            <button className="btn-gold w-full">{tx('Save status')}</button>
            <p className="text-[11px] text-muted">{tx('Disabled (e.g. liquidation) and blacklisted companies cannot be invited to RFQs and are left out of evaluation reports.')}</p>
            {!canBlock && <p className="text-[11px] text-muted">{tx('Only users with the block right can blacklist or un-blacklist a vendor.')}</p>}
          </form>
          <Prequalification supabase={supabase} vendorId={v.id} userId={user.id} />
          <Reminders type="vendor" id={v.id} />
          {v.scored === false ? <section className="card p-4"><p className="font-semibold">{tx('Performance and scorecard')}</p><p className="text-[12px] text-muted">{tx('This firm is not scored: its records here are demo data.')}</p></section> : <Performance id={v.id} cats={v.category_codes ?? []} />}
          <section className="card p-4"><p className="font-semibold">{tx('Scores')}</p>{(rt ?? []).map((r: any, i: number) => <p key={i} className="border-b border-border/60 py-1 text-[12px]"><b>{fmtNum(r.score, 1)}</b> · {fmtDate(r.created_at)} · {r.comment}</p>)}{!rt?.length && <p className="text-[12px] text-muted">{tx('No evaluation yet.')}{' '}<Link href="/app/misc/rating" className="text-gold">{tx('Score →')}</Link></p>}</section>
          <section className="card p-4"><p className="font-semibold">{tx('Invoices')}</p>{(inv ?? []).map((i: any) => <Link key={i.id} href={`/app/cost/invoices/${i.id}`} className="flex justify-between border-b border-border/60 py-1 text-[12px] hover:text-gold"><span className="font-mono">{i.invoice_no}</span><span>{fmtMoney(i.net_amount)} {i.currency} · {INV_ST[i.status] ?? i.status}</span></Link>)}{!inv?.length && <p className="text-[12px] text-muted">{tx('None.')}</p>}</section>
          <section className="card p-4"><p className="font-semibold">NCR</p>{(ncr ?? []).map((n: any) => <p key={n.number} className="text-[12px]">{n.number} · {n.title} · {sevLabel(n.severity)} · {stageLabel(n.status)}</p>)}{!ncr?.length && <p className="text-[12px] text-muted">{tx('None.')}</p>}</section>
        </div>}
      </div>
    </div>
  );
}
