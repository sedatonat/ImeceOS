import { SectionBar } from '@/components/ui';
import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireAdmin } from '@/lib/session';
import { ACTS, PMODS, PGROUPS, accLabel } from '@/lib/perms';
import { tx, sys } from '@/lib/tx';

/** Screen 8 · Role comparison: differences in module and field permissions of two roles. */
export default async function Compare(props: { searchParams: Promise<{ a?: string; b?: string; fark?: string }> }) {
  const searchParams = await props.searchParams;
  const { supabase } = await requireAdmin();
  const [{ data: roles }, { data: mp }, { data: fp }] = await Promise.all([supabase.from('access_roles').select('code, name').order('name'), supabase.from('role_module_perms').select('*'), supabase.from('role_field_perms').select('*')]);
  const a = searchParams.a ?? roles?.[0]?.code, b = searchParams.b ?? roles?.[1]?.code;
  const fl = (r?: string, m?: string) => { const x: any = (mp ?? []).find((y) => y.role_code === r && y.module === m); return ACTS.filter(([k]) => x?.[`can_${k}`]).map(([k]) => k); };
  const onlyDiff = searchParams.fark !== '0';
  const fa = (fp ?? []).filter((x) => x.role_code === a), fb = (fp ?? []).filter((x) => x.role_code === b);
  const fkeys = Array.from(new Set([...fa, ...fb].map((x) => `${x.module}|${x.field}`)));
  const rn = (c?: string) => roles?.find((r) => r.code === c)?.name ?? c;
  return (
    <div>
      <PageHead title={tx('Role comparison')} kicker={tx('Permissions · module and field permissions of two roles side by side')} />
      <div className="space-y-4 p-4 sm:p-6">
        <form className="card flex flex-wrap items-center gap-2 p-3">
          <select name="a" defaultValue={a} className="input !w-56">{(roles ?? []).map((r) => <option key={r.code} value={r.code}>{sys(r.name)}</option>)}</select>
          <span className="text-muted">↔</span>
          <select name="b" defaultValue={b} className="input !w-56">{(roles ?? []).map((r) => <option key={r.code} value={r.code}>{sys(r.name)}</option>)}</select>
          <select name="fark" defaultValue={onlyDiff ? '1' : '0'} className="input !w-40"><option value="1">{tx('Differences only')}</option><option value="0">{tx('Show all')}</option></select>
          <button className="btn-ghost">{tx('Compare')}</button>
        </form>
        <section className="card overflow-hidden"><SectionBar title={tx('Module permissions')} sub={tx('Differing cells are highlighted')} /><div className="overflow-x-auto p-3">
          <table className="tbl">
            <thead><tr><th>{tx('Module')}</th>{ACTS.map(([k, l]) => <th key={k} className="text-center">{l}</th>)}</tr></thead>
            {PGROUPS.map((g) => {
              const ms = PMODS.filter((m) => m.group === g).filter((m) => !onlyDiff || fl(a, m.key).join() !== fl(b, m.key).join());
              if (!ms.length) return null;
              return <tbody key={g}><tr><td colSpan={7} className="kicker !pt-3 text-gold">{g}</td></tr>{ms.map((m) => { const A = fl(a, m.key), B = fl(b, m.key); return (
                <tr key={m.key}><td>{m.label}</td>{ACTS.map(([k]) => { const x = A.includes(k), y = B.includes(k); return <td key={k} className={`text-center text-[12px] ${x !== y ? 'bg-gold/10' : ''}`}><span className={x ? 'text-ok' : 'text-muted'}>{x ? '●' : '○'}</span> <span className={y ? 'text-ok' : 'text-muted'}>{y ? '●' : '○'}</span></td>; })}</tr>); })}</tbody>;
            })}
          </table>
          <p className="mt-2 text-[12px] text-muted">{tx('In each cell left ● {a}, right ● {b}. Differing cells are highlighted.', { a: rn(a), b: rn(b) })}</p>
        </div></section>
        <section className="card overflow-hidden"><SectionBar title={<>{tx('Field rules')}</>} /><div className="overflow-x-auto p-3">

          <table className="tbl"><thead><tr><th>{tx('Module')}</th><th>{tx('Field name')}</th><th>{rn(a)}</th><th>{rn(b)}</th></tr></thead>
            <tbody>{fkeys.map((k) => { const [m, f] = k.split('|'); const x = fa.find((y) => y.module === m && y.field === f)?.access, y = fb.find((z) => z.module === m && z.field === f)?.access; if (onlyDiff && x === y) return null; return (
              <tr key={k}><td className="text-[12px] text-muted">{PMODS.find((p) => p.key === m)?.label ?? m}</td><td><Link href={`/admin/permissions/field?m=${encodeURIComponent(m)}&f=${encodeURIComponent(f)}`} className="text-gold">{f}</Link></td><td>{x ? accLabel(x) : '—'}</td><td>{y ? accLabel(y) : '—'}</td></tr>); })}</tbody></table>
          {!fkeys.length && <p className="p-2 text-sm text-muted">{tx('Neither role has field rules.')}</p>}
        </div></section>
      </div>
    </div>
  );
}
