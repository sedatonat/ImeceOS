import { Select } from '@/components/ui';
import { tx } from '@/lib/tx';
import { dccPage, pickerOptions, curProject } from '@/lib/dcc-server';
import { DCC_BASE } from '@/lib/dcc';
import { DHead, Btn } from '../../kit';
import Picker from '../../Picker';
import { savePackage } from '../../sd-actions';
import { projects } from '../../q';

/** Supplier document package (Aconex "Create a new Supplier Documents package"): No · Description · Vendor · Send to · Transmittal · Periods · Recipients. */
export default async function PackageForm(props: { searchParams: Promise<{ id?: string; po?: string }> }) {
  const sp = await props.searchParams;
  const { supabase: s, org } = await dccPage();
  const k: any = sp.id ? (await s.from('dc_sd_packages').select('*, po(number)').eq('id', sp.id).maybeSingle()).data ?? {} : {};
  const project = k.project_id ?? ((await curProject()) || undefined);
  const [pj, opts, { data: orgs }, { data: tpls }, { count }] = await Promise.all([
    projects(s), pickerOptions(s, project ?? null),
    s.from('dc_orgs').select('id, code, name, kind').eq('is_active', true).neq('id', org.id).order('name'),
    s.from('dc_wf_templates').select('id, name').eq('status', 'active').order('name'),
    s.from('dc_sd_packages').select('id', { count: 'exact', head: true }),
  ]);
  const Row = ({ l, id, children, hint }: { l: string; id?: string; children: React.ReactNode; hint?: string }) => (
    <div className="grid gap-1 sm:grid-cols-[200px_1fr] sm:gap-3"><label htmlFor={id} className="pt-2 text-[13px] text-muted">{l}</label><div>{children}{hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}</div></div>
  );
  return (
    <div>
      <DHead title={k.id ? tx('Package · {number}', { number: k.number }) : tx('New supplier document package')} sub={tx('After the package is saved and activated, the requested documents are added and requested from the vendor')} right={<Btn href={`${DCC_BASE}/supplier`}>{tx('Packages')}</Btn>} />
      <form action={savePackage} className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        {k.id && <input type="hidden" name="id" value={k.id} />}
        <div className="card space-y-3 p-5">
          <Row l={tx('Project *')} id="p-p"><select id="p-p" name="project_id" defaultValue={project} required className="input">{pj.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></Row>
          <Row l={tx('Package no. *')} id="p-n" hint={tx('Using your company\'s numbering rule (e.g. SD-MEC-001)')}><input id="p-n" name="number" required defaultValue={k.number ?? `SD-${String((count ?? 0) + 1).padStart(3, '0')}`} className="input sm:w-64" /></Row>
          <Row l={tx('Description')} id="p-d"><textarea id="p-d" name="description" rows={2} defaultValue={k.description ?? ''} className="input" placeholder={tx('Requested document group: e.g. Pump package vendor documents')} /></Row>
          <Row l={tx('Vendor company (Supplied by) *')} id="p-s"><select id="p-s" name="supplied_by" defaultValue={k.supplied_by ?? ''} required className="input"><option value="">{tx('— select —')}</option>{(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select></Row>
          <Row l={tx('Submitters at the vendor (Send to)')}><Picker name="send_to" options={opts} initial={k.send_to ?? []} placeholder={tx('Empty = the vendor\'s document controllers')} /></Row>
          <Row l={tx('Order no. (PO)')} id="p-po"><input id="p-po" name="po" defaultValue={k.po?.number ?? sp.po ?? ''} className="input sm:w-64" /></Row>
          <Row l={tx('Vendor period (days)')} id="p-sd" hint={tx('For a rejected document the vendor is given the same period again')}><input id="p-sd" type="number" name="supplier_days" min={1} defaultValue={k.supplier_days ?? 14} className="input w-32" /></Row>
          <Row l={tx('Our review period (days)')} id="p-rd"><input id="p-rd" type="number" name="review_days" min={1} defaultValue={k.review_days ?? 10} className="input w-32" /></Row>
          <Row l={tx('Review template')} id="p-t" hint={tx('The submitted document is reviewed with this workflow template')}><Select id="p-t" name="template_id" defaultValue={k.template_id ?? ''} className="input"><option value="">{tx('— I will choose later —')}</option>{(tpls ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Row>
          <Row l={tx('Colleagues who receive the submission')}><Picker name="recipients" options={opts} initial={k.recipients ?? []} placeholder={tx('Empty = our company\'s document controllers')} /></Row>
        </div>
        <div className="flex gap-2"><button name="intent" value="draft" className="btn-ghost">{tx('Save draft')}</button><button name="intent" value="activate" className="btn-gold">{tx('Save and activate')}</button></div>
        <p className="text-[12px] text-muted">{tx('A draft package is seen only by your company. An active package is visible to the vendor and cannot be set back to draft.')}</p>
      </form>
    </div>
  );
}
