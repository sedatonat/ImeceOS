import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import ConfirmButton from '@/components/ConfirmButton';
import { MASTERS, REFS } from '@/lib/master';
import { SHEETS } from '@/lib/sheet';
import { saveMaster, deleteMaster, deleteMaterials, assignGroups, removeFromGroup, uploadSheet, uploadTemplateFile } from './actions';
import { fmtDay } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';

export default async function AnaVeri({ searchParams }: { searchParams: { t?: string; q?: string } }) {
  const { supabase } = await requireActive();
  const m = MASTERS.find((x) => x.key === searchParams.t) ?? MASTERS[0];
  let q: any = supabase.from(m.table).select('*').limit(1000);
  for (const k of new Set([...m.order.split(','), ...m.pk])) q = q.order(k); // rows keep their place after a save
  const textKeys = m.fields.filter((f) => !f.type || f.type === 'text').map((f) => f.key);
  if (searchParams.q && textKeys.length) q = q.or(textKeys.map((k) => `${k}.ilike.*${searchParams.q!.replace(/[,()]/g, ' ')}*`).join(','));
  const refs = Array.from(new Set(m.fields.map((f) => f.ref).filter(Boolean))) as string[];
  const [{ data: rows }, ...refData] = await Promise.all([q, ...refs.map((r) => supabase.from(REFS[r].table).select(REFS[r].cols).limit(2000))]);
  const opts: Record<string, [string, string][]> = {};
  refs.forEach((r, i) => (opts[r] = (((refData[i] as any).data ?? []) as any[]).map((x) => [x[REFS[r].value], REFS[r].label(x)])));
  const editors = m.audit ? Array.from(new Set((rows ?? []).map((r: any) => r.updated_by).filter(Boolean))) as string[] : [];
  const { data: who } = editors.length ? await supabase.from('profiles').select(REFS.people.cols).in('id', editors) : { data: [] };
  const names = new Map(((who ?? []) as any[]).map((p) => [p.id, REFS.people.label(p)]));
  const [{ data: memberships }, { data: groupList }] = m.key === 'stok'
    ? await Promise.all([supabase.from('stock_code_groups').select('stock_code, group_code').order('stock_code').order('group_code').limit(5000), supabase.from('material_groups').select('code, name').order('code').limit(2000)])
    : [{ data: [] }, { data: [] }];
  const { data: files } = m.files ? await supabase.from('attachments').select('id, doc_id, file_name').eq('doc_type', 'doc_template').limit(2000) : { data: [] };
  const groups = Array.from(new Set(MASTERS.map((x) => x.group)));
  const F = ({ fd, v, form }: { fd: (typeof m.fields)[number]; v?: any; form: string }) => {
    const o = fd.options ?? (fd.ref ? opts[fd.ref] : undefined);
    // Every box keeps a width at which its content can be read; a table with many columns scrolls sideways.
    const box = `input !py-1 ${fd.type === 'num' ? 'min-w-[6rem]' : fd.type === 'area' || /name|title|description/.test(fd.key) ? 'min-w-[14rem]' : o ? 'min-w-[10rem]' : 'min-w-[8rem]'}`;
    // Without an explicit default a new row's box stays ticked only for the "active" kind of field.
    if (fd.type === 'bool') return <input type="checkbox" form={form} name={fd.key} defaultChecked={v ?? fd.def ?? fd.key === 'is_active'} aria-label={fd.label} />;
    if (fd.type === 'multi') return <select multiple size={3} form={form} name={fd.key} defaultValue={v ?? []} aria-label={fd.label} className={box}>{(o ?? []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
    if (fd.type === 'image') return <span className="flex items-center gap-2">{v && <img src={v} alt={fd.label} className="h-8 w-8 object-contain" />}<input type="file" form={form} name={fd.key} accept="image/png,image/jpeg,image/webp,image/gif" aria-label={fd.label} className="w-44 text-[11px]" /></span>;
    if (fd.type === 'area') return <textarea form={form} name={fd.key} defaultValue={v ?? ''} rows={2} aria-label={fd.label} className={box} />;
    if (o) return <select form={form} name={fd.key} defaultValue={v ?? ''} className={box}><option value="">—</option>{o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
    return <input form={form} name={fd.key} defaultValue={fd.type === 'num' ? numberInput(v) : v ?? ''} inputMode={fd.type === 'num' ? 'decimal' : undefined} aria-label={fd.label} className={box} />;
  };
  return (
    <div>
      <PageHead title={tx('Master data')} kicker={tx('Numbering, material catalogue, cost and permission tables')} />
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
          {m.sheet && SHEETS[m.key] && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a href={`/api/template/${m.key}`} className="btn-ghost !py-1">{tx('Download Excel template')}</a>
              <form action={uploadSheet} className="flex flex-wrap items-center gap-2"><input type="hidden" name="_m" value={m.key} /><input type="file" name="file" accept=".csv,.txt" required aria-label={tx('File')} className="text-[12px]" /><button className="btn-ghost !py-1">{m.key === 'ambar' ? tx('Bulk upload (warehouses & locations)') : tx('Upload')}</button></form>
            </div>
          )}
          {m.key === 'stok' && (
            <form id="bulk" action={deleteMaterials} className="mt-3 flex flex-wrap items-center gap-2">
              <select multiple size={3} name="groups" aria-label={tx('Material groups')} className="input !w-64 !py-1">{((groupList ?? []) as any[]).map((g) => <option key={g.code} value={g.code}>{g.code} · {g.name}</option>)}</select>
              <button formAction={assignGroups} className="btn-ghost !py-1">{tx('Assign to material group(s)')}</button>
              <ConfirmButton title={tx('Delete the selected materials?')} message={tx('This cannot be undone.')} className="btn-danger !py-1">{tx('Delete all selected')}</ConfirmButton>
            </form>
          )}
          {m.tree ? <Tree rows={(rows ?? []) as any[]} /> : <table className="tbl mt-3">
            <thead><tr>{m.key === 'stok' && <th />}{m.fields.map((fd) => <th key={fd.key}>{fd.label}{fd.required ? ' *' : ''}</th>)}{m.key === 'stok' && <th>{tx('Groups')}</th>}{m.files && <th>{tx('File')}</th>}{m.audit && <><th>{tx('Updated by')}</th><th>{tx('Update date')}</th></>}<th /></tr></thead>
            <tbody>
              <tr className="bg-surface-2/40">
                {m.key === 'stok' && <td />}
                {m.fields.map((fd) => <td key={fd.key}><F fd={fd} form="yeni" /></td>)}
                {m.key === 'stok' && <td />}{m.files && <td />}{m.audit && <><td /><td /></>}
                <td><button form="yeni" className="btn-gold !py-1">{tx('Add')}</button></td>
              </tr>
              {(rows ?? []).map((r: any, i: number) => {
                const fid = `r${i}`;
                return (
                  <tr key={r.id ?? m.pk.map((k) => r[k]).join('|')}>
                    {m.key === 'stok' && <td><input type="checkbox" form="bulk" name="sel" value={r.code} aria-label={r.code} /></td>}
                    {m.fields.map((fd) => <td key={fd.key}>{m.pk.includes(fd.key) && fd.key !== 'id' ? <><input type="hidden" form={fid} name={fd.key} value={r[fd.key] ?? ''} /><span className="font-mono">{r[fd.key]}</span></> : <F fd={fd} v={r[fd.key]} form={fid} />}</td>)}
                    {m.key === 'stok' && <td><div className="flex flex-wrap gap-1">{((memberships ?? []) as any[]).filter((x) => x.stock_code === r.code).map((x) => <form key={x.group_code} action={removeFromGroup}><input type="hidden" name="stock_code" value={r.code} /><input type="hidden" name="group_code" value={x.group_code} /><button className="pill border-border font-mono" title={tx('Remove from group')}>{x.group_code} ×</button></form>)}</div></td>}
                    {m.files && <td>{((files ?? []) as any[]).filter((a) => a.doc_id === r.id).map((a) => <a key={a.id} href={`/api/file/${a.id}`} className="block text-[12px] text-gold">{a.file_name}</a>)}
                      <form action={uploadTemplateFile} className="mt-1 flex items-center gap-1"><input type="hidden" name="doc_id" value={r.id} /><input type="file" name="file" required aria-label={tx('File')} className="w-44 text-[11px]" /><button className="text-[12px] text-gold">{tx('Upload')}</button></form></td>}
                    {m.audit && <><td className="text-[12px] text-muted">{names.get(r.updated_by) ?? ''}</td><td className="whitespace-nowrap text-[12px] text-muted">{r.updated_at ? fmtDay(r.updated_at) : ''}</td></>}
                    <td className="whitespace-nowrap">
                      <form id={fid} action={saveMaster} className="inline"><input type="hidden" name="_m" value={m.key} />{m.pk.includes('id') ? <input type="hidden" name="_id" value={r.id} /> : m.pk.length === 1 && <input type="hidden" name="_code" value={r[m.pk[0]]} />}<button className="text-[12px] text-gold">{tx('Save')}</button></form>
                      <form action={deleteMaster} className="ms-2 inline"><input type="hidden" name="_m" value={m.key} />{m.pk.map((k) => <input key={k} type="hidden" name={'_pk_' + k} value={r[k]} />)}<DeleteButton what={r.name ?? r.title ?? r.code} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>}
          <form id="yeni" action={saveMaster}><input type="hidden" name="_m" value={m.key} /></form>
          <p className="mt-2 text-[11px] text-muted">{tx('{n} records. Edit the fields in a row and press Save.', { n: rows?.length ?? 0 })}</p>
        </section>
      </div>
    </div>
  );
}

/** Codes under their parent code. */
function Tree({ rows }: { rows: any[] }) {
  const codes = new Set(rows.map((r) => r.code));
  const seen = new Set<string>();
  const node = (r: any) => {
    if (seen.has(r.code)) return null; // a loop in the parents is shown once
    seen.add(r.code);
    const kids = rows.filter((x) => x.parent_code === r.code);
    return (
      <li key={r.code} className="mt-1">
        <span className={r.is_deleted ? 'text-muted line-through' : ''}><span className="font-mono text-gold">{r.code}</span> · {r.name}</span>
        {r.transaction_allowed === false && <span className="pill ms-2 border-border text-muted">{tx('No transactions')}</span>}
        {kids.length > 0 && <ul className="ms-4 border-s border-border ps-3">{kids.map(node)}</ul>}
      </li>
    );
  };
  return <ul className="mt-3 text-[13px]">{rows.filter((r) => !r.parent_code || !codes.has(r.parent_code)).map(node)}</ul>;
}
