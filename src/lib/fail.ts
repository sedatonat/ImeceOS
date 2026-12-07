import { redirect } from 'next/navigation';
import { headers } from 'next/headers';

/** Kullanıcıya gösterilecek hata: geldiği sayfaya ?hata= ile geri döner (üretimde fırlatılan hata metni gizlenir). */
export function fail(msg: string): never {
  const ref = headers().get('referer') || '/app';
  let u: URL;
  try { u = new URL(ref); } catch { u = new URL('https://x/app'); }
  u.searchParams.set('hata', msg.slice(0, 300));
  redirect(u.pathname + u.search);
}
