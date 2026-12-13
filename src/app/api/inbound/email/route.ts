import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { verifySvix, parseReplyTo, replyMatches, senderAuthOk, stripReply, htmlToText, bareEmail, inboundReady } from '@/lib/inbound';
import { notify, assigneeUsers, followerUsers } from '@/lib/notify';
import { loadEff } from '@/lib/perms';
import { NCR_MOD, mediaKind } from '@/lib/ncr';
import { tx } from '@/lib/tx';

// Resend Inbound webhook (email.received): a reply to an NCR notification e-mail becomes a chat entry.
// Matching: recipient address ncr+<ncr-id>.<signature>@INBOUND_EMAIL_DOMAIN; the signature is generated for
// that NCR and the person notified at that address, and is verified for whoever the sender (From) is (spoofing From is not enough).
// If the provider gives SPF / DKIM / DMARC results they must pass. The sender must also be an active user with NCR
// edit permission and membership of the NCR's organisation. The quoted old message and signature are dropped.
// The webhook body carries only headers; text and attachments are fetched from the Resend API.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const API = 'https://api.resend.com';
const MAX_FILE = 25 * 1024 * 1024, MAX_FILES = 10;
const ok = (x: Record<string, any> = {}) => NextResponse.json({ ok: true, ...x }); // Resend yeniden denemesin

async function resend(path: string) {
  const r = await fetch(API + path, { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` }, cache: 'no-store' });
  if (!r.ok) throw new Error(`Resend ${path} → ${r.status}`);
  return r.json();
}
const safeName = (n: string) => (n || tx('file')).normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80);

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySvix(raw, req.headers)) return new NextResponse(tx('Invalid signature'), { status: 401 });
  const ev = JSON.parse(raw || '{}');
  if (ev?.type !== 'email.received') return ok({ ignored: 'type' });
  const d = ev.data ?? {};
  const cands = parseReplyTo([...(d.to ?? []), ...(d.cc ?? []), ...(d.received_for ?? [])]);
  if (!cands.length) return ok({ ignored: 'address' });

  const s = createAdminClient();
  if (!s || !inboundReady()) return new NextResponse(tx('Server keys missing (INBOUND_SECRET is required)'), { status: 500 });

  // Sender → user
  const from = bareEmail(d.from);
  const { data: prof } = await s.from('profiles').select('id, email, role, status, first_name, last_name').ilike('email', from.replace(/[%_\\]/g, '\\$&')).maybeSingle();
  if (!prof || prof.status !== 'active') return ok({ ignored: 'sender' });
  // The reply address must have been issued to this sender
  const ncrId = cands.find((c) => replyMatches(c, prof.id))?.ncrId;
  if (!ncrId) return ok({ ignored: 'signature' });
  const eff = await loadEff(s, prof.id, prof.role);
  if (!eff.can(NCR_MOD, 'edit')) return ok({ ignored: 'permission' });

  const { data: n } = await s.from('ncr').select('id, number, title, location, severity, status, due_date, org_id').eq('id', ncrId).maybeSingle();
  if (!n) return ok({ ignored: 'ncr' });
  // The sender must be a member of the record's organisation (the service key bypasses row rules).
  const { data: member } = await s.from('org_members').select('id').eq('org_id', n.org_id).eq('user_id', prof.id).eq('status', 'active').eq('kind', 'member').maybeSingle();
  if (!member) return ok({ ignored: 'organisation' });

  // Text; must pass if the provider gives sender verification (SPF / DKIM / DMARC)
  const mail = await resend(`/emails/receiving/${d.email_id}`);
  if (senderAuthOk(d, mail) === false) return ok({ ignored: 'sender_auth' });
  const body = stripReply(mail.text || htmlToText(mail.html || '')).slice(0, 4000);
  const msgId = d.message_id || d.email_id;
  const meta = { via: 'email', from, message_id: msgId, subject: d.subject ?? null };

  let entries = 0;
  if (body) {
    const { error } = await s.from('ncr_entries').insert({ ncr_id: n.id, kind: 'text', body, meta, created_by: prof.id });
    if (error?.code === '23505') return ok({ duplicate: true });
    if (error) throw new Error(error.message);
    entries++;
  } else if ((d.attachments ?? []).length) {
    // Leave an empty trace even if only attachments were sent, so it is not processed again
    const { error } = await s.from('ncr_entries').insert({ ncr_id: n.id, kind: 'system', body: tx('{a} sent an attachment by e-mail', { a: prof.first_name ?? from }), meta, created_by: prof.id });
    if (error?.code === '23505') return ok({ duplicate: true });
  }

  // Attachments (small inline images such as signature logos are skipped)
  if ((d.attachments ?? []).length) {
    const list = await resend(`/emails/receiving/${d.email_id}/attachments?limit=${MAX_FILES * 2}`);
    const files = (list.data ?? []).filter((a: any) => !(a.content_disposition === 'inline' && (a.size ?? 0) < 20000) && (a.size ?? 0) <= MAX_FILE).slice(0, MAX_FILES);
    for (const a of files) {
      try {
        const r = await fetch(a.download_url, { cache: 'no-store' });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        const mime = a.content_type || 'application/octet-stream';
        const path = `${n.org_id}/ncr/${n.id}/eposta-${Date.now()}-${safeName(a.filename)}`;
        const up = await s.storage.from('attachments').upload(path, buf, { contentType: mime });
        if (up.error) continue;
        const { data: att } = await s.from('attachments').insert({ doc_type: 'ncr', doc_id: n.id, category: 'evidence', file_name: a.filename || 'dosya', storage_path: path, size_bytes: buf.length, uploaded_by: prof.id }).select('id').single();
        await s.from('ncr_entries').insert({ ncr_id: n.id, kind: mediaKind(mime), attachment_id: att?.id ?? null, meta: { mime, category: 'evidence', via: 'email_file', from }, created_by: prof.id });
        entries++;
      } catch { /* a single attachment error must not fail the whole reply */ }
    }
  }
  if (!entries) return ok({ ignored: 'empty' });

  await s.from('ncr').update({ updated_at: new Date().toISOString() }).eq('id', n.id);
  if (n.status !== 'draft') {
    const name = [prof.first_name, prof.last_name].filter(Boolean).join(' ') || prof.email;
    const [a, f] = await Promise.all([assigneeUsers(s, n.id), followerUsers(s, n.id)]);
    const slot = Math.floor(Date.now() / 900000);
    await notify(s, { event: 'entry', ncr: n, userIds: [...a.ids, ...f], actorId: prof.id, title: tx('{number} · new chat entry (e-mail)', { number: n.number }), body: `${name}: ${(body || tx('sent an attachment')).slice(0, 160)}`, dedupe: (u) => `entry:${n.id}:${u}:${slot}` });
  }
  return ok({ ncr: n.number, entries });
}
