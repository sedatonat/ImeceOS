import { notFound } from 'next/navigation';
import { requireActive } from './session';
import { addDays, lostDays, restDays, stagesOf, type Claim, type Form, type Purpose } from './claims';
import { loadClaimMoney, loadPeople, loadProjectNames, loadTerms } from './claims-server';
import { todayIst } from './supply-chain-server';
import type { SiteDay } from '@/app/app/contracts/claims/[id]/DayPicker';

export type ClaimRow = Claim & { form: Form; description: string | null; origin: string; origin_ref: string | null; eot_days: number | null; eot_granted_days: number | null; clause: string | null; facts: string | null; owner_id: string | null; created_by: string | null; started_on: string | null; answer: string | null; notice_days: number };
export type Evidence = { id: string; kind: string; ref_id: string | null; label: string; happened_on: string | null };
export type Letter = { mail_id: string; purpose: Purpose; dc_mail: { number: string; subject: string; status: string; sent_at: string | null } | null };

/** Everything in one claim file: the claim, its evidence and letters, and the site record of its days. The file and its printed form read the same. */
export async function loadClaimFile(id: string) {
  const { supabase, user } = await requireActive();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: c } = await supabase.from('v_ct_claims').select('*').eq('id', id).maybeSingle<ClaimRow>();
  if (!c) notFound();
  const today = todayIst(), from = c.started_on ?? c.aware_date ?? today, end = c.effects_end_on ?? today, to = end > addDays(from, 400) ? addDays(from, 400) : end < from ? from : end;
  const [{ data: evidence }, { data: letters }, { data: days }, { data: contract }, money, people, projects, terms, { data: org }] = await Promise.all([
    supabase.from('ct_evidence').select('id, kind, ref_id, label, happened_on').eq('event_id', id).order('happened_on', { nullsFirst: false }).limit(1000),
    supabase.from('ct_letters').select('mail_id, purpose, dc_mail(number, subject, status, sent_at)').eq('event_id', id).order('created_at'),
    supabase.rpc('ct_claim_days', { p_event: id, p_from: from, p_to: to }),
    supabase.from('fin_prime_contracts').select('number, title, client_name, currency').eq('project_id', c.project_id).order('number').limit(1).maybeSingle(),
    loadClaimMoney(supabase, [id]), loadPeople(supabase), loadProjectNames(supabase), loadTerms(supabase), supabase.rpc('current_org'),
  ]);
  const site = ((days ?? []) as SiteDay[]).map((d) => ({ ...d, stopped: d.stopped === null ? null : Number(d.stopped), people: d.people === null ? null : Number(d.people), standby: d.standby === null ? null : Number(d.standby) }));
  const rest = restDays(site);
  const sum = { hours: site.reduce((a, d) => a + (d.stopped ?? 0), 0), lost: lostDays(site), manHours: site.reduce((a, d) => a + (d.stopped ?? 0) * (d.people ?? 0), 0), standby: site.reduce((a, d) => a + (d.stopped ? d.standby ?? 0 : 0), 0), missing: site.filter((d) => !d.report_id && !rest.has(new Date(`${d.day}T12:00:00Z`).getUTCDay())).length };
  return { supabase, user, org, today, c, from, to, stages: stagesOf(c, today), evidence: (evidence ?? []) as Evidence[], letters: (letters ?? []) as unknown as Letter[], site, sum, contract, money: money.get(id) ?? null, people, project: projects.of(c.project_id), terms: terms.of(c.project_id) };
}
