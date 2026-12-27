import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { FileText, Lock, Unlock, Filter, X } from 'lucide-react';
import { dccPage, curProject } from '@/lib/dcc-server';
import { loadCfg, outcomeOf, ATTR_KEYS } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DCC_BASE, EVENT, fileSize } from '@/lib/dcc';
import { DHead, Tag, Menu, MSubmit, MItem, MSep, Btn, Ok, qs, arr } from '../kit';
import SelectAll from '../SelectAll';
import { bulkDocs, autoUpdateTargets } from '../doc-actions';
import { saveSearch, deleteSearch } from '../mail-actions';
import ActionButton from '@/components/ActionButton';
import DeleteButton from '@/components/DeleteButton';
import { findWords } from '@/lib/find-words';

const COLS = L<[string, string][]>([
  ['file', 'File'], ['lock', 'Lock status'], ['number', 'Document no.'], ['title', 'Title'], ['rev', 'Revision'], ['version', 'Version'], ['status', 'Status'], ['discipline', 'Discipline'], ['type', 'Type'],
  ['review', 'Review outcome'], ['date', 'Rev. date'], ['modified', 'Registered on'], ['by', 'Registered by'], ['org', 'Owner company'], ['author', 'Author'], ['category', 'Category'],
  ['print', 'Print size'], ['vendor', 'Vendor document no.'], ['package', 'Package no.'], ['tag', 'Tag number'], ['wps', 'WPS'],
  ...ATTR_KEYS.doc.map((k) => [k, k] as [string, string]),
]);
const DEF = ['file', 'lock', 'number', 'title', 'rev', 'status', 'discipline', 'type', 'review', 'date', 'org'];
const PER = 100;

type SP = { q?: string; st?: string; disc?: string; type?: string; cat?: string; rs?: string; view?: string; allv?: string; inuse?: string; cols?: string | string[]; sort?: string; page?: string; activity?: string; ok?: string; filters?: string; a1?: string; vendor?: string };

