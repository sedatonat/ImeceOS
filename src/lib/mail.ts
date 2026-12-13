// Onay e-postaları. RESEND_API_KEY yoksa sessizce atlanır; onay akışı e-postasız da çalışır.
export async function sendMail(to: string, subject: string, html: string, opt?: { replyTo?: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'ImeceOS <onboarding@resend.dev>', to, subject, html, ...(opt?.replyTo ? { reply_to: opt.replyTo } : {}) }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const site = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const mails = {
  approved: (name: string) => ({
    subject: 'ImeceOS hesabınız onaylandı',
    html: `<p>Merhaba ${name},</p><p>ImeceOS hesabınız onaylandı. Artık giriş yapabilirsiniz.</p><p><a href="${site()}">${site()}</a></p>`,
  }),
  rejected: (name: string, reason?: string | null) => ({
    subject: 'ImeceOS kayıt başvurunuz',
    html: `<p>Merhaba ${name},</p><p>Kayıt başvurunuz şu an onaylanmadı.${reason ? ` Gerekçe: ${reason}` : ''}</p>`,
  }),
  newSignup: (email: string) => ({
    subject: 'ImeceOS: yeni kayıt onay bekliyor',
    html: `<p>${email} kayıt oldu ve onayınızı bekliyor.</p><p><a href="${site()}/admin/approvals">Kayıt onaylarına git</a></p>`,
  }),
};
