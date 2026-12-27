import { loadEff } from '@/lib/perms';
import { canWrite } from '@/lib/rights';
import { DCC_MOD } from '@/lib/dcc';
import { Select } from '@/components/ui';
import { tx, L } from '@/lib/tx';
import Link from 'next/link';
import { dccPage, pickerOptions, curProject } from '@/lib/dcc-server';
import { loadCfg, LIST_KEYS, ATTR_KEYS } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { DCC_BASE, ORG_KINDS, ORG_ROLES, orgKindLabel, RESPONSE, respLabel, toneCls } from '@/lib/dcc';
import { saveOrg, orgsFromVendors, addMember, removeMember, setProjectOrg, addDistRule, removeDistRule, saveListItem, deleteListItem, saveMailType, saveReviewSet } from '../setup-actions';
import { projects } from '../q';
import { DHead, Tag } from '../kit';
import Picker from '../Picker';
import DeleteButton from '@/components/DeleteButton';

const TABS = L<[string, string][]>([['orgs', 'Companies and users'], ['project', 'Project participants'], ['types', 'Mail types'], ['lists', 'Fields and lists'], ['sets', 'Review outcome sets'], ['dist', 'Distribution rules']]);
const COLORS = ['ok', 'warn', 'danger', 'gold', 'info', 'muted'];

