import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileText, ArrowLeft, Send } from 'lucide-react';
import { dccPage, pickerOptions } from '@/lib/dcc-server';
import { loadCfg, outcomeOf } from '@/lib/dcc-config';
import { fmtDate } from '@/lib/format';
import { DCC_BASE, today, daysLate } from '@/lib/dcc';
import { Tag } from '../../../kit';
import SelectAll from '../../../SelectAll';
import Picker from '../../../Picker';
import { submitReview, delegate, addComment } from '../../../wf-actions';

/** Doküman inceleme · liste görünümü (Aconex "Document Review (List Mode) - WF-000068 : Step"): her doküman için sonuç ve yorum; seçilenleri gönder. */
export default async function ReviewList({ params, searchParams: sp }: { params: { id: string }; searchParams: { step?: string; tab?: string } }) {
  const { supabase: s, user, org } = await dccPage();
  const { data: w } = await s.from('dc_reviews').select('id, number, title, note, project_id, review_set_id, status, outcome_rule').eq('id', params.id).maybeSingle();
  if (!w) notFound();
  const { data: step } = sp.step ? await s.from('dc_review_steps').select('id, name, seq, days').eq('id', sp.step).maybeSingle() : { data: null };
  let q = s.from('dc_wf_doc_steps').select('id, revision_id, status, outcome, comment, date_due, assignees, sub_review_id, dc_revisions(id, rev, version, file_name, doc_status, dc_documents!dc_revisions_document_id_fkey(id, number, title))').eq('review_id', w.id).eq('status', 'in_progress').contains('assignees', [user.id]);
  if (step) q = q.eq('step_id', step.id);
  const [{ data: rows }, cfg, opts, { count: ncom }] = await Promise.all([
    q, loadCfg(s, w.project_id), pickerOptions(s, w.project_id),
    s.from('dc_review_comments').select('id', { count: 'exact', head: true }).eq('review_id', w.id),
  ]);
  const set = cfg.set(w.review_set_id);
  const labels = set?.labels ?? [];
  const t = today();
  const tab = sp.tab === 'crs' ? 'crs' : 'docs';

  return (
    <form>
      <input type="hidden" name="review_id" value={w.id} />
      <div className="sticky top-10 z-20 flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3 sm:px-6">
        <Link href={`${DCC_BASE}/workflows/${w.id}`} aria-label="Geri" className="rounded-full border border-border p-1.5 text-muted hover:text-ink"><ArrowLeft size={15} /></Link>
        <h1 className="text-[18px] font-semibold">Doküman inceleme (liste) · <span className="font-mono">{w.number}</span> : {step?.name ?? 'tüm adımlar'}</h1>
        <span className="text-[12px] text-muted">{w.number}: {(rows ?? []).length} doküman size atanmış</span>
        <button formAction={submitReview} disabled={!(rows ?? []).length} className="ml-auto flex h-9 items-center gap-1.5 rounded-md bg-ink px-5 text-[13px] font-semibold text-canvas disabled:opacity-40"><Send size={14} />Seçilenleri gönder</button>
      </div>
      <nav className="flex gap-1 border-b border-border px-4 sm:px-6">
        <Link href={`?step=${sp.step ?? ''}`} className={`border-b-2 px-3 py-2 text-[13px] ${tab === 'docs' ? 'border-gold font-semibold' : 'border-transparent text-muted'}`}>İncelenecek dokümanlar ({(rows ?? []).length})</Link>
        <Link href={`?step=${sp.step ?? ''}&tab=crs`} className={`border-b-2 px-3 py-2 text-[13px] ${tab === 'crs' ? 'border-gold font-semibold' : 'border-transparent text-muted'}`}>Yorum listesine ekle ({ncom ?? 0})</Link>
      </nav>
      <div className="space-y-3 p-4 sm:p-6">
        {w.note && <p className="rounded-lg bg-surface-2 px-3 py-2 text-[13px]"><b>Başlatanın notu:</b> {w.note}</p>}
        {tab === 'docs' && (
          <>
            <div className="card flex flex-wrap items-end gap-3 p-3 text-[13px]">
              <SelectAll name="sel" />
              <div><label htmlFor="b-o" className="text-[11px] text-muted">Toplu inceleme · sonuç</label>
                <select id="b-o" name="bulk_outcome" defaultValue="" className="input h-8 w-56 py-1"><option value="">— satırdaki seçim geçerli —</option>{labels.map((l) => <option key={l.code} value={l.code}>{l.code} · {l.label}</option>)}</select></div>
              <div className="min-w-[200px] flex-1"><label htmlFor="b-c" className="text-[11px] text-muted">Toplu yorum</label><input id="b-c" name="bulk_comment" className="input h-8 py-1" /></div>
              <div className="min-w-[240px]"><Picker name="to" options={opts.filter((o: any) => o.v.startsWith('u:'))} single placeholder="Devredilecek kişi" /></div>
              <button formAction={delegate} className="btn-ghost h-8 py-1">Seçilenleri devret</button>
            </div>
            <div className="card overflow-x-auto">
              <table className="tbl min-w-[1100px]">
                <thead><tr><th className="w-8" /><th>Dosya</th><th>Doküman no</th><th>Başlık</th><th>Rev</th><th>Alt iş akışı</th><th>İnceleme sonucu <span className="text-danger">*</span></th><th>Yorum</th><th>Termin</th></tr></thead>
                <tbody>{(rows ?? []).map((r: any) => {
                  const d = r.dc_revisions; const late = r.date_due && r.date_due < t;
                  return (
                    <tr key={r.id}>
                      <td><input type="checkbox" name="sel" value={r.id} aria-label={`${d?.dc_documents?.number} seç`} /></td>
                      <td>{d?.file_name ? <a href={`/api/dcc/file/${d.id}`} target="_blank" aria-label="Dosyayı aç"><FileText size={16} className="text-danger" /></a> : '—'}</td>
                      <td className="whitespace-nowrap font-mono text-[12px]"><Link href={`${DCC_BASE}/documents/${d?.dc_documents?.id}`} className="text-gold">{d?.dc_documents?.number}</Link></td>
                      <td className="max-w-[240px] text-[13px]">{d?.dc_documents?.title}<div className="text-[11px] text-muted">{cfg.lbl('doc_status', d?.doc_status)}</div></td>
                      <td>{d?.rev}</td>
                      <td className="text-[12px]">{r.sub_review_id ? <Link href={`${DCC_BASE}/workflows/${r.sub_review_id}`} className="text-gold">alt iş akışı</Link> : <Link href={`${DCC_BASE}/workflows/new?parent=${w.id}&step=${r.id}&revs=${d?.id}`} className="text-muted hover:text-gold">başlat</Link>}{r.comment?.startsWith('Alt iş akışı') && <div className="text-muted">{r.comment}</div>}</td>
                      <td><select name={`o_${r.id}`} defaultValue="" aria-label="İnceleme sonucu" className="input h-8 w-52 py-1"><option value="">— seçin —</option>{labels.map((l) => <option key={l.code} value={l.code}>{l.code} · {l.label}</option>)}</select></td>
                      <td><input name={`c_${r.id}`} aria-label="Yorum" className="input h-8 w-64 py-1" placeholder={labels.length && labels[labels.length - 1] ? `${labels[labels.length - 1].label} ise neden?` : ''} /></td>
                      <td className={`whitespace-nowrap text-[13px] ${late ? 'font-semibold text-danger' : ''}`}>{fmtDate(r.date_due)}{late && <div className="text-[11px]">{daysLate(r.date_due)} gün gecikti</div>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
              {!(rows ?? []).length && <p className="py-12 text-center text-sm text-muted">Bu adımda size atanmış açık doküman yok. <Link href={`${DCC_BASE}/workflows/${w.id}`} className="text-gold">İş akışına dön</Link></p>}
            </div>
            <div className="flex flex-wrap gap-2 text-[12px] text-muted">{labels.map((l, i) => <span key={l.code}>{i ? '· ' : ''}<Tag tone={l.color}>{l.code}</Tag> {l.label}{i === labels.length - 1 ? ' (red)' : ''}</span>)}</div>
          </>
        )}
      </div>
      {tab === 'crs' && (
        <div className="px-4 pb-6 sm:px-6">
          <div className="card grid gap-2 p-4 sm:grid-cols-[220px_120px_1fr_120px_auto]">
            <select aria-label="Doküman" name="revision_id" className="input h-9 py-1">{(rows ?? []).map((r: any) => <option key={r.id} value={r.revision_id}>{r.dc_revisions?.dc_documents?.number} rev {r.dc_revisions?.rev}</option>)}</select>
            <input aria-label="Yer" name="ref" placeholder="Sayfa / pafta / madde" className="input h-9 py-1" />
            <input aria-label="Yorum" name="comment" placeholder="Yorum" className="input h-9 py-1" />
            <select aria-label="Önem" name="severity" defaultValue="minor" className="input h-9 py-1"><option value="major">Büyük</option><option value="minor">Küçük</option><option value="info">Bilgi</option></select>
            <button formAction={addComment} className="btn-gold h-9 py-1">Ekle</button>
          </div>
          <p className="mt-2 text-[12px] text-muted">Yorumlar iş akışının yorum listesinde (CRS) toplanır; hazırlayan firma cevaplar, siz kapatırsınız. <Link href={`${DCC_BASE}/workflows/${w.id}?tab=crs`} className="text-gold">Listeyi aç</Link></p>
        </div>
      )}
    </form>
  );
}
