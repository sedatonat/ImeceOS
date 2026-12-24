import Link from 'next/link';
import { Field, Pill, Section } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { addDays } from '@/lib/claims';
import { loadRights } from '@/lib/rights';
import { PERMIT_TYPE, topicPoints, topicTitle, WEATHER_TAG, type Topic } from '@/lib/site-day';
import { loadTalks, loadTopics } from '@/lib/site-day-server';
import { todayIst } from '@/lib/supply-chain-server';
import { tx, uiLang } from '@/lib/tx';
import { PageTitle } from '../../../supply-chain/PageTitle';
import { saveTopic } from '../actions';

/** The topics of the company: four or five points each, and what makes the app propose them. */
export default async function Topics() {
  const { supabase } = await requireActive(), lang = uiLang();
  const [topics, talks, rights] = await Promise.all([loadTopics(supabase), loadTalks(supabase, addDays(todayIst(), -89)), loadRights(supabase, 'hse')]);
  const can = rights.has('hse.topics.change'), told = new Map<string, number>(); for (const t of talks) if (t.topic_id) told.set(t.topic_id, (told.get(t.topic_id) ?? 0) + 1);
  const Form = ({ t }: { t?: Topic }) => <form action={saveTopic} data-reset={t ? undefined : ''} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{t && <input type="hidden" name="id" value={t.id} />}
    <Field label={tx('Title')} required><input name="title" required maxLength={120} defaultValue={t?.title} className="input" /></Field><Field label={tx('Title in English')}><input name="title_en" maxLength={120} defaultValue={t?.title_en ?? ''} className="input" /></Field>
    <Field label={tx('Points, one per line')} required><textarea name="points" required rows={5} maxLength={2000} defaultValue={t?.points} className="input" /></Field><Field label={tx('Points in English')}><textarea name="points_en" rows={5} maxLength={2000} defaultValue={t?.points_en ?? ''} className="input" /></Field>
    <fieldset><legend className="label">{tx('Propose it when one of these permits is open')}</legend><div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{Object.entries(PERMIT_TYPE).map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="permits" value={k} defaultChecked={t?.permits.includes(k)} />{l}</label>)}</div></fieldset>
    <fieldset><legend className="label">{tx('or in this weather')}</legend><div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{Object.entries(WEATHER_TAG).map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="weather" value={k} defaultChecked={t?.weather.includes(k)} />{l}</label>)}</div></fieldset>
    <Field label={tx('or when an incident mentions one of these words')} hint={tx('Separate them with commas')} wide><input name="words" defaultValue={t?.words.join(', ')} className="input" /></Field>
    <span className="flex items-center gap-4 sm:col-span-2">{t && <label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" name="is_active" defaultChecked={t.is_active} />{tx('in use')}</label>}<button className="btn-gold">{tx('Save')}</button></span></form>;
  return (
    <div>
      <PageTitle title={tx('Topics of the talks')} sub={tx('Short points in plain words; the app proposes the topic that fits the day')}><Link href="/app/site/talks" className="btn-ghost">{tx('Back to the talks')}</Link></PageTitle>
      <div className="space-y-4 p-4 sm:p-6">
        {can && <details className="card p-4"><summary className="cursor-pointer text-[14px] font-semibold">{tx('Add a topic')}</summary><div className="mt-3"><Form /></div></details>}
        <Section title={tx('Topics')} n={topics.length} pad={false}><ul className="divide-y divide-border/60">{topics.map((t) => <li key={t.id} className={`px-4 py-2.5 text-[13px] ${t.is_active ? '' : 'opacity-60'}`}><details><summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1"><span className="font-medium">{topicTitle(t, lang)}</span><span className="flex flex-wrap items-center gap-2 text-[12px] text-muted">{t.permits.map((p) => <Pill key={p} dot={false}>{PERMIT_TYPE[p] ?? p}</Pill>)}{t.weather.map((w) => <Pill key={w} dot={false}>{WEATHER_TAG[w]}</Pill>)}{told.get(t.id) ? tx('told {n} times in 90 days', { n: told.get(t.id) }) : tx('not told in 90 days')}{!t.is_active && ` · ${tx('not in use')}`}</span></summary>
          <div className="pt-3">{can ? <Form t={t} /> : <ul className="list-disc space-y-1 ps-5">{topicPoints(t, lang).map((p) => <li key={p}>{p}</li>)}</ul>}</div></details></li>)}</ul></Section>
      </div>
    </div>
  );
}
