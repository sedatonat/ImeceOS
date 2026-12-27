import { tx } from '@/lib/tx';
import { dccPage, curProject } from '@/lib/dcc-server';
import { loadCfg, ATTR_KEYS } from '@/lib/dcc-config';
import { DCC_BASE } from '@/lib/dcc';
import { projects } from '../../q';
import { DHead, Btn } from '../../kit';
import Upload, { type UploadInit } from '../../Upload';

const nextRev = (revs: string[]) => {
  if (!revs.length) return '00';
  const last = [...revs].sort((a, b) => a.localeCompare(b, 'tr', { numeric: true })).at(-1)!;
  if (/^\d+$/.test(last)) return String(Number(last) + 1).padStart(last.length, '0');
  if (/^[A-Y]$/i.test(last)) return String.fromCharCode(last.toUpperCase().charCodeAt(0) + 1);
  return '';
};

/** Add / update documents (Aconex Add/Update Documents): new document, new revision of the selected document (?doc= or ?revs=), placeholder (?placeholder=1), supplier submission (?sd=). */
export default async function UploadPage(props: { searchParams: Promise<{ project?: string; doc?: string; revs?: string | string[]; sd?: string; placeholder?: string }> }) {
  const sp = await props.searchParams;
  const { supabase: s, org } = await dccPage();
  const init: UploadInit = { project_id: sp.project || (await curProject()) || undefined, placeholder: sp.placeholder === '1' };
  let title = sp.placeholder === '1' ? tx('Add a placeholder') : tx('Add document');
  let docId = sp.doc;
  if (!docId && sp.revs) {
    const r = Array.isArray(sp.revs) ? sp.revs[0] : sp.revs;
    const { data } = await s.from('dc_revisions').select('document_id').eq('id', r).maybeSingle();
    docId = data?.document_id;
  }
  if (docId) {
    const { data: d } = await s.from('dc_documents').select('id, number, title, discipline, doc_type, project_id, owner_org_id, current_rev_id, dc_revisions!dc_revisions_document_id_fkey(rev, doc_status, id)').eq('id', docId).maybeSingle();
    if (d && d.owner_org_id === org.id) {
      const cur = (d.dc_revisions ?? []).find((r: any) => r.id === d.current_rev_id);
      init.doc = { id: d.id, number: d.number, title: d.title, discipline: d.discipline, doc_type: d.doc_type, status: cur?.doc_status ?? null, next: nextRev(Array.from(new Set((d.dc_revisions ?? []).map((r: any) => r.rev)))) };
      init.project_id = d.project_id; title = tx('Update · {number}', { number: d.number });
    }
  }
  if (sp.sd) {
    const { data: v } = await s.from('vdr_items').select('id, code, title, discipline, doc_type, project_id, rev, document_id, dc_documents(number), dc_sd_packages(number, project_id)').eq('id', sp.sd).maybeSingle();
    if (v) {
      const pkg: any = (v as any).dc_sd_packages;
      init.sd = { id: v.id, code: v.code, title: v.title, number: (v as any).dc_documents?.number ?? null, discipline: v.discipline, doc_type: v.doc_type, project_id: v.project_id ?? pkg?.project_id, next: v.rev ? nextRev([v.rev]) : '', pkg: pkg?.number ?? '' };
      title = tx('Submit supplier document · {pkg} · {code}', { pkg: pkg?.number, code: v.code });
    }
  }
  const cfg = await loadCfg(s, init.project_id ?? null);
  const lists: Record<string, any[]> = {};
  for (const k of ['doc_status', 'discipline', 'doc_type', 'category', 'print_size', 'reason_for_issue']) lists[k] = cfg.list(k);
  return (
    <div>
      <DHead title={title} sub={tx('Into the {org} register · same document no. = new revision (the old one becomes “superseded”)', { org: org.name })} right={<Btn href={`${DCC_BASE}/documents`}>{tx('Document register')}</Btn>} />
      {init.sd && <p className="mx-4 mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[13px] sm:mx-6">{tx('The file you register is sent by transmittal for approval to the company that requested the package, and the item status becomes “Submitted”.')}</p>}
      <Upload projects={await projects(s)} init={init} lists={lists} attrs={ATTR_KEYS.doc.map((k) => ({ key: k, label: cfg.attr(k) }))} />
    </div>
  );
}
