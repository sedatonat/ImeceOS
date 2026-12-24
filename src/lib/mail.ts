import { tx } from './tx';
// Approval e-mails. Silently skipped without RESEND_API_KEY; the approval flow works without e-mail too.
export async function sendMail(to: string, subject: string, html: string, opt?: { replyTo?: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key || /[.@](invalid|test|example|localhost)$/i.test(to)) return false; // reserved endings: accounts of people who never sign in have no mailbox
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
    subject: tx('Your ImeceOS account has been approved'),
    html: `<p>${tx('Hello {name},', { name })}</p><p>${tx('Your ImeceOS account has been approved. You can now sign in.')}</p><p><a href="${site()}">${site()}</a></p>`,
  }),
  rejected: (name: string, reason?: string | null) => ({
    subject: tx('Your ImeceOS registration request'),
    html: `<p>${tx('Hello {name},', { name })}</p><p>${tx('Your registration request has not been approved at this time.')}${reason ? ` ${tx('Reason: {reason}', { reason })}` : ''}</p>`,
  }),
  newSignup: (email: string) => ({
    subject: tx('ImeceOS: a new registration awaits approval'),
    html: `<p>${tx('{email} has registered and is waiting for your approval.', { email })}</p><p><a href="${site()}/admin/approvals">${tx('Go to registration approvals')}</a></p>`,
  }),
};
