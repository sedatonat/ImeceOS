import type { SupabaseClient } from '@supabase/supabase-js';
import { tx } from './tx';
import { addDays, dayDiff } from './claims';
import { loadPeople } from './claims-server';
import { loadTenders } from './tender-server';
import type { Alert } from './alerts';

/** Alert center: a bid within a week that is not ready, an offer that ran out, a won job the project has not received (0141). */
export async function tenderAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [all, people] = await Promise.all([loadTenders(s).catch(() => []), loadPeople(s)]);
  const soon = all.filter((t) => ['lead', 'preparing'].includes(t.stage) && t.due_date && t.due_date <= addDays(today, 7) && (t.due_date < today || t.tasks_done < t.tasks || t.papers_lapsing || t.unpriced)).sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const over = all.filter((t) => t.stage === 'submitted' && t.valid_until && t.valid_until <= addDays(today, 7));
  const waiting = all.filter((t) => t.stage === 'won' && !t.handed_over_on && dayDiff(t.result_on ?? t.due_date ?? today, today) > 14);
  const row = (t: (typeof all)[number], sub: string, when?: string | null) => ({ label: t.title, sub: `${sub} · ${people.name(t.lead_id)}`, href: `/app/tender/${t.id}`, when: when ?? undefined });
  return [
    { key: 'ihale-tarih', group: tx('Tenders'), level: 'r', title: tx('Bid day within 7 days, file not ready'), owner: tx('In charge of the bid'), why: tx('A missing paper on the bid day costs the whole tender.'), rows: soon.map((t) => row(t, [t.tasks - t.tasks_done ? tx('{n} things to prepare', { n: t.tasks - t.tasks_done }) : '', t.papers_lapsing ? tx('{n} papers lapse before the bid', { n: t.papers_lapsing }) : '', t.unpriced ? tx('{n} lines without a price', { n: t.unpriced }) : ''].filter(Boolean).join(' · ') || tx('The bid day has passed: enter what happened'), t.due_date)) },
    { key: 'teklif-suresi', group: tx('Tenders'), level: 'a', title: tx('Our offer runs out within 7 days'), owner: tx('In charge of the bid'), why: tx('Extend the offer and the bid bond, or close the file.'), rows: over.map((t) => row(t, t.client, t.valid_until)) },
    { key: 'ihale-devir', group: tx('Tenders'), level: 'a', title: tx('Won job not handed over for 14 days'), owner: tx('In charge of the bid'), why: tx('The project starts without its budget and without knowing what was promised.'), rows: waiting.map((t) => row(t, t.client, t.result_on)) },
  ];
}
