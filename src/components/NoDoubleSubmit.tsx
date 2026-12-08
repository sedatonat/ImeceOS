'use client';
// On a weak line people tap twice. Ignore a second send of the same form for a few seconds.
import { useEffect } from 'react';

export default function NoDoubleSubmit() {
  useEffect(() => {
    const onSubmit = (e: Event) => {
      const form = e.target as HTMLFormElement;
      if (form.method === 'get' && !form.getAttribute('action')?.startsWith('javascript:')) return;
      if (form.dataset.sending) { e.preventDefault(); e.stopPropagation(); return; }
      form.dataset.sending = '1';
      form.setAttribute('aria-busy', 'true');
      setTimeout(() => { delete form.dataset.sending; form.removeAttribute('aria-busy'); }, 6000);
    };
    document.addEventListener('submit', onSubmit, true);
    return () => document.removeEventListener('submit', onSubmit, true);
  }, []);
  return null;
}
