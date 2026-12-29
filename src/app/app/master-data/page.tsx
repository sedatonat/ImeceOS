import { canWrite } from '@/lib/rights';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import ConfirmButton from '@/components/ConfirmButton';
import { MASTERS, REFS } from '@/lib/master';
import { SHEETS } from '@/lib/sheet';
import { saveMaster, deleteMaster, deleteMaterials, assignGroups, removeFromGroup, uploadSheet, uploadTemplateFile } from './actions';
import { Field, Section, Select, May } from '@/components/ui';
import { fmtDay, fmtNum } from '@/lib/format';
import { numberInput } from '@/lib/number';
import { tx } from '@/lib/tx';
import DeleteButton from '@/components/DeleteButton';
import { findWords } from '@/lib/find-words';
import SiteCode from '@/components/SiteCode';
import FillSiteCodes from '@/components/FillSiteCodes';
import { printLabels } from './code-actions';
import CodeRequest from '@/components/CodeRequest';
import { codesConnected, CODE_SOURCE } from '@/lib/material-code';
import { refreshRequestedCodes } from './code-actions';

/** Questions about a spreadsheet of materials go to malzemekodu.com row by row. */
export const maxDuration = 60;

/** Asked in the first line of a new stock code or given by the site; the rest is the company's own. */
const FROM_SITE = ['code', 'description', 'status', 'size_info', 'color'];

