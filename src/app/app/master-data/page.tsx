import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { MASTERS } from '@/lib/master';
import { saveMaster, deleteMaster } from './actions';
import { tx } from '@/lib/tx';

export default async function AnaVeri({ searchParams }: { searchParams: { t?: string; q?: string } }) {
  const { supabase } = await requireActive();
  const m = MASTERS.find((x) => x.key === searchParams.t) ?? MASTERS[0];
  let q: any = supabase.from(m.table).select('*').order(m.order).limit(1000);
  if (searchParams.q) q = q.or(m.fields.filter((f) => !f.type || f.type === 'text').map((f) => `${f.key}.ilike.*${searchParams.q!.replace(/[,()]/g, ' ')}*`).join(','));
  const refs = Array.from(new Set(m.fields.map((f) => f.ref).filter(Boolean))) as string[];
  const [{ data: rows }, ...refData] = await Promise.all([q, ...refs.map((r) => supabase.from(r).select(r === 'projects' ? 'id, job_no, name' : 'code, name').limit(2000))]);
  const opts: Record<string, [string, string][]> = {};
  refs.forEach((r, i) => (opts[r] = ((refData[i] as any).data ?? []).map((x: any) => r === 'projects' ? [x.id, `${x.job_no} · ${x.name}`] : [x.code, `${x.code} · ${x.name}`])));
  const groups = Array.from(new Set(MASTERS.map((x) => x.group)));
  const F = ({ fd, v, form }: { fd: (typeof m.fields)[number]; v?: any; form: string }) => {
    const o = fd.options ?? (fd.ref ? opts[fd.ref] : undefined);
    if (fd.type === 'bool') return <input type="checkbox" form={form} name={fd.key} defaultChecked={v ?? true} />;
    if (o) return <select form={form} name={fd.key} defaultValue={v ?? ''} className="input !py-1"><option value="">—</option>{o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
    return <input form={form} name={fd.key} defaultValue={v ?? ''} className="input !py-1" />;
  };
  return (
    <div>
      <PageHead title={tx('Master data')} kicker={tx('Numbering, material catalog, cost and permission tables')} />
      <div className="flex flex-col gap-4 p-6 lg:flex-row">
        <nav className="space-y-3 lg:w-56">
          {groups.map((g) => (
            <div key={g}><p className="kicker">{g}</p>
              {MASTERS.filter((x) => x.group === g).map((x) => <Link key={x.key} href={`?t=${x.key}`} className={`mt-1 block rounded-lg px-3 py-1.5 text-[13px] ${x.key === m.key ? 'bg-gold text-on-gold' : 'hover:bg-surface'}`}>{x.title}</Link>)}
            </div>
          ))}
          <div><p className="kicker">{tx('Other')}</p>
            <Link href="/app/vendors" className="mt-1 block rounded-lg px-3 py-1.5 text-[13px] hover:bg-surface">{tx('Vendors')}</Link>
            <Link href="/app/projects" className="block rounded-lg px-3 py-1.5 text-[13px] hover:bg-surface">{tx('Projects')}</Link>
            <Link href="/app/wps" className="block rounded-lg px-3 py-1.5 text-[13px] hover:bg-surface">WPS</Link>
            <Link href="/admin/roles" className="block rounded-lg px-3 py-1.5 text-[13px] hover:bg-surface">{tx('Role assignments')}</Link></div>
        </nav>
        <section className="card flex-1 overflow-x-auto p-4">
          <div className="flex flex-wrap items-center gap-2"><div className="flex-1"><p className="text-lg font-semibold">{m.title}</p><p className="text-[12px] text-muted">{m.desc}</p></div>
            <form><input type="hidden" name="t" value={m.key} /><input name="q" defaultValue={searchParams.q} placeholder={tx('Search')} className="input !py-1" /></form></div>
          <table className="tbl mt-3">
            <thead><tr>{m.fields.map((fd) => <th key={fd.key}>{fd.label}{fd.required ? ' *' : ''}</th>)}<th /></tr></thead>
            <tbody>
              <tr className="bg-surface-2/40">
                {m.fields.map((fd) => <td key={fd.key}><F fd={fd} form="yeni" /></td>)}
                <td><button form="yeni" className="btn-gold !py-1">{tx('Add')}</button></td>
              </tr>
              {(rows ?? []).map((r: any, i: number) => {
                const fid = `r${i}`;
                return (
                  <tr key={i}>
                    {m.fields.map((fd) => <td key={fd.key}>{m.pk.includes(fd.key) && fd.key !== 'id' ? <><input type="hidden" form={fid} name={fd.key} value={r[fd.key] ?? ''} /><span className="font-mono">{r[fd.key]}</span></> : <F fd={fd} v={r[fd.key]} form={fid} />}</td>)}
                    <td className="whitespace-nowrap">
                      <form id={fid} action={saveMaster} className="inline"><input type="hidden" name="_m" value={m.key} />{m.pk.includes('id') && <input type="hidden" name="_id" value={r.id} />}<button className="text-[12px] text-gold">{tx('Save')}</button></form>
                      <form action={deleteMaster} className="ms-2 inline"><input type="hidden" name="_m" value={m.key} />{m.pk.map((k) => <input key={k} type="hidden" name={'_pk_' + k} value={r[k]} />)}<button className="text-[12px] text-danger">{tx('Delete')}</button></form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <form id="yeni" action={saveMaster}><input type="hidden" name="_m" value={m.key} /></form>
          <p className="mt-2 text-[11px] text-muted">{tx('{n} records. Edit the fields in a row and press Save.', { n: rows?.length ?? 0 })}</p>
        </section>
      </div>
    </div>
  );
}
