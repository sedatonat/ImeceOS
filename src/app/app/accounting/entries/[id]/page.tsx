import Link from 'next/link';
import { notFound } from 'next/navigation';
import DateField from '@/components/DateField';
import { PageHead } from '@/components/Shell';
import { Empty, Props, Section, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { accPerms, JOURNAL_KIND_TR, JOURNAL_STATUS_TR, money, SOURCE, todayIso } from '@/lib/accounting';
import { AccNav, NoAccess } from '../../nav';
import { addJournalLine, deleteJournal, deleteJournalLine, postJournal, reverseJournal } from '../../actions';

/** Fiş detayı: satırlar, borç/alacak toplamı; taslakta satır ekle ve kesinleştir, kesin fişte ters kayıt. */
export default async function Journal({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const P = await accPerms(supabase);
  if (!P.view) return <div><PageHead title="Fiş" /><NoAccess /></div>;
  const { data: j } = await supabase.from('acc_journals').select('*').eq('id', params.id).maybeSingle();
  if (!j) notFound();
  const draft = j.status === 'draft';
  const [{ data: lines }, { data: accounts }, { data: parties }, { data: projects }, { data: rev }] = await Promise.all([
    supabase.from('acc_journal_lines').select('*, acc_accounts(code, name), acc_parties(code, name), projects(job_no)').eq('journal_id', j.id).order('line_no'),
    draft ? supabase.from('acc_accounts').select('code, name, party_mode').eq('is_active', true).eq('is_postable', true).order('code') : Promise.resolve({ data: [] as any[] }),
    draft ? supabase.from('acc_parties').select('id, code, name').eq('is_active', true).order('name') : Promise.resolve({ data: [] as any[] }),
    draft ? supabase.from('projects').select('id, job_no, name').order('job_no') : Promise.resolve({ data: [] as any[] }),
    supabase.from('acc_journals').select('id, number').in('id', [j.reversal_of, j.reversed_by].filter(Boolean) as string[]),
  ]);
  const d = (lines ?? []).reduce((a: number, l: any) => a + Number(l.debit), 0);
  const c = (lines ?? []).reduce((a: number, l: any) => a + Number(l.credit), 0);
  const diff = Math.round((d - c) * 100) / 100;
  const num = (id?: string | null) => (rev ?? []).find((r: any) => r.id === id)?.number;
  const src = j.source_table ? SOURCE[j.source_table] : null;
  const editable = draft && P.post && ['manual', 'opening'].includes(j.kind);
  return (
    <div>
      <PageHead title={`${j.number} · ${j.description}`} back={{ href: '/app/accounting/entries', label: 'Fişler' }}
        status={<StatusMark s={draft ? 'draft' : 'approved'} label={JOURNAL_STATUS_TR[j.status]} />}
        meta={<><span>{fmtDate(j.entry_date)}</span><span>{JOURNAL_KIND_TR[j.kind]}</span>{src && <Link href={src[1](j.source_id)} className="text-gold hover:underline">{src[0]} →</Link>}</>}>
        {editable && <form action={deleteJournal}><input type="hidden" name="id" value={j.id} /><button className="btn-ghost">Taslağı sil</button></form>}
        {editable && <form action={postJournal}><input type="hidden" name="id" value={j.id} /><button className="btn-gold" disabled={diff !== 0 || (lines ?? []).length < 2}>Kesinleştir</button></form>}
      </PageHead>
      <AccNav at="/app/accounting/entries" />
      <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Section title="Satırlar" sub={draft ? (diff === 0 ? 'Borç = alacak: kesinleştirilebilir' : `Fark ${money(Math.abs(diff))} ${diff > 0 ? 'borç fazlası' : 'alacak fazlası'}`) : 'Kesin fiş değişmez'} pad={false}>
            <div className="overflow-x-auto"><table className="tbl min-w-full">
              <thead><tr><th>#</th><th>Hesap</th><th>Cari</th><th>Proje · WPS</th><th>Açıklama</th><th className="text-end">Borç</th><th className="text-end">Alacak</th><th>Döviz</th>{editable && <th />}</tr></thead>
              <tbody>{(lines ?? []).map((l: any) => (
                <tr key={l.id}>
                  <td className="text-muted">{l.line_no}</td>
                  <td className="whitespace-nowrap"><Link href={`/app/accounting/ledger?hesap=${encodeURIComponent(l.acc_accounts?.code)}`} className="code text-gold">{l.acc_accounts?.code}</Link> {l.acc_accounts?.name}</td>
                  <td>{l.acc_parties ? <Link href={`/app/accounting/accounts/${l.party_id}`} className="hover:text-gold">{l.acc_parties.name}</Link> : '—'}</td>
                  <td className="text-muted">{[l.projects?.job_no, l.wps_code].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="max-w-[280px] truncate">{l.description}</td>
                  <td className="text-end tabular-nums">{money(l.debit, true)}</td>
                  <td className="text-end tabular-nums">{money(l.credit, true)}</td>
                  <td className="text-muted">{l.currency !== 'TRY' ? `${money(l.amount_fc)} ${l.currency} @ ${Number(l.fx_rate).toLocaleString('tr-TR', { maximumFractionDigits: 4 })}` : ''}</td>
                  {editable && <td><form action={deleteJournalLine}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="journal_id" value={j.id} /><button className="text-[12px] text-muted hover:text-danger">Sil</button></form></td>}
                </tr>))}</tbody>
              <tfoot><tr className="font-semibold"><td colSpan={5}>Toplam</td><td className="text-end tabular-nums">{money(d)}</td><td className="text-end tabular-nums">{money(c)}</td><td colSpan={editable ? 2 : 1} className={diff ? 'text-danger' : 'text-ok'}>{diff ? `Fark ${money(diff)}` : 'Dengeli'}</td></tr></tfoot>
            </table></div>
            {!(lines ?? []).length && <Empty compact title="Satır yok" text="Aşağıdan en az iki satır girin." />}
          </Section>

          {editable && (
            <Section title="Satır ekle" sub="Ya borç ya alacak yazın. Cari zorunlu hesaplarda (120, 320, 159, 340 …) cari seçin.">
              <form action={addJournalLine} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
                <input type="hidden" name="journal_id" value={j.id} />
                <label className="text-[11px] text-muted lg:col-span-2">Hesap
                  <input name="account_code" list="acc-codes" required className="input" placeholder="ör. 102.01" />
                  <datalist id="acc-codes">{(accounts ?? []).map((a: any) => <option key={a.code} value={a.code}>{a.name}{a.party_mode === 'required' ? ' · cari zorunlu' : ''}</option>)}</datalist>
                </label>
                <label className="text-[11px] text-muted">Borç<input name="debit" inputMode="decimal" className="input text-end" /></label>
                <label className="text-[11px] text-muted">Alacak<input name="credit" inputMode="decimal" className="input text-end" /></label>
                <label className="text-[11px] text-muted">Cari<select name="party_id" className="input"><option value="">—</option>{(parties ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
                <label className="text-[11px] text-muted">Proje<select name="project_id" className="input"><option value="">—</option>{(projects ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></label>
                <label className="text-[11px] text-muted">Maliyet merkezi (WPS)<input name="wps_code" className="input" /></label>
                <label className="text-[11px] text-muted">Açıklama<input name="description" className="input" /></label>
                <details className="text-[11px] text-muted lg:col-span-4"><summary className="cursor-pointer">Dövizli satır</summary>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <label>Döviz<select name="currency" className="input"><option>TRY</option><option>EUR</option><option>USD</option><option>GBP</option></select></label>
                    <label>Kur<input name="fx_rate" inputMode="decimal" className="input" /></label>
                    <label>Döviz tutarı<input name="amount_fc" inputMode="decimal" className="input" /></label>
                  </div>
                  <p className="mt-1">Borç / alacak her zaman TL yazılır; döviz bilgisi ekstre ve aktarım içindir.</p>
                </details>
                <div className="lg:col-span-4"><button className="btn-ghost">Satırı ekle</button></div>
              </form>
            </Section>
          )}
        </div>
        <aside className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Props title="Fiş" rows={[
            ['Numara', j.number], ['Tarih', fmtDate(j.entry_date)], ['Tür', JOURNAL_KIND_TR[j.kind]], ['Durum', JOURNAL_STATUS_TR[j.status]],
            ['Kesinleşme', j.posted_at ? fmtDateTime(j.posted_at) : '—'],
            ['Düzelttiği fiş', j.reversal_of ? <Link key="o" href={`/app/accounting/entries/${j.reversal_of}`} className="text-gold">{num(j.reversal_of)}</Link> : '—'],
            ['Ters kaydı', j.reversed_by ? <Link key="r" href={`/app/accounting/entries/${j.reversed_by}`} className="text-gold">{num(j.reversed_by)}</Link> : '—'],
          ]} />
          {!draft && !j.reversed_by && j.kind !== 'reversal' && P.post && (
            <form action={reverseJournal} className="card grid gap-2 p-4">
              <p className="text-[13px] font-semibold">Ters kayıt</p>
              <p className="text-[12px] text-muted">Aynı satırlar borç ve alacak yer değiştirerek yeni bir fişe yazılır. Tarih açık bir dönemde olmalı.</p>
              <input type="hidden" name="id" value={j.id} />
              <label className="text-[11px] text-muted">Tarih<DateField name="date" defaultValue={todayIso()} /></label>
              <input name="note" className="input" placeholder="Gerekçe" />
              <button className="btn-danger">Ters kayıt oluştur</button>
            </form>
          )}
          {j.kind === 'auto' && <p className="text-[12px] text-muted">Otomatik fiş kaynağından gelir. Düzeltme gerekiyorsa kaynağı (fatura, hakediş, ödeme) iptal edin ya da bu fişi ters kayıtla kapatıp elle fiş yazın.</p>}
        </aside>
      </div>
    </div>
  );
}
