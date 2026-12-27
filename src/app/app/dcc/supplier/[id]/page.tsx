import { tx } from '@/lib/tx';
import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileText, History } from 'lucide-react';
import { dccPage } from '@/lib/dcc-server';
import { loadCfg, outcomeOf } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { fmtDate, fmtDateTime, pctText } from '@/lib/format';
import { DCC_BASE, SD_ST, SD_PKG, today, daysLate } from '@/lib/dcc';
import { Tag, Btn, Ok } from '../../kit';
import SelectAll from '../../SelectAll';
import { addItems, requestItems, markSubmitted, cancelItems, setItemDate, closePackage } from '../../sd-actions';
import { istDay, dayIst } from '@/lib/day';

/** Package details (Aconex Supplier Documents package): progress summary, items, request, submission, review, submission history. */
export default async function PackageView(props: { params: Promise<{ id: string }>; searchParams: Promise<{ st?: string; ok?: string; hist?: string }> }) {
  const sp = await props.searchParams;
  const params = await props.params;
  const { supabase: s, org } = await dccPage();
  const { data: k } = await s.from('dc_sd_packages').select('*, projects(job_no, name), owner:dc_orgs!dc_sd_packages_owner_org_fkey(code, name), supplier:dc_orgs!dc_sd_packages_supplied_by_fkey(code, name), po(id, number, title), dc_wf_templates(name)').eq('id', params.id).maybeSingle<any>();
  if (!k) notFound();
  const owner = k.owner_org === org.id || org.is_home;
  const supplier = k.supplied_by === org.id;
  const cfg = await loadCfg(s, k.project_id);
  const [{ data: items }, { data: hist }] = await Promise.all([
    s.from('vdr_items').select('*, dc_documents(id, number, title), dc_revisions!vdr_items_last_revision_id_fkey(id, rev, file_name), dc_reviews!vdr_items_review_id_fkey(id, number, status, review_set_id)').eq('package_id', k.id).order('code'),
    sp.hist ? s.from('dc_sd_history').select('*, profiles(first_name, last_name, email), dc_orgs(code), dc_mail(number), dc_reviews(number), dc_revisions(rev)').eq('item_id', sp.hist).order('at') : Promise.resolve({ data: null }),
  ]);
  const t = today();
  const all = (items ?? []) as any[];
  const n = (st: string) => all.filter((x) => x.submission_status === st).length;
  const over = (st: string) => all.filter((x) => x.submission_status === st && (st === 'submission_required' ? x.required_date && x.required_date < t : x.last_submitted_at && istDay(x.last_submitted_at) < dayIst(-(k.review_days ?? 10)))).length;
  const rows = sp.st ? all.filter((x) => x.submission_status === sp.st) : all;
  const hItem = sp.hist ? all.find((x) => x.id === sp.hist) : null;

  return (
    <div>
      <div className="antet bg-canvas border-b border-border px-4 py-3 sm:px-6">
        <p className="text-[12px] text-muted">{owner ? <Link href={`${DCC_BASE}/supplier`} className="hover:text-ink">{tx('Packages')}</Link> : <Link href={`${DCC_BASE}/supplier/items`} className="hover:text-ink">{tx('Supplier documents')}</Link>} · {k.projects?.job_no}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2"><h1 className="tracking-[-0.01em] font-mono text-[18px] font-semibold">{k.number}</h1><span className="text-[18px]">· {k.description}</span><Tag tone={SD_PKG[k.status]?.tone}>{SD_PKG[k.status]?.label}</Tag>
          {owner && <span className="ms-auto flex gap-2"><Btn href={`${DCC_BASE}/supplier/new?id=${k.id}`}>{tx('Edit package')}</Btn>
            <form action={closePackage}><input type="hidden" name="package_id" value={k.id} />{k.status === 'closed' ? <button name="reopen" value="1" className="h-8 rounded-md border border-border px-3 text-[13px]">{tx('Reopen')}</button> : k.status === 'active' && <button className="h-8 rounded-md border border-border px-3 text-[13px]">{tx('Close package')}</button>}</form></span>}
        </div>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-[12px] sm:grid-cols-3">
          <div><dt className="inline text-muted">{tx('Requesting company')}: </dt><dd className="inline">{k.owner?.name}</dd></div>
          <div><dt className="inline text-muted">{tx('Vendor')}: </dt><dd className="inline">{k.supplier?.name}</dd></div>
          <div><dt className="inline text-muted">{tx('Purchase order')}: </dt><dd className="inline">{k.po ? <Link href={`/app/orders/${k.po.id}`} className="text-gold">{k.po.number}</Link> : '—'}</dd></div>
          <div><dt className="inline text-muted">{tx('Vendor period')}: </dt><dd className="inline">{tx('{n} days', { n: k.supplier_days })}</dd></div>
          <div><dt className="inline text-muted">{tx('Review period')}: </dt><dd className="inline">{tx('{n} days', { n: k.review_days })}</dd></div>
          <div><dt className="inline text-muted">{tx('Review template')}: </dt><dd className="inline">{k.dc_wf_templates?.name ?? '—'}</dd></div>
        </dl>
      </div>
      {sp.ok && <Ok>{sp.ok === 'istendi' ? tx('Request sent to the vendor; the items are “Submission required”.') : sp.ok === 'aktif' ? tx('Package is active. Now add the requested documents and click “Request”.') : tx('Saved.')}</Ok>}

      <div className="space-y-4 p-4 sm:p-6">
        {/* Progress summary */}
        <div className="card p-4">
          <p className="mb-2 text-[13px] font-semibold">{tx('Progress summary')}</p>
          <table className="w-full max-w-2xl text-[13px]"><tbody>
            {Object.entries(SD_ST).map(([st, v]) => (
              <tr key={st}>
                <td className="w-48 py-0.5 text-end"><Link href={`?st=${st}`} className={`hover:underline ${sp.st === st ? 'font-semibold' : 'text-gold'}`}>{v.label}</Link></td>
                <td className="w-12 px-2 text-end tabular-nums">{n(st)}</td><td className="w-14 text-muted">({pctText(all.length ? Math.round((n(st) / all.length) * 100) : 0)})</td>
                <td className="px-2"><div className="h-3 rounded-sm bg-surface-2"><div className={`h-3 rounded-sm ${v.bar}`} style={{ width: `${all.length ? (n(st) / all.length) * 100 : 0}%` }} /></div></td>
                <td className="w-28 text-[12px]">{(st === 'submission_required' || st === 'submitted') && over(st) ? <Link href={`?st=${st}`} className="text-danger">{tx('{n} late records', { n: over(st) })}</Link> : ''}</td>
              </tr>
            ))}
          </tbody></table>
          {sp.st && <Link href="?" className="mt-2 inline-block text-[12px] text-muted hover:text-ink">{tx('Show all items')}</Link>}
        </div>

        <form>
          <input type="hidden" name="package_id" value={k.id} />
          {owner && (
            <div className="mb-2 flex flex-wrap items-end gap-2">
              <SelectAll name="sel" />
              <label htmlFor="r-d" className="sr-only">{tx('Required date')}</label><DateField id="r-d" name="required_date" className="input h-8 w-40 py-1" title={tx('Required submission date for the selected ones (empty = package period)')} />
              <button formAction={requestItems} className="h-8 rounded-md bg-gold px-3 text-[13px] font-medium text-on-gold">{tx('Request from vendor')}</button>
              <button formAction={setItemDate} className="h-8 rounded-md border border-border px-3 text-[13px]">{tx('Change date')}</button>
              <button formAction={markSubmitted} className="h-8 rounded-md border border-border px-3 text-[13px]">{tx('Mark as submitted')}</button>
              <button formAction={cancelItems} className="h-8 rounded-md border border-danger/50 px-3 text-[13px] text-danger">{tx('Cancel the submission request')}</button>
            </div>
          )}
          <div className="card overflow-x-auto">
            <table className="tbl min-w-[1100px]">
              <thead><tr><th className="w-8" /><th>{tx('Code')}</th><th>{tx('Controlled document')}</th><th>{tx('Type')}</th><th>{tx('Requested for')}</th><th>{tx('Submission status')}</th><th>{tx('Required date')}</th><th>{tx('Last submission')}</th><th>{tx('Submissions')}</th><th>{tx('Review status')}</th><th>{tx('Last outcome')}</th><th /></tr></thead>
              <tbody>{rows.map((x: any) => {
                const st = SD_ST[x.submission_status];
                const late = x.submission_status === 'submission_required' && x.required_date && x.required_date < t;
                const oc = x.last_outcome ? outcomeOf(cfg.set(x.dc_reviews?.review_set_id), x.last_outcome) : null;
                return (
                  <tr key={x.id}>
                    <td>{owner && <input type="checkbox" name="sel" value={x.id} aria-label={tx('Select {name}', { name: x.code })} />}</td>
                    <td className="font-mono text-[12px]">{x.code}</td>
                    <td className="max-w-[280px] text-[13px]">{x.title}{x.dc_documents && <div><Link href={`${DCC_BASE}/documents/${x.dc_documents.id}`} className="font-mono text-[11px] text-gold">{x.dc_documents.number}</Link></div>}</td>
                    <td className="text-[12px]">{cfg.lbl('doc_type', x.doc_type)}</td>
                    <td className="text-[12px]">{x.required_for === 'IFI' ? tx('For information') : tx('For approval')}</td>
                    <td><Tag tone={st?.tone} title={st?.en}>{st?.label}</Tag></td>
                    <td className={`whitespace-nowrap text-[13px] ${late ? 'font-semibold text-danger' : ''}`}>{fmtDate(x.required_date)}{late && <div className="text-[11px]">{tx('{n} days late', { n: daysLate(x.required_date) })}</div>}</td>
                    <td className="whitespace-nowrap text-[13px]">{x.dc_revisions ? <a href={`/api/dcc/file/${x.dc_revisions.id}`} className="inline-flex items-center gap-1 hover:underline"><FileText size={13} className="text-danger" />rev {x.dc_revisions.rev}</a> : '—'}<div className="text-[11px] text-muted">{fmtDate(x.last_submitted_at)}</div></td>
                    <td className="text-center">{x.submissions ?? 0}</td>
                    <td className="text-[12px]">{x.dc_reviews ? <Link href={`${DCC_BASE}/workflows/${x.dc_reviews.id}`} className="text-gold">{x.dc_reviews.number}</Link> : owner && x.submission_status === 'submitted' ? <Link href={`${DCC_BASE}/workflows/new?sd=${x.id}`} className="rounded-md bg-gold px-2 py-0.5 text-on-gold">{tx('Take into review')}</Link> : '—'}</td>
                    <td>{oc ? <Tag tone={oc.color}>{oc.code} · {oc.label}</Tag> : ''}</td>
                    <td className="whitespace-nowrap">
                      {supplier && x.submission_status === 'submission_required' && <Link href={`${DCC_BASE}/documents/upload?sd=${x.id}`} className="me-2 rounded-md bg-gold px-2 py-0.5 text-[12px] text-on-gold">{tx('Submit document')}</Link>}
                      <Link href={`?hist=${x.id}${sp.st ? `&st=${sp.st}` : ''}`} aria-label={tx('Submission history')} className="text-muted hover:text-ink"><History size={14} /></Link>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
            {!rows.length && <p className="py-10 text-center text-sm text-muted">{all.length ? tx('No items in this status.') : tx('The package has no requested documents yet.')}</p>}
          </div>
        </form>

        {hItem && (
          <div className="card overflow-hidden">
            <p className="flex items-center justify-between border-b border-border px-4 py-2 text-[13px] font-semibold">{tx('Submission history')} · {hItem.code} {hItem.title}<Link href={`?${sp.st ? `st=${sp.st}` : ''}`} className="text-muted">{tx('close')}</Link></p>
            <table className="tbl"><thead><tr><th>{tx('Date')}</th><th>{tx('Cycle')}</th><th>{tx('Event')}</th><th>Rev</th><th>{tx('Mail / workflow')}</th><th>{tx('Outcome')}</th><th>{tx('Who')}</th><th>{tx('Note')}</th></tr></thead>
              <tbody>{(hist ?? []).map((h: any) => (
                <tr key={h.id}><td className="whitespace-nowrap text-[13px]">{fmtDateTime(h.at)}</td><td>{h.cycle}</td>
                  <td className="text-[13px]">{({ requested: tx('Requested'), submitted: tx('Vendor submitted'), marked_submitted: tx('Marked as submitted'), reviewed: tx('Reviewed'), canceled: tx('Cancelled'), completed: tx('Item completed') } as any)[h.event] ?? h.event}</td>
                  <td>{h.dc_revisions?.rev ?? ''}</td><td className="text-[12px]">{h.dc_mail?.number ?? h.dc_reviews?.number ?? ''}</td><td>{h.outcome ?? ''}</td>
                  <td className="text-[12px]">{h.profiles ? displayName(h.profiles) : ''} {h.dc_orgs?.code}</td><td className="text-[12px] text-muted">{h.note}</td></tr>
              ))}</tbody></table>
            {!(hist ?? []).length && <p className="p-4 text-[13px] text-muted">{tx('No history.')}</p>}
          </div>
        )}

        {owner && k.status !== 'closed' && (
          <div className="grid gap-3 2xl:grid-cols-[minmax(0,1fr)_320px]">
            <form action={addItems} className="card grid min-w-0 content-start gap-2 p-4 sm:grid-cols-[90px_minmax(0,1fr)] xl:grid-cols-[90px_minmax(220px,1fr)_140px_140px_120px_150px_auto]">
              <input type="hidden" name="package_id" value={k.id} />
              <p className="text-[13px] font-semibold sm:col-span-full">{tx('Add a document to request')}</p>
              <input aria-label={tx('Code')} name="code" placeholder="V08" className="input h-9 py-1" />
              <input aria-label={tx('Requested document name')} name="title" required placeholder={tx('Document name (e.g. Pump performance curve)')} className="input h-9 py-1" />
              <select aria-label={tx('Discipline')} name="discipline" className="input h-9 py-1"><option value="">{tx('Discipline')}</option>{cfg.list('discipline').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
              <select aria-label={tx('Type')} name="doc_type" className="input h-9 py-1"><option value="">{tx('Type')}</option>{cfg.list('doc_type').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
              <select aria-label={tx('Purpose')} name="required_for" className="input h-9 py-1"><option value="IFA">{tx('For approval')}</option><option value="IFI">{tx('For information')}</option></select>
              <DateField aria-label={tx('Required date')} name="required_date" className="input h-9 py-1" />
              <button className="btn-gold h-9 py-1">{tx('Add')}</button>
            </form>
            <div className="card space-y-2 p-4 text-[13px]">
              <form action={addItems}><input type="hidden" name="package_id" value={k.id} /><input type="hidden" name="mode" value="template" /><button className="btn-ghost w-full">{tx('Add the standard vendor list (GA, data sheet, ITP, certificate, O&M…)')}</button></form>
              {k.po_id && <form action={addItems}><input type="hidden" name="package_id" value={k.id} /><input type="hidden" name="mode" value="po" /><button className="btn-ghost w-full">{tx('Add the order\'s VDRL items')}</button></form>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
