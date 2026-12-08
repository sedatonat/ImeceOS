'use client';
import { orgPath } from '@/lib/storage-path';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Upload as Up, Plus, X, Save, Send, GitBranch, FileText } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { registerDocs, lookupNumbers } from './doc-actions';
import { UP_ST, toneCls } from '@/lib/dcc';
import type { LItem } from '@/lib/dcc-config';

type Row = {
  key: string; file?: File; number: string; rev: string; title: string; doc_status: string; discipline: string; doc_type: string; category: string; purpose: string;
  author: string; print_size: string; revision_date: string; date_created: string; description: string; comments: string; vendor_doc_no: string; vendor_rev: string;
  contractor_doc_no: string; package_no: string; tag_no: string; wps_code: string; attrs: Record<string, string>; placeholder: boolean;
};
export type UploadInit = {
  project_id?: string; placeholder?: boolean;
  doc?: { id: string; number: string; title: string; discipline?: string | null; doc_type?: string | null; next: string; status?: string | null };
  sd?: { id: string; code: string; title: string; number?: string | null; discipline?: string | null; doc_type?: string | null; project_id: string; next?: string; pkg: string };
};
type Lists = Record<string, LItem[]>;
type Hit = Record<string, { id: string; title: string; discipline: string | null; doc_type: string | null; revs: string[]; locked: boolean }>;

const safe = (n: string) => n.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-120);
const today = () => new Date().toISOString().slice(0, 10);
/** Yükleme profili (Aconex Upload Profile): dosya adından doküman no ve revizyon. */
const PROFILES: [string, string, (b: string) => { number: string; rev: string }][] = [
  ['under', 'NO_REV (DRW-0012_C.pdf)', (b) => { const m = b.match(/^(.+)_([0-9A-Z]{1,3})$/i); return m ? { number: m[1], rev: m[2] } : { number: b, rev: '' }; }],
  ['revword', 'NO rev REV (DRW-0012 rev02.pdf)', (b) => { const m = b.match(/^(.+?)[\s_\-.]+(?:rev|r)[\s_\-.]?([0-9A-Z]{1,3})$/i); return m ? { number: m[1], rev: m[2] } : { number: b, rev: '' }; }],
  ['none', 'Profil yok (yalnız başlık)', () => ({ number: '', rev: '' })],
];

