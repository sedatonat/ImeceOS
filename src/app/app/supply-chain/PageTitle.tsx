import type { ReactNode } from 'react';

/** Page heading of the interactive supply pages: title, the question it answers, controls on the right. */
export const PageTitle = ({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) => (
  <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-border px-4 py-4 sm:px-6">
    <div className="min-w-0"><h1 className="text-[22px] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>{sub && <p className="mt-1 text-[13px] text-muted">{sub}</p>}</div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </header>
);
