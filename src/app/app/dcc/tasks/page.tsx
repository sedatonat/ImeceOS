import Link from 'next/link';
import { Megaphone, Mail, GitBranch, PackageCheck, FileEdit, Send } from 'lucide-react';
import { dccPage, curProject } from '@/lib/dcc-server';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { DCC_BASE, MAIL_ST, aconexRcp, today, daysLate, mailTypeLabel, SD_ST } from '@/lib/dcc';
import { MAIL_SEL, senderName, myCounts, isOpen } from '../q';
import { DHead, Tag, Btn } from '../kit';
import { Stat, StatGrid } from '@/components/ui';

/** Görevlerim (Aconex Tasks › My Tasks): cevap beklenen yazılar, incelemem gereken dokümanlar, tedarikçi doküman işleri. */
export default async function MyTasks() {
  const { supabase: s, user, org } = await dccPage();
  const p = curProject();
  const t = today();
  const [cnt, { data: notices }, { data: myRcp }, { data: steps }, { data: sd }, { data: sentOpen }, { data: drafts }] = await Promise.all([
    myCounts(s, user.id),
    s.from('dc_mail').select('id, number, subject, body, sent_at, pinned_until, dc_orgs(code, name)').eq('mail_type', 'NOT').eq('status', 'sent').gte('pinned_until', t).order('sent_at', { ascending: false }).limit(5),
    s.from('dc_mail_recipients').select('mail_id').eq('user_id', user.id).eq('kind', 'to').is('responded_at', null).limit(1000),
    s.from('dc_wf_doc_steps').select('id, review_id, step_id, date_due, date_in, dc_review_steps(name, seq), dc_reviews(id, number, title, project_id, initiator_org, dc_orgs!dc_reviews_initiator_org_fkey(code, name))').contains('assignees', [user.id]).eq('status', 'in_progress').order('date_due').limit(1000),
    s.from('vdr_items').select('id, code, title, submission_status, required_date, last_submitted_at, review_id, package_id, dc_sd_packages!inner(id, number, description, project_id, owner_org, supplied_by, status, owner:dc_orgs!dc_sd_packages_owner_org_fkey(code, name), supplier:dc_orgs!dc_sd_packages_supplied_by_fkey(code, name))').in('submission_status', ['submission_required', 'submitted']).eq('dc_sd_packages.status', 'active').limit(2000),
    s.from('dc_mail').select(MAIL_SEL).eq('status', 'sent').eq('from_org', org.id).in('response_type', ['reply', 'action', 'approval']).is('closed_at', null).not('due_date', 'is', null).order('due_date').limit(500),
    s.from('dc_mail').select('id, number, subject, mail_type, created_at').eq('status', 'draft').eq('from_user', user.id).order('created_at', { ascending: false }).limit(20),
  ]);
  const ids = Array.from(new Set((myRcp ?? []).map((x) => x.mail_id)));
  let mq: any = ids.length ? s.from('dc_mail').select(MAIL_SEL).in('id', ids).eq('status', 'sent').in('response_type', ['reply', 'action', 'approval']).is('closed_at', null).not('due_date', 'is', null).order('due_date') : null;
  if (mq && p) mq = mq.eq('project_id', p);
  const { data: mails } = mq ? await mq : { data: [] as any[] };

  // İş akışı: iş akışı + adım başına grupla (Aconex "Documents awaiting your review")
  const groups = new Map<string, { wf: any; step: any; n: number; due: string | null; in: string | null; step_id: string }>();
  for (const x of (steps ?? []) as any[]) {
    if (p && x.dc_reviews?.project_id !== p) continue;
    const k = `${x.review_id}:${x.step_id}`;
    const g = groups.get(k) ?? { wf: x.dc_reviews, step: x.dc_review_steps, n: 0, due: x.date_due, in: x.date_in, step_id: x.step_id };
    g.n++; if (x.date_due && (!g.due || x.date_due < g.due)) g.due = x.date_due;
    groups.set(k, g);
  }
  // Tedarikçi: tedarikçi tarafı sunum bekleyenler, sahibi tarafı sunulanlar (incelemesi başlamamış)
  const sdRows = ((sd ?? []) as any[]).filter((x) => (!p || x.dc_sd_packages.project_id === p));
  const toSubmit = sdRows.filter((x) => x.submission_status === 'submission_required' && x.dc_sd_packages.supplied_by === org.id);
  const toReview = sdRows.filter((x) => x.submission_status === 'submitted' && x.dc_sd_packages.owner_org === org.id && !x.review_id);
  const byPkg = (rows: any[]) => {
    const m = new Map<string, { pkg: any; n: number; late: number; first: string | null }>();
    for (const r of rows) {
      const g = m.get(r.package_id) ?? { pkg: r.dc_sd_packages, n: 0, late: 0, first: null };
      g.n++; if (r.required_date && r.required_date < t) g.late++;
      if (r.required_date && (!g.first || r.required_date < g.first)) g.first = r.required_date;
      m.set(r.package_id, g);
    }
    return Array.from(m.values());
  };
  const waiting = ((sentOpen ?? []) as any[]).filter(isOpen).filter((m) => !p || m.project_id === p);

  const Sec = ({ id, icon, title, n, children, empty }: { id: string; icon: React.ReactNode; title: string; n: number; children: React.ReactNode; empty: string }) => (
    <section id={id} className="card overflow-hidden scroll-mt-16">
      <p className="flex items-center gap-2 border-b border-border bg-surface-2/40 px-4 py-2.5 font-semibold">{icon}{title}<span className="ms-1 rounded-full bg-surface-2 px-2 text-[12px] font-normal">{n}</span></p>
      {n ? children : <p className="px-4 py-6 text-[13px] text-muted">{empty}</p>}
    </section>
  );

  return (
    <div>
      <DHead title="Görevlerim" sub={`${org.name} · Aconex “My Tasks”: sizden cevap, inceleme ya da sunum bekleyen her şey`} right={<><Btn href={`${DCC_BASE}/documents/upload`}>Doküman ekle</Btn><Btn href={`${DCC_BASE}/mail/new`} gold>Yeni yazı</Btn></>} />
      <div className="space-y-4 p-4 sm:p-6">
        {/* Kurul 44 kalan iş: Tile → Stat (ortak gösterge kartı, ikon + biçim kodlu ton) */}
        <StatGrid cols={5}>
          <Stat href={`${DCC_BASE}/mail?box=inbox&unread=1`} label="Okunmamış yazı" value={cnt.unread} icon={Mail} />
          <Stat href="#mail" label="Benden cevap beklenen" value={(mails ?? []).length} icon={Send} sub={`${(mails ?? []).filter((m: any) => m.due_date < t).length} gecikmiş`} tone={(mails ?? []).some((m: any) => m.due_date < t) ? 'danger' : undefined} />
          <Stat href="#wf" label="İncelemem gereken doküman" value={(steps ?? []).length} icon={GitBranch} sub={`${cnt.tasksLate} gecikmiş`} tone={cnt.tasksLate > 0 ? 'danger' : undefined} />
          <Stat href="#sd" label={org.is_home ? 'İncelenecek tedarikçi sunumu' : 'Benden istenen doküman'} value={org.is_home ? toReview.length : toSubmit.length} icon={PackageCheck} />
          <Stat href="#waiting" label="Firmamızın beklediği cevap" value={waiting.length} icon={FileEdit} sub={`${waiting.filter((m) => m.due_date < t).length} gecikmiş`} tone={waiting.some((m) => m.due_date < t) ? 'warn' : undefined} />
        </StatGrid>

        {(notices ?? []).length > 0 && (
          <section className="card overflow-hidden border-gold/50">
            <p className="flex items-center gap-2 border-b border-border px-4 py-2.5 font-semibold"><Megaphone size={15} className="text-gold" />Duyuru panosu</p>
            <ul className="divide-y divide-border">{(notices ?? []).map((n: any) => (
              <li key={n.id} className="px-4 py-3"><Link href={`${DCC_BASE}/mail/${n.id}`} className="font-medium hover:underline">{n.subject}</Link><p className="line-clamp-2 text-[13px] text-muted">{n.body}</p><p className="text-[11px] text-muted">{n.number} · {n.dc_orgs?.name} · {fmtDate(n.sent_at)}</p></li>
            ))}</ul>
          </section>
        )}

        <Sec id="mail" icon={<Mail size={15} />} title="Cevap beklenen yazılar (Mail · Outstanding)" n={(mails ?? []).length} empty="Sizden cevap bekleyen yazı yok.">
          <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
            <thead><tr><th>Yazı no</th><th>Konu</th><th>Gönderen</th><th>Tür</th><th>Cevap tarihi</th><th>Durum</th></tr></thead>
            <tbody>{(mails ?? []).map((m: any) => {
              const st = MAIL_ST[aconexRcp((m.rcp ?? []).find((r: any) => r.user_id === user.id) ?? { kind: 'to' }, m)];
              return (
                <tr key={m.id}>
                  <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/mail/${m.id}`} className="text-gold">{m.number}</Link></td>
                  <td className="max-w-[380px] truncate"><Link href={`${DCC_BASE}/mail/${m.id}`} className="hover:underline">{m.subject}</Link></td>
                  <td className="whitespace-nowrap text-[13px]">{senderName(m)}<div className="text-[11px] text-muted">{m.dc_orgs?.name}</div></td>
                  <td className="text-[13px]">{mailTypeLabel(m.mail_type)}</td>
                  <td className={`whitespace-nowrap text-[13px] ${m.due_date < t ? 'font-semibold text-danger' : ''}`}>{fmtDate(m.due_date)}{m.due_date < t && <div className="text-[11px]">{daysLate(m.due_date)} gün gecikti</div>}</td>
                  <td><Tag tone={st.tone}>{st.label}</Tag></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </Sec>

        <Sec id="wf" icon={<GitBranch size={15} />} title="İncelemem gereken dokümanlar (Workflows)" n={groups.size} empty="Size atanmış inceleme adımı yok.">
          <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
            <thead><tr><th>İş akışı</th><th>Adım</th><th>Başlatan</th><th>Doküman</th><th>Giriş</th><th>Termin</th><th /></tr></thead>
            <tbody>{Array.from(groups.values()).map((g) => (
              <tr key={`${g.wf?.id}:${g.step_id}`}>
                <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/workflows/${g.wf?.id}`} className="text-gold">{g.wf?.number}</Link><div className="max-w-[300px] truncate text-[12px] text-muted">{g.wf?.title}</div></td>
                <td className="text-[13px]">{g.step?.name}</td>
                <td className="text-[13px]">{g.wf?.dc_orgs?.name}</td>
                <td className="text-[13px]">{g.n}</td>
                <td className="whitespace-nowrap text-[13px]">{fmtDate(g.in)}</td>
                <td className={`whitespace-nowrap text-[13px] ${g.due && g.due < t ? 'font-semibold text-danger' : ''}`}>{fmtDate(g.due)}{g.due && g.due < t && <div className="text-[11px]">{daysLate(g.due)} gün gecikti</div>}</td>
                <td><Link href={`${DCC_BASE}/workflows/${g.wf?.id}/review?step=${g.step_id}`} className="btn-gold h-8 px-3 py-1 text-[12px]">İncele</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Sec>

        <Sec id="sd" icon={<PackageCheck size={15} />} title={org.is_home ? 'Tedarikçi sunumları · inceleme bekliyor' : 'Tedarikçi dokümanları · sunum bekleniyor (Submission Required)'} n={org.is_home ? toReview.length : toSubmit.length} empty="Bekleyen tedarikçi doküman işi yok.">
          <div className="overflow-x-auto"><table className="tbl min-w-[760px]">
            <thead><tr><th>Paket</th><th>{org.is_home ? 'Tedarikçi' : 'İsteyen'}</th><th>Doküman</th><th>{org.is_home ? 'Durum' : 'En erken termin'}</th><th /></tr></thead>
            <tbody>{byPkg(org.is_home ? toReview : toSubmit).map((g) => (
              <tr key={g.pkg.id}>
                <td><Link href={`${DCC_BASE}/supplier/${g.pkg.id}`} className="text-gold">{g.pkg.number}</Link><div className="text-[12px] text-muted">{g.pkg.description}</div></td>
                <td className="text-[13px]">{org.is_home ? g.pkg.supplier?.name : g.pkg.owner?.name}</td>
                <td className="text-[13px]">{g.n}{g.late ? <span className="ms-1 text-danger">({g.late} gecikmiş)</span> : null}</td>
                <td className="text-[13px]">{org.is_home ? <Tag tone={SD_ST.submitted.tone}>{SD_ST.submitted.label}</Tag> : fmtDate(g.first)}</td>
                <td><Link href={`${DCC_BASE}/supplier/${g.pkg.id}?st=${org.is_home ? 'submitted' : 'submission_required'}`} className="btn-gold h-8 px-3 py-1 text-[12px]">{org.is_home ? 'İncelemeye al' : 'Sun'}</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Sec>

        <Sec id="waiting" icon={<Send size={15} />} title="Firmamızın cevap beklediği yazılar" n={waiting.length} empty="Firmanızın cevap beklediği açık yazı yok.">
          <div className="overflow-x-auto"><table className="tbl min-w-[760px]">
            <thead><tr><th>Yazı no</th><th>Konu</th><th>Bekleyen firma</th><th>Cevap tarihi</th></tr></thead>
            <tbody>{waiting.slice(0, 50).map((m: any) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap"><Link href={`${DCC_BASE}/mail/${m.id}`} className="text-gold">{m.number}</Link></td>
                <td className="max-w-[380px] truncate">{m.subject}</td>
                <td className="text-[13px]">{(m.rcp ?? []).filter((r: any) => r.kind === 'to' && !r.responded_at).length} alıcı</td>
                <td className={`whitespace-nowrap text-[13px] ${m.due_date < t ? 'font-semibold text-danger' : ''}`}>{fmtDate(m.due_date)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Sec>

        {(drafts ?? []).length > 0 && (
          <section className="card overflow-hidden">
            <p className="flex items-center gap-2 border-b border-border px-4 py-2.5 font-semibold"><FileEdit size={15} />Taslaklarım</p>
            <ul className="divide-y divide-border">{(drafts ?? []).map((d: any) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2 text-[13px]"><Link href={`${DCC_BASE}/mail/new?draft=${d.id}`} className="text-gold">{mailTypeLabel(d.mail_type)}</Link><span className="flex-1 truncate">{d.subject}</span><span className="text-muted">{fmtDateTime(d.created_at)}</span></li>
            ))}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
