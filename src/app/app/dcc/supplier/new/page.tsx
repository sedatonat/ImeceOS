import { dccPage, pickerOptions, curProject } from '@/lib/dcc-server';
import { DCC_BASE } from '@/lib/dcc';
import { DHead, Btn } from '../../kit';
import Picker from '../../Picker';
import { savePackage } from '../../sd-actions';
import { projects } from '../../q';

/** Tedarikçi doküman paketi (Aconex "Create a new Supplier Documents package"): No · Açıklama · Tedarikçi · Kime gidecek · Transmittal · Süreler · Alıcılar. */
export default async function PackageForm({ searchParams: sp }: { searchParams: { id?: string; po?: string } }) {
  const { supabase: s, org } = await dccPage();
  const k: any = sp.id ? (await s.from('dc_sd_packages').select('*, po(number)').eq('id', sp.id).maybeSingle()).data ?? {} : {};
  const project = k.project_id ?? (curProject() || undefined);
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
      <DHead title={k.id ? `Paket · ${k.number}` : 'Yeni tedarikçi doküman paketi'} sub="Paket kaydedilip etkinleştirildikten sonra istenen dokümanlar eklenir ve tedarikçiden istenir" right={<Btn href={`${DCC_BASE}/supplier`}>Paketler</Btn>} />
      <form action={savePackage} className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        {k.id && <input type="hidden" name="id" value={k.id} />}
        <div className="card space-y-3 p-5">
          <Row l="Proje *" id="p-p"><select id="p-p" name="project_id" defaultValue={project} required className="input">{pj.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></Row>
          <Row l="Paket no *" id="p-n" hint="Firmanızın numaralama kuralı ile (örn. SD-MEC-001)"><input id="p-n" name="number" required defaultValue={k.number ?? `SD-${String((count ?? 0) + 1).padStart(3, '0')}`} className="input sm:w-64" /></Row>
          <Row l="Açıklama" id="p-d"><textarea id="p-d" name="description" rows={2} defaultValue={k.description ?? ''} className="input" placeholder="İstenen doküman grubu: örn. Pompa paketi tedarikçi dokümanları" /></Row>
          <Row l="Tedarikçi firma (Supplied by) *" id="p-s"><select id="p-s" name="supplied_by" defaultValue={k.supplied_by ?? ''} required className="input"><option value="">— seçin —</option>{(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select></Row>
          <Row l="Tedarikçide sunacak kişiler (Send to)"><Picker name="send_to" options={opts} initial={k.send_to ?? []} placeholder="Boş = tedarikçinin doküman kontrolcüleri" /></Row>
          <Row l="Sipariş no (PO)" id="p-po"><input id="p-po" name="po" defaultValue={k.po?.number ?? sp.po ?? ''} className="input sm:w-64" /></Row>
          <Row l="Tedarikçi süresi (gün)" id="p-sd" hint="Reddedilen doküman için tedarikçiye aynı süre yeniden verilir"><input id="p-sd" type="number" name="supplier_days" min={1} defaultValue={k.supplier_days ?? 14} className="input w-32" /></Row>
          <Row l="İnceleme süremiz (gün)" id="p-rd"><input id="p-rd" type="number" name="review_days" min={1} defaultValue={k.review_days ?? 10} className="input w-32" /></Row>
          <Row l="İnceleme şablonu" id="p-t" hint="Sunulan doküman bu iş akışı şablonuyla incelenir"><select id="p-t" name="template_id" defaultValue={k.template_id ?? ''} className="input"><option value="">— seçerken belirlerim —</option>{(tpls ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Row>
          <Row l="Sunumu alacak meslektaşlar"><Picker name="recipients" options={opts} initial={k.recipients ?? []} placeholder="Boş = firmamızın doküman kontrolcüleri" /></Row>
        </div>
        <div className="flex gap-2"><button name="intent" value="draft" className="btn-ghost">Taslak kaydet</button><button name="intent" value="activate" className="btn-gold">Kaydet ve etkinleştir</button></div>
        <p className="text-[12px] text-muted">Taslak paket yalnız firmanızca görülür. Etkin paket tedarikçiye görünür ve geri taslağa alınamaz.</p>
      </form>
    </div>
  );
}
