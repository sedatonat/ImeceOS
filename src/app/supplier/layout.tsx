import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { tx } from '@/lib/tx';

export const dynamic = 'force-dynamic';
export function generateMetadata(): Metadata { return { title: `${tx('Supplier pages')} · ImeceOS` }; }
export default function SupplierLayout({ children }: { children: ReactNode }) { return children; }
