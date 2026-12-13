'use client';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export default function PasswordForm() {
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setMsg('En az 8 karakter.');
    const { error } = await createClient().auth.updateUser({ password: pw });
    setMsg(error ? error.message : 'Şifre güncellendi.');
    setPw('');
  }
  return (
    <form onSubmit={save} className="mt-3 space-y-2">
      <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Yeni şifre" className="input" autoComplete="new-password" />
      <button className="btn-ghost">Şifreyi değiştir</button>
      {msg && <p className="text-[12px] text-muted">{msg}</p>}
      <p className="text-[11px] text-muted">Apple veya Google ile giriş yaptıysanız şifre belirlemeniz gerekmez.</p>
    </form>
  );
}
