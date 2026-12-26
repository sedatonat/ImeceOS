import Link from 'next/link';
import { Check } from 'lucide-react';
import { PageTitle } from '@/app/app/supply-chain/PageTitle';
import { Pill, Section } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { roleLabel } from '@/lib/approval';
import { fmtNum } from '@/lib/format';
import { displayName } from '@/lib/session';
import { L, sys, tx } from '@/lib/tx';
import { setApprovals } from '../actions';
import Steps from './Steps';

type Step = { step: number; role_name: string; min_amount: number };
const KINDS = L([['mr', 'Requisition'], ['po', 'Order'], ['receipt', 'Goods receipt']] as const);
const PLANS = L([
  { key: 'one', name: 'One approval', text: 'One person approves requisitions and orders; goods received need no approval. For a firm where one or two people decide.' },
  { key: 'roles', name: 'Step by step, by role', text: 'Cost control, the purchasing manager, the project manager and others approve in turn. Large amounts take one step more.' },
]);

/** Who approves requisitions, orders and receipts: two ready ways, and the steps one by one for those who want their own. */
export default async function CompanyApprovals() {
  const { supabase, orgId, orgName, installation } = await requireOrg();
  const [{ data: own }, chains, { data: roles }, { data: held }, { data: leads }] = await Promise.all([
    supabase.from('approval_matrix').select('doc_type').eq('org_id', orgId),
    Promise.all(KINDS.map(([k]) => supabase.rpc('approval_steps', { p_type: k }).then((r) => (r.data ?? []) as Step[]))),
    supabase.from('access_roles').select('code, name').neq('code', 'originator').order('name'),
    supabase.from('user_roles').select('role_name, user_id'), supabase.rpc('core_leads'),
  ]);
  const ids = Array.from(new Set((held ?? []).map((h) => h.user_id)));
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, first_name, last_name, email').in('id', ids) : { data: [] as any[] };
  const names = (role: string) => (held ?? []).filter((h) => h.role_name === role).map((h) => (people ?? []).find((p) => p.id === h.user_id)).filter(Boolean).map((p) => displayName(p));
  const mine = new Set((own ?? []).map((r) => r.doc_type));
  const one = chains[2].length === 0 && [chains[0], chains[1]].every((c) => c.length === 1 && c[0].role_name === 'general_manager' && !Number(c[0].min_amount));
  const plan = !mine.size ? 'roles' : one ? 'one' : 'own';
  const choices = (roles ?? []).map((r) => ({ code: r.code, name: roleLabel(r.code) === r.code ? sys(r.name) : roleLabel(r.code) }));

  return (
    <div>
      <PageTitle title={tx('Approvals')} sub={tx('Who approves what at {name}. Records that wait now follow a change too; approvals already given stay.', { name: orgName })}>{plan === 'own' && <Pill tone="gold">{tx('Own steps')}</Pill>}</PageTitle>
      <div className="space-y-5 p-4 sm:p-6">
        <div className="grid gap-4 md:grid-cols-2">
          {PLANS.map((p) => (
            <form key={p.key} action={setApprovals} className={`card relief-sm flex flex-col gap-3 p-5 ${plan === p.key ? 'ring-2 ring-gold' : ''}`}>
              <input type="hidden" name="plan" value={p.key} />
              <h2 className="text-[16px] font-semibold">{p.name}</h2>
              <p className="flex-1 text-[13px] text-muted">{p.text}</p>
              {plan === p.key ? <p className="flex items-center gap-1.5 text-[13px] font-medium"><Check size={16} aria-hidden className="text-ok" />{tx('In use')}</p>
                : leads && <button className="btn-ghost w-fit">{tx('Use this')}</button>}
            </form>))}
        </div>
        {KINDS.map(([k, label], i) => (
          <Section key={k} title={label} pad>
            {chains[i].length ? (
              <ol className="flex flex-wrap items-stretch gap-2">
                {chains[i].map((s, n) => { const who = names(s.role_name); return (
                  <li key={s.role_name} className="pressed min-w-[170px] rounded-xl px-3 py-2 text-[13px]">
                    <b className="block">{n + 1}. {roleLabel(s.role_name)}</b>
                    <span className="block text-[12px] text-muted">{who.length ? `${who.slice(0, 2).join(', ')}${who.length > 2 ? ` +${who.length - 2}` : ''}` : tx('Nobody holds this role: an administrator approves')}</span>
                    {Number(s.min_amount) > 0 && <span className="block text-[12px] text-muted">{tx('only from {n} TRY', { n: fmtNum(s.min_amount, 0) })}</span>}
                  </li>); })}
              </ol>) : <p className="text-[13px] text-muted">{tx('No approval: the record counts as approved when it is sent.')}</p>}
            {leads && (
              <details className="mt-3">
                <summary className="w-fit cursor-pointer text-[13px] text-gold">{tx('Change the steps')}</summary>
                <Steps kind={k} own={mine.has(k)} roles={choices} start={chains[i].map((s) => ({ role: s.role_name, from: Number(s.min_amount) || 0 }))} />
              </details>)}
          </Section>))}
        {installation && <p className="text-[13px] text-muted">{tx('Who holds which role is set on')} <Link href="/admin/roles" className="text-gold hover:underline">{tx('Roles')}</Link>.</p>}
      </div>
    </div>
  );
}
