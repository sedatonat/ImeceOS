import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { closeGroup, idleDays } from './closing';
import { daysLeft, dueSoFar, isRunning, overDays, WARN } from './containers';
import { fmtNum } from './format';
import { shortDay } from './supply-chain';
import { loadBoxes, loadNeeds, loadOpenOrders } from './supply-gaps-server';
import { covers } from './surplus';
import { tx } from './tx';

/** Alert center: containers against their free days, orders nobody closes, material another site has and cards nobody owns (0150). `cards` = the open cards the center has read already. */
export async function supplyGapAlerts(s: SupabaseClient, today: string, want: (...keys: string[]) => boolean): Promise<Alert[]> {
  const [boxes, orders, needs] = await Promise.all([
    want('demuraj', 'konteyner-gun') ? loadBoxes(s, 60).catch(() => []) : [], want('siparis-kapat') ? loadOpenOrders(s).catch(() => []) : [], want('fazla-malzeme') ? loadNeeds(s).catch(() => []) : [],
  ]);
  const { data: sites } = needs.length ? await s.from('projects').select('id, name, country').limit(500) : { data: [] }, site = new Map((sites ?? []).map((p) => [p.id as string, p]));
  const running = boxes.filter((b) => isRunning(b) && b.free !== null).map((b) => ({ b, left: daysLeft(b, today) ?? 0 })).sort((a, b) => a.left - b.left), near = needs.filter((n) => covers(n) && site.get(n.at[0].project_id)?.country === site.get(n.project_id)?.country);
  return [
    { key: 'demuraj', group: tx('Logistics'), level: 'r', title: tx('Container past free time'), owner: tx('Logistics'), why: tx('Every day until the empty box is handed back costs money.'), rows: running.filter((x) => x.left < 0).map(({ b }) => ({ label: b.no, sub: [tx('{n} days over', { n: overDays(b, today) }), b.steps.length ? `${fmtNum(dueSoFar(b, today), 0)} ${b.cur ?? ''}` : ''].filter(Boolean).join(' · '), href: `/app/logistics/containers?id=${b.id}`, when: b.port_on })) },
    { key: 'konteyner-gun', group: tx('Logistics'), level: 'a', title: tx('Free days of a container are running out'), owner: tx('Logistics'), why: tx('Unload it and hand the empty box back before the days are over.'), rows: running.filter((x) => x.left >= 0 && x.left <= WARN).map(({ b, left }) => ({ label: b.no, sub: left ? tx('{n} days left', { n: left }) : tx('today is the last free day'), href: `/app/logistics/containers?id=${b.id}`, when: b.port_on })) },
    { key: 'siparis-kapat', group: tx('Purchasing'), level: 'b', title: tx('Order finished but still open'), owner: tx('Buyer'), why: tx('It keeps money tied up in the budget although everything came and is invoiced.'), rows: orders.filter((o) => closeGroup(o, today) === 'ready').sort((a, b) => idleDays(b, today) - idleDays(a, today)).map((o) => ({ label: o.number, sub: [o.vendor, tx('quiet for {n} days', { n: idleDays(o, today) })].filter(Boolean).join(' · '), href: `/app/procurement/closing?id=${o.id}`, when: o.last_on })) },
    { key: 'fazla-malzeme', group: tx('Warehouse'), level: 'b', title: tx('Another site has it, no need to buy'), owner: tx('Warehouse · buyer'), why: tx('A site in the same country has more of the requested material than it uses.'), rows: near.map((n) => ({ label: `${n.mr} · ${n.name}`, sub: tx('{site} has {n} to spare', { site: site.get(n.at[0].project_id)?.name ?? '', n: `${fmtNum(n.at[0].spare, 0)} ${n.unit}` }), href: `/app/wms/surplus?line=${n.id}`, when: n.need_on })) },
  ];
}
/** One row per space; `cards` are the open cards the center has read already. */
export function unownedAlert(cards: { key: string; assignee_id: string | null; due_date: string | null }[]): Alert {
  const by = new Map<string, { n: number; first: string | null }>();
  for (const c of cards) if (!c.assignee_id) { const k = c.key.replace(/-\d+$/, ''), o = by.get(k) ?? { n: 0, first: null }; by.set(k, { n: o.n + 1, first: c.due_date && (!o.first || c.due_date < o.first) ? c.due_date : o.first }); }
  return { key: 'is-sahipsiz', group: tx('Work tracking'), level: 'a', title: tx('Cards nobody owns'), owner: tx('Lead of the space'), why: tx('Nobody is told about them, so nobody does them.'), rows: [...by].sort((a, b) => b[1].n - a[1].n).map(([k, o]) => ({ label: k, sub: [tx('{n} cards', { n: o.n }), o.first ? tx('the oldest was due on {d}', { d: shortDay(o.first) }) : ''].filter(Boolean).join(' · '), href: `/app/tasks/workload?v=loose&s=${k}`, when: o.first })) };
}
