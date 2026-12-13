import { createHash, timingSafeEqual } from 'crypto';

/** Constant-time comparison (digests are compared so a length difference does not leak either). */
export function safeEqual(a: string, b: string) {
  const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y) && a.length === b.length;
}

/** The scheduled job key is accepted only in the `Authorization: Bearer <CRON_SECRET>` header (?key= in the URL is rejected: it would end up in logs and history). */
export function cronAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') ?? '';
  return !!secret && auth.startsWith('Bearer ') && safeEqual(auth.slice(7), secret);
}
