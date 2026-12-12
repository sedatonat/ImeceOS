import DateField from '@/components/DateField';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import { StatusPill, StatusMark } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtNum, fmtDate } from '@/lib/format';
import { VTYPE, VSTATUS, PASSIVE_REASONS, taxCheck } from '@/lib/vendors';
import { saveVendor, changeVendorStatus } from '../actions';
import Reminders from '@/components/Reminders';

export default async function Vendor({ params }: { params: { id: string } }) {
  const { supabase } = await requireActive();
  const isNew = params.id === 'yeni';
  const { data: v } = isNew ? { data: null as any } : await supabase.from('vendors').select('*').eq('id', params.id).maybeSingle();
  if (!isNew && !v) notFound();
  const [{ data: pos }, { data: rv }, { data: rt }, { data: inv }, { data: ncr }, { data: target }] = isNew ? [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: null }] as any[] : await Promise.all([
    supabase.from('v_po').select('id, number, title, status, gross_total, currency, created_at, bidding_type').eq('vendor_id', v.id).order('created_at', { ascending: false }),
    supabase.from('rfq_vendors_r').select('rfq_id, status, quote_total, currency, tech_result, invited_at, passive_at, rfq(number, title, status)').eq('vendor_id', v.id),
    supabase.from('vendor_ratings').select('score, comment, created_at').eq('vendor_id', v.id).order('created_at', { ascending: false }),
    supabase.from('invoices').select('id, invoice_no, invoice_date, status, net_amount, currency').eq('vendor_id', v.id).order('invoice_date', { ascending: false }).limit(20),
    supabase.from('ncr').select('number, title, status, severity').eq('vendor_id', v.id),
    v?.merged_into ? supabase.from('vendors').select('id, name').eq('id', v.merged_into).single() : Promise.resolve({ data: null }),
  ]);
  const { data: pr } = isNew ? { data: [] as any[] } : await supabase.from('po').select('rfq_id').eq('vendor_id', v.id).not('rfq_id', 'is', null);
  const won = new Set((pr ?? []).map((p: any) => p.rfq_id));
  const quoted = (rv ?? []).filter((x: any) => x.quote_total !== null || x.status === 'quoted');
  const st = VSTATUS.find((x) => x[0] === v?.status);
  const tw = v ? taxCheck(v.country, v.tax_no) : null;
  const F = ({ n, l, half = true, ...p }: any) => <label className={`block text-[11px] text-muted ${half ? '' : 'sm:col-span-2'}`}>{l}{p.type === 'date' ? <DateField name={n} defaultValue={v?.[n] ?? ''} className="input mt-1" /> : <input name={n} defaultValue={v?.[n] ?? ''} className="input mt-1" {...p} />}</label>;
  return (
    <div>
      <PageHead back={{ href: '/app/tedarikciler', label: 'Tedarikçiler' }} status={!isNew && st ? <StatusMark s={v.status} label={st[1]} /> : undefined} title={isNew ? 'Yeni tedarikçi' : v.name} kicker={isNew ? 'Kayıttan önce mükerrer kontrolü yapılır (vergi no, benzer ad, Kiril–Latin)' : `${VTYPE.find((x) => x[0] === v.vendor_type)?.[1] ?? v.vendor_type} · ${st?.[1]}${v.status_reason ? ` · ${v.status_reason}` : ''}${v.status_date ? ` · ${fmtDate(v.status_date)}` : ''}`}>
      </PageHead>
      {target && <div className="mx-4 mt-4 sm:mx-6 rounded-lg border border-warn/40 p-3 text-sm text-warn">Bu kayıt <Link href={`/app/tedarikciler/${target.id}`} className="underline">{target.name}</Link> ile birleştirildi; yeni işlemler o kayıtta.</div>}
      <div className="grid gap-4 p-4 sm:p-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <form action={saveVendor} className="card grid gap-3 p-4 sm:grid-cols-4">
            {!isNew && <input type="hidden" name="id" value={v.id} />}
            <F n="name" l="Unvan *" half={false} required />
            <label className="block text-[11px] text-muted">Tip<select name="vendor_type" defaultValue={v?.vendor_type ?? 'supplier'} className="input mt-1">{VTYPE.map(([k, l, d]) => <option key={k} value={k} title={d}>{l}</option>)}</select></label>
            <F n="tax_no" l={`Vergi no${tw ? ` · ⚠ ${tw}` : ''}`} />
            <F n="country" l="Ülke (TR, RU…)" /><F n="city" l="Şehir" /><F n="contact_name" l="Yetkili" /><F n="email" l="E-posta" />
            <F n="phone" l="Telefon" /><F n="payment_terms" l="Ödeme koşulu" /><F n="approved_until" l="Onaylı tedarikçi bitiş" type="date" />
            <label className="block text-[11px] text-muted sm:col-span-2">Kategori kodları (virgülle)<input name="category_codes" defaultValue={(v?.category_codes ?? []).join(', ')} className="input mt-1" /></label>
            <label className="block text-[11px] text-muted sm:col-span-4">Notlar<textarea name="notes" defaultValue={v?.notes ?? ''} className="input mt-1" /></label>
            <div className="flex items-center gap-3 sm:col-span-4"><button className="btn-gold">{isNew ? 'Kontrol et ve kaydet' : 'Kaydet'}</button>{isNew && <label className="text-[12px] text-muted"><input type="checkbox" name="force" value="1" /> Benzer kayıt olsa da yine de ekle</label>}</div>
          </form>
          {(v?.legal_name || v?.materials || v?.brands || v?.address || v?.website) && <section className="card space-y-1 p-4 text-sm">
            <p className="font-semibold">Firma bilgisi</p>
            {[['Ticari unvan', v.legal_name], ['Malzeme / hizmet', v.materials], ['Markalar', v.brands], ['Adres', v.address]].filter((x) => x[1]).map(([l, x]) => <p key={String(l)}><span className="text-muted">{l}: </span>{x}</p>)}
            <p className="flex flex-wrap gap-3 pt-1 text-[12px]">{/^https?:\/\//i.test(v.website ?? '') && <a href={v.website} target="_blank" rel="noopener noreferrer nofollow" className="text-gold">Web sitesi ↗</a>}
              {v.source === 'tradeartery' && <a href={`https://tradeartery.com/tedarikci/f/${encodeURIComponent(v.source_id)}/`} target="_blank" rel="noopener noreferrer" className="text-gold">TradeArtery sayfası ↗</a>}</p>
          </section>}
          {Object.keys(v?.details ?? {}).length > 0 && <section className="card p-4 text-sm">
            <p className="mb-2 font-semibold">Ek bilgiler</p>
            <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">{Object.entries(v.details as Record<string, string>).sort((a, b) => a[0].localeCompare(b[0], 'tr')).map(([l, x]) => <div key={l}><dt className="text-[11px] text-muted">{l}</dt><dd className="break-words">{x}</dd></div>)}</dl>
          </section>}
          {!isNew && <>
            <section className="card overflow-x-auto p-3"><p className="mb-2 font-semibold">RFQ geçmişi · {rv?.length ?? 0} davet · {quoted.length} teklif · {(rv ?? []).filter((x: any) => won.has(x.rfq_id)).length} kazanma</p>
              <table className="tbl"><thead><tr><th>RFQ</th><th>Başlık</th><th>Davet</th><th>Teklif</th><th>Teknik</th><th>Pasif tarihi</th><th>Sonuç</th></tr></thead>
                <tbody>{(rv ?? []).map((x: any) => <tr key={x.rfq_id}><td><Link href={`/app/rfq/${x.rfq_id}`} className="font-mono text-[12px] text-gold">{x.rfq?.number}</Link></td><td className="text-[12px]">{x.rfq?.title}</td><td className="text-[12px]">{fmtDate(x.invited_at)}</td><td className="text-end font-mono">{x.quote_total !== null ? `${fmtNum(x.quote_total)} ${x.currency ?? ''}` : '—'}</td><td className="text-[12px]">{x.tech_result ?? <span className="text-warn">yok</span>}</td><td className="text-[12px]">{fmtDate(x.passive_at)}</td><td className="text-[12px]">{won.has(x.rfq_id) ? <span className="text-ok">kazandı</span> : x.rfq?.status}</td></tr>)}</tbody></table></section>
            <section className="card overflow-x-auto p-3"><p className="mb-2 font-semibold">Siparişler · {pos?.length ?? 0}</p>
              <table className="tbl"><tbody>{(pos ?? []).map((p: any) => <tr key={p.id}><td><Link href={`/app/siparisler/${p.id}`} className="font-mono text-[12px] text-gold">{p.number}</Link></td><td>{p.title}</td><td className="text-[12px] text-muted">{p.bidding_type}</td><td className="text-end font-mono">{fmtNum(p.gross_total)} {p.currency}</td><td className="text-[12px]">{p.status}</td><td className="text-[12px]">{fmtDate(p.created_at)}</td></tr>)}</tbody></table></section>
          </>}
        </div>
        {!isNew && <div className="space-y-4">
          <form action={changeVendorStatus} className="card space-y-2 p-4">
            <input type="hidden" name="id" value={v.id} /><p className="font-semibold">Durum</p>
            <select name="status" defaultValue={v.status} className="input">{VSTATUS.filter((x) => x[0] !== 'merged').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select name="reason" defaultValue={v.status_reason ?? ''} className="input"><option value="">Gerekçe…</option>{PASSIVE_REASONS.map((r) => <option key={r}>{r}</option>)}</select>
            <button className="btn-gold w-full">Durumu kaydet</button>
            <p className="text-[11px] text-muted">Devre dışı (ör. tasfiye) ve kara listedeki firmalar RFQ'ya davet edilemez ve değerlendirme raporlarına girmez.</p>
          </form>
          <Reminders type="vendor" id={v.id} />
          <section className="card p-4"><p className="font-semibold">Puanlar</p>{(rt ?? []).map((r: any, i: number) => <p key={i} className="border-b border-border/60 py-1 text-[12px]"><b>{fmtNum(r.score, 1)}</b> · {fmtDate(r.created_at)} · {r.comment}</p>)}{!rt?.length && <p className="text-[12px] text-muted">Henüz değerlendirme yok. <Link href="/app/diger/puan" className="text-gold">Puanla →</Link></p>}</section>
          <section className="card p-4"><p className="font-semibold">Faturalar</p>{(inv ?? []).map((i: any) => <Link key={i.id} href={`/app/maliyet/faturalar/${i.id}`} className="flex justify-between border-b border-border/60 py-1 text-[12px] hover:text-gold"><span className="font-mono">{i.invoice_no}</span><span>{fmtNum(i.net_amount)} {i.currency} · {i.status}</span></Link>)}{!inv?.length && <p className="text-[12px] text-muted">Yok.</p>}</section>
          <section className="card p-4"><p className="font-semibold">NCR</p>{(ncr ?? []).map((n: any) => <p key={n.number} className="text-[12px]">{n.number} · {n.title} · {n.severity} · {n.status}</p>)}{!ncr?.length && <p className="text-[12px] text-muted">Yok.</p>}</section>
        </div>}
      </div>
    </div>
  );
}