/** Register (Aconex Search – Document Register): search + all filters, Add / Transmit / Tools / Reports, column choice, saved searches. */
export default async function Register(props: { searchParams: Promise<SP> }) {
  const sp = await props.searchParams;
  const { supabase: s, user, org } = await dccPage();
  const p = await curProject();
  const cfg = await loadCfg(s, p || null);
  const view = sp.view === 'received' || sp.view === 'mine' ? sp.view : 'all';
  const cols = arr(sp.cols).length ? arr(sp.cols) : DEF;
  const has = (k: string) => cols.includes(k);
  const page = Math.max(1, Number(sp.page) || 1);

  let dq: any = s.from('dc_documents').select('id, number, title, discipline, doc_type, wps_code, area, status, locked, locked_by, current_rev_id, owner_org_id, confidential, updated_at, project_id, projects(job_no), dc_orgs(code, name)').limit(3000);
  if (p) dq = dq.eq('project_id', p);
  if (view === 'mine') dq = dq.eq('owner_org_id', org.id);
  if (view === 'received') dq = dq.neq('owner_org_id', org.id);
  if (sp.inuse !== 'all') dq = dq.eq('status', sp.inuse === 'void' ? 'void' : 'active');
  if (sp.disc) dq = dq.eq('discipline', sp.disc);
  if (sp.type) dq = dq.eq('doc_type', sp.type);
  dq = findWords(dq, sp.q, ['number', 'title', 'wps_code']);
  dq = dq.order(sp.sort === 'title' ? 'title' : sp.sort === 'modified' ? 'updated_at' : 'number', { ascending: sp.sort !== 'modified' });
  const { data: docs } = await dq;
  const ids = (docs ?? []).map((d: any) => d.id);
  const [{ data: revs }, { data: saved }, { data: act }] = await Promise.all([
    ids.length ? s.from('dc_revisions').select('id, document_id, rev, version, state, placeholder, doc_status, review_code, review_status, revision_date, created_at, file_name, size_bytes, author, category, print_size, vendor_doc_no, package_no, tag_no, attrs, created_by, profiles!dc_revisions_created_by_fkey(first_name, last_name, email)').in('document_id', ids.slice(0, 1500)).neq('state', 'void').order('created_at', { ascending: false }) : Promise.resolve({ data: [] as any[] }),
    s.from('dc_saved_searches').select('id, name, query').eq('module', 'documents').order('name'),
    sp.activity ? s.from('dc_doc_events').select('id, event, detail, at, document_id, revision_id, dc_documents(number, title), dc_revisions(rev), profiles(first_name, last_name, email)').order('at', { ascending: false }).limit(40) : Promise.resolve({ data: null }),
  ]);
  type Row = { d: any; r: any };
  let rows: Row[] = [];
  for (const d of (docs ?? []) as any[]) {
    const rs = (revs ?? []).filter((r: any) => r.document_id === d.id);
    if (!rs.length) continue;
    if (sp.allv === '1') rs.forEach((r: any) => rows.push({ d, r }));
    else rows.push({ d, r: rs.find((r: any) => r.id === d.current_rev_id) ?? rs[0] });
  }
  if (sp.st) rows = rows.filter((x) => x.r.doc_status === sp.st);
  if (sp.cat) rows = rows.filter((x) => x.r.category === sp.cat);
  if (sp.rs === 'in_review') rows = rows.filter((x) => x.r.review_status === 'in_review');
  else if (sp.rs) rows = rows.filter((x) => x.r.review_code === sp.rs);
  if (sp.vendor) { const v = sp.vendor.toLowerCase(); rows = rows.filter((x) => (x.r.vendor_doc_no ?? '').toLowerCase().includes(v) || (x.r.tag_no ?? '').toLowerCase().includes(v) || (x.r.package_no ?? '').toLowerCase().includes(v)); }
  if (sp.a1) { const v = sp.a1.toLowerCase(); rows = rows.filter((x) => Object.values(x.r.attrs ?? {}).some((a: any) => String(a).toLowerCase().includes(v))); }
  const total = rows.length;
  const shown = rows.slice((page - 1) * PER, page * PER);
  const base: Record<string, any> = { ...sp, ok: undefined, page: undefined, activity: undefined };
  const current = qs(base, {}).slice(1);
  const chips: [string, string, string][] = [
    ...(sp.st ? [['st', tx('Status'), cfg.lbl('doc_status', sp.st)] as [string, string, string]] : []),
    ...(sp.disc ? [['disc', tx('Discipline'), cfg.lbl('discipline', sp.disc)] as [string, string, string]] : []),
    ...(sp.type ? [['type', tx('Type'), cfg.lbl('doc_type', sp.type)] as [string, string, string]] : []),
    ...(sp.cat ? [['cat', tx('Category'), cfg.lbl('category', sp.cat)] as [string, string, string]] : []),
    ...(sp.rs ? [['rs', tx('Review status'), sp.rs === 'in_review' ? tx('in review') : outcomeOf(cfg.defSet, sp.rs)?.label ?? sp.rs] as [string, string, string]] : []),
    ...(sp.vendor ? [['vendor', tx('Vendor / package / tag'), sp.vendor] as [string, string, string]] : []),
    ...(sp.a1 ? [['a1', tx('Attribute'), sp.a1] as [string, string, string]] : []),
  ];
  const sel = (k: keyof SP, list: string, label: string) => (
    <div><label htmlFor={`f-${k}`} className="label">{label}</label>
      <select id={`f-${k}`} name={k} defaultValue={(sp[k] as string) ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option>{cfg.list(list).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></div>
  );

  return (
    <div>
      <DHead title={tx('Search · Register')} sub={tx('{org} register: documents uploaded by your company + revisions received by transmittal', { org: org.name })}
        left={<Link href={qs(base, { activity: '1' })} className="inline-flex h-8 items-center rounded-md border border-border px-3 text-[13px] hover:bg-surface-2">{tx('Document activity')}</Link>}
        right={<Btn href={`${DCC_BASE}/documents/upload`} gold>{tx('Add document')}</Btn>} />
      {sp.ok && <Ok>{/^\d+$/.test(sp.ok) ? tx('{n} documents entered into the register.', { n: sp.ok }) : tx('Saved.')}</Ok>}

      {act && (
        <div className="mx-4 mt-3 overflow-hidden rounded-2xl border border-border bg-surface shadow-xl sm:mx-6">
          <div className="flex items-center justify-between bg-ink px-4 py-2 text-[13px] text-canvas"><span>{tx('Recent document activity')}</span><Link href={qs(base, {})} aria-label={tx('Close')}><X size={15} /></Link></div>
          <ul className="max-h-80 divide-y divide-border overflow-auto">
            {(act ?? []).map((e: any) => (
              <li key={e.id} className="flex items-start gap-3 px-4 py-2 text-[13px]">
                <FileText size={14} className="mt-0.5 text-muted" />
                <div className="min-w-0 flex-1"><Link href={`${DCC_BASE}/documents/${e.document_id}`} className="font-medium text-gold">{e.dc_documents?.number}{e.dc_revisions?.rev ? ` : ${e.dc_revisions.rev}` : ''}</Link>
                  <p className="text-[12px] text-muted">{EVENT[e.event] ?? e.event}{e.detail ? ` · ${e.detail}` : ''} · {e.profiles ? displayName(e.profiles) : ''}</p></div>
                <span className="shrink-0 text-[11px] text-muted">{fmtDateTime(e.at)}</span>
              </li>
            ))}
            {!(act ?? []).length && <li className="px-4 py-6 text-center text-[13px] text-muted">{tx('No activity yet.')}</li>}
          </ul>
        </div>
      )}

      <div className="space-y-3 p-4 sm:p-6">
        <form className="card space-y-3 bg-surface-2/40 p-3">
          {cols.map((c) => <input key={c} type="hidden" name="cols" value={c} />)}
          <div className="flex flex-wrap gap-2">
            <label htmlFor="d-q" className="sr-only">{tx('Search')}</label>
            <input id="d-q" name="q" defaultValue={sp.q} placeholder={tx('Document no., title or WPS')} className="input h-9 min-w-[240px] flex-1" />
            <details className="group relative" open={sp.filters === '1'}>
              <summary className="flex h-9 cursor-pointer list-none items-center gap-1 rounded-md border border-border bg-surface px-3 text-[13px] text-gold"><Filter size={13} />{tx('All search filters')}</summary>
              <input type="hidden" name="filters" value="1" />
              <div className="absolute end-0 z-30 mt-2 grid w-[min(720px,90vw)] gap-2 rounded-2xl border border-border bg-surface p-4 shadow-2xl sm:grid-cols-3">
                {sel('st', 'doc_status', tx('Status'))}{sel('disc', 'discipline', tx('Discipline'))}{sel('type', 'doc_type', tx('Type'))}{sel('cat', 'category', tx('Category'))}
                <div><label htmlFor="f-rs" className="label">{tx('Review status')}</label><select id="f-rs" name="rs" defaultValue={sp.rs ?? ''} className="input h-9 py-1"><option value="">{tx('All')}</option><option value="in_review">{tx('In review')}</option>{(cfg.defSet?.labels ?? []).map((l) => <option key={l.code} value={l.code}>{l.code} · {l.label}</option>)}</select></div>
                <div><label htmlFor="f-v" className="label">{tx('Document register')}</label><select id="f-v" name="view" defaultValue={view} className="input h-9 py-1"><option value="all">{tx('All')}</option><option value="mine">{tx('My company\'s documents')}</option><option value="received">{tx('Received by transmittal')}</option></select></div>
                <div><label htmlFor="f-u" className="label">{tx('Usage')}</label><select id="f-u" name="inuse" defaultValue={sp.inuse ?? ''} className="input h-9 py-1"><option value="">{tx('In use')}</option><option value="void">{tx('Retired documents')}</option><option value="all">{tx('Any')}</option></select></div>
                <div><label htmlFor="f-vd" className="label">{tx('Vendor doc no. / package / tag')}</label><input id="f-vd" name="vendor" defaultValue={sp.vendor} className="input h-9 py-1" /></div>
                <div><label htmlFor="f-a1" className="label">{tx('Attributes')} ({ATTR_KEYS.doc.map((k) => cfg.attr(k)).join(', ')})</label><input id="f-a1" name="a1" defaultValue={sp.a1} className="input h-9 py-1" /></div>
                <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="allv" value="1" defaultChecked={sp.allv === '1'} />{tx('Show all revisions and versions')}</label>
              </div>
            </details>
            <button className="h-9 rounded-md bg-ink px-5 text-[13px] font-semibold text-canvas">{tx('Search')}</button>
            <Menu label={tx('Saved searches')} align="right">
              {(saved ?? []).map((x) => (
                <div key={x.id} className="flex items-center gap-1"><MItem href={`?${x.query}`}>{x.name}</MItem>
                  <DeleteButton formAction={deleteSearch} name="id" value={x.id} what={x.name} label={tx('Delete {name}', { name: x.name })} className="ms-auto px-2 text-muted hover:text-danger"><X size={12} /></DeleteButton></div>
              ))}
              {!(saved ?? []).length && <p className="px-3 py-2 text-[12px] text-muted">{tx('No saved searches.')}</p>}
            </Menu>
            <Link href="?" className="self-center text-[13px] text-muted hover:text-ink">{tx('Clear filters')}</Link>
          </div>
          {chips.length > 0 && <div className="flex flex-wrap gap-1.5">{chips.map(([k, l, v]) => <Link key={k} href={qs(base, { [k]: undefined })} className="chip hover:border-danger/50">{l}: <b className="text-ink">{v}</b><X size={11} /></Link>)}</div>}
        </form>
        <details className="text-[13px]">
          <summary className="cursor-pointer text-gold">{tx('Save this search (Save Search As…)')}</summary>
          <form action={saveSearch} className="mt-2 flex gap-2"><input type="hidden" name="module" value="documents" /><input type="hidden" name="query" value={current} />
            <label htmlFor="ss-n" className="sr-only">{tx('Search name')}</label><input id="ss-n" name="name" required placeholder={tx('e.g. Mechanical · awaiting approval')} className="input h-9 w-72 py-1" /><button className="btn-ghost h-9 py-1">{tx('Save')}</button></form>
        </details>

        <form method="get">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Menu label={tx('Add document')}>
              <MItem href={`${DCC_BASE}/documents/upload`}>{tx('Upload new document')}</MItem>
              <MItem href={`${DCC_BASE}/documents/upload?placeholder=1`}>{tx('Add placeholder (no file)')}</MItem>
              <MSep />
              <MSubmit formAction={`${DCC_BASE}/documents/upload`}>{tx('Update selected document (new revision)')}</MSubmit>
            </Menu>
            <Menu label={tx('Transmit')}>
              <MSubmit formAction={`${DCC_BASE}/mail/new`}>{tx('Create transmittal')}</MSubmit>
              <MSubmit formAction={autoUpdateTargets}>{tx('Send current revision to holders of old ones')}</MSubmit>
              <MSubmit formAction={`${DCC_BASE}/workflows/new`}>{tx('Start workflow')}</MSubmit>
            </Menu>
            <Menu label={tx('Tools')}>
              <MSubmit formAction={bulkDocs} name="op" value="lock">{tx('Lock (others cannot update)')}</MSubmit>
              <MSubmit formAction={bulkDocs} name="op" value="unlock">{tx('Unlock')}</MSubmit>
              <MSep />
              <MSubmit formAction={bulkDocs} name="op" value="void" danger>{tx('Retire')}</MSubmit>
              <MSubmit formAction={bulkDocs} name="op" value="restore">{tx('Put back in use')}</MSubmit>
            </Menu>
            <Menu label={tx('Reports')}>
              <MItem href={`/api/dcc/export?kind=register${p ? `&p=${p}` : ''}`}>{tx('Register (MDR) · Excel / CSV')}</MItem>
              <MItem href={`/api/dcc/export?kind=transmittals${p ? `&p=${p}` : ''}`}>{tx('Transmittal report · Excel / CSV')}</MItem>
            </Menu>
            <Menu label={tx('Columns')}>
              <div className="grid max-h-80 gap-0.5 overflow-auto p-2">
                {COLS.map(([k, l]) => <Link key={k} href={qs(base, { cols: undefined }) + (has(k) ? cols.filter((c) => c !== k) : [...cols, k]).map((c) => `&cols=${c}`).join('')} className="flex items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-surface-2"><input type="checkbox" readOnly checked={has(k)} tabIndex={-1} aria-hidden />{k.startsWith('doc_attr') ? cfg.attr(k) : l}</Link>)}
              </div>
            </Menu>
            <SelectAll name="revs" />
            <span className="ms-auto text-[12px] text-muted">{tx('{n} results', { n: total })}{total > PER ? ` · ${tx('page {n}', { n: page })}` : ''}</span>
          </div>
          <div className="card overflow-x-auto">
            <table className="tbl tbl-sticky min-w-full">
              <thead><tr><th className="w-8" />
                {has('file') && <th>{tx('File')}</th>}{has('lock') && <th>{tx('Lock status')}</th>}
                {has('number') && <th><Link href={qs(base, { sort: 'number' })}>{tx('Document no.')}</Link></th>}{has('title') && <th><Link href={qs(base, { sort: 'title' })}>{tx('Title')}</Link></th>}
                {has('rev') && <th>Rev</th>}{has('version') && <th>{tx('Version')}</th>}{has('status') && <th>{tx('Status')}</th>}{has('discipline') && <th>{tx('Discipline')}</th>}{has('type') && <th>{tx('Type')}</th>}
                {has('review') && <th>{tx('Review status')}</th>}{has('date') && <th>{tx('Rev. date')}</th>}{has('modified') && <th><Link href={qs(base, { sort: 'modified' })}>{tx('Registered on')}</Link></th>}{has('by') && <th>{tx('Registered by')}</th>}
                {has('org') && <th>{tx('Owner')}</th>}{has('author') && <th>{tx('Author')}</th>}{has('category') && <th>{tx('Category')}</th>}{has('print') && <th>{tx('Printing')}</th>}{has('vendor') && <th>{tx('Vendor no.')}</th>}
                {has('package') && <th>{tx('Package')}</th>}{has('tag') && <th>Tag</th>}{has('wps') && <th>WPS</th>}{ATTR_KEYS.doc.filter(has).map((k) => <th key={k}>{cfg.attr(k)}</th>)}
              </tr></thead>
              <tbody>
                {shown.map(({ d, r }) => {
                  const oc = r.review_code ? outcomeOf(cfg.defSet, r.review_code) : null;
                  const old = r.id !== d.current_rev_id && r.state === 'superseded';
                  return (
                    <tr key={r.id} className={d.status === 'void' || old ? 'text-muted' : ''}>
                      <td><input type="checkbox" name="revs" value={r.id} aria-label={tx('Select {name}', { name: d.number })} /></td>
                      {has('file') && <td>{r.file_name ? <a href={`/api/dcc/file/${r.id}`} title={`${r.file_name} · ${fileSize(r.size_bytes)}`}><FileText size={15} className="text-danger" /></a> : <span className="text-[10px] uppercase text-muted" title={tx('Placeholder')}>—</span>}</td>}
                      {has('lock') && <td>{d.locked ? <Lock size={13} className="text-warn" /> : <Unlock size={13} className="text-muted/50" />}</td>}
                      {has('number') && <td className="whitespace-nowrap font-mono text-[12px]"><Link href={`${DCC_BASE}/documents/${d.id}`} className="text-ink hover:text-gold">{d.number}</Link></td>}
                      {has('title') && <td className="min-w-[160px] max-w-[340px]"><Link href={`${DCC_BASE}/documents/${d.id}`} title={r.title ?? d.title} className="line-clamp-2 text-gold hover:underline">{r.title ?? d.title}</Link>{d.confidential && <span className="text-[11px] text-muted">{tx('confidential')}</span>}</td>}
                      {has('rev') && <td className="font-semibold">{r.rev}</td>}
                      {has('version') && <td>{r.version}</td>}
                      {has('status') && <td className="text-[13px]">{r.placeholder ? <Tag tone="muted">{tx('Placeholder')}</Tag> : cfg.lbl('doc_status', r.doc_status)}</td>}
                      {has('discipline') && <td className="text-[13px]">{cfg.lbl('discipline', d.discipline)}</td>}
                      {has('type') && <td className="text-[13px]">{cfg.lbl('doc_type', d.doc_type)}</td>}
                      {has('review') && <td className="max-w-[120px] [&_span]:!whitespace-normal">{r.review_status === 'in_review' ? <Tag tone="warn">{tx('In review')}</Tag> : oc ? <Tag tone={oc.color} title={oc.label}>{oc.code} · {oc.label}</Tag> : ''}</td>}
                      {has('date') && <td className="max-w-[110px] text-[13px]">{fmtDate(r.revision_date)}</td>}
                      {has('modified') && <td className="max-w-[110px] text-[13px]">{fmtDate(r.created_at)}</td>}
                      {has('by') && <td className="text-[13px]">{r.profiles ? displayName(r.profiles) : ''}</td>}
                      {has('org') && <td className="text-[13px]">{d.owner_org_id === org.id ? tx('Us') : d.dc_orgs?.name}</td>}
                      {has('author') && <td className="text-[13px]">{r.author}</td>}
                      {has('category') && <td className="text-[13px]">{cfg.lbl('category', r.category)}</td>}
                      {has('print') && <td className="text-[13px]">{r.print_size}</td>}
                      {has('vendor') && <td className="text-[13px]">{r.vendor_doc_no}</td>}
                      {has('package') && <td className="text-[13px]">{r.package_no}</td>}
                      {has('tag') && <td className="text-[13px]">{r.tag_no}</td>}
                      {has('wps') && <td className="text-[13px]">{d.wps_code}</td>}
                      {ATTR_KEYS.doc.filter(has).map((k) => <td key={k} className="text-[13px]">{r.attrs?.[k]}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && <p className="py-12 text-center text-sm text-muted">{tx('No documents match the search.')} <Link href={`${DCC_BASE}/documents/upload`} className="text-gold">{tx('Add documents')}</Link>.</p>}
          </div>
        </form>
        {total > PER && (
          <div className="flex items-center justify-end gap-2 text-[13px]">
            {page > 1 && <Link href={qs(base, { page: String(page - 1) })} className="btn-ghost h-8 py-1">{tx('← Previous')}</Link>}
            <span>{tx('Page')} {page} / {Math.ceil(total / PER)}</span>
            {page * PER < total && <Link href={qs(base, { page: String(page + 1) })} className="btn-ghost h-8 py-1">{tx('Next →')}</Link>}
          </div>
        )}
        <p className="text-[12px] text-muted">{tx('The only way to send a document to another company is a transmittal: the revision sent lands in the recipient\'s register. A locked document is updated only by the person who locked it. Placeholder: a planned document whose file has not arrived yet.')}</p>
      </div>
    </div>
  );
}
