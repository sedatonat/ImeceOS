import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import RecordFields from '@/components/RecordFields';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { DOMS, flat, moduleKey, fieldsOf, liveFor, REC_STATUS } from '@/lib/modules';
import { createRecord } from '../../actions';
import { todayIst } from '@/lib/day';
import { findWords } from '@/lib/find-words';

export default async function ModulePage(props: { params: Promise<{ d: string; i: string }>; searchParams: Promise<{ q?: string; durum?: string; yeni?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const dom = DOMS[Number(params.d)];
  const it = dom && flat(dom)[Number(params.i)];
  if (!it) notFound();
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['module_records']);
  const key = moduleKey(dom, it);
  const fields = fieldsOf(it);
  let q = supabase.from('module_records').select('*, projects(job_no)').eq('module_key', key).order('number', { ascending: false }).limit(300);
  if (searchParams.durum) q = q.eq('status', searchParams.durum);
  q = findWords(q, searchParams.q, ['title']);
  const [{ data: recs }, { data: projects }, { data: people }] = await Promise.all([q, supabase.from('projects').select('id, job_no, name').order('job_no'), supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active')]);
  const who = (id?: string) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const path = `/app/m/${params.d}/${params.i}`;
  const live = liveFor(it.n);
  const today = todayIst();
  const show = fields.slice(0, 3);
  return (
    <div>
      <PageHead title={it.n} kicker={`${dom.code} · ${it.g}`}>
        {live && <Link href={live} className="btn-ghost">{tx('Full screen view')}</Link>}
        <Link href={`/app/m/${params.d}`} className="btn-ghost">{dom.name}</Link>
        <Link href={`${path}?yeni=1`} className="btn-gold">{tx('+ New record')}</Link>
      </PageHead>
      <p className="px-6 pt-4 text-[13px] text-muted">{it.d}</p>
      {searchParams.yeni && (
        <May write={may('module_records')} hide><form action={createRecord} className="card m-4 sm:m-6 grid gap-3 p-5 sm:grid-cols-3">
          <input type="hidden" name="module_key" value={key} /><input type="hidden" name="domain" value={params.d} /><input type="hidden" name="path" value={path} />
          <RecordFields fields={fields} projects={projects ?? []} people={people ?? []} />
          <div className="sm:col-span-3 flex gap-2"><button className="btn-gold">{tx('Save')}</button><Link href={path} className="btn-ghost">{tx('Cancel')}</Link></div>
        </form></May>
      )}
      <div className="px-6 pb-6 pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={path} className={`rounded-lg border px-3 py-1 text-[12px] ${!searchParams.durum ? 'border-gold text-gold' : 'border-border text-muted'}`}>{tx('All')}</Link>
          {Object.entries(REC_STATUS).map(([k, v]) => <Link key={k} href={`${path}?durum=${k}`} className={`rounded-lg border px-3 py-1 text-[12px] ${searchParams.durum === k ? 'border-gold text-gold' : 'border-border text-muted'}`}>{v}</Link>)}
          <form className="ms-auto"><input name="q" defaultValue={searchParams.q} placeholder={tx('Search in title')} className="input !py-1" /></form>
        </div>
        <div className="card mt-3 overflow-x-auto p-2">
          <table className="tbl"><thead><tr><th>#</th><th>{tx('Title')}</th>{show.map((f) => <th key={f.key}>{f.label}</th>)}<th>{tx('Project')}</th><th>WPS</th><th>{tx('Responsible')}</th><th>{tx('Due by')}</th><th>{tx('Status')}</th></tr></thead>
            <tbody>{(recs ?? []).map((r: any) => (
              <tr key={r.id}>
                <td className="font-mono text-muted">{r.number}</td>
                <td><Link href={`${path}/${r.id}`} className="text-gold hover:underline">{r.title}</Link></td>
                {show.map((f) => <td key={f.key} className="text-[12px]">{r.data?.[f.key] ?? '—'}</td>)}
                <td>{r.projects?.job_no ?? '—'}</td><td className="font-mono text-[12px]">{r.wps_code ?? '—'}</td><td className="text-[12px]">{who(r.owner)}</td>
                <td className={r.due_date && r.due_date < today && !['done', 'cancelled'].includes(r.status) ? 'text-danger' : ''}>{fmtDate(r.due_date)}</td>
                <td>{REC_STATUS[r.status]}</td>
              </tr>))}</tbody></table>
          {!recs?.length && <p className="p-3 text-sm text-muted">{tx('No records. Start with "+ New record".')}</p>}
        </div>
      </div>
    </div>
  );
}
