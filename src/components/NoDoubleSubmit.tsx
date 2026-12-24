'use client';
import { useEffect } from 'react';
import { guardSends } from '@/lib/one-send';

/** Keeps a form from being sent twice while its first answer is still on the way. */
export default function NoDoubleSubmit() {
  useEffect(() => guardSends(document, window), []);
  return null;
}
