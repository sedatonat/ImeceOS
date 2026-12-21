import Anthropic from '@anthropic-ai/sdk';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Demo company chat: once a working day Claude writes the day's messenger conversations of the fictitious team
 * (docs/organizasyon/EKIP.md) from the records the daily demo flow produced. Messages get times across the working
 * day and appear on screen at those times (0114: future messages are hidden).
 * Runs only for the organisation in DEMO_CHAT_ORG_ID; a normal installation never gets invented messages.
 */
export const MODEL = 'claude-opus-5-5';

type Person = { id: string; code: string; name: string; title: string; unit: string };
type Chan = { id: string; code: string; name: string };
type Out = { conversations: { channel: string; topic: string; messages: { author: string; time: string; text: string }[] }[] };

const istDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

const SYSTEM = `Sen kurgusal bir inşaat/EPC şirketi olan İmece Holding'in şirket içi mesajlaşma uygulamasındaki (Telegram benzeri) günlük yazışmaları yazıyorsun.
Bu bir demo veri üretimidir: kişiler, şirket ve kayıtlar kurgusaldır.

Kurallar:
- Yalnız verilen kişi kodlarını (author) ve kanal kodlarını (channel) kullan. Bir kişi kendi departman kanalında, Genel kanalda ya da işi gereği ilgili başka bir departmanın kanalında yazar.
- Gündelik iş Türkçesi: kısa, somut, doğal. Selamlaşma ve teşekkür kısa olsun. Emoji çok seyrek.
- İş konularında verilen gerçek kayıt numaralarını ve başlıklarını kullan (ör. "MR-…", "PO-…", "NCR-…"). Rakam ya da kayıt uydurma; ayrıntı bilmiyorsan soru olarak yaz.
- Yöneticiler soru sorar, karar verir, onay ister; uzmanlar cevaplar, durum verir. Hiyerarşiye uygun hitap: üst yönetime "Bey/Hanım" ile, aynı seviyeye isimle.
- Her gün farklı konular seç; önceki günün konularını tekrar etme, ama açık kalan bir konunun devamı olabilir.
- Konuların çoğu iş (gecikme, teklif karşılaştırma, sevkiyat, kalite uygunsuzluğu, onay bekleyen kayıt, bütçe, iş güvenliği, bordro, sistem desteği); 1-2 tanesi gündelik şirket hayatı (toplantı saati, servis, yemekhane, doğum günü, eğitim, izin).
- Saatler 08:30 ile 18:30 arasında olsun ve bir konunun mesajları sırayla, gerçekçi aralıklarla ilerlesin. Cumartesi daha az ve daha kısa yazışma olur.`;

const schema = (channels: string[], authors: string[]) => ({
  type: 'object',
  additionalProperties: false,
  required: ['conversations'],
  properties: {
    conversations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['channel', 'topic', 'messages'],
        properties: {
          channel: { type: 'string', enum: channels },
          topic: { type: 'string' },
          messages: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['author', 'time', 'text'],
              properties: { author: { type: 'string', enum: authors }, time: { type: 'string', pattern: '^[0-2][0-9]:[0-5][0-9]$' }, text: { type: 'string' } },
            },
          },
        },
      },
    },
  },
});

