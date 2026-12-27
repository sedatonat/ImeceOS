import { canWrite } from '@/lib/rights';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Field, FormBar, FormSection, May } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { URGENCY } from '@/lib/grids';
import { createMr } from '../actions';
import CodePicker from '@/components/CodePicker';
import { procLookups, mergeTypes } from '@/lib/lookups';
import { tx, sys } from '@/lib/tx';
import { only } from '@/lib/only';

/** ?item= and ?unit= fill in the first item, for links from the warehouse pages. */
export default async function NewMr(props: { searchParams: Promise<{ item?: string; unit?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase, user } = await requireActive();
  const may = await canWrite(supabase, ['mr:create']);
  const [{ data: projects }, { data: divs }, { data: coms }, { data: blios }, { data: cats }, { data: people }, { data: wps }, { data: units }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').eq('is_active', true).order('job_no'),
    supabase.from('divisions').select('code, name').order('code'),
    supabase.from('commodity_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('budget_items').select('code, name').order('code'),
    supabase.from('category_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('wps_nodes').select('code, name').order('code').limit(2000),
    supabase.from('units').select('code, name').order('code'),
  ]);
  const lk = await procLookups(supabase);
  const mrTypes = mergeTypes([['MR', tx('MR · material')], ['SR', tx('SR · service')], ['SC', tx('SC · subcontractor')], ['EQ', tx('EQ · equipment')]], lk.mrTypes);
  return (
    <div>
      <PageHead title={tx('New material requisition')} back={{ href: '/app/requisitions', label: tx('Material requisitions') }} kicker={tx('The number is assigned automatically as Job-Div-Type-Commodity-Sequence')} />
      <May write={may('mr:create')}><form action={createMr} className="mx-auto grid max-w-6xl gap-6 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
        {/* Philosophy 2: save with few fields, complete later. Visible: title, project and an optional first item; the rest is under "More details". */}
        <FormSection n={1} title={tx('What do you need?')} hint={tx('Write a short, searchable title and select the project. You can complete the rest later.')}>
          <Field label={tx('Title')} required wide><input name="title" required defaultValue={searchParams.item} placeholder={tx('e.g. Foundation concrete C30/37 — Block B')} className="input" autoFocus /></Field>
          <Field label={tx('Project (Job)')} required wide>
            <select name="project_id" required defaultValue={only(projects)} className="input">
              <option value="" disabled>{tx('Select project')}</option>
              {(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}
            </select>
          </Field>
        </FormSection>
        <FormSection n={2} title={tx('First item')} hint={tx('Optional. Description, quantity and unit are enough; stock code, cost code and price are added in the item list.')} cols={3}>
          <Field label={tx('Item description')}><input name="line_description" defaultValue={searchParams.item} placeholder={tx('e.g. Ready-mix concrete C30/37')} className="input" /></Field>
          <Field label={tx('Qty')}><input name="line_qty" inputMode="decimal" placeholder={tx('e.g. 120')} className="input" /></Field>
          <Field label={tx('Unit')}><select name="line_unit" defaultValue={(units ?? []).some((u) => u.code === searchParams.unit) ? searchParams.unit : 'EA'} className="input">{(units ?? []).map((u) => <option key={u.code} value={u.code}>{u.code} · {sys(u.name)}</option>)}</select></Field>
        </FormSection>
        <details className="group border-t border-border/70 py-4">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[14px] font-semibold"><span aria-hidden className="text-muted transition group-open:rotate-90">›</span>{tx('More details')}{' '}<span className="text-[12px] font-normal text-muted">{tx('WPS, ROS, urgency, type, budget item, requester')}</span></summary>
          <div className="mt-4">
          <FormSection title={tx('Where does it belong?')} hint={tx('Procurement starts from the WPS (P-01): entering the WPS before sending for approval is recommended. BLIO is locked once sent for approval; only cost codes of this BLIO can be chosen on items.')}>
            <Field label="WPS" hint={tx('Work package code, e.g. 03.2.1')}><input name="wps_code" list="dl-wps" autoComplete="off" className="input font-mono" /><datalist id="dl-wps">{(wps ?? []).map((w: any) => <option key={w.code} value={w.code}>{sys(w.name)}</option>)}</datalist></Field>
            <Field label={tx('B.L.I.O (budget item)')}><select name="budget_item" className="input"><option value="">—</option>{(blios ?? []).map((b) => <option key={b.code} value={b.code}>{b.code} · {sys(b.name)}</option>)}</select></Field>
          </FormSection>
          <FormSection title={tx('When and how urgent?')} hint={tx('ROS: the date the material must be on site. A justification is required for urgent and critical requisitions.')}>
            <Field label={tx('ROS (required on site)')}><DateField name="ros_date" className="input" /></Field>
            <Field label={tx('Urgency')}><select name="urgency" className="input">{URGENCY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Urgency justification')} wide><input name="urgency_reason" placeholder={tx('Urgent / critical only')} className="input" /></Field>
          </FormSection>
          <FormSection title={tx('Type and description')}>
            <Field label={tx('Item type')}><select name="mr_type" className="input">{mrTypes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tx('Category')}><select name="category_code" className="input"><option value="">—</option>{(cats ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {sys(c.name)}</option>)}</select></Field>
            <Field label={tx('Description')} wide><textarea name="remarks" rows={3} placeholder={tx('Technical requirements, brand preference, delivery notes')} className="input" /></Field>
          </FormSection>
          <FormSection title={tx('Requester and number')} hint={tx('The sequence number is assigned among requisitions with the same job, division, type and commodity.')} cols={3}>
            <Field label={tx('Requester')} wide><select name="originator" defaultValue={user.id} className="input">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select></Field>
            <Field label={tx('Division (Div)')}><select name="division" defaultValue="200" className="input">{(divs ?? []).map((d) => <option key={d.code} value={d.code} title={sys(d.name)}>{d.code} · {sys(d.name)}</option>)}</select></Field>
            <Field label={tx('Commodity')}><CodePicker name="commodity" defaultValue="GEN" codes={(coms ?? []).map((c) => ({ code: c.code, name: sys(c.name) }))} /></Field>
            <Field label={tx('Company')}><select name="company_id" className="input"><option value="">—</option>{lk.companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label={tx('Job number')} hint={tx('Empty: the job number of the project')}><select name="job_number_id" className="input"><option value="">—</option>{lk.jobs.map((j: any) => <option key={j.id} value={j.id}>{j.alias ? `${j.job_no} · ${j.alias}` : j.job_no}</option>)}</select></Field>
            <Field label={tx('Private note')} hint={tx('Visible to the internal team only')}><input name="private_note" className="input" /></Field>
          </FormSection>
          </div>
        </details>
        </div>
        {/* Most Pinterest form pins have a summary/process card on the right of the form (Round 48c, 27 pins) */}
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-4">
            <div className="card p-4">
              <p className="text-[13px] font-semibold">{tx('Where will this requisition go?')}</p>
              <ol className="mt-3 space-y-3 text-[13px]">
                {[[tx('Requisition'), tx('Now: title, project, first item')], [tx('Items'), tx('Material / service lines')], [tx('Approval'), tx('Approval chain in order')], ['RFQ', tx('Procurement collects quotes')], [tx('Order'), tx('PO and delivery follow-up')]].map(([t, d], i) => (
                  <li key={t} className="flex gap-3"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${i === 0 ? 'bg-gold text-on-gold' : 'border border-border text-muted'}`}>{i + 1}</span><span><span className="block font-medium">{t}</span><span className="block text-[12px] text-muted">{d}</span></span></li>))}
              </ol>
            </div>
            {/* Same list as the server rule (createMr): title, project; justification for urgent/critical; quantity if a first item is written. */}
            <div className="card p-4 text-[12px] text-muted">
              <p className="mb-2 text-[13px] font-semibold text-ink">{tx('Required information')}</p>
              <ul className="list-disc space-y-1 ps-4"><li>{tx('Title and project')}</li><li>{tx('Justification if urgent / critical')}</li><li>{tx('Quantity if a first item is written')}</li></ul>
              <p className="mb-1 mt-3 text-[13px] font-semibold text-ink">{tx('Recommended')}</p>
              <ul className="list-disc space-y-1 ps-4"><li>{tx('WPS (procurement starts from WPS)')}</li><li>{tx('ROS date')}</li></ul>
            </div>
          </div>
        </aside>
        <div className="lg:col-span-2">
        <FormBar note={tx('After creating, add the items and send for approval.')}><a href="/app/requisitions" className="btn-ghost">{tx('Cancel')}</a><button className="btn-gold">{tx('Create requisition →')}</button></FormBar>
        </div>
      </form></May>
    </div>
  );
}
