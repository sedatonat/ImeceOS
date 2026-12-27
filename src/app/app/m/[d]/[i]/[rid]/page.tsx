import { canWrite } from '@/lib/rights';
import { May } from '@/components/ui';
import { tx } from '@/lib/tx';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/Shell';
import RecordFields from '@/components/RecordFields';
import { requireActive, displayName } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { DOMS, flat, fieldsOf, REC_STATUS } from '@/lib/modules';
import { updateRecord, deleteRecord, addComment } from '../../../actions';
import DeleteButton from '@/components/DeleteButton';

export default async function RecordPage(props: { params: Promise<{ d: string; i: string; rid: string }> }) {
  const params = await props.params;
  const dom = DOMS[Number(params.d)];
  const it = dom && flat(dom)[Number(params.i)];
  if (!it) notFound();
  const { supabase } = await requireActive();
  const may = await canWrite(supabase, ['module_records']);
  const { data: rec } = await supabase.from('module_records').select('*').eq('id', params.rid).maybeSingle();
  if (!rec) notFound();
  const [{ data: projects }, { data: people }, { data: comments }, { data: log }] = await Promise.all([
    supabase.from('projects').select('id, job_no, name').order('job_no'), supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active'),
    supabase.from('record_comments').select('*').eq('record_id', rec.id).order('created_at'),
    supabase.from('audit_log').select('at, actor_email, action, detail').eq('target', rec.id).order('at', { ascending: false }).limit(30),
  ]);
  const who = (id?: string) => { const p = (people ?? []).find((x) => x.id === id); return p ? displayName(p) : '—'; };
  const base = `/app/m/${params.d}/${params.i}`, path = `${base}/${rec.id}`;
  return (
    <div>
      <PageHead title={rec.title} kicker={`${dom.code} · ${it.n} · #${rec.number} · ${REC_STATUS[rec.status]}`}>
        <Link href={base} className="btn-ghost">{tx('Back to list')}</Link>
        <May write={may('module_records')}><form action={deleteRecord}><input type="hidden" name="id" value={rec.id} /><input type="hidden" name="back" value={base} /><DeleteButton what={rec.title} className="btn-danger">{tx('Delete')}</DeleteButton></form></May>
      </PageHead>
      <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <May write={may('module_records')}><form action={updateRecord} className="card grid gap-3 p-5 sm:grid-cols-3 lg:col-span-2">
          <input type="hidden" name="id" value={rec.id} /><input type="hidden" name="path" value={path} />
          <RecordFields fields={fieldsOf(it)} rec={rec} projects={projects ?? []} people={people ?? []} />
          <div className="sm:col-span-3 flex items-center gap-3"><button className="btn-gold">{tx('Save')}</button><span className="text-[12px] text-muted">{tx('Created by')} {who(rec.created_by)} · {fmtDateTime(rec.created_at)} · {tx('last change')} {fmtDateTime(rec.updated_at)}</span></div>
        </form></May>
        <div className="space-y-4">
          <section className="card p-4"><p className="kicker">{tx('Comments')}</p>
            <ul className="mt-2 space-y-2 text-sm">{(comments ?? []).map((c) => <li key={c.id} className="rounded-lg bg-surface-2 p-2"><p>{c.body}</p><p className="mt-1 text-[11px] text-muted">{who(c.author)} · {fmtDateTime(c.created_at)}</p></li>)}</ul>
            <form action={addComment} className="mt-2 grid gap-2"><input type="hidden" name="record_id" value={rec.id} /><input type="hidden" name="path" value={path} /><textarea name="body" required placeholder={tx('Write a comment')} className="input" /><button className="btn-ghost">{tx('Send')}</button></form></section>
          <section className="card p-4"><p className="kicker">{tx('History')}</p>
            <ul className="mt-2 space-y-1 text-[12px]">{(log ?? []).map((l, k) => <li key={k}><span className="text-muted">{fmtDateTime(l.at)}</span> · {l.actor_email} · {l.action}{l.detail?.status ? ` → ${REC_STATUS[l.detail.status] ?? l.detail.status}` : ''}</li>)}</ul></section>
        </div>
      </div>
    </div>
  );
}
