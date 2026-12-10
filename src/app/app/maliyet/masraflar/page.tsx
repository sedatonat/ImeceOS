import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Field, Section, Stat, StatGrid, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive, displayName } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';
import { addExpense, decideExpense, withdrawExpense } from './actions';

const CAT: Record<string, string> = { travel: 'Yol', meal: 'Yemek', lodging: 'Konaklama', fuel: 'Akaryakıt', material: 'Malzeme', other: 'Diğer' };
const ST: Record<string, string> = { pending: 'Onay bekliyor', approved: 'Ödenecek', paid: 'Ödendi', rejected: 'Reddedildi' };

/** Masraf talebi: kişi cebinden harcadığını yazar, yetkili onaylar ve ödendi yapar. */
export default async function Expenses({ searchParams }: { searchParams: { durum?: string } }) {
  const { supabase, user } = await requireActive();
  const { data: org } = await supabase.rpc('current_org');
  const [{ data: rows }, { data: decides }, { data: projects }, { data: people }] = await Promise.all([
    supabase.from('exp_claims').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.rpc('has_perm', { p_org: org, p_key: 'maliyet.expenses.decide' }),
    supabase.from('projects').select('id, job_no, name').order('job_no'),
    supabase.from('profiles').select('id, first_name, last_name, email'),
  ]);
  const all = rows ?? [];
  const durum = searchParams.durum ?? 'pending';
  const shown = all.filter((x) => durum === 'hepsi' || x.status === durum);
  const who = (id: string) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const total = (s: string) => Object.entries(all.filter((x) => x.status === s).reduce((a, x) => { a[x.currency] = (a[x.currency] ?? 0) + Number(x.amount); return a; }, {} as Record<string, number>)).map(([c, v]) => `${fmtNum(v as number)} ${c}`).join(' · ') || '0';
  const n = (s: string) => all.filter((x) => x.status === s).length;

  return (
    <div>
      <PageHead title="Masraflar" kicker={decides ? 'Maliyet & Finans · tüm talepler' : 'Maliyet & Finans · kendi talepleriniz'} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label="Onay bekleyen" value={total('pending')} href="/app/maliyet/masraflar?durum=pending" />
          <Stat label="Ödenecek" value={total('approved')} href="/app/maliyet/masraflar?durum=approved" />
          <Stat label="Ödenen" value={total('paid')} href="/app/maliyet/masraflar?durum=paid" />
        </StatGrid>
        <Section title="Yeni masraf">
          <form action={addExpense} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:items-end">
            <Field label="Harcama tarihi" required><DateField name="spent_on" required /></Field>
            <Field label="Tür"><select name="category" className="input">{Object.entries(CAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Tutar" required><input name="amount" inputMode="decimal" required className="input" /></Field>
            <Field label="Para birimi"><select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></Field>
            <Field label="Açıklama" required><input name="description" required className="input" placeholder="ör. Şantiyeye taksi" /></Field>
            <Field label="Proje"><select name="project_id" className="input"><option value="">— Projesiz —</option>{(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
            <button className="btn-gold">Gönder</button>
          </form>
        </Section>
        <StatusTabs cur={durum} href={(k) => `/app/maliyet/masraflar?durum=${k}`} tabs={[{ k: 'pending', l: 'Bekleyen', n: n('pending'), tone: 'warn' }, { k: 'approved', l: 'Ödenecek', n: n('approved'), tone: 'ok' }, { k: 'paid', l: 'Ödenen' }, { k: 'rejected', l: 'Reddedilen', tone: 'danger' }, { k: 'hepsi', l: 'Hepsi' }]} />
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Kim</th><th>Tarih</th><th>Tür</th><th>Açıklama</th><th>Proje</th><th className="num">Tutar</th><th>Durum</th><th /></tr></thead>
            <tbody>{shown.map((x) => { const mine = x.requested_by === user.id; return (
              <tr key={x.id}>
                <td>{who(x.requested_by)}</td><td>{fmtDate(x.spent_on)}</td><td>{CAT[x.category]}</td><td>{x.description}</td>
                <td>{(projects ?? []).find((p) => p.id === x.project_id)?.job_no ?? '—'}</td>
                <td className="num">{fmtNum(x.amount)} {x.currency}</td><td><StatusPill s={x.status} label={ST[x.status]} /></td>
                <td>
                  <div className="flex justify-end gap-2">
                    {decides && !mine && x.status === 'pending' && <form action={decideExpense} className="flex gap-2"><input type="hidden" name="id" value={x.id} /><button name="status" value="approved" className="btn-ghost !py-1 text-[12px]">Onayla</button><button name="status" value="rejected" className="btn-danger !py-1 text-[12px]">Reddet</button></form>}
                    {decides && !mine && x.status === 'approved' && <form action={decideExpense}><input type="hidden" name="id" value={x.id} /><button name="status" value="paid" className="btn-ghost !py-1 text-[12px]">Ödendi</button></form>}
                    {mine && x.status === 'pending' && <form action={withdrawExpense}><input type="hidden" name="id" value={x.id} /><button className="text-[12px] text-muted hover:text-danger">Geri çek</button></form>}
                  </div>
                </td>
              </tr>); })}</tbody>
          </table>
          {!shown.length && <Empty compact title="Bu listede masraf yok" />}
        </div>
      </div>
    </div>
  );
}
