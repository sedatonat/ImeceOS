import Link from 'next/link';
import { Search } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Empty, FilterChips, StatusPill, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { accPerms, JOURNAL_KIND_TR, JOURNAL_STATUS_TR, money, range, SOURCE } from '@/lib/accounting';
import { AccNav, NoAccess, RangeBar } from '../nav';

type SP = { durum?: string; tur?: string; q?: string; bas?: string; bit?: string };

/** Yevmiye fişleri: durum sekmesi, arama, tür süzgeci, tarih aralığı. */
export default async function Fisler({ searchParams: sp }: { searchParams: SP }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title="Yevmiye fişleri" /><NoAccess /></div>;
  const { from, to } = range(sp);
  const durum = sp.durum === 'draft' || sp.durum === 'posted' ? sp.durum : '';
  let q = supabase.from('acc_journals').select('id, number, entry_date, description, kind, status, source_table, source_id, reversed_by, reversal_of, acc_journal_lines(debit)')
    .gte('entry_date', from).lte('entry_date', to).order('entry_date', { ascending: false }).order('number', { ascending: false }).limit(500);
  if (durum) q = q.eq('status', durum);
  if (sp.tur && JOURNAL_KIND_TR[sp.tur]) q = q.eq('kind', sp.tur);
  if (sp.q) q = q.or(`number.ilike.%${sp.q.replace(/[%,()]/g, '')}%,description.ilike.%${sp.q.replace(/[%,()]/g, '')}%`);
  const [{ data: rows, error }, { count: nDraft }] = await Promise.all([
    q, supabase.from('acc_journals').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
  ]);
  const link = (patch: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]); return `/app/accounting/entries?${u}`; };
  const chips = [
    ...(sp.tur ? [{ label: <>Tür: <b>{JOURNAL_KIND_TR[sp.tur]}</b></>, href: link({ tur: undefined }) }] : []),
    ...(sp.q ? [{ label: <>Arama: <b>{sp.q}</b></>, href: link({ q: undefined }) }] : []),
  ];
  return (
    <div>
      <PageHead title="Yevmiye fişleri" kicker="Muhasebe · elle ve otomatik fişler">
        <a href={`/app/accounting/entries/csv?bas=${from}&bit=${to}`} className="btn-ghost">CSV (Logo / Mikro)</a>
        {P.post && <Link href="/app/accounting/entries/new" className="btn-gold">Yeni fiş</Link>}
      </PageHead>
      <AccNav at="/app/accounting/entries" />
      <div className="space-y-3 p-4 sm:p-6">
        <StatusTabs cur={durum} href={(k) => link({ durum: k || undefined })} tabs={[{ k: '', l: 'Tümü' }, { k: 'draft', l: 'Taslak', n: nDraft ?? 0, tone: 'warn' }, { k: 'posted', l: 'Kesin', tone: 'ok' }]} />
        <div className="flex flex-wrap items-end gap-2">
          <form className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 sm:max-w-sm">
            {Object.entries(sp).filter(([k, v]) => v && k !== 'q').map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <Search size={15} className="text-muted" /><input name="q" defaultValue={sp.q ?? ''} placeholder="Fiş no ya da açıklama…" className="w-full bg-transparent py-2 text-sm outline-none" />
          </form>
          <RangeBar from={from} to={to}>
            {durum && <input type="hidden" name="durum" value={durum} />}
            <select name="tur" defaultValue={sp.tur ?? ''} className="input !w-40"><option value="">Tüm türler</option>{Object.entries(JOURNAL_KIND_TR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </RangeBar>
        </div>
        <FilterChips chips={chips} clear="/app/accounting/entries" />
        {error && <p className="text-sm text-danger">Liste okunamadı: {error.message}</p>}
        <div className="card overflow-x-auto">
          <table className="tbl min-w-full">
            <thead><tr><th>No</th><th>Tarih</th><th>Açıklama</th><th>Tür</th><th>Kaynak</th><th className="text-end">Tutar</th><th>Durum</th></tr></thead>
            <tbody>{(rows ?? []).map((j: any) => (
              <tr key={j.id}>
                <td><Link href={`/app/accounting/entries/${j.id}`} className="code text-gold">{j.number}</Link></td>
                <td className="whitespace-nowrap">{fmtDate(j.entry_date)}</td>
                <td className="max-w-[460px] truncate">{j.description}</td>
                <td>{JOURNAL_KIND_TR[j.kind]}{j.reversed_by && <span className="ms-1.5 chip">ters kayıtlı</span>}</td>
                <td className="text-muted">{j.source_table ? SOURCE[j.source_table]?.[0] ?? j.source_table : '—'}</td>
                <td className="text-end tabular-nums">{money((j.acc_journal_lines ?? []).reduce((a: number, l: any) => a + Number(l.debit), 0))}</td>
                <td><StatusPill s={j.status === 'posted' ? 'approved' : 'draft'} label={JOURNAL_STATUS_TR[j.status]} /></td>
              </tr>))}</tbody>
          </table>
          {!(rows ?? []).length && <Empty compact title="Bu aralıkta fiş yok" text="Tarih aralığını genişletin ya da süzgeci kaldırın." />}
        </div>
      </div>
    </div>
  );
}