export default async function AnaVeri(props: { searchParams: Promise<{ t?: string; q?: string; e?: string; new?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireActive();
  const m = MASTERS.find((x) => x.key === searchParams.t) ?? MASTERS[0];
  const may = await canWrite(supabase, [m.table, 'stock_codes']), write = may(m.table);
  let q: any = supabase.from(m.table).select('*').limit(1000);
  for (const k of new Set([...m.order.split(','), ...m.pk])) q = q.order(k); // rows keep their place after a save
  const textKeys = m.fields.filter((f) => !f.type || f.type === 'text').map((f) => f.key);
  // a stock code is also found by its full code and by a label number
  if (textKeys.length) q = findWords(q, searchParams.q, m.key === 'stok' ? [...textKeys, 'full_code', 'label_numbers'] : textKeys);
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
  const { count: waiting } = m.key === 'stok' && write && codesConnected()
    ? await supabase.from('stock_codes').select('code', { count: 'exact', head: true }).eq('status', 'draft').eq('attributes->>source', CODE_SOURCE) : { count: 0 };
  const { count: bare } = m.key === 'stok' && write && codesConnected()
    ? await supabase.from('stock_codes').select('code', { count: 'exact', head: true }).eq('status', 'approved').eq('attributes->>source', CODE_SOURCE).is('site_info', null) : { count: 0 };
  const groupsOf = new Map<string, string[]>();
  for (const x of (memberships ?? []) as any[]) groupsOf.set(x.stock_code, [...(groupsOf.get(x.stock_code) ?? []), x.group_code]);
  const { data: files } = m.files ? await supabase.from('attachments').select('id, doc_id, file_name').eq('doc_type', 'doc_template').limit(2000) : { data: [] };
  const groups = Array.from(new Set(MASTERS.map((x) => x.group)));
  const keyOf = (r: any) => String(r.id ?? m.pk.map((k) => r[k]).join('|'));
  const sel = searchParams.e ? ((rows ?? []) as any[]).find((r) => keyOf(r) === searchParams.e) : undefined;
  const isNew = searchParams.new === '1' && !m.tree;
  const here = (extra: Record<string, string> = {}) => `/app/master-data?${new URLSearchParams({ t: m.key, ...(searchParams.q ? { q: searchParams.q } : {}), ...extra })}`;
  // The list shows what tells one row from another; everything else stands in the form of the row.
  const cols = m.fields.length <= 6 ? m.fields : m.fields.filter((fd) => fd.type !== 'image' && fd.type !== 'area' && fd.type !== 'multi').slice(0, 6);
  const optsOf = (fd: (typeof m.fields)[number]) => fd.options ?? (fd.ref ? opts[fd.ref] : undefined);
  const shown = (fd: (typeof m.fields)[number], v: any) => {
    if (fd.type === 'bool') return v ? '✓' : <span className="text-muted">—</span>;
    if (v === null || v === undefined || v === '') return <span className="text-muted">—</span>;
    if (fd.type === 'image') return <img src={v} alt={fd.label} className="h-8 w-8 object-contain" />;
    if (fd.type === 'num') return fmtNum(v);
    const o = optsOf(fd);
    return (Array.isArray(v) ? v : [v]).map((x) => o?.find(([k]) => k === String(x))?.[1] ?? String(x)).join(', ');
  };
  const F = ({ fd, v }: { fd: (typeof m.fields)[number]; v?: any }) => {
    const o = optsOf(fd);
    // Without an explicit default a new row's box stays ticked only for the "active" kind of field.
    if (fd.type === 'bool') return <label className="flex items-center gap-2 self-end pb-2 text-[13px]"><input type="checkbox" name={fd.key} defaultChecked={v ?? fd.def ?? fd.key === 'is_active'} />{fd.label}</label>;
    if (sel && m.pk.includes(fd.key) && fd.key !== 'id') return <div><span className="label">{fd.label}</span><input type="hidden" name={fd.key} value={v ?? ''} /><p className="py-1.5 font-mono text-[13px]">{v}</p></div>;
    return (
      <Field label={fd.label} required={fd.required} wide={fd.type === 'area'}>
        {fd.type === 'multi' ? <select multiple size={4} name={fd.key} defaultValue={v ?? []} className="input">{(o ?? []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          : fd.type === 'image' ? <span className="flex items-center gap-2">{v && <img src={v} alt={fd.label} className="h-8 w-8 object-contain" />}<input type="file" name={fd.key} accept="image/png,image/jpeg,image/webp,image/gif" className="min-w-0 text-[12px]" /></span>
          : fd.type === 'area' ? <textarea name={fd.key} defaultValue={v ?? ''} rows={3} className="input" />
          : o ? <Select name={fd.key} defaultValue={v ?? ''} className="input"><option value="">—</option>{o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          : <input name={fd.key} defaultValue={fd.type === 'num' ? numberInput(v) : v ?? ''} inputMode={fd.type === 'num' ? 'decimal' : undefined} required={fd.required} className="input" />}
      </Field>);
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
        <div className="min-w-0 flex-1 space-y-4">
        {isNew && write && m.key === 'stok' && (
          <Section title={tx('New record: {table}', { table: m.title })} sub={tx('Describe the material; its code comes back. If it has none, malzemekodu.com makes one and records your company as the first to ask.')} action={<Link href={here()} className="btn-ghost !py-1">{tx('Close')}</Link>}>
            {codesConnected() ? <CodeRequest><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{m.fields.filter((fd) => !FROM_SITE.includes(fd.key)).map((fd) => <F key={fd.key} fd={fd} />)}</div></CodeRequest> : <p className="text-[13px] text-muted">{tx('Not connected yet: an administrator has to add the key of malzemekodu.com (MALZEMEKODU_API_KEY) to the server settings.')}</p>}
          </Section>)}
        {(sel || (isNew && write && m.key !== 'stok')) && (
          <Section title={sel ? tx('Change: {name}', { name: String(sel.name ?? sel.title ?? sel.description ?? sel[m.pk[0]]) }) : tx('New record: {table}', { table: m.title })} action={<Link href={here()} className="btn-ghost !py-1">{tx('Close')}</Link>}>
            <May write={write}>
            <form key={sel ? keyOf(sel) : 'new'} action={saveMaster}>
              <input type="hidden" name="_m" value={m.key} /><input type="hidden" name="_back" value={here()} />
              {sel && (m.pk.includes('id') ? <input type="hidden" name="_id" value={sel.id} /> : m.pk.length === 1 && <input type="hidden" name="_code" value={sel[m.pk[0]]} />)}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{m.fields.map((fd) => <F key={fd.key} fd={fd} v={sel?.[fd.key]} />)}</div>
              <button className="btn-gold mt-3">{tx('Save')}</button>
            </form>
            {sel && <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border/70 pt-3 text-[12px] text-muted">
              {m.files && <form action={uploadTemplateFile} className="flex flex-wrap items-center gap-2"><input type="hidden" name="doc_id" value={sel.id} /><input type="file" name="file" required aria-label={tx('File')} className="text-[12px]" /><button className="btn-ghost !py-1">{tx('Upload')}</button></form>}
              {m.audit && sel.updated_at && <span>{tx('Last change: {who} · {day}', { who: names.get(sel.updated_by) ?? '—', day: fmtDay(sel.updated_at) })}</span>}
              <form action={deleteMaster} className="ms-auto"><input type="hidden" name="_m" value={m.key} /><input type="hidden" name="_back" value={here()} />{m.pk.map((k) => <input key={k} type="hidden" name={'_pk_' + k} value={sel[k]} />)}<DeleteButton what={sel.name ?? sel.title ?? sel.code} className="text-[12px] text-danger">{tx('Delete')}</DeleteButton></form>
            </div>}
            </May>
          </Section>)}
        <section className="card overflow-x-auto p-4">
          <div className="flex flex-wrap items-center gap-2"><div className="flex-1"><p className="text-lg font-semibold">{m.title}</p><p className="text-[12px] text-muted">{m.desc}</p></div>
            <form><input type="hidden" name="t" value={m.key} /><input name="q" defaultValue={searchParams.q} placeholder={tx('Search')} className="input !py-1" /></form>
            {write && !m.tree && <Link href={here({ new: '1' })} className="btn-gold !py-1">{tx('Add')}</Link>}</div>
          {m.sheet && SHEETS[m.key] && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a href={`/api/template/${m.key}`} className="btn-ghost !py-1">{tx('Download Excel template')}</a>
              <May write={write} hide><form action={uploadSheet} className="flex flex-wrap items-center gap-2"><input type="hidden" name="_m" value={m.key} /><input type="file" name="file" accept=".csv,.txt" required aria-label={tx('File')} className="text-[12px]" /><button className="btn-ghost !py-1">{m.key === 'ambar' ? tx('Bulk upload (warehouses & locations)') : tx('Upload')}</button></form></May>
            </div>
          )}
          {m.key === 'stok' && write && <p className="mt-2 text-[12px] text-muted">{tx('In the file, leave the code of a new material empty: malzemekodu.com gives it. A code that is not from there is refused.')}</p>}
          {!!waiting && <form action={refreshRequestedCodes} className="mt-3"><button className="btn-ghost !py-1">{tx('Ask about codes waiting for approval ({n})', { n: waiting })}</button></form>}
          {!!bare && <FillSiteCodes waiting={bare} label={tx('Fetch full codes and label numbers ({n})', { n: bare })} busy={tx('Fetching, codes left:')} />}
          {m.key === 'stok' && (
            <May write={may('stock_codes')}><form id="bulk" action={deleteMaterials} className="mt-3 flex flex-wrap items-center gap-2">
              <select multiple size={3} name="groups" aria-label={tx('Material groups')} className="input !w-64 !py-1">{((groupList ?? []) as any[]).map((g) => <option key={g.code} value={g.code}>{g.code} · {g.name}</option>)}</select>
              <button formAction={printLabels} className="btn-ghost !py-1">{tx('Print labels')}</button>
              <button formAction={assignGroups} className="btn-ghost !py-1">{tx('Assign to material group(s)')}</button>
              <ConfirmButton title={tx('Delete the selected materials?')} message={tx('This cannot be undone.')} className="btn-danger !py-1">{tx('Delete all selected')}</ConfirmButton>
            </form></May>
          )}
          {m.tree ? <Tree rows={(rows ?? []) as any[]} /> : <table className="tbl mt-3">
            <thead><tr>{m.key === 'stok' && <th />}{cols.map((fd) => <th key={fd.key} className={fd.type === 'num' ? 'text-end' : ''}>{fd.label}</th>)}{m.key === 'stok' && <th>{tx('Groups')}</th>}{m.files && <th>{tx('File')}</th>}<th /></tr></thead>
            <tbody>
              {((rows ?? []) as any[]).map((r) => (
                <tr key={keyOf(r)} className={sel === r ? 'bg-surface-2/60' : ''}>
                  {m.key === 'stok' && <td><input type="checkbox" form="bulk" name="sel" value={r.code} aria-label={r.code} /></td>}
                  {cols.map((fd) => <td key={fd.key} className={fd.type === 'num' ? 'num' : m.pk.includes(fd.key) ? 'font-mono' : 'break-words'}>{m.key === 'stok' && fd.key === 'code'
                    ? <Link href={`/app/master-data/code/${encodeURIComponent(r.code)}`} className="hover:underline"><SiteCode code={r.code} full={r.full_code} /></Link>
                    : shown(fd, r[fd.key])}</td>)}
                  {m.key === 'stok' && <td><div className="flex flex-wrap gap-1">{(groupsOf.get(r.code) ?? []).map((g) => <May key={g} write={may('stock_codes')}><form key={g} action={removeFromGroup}><input type="hidden" name="stock_code" value={r.code} /><input type="hidden" name="group_code" value={g} /><button className="pill border-border font-mono" title={tx('Remove from group')}>{g} ×</button></form></May>)}</div></td>}
                  {m.files && <td>{((files ?? []) as any[]).filter((a) => a.doc_id === r.id).map((a) => <a key={a.id} href={`/api/file/${a.id}`} className="block break-all text-[12px] text-gold">{a.file_name}</a>)}</td>}
                  <td className="text-end"><Link href={here({ e: keyOf(r) })} className="text-[12px] text-gold">{tx('Edit')}</Link></td>
                </tr>))}
            </tbody>
          </table>}
          <p className="mt-2 text-[11px] text-muted">{tx('{n} records. Press Edit on a row to see and change all its fields.', { n: rows?.length ?? 0 })}</p>
        </section>
        </div>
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
