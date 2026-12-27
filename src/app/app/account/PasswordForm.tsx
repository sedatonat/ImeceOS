'use client';
import { tx } from '@/lib/tx';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export default function PasswordForm() {
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setMsg(tx('At least 8 characters.'));
    const { error } = await createClient().auth.updateUser({ password: pw });
    setMsg(!error ? tx('Password updated.') : /easy to guess/i.test(error.message) ? tx('This password is easy to guess or has leaked before. Choose another one.') : error.message);
    setPw('');
  }
  return (
    <form onSubmit={save} className="mt-3 space-y-2">
      <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={tx('New password')} className="input" autoComplete="new-password" />
      <button className="btn-ghost">{tx('Change password')}</button>
      {msg && <p className="text-[12px] text-muted">{msg}</p>}
      <p className="text-[11px] text-muted">{tx('If you signed in with Apple or Google you do not need to set a password.')}</p>
    </form>
  );
}
