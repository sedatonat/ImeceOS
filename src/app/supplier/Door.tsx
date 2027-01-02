import type { ReactNode } from 'react';
import Link from 'next/link';
import { Languages, Name } from './Frame';
import { portal } from '@/lib/supplier';
import { tx } from '@/lib/tx';

/** The page before the sign-in: what this is, and one card with the next step. */
export default function Door({ title, text, children }: { title: ReactNode; text?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-[1060px] flex-col px-4 py-4 text-[14px]">
      <header className="side-rail flex min-h-[54px] items-center justify-between rounded-3xl px-4"><Link href={portal()} className="text-[20px] font-semibold tracking-[-0.03em] text-white"><Name /></Link><Languages /></header>
      <main className="grid flex-1 content-center gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-14">
        <div className="self-center"><h1 className="text-[28px] leading-[1.15] sm:text-[36px]">{title}</h1>{text && <div className="mt-3 max-w-lg text-[15px] text-muted">{text}</div>}</div>
        <section className="card p-5 sm:p-7">{children}</section>
      </main>
      <footer className="pb-2 text-center text-[12px] text-muted"><Link href="/privacy" className="underline">{tx('Privacy')}</Link></footer>
    </div>
  );
}
