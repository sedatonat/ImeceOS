import { FileBadge, Flag, Gavel, Landmark, MessageSquareQuote, Scale, ShieldCheck } from 'lucide-react';
import { Pill } from '@/components/ui';
import type { Kind } from '@/lib/claims';
import type { Project } from '@/lib/claims-server';
import { tx } from '@/lib/tx';
import { only } from '@/lib/only';

export const KIND_ICON: Record<Kind, any> = { claim: Scale, instruction: MessageSquareQuote, case: Gavel, contract: Flag, paper: FileBadge, bond: ShieldCheck, official: Landmark };

/** Days to a date in words, coloured by how close it is. */
export const Left = ({ days }: { days: number | null }) => days === null ? <span className="text-muted">—</span>
  : <Pill tone={days < 0 ? 'danger' : days <= 7 ? 'warn' : days <= 30 ? 'gold' : 'muted'}>{days < 0 ? tx('{n} days late', { n: -days }) : days === 0 ? tx('Today') : tx('{n} days left', { n: days })}</Pill>;

/** Project filter of the module; the other filters stay as they are. `one`: the page always shows a single project. */
export function ProjectPick({ list, cur, keep = {}, one, children }: { list: Project[]; cur?: string; keep?: Record<string, string | undefined>; one?: boolean; children?: React.ReactNode }) {
  return (
    <form className="flex flex-wrap items-center gap-2" data-nodraft>
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <select name="p" defaultValue={cur ?? ''} aria-label={tx('Project')} className="input !w-56">{!one && <option value="">{tx('All projects')}</option>}{list.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
      {children}
      <button className="btn-ghost">{tx('Show')}</button>
    </form>
  );
}
export const PeopleSelect = ({ name, list, value, none = '—' }: { name: string; list: { id: string; name: string }[]; value?: string | null; none?: string }) => (
  <select name={name} defaultValue={value ?? ''} className="input"><option value="">{none}</option>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
);
export const ProjectSelect = ({ list, value, required, none = '—' }: { list: Project[]; value?: string | null; required?: boolean; none?: string }) => (
  <select name="project_id" required={required} defaultValue={value ?? (required ? only(list) : '')} className="input"><option value="">{none}</option>{list.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select>
);
