'use client';
import { createBrowserClient } from '@supabase/ssr';
import { localizedFetch } from '@/lib/localize-names';
import { uiLang } from '@/lib/tx';
import { ask } from './fetch';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: localizedFetch(() => uiLang() === 'en', ask()) } },
  );
}
