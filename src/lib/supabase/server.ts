import { createServerClient } from '@supabase/ssr';
import { createClient as createPlainClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { localizedFetch } from '@/lib/localize-names';
import { uiLang } from '@/lib/tx';
import { ask } from './fetch';
import { noted } from './noted';

/** `requests`: how this client sends its requests, when a page needs more than the usual rules (see fetch.ts). */
export function createClient(requests: typeof fetch = ask()) {
  const cookieStore = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: localizedFetch(() => uiLang() === 'en', noted(requests)) },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(list: { name: string; value: string; options?: any }[]) {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            /* When called from a Server Component the middleware refreshes it */
          }
        },
      },
    },
  );
}

/** Server only: for admin operations (user approval, email). Returns null if the key is missing. */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: noted(ask()) },
  });
}
