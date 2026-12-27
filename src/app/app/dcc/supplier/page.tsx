import { tx } from '@/lib/tx';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { dccPage, curProject } from '@/lib/dcc-server';
import { fmtDate } from '@/lib/format';
import { DCC_BASE, SD_ST, SD_PKG, today } from '@/lib/dcc';
import { DHead, Tag, Btn, Ok } from '../kit';

/** Supplier document packages (Aconex Supplier Documents › Active Packages): progress summary per package. */
export default async function Packages(props: { searchParams: Promise<{ status?: string; ok?: string }> }) {
  const sp = await props.searchParams;
  const { supabase: s, org } = await dccPage();
  if (!org.is_home) redirect(`${DCC_BASE}/supplier/items`);
  const p = await curProject();
  const status = sp.status === 'draft' || sp.status === 'closed' || sp.status === 'all' ? sp.status : 'active';
  let q: any = s.from('dc_sd_packages').select('id, number, description, status, supplier_days, review_days, created_at, activated_at, project_id, projects(job_no), supplier:dc_orgs!dc_sd_packages_supplied_by_fkey(code, name), po(number), vdr_items(id, submission_status, required_date)').eq('owner_org', org.id).order('number');
  if (status !== 'all') q = q.eq('status', status);
  if (p) q = q.eq('project_id', p);
  const [{ data: pk }, { count: loose }] = await Promise.all([q, s.from('vdr_items').select('id', { count: 'exact', head: true }).is('package_id', null)]);
  const t = today();
  return (
    <div>
      <DHead title={tx('Supplier documents · Packages')} sub={tx('{org} · documents requested from vendors are tracked package by package: Not started → Submission required → Submitted → Completed', { org: org.name })} right={<><Btn href={`${DCC_BASE}/supplier/items`}>{tx('All requested items')}</Btn><Btn href={`${DCC_BASE}/supplier/new`} gold>{tx('New vendor package')}</Btn></>} />
      {sp.ok && <Ok>{tx('Saved.')}</Ok>}
      <div className="space-y-3 p-4 sm:p-6">
        <nav className="flex gap-1 border-b border-border">{[['active', tx('Active')], ['draft', tx('Draft')], ['closed', tx('Closed')], ['all', tx('All')]].map(([k, l]) => <Link key={k} href={`?status=${k}`} className={`border-b-2 px-4 py-2 text-[14px] ${k === status ? 'border-gold font-semibold' : 'border-transparent text-muted'}`}>{l}</Link>)}</nav>
        <div className="card overflow-x-auto">
          <table className="tbl min-w-[1000px]">
            <thead><tr><th>{tx('Package no.')}</th><th>{tx('Description')}</th><th>{tx('Vendor')}</th><th>{tx('Purchase order')}</th><th>{tx('Status')}</th><th className="w-[260px]">{tx('Progress')}</th><th>{tx('Overdue')}</th><th>{tx('Period (vendor / review)')}</th></tr></thead>
            <tbody>{(pk ?? []).map((k: any) => {
              const it = (k.vdr_items ?? []) as any[];
              const n = (st: string) => it.filter((x) => x.submission_status === st).length;
              const late = it.filter((x) => x.submission_status === 'submission_required' && x.required_date && x.required_date < t).length;
              return (
                <tr key={k.id}>
                  <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/supplier/${k.id}`} className="font-semibold text-gold">{k.number}</Link><div className="text-[11px] text-muted">{k.projects?.job_no}</div></td>
                  <td className="max-w-[260px] text-[13px]">{k.description}</td>
                  <td className="text-[13px]">{k.supplier?.name}</td>
                  <td className="text-[13px]">{k.po?.number ?? '—'}</td>
                  <td><Tag tone={SD_PKG[k.status]?.tone}>{SD_PKG[k.status]?.label}</Tag></td>
                  <td>
                    <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2">{Object.entries(SD_ST).map(([st, v]) => n(st) ? <div key={st} className={v.bar} style={{ width: `${(n(st) / Math.max(1, it.length)) * 100}%` }} title={`${v.label}: ${n(st)}`} /> : null)}</div>
                    <p className="mt-1 text-[11px] text-muted">{tx('{n} documents · {done} done · {review} in review · {due} awaited', { n: it.length, done: n('completed'), review: n('submitted'), due: n('submission_required') })}</p>
                  </td>
                  <td className={late ? 'font-semibold text-danger' : 'text-muted'}>{late || '—'}</td>
                  <td className="text-[13px]">{tx('{a} / {b} days', { a: k.supplier_days, b: k.review_days })}</td>
                </tr>
              );
            })}</tbody>
          </table>
          {!(pk ?? []).length && <p className="py-10 text-center text-sm text-muted">{tx('No packages in this status.')} <Link href={`${DCC_BASE}/supplier/new`} className="text-gold">{tx('Create a new package')}</Link>.</p>}
        </div>
        {(loose ?? 0) > 0 && <p className="text-[12px] text-muted">{tx('There are {n} old VDRL items not linked to a package: when creating a package enter the “Order no.” and add them with “Add the order\'s VDRL items”.', { n: loose })}</p>}
        <p className="text-[12px] text-muted">{tx('Flow: create the package → activate it → add the requested documents → “Request” sends the request to the vendor → the vendor submits from “My tasks” → you review with a workflow → a rejection asks the vendor to resubmit, other outcomes complete the item.')}</p>
      </div>
    </div>
  );
}
