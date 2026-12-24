'use client';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { tx } from '@/lib/tx';

/** Puts a ready text on the clipboard, to paste it into a message. */
export default function CopyText({ text, label, className = 'btn-ghost' }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className={`inline-flex items-center gap-1.5 ${className}`} onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2500); })}>{done ? <Check size={14} /> : <Copy size={14} />}<span aria-live="polite">{done ? tx('Copied') : label}</span></button>;
}
