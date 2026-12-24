import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';
import { addDays, dayDiff, deadlineLink, deadlineTask } from './claims';
import { loadDeadlines, loadPeople } from './claims-server';
import type { Alert } from './alerts';

/** Alert center: claim dates within a week or passed, verbal instructions past their day, papers that lapse within a month (0140). */
export async function contractAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [all, people] = await Promise.all([loadDeadlines(s).catch(() => []), loadPeople(s)]);
  const row = (d: (typeof all)[number]) => ({ label: d.number ?? d.title, sub: `${d.title} · ${deadlineTask(d)} · ${people.name(d.owner_id)}`, href: deadlineLink(d), when: d.due });
  const pick = (kind: string, days: number, step?: (x: string) => boolean) => all.filter((d) => d.kind === kind && d.due <= addDays(today, days) && (!step || step(d.step))).sort((a, b) => dayDiff(b.due, a.due)).map(row);
  return [
    { key: 'hak-suresi', group: tx('Contracts'), level: 'r', title: tx('Claim date passed or within 7 days'), owner: tx('Person in charge of the claim'), why: tx('When the date passes, the right to extra time and money can be lost.'), rows: pick('claim', 7, (x) => x !== 'answer') },
    { key: 'sozlu-talimat', group: tx('Contracts'), level: 'r', title: tx('Verbal instruction not in writing'), owner: tx('Whoever wrote it down'), why: tx('The day to confirm it by letter has come.'), rows: pick('instruction', 0, (x) => x === 'confirm') },
    { key: 'sureli-belge', group: tx('Contracts'), level: 'a', title: tx('Paper lapsed or lapsing within 30 days'), owner: tx('Person in charge of the paper'), why: tx('Insurance, permits and powers of attorney must be renewed before the work stops.'), rows: pick('paper', 30) },
  ];
}
