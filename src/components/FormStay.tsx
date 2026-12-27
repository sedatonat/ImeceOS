'use client';
import { useEffect } from 'react';
import { keepSent } from '@/lib/form-stay';

/** What was typed stays in a form after it was sent, on every page (see lib/form-stay.ts). */
export default function FormStay() {
  useEffect(() => keepSent(document), []);
  return null;
}
