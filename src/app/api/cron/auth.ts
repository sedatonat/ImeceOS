import { createHash, timingSafeEqual } from 'crypto';

/** Sabit zamanlı karşılaştırma (uzunluk farkı da sızmasın diye özetler karşılaştırılır). */
export function safeEqual(a: string, b: string) {
  const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y) && a.length === b.length;
}

/** Zamanlanmış görev anahtarı yalnız `Authorization: Bearer <CRON_SECRET>` başlığıyla kabul edilir (adres satırında ?key= kabul edilmez: kayıtlara ve geçmişe düşer). */
export function cronAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') ?? '';
  return !!secret && auth.startsWith('Bearer ') && safeEqual(auth.slice(7), secret);
}
