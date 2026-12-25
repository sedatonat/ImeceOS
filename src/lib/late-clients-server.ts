// Reads the late clients with what was said and promised (0166).
import type { SupabaseClient } from '@supabase/supabase-js';
import { nextStep, STEPS, type Chase, type Client, type Promised, type Step } from './late-clients';
import { loadOpenInvoices } from './statement-server';

/** Every client with open invoices, the one that waits longest first, with his next step. */
export async function loadLateClients(s: SupabaseClient, today: string) {
  const [{ data: raw }, { data: said }, { data: gave }, { data: st }, invoices] = await Promise.all([
    s.rpc('acc_late_clients'), s.from('acc_chases').select('*').order('on_day', { ascending: false }).order('created_at', { ascending: false }).order('id').limit(2000), s.rpc('acc_promises'), s.from('acc_chase_steps').select('days, kind').order('days').order('kind'), loadOpenInvoices(s)]);
  const steps = (st?.length ? st : STEPS) as Step[], chases = (said ?? []) as Chase[], promises = ((gave ?? []) as any[]).map((p) => ({ ...p, came: Number(p.came) })) as Promised[], by = new Map<string, Client>();
  for (const r of (raw ?? []) as any[]) {
    const x: Client = by.get(r.party_id) ?? { party_id: r.party_id, name: r.name, phone: r.phone, email: r.email, property: r.property, cur: [], late_n: 0, oldest_due: null, next_due: null, paid_n: r.paid_n, paid_late: r.paid_late === null ? null : Number(r.paid_late) };
    x.cur.push({ currency: r.currency, open: Number(r.open), late: Number(r.late) }); x.late_n += r.late_n;
    if (r.oldest_due && (!x.oldest_due || r.oldest_due < x.oldest_due)) x.oldest_due = r.oldest_due;
    if (r.next_due && (!x.next_due || r.next_due < x.next_due)) x.next_due = r.next_due;
    by.set(r.party_id, x);
  }
  const rows = [...by.values()].map((r) => {
    const talks = chases.filter((c) => c.party_id === r.party_id), given = promises.filter((p) => p.party_id === r.party_id), late = invoices.filter((i) => i.party_id === r.party_id && i.due < today).map((i) => i.id);
    return { r, talks, given, n: nextStep({ oldest_due: r.oldest_due, next_due: r.next_due, late }, talks, given, steps, today) };
  }).sort((a, b) => (a.r.oldest_due ?? '9').localeCompare(b.r.oldest_due ?? '9') || (a.r.next_due ?? '9').localeCompare(b.r.next_due ?? '9') || a.r.name.localeCompare(b.r.name, 'tr'));
  return { rows, steps, invoices, promised: chases.filter((c) => c.promise_amount && promises.some((p) => p.id === c.id && p.state === 'waiting' && p.latest)) };
}