/** Doküman ekle / güncelle (Aconex enhanced upload): dosyalar satır olur; durum etiketi Yeni · Yeni revizyon · Eksik bilgi · Kayda hazır · Yer tutucu. */
export default function Upload({ projects, init, lists, attrs }: { projects: { id: string; label: string }[]; init: UploadInit; lists: Lists; attrs: { key: string; label: string }[] }) {
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [project, setProject] = useState(init.sd?.project_id ?? init.project_id ?? projects[0]?.id ?? '');
  const [profile, setProfile] = useState('under');
  const [hits, setHits] = useState<Hit>({});
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [commentsOut, setCommentsOut] = useState('');
  const fixed = init.doc ?? null;
  const sd = init.sd ?? null;
  const defStatus = lists.doc_status?.find((x) => x.code === 'FR')?.code ?? lists.doc_status?.[0]?.code ?? '';
  const blank = (f?: File, ph = false): Row => {
    const base = f ? f.name.replace(/\.[^.]+$/, '') : '';
    const pr = (PROFILES.find((p) => p[0] === profile) ?? PROFILES[0])[2](base);
    return {
      key: crypto.randomUUID(), file: f, placeholder: ph, number: (fixed?.number ?? sd?.number ?? pr.number ?? '').toUpperCase(), rev: (fixed?.next ?? sd?.next ?? pr.rev ?? '').toUpperCase(),
      title: fixed?.title ?? (sd ? `${sd.code} · ${sd.title}` : profile === 'none' ? base : ''), doc_status: fixed?.status ?? (sd ? 'FA' : defStatus),
      discipline: fixed?.discipline ?? sd?.discipline ?? '', doc_type: fixed?.doc_type ?? sd?.doc_type ?? '', category: sd ? 'VEN' : '', purpose: sd ? 'IFA' : '', author: '', print_size: '',
      revision_date: today(), date_created: '', description: '', comments: '', vendor_doc_no: '', vendor_rev: '', contractor_doc_no: '', package_no: sd?.pkg ?? '', tag_no: '', wps_code: '', attrs: {},
    };
  };
  const [rows, setRows] = useState<Row[]>(fixed || sd || init.placeholder ? [blank(undefined, !!init.placeholder)] : []);
  const inp = useRef<HTMLInputElement>(null);
  const set = (k: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === k ? { ...x, ...patch } : x)));
  const addFiles = (fl: FileList | null) => {
    const fs = Array.from(fl ?? []);
    if (!fs.length) return;
    if (fixed || sd) { setRows((r) => [{ ...(r[0] ?? blank()), file: fs[0], placeholder: false }]); return; }
    setRows((r) => [...r, ...fs.map((f) => blank(f))]);
  };
  // Kayıt defterinde aynı no var mı → "Yeni revizyon"
  const numbers = useMemo(() => rows.map((r) => r.number).filter(Boolean).join('|'), [rows]);
  useEffect(() => {
    if (fixed || !numbers) return;
    const h = setTimeout(() => lookupNumbers(project, numbers.split('|')).then(setHits).catch(() => {}), 300);
    return () => clearTimeout(h);
  }, [numbers, project, fixed]);
  useEffect(() => { // bulunan dokümanın bilgileri boşsa doldur
    setRows((rs) => rs.map((r) => { const h = hits[r.number]; return h && !r.title ? { ...r, title: h.title, discipline: r.discipline || h.discipline || '', doc_type: r.doc_type || h.doc_type || '' } : r; }));
  }, [hits]);

  const statusOf = (r: Row) => {
    if (!r.title.trim() || !r.doc_status || (!fixed && (!r.discipline || !r.doc_type))) return 'missing';
    if (hits[r.number]?.locked) return 'missing';
    if (r.placeholder || !r.file) return 'placeholder';
    if (fixed || hits[r.number]) return 'update';
    return 'ready';
  };
  const bulk = (patch: Partial<Row>) => setRows((r) => r.map((x) => (sel.includes(x.key) ? { ...x, ...patch } : x)));
  const go = (next: string) => start(async () => {
    try {
      if (!rows.length) throw new Error('Dosya ya da yer tutucu satırı ekleyin.');
      const bad = rows.filter((r) => statusOf(r) === 'missing');
      if (bad.length) { setOpen(bad[0].key); throw new Error(`${bad.length} satırda eksik bilgi var (kırmızı). Başlık, durum, disiplin ve tür zorunlu.`); }
      const sb = createClient();
      const out: any[] = [];
      for (const r of rows) {
        let path: string | undefined;
        if (r.file && !r.placeholder) {
          setMsg(`Yükleniyor: ${r.file.name}`);
          path = await orgPath(sb, `dcc/docs/${project}/${crypto.randomUUID()}/${safe(r.file.name)}`);
          const up = await sb.storage.from('attachments').upload(path, r.file, { contentType: r.file.type || 'application/octet-stream' });
          if (up.error) throw new Error(`${r.file.name}: ${up.error.message}`);
        }
        const { key, file, ...meta } = r;
        out.push({ ...meta, placeholder: !path, path, name: file?.name, size: file?.size, mime: file?.type });
      }
      const fd = new FormData();
      fd.set('project_id', project); fd.set('rows', JSON.stringify(out)); fd.set('next', next);
      if (fixed) fd.set('doc_id', fixed.id);
      if (sd) { fd.set('sd_item', sd.id); fd.set('comments_out', commentsOut); }
      setMsg('Kayıt defterine işleniyor…');
      await registerDocs(fd);
    } catch (e: any) {
      if (String(e?.digest ?? e?.message ?? '').startsWith('NEXT_REDIRECT')) throw e;
      setMsg(`Kaydedilemedi: ${e?.message ?? e}`);
    }
  });
  const L = (k: string) => lists[k] ?? [];
  const cur = rows.find((r) => r.key === open);
  const counts = rows.reduce((a, r) => { const k = statusOf(r); a[k] = (a[k] ?? 0) + 1; return a; }, {} as Record<string, number>);
  const selAll = rows.length > 0 && sel.length === rows.length;

  return (
    <div className="space-y-3 p-4 sm:p-6">
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[220px]"><label htmlFor="u-p" className="label">Proje</label>
          <select id="u-p" value={project} disabled={!!fixed || !!sd} onChange={(e) => setProject(e.target.value)} className="input">{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
        {!fixed && !sd && <div className="min-w-[240px]"><label htmlFor="u-pr" className="label">Yükleme profili (dosya adı kuralı)</label>
          <select id="u-pr" value={profile} onChange={(e) => setProfile(e.target.value)} className="input">{PROFILES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>}
        <input ref={inp} type="file" multiple={!fixed && !sd} hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <button type="button" onClick={() => inp.current?.click()} className="btn-gold"><Up size={15} />{fixed ? 'Yeni revizyon dosyası' : sd ? 'Sunulacak dosya' : 'Dosya seç'}</button>
        {!fixed && !sd && <button type="button" onClick={() => setRows((r) => [...r, blank(undefined, true)])} className="btn-ghost"><Plus size={15} />Yer tutucu satırı</button>}
        <div className="ms-auto flex flex-wrap gap-1.5 text-[12px]">{Object.entries(counts).map(([k, n]) => <span key={k} className={`pill ${toneCls(UP_ST[k]?.tone)}`}>{UP_ST[k]?.label} {n}</span>)}</div>
      </div>

      {sel.length > 0 && (
        <div className="card flex flex-wrap items-end gap-2 border-gold/50 p-3 text-[13px]">
          <b className="self-center">{sel.length} satır için:</b>
          {([['doc_status', 'Durum'], ['discipline', 'Disiplin'], ['doc_type', 'Tür'], ['category', 'Kategori'], ['purpose', 'Gönderim nedeni']] as const).map(([k, l]) => (
            <div key={k}><label htmlFor={`b-${k}`} className="text-[11px] text-muted">{l}</label>
              <select id={`b-${k}`} value="" onChange={(e) => e.target.value && bulk({ [k]: e.target.value } as any)} className="input h-8 w-40 py-1"><option value="">— uygula —</option>{L(k === 'purpose' ? 'reason_for_issue' : k).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></div>
          ))}
          <button type="button" onClick={() => { setRows((r) => r.filter((x) => !sel.includes(x.key))); setSel([]); }} className="btn-danger h-8 py-1">Satırları çıkar</button>
        </div>
      )}

      <div className="grid gap-3 xl:grid-cols-[1fr_380px]">
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }} className="card overflow-x-auto">
          <table className="tbl min-w-[980px]">
            <thead><tr>
              <th className="w-8"><input type="checkbox" aria-label="Tümünü seç" checked={selAll} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.key) : [])} /></th>
              <th>Yükleme durumu</th><th>Dosya</th><th>Doküman no</th><th>Rev</th><th>Başlık</th><th>Durum</th><th>Disiplin</th><th>Tür</th><th />
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const st = statusOf(r);
                const h = hits[r.number];
                return (
                  <tr key={r.key} className={open === r.key ? 'bg-gold/5' : ''}>
                    <td><input type="checkbox" aria-label="Seç" checked={sel.includes(r.key)} onChange={(e) => setSel((x) => (e.target.checked ? [...x, r.key] : x.filter((y) => y !== r.key)))} /></td>
                    <td><span className={`pill ${toneCls(UP_ST[st].tone)}`}>{UP_ST[st].label}</span>{h?.locked && <div className="text-[11px] text-danger">kilitli</div>}</td>
                    <td className="max-w-[170px] truncate text-[12px]">{r.file && !r.placeholder ? <span className="flex items-center gap-1"><FileText size={13} className="text-danger" />{r.file.name}</span> : <span className="text-muted">dosyasız</span>}</td>
                    <td><input aria-label="Doküman no" value={r.number} disabled={!!fixed || !!sd?.number} onChange={(e) => set(r.key, { number: e.target.value.toUpperCase() })} placeholder="boş = otomatik" className="input h-8 w-44 py-1 font-mono text-[12px]" />
                      {h && !fixed && <div className="text-[11px] text-gold">kayıtlı · rev {h.revs.join(', ')}</div>}</td>
                    <td><input aria-label="Revizyon" value={r.rev} onChange={(e) => set(r.key, { rev: e.target.value.toUpperCase() })} placeholder="oto" className="input h-8 w-16 py-1" /></td>
                    <td><input aria-label="Başlık" value={r.title} onChange={(e) => set(r.key, { title: e.target.value })} className={`input h-8 w-56 py-1 ${!r.title.trim() ? 'border-danger/60' : ''}`} /></td>
                    <td><select aria-label="Durum" value={r.doc_status} onChange={(e) => set(r.key, { doc_status: e.target.value })} className={`input h-8 w-40 py-1 ${!r.doc_status ? 'border-danger/60' : ''}`}><option value="">—</option>{L('doc_status').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></td>
                    <td><select aria-label="Disiplin" value={r.discipline} disabled={!!fixed} onChange={(e) => set(r.key, { discipline: e.target.value })} className={`input h-8 w-32 py-1 ${!r.discipline && !fixed ? 'border-danger/60' : ''}`}><option value="">—</option>{L('discipline').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></td>
                    <td><select aria-label="Tür" value={r.doc_type} disabled={!!fixed} onChange={(e) => set(r.key, { doc_type: e.target.value })} className={`input h-8 w-32 py-1 ${!r.doc_type && !fixed ? 'border-danger/60' : ''}`}><option value="">—</option>{L('doc_type').map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></td>
                    <td className="whitespace-nowrap"><button type="button" onClick={() => setOpen(r.key)} className="text-[12px] text-gold hover:underline">Diğer bilgiler</button>
                      {!fixed && !sd && <button type="button" aria-label="Satırı sil" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} className="ms-2 text-muted hover:text-danger"><X size={14} /></button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p className="py-14 text-center text-sm text-muted">Dosyaları buraya sürükleyin ya da “Dosya seç”e basın. Dosya adı profilinize uyarsa doküman no ve revizyon kendiliğinden dolar.</p>}
        </div>

        <aside className="card h-fit p-4">
          {cur ? (
            <div className="space-y-2">
              <p className="flex items-center justify-between font-semibold">{cur.number || 'Yeni doküman'}<button type="button" aria-label="Kapat" onClick={() => setOpen(null)} className="text-muted"><X size={15} /></button></p>
              {([['category', 'Kategori'], ['purpose', 'Gönderim nedeni'], ['print_size', 'Baskı boyutu']] as const).map(([k, l]) => (
                <div key={k}><label htmlFor={`m-${k}`} className="label">{l}</label><select id={`m-${k}`} value={(cur as any)[k]} onChange={(e) => set(cur.key, { [k]: e.target.value } as any)} className="input h-9 py-1"><option value="">—</option>{L(k === 'purpose' ? 'reason_for_issue' : k).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></div>
              ))}
              {([['author', 'Hazırlayan', 'text'], ['revision_date', 'Revizyon tarihi', 'date'], ['date_created', 'Oluşturma tarihi', 'date'], ['wps_code', 'WPS', 'text'], ['vendor_doc_no', 'Tedarikçi doküman no', 'text'], ['vendor_rev', 'Tedarikçi rev', 'text'], ['contractor_doc_no', 'Yüklenici doküman no', 'text'], ['package_no', 'Paket no', 'text'], ['tag_no', 'Etiket (tag) no', 'text']] as const).map(([k, l, t]) => (
                <div key={k}><label htmlFor={`m-${k}`} className="label">{l}</label><input id={`m-${k}`} type={t} value={(cur as any)[k]} onChange={(e) => set(cur.key, { [k]: e.target.value } as any)} className="input h-9 py-1" /></div>
              ))}
              {attrs.map((a) => <div key={a.key}><label htmlFor={`m-${a.key}`} className="label">{a.label}</label><input id={`m-${a.key}`} value={cur.attrs[a.key] ?? ''} onChange={(e) => set(cur.key, { attrs: { ...cur.attrs, [a.key]: e.target.value } })} className="input h-9 py-1" /></div>)}
              <div><label htmlFor="m-desc" className="label">Revizyon notu (ne değişti?)</label><textarea id="m-desc" rows={2} value={cur.description} onChange={(e) => set(cur.key, { description: e.target.value })} className="input" /></div>
              <div><label htmlFor="m-com" className="label">Açıklama</label><textarea id="m-com" rows={2} value={cur.comments} onChange={(e) => set(cur.key, { comments: e.target.value })} className="input" /></div>
            </div>
          ) : (
            <div className="text-[13px] text-muted">
              <p className="font-semibold text-ink">Diğer bilgiler</p>
              <p className="mt-1">Bir satırda “Diğer bilgiler”e basın: hazırlayan, tarih, tedarikçi no, özellikler. Birden çok satırı seçip üstteki çubukla toplu doldurabilirsiniz.</p>
              <ul className="mt-3 space-y-1">{Object.entries(UP_ST).map(([k, v]) => <li key={k}><span className={`pill ${toneCls(v.tone)}`}>{v.label}</span> {k === 'new' ? 'yeni numara' : k === 'update' ? 'aynı no kayıtlı → yeni revizyon / sürüm' : k === 'missing' ? 'zorunlu alan boş' : k === 'ready' ? 'yeni doküman, eksiksiz' : 'dosyası sonra gelecek'}</li>)}</ul>
            </div>
          )}
        </aside>
      </div>

      {sd && <div className="card p-4"><label htmlFor="u-co" className="label">Açıklama (isteyen firmaya)</label><textarea id="u-co" rows={2} value={commentsOut} onChange={(e) => setCommentsOut(e.target.value)} className="input" placeholder="Bu sunumda neler var, önceki yorumlar nasıl işlendi?" /></div>}

      <div className="flex flex-wrap items-center gap-2">
        {sd ? <button type="button" disabled={busy || !rows.length} onClick={() => go('register')} className="btn-gold"><Send size={15} />Sun (transmittal oluştur)</button> : <>
          <button type="button" disabled={busy || !rows.length} onClick={() => go('register')} className="btn-gold"><Save size={15} />Kayda al</button>
          <button type="button" disabled={busy || !rows.length} onClick={() => go('transmit')} className="btn-ghost"><Send size={15} />Kayda al ve transmittal hazırla</button>
          <button type="button" disabled={busy || !rows.length} onClick={() => go('workflow')} className="btn-ghost"><GitBranch size={15} />Kayda al ve iş akışı başlat</button>
        </>}
        {msg && <span className="text-[13px] text-muted">{msg}</span>}
      </div>
    </div>
  );
}
