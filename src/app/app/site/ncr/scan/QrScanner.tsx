'use client';
import { useRouter } from 'next/navigation';
import CodeScanner from '@/components/CodeScanner';
import { placeToken } from '@/lib/phone-codes';
import { useState } from 'react';
import { tx } from '@/lib/tx';

/** Location label → the page of that location. The phone's own camera also opens it directly. */
export default function QrScanner() {
  const router = useRouter();
  const [miss, setMiss] = useState(0);
  return (
    <>
      <CodeScanner key={miss} square onCode={(raw) => { const t = placeToken(raw); if (t) router.push(`/app/site/ncr/loc/${t}`); else setMiss((n) => n + 1); }} />
      {miss > 0 && <p role="status" className="text-center text-[13px] text-warn">{tx('This is not a location label. Try another one.')}</p>}
    </>
  );
}