/** Writes one day's conversations. Does nothing if that day already has demo messages (safe to run twice). */
export async function runDemoChat(s: SupabaseClient, org: string, opts: { day?: string; client?: Anthropic } = {}) {
  const day = opts.day ?? istDay();
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (dow === 0) return { day, skipped: 'sunday' };
  const from = new Date(`${day}T00:00:00+03:00`).toISOString(), to = new Date(`${day}T23:59:59+03:00`).toISOString();
  const { count } = await s.from('msg_messages').select('id', { count: 'exact', head: true }).eq('org_id', org).eq('source', 'demo').gte('created_at', from).lte('created_at', to);
  if (count) return { day, skipped: 'already written', count };

  // Channels: company-wide and one per unit (same rule as msg_ensure_channels()).
  const { data: units } = await s.from('org_units').select('id, name, parent_id').eq('org_id', org);
  await s.from('msg_channels').upsert([{ org_id: org, kind: 'company', code: 'general', name: 'General' }], { onConflict: 'org_id,code', ignoreDuplicates: true });
  const unitRows = (units ?? []).filter((u: any) => u.parent_id).map((u: any) => ({ org_id: org, kind: 'unit', code: `unit:${u.id}`, name: String(u.name).slice(0, 80), unit_id: u.id }));
  if (unitRows.length) await s.from('msg_channels').upsert(unitRows, { onConflict: 'org_id,code', ignoreDuplicates: true });
  const { data: chs } = await s.from('msg_channels').select('id, code, name').eq('org_id', org).in('kind', ['company', 'unit']);
  const unitName = new Map((units ?? []).map((u: any) => [u.id, u.name]));
  const channels: Chan[] = (chs ?? []).map((c: any) => ({ id: c.id, code: c.code === 'general' ? 'genel' : c.name, name: c.code === 'general' ? 'Genel (şirket geneli)' : c.name }));
  const byCode = new Map(channels.map((c) => [c.code, c.id]));

  // The team: employees that have a position code.
  const { data: emp } = await s.from('hr_employees').select('id, position_code, first_name, last_name, title, unit_id').eq('org_id', org).not('position_code', 'is', null).is('end_date', null);
  const team: Person[] = (emp ?? []).map((e: any) => ({ id: e.id, code: e.position_code, name: `${e.first_name} ${e.last_name}`, title: e.title, unit: unitName.get(e.unit_id) ?? '' }));
  if (team.length < 5) return { day, skipped: 'team missing (run supabase/holding/60_team.sql)' };
  const who = new Map(team.map((p) => [p.code, p.id]));

  // What happened in the last two days, from the real records.
  const since = new Date(Date.parse(from) - 2 * 86400000).toISOString();
  const [mr, po, ncr, sh, prev] = await Promise.all([
    s.from('mr').select('number, title, status, urgency, projects(name)').eq('org_id', org).gte('status_changed_at', since).order('status_changed_at', { ascending: false }).limit(12),
    s.from('po').select('number, title, status, delivery_date, projects(name), vendors(name)').eq('org_id', org).gte('status_changed_at', since).order('status_changed_at', { ascending: false }).limit(12),
    s.from('ncr').select('number, title, severity, status, projects(name)').eq('org_id', org).gte('created_at', since).order('created_at', { ascending: false }).limit(8),
    s.from('shipments').select('scn, description, status, projects(name)').eq('org_id', org).gte('created_at', since).order('created_at', { ascending: false }).limit(8),
    s.from('msg_messages').select('body').eq('org_id', org).eq('source', 'demo').lt('created_at', from).order('created_at', { ascending: false }).limit(40),
  ]);
  const rec = (rows: any[] | null, f: (r: any) => string) => (rows ?? []).map(f).join('\n') || '(yok)';
  const facts = [
    `Malzeme talepleri:\n${rec(mr.data, (r) => `${r.number} · ${r.title ?? ''} · ${r.status}${r.urgency ? ` · aciliyet ${r.urgency}` : ''} · ${r.projects?.name ?? ''}`)}`,
    `Siparişler:\n${rec(po.data, (r) => `${r.number} · ${r.title ?? ''} · ${r.status} · ${r.vendors?.name ?? ''} · termin ${r.delivery_date ?? '-'} · ${r.projects?.name ?? ''}`)}`,
    `Uygunsuzluklar:\n${rec(ncr.data, (r) => `${r.number} · ${r.title ?? ''} · ${r.severity ?? ''} · ${r.status} · ${r.projects?.name ?? ''}`)}`,
    `Sevkiyatlar:\n${rec(sh.data, (r) => `${r.scn ?? ''} · ${r.description ?? ''} · ${r.status} · ${r.projects?.name ?? ''}`)}`,
  ].join('\n\n');

  const prompt = `Tarih: ${day} ${DAYS[dow]}.

Kişiler (kod · isim · görev · birim):
${team.map((p) => `${p.code} · ${p.name} · ${p.title} · ${p.unit}`).join('\n')}

Kanallar (channel alanına yazılacak kod → açıklama):
${channels.map((c) => `${c.code} → ${c.name}`).join('\n')}

Son iki günün kayıtları:
${facts}

Önceki günlerden son mesajlar (tekrar etme):
${(prev.data ?? []).map((m: any) => `- ${String(m.body).slice(0, 140)}`).join('\n') || '(yok)'}

Bugün için ${dow === 6 ? '3-4' : '7-10'} ayrı konuşma yaz; her konuşma 2-7 mesaj.`;

  const client = opts.client ?? new Anthropic();
  // On a policy refusal the API re-runs the request on a fallback model it picks (server-side fallback, beta).
  const res = await client.beta.messages.create({
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: schema(channels.map((c) => c.code), team.map((p) => p.code)) } },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  if (res.stop_reason === 'refusal') return { day, skipped: 'refused' };
  const text = res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? '';
  let out: Out;
  try { out = JSON.parse(text); } catch { return { day, error: 'unreadable model output', stop: res.stop_reason }; }

  const rows: Record<string, unknown>[] = [];
  for (const c of out.conversations ?? []) {
    const channel = byCode.get(c.channel);
    if (!channel) continue;
    let last = 0;
    for (const m of c.messages ?? []) {
      const author = who.get(m.author);
      const hm = /^(\d{2}):(\d{2})$/.exec(m.time ?? '');
      if (!author || !hm || !m.text?.trim()) continue;
      // Times inside a conversation never go backwards; seconds spread messages of the same minute.
      let at = Date.parse(`${day}T${hm[1]}:${hm[2]}:00+03:00`) + (rows.length % 50) * 1000;
      if (at <= last) at = last + 45_000;
      last = at;
      rows.push({ org_id: org, channel_id: channel, author_employee_id: author, body: m.text.trim().slice(0, 4000), source: 'demo', created_at: new Date(at).toISOString() });
    }
  }
  if (!rows.length) return { day, error: 'no usable messages' };
  const { error } = await s.from('msg_messages').insert(rows);
  if (error) return { day, error: error.message };
  return { day, conversations: out.conversations.length, messages: rows.length, usage: res.usage };
}
