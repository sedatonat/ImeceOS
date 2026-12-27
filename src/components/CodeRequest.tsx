'use client';
import { useState, useTransition, type ReactNode } from 'react';
import { requestCode, saveRequestedCode } from '@/app/app/master-data/code-actions';
import type { CodeAnswer, CodeRequest as Asked } from '@/lib/material-code';
import { materialText } from '@/lib/material-text';
import { tx } from '@/lib/tx';

/**
 * New stock code: the material is described, malzemekodu.com gives its code, then it is saved with the company's own fields (`children`).
 * Answers to the site's questions are sent with the next request; nothing but the code is kept.
 */
export default function CodeRequest({ children }: { children: ReactNode }) {
  const [about, setAbout] = useState({ description: '', size_info: '', color: '' });
  const change = (part: Partial<typeof about>) => { setAbout({ ...about, ...part }); setAnswer(null); };
  const [asked, setAsked] = useState<Asked>({ text: '' });
  const [answer, setAnswer] = useState<(CodeAnswer & { owned?: boolean }) | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  const ask = (next: Asked) => {
    setAsked(next);
    start(async () => {
      try { setAnswer(await requestCode(next)); } catch { setAnswer({ status: 'failed', message: tx('malzemekodu.com cannot answer right now. Try again in a few minutes.') }); }
      setTyped({});
    });
  };
  // One orange button in the panel: once the answer has its own, the first one steps back.
  const onward = answer?.status === 'ready' || (answer?.status === 'question' && answer.need !== 'product');
  const ready = answer?.status === 'ready' && !answer.owned ? answer : null;
  const ignored = answer && 'ignored' in answer && answer.ignored.length > 0 && (
    <p className="text-[13px] text-warn">{tx('Not understood and left out: {words}', { words: answer.ignored.join(', ') })}</p>);
  return (
    <div className="space-y-3" aria-busy={busy}>
      <form data-nodraft className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); ask({ text: materialText(about) }); }}>
        <label className="min-w-0 flex-1 basis-72"><span className="label">{tx('Item description')} *</span>
          <input value={about.description} onChange={(e) => change({ description: e.target.value })} required minLength={2} maxLength={300} placeholder={tx('e.g. NYA cable 2.5 mm² blue')} className="input" /></label>
        <label className="min-w-0 flex-1 basis-32 sm:max-w-48"><span className="label">{tx('Size')}</span>
          <input value={about.size_info} onChange={(e) => change({ size_info: e.target.value })} maxLength={100} className="input" /></label>
        <label className="min-w-0 flex-1 basis-32 sm:max-w-48"><span className="label">{tx('Color')}</span>
          <input value={about.color} onChange={(e) => change({ color: e.target.value })} maxLength={60} className="input" /></label>
        <button className={onward ? 'btn-ghost' : 'btn-gold'} disabled={busy}>{busy ? tx('Asking…') : tx('Get the code')}</button>
      </form>
      <div role="status" className="space-y-3">
        {answer?.status === 'failed' && <p className="text-[13px] text-danger">{answer.message}</p>}
        {answer?.status === 'unknown' && <p className="text-[13px]">{tx('This material was not recognised. Write its name more clearly, with its type and size.')}</p>}
        {answer?.status === 'question' && answer.need === 'product' && (
          <div><p className="text-[13px]">{tx('Which of these is it? If none, write the name more clearly.')}</p>
            <div className="mt-2 flex flex-wrap gap-2">{answer.products.map((p) => <button key={p} type="button" disabled={busy} className="btn-ghost" onClick={() => ask({ text: asked.text, product: p })}>{p}</button>)}</div></div>)}
        {answer?.status === 'question' && answer.need === 'details' && (
          <form data-nodraft onSubmit={(e) => { e.preventDefault(); ask({ ...asked, details: { ...asked.details, ...typed } }); }}>
            <p className="text-[13px]"><span className="font-medium">{answer.title}</span> · {tx('A few details are missing:')}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {answer.details.map((d) => (
                <label key={d.name}><span className="label">{d.name}</span>
                  {d.options ? <select required className="input" value={typed[d.name] ?? ''} onChange={(e) => setTyped({ ...typed, [d.name]: e.target.value })}><option value="">—</option>{d.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                    : <input required maxLength={120} className="input" value={typed[d.name] ?? ''} placeholder={d.example ? tx('e.g. {example}', { example: d.example }) : undefined} onChange={(e) => setTyped({ ...typed, [d.name]: e.target.value })} />}
                  {d.problem && <span className="mt-1 block text-[12px] text-warn">{d.problem}</span>}</label>))}
            </div>
            <button className="btn-gold mt-3" disabled={busy}>{busy ? tx('Asking…') : tx('Continue')}</button>
          </form>)}
        {answer?.status === 'question' && answer.need === 'confirm' && (
          <div className="space-y-2"><p className="text-[13px]">{tx('This material has no code yet. A new one will be made for:')} <span className="font-medium">{answer.title}</span></p>
            {ignored}
            <button type="button" className="btn-gold" disabled={busy} onClick={() => ask({ ...asked, confirm: true })}>{busy ? tx('Asking…') : tx('Correct, make the code')}</button></div>)}
        {answer?.status === 'ready' && (
          <div className="space-y-2">
            <p><span className="font-mono text-lg font-semibold text-gold">{answer.code}</span> <span className="ms-2 text-[13px]">{answer.title}</span></p>
            <p className="text-[12px] text-muted">{answer.isNew ? tx('The code was made just now.') : tx('The code was there already.')}{' '}
              {answer.approved ? tx('It is approved.') : tx('It waits for approval on malzemekodu.com; until then the stock code stays a draft.')}</p>
            {ignored}
            {answer.owned && <p className="text-[13px]">{tx('This code is already in your stock codes.')}</p>}
          </div>)}
      </div>
      <form action={saveRequestedCode} data-nodraft className="border-t border-border/70 pt-3">
        {ready && <><input type="hidden" name="code" value={ready.code} /><input type="hidden" name="description" value={ready.title} /><input type="hidden" name="site_unit" value={ready.unit ?? ''} /></>}
        <input type="hidden" name="size_info" value={about.size_info} /><input type="hidden" name="color" value={about.color} />
        <p className="mb-2 text-[12px] text-muted">{tx('Your own fields, all optional. They are not sent to malzemekodu.com.')}</p>
        {children}
        <div className="mt-3 flex flex-wrap items-center gap-3"><button className={ready ? 'btn-gold' : 'btn-ghost'} disabled={!ready}>{tx('Save')}</button>
          {!ready && <span className="text-[12px] text-muted">{tx('The code comes first; then the record can be saved.')}</span>}</div>
      </form>
    </div>
  );
}
