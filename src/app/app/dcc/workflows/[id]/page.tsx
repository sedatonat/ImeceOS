import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileText, Play, Square, Download } from 'lucide-react';
import { dccPage, pickerOptions } from '@/lib/dcc-server';
import { loadCfg, outcomeOf } from '@/lib/dcc-config';
import { displayName } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DCC_BASE, STEP_ST, WF_ST, stepSt, today, daysLate } from '@/lib/dcc';
import { Tag, Ok } from '../../kit';
import SelectAll from '../../SelectAll';
import Picker from '../../Picker';
import { initiatorTool, addComment, respondComment } from '../../wf-actions';

const TABS: [string, string][] = [['overview', 'Genel'], ['crs', 'Yorum listesi (CRS)'], ['tools', 'Başlatan araçları']];

/** İş akışı (Aconex Workflow): adım şeması, doküman × adım tablosu, sonuçlar, yorum listesi, başlatan araçları. */
export default async function WorkflowView({ params, searchParams: sp }: { params: { id: string }; searchParams: { tab?: string; ok?: string } }) {
  const { supabase: s, user, org } = await dccPage();
  const { data: w } = await s.from('dc_reviews').select('*, projects(job_no, name), dc_wf_templates(name), dc_orgs!dc_reviews_initiator_org_fkey(code, name), ret:dc_orgs!dc_reviews_return_to_org_fkey(code, name), init:profiles!dc_reviews_initiator_fkey(first_name, last_name, email)').eq('id', params.id).maybeSingle<any>();
  if (!w) notFound();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : 'overview';
  const cfg = await loadCfg(s, w.project_id);
  const set = cfg.set(w.review_set_id);
  const [{ data: steps }, { data: ds }, { data: docs }, { data: comments }] = await Promise.all([
    s.from('dc_review_steps').select('id, seq, stage, name, days, status, due_date, reviewers, cc').eq('review_id', w.id).order('seq'),
    s.from('dc_wf_doc_steps').select('*').eq('review_id', w.id),
    s.from('dc_review_docs').select('revision_id, outcome, dc_revisions(id, rev, version, file_name, doc_status, dc_documents!dc_revisions_document_id_fkey(id, number, title))').eq('review_id', w.id),
    s.from('dc_review_comments').select('*, author:profiles!dc_review_comments_created_by_fkey(first_name, last_name, email), dc_revisions(rev, dc_documents!dc_revisions_document_id_fkey(number))').eq('review_id', w.id).order('created_at'),
  ]);
  const uids = Array.from(new Set((ds ?? []).flatMap((d: any) => d.assignees ?? []).concat((ds ?? []).map((d: any) => d.completed_by).filter(Boolean))));
  const [{ data: profs }, opts] = await Promise.all([
    uids.length ? s.from('profiles').select('id, first_name, last_name, email').in('id', uids) : Promise.resolve({ data: [] as any[] }),
    tab === 'tools' ? pickerOptions(s, w.project_id) : Promise.resolve([] as any[]),
  ]);
  const pn = (u?: string | null) => { const x = (profs ?? []).find((p: any) => p.id === u); return x ? displayName(x) : '—'; };
  const stages = Array.from(new Set((steps ?? []).map((x: any) => x.stage ?? x.seq))).sort((a: any, b: any) => a - b);
  const cell = (rev: string, step: string) => (ds ?? []).find((d: any) => d.revision_id === rev && d.step_id === step);
  const t = today();
  const initiator = w.initiator_org === org.id || org.is_home;
  const myOpen = (ds ?? []).filter((d: any) => d.status === 'in_progress' && (d.assignees ?? []).includes(user.id));
  const overall = w.outcome ? outcomeOf(set, w.outcome) : null;
  const est = (ds ?? []).filter((d: any) => d.status === 'in_progress' || d.status === 'not_started').map((d: any) => d.date_due).filter(Boolean).sort().at(-1);

  return (
    <div>
      <div className="antet bg-canvas border-b border-border px-4 py-3 sm:px-6">
        <p className="text-[12px] text-muted"><Link href={`${DCC_BASE}/workflows`} className="hover:text-ink">İş akışları</Link> · {w.projects?.job_no} · {w.dc_wf_templates?.name ?? 'şablonsuz'}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="tracking-[-0.01em] font-mono text-[18px] font-semibold">{w.number}</h1><span className="text-[18px]">· {w.title}</span>
          <Tag tone={WF_ST[w.status]?.tone}>{WF_ST[w.status]?.label}</Tag>
          {overall && <Tag tone={overall.color}>Sonuç: {overall.code} · {overall.label}</Tag>}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
          <span>Başlatan: {w.init ? displayName(w.init) : ''} · {w.dc_orgs?.name}</span><span>Başlangıç: {fmtDate(w.started_at)}</span>
          <span>İlk termin: {fmtDate(w.original_due ?? w.due_date)}</span>{w.status === 'active' && est && <span>Tahmini bitiş: <b className={est < t ? 'text-danger' : ''}>{fmtDate(est)}</b></span>}
          {w.completed_at && <span>Bitiş: {fmtDate(w.completed_at)}</span>}
          <span>Sonucu belirleyen: {w.outcome_rule === 'lowest' ? 'en düşük adım sonucu' : 'son adımın sonucu'}</span><span>Red: {w.on_reject === 'return' ? 'başlatana dön' : w.on_reject === 'terminate' ? 'sonlandır' : 'devam et'}</span>
          {w.ret && <span>Sonuç gidecek: {w.ret.name}</span>}
        </div>
        {myOpen.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">{Array.from(new Set(myOpen.map((d: any) => d.step_id))).map((sid) => (
            <Link key={sid as string} href={`${DCC_BASE}/workflows/${w.id}/review?step=${sid}`} className="btn-gold h-8 px-3 py-1 text-[13px]">İncele · {(steps ?? []).find((x: any) => x.id === sid)?.name} ({myOpen.filter((d: any) => d.step_id === sid).length})</Link>
          ))}</div>
        )}
      </div>
      {sp.ok && <Ok>{sp.ok === 'basladi' ? 'İş akışı başladı; ilk adımın katılımcılarına bildirildi.' : 'Kararlarınız gönderildi.'}</Ok>}
      <nav className="flex gap-1 border-b border-border px-4 sm:px-6">{TABS.filter(([k]) => k !== 'tools' || (initiator && w.status === 'active')).map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`border-b-2 px-3 py-2 text-[13px] ${k === tab ? 'border-gold font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>{l}{k === 'crs' && (comments ?? []).length ? ` (${(comments ?? []).length})` : ''}</Link>)}</nav>

      <div className="space-y-4 p-4 sm:p-6">
        {tab === 'overview' && (
          <>
            {w.note && <p className="card p-3 text-[13px]"><b>Not:</b> {w.note}</p>}
            {/* Adım şeması */}
            <div className="card overflow-x-auto p-4">
              <div className="flex min-w-max items-center gap-3">
                <Play size={18} className="text-muted" />
                {stages.map((st: any) => (
                  <div key={st} className="flex items-center gap-3">
                    <div className="flex flex-col gap-2">{(steps ?? []).filter((x: any) => (x.stage ?? x.seq) === st).map((x: any) => {
                      const mine = (ds ?? []).filter((d: any) => d.step_id === x.id);
                      const n = (k: string) => mine.filter((d: any) => stepSt(d) === k).length;
                      return (
                        <div key={x.id} className={`w-48 rounded-lg border px-3 py-2 text-[12px] ${x.status === 'active' ? 'border-warn/60 bg-warn/10' : x.status === 'done' ? 'border-ok/50 bg-ok/5' : 'border-border bg-surface-2/50'}`}>
                          <p className="font-semibold">{x.name} <span className="font-normal text-muted">({mine.length})</span></p>
                          <p className="text-muted">{x.days} gün{x.due_date ? ` · ${fmtDate(x.due_date)}` : ''}</p>
                          <p className="mt-0.5 flex flex-wrap gap-x-2">{n('in_progress') ? <span className="text-warn">{n('in_progress')} incelemede</span> : null}{n('overdue') ? <span className="text-danger">{n('overdue')} gecikti</span> : null}{n('completed') ? <span className="text-ok">{n('completed')} tamam</span> : null}{n('not_started') ? <span className="text-muted">{n('not_started')} bekliyor</span> : null}</p>
                        </div>
                      );
                    })}</div>
                    <span className="text-muted">→</span>
                  </div>
                ))}
                <Square size={16} className="text-muted" />
              </div>
            </div>
            {/* Doküman × adım */}
            <div className="card overflow-x-auto">
              <table className="tbl min-w-[900px]">
                <thead><tr><th>Dosya</th><th>Doküman no</th><th>Rev</th><th>Başlık</th>{(steps ?? []).map((x: any) => <th key={x.id}>{x.name}</th>)}<th>Sonuç</th></tr></thead>
                <tbody>{(docs ?? []).map((d: any) => {
                  const r = d.dc_revisions; const oc = d.outcome ? outcomeOf(set, d.outcome) : null;
                  return (
                    <tr key={d.revision_id}>
                      <td>{r?.file_name ? <a href={`/api/dcc/file/${r.id}`} aria-label="İndir"><FileText size={15} className="text-danger" /></a> : '—'}</td>
                      <td className="whitespace-nowrap font-mono text-[12px]"><Link href={`${DCC_BASE}/documents/${r?.dc_documents?.id}`} className="hover:text-gold">{r?.dc_documents?.number}</Link></td>
                      <td>{r?.rev}</td><td className="max-w-[240px] truncate text-[13px]">{r?.dc_documents?.title}</td>
                      {(steps ?? []).map((x: any) => {
                        const c = cell(d.revision_id, x.id);
                        if (!c) return <td key={x.id}>—</td>;
                        const st = STEP_ST[stepSt(c)]; const o = c.outcome ? outcomeOf(set, c.outcome) : null;
                        return (
                          <td key={x.id} className="text-[12px]" title={c.comment ?? ''}>
                            {o ? <Tag tone={o.color}>{o.code} · {o.label}</Tag> : <Tag tone={st.tone}>{st.label}</Tag>}
                            <div className="mt-0.5 text-muted">{c.status === 'completed' ? `${pn(c.completed_by)} · ${fmtDate(c.completed_at)}` : c.status === 'in_progress' ? `${(c.assignees ?? []).map(pn).join(', ')} · ${fmtDate(c.date_due)}` : ''}</div>
                            {c.comment && <div className="max-w-[200px] truncate italic">“{c.comment}”</div>}
                          </td>
                        );
                      })}
                      <td>{oc ? <Tag tone={oc.color}>{oc.code} · {oc.label}</Tag> : w.status === 'active' ? <span className="text-[12px] text-muted">devam ediyor</span> : '—'}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <p className="text-[12px] text-muted">Sonuç seti: {set?.name ?? '—'} · {(set?.labels ?? []).map((l) => `${l.code} ${l.label}`).join(' · ')} (en alttaki etiket red sayılır).</p>
          </>
        )}

        {tab === 'crs' && (
          <div className="space-y-3">
            <div className="flex justify-end"><a href={`/api/dcc/export?kind=crs&review=${w.id}`} className="btn-ghost h-8 py-1 text-[13px]"><Download size={14} />Yorum listesi (Excel / CSV)</a></div>
            <div className="card overflow-x-auto"><table className="tbl min-w-[900px]">
              <thead><tr><th>#</th><th>Doküman</th><th>Yer</th><th>Yorum</th><th>Önem</th><th>Yazan</th><th>Cevap</th><th>Durum</th></tr></thead>
              <tbody>{(comments ?? []).map((c: any, i: number) => (
                <tr key={c.id}>
                  <td>{i + 1}</td><td className="whitespace-nowrap text-[12px]">{c.dc_revisions?.dc_documents?.number} {c.dc_revisions?.rev}</td><td className="text-[12px]">{c.ref}</td>
                  <td className="max-w-[280px] whitespace-pre-wrap text-[13px]">{c.comment}</td><td><Tag tone={c.severity === 'major' ? 'danger' : c.severity === 'minor' ? 'warn' : 'muted'}>{c.severity === 'major' ? 'Büyük' : c.severity === 'minor' ? 'Küçük' : 'Bilgi'}</Tag></td>
                  <td className="text-[12px]">{c.author ? displayName(c.author) : ''}<div className="text-muted">{fmtDateTime(c.created_at)}</div></td>
                  <td className="max-w-[260px] text-[13px]">{c.response ?? (c.status !== 'closed' && <form action={respondComment} className="flex gap-1"><input type="hidden" name="comment_id" value={c.id} /><label htmlFor={`rp-${c.id}`} className="sr-only">Cevap</label><input id={`rp-${c.id}`} name="response" className="input h-8 py-1" placeholder="Cevap" /><button className="btn-ghost h-8 px-2 py-1 text-[12px]">Yaz</button></form>)}</td>
                  <td>{c.status === 'closed' ? <Tag tone="ok">Kapandı</Tag> : <form action={respondComment}><input type="hidden" name="comment_id" value={c.id} /><input type="hidden" name="close" value="1" /><button className="text-[12px] text-gold">{c.status === 'responded' ? 'Cevaplandı · kapat' : 'Kapat'}</button></form>}</td>
                </tr>
              ))}</tbody>
            </table>{!(comments ?? []).length && <p className="py-8 text-center text-[13px] text-muted">Yorum yok.</p>}</div>
            <form action={addComment} className="card grid gap-2 p-4 sm:grid-cols-[200px_120px_1fr_120px_auto]">
              <input type="hidden" name="review_id" value={w.id} />
              <select aria-label="Doküman" name="revision_id" className="input h-9 py-1">{(docs ?? []).map((d: any) => <option key={d.revision_id} value={d.revision_id}>{d.dc_revisions?.dc_documents?.number} rev {d.dc_revisions?.rev}</option>)}</select>
              <input aria-label="Yer" name="ref" placeholder="Sayfa / pafta" className="input h-9 py-1" />
              <input aria-label="Yorum" name="comment" required placeholder="Yorum" className="input h-9 py-1" />
              <select aria-label="Önem" name="severity" defaultValue="minor" className="input h-9 py-1"><option value="major">Büyük</option><option value="minor">Küçük</option><option value="info">Bilgi</option></select>
              <button className="btn-gold h-9 py-1">Ekle</button>
            </form>
          </div>
        )}

        {tab === 'tools' && initiator && w.status === 'active' && (
          <form className="space-y-3">
            <input type="hidden" name="review_id" value={w.id} />
            <div className="card overflow-x-auto">
              <div className="flex items-center gap-2 border-b border-border px-3 py-2"><SelectAll name="sel" /><span className="text-[12px] text-muted">Açık doküman-adım satırlarını seçin</span></div>
              <table className="tbl min-w-[800px]">
                <thead><tr><th className="w-8" /><th>Doküman</th><th>Adım</th><th>Atanan</th><th>Durum</th><th>Termin</th></tr></thead>
                <tbody>{(ds ?? []).filter((d: any) => d.status === 'in_progress' || d.status === 'not_started').map((d: any) => {
                  const doc: any = (docs ?? []).find((x: any) => x.revision_id === d.revision_id)?.dc_revisions; const st = STEP_ST[stepSt(d)];
                  return (
                    <tr key={d.id}><td><input type="checkbox" name="sel" value={d.id} aria-label="Seç" /></td><td className="font-mono text-[12px]">{doc?.dc_documents?.number} · {doc?.rev}</td>
                      <td className="text-[13px]">{(steps ?? []).find((x: any) => x.id === d.step_id)?.name}</td><td className="text-[12px]">{(d.assignees ?? []).map(pn).join(', ')}</td>
                      <td><Tag tone={st.tone}>{st.label}</Tag></td><td className={`text-[13px] ${d.date_due && d.date_due < t && d.status === 'in_progress' ? 'text-danger' : ''}`}>{fmtDate(d.date_due)}{d.date_due && d.date_due < t && d.status === 'in_progress' ? ` · ${daysLate(d.date_due)} g` : ''}</td></tr>
                  );
                })}</tbody>
              </table>
            </div>
            <div className="card grid gap-3 p-4 md:grid-cols-[1fr_auto]">
              <Picker name="to" options={opts as any} placeholder="Yeniden atanacak kişi / ekip (seçili satırlar)" />
              <button formAction={initiatorTool} name="op" value="reassign" className="btn-ghost">Yeniden ata</button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button formAction={initiatorTool} name="op" value="skip" className="btn-ghost">Seçili adımları atla</button>
              <button formAction={initiatorTool} name="op" value="terminate_doc" className="btn-ghost">Seçili dokümanları iş akışından çıkar</button>
            </div>
            <div className="card flex flex-wrap items-end gap-2 border-danger/40 p-4">
              <div className="min-w-[280px] flex-1"><label htmlFor="t-r" className="label">Sonlandırma nedeni</label><input id="t-r" name="reason" className="input" /></div>
              <button formAction={initiatorTool} name="op" value="terminate" className="btn-danger">İş akışını sonlandır</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
