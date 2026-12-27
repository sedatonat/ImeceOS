import { tx } from '@/lib/tx';
import { dccPage, pickerOptions } from '@/lib/dcc-server';
import { loadCfg } from '@/lib/dcc-config';
import { DCC_BASE } from '@/lib/dcc';
import { DHead, Btn, arr } from '../../kit';
import WfStart from '../../WfStart';

/** Start a workflow (Aconex Start a Workflow): with documents coming from the register, a transmittal or a supplier submission. */
export default async function NewWorkflow(props: { searchParams: Promise<{ revs?: string | string[]; sd?: string; template?: string; parent?: string; step?: string }> }) {
  const sp = await props.searchParams;
  const { supabase: s, org } = await dccPage();
  let revIds = arr(sp.revs);
  let ctx: any = { template_id: sp.template, parent_review: sp.parent, parent_step: sp.step };
  if (sp.sd) {
    const { data: v } = await s.from('vdr_items').select('id, code, title, last_revision_id, dc_sd_packages(number, template_id, supplied_by)').eq('id', sp.sd).maybeSingle();
    if (v) {
      const pkg: any = (v as any).dc_sd_packages;
      if (v.last_revision_id) revIds = [v.last_revision_id];
      ctx = { ...ctx, sd_item: v.id, return_to: pkg?.supplied_by, template_id: sp.template ?? pkg?.template_id ?? undefined, name: `${pkg?.number} · ${v.code} ${v.title}` };
    }
  }
  const { data: rv } = revIds.length ? await s.from('dc_revisions').select('id, rev, doc_status, dc_documents!dc_revisions_document_id_fkey(project_id, number, title, owner_org_id)').in('id', revIds) : { data: [] as any[] };
  const project = (rv ?? [])[0]?.dc_documents?.project_id ?? null;
  const [cfg, opts, { data: tpls }, { data: orgs }] = await Promise.all([
    loadCfg(s, project), pickerOptions(s, project),
    s.from('dc_wf_templates').select('*').eq('status', 'active').order('name'),
    s.from('dc_orgs').select('id, code, name').eq('is_active', true).neq('id', org.id).order('name'),
  ]);
  const docs = (rv ?? []).map((r: any) => ({ id: r.id, number: r.dc_documents?.number, rev: r.rev, title: r.dc_documents?.title, status: cfg.lbl('doc_status', r.doc_status) }));
  const owners = Array.from(new Set((rv ?? []).map((r: any) => r.dc_documents?.owner_org_id)));
  if (!ctx.return_to && owners.length === 1 && owners[0] !== org.id) ctx.return_to = owners[0];
  return (
    <div>
      <DHead title={tx('Start workflow')} sub={tx('{org} · documents go through the template steps in order; each step\'s due date and each document\'s outcome are tracked separately', { org: org.name })} right={<Btn href={`${DCC_BASE}/workflows/templates`}>{tx('Templates')}</Btn>} />
      <WfStart docs={docs} templates={(tpls ?? []).filter((t: any) => !t.project_id || t.project_id === project) as any} options={opts} sets={cfg.sets.map((x) => ({ id: x.id, name: x.name }))}
        reasons={cfg.list('reason_for_issue')} orgs={(orgs ?? []).map((o) => ({ id: o.id, label: `${o.code} · ${o.name}` }))} ctx={ctx} />
    </div>
  );
}
