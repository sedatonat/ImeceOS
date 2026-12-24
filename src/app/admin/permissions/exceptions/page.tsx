import DateField from '@/components/DateField';
import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin, displayName } from '@/lib/session';
import { PMODS, ACCS, accLabel, modByKey } from '@/lib/perms';
import { addOverride, removeOverride } from '../actions';
import { tx } from '@/lib/tx';
import { todayIst } from '@/lib/day';
import { fmtDay } from '@/lib/format';

/** Screen 10 · User exceptions: per-person module / field permission independent of roles (can be time-limited). */
export default async function Overrides() {
  const { supabase } = await requireAdmin();
  const [{ data: ov }, { data: people }] = await Promise.all([supabase.from('user_perm_overrides').select('*').order('created_at', { ascending: false }), supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name')]);
  const pn = (id: string) => { const p = people?.find((x) => x.id === id); return p ? displayName(p) : '?'; };
  const today = todayIst();
  return (
    <div>
      <PageHead title={tx('User exceptions')} kicker={tx('Permissions · {length} exceptions · applied on top of roles', { length: (ov ?? []).length })} />
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card overflow-hidden"><SectionBar title={tx('Exceptions')} n={(ov ?? []).length} sub={tx('Applied on top of roles; expired ones are struck through')} /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>{tx('User')}</th><th>{tx('Module')}</th><th>{tx('Field name')}</th><th>{tx('Access')}</th><th>{tx('Expires')}</th><th>{tx('Note')}</th><th /></tr></thead>
            <tbody>{(ov ?? []).map((o) => (
              <tr key={o.user_id + o.module + o.field} className={o.expires_on && o.expires_on < today ? 'text-muted line-through' : ''}>
                <td><Link href={`/admin/users/${o.user_id}`} className="text-gold">{pn(o.user_id)}</Link></td>
                <td>{modByKey(o.module)?.label ?? o.module}</td><td className="font-mono text-[11px]">{o.field || <span className="font-sans text-muted">{tx('whole module')}</span>}</td>
                <td className={o.access === 'hidden' ? 'text-danger' : o.access === 'read' ? 'text-warn' : 'text-ok'}>{o.field ? accLabel(o.access) : ({ hidden: tx('No entry'), read: tx('View only'), write: tx('View + write') } as any)[o.access]}</td>
                <td className="text-[12px]">{o.expires_on ? fmtDay(o.expires_on) : tx('no expiry')}</td><td className="text-[12px] text-muted">{o.note}</td>
                <td><form action={removeOverride}><input type="hidden" name="user_id" value={o.user_id} /><input type="hidden" name="module" value={o.module} /><input type="hidden" name="field" value={o.field} /><button className="text-[12px] text-danger">{tx('Remove')}</button></form></td>
              </tr>))}</tbody>
          </table>
          {!ov?.length && <p className="p-3 text-sm text-muted">{tx('No exceptions.')}</p>}
        </div></section>
        <form action={addOverride} className="card space-y-2 p-4">
          <p className="-mx-4 -mt-4 mb-3 border-b border-border px-4 py-3 text-[14px] font-semibold">{tx('New exception')}</p>
          <select name="user_id" className="input" required><option value="">{tx('User…')}</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}</select>
          <select name="module" className="input" required><option value="">{tx('Module…')}</option>{PMODS.map((m) => <option key={m.key} value={m.key}>{m.group} · {m.label}</option>)}</select>
          <input name="field" placeholder={tx('Field technical name (blank = whole module)')} className="input" />
          <select name="access" className="input" required>{ACCS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <label className="block text-[12px] text-muted">{tx('Expires (blank = no expiry)')}<DateField name="expires_on" className="input mt-1" /></label>
          <input name="note" placeholder={tx('Reason (e.g. standing in during leave)')} className="input" />
          <button className="btn-gold w-full">{tx('Add')}</button>
          <p className="text-[12px] text-muted">{tx('You can find field names in the')}{' '}<Link href="/admin/permissions/fields" className="text-gold">{tx('field catalogue')}</Link>{' '}{tx('. For a whole module: hidden = no entry, view only = read-only, view + write = creates and edits.')}</p>
        </form>
      </div>
    </div>
  );
}
