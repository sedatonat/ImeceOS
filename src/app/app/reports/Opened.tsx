'use client';
import { useEffect } from 'react';

const KEY = 'reports-opened';
/** The reports this browser opened last, the newest first. */
export function opened(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}

/** Notes that a report was opened, for "Opened last" on the start page. */
export default function Opened({ report }: { report: string }) {
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify([report, ...opened().filter((k) => k !== report)].slice(0, 8))); } catch { /* private window: nothing is kept */ } }, [report]);
  return null;
}
