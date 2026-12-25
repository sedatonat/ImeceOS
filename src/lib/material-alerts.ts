import type { SupabaseClient } from '@supabase/supabase-js';
import type { Alert } from './alerts';
import { addDays, dayDiff } from './claims';
import { elementName, limitOf, pourState, pourText } from './concrete-loss';
import { loadPourLimits, loadPours } from './concrete-loss-server';
import { loadProjects } from './design-server';
import { fmtDay } from './format';
import { machineState, machineText, tankState, tankText } from './fuel';
import { loadMachines, loadTanks } from './fuel-server';
import { handedState, handedText, HANDED_STATE } from './handed';
import { loadHanded } from './handed-server';
import { returnLate, returnState, returnText } from './returns';
import { loadReturns } from './returns-server';
import { spreadText } from './together';
import { loadTogether } from './together-server';
import { tx } from './tx';

/** Days a return may wait for a decision, and days a pour is asked about. */
const DECIDE = 5, POURS = 45;

/** Alert center: goods that went back, sites that buy the same apart, material and concrete that is missing, fuel nobody can explain (0167). */
export async function materialAlerts(s: SupabaseClient, today: string): Promise<Alert[]> {
  const [returns, both, handed, pours, limits, machines, tanks, projects] = await Promise.all([
    loadReturns(s).catch(() => []), loadTogether(s).catch(() => null), loadHanded(s).catch(() => []), loadPours(s, addDays(today, -POURS), today).catch(() => []), loadPourLimits(s).catch(() => new Map<string, number>()), loadMachines(s, addDays(today, -29), today).catch(() => []), loadTanks(s).catch(() => []), loadProjects(s)]);
  const site = (id: string | null) => projects.of(id)?.name ?? '—', back = returns.map((r) => ({ r, s: returnState(r), late: returnLate(r, today) })).filter((x) => x.late > 0 || x.s === 'money' || (x.s === 'decide' && dayDiff(x.r.on_day, today) > DECIDE));
  const wanted = (both?.groups ?? []).filter((g) => { const k = both!.skips.get(g.code); return g.kind === 'free' && new Set(g.free.map((l) => l.project_id)).size > 1 && !(k && k.until >= today); });
  const accounts = handed.map((h) => ({ h, s: handedState(h, today) })).filter((x) => x.s === 'missing' || x.s === 'due' || (x.s === 'never' && x.h.given > 0));
  const poured = pours.map((p) => { const l = limitOf(limits, p.element); return { p, l, s: pourState(p, l) }; }).filter((x) => x.s === 'over' || x.s === 'bill');
  const fuel = [...tanks.map((t) => ({ t, s: tankState(t, today) })).filter((x) => x.s === 'missing').map(({ t }) => ({ label: t.name, sub: tankText(t, today), href: `/app/equipment/fuel?v=tanks&tank=${t.id}`, when: t.dip_on })),
    ...machines.map((m) => ({ m, s: machineState(m) })).filter((x) => x.s === 'idle' || x.s === 'over').map(({ m }) => ({ label: `${m.code} · ${m.name}`, sub: `${machineText(m)} · ${site(m.project_id)}`, href: `/app/equipment/fuel?id=${m.asset_id}`, when: null as string | null }))];
  return [
    { key: 'iade-bekler', group: tx('Procurement'), level: 'r', title: tx('Goods went back, and what has to come for them is open'), owner: tx('Procurement'), why: tx('Their credit note or the new goods did not come, or nobody has decided what we want.'), rows: back.map(({ r }) => ({ label: `${r.number} · ${r.vendor ?? ''}`, sub: returnText(r, today), href: `/app/procurement/returns?id=${r.doc_id}`, when: r.on_day })) },
    { key: 'ortak-alim', group: tx('Procurement'), level: 'b', title: tx('Several sites want the same material now'), owner: tx('Procurement'), why: tx('Asked once with the whole quantity, it costs less than asked by each site alone.'), rows: wanted.map((g) => ({ label: g.item, sub: `${spreadText(g)} · ${tx('needed from {d}', { d: fmtDay(g.from) })}`, href: `/app/supply-chain/together?code=${encodeURIComponent(g.code)}`, when: g.from })) },
    { key: 'taseron-malzeme', group: tx('Warehouse'), level: 'a', title: tx('Material of a subcontractor has to be counted or settled'), owner: tx('Warehouse'), why: tx('What is missing can only be taken off before his last payment.'), rows: accounts.map(({ h, s: st }) => ({ label: `${h.name} · ${h.vendor}`, sub: `${HANDED_STATE[st]}: ${handedText(h, today)}`, href: `/app/wms/handed?id=${h.id}`, when: h.count_on ?? h.last_slip })) },
    { key: 'beton-fark', group: tx('Site'), level: 'a', title: tx('Concrete: more came than the form holds, and nobody said why'), owner: tx('Site management'), why: tx('The reason is known in the first days only; after a month nobody can say it any more.'), rows: poured.map(({ p, l }) => ({ label: `${elementName(p.element)}${p.location ? ` · ${p.location}` : ''}`, sub: `${pourText(p, l, today)} · ${site(p.project_id)}`, href: `/app/site/concrete?id=${p.id}`, when: p.pour_date })) },
    { key: 'yakit-fark', group: tx('Equipment'), level: 'a', title: tx('Fuel that the hours or the tank do not explain'), owner: tx('Equipment'), why: tx('A machine burns far above its norm, was filled without working, or a tank holds less than its book.'), rows: fuel },
  ];
}
