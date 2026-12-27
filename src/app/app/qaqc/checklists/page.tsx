import { tx } from '@/lib/tx';
import Link from 'next/link';
import { requireActive } from '@/lib/session';
import { Select, SidePanel } from '@/components/ui';
import { DISC, FORM_TYPE, ITEM_KIND, QC, discLabel, itemsToText, limits } from '@/lib/qaqc';
import { Empty, F, Head, NotInstalled } from '../ui';
import { saveChecklist } from '../actions';

export const dynamic = 'force-dynamic';

/** Checklist templates (ITR / inspection form). Items: nonconforming, measurement (min/max/unit), text, photo; a critical item requires result C. */
export default async function Checklists(props: { searchParams: Promise<{ id?: string; new?: string; ok?: string; err?: string }> }) {
  const sp = await props.searchParams;
  const { supabase } = await requireActive();
  const { data, error } = await supabase.from('qc_checklists').select('*').order('code');
  if (error) return <NotInstalled />;
  const { data: dept } = await supabase.rpc('qc_is_dept');
  const rows = data ?? [];
  const cur = rows.find((r: any) => r.id === sp.id);
  const open = !!cur || !!sp.new;
  return (
    <div className="min-w-0">
      <Head kicker={tx('checklists')} title={tx('Checklist templates')}
        sub={tx('Forms filled in on the phone during inspection. A nonconforming item opens a punch automatically; if a critical item is nonconforming the result is C and an NCR is suggested (Autodesk Build / Dalux automatic task). A list linked to an ITP activity comes along automatically when the request is opened.')}>
        {dept && <Link href={`${QC}/checklists?new=1`} className="btn-gold">{tx('New template')}</Link>}
      </Head>
      <div className="grid gap-3 p-4 sm:p-6 md:grid-cols-2 xl:grid-cols-3">
        {rows.length ? rows.map((c: any) => (
          <Link key={c.id} href={`${QC}/checklists?id=${c.id}`} className={`card block p-4 transition hover:border-layer/60 ${c.is_active ? '' : 'opacity-60'}`}>
            <p className="flex items-center justify-between gap-2"><span className="code">{c.code}</span><span className="chip">{FORM_TYPE[c.form_type]}</span></p>
            <p className="mt-1 font-medium">{c.name}</p>
            <p className="text-[12px] text-muted">{discLabel(c.discipline)} · {c.items.length}{' '}{tx('items ·')}{' '}{c.items.filter((x: any) => x.crit).length}{' '}{tx('critical · v')}{c.version}</p>
            <ul className="mt-2 space-y-0.5 text-[12px] text-muted">{c.items.slice(0, 4).map((it: any, i: number) => <li key={i} className="truncate">• {it.t}{it.k === 'number' ? ` (${limits(it)})` : ''}</li>)}{c.items.length > 4 && <li>…</li>}</ul>
          </Link>)) : <Empty t={tx('No templates')} />}
      </div>
      {open && (
        <SidePanel title={cur ? `${cur.code} · ${cur.name}` : tx('New checklist')} sub={cur ? tx('v{v0} · saving increases the version; open inspections keep their old items', { v0: cur.version }) : undefined} close={`${QC}/checklists`} wide>
          <form action={saveChecklist} className="space-y-3">
            {cur && <><input type="hidden" name="id" value={cur.id} /><input type="hidden" name="version" value={cur.version} /></>}
            <div className="grid grid-cols-2 gap-3">
              <F l={tx('Code')}><input name="code" defaultValue={cur?.code ?? ''} required className="input" placeholder="CIV-RC-01" /></F>
              <F l={tx('Type / kind')}><Select name="form_type" defaultValue={cur?.form_type ?? 'WIR'} className="input">{Object.entries(FORM_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></F>
              <F l={tx('Name')} className="col-span-2"><input name="name" defaultValue={cur?.name ?? ''} required className="input" /></F>
              <F l={tx('Discipline')}><Select name="discipline" defaultValue={cur?.discipline ?? ''} className="input"><option value="">—</option>{DISC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></F>
              <label className="flex items-end gap-2 pb-2 text-[13px]"><input type="checkbox" name="passive" defaultChecked={cur ? !cur.is_active : false} className="h-4 w-4" />{' '}{tx('Inactive')}</label>
            </div>
            <F l={tx('Items · one item per line')}>
              <textarea name="items" rows={14} defaultValue={cur ? itemsToText(cur.items) : tx('! Rebar diameter and count match the drawing | check ! Concrete cover | number | 40 | | mm Stirrup spacing | number | | 150 | mm General view | photo')} className="input font-mono text-[12px]" />
            </F>
            <p className="text-[11px] text-muted">{tx('Format:')}{' '}<code>{tx('text | type | min | max | unit')}</code>{' '}{tx('· type:')}{' '}{Object.entries(ITEM_KIND).map(([k, l]) => `${k} (${l})`).join(', ')}{' '}{tx('· a leading')}{' '}<code>!</code>{' '}{tx('= critical item.')}</p>
            {dept ? <button className="btn-gold">{tx('Save')}</button> : <p className="text-[12px] text-muted">{tx('Only the Quality team changes templates.')}</p>}
          </form>
        </SidePanel>)}
    </div>
  );
}
