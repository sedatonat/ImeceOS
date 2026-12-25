'use client';
import { useMemo, useState } from 'react';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import type { Crew, Talk } from '@/lib/site-day';
import { tx } from '@/lib/tx';
import { saveTalk } from './actions';
import { numberInput } from '@/lib/number';

/** What was told, to whom, and who was there. The names of the last list of the same crew are offered again. */
export default function TalkForm({ projects, topics, crews, lists, me, today, t }: {
  projects: { id: string; job_no: string; name: string }[]; topics: { id: string; title: string; points: string[] }[]; crews: Pick<Crew, 'project_id' | 'crew' | 'people'>[]; lists: { project_id: string; crew: string | null; names: string }[]; me: string; today: string; t: Partial<Talk>;
}) {
  const [project, setProject] = useState(t.project_id ?? ''), [topic, setTopic] = useState(t.topic_id ?? ''), [crew, setCrew] = useState(t.crew ?? ''), [names, setNames] = useState(t.names ?? ''), [people, setPeople] = useState(t.people ? String(t.people) : '');
  const here = useMemo(() => crews.filter((c) => c.project_id === project), [crews, project]), points = topics.find((x) => x.id === topic)?.points ?? [], last = lists.find((l) => l.project_id === project && (l.crew ?? '') === crew), written = names.split(/[\n;]/).filter((n) => n.trim()).length;
  const pick = (c: string) => { setCrew(c); if (!t.id) setPeople(String(c ? here.find((x) => x.crew === c)?.people ?? '' : here.reduce((a, x) => a + x.people, 0) || '')); };
  return (
    <form action={saveTalk} className="grid grid-cols-1 gap-3 sm:grid-cols-2">{t.id && <input type="hidden" name="id" value={t.id} />}
      <Field label={tx('Project')} required wide><select name="project_id" required value={project} onChange={(e) => { setProject(e.target.value); setCrew(''); setPeople(''); }} className="input"><option value="" disabled>{tx('Choose')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.job_no} · {p.name}</option>)}</select></Field>
      <Field label={tx('Topic')} wide><select name="topic_id" value={topic} onChange={(e) => setTopic(e.target.value)} className="input"><option value="">{tx('Another topic, written below')}</option>{topics.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>
      {topic ? <ul className="list-disc space-y-1 rounded-xl border border-border bg-canvas py-3 pe-4 ps-8 text-[14px] sm:col-span-2">{points.map((p) => <li key={p}>{p}</li>)}</ul> : <Field label={tx('What was it about')} required wide><input name="title" required maxLength={160} defaultValue={t.topic_id ? '' : t.title ?? ''} className="input" /></Field>}
      <Field label={tx('Who listened')}><select name="crew" value={crew} onChange={(e) => pick(e.target.value)} className="input"><option value="">{tx('Everybody on site')}</option>{[...new Set([...here.map((c) => c.crew), ...(t.crew ? [t.crew] : [])])].map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
      <Field label={tx('How many people')} required><input name="people" required inputMode="numeric" value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, ''))} className="input text-end" /></Field>
      <Field label={tx('Who led it')} required><input name="led_by" required maxLength={160} defaultValue={t.led_by ?? me} className="input" /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label={tx('Day')} required><DateField name="held_on" required max={today} defaultValue={t.held_on ?? today} /></Field><Field label={tx('Length in minutes')}><input name="minutes" inputMode="numeric" defaultValue={numberInput(t.minutes ?? 10)} className="input text-end" /></Field></div>
      <Field label={tx('Names, one per line')} hint={tx('Not needed when a photo of the signed list is added after saving')} wide><textarea name="names" rows={names ? 6 : 2} value={names} onChange={(e) => setNames(e.target.value)} className="input" /></Field>
      {(last || written > 0) && <p className="flex flex-wrap items-center gap-3 text-[12px] text-muted sm:col-span-2">{written > 0 && tx('{n} names', { n: written })}{last && !names && <button type="button" onClick={() => { setNames(last.names); setPeople(String(last.names.split('\n').length)); }} className="btn-ghost">{tx('Take the names of the last list')}</button>}</p>}
      <Field label={tx('What people asked or reported')} wide><textarea name="note" rows={2} maxLength={1000} defaultValue={t.note ?? ''} className="input" /></Field>
      <button className="btn-gold sm:col-span-2">{tx('Save')}</button>
    </form>
  );
}