/** Settings (Aconex Setup › Project Settings / Organization Admin). */
export default async function Settings(props: { searchParams: Promise<{ tab?: string; list?: string; type?: string; set?: string }> }) {
  const sp = await props.searchParams;
  const { supabase: s, org, user, profile } = await dccPage();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'orgs';
  const p = await curProject();
  // Read only for another company, and for a person whose job does not include these settings (the actions ask the same).
  const ro = !org.is_home || !(await loadEff(s, user.id, profile.role)).can(DCC_MOD.settings, 'edit') || !(await canWrite(s, ['dc_orgs']))('dc_orgs');
  const cfg = await loadCfg(s, p || null);
  return (
    <div>
      <DHead title={tx('Settings')} sub={tx('Project: {project} · changes are made only by the home company ({company})', { project: p ? tx('selected project') : tx('all projects (defaults)'), company: org.is_home ? org.name : tx('contractor') })} />
      <nav className="tabrow gap-1 border-b border-border px-4 sm:px-6">{TABS.map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`whitespace-nowrap border-b-2 px-3 py-2 text-[13px] ${k === tab ? 'border-gold font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}</Link>)}</nav>
      {!org.is_home && <p className="mx-4 mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted sm:mx-6">{tx('Only home company users can change settings.')}</p>}
      <div className="space-y-4 p-4 sm:p-6">
        {tab === 'orgs' && <Orgs ro={ro} />}
        {tab === 'project' && (p ? <Participants pid={p} ro={ro} /> : <Pick />)}
        {tab === 'dist' && (p ? <Dist pid={p} ro={ro} cfg={cfg} /> : <Pick />)}

        {tab === 'types' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_440px]">
            <div className="card overflow-x-auto"><table className="tbl min-w-[700px]"><thead><tr><th>{tx('Code')}</th><th>{tx('Type')}</th><th>{tx('Response')}</th><th>{tx('Days')}</th><th>{tx('Detail fields')}</th><th /></tr></thead>
              <tbody>{cfg.allTypes.map((m) => (
                <tr key={m.code} className={m.active ? '' : 'text-muted'}><td className="font-mono font-semibold">{m.code}</td><td>{m.label}{m.transmittal && <Tag tone="info">transmittal</Tag>}<div className="text-[11px] text-muted">{m.en} · {m.description}</div></td><td className="text-[13px]">{respLabel(m.response)}</td><td>{m.days || '—'}</td><td className="text-[12px]">{m.fields.map((f) => f.label).join(', ') || '—'}</td><td><Link href={`?tab=types&type=${m.code}`} className="text-[12px] text-gold">{tx('Edit')}</Link></td></tr>
              ))}</tbody></table></div>
            {!ro && (() => {
              const m = cfg.allTypes.find((x) => x.code === sp.type);
              const fields = (m?.fields ?? []).map((f) => [f.key, f.label, f.type === 'list' ? `list:${f.list}` : f.type, f.required ? tx('true') : '', (f.options ?? []).join(', ')].join(' | ')).join('\n');
              return (
                <form action={saveMailType} className="card space-y-2 p-4" key={m?.code ?? 'new'}>
                  <p className="font-semibold">{m ? tx('Edit {name}', { name: m.code }) : tx('New mail type')}</p>
                  <div className="grid grid-cols-[100px_1fr] gap-2"><input name="code" required defaultValue={m?.code} readOnly={!!m} aria-label={tx('Code')} placeholder={tx('CODE')} className="input font-mono" /><input name="label" required defaultValue={m?.label} aria-label={tx('Name')} placeholder={tx('Name')} className="input" /></div>
                  <input name="en" defaultValue={m?.en ?? ''} aria-label={tx('English name')} placeholder={tx('English name')} className="input" />
                  <input name="description" defaultValue={m?.description ?? ''} aria-label={tx('Description')} placeholder={tx('When is it used?')} className="input" />
                  <div className="grid grid-cols-3 gap-2">
                    <select name="response" defaultValue={m?.response ?? ''} aria-label={tx('Default response')} className="input">{RESPONSE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    <input name="days" type="number" min={0} defaultValue={m?.days ?? 0} aria-label={tx('Response time (days)')} className="input" />
                    <Select name="reply_type" defaultValue={m?.reply_type ?? 'RES'} aria-label={tx('Reply mail type')} className="input">{cfg.allTypes.map((x) => <option key={x.code} value={x.code}>{tx('Reply type:')} {x.code}</option>)}</Select>
                  </div>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="transmittal" defaultChecked={m?.transmittal} />{tx('Carries documents from the register (reason for issue required)')}</label>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="inactive" defaultChecked={m ? !m.active : false} />{tx('Not in use')}</label>
                  <label htmlFor="mt-f" className="label">{tx('Detail fields (one per line)')}</label>
                  <textarea id="mt-f" name="fields" rows={6} defaultValue={fields} className="input font-mono text-[12px]" placeholder={tx('question | Question | textarea | true\nschedule | Schedule impact? | yesno | true\ndiscipline | Discipline | list:discipline')} />
                  <p className="text-[11px] text-muted">{tx('Format: key | Label | type | required | options. Type: text, textarea, yesno, date, number, select (options comma separated), list:discipline (from a list).')}</p>
                  <div className="flex gap-2"><button className="btn-gold">{tx('Save')}</button>{m && <Link href="?tab=types" className="btn-ghost">{tx('New type')}</Link>}</div>
                </form>
              );
            })()}
          </div>
        )}

        {tab === 'lists' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
            <nav className="card h-fit p-2">{[...LIST_KEYS, ['label', tx('Field labels (Attribute 1–4)')] as [string, string]].map(([k, l]) => <Link key={k} href={`?tab=lists&list=${k}`} className={`block rounded-lg px-3 py-1.5 text-[13px] ${(sp.list ?? 'reason_for_issue') === k ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2'}`}>{l}</Link>)}</nav>
            {(() => {
              const k = sp.list ?? 'reason_for_issue';
              const isLabel = k === 'label';
              const items = isLabel ? [...ATTR_KEYS.mail, ...ATTR_KEYS.doc].map((a) => ({ code: a, label: cfg.attr(a), color: null })) : cfg.list(k);
              return (
                <div className="space-y-3">
                  <div className="card overflow-x-auto"><table className="tbl"><thead><tr><th>{tx('Code')}</th><th>{tx('Name')}</th>{k === 'doc_status' && <th>{tx('Colour')}</th>}<th /></tr></thead>
                    <tbody>{items.map((x) => (
                      <tr key={x.code}><td className="font-mono">{isLabel ? (x.code.startsWith('mail') ? `${tx('Mail item')} · ${x.code.slice(-1)}` : `${tx('Controlled document')} · ${x.code.slice(-1)}`) : x.code}</td>
                        <td>{!ro ? <ListEdit k={k} code={x.code} label={x.label} color={x.color} project={p} showColor={k === 'doc_status'} /> : x.label}</td>
                        {k === 'doc_status' && <td>{x.color && <span className={`pill ${toneCls(x.color)}`}>{x.color}</span>}</td>}
                        <td />
                      </tr>
                    ))}</tbody></table></div>
                  {!ro && !isLabel && (
                    <form action={saveListItem} className="card flex flex-wrap gap-2 p-3"><input type="hidden" name="list_key" value={k} />{p && <input type="hidden" name="project_id" value={p} />}
                      <input name="code" required placeholder={tx('CODE')} aria-label={tx('Code')} className="input h-9 w-28 py-1 font-mono" /><input name="label" required placeholder={tx('Name')} aria-label={tx('Name')} className="input h-9 w-72 py-1" />
                      <input name="sort" type="number" placeholder={tx('Sort order')} aria-label={tx('Sort order')} className="input h-9 w-20 py-1" />
                      {k === 'doc_status' && <select name="color" aria-label={tx('Colour')} className="input h-9 w-28 py-1">{COLORS.map((c) => <option key={c}>{c}</option>)}</select>}
                      <button className="btn-ghost h-9 py-1">{tx('Add')}</button></form>
                  )}
                  <p className="text-[12px] text-muted">{p ? tx('List specific to the selected project: if the project has an entry, it is used instead of the default list.') : tx('Default list (all projects). For a project-specific list choose a project at the top.')} {tx('Rename a code in use instead of deleting it.')}</p>
                </div>
              );
            })()}
          </div>
        )}

        {tab === 'sets' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_460px]">
            <div className="space-y-3">{cfg.sets.map((x) => (
              <div key={x.id} className="card p-4">
                <p className="flex items-center gap-2 font-semibold">{x.name}{x.is_default && <Tag tone="ok">{tx('Default')}</Tag>}<span className="text-[12px] font-normal text-muted">{x.project_id ? tx('project set') : tx('all projects')}</span><Link href={`?tab=sets&set=${x.id}`} className="ms-auto text-[12px] font-normal text-gold">{tx('Edit')}</Link></p>
                <ol className="mt-2 space-y-1">{x.labels.map((l, i) => <li key={l.code} className="flex items-center gap-2 text-[13px]"><span className={`pill ${toneCls(l.color)}`}>{l.code}</span>{l.label}{l.doc_status && <span className="text-[11px] text-muted">→ {tx('status')}: {cfg.lbl('doc_status', l.doc_status)}</span>}{i === x.labels.length - 1 && <Tag tone="danger">{tx('rejection (If Rejected)')}</Tag>}</li>)}</ol>
                {x.auto_doc_status && <p className="mt-2 text-[12px] text-muted">{tx('Document status on entering the workflow:')} {cfg.lbl('doc_status', x.entry_doc_status)}; {tx('on completion, the status of the label.')}</p>}
              </div>
            ))}</div>
            {!ro && (() => {
              const x = cfg.sets.find((y) => y.id === sp.set);
              return (
                <form action={saveReviewSet} key={x?.id ?? 'new'} className="card space-y-2 p-4">
                  <p className="font-semibold">{x ? tx('Edit {name}', { name: x.name }) : tx('New outcome set')}</p>
                  {x && <input type="hidden" name="id" value={x.id} />}{p && <input type="hidden" name="project_id" value={x?.project_id ?? p} />}
                  <input name="name" required defaultValue={x?.name} aria-label={tx('Set name')} placeholder={tx('Set name')} className="input" />
                  <label htmlFor="rs-l" className="label">{tx('Labels (from least severe to rejection, max 6)')}</label>
                  <textarea id="rs-l" name="labels" rows={6} defaultValue={(x?.labels ?? []).map((l) => [l.code, l.label, l.color, l.doc_status ?? ''].join(' | ')).join('\n')} className="input font-mono text-[12px]" placeholder={tx('D | Received for information | muted | FI\nA | Approved | ok | APP\nB | Approved with comments | gold | APC\nC | Revise and resubmit | danger | REJ')} />
                  <p className="text-[11px] text-muted">{tx('Format: CODE | Label | colour (ok, warn, danger, gold, info, muted) | document status code. The bottom line counts as rejection; under the “lowest outcome” rule the lower one wins.')}</p>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="auto_doc_status" defaultChecked={x?.auto_doc_status} />{tx('Update document status automatically on entry and completion')}</label>
                  <select name="entry_doc_status" defaultValue={x?.entry_doc_status ?? 'FR'} aria-label={tx('Status on entry')} className="input">{cfg.list('doc_status').map((d) => <option key={d.code} value={d.code}>{tx('On entry:')} {d.label}</option>)}</select>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="is_default" defaultChecked={x?.is_default} />{tx('Default set')}</label>
                  <div className="flex gap-2"><button className="btn-gold">{tx('Save')}</button>{x && <Link href="?tab=sets" className="btn-ghost">{tx('New set')}</Link>}</div>
                </form>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}

const Pick = () => <p className="card p-6 text-[13px] text-muted">{tx('This setting is per project: choose a project in the project picker in the top menu.')}</p>;

function ListEdit({ k, code, label, color, project, showColor }: { k: string; code: string; label: string; color: string | null; project: string; showColor: boolean }) {
  return (
    <form action={saveListItem} className="flex gap-1">
      <input type="hidden" name="list_key" value={k} /><input type="hidden" name="code" value={code} />{project && <input type="hidden" name="project_id" value={project} />}
      <input name="label" defaultValue={label} aria-label={tx('Name of {code}', { code })} className="input h-8 py-1" />
      {showColor && <select name="color" defaultValue={color ?? 'muted'} aria-label={tx('Colour')} className="input h-8 w-24 py-1">{COLORS.map((c) => <option key={c}>{c}</option>)}</select>}
      <button className="btn-ghost h-8 px-2 py-1 text-[12px]">{tx('Save')}</button>
    </form>
  );
}

async function Orgs({ ro }: { ro: boolean }) {
  const { supabase: s } = await dccPage();
  const [pj, { data: orgs }, { data: mem }, { data: vendors }, opts] = await Promise.all([
    projects(s), s.from('dc_orgs').select('*').order('is_home', { ascending: false }).order('name'),
    s.from('dc_org_members').select('org_id, user_id, role, profiles(first_name, last_name, email)'),
    s.from('vendors').select('id, name').neq('status', 'candidate').order('name').limit(2000), pickerOptions(s, null),
  ]);
  const users = opts.filter((o) => o.v.startsWith('u:'));
  return (
    <>
      <p className="text-[13px] text-muted">{tx('Every company has its own register and mailbox. The company code is used in numbering:')} <b>{tx('CODE-TYPE-000001')}</b>. {tx('Users without a membership belong to the home company.')}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {(orgs ?? []).map((o) => {
          const ms = (mem ?? []).filter((m) => m.org_id === o.id);
          return (
            <div key={o.id} className="card p-4">
              <form action={saveOrg} className="grid grid-cols-[80px_1fr] gap-2">
                <input type="hidden" name="id" value={o.id} />
                <input name="code" defaultValue={o.code} aria-label={tx('Code')} className="input h-9 py-1 font-mono font-semibold" disabled={ro} />
                <input name="name" defaultValue={o.name} aria-label={tx('Name')} className="input h-9 py-1" disabled={ro} />
                <div className="col-span-2 grid grid-cols-2 gap-2">
                  <Select name="kind" defaultValue={o.kind} aria-label={tx('Type')} className="input h-9 py-1" disabled={ro || o.is_home}>{ORG_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                  <input name="email_domain" defaultValue={o.email_domain ?? ''} placeholder={tx('company.com')} aria-label={tx('E-mail domain')} className="input h-9 py-1" disabled={ro} />
                  <Select name="vendor_id" defaultValue={o.vendor_id ?? ''} aria-label={tx('Vendor card')} className="input col-span-2 h-9 py-1" disabled={ro}><option value="">{tx('No vendor card')}</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
                </div>
                {!ro && <button className="btn-ghost col-span-2 h-8 py-1 text-[12px]">{tx('Save')}</button>}
              </form>
              <p className="kicker mt-3">{orgKindLabel(o.kind)}{o.is_home ? ` · ${tx('home company')}` : ''} · {tx('{n} members', { n: ms.length })}</p>
              <ul className="mt-1 space-y-1">{ms.map((m: any) => (
                <li key={m.user_id} className="flex items-center justify-between text-[13px]"><span>{m.profiles ? displayName(m.profiles) : m.user_id}<span className="ms-2 text-[11px] text-muted">{ORG_ROLES.find(([k]) => k === m.role)?.[1]}</span></span>
                  {!ro && <form action={removeMember}><input type="hidden" name="org_id" value={o.id} /><input type="hidden" name="user_id" value={m.user_id} /><button className="text-[12px] text-muted hover:text-danger">{tx('Take out')}</button></form>}</li>))}</ul>
              {!ro && (
                <form action={addMember} className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5 sm:grid-cols-[minmax(0,1fr)_150px_auto]">
                  <input type="hidden" name="org_id" value={o.id} />
                  <div className="max-sm:col-span-2"><Picker name="user" options={users} single placeholder={tx('Add user…')} /></div>
                  <select name="role" aria-label={tx('Role')} className="input h-10 py-1">{ORG_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <button className="btn-ghost h-10 py-1 text-[12px]">{tx('Add')}</button>
                </form>
              )}
            </div>
          );
        })}
      </div>
      {!ro && (
        <div className="grid gap-3 lg:grid-cols-2">
          <form action={saveOrg} className="card grid grid-cols-[80px_1fr] gap-2 p-4">
            <p className="col-span-2 font-semibold">{tx('New company')}</p>
            <input name="code" required placeholder={tx('CODE')} aria-label={tx('Code')} className="input h-9 py-1" />
            <input name="name" required placeholder={tx('Company name')} aria-label={tx('Name')} className="input h-9 py-1" />
            <select name="kind" aria-label={tx('Type')} className="input col-span-2 h-9 py-1">{ORG_KINDS.filter(([k]) => k !== 'home').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select name="vendor_id" aria-label={tx('Vendor card')} className="input col-span-2 h-9 py-1"><option value="">{tx('Vendor card (optional)')}</option>{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
            <button className="btn-gold col-span-2">{tx('Add company')}</button>
          </form>
          <form action={orgsFromVendors} className="card space-y-2 p-4">
            <p className="font-semibold">{tx('Create companies from vendors and subcontractors in orders')}</p>
            <p className="text-[13px] text-muted">{tx('A coded company is created for every vendor with an order in the chosen project and no company record.')}</p>
            <select name="project_id" aria-label={tx('Project')} className="input"><option value="">{tx('All projects')}</option>{pj.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            <button className="btn-ghost">{tx('Create')}</button>
          </form>
        </div>
      )}
    </>
  );
}

async function Participants({ pid, ro }: { pid: string; ro: boolean }) {
  const { supabase: s } = await dccPage();
  const [{ data: po }, { data: orgs }] = await Promise.all([s.from('dc_project_orgs').select('org_id, role, dc_orgs(code, name, kind)').eq('project_id', pid), s.from('dc_orgs').select('id, code, name').eq('is_active', true).order('name')]);
  return (
    <div className="card overflow-x-auto">
      <table className="tbl"><thead><tr><th>{tx('Company')}</th><th>{tx('Role on project')}</th><th /></tr></thead>
        <tbody>{[...(po ?? [])].sort((a: any, b: any) => (a.dc_orgs?.code ?? '').localeCompare(b.dc_orgs?.code ?? '')).map((x: any) => <tr key={x.org_id}><td>{x.dc_orgs?.code} · {x.dc_orgs?.name}</td><td>{x.role ?? orgKindLabel(x.dc_orgs?.kind)}</td><td>{!ro && <form action={setProjectOrg}><input type="hidden" name="project_id" value={pid} /><input type="hidden" name="org_id" value={x.org_id} /><input type="hidden" name="remove" value="1" /><button className="text-[12px] text-muted hover:text-danger">{tx('Take out')}</button></form>}</td></tr>)}</tbody></table>
      {!po?.length && <p className="p-4 text-[13px] text-muted">{tx('No participants defined: pickers show all companies.')}</p>}
      {!ro && <form action={setProjectOrg} className="flex flex-wrap gap-2 border-t border-border p-3"><input type="hidden" name="project_id" value={pid} />
        <select name="org_id" aria-label={tx('Company')} className="input h-9 w-64 py-1">{(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select>
        <input name="role" placeholder={tx('Role (e.g. mechanical subcontractor)')} aria-label={tx('Role')} className="input h-9 w-64 py-1" /><button className="btn-ghost h-9 py-1">{tx('Add')}</button></form>}
    </div>
  );
}

async function Dist({ pid, ro, cfg }: { pid: string; ro: boolean; cfg: Awaited<ReturnType<typeof loadCfg>> }) {
  const { supabase: s } = await dccPage();
  const [{ data: rules }, { data: orgs }, opts] = await Promise.all([
    s.from('dc_dist_rules').select('*, profiles(first_name, last_name, email), dc_orgs(code, name)').eq('project_id', pid).order('discipline'),
    s.from('dc_orgs').select('id, code, name').eq('is_active', true).order('name'),
    pickerOptions(s, pid),
  ]);
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted">{tx('On “Preview distribution” in a transmittal and when sending from the register, rules matching the discipline / type of the documents add recipients:')} <b>{tx('Action')}</b> → {tx('To')}, <b>{tx('Information')}</b> → Cc.</p>
      <div className="card overflow-x-auto">
        <table className="tbl min-w-[700px]"><thead><tr><th>{tx('Discipline')}</th><th>{tx('Type')}</th><th>{tx('Company')}</th><th>{tx('Person')}</th><th>{tx('Role')}</th><th /></tr></thead>
          <tbody>{(rules ?? []).map((r: any) => <tr key={r.id}><td>{r.discipline ? cfg.lbl('discipline', r.discipline) : tx('All')}</td><td>{r.doc_type ? cfg.lbl('doc_type', r.doc_type) : tx('All')}</td><td>{r.dc_orgs?.name}</td><td>{r.profiles ? displayName(r.profiles) : tx('Document controllers')}</td><td>{r.action === 'action' ? tx('Action (To)') : tx('Information (Cc)')}</td>
            <td>{!ro && <form action={removeDistRule}><input type="hidden" name="id" value={r.id} /><DeleteButton what={[r.discipline, r.doc_type, r.dc_orgs?.name].filter(Boolean).join(' · ')} className="text-[12px] text-muted hover:text-danger">{tx('Delete')}</DeleteButton></form>}</td></tr>)}</tbody></table>
        {!ro && <form action={addDistRule} className="grid gap-2 border-t border-border p-3 md:grid-cols-[150px_150px_200px_1fr_130px_auto]"><input type="hidden" name="project_id" value={pid} />
          <select name="discipline" aria-label={tx('Discipline')} className="input h-10 py-1"><option value="">{tx('All disciplines')}</option>{cfg.list('discipline').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
          <select name="doc_type" aria-label={tx('Type')} className="input h-10 py-1"><option value="">{tx('All types')}</option>{cfg.list('doc_type').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
          <select name="org_id" required aria-label={tx('Company')} className="input h-10 py-1">{(orgs ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select>
          <Picker name="user" options={opts.filter((o) => o.v.startsWith('u:'))} single placeholder={tx('Person (blank = controllers)')} />
          <select name="action" aria-label={tx('Role')} className="input h-10 py-1"><option value="action">{tx('Action (To)')}</option><option value="info">{tx('Information (Cc)')}</option></select>
          <button className="btn-ghost h-10 py-1">{tx('Add')}</button></form>}
      </div>
    </div>
  );
}
