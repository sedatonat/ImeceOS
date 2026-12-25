'use client';
import type { ComponentProps, ReactNode } from 'react';
import ConfirmButton from './ConfirmButton';
import { tx } from '@/lib/tx';

/**
 * Deletes for good what somebody typed or uploaded: names it and asks first (tests/delete-asks.test.mjs).
 * `whole`: what stands inside it goes with it. A link or a membership is put back with one choice and needs no question.
 */
export default function DeleteButton({ what, whole, message, children, ...rest }: Omit<ComponentProps<typeof ConfirmButton>, 'title' | 'children' | 'confirmLabel'> & {
  what?: string | number | null; whole?: boolean; children?: ReactNode;
}) {
  const name = String(what ?? '').trim();
  return (
    <ConfirmButton {...rest} unchecked title={name ? tx('Delete “{a}”?', { a: name.length > 90 ? `${name.slice(0, 88)}…` : name }) : tx('Delete this record?')} confirmLabel={tx('Yes, delete it')}
      message={message ?? (whole ? tx('Everything in it is deleted too. This cannot be undone.') : tx('This cannot be undone.'))}>{children ?? tx('Delete')}</ConfirmButton>
  );
}
