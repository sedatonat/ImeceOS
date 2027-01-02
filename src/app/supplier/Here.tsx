'use client';
import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';

/** A sign of life: the buyer sees on the board which firms have the page open. */
export default function Here({ rfq }: { rfq: string }) {
  useEffect(() => {
    const say = () => { if (document.visibilityState === 'visible') void createClient().rpc('sp_here', { p_rfq: rfq }); };
    say();
    const t = setInterval(say, 25_000);
    document.addEventListener('visibilitychange', say);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', say); };
  }, [rfq]);
  return null;
}
