import type { Metadata } from 'next';
import Link from 'next/link';
import { CircleCheck, CircleX, Clock } from 'lucide-react';
import { Props } from '@/components/ui';
import { fmtDay, fmtNum } from '@/lib/format';
import { SKIND_NAME, type SKind } from '@/lib/scaffolds';
import { createClient } from '@/lib/supabase/server';
import { tx, uiLang } from '@/lib/tx';

export const dynamic = 'force-dynamic';
export const generateMetadata = (): Metadata => ({ title: tx('May I use it?'), robots: { index: false, follow: false } });

type Tag = { number: string; kind: SKind; title: string; max_kg: number | null; height_m: number | null; contact: string | null; next_on: string | null; last_on: string | null; state: 'in_use' | 'late' | 'closed' | 'building' | 'gone' };

/** Behind the QR code on a scaffold: green or red, for anybody who scans it, without an account. It names no project, company or person. */
export default async function ScaffoldTag(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const token = params.token.replace(/[^0-9a-f]/g, ''), { data } = await createClient().rpc('hse_tag', { p_token: token }), t = data as Tag | null, good = t?.state === 'in_use', lang = uiLang(), other = lang === 'tr' ? 'en' : 'tr', Icon = good ? CircleCheck : t?.state === 'building' ? Clock : CircleX;
  const [head, why] = !t ? [tx('Unknown tag'), tx('This code belongs to no scaffold. Do not use it and tell the site safety.')] : t.state === 'in_use' ? [tx('You may use it'), tx('Checked on {d}.', { d: fmtDay(t.last_on) })] : t.state === 'late' ? [tx('Do not use it'), tx('The check of {d} has not been made.', { d: fmtDay(t.next_on) })]
    : t.state === 'closed' ? [tx('Do not use it'), tx('It is closed: something is not in order.')] : t.state === 'building' ? [tx('Do not use it'), tx('It is still being built and has not been handed over.')] : [tx('Do not use it'), tx('It was entered as taken down. If it still stands, tell the site safety.')];
  return (
    <main lang={lang} className="min-h-screen bg-canvas text-ink"><div className="mx-auto max-w-lg space-y-4 p-4 sm:py-10">
      <p className="flex items-center justify-between text-[13px] text-muted"><span className="font-mono tracking-[0.18em] text-gold">İmeceOS</span><Link href={`/t/${token}?lang=${other}`} prefetch={false} className="px-2 py-1 hover:text-ink">{other === 'tr' ? 'Türkçe' : 'English'}</Link></p>
      <section className={`rounded-xl px-6 py-8 text-center text-canvas shadow-lg ${good ? 'bg-ok' : 'bg-danger'}`}><Icon size={84} className="mx-auto" aria-hidden /><h1 className="mt-3 text-[30px] font-semibold leading-tight">{head}</h1><p className="mt-2 text-[16px]">{why}</p></section>
      {t && good && t.max_kg && <section className="card px-6 py-5 text-center"><p className="text-[13px] text-muted">{tx('On one square metre at most')}</p><p className="text-[34px] font-semibold tabular-nums">{fmtNum(t.max_kg, 0)} kg</p></section>}
      {t && <Props rows={[[tx('Tag'), <span key="n"><span className="code">{t.number}</span><span className="block text-[13px] text-muted">{t.title}</span></span>], [tx('Kind'), SKIND_NAME[t.kind]], [tx('Next check'), good && t.next_on ? fmtDay(t.next_on) : false], [tx('Whom to call'), t.contact ?? false]]} />}
      {t && t.state !== 'gone' && <Link href={`/app/site/scaffolds?tag=${token}`} prefetch={false} className="btn-ghost flex w-full justify-center">{tx('I check it: open the list of points')}</Link>}
      <p className="text-center text-[12px] text-muted">{tx('Something loose, bent or missing? Do not use it, and call.')}</p>
    </div></main>);
}
