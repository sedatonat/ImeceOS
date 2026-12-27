import MoreRows from '@/components/MoreRows';
import { firstRows } from '@/lib/first-rows';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { dccPage, curProject } from '@/lib/dcc-server';
import { loadCfg, outcomeOf } from '@/lib/dcc-config';
import { fmtDate } from '@/lib/format';
import { DCC_BASE, SD_ST, today, daysLate } from '@/lib/dcc';
import { DHead, Tag, Btn, Ok } from '../../kit';
import { findWords } from '@/lib/find-words';

/** Supplier document search (Aconex Supplier Documents › Search): items across all packages; for the vendor, “Awaiting submission”. */
export default async function SdItems(props: { searchParams: Promise<{ all?: string; st?: string; q?: string; pkg?: string; ok?: string }> }) {
  const sp = await props.searchParams;
  const { supabase: s, org } = await dccPage();
  const p = await curProject();
  const cfg = await loadCfg(s, p || null);
  let q: any = s.from('vdr_items').select('id, code, title, doc_type, submission_status, required_date, last_submitted_at, submissions, last_outcome, review_id, package_id, dc_sd_packages!inner(id, number, description, project_id, status, owner_org, supplied_by, owner:dc_orgs!dc_sd_packages_owner_org_fkey(code, name), supplier:dc_orgs!dc_sd_packages_supplied_by_fkey(code, name)), dc_reviews!vdr_items_review_id_fkey(id, number, review_set_id)').neq('dc_sd_packages.status', 'draft').order('required_date', { nullsFirst: false }).limit(2000);
  if (!org.is_home) q = q.eq('dc_sd_packages.supplied_by', org.id);
  if (p) q = q.eq('dc_sd_packages.project_id', p);
  if (sp.st) q = q.eq('submission_status', sp.st);
  if (sp.pkg) q = q.eq('package_id', sp.pkg);
  q = findWords(q, sp.q, ['code', 'title']);
  const { data } = await q;
  // What is awaited and what is in review come first, the finished ones last (the newest of them on top).
  const place = (x: any) => ['submission_required', 'submitted', 'not_started', 'completed', 'canceled'].indexOf(x.submission_status), day = (x: any) => String(x.required_date ?? '9999');
  const rows = ((data ?? []) as any[]).sort((a, b) => place(a) - place(b) || (place(a) < 3 ? day(a).localeCompare(day(b)) : day(b).localeCompare(day(a))));
  const t = today();
  return (
    <div>
      <DHead title={tx('Supplier documents · Search')} sub={org.is_home ? tx('Requested documents in all packages') : tx('Documents requested from {org}: upload the file with “Submit”, a transmittal goes to the requester', { org: org.name })} right={org.is_home ? <Btn href={`${DCC_BASE}/supplier`}>{tx('Packages')}</Btn> : undefined} />
      {sp.ok && <Ok>{tx('Document submitted; a transmittal was sent to the requesting company.')}</Ok>}
      <div className="space-y-3 p-4 sm:p-6">
        <form className="flex flex-wrap gap-2">
          <label htmlFor="i-q" className="sr-only">{tx('Search')}</label><input id="i-q" name="q" defaultValue={sp.q} placeholder={tx('Code or document name')} className="input h-9 w-64 py-1" />
          <label htmlFor="i-st" className="sr-only">{tx('Status')}</label><select id="i-st" name="st" defaultValue={sp.st ?? ''} className="input h-9 w-56 py-1"><option value="">{tx('All statuses')}</option>{Object.entries(SD_ST).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <button className="btn-ghost h-9 py-1">{tx('Search')}</button>
        </form>
        <div className="card overflow-x-auto">
          <table className="tbl min-w-[1000px]">
            <thead><tr><th>{tx('Package')}</th><th>{org.is_home ? tx('Vendor') : tx('Requesting company')}</th><th>{tx('Code')}</th><th>{tx('Controlled document')}</th><th>{tx('Status')}</th><th>{tx('Required date')}</th><th>{tx('Last submission')}</th><th className="text-center">{tx('Submissions')}</th><th>{tx('Last outcome')}</th><th /></tr></thead>
            <tbody>{firstRows(rows, sp).map((x) => {
              const st = SD_ST[x.submission_status];
              const late = x.submission_status === 'submission_required' && x.required_date && x.required_date < t;
              const oc = x.last_outcome ? outcomeOf(cfg.set(x.dc_reviews?.review_set_id), x.last_outcome) : null;
              const k = x.dc_sd_packages;
              return (
                <tr key={x.id}>
                  <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/supplier/${k.id}`} className="text-gold">{k.number}</Link></td>
                  <td className="text-[13px]">{org.is_home ? k.supplier?.name : k.owner?.name}</td>
                  <td className="font-mono text-[12px]">{x.code}</td>
                  <td className="max-w-[300px] text-[13px]">{x.title}<div className="text-[11px] text-muted">{cfg.lbl('doc_type', x.doc_type)}</div></td>
                  <td><Tag tone={st?.tone}>{st?.label}</Tag></td>
                  <td className={`whitespace-nowrap text-[13px] ${late ? 'font-semibold text-danger' : ''}`}>{fmtDate(x.required_date)}{late && <div className="text-[11px]">{tx('{n} days late', { n: daysLate(x.required_date) })}</div>}</td>
                  <td className="whitespace-nowrap text-[13px]">{fmtDate(x.last_submitted_at)}</td>
                  <td className="text-center">{x.submissions ?? 0}</td>
                  <td>{oc ? <Tag tone={oc.color}>{oc.code} · {oc.label}</Tag> : ''}</td>
                  <td>{!org.is_home && x.submission_status === 'submission_required' ? <Link href={`${DCC_BASE}/documents/upload?sd=${x.id}`} className="rounded-md bg-gold px-3 py-1 text-[12px] font-medium text-on-gold">{tx('Submit document')}</Link>
                    : org.is_home && x.submission_status === 'submitted' && !x.review_id ? <Link href={`${DCC_BASE}/workflows/new?sd=${x.id}`} className="rounded-md bg-gold px-3 py-1 text-[12px] font-medium text-on-gold">{tx('Take into review')}</Link> : null}</td>
                </tr>
              );
            })}</tbody>
          </table><MoreRows of={rows.length} />
          {!rows.length && <p className="py-10 text-center text-sm text-muted">{tx('No items.')}</p>}
        </div>
      </div>
    </div>
  );
}
