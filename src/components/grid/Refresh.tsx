'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { tx } from '@/lib/tx';

export default function Refresh() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <button type="button" onClick={() => start(() => router.refresh())} className="btn-ghost !py-2" title={tx('Refresh')} aria-label={tx('Refresh')}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /></button>;
}
