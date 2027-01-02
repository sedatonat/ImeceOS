import type { SupabaseClient, User } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

type Asked = { user: User | null; /** the sign-in service did not answer: nobody knows whether the person is signed in */ busy: boolean };
const silent = (e: { name?: string; status?: number } | null) => !!e && e.name !== 'AuthSessionMissingError' && (e.name === 'AuthRetryableFetchError' || e.status === 429 || (e.status ?? 0) >= 500);

/** The signed-in person. A service that is busy is asked once more; if it stays silent the answer is "busy", never "signed out". */
export async function whoAsks(supabase: Pick<SupabaseClient, 'auth'>, wait = 400): Promise<Asked> {
  for (let again = false; ; again = true) {
    const { data, error } = await supabase.auth.getUser();
    if (data.user || !silent(error)) return { user: data.user ?? null, busy: false };
    if (again) return { user: null, busy: true };
    await new Promise((r) => setTimeout(r, wait));
  }
}

/** A short page that tries again by itself. It shows nothing of the program, so it may be given to anyone. */
export function busyPage(tr: boolean): NextResponse {
  const [title, text, link] = tr ? ['Sistem şu an yoğun', 'Sayfa birkaç saniye içinde kendiliğinden yeniden denenecek. Oturumunuz kapanmadı.', 'Şimdi dene'] : ['The system is busy', 'This page tries again by itself in a few seconds. You are still signed in.', 'Try now'];
  return new NextResponse(`<!doctype html><html lang="${tr ? 'tr' : 'en'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="5"><title>${title}</title><body style="font:16px system-ui;max-width:30rem;margin:20vh auto;padding:0 1.5rem;color-scheme:light dark"><h1 style="font-size:1.3rem">${title}</h1><p>${text}</p><p><a href="">${link}</a></p></body></html>`,
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after': '5', 'cache-control': 'no-store' } });
}
