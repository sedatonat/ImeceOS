'use client';
import { useState } from 'react';
import DateField from '@/components/DateField';
import { Field } from '@/components/ui';
import { workingDays, type Holiday } from '@/lib/holidays';
import { LEAVE_KIND } from '@/lib/leave';

type Person = { id: string; name: string; remaining: number | null };

/** İzin talebi: gün sayısı yazılmaz, ön izlenir; asıl hesabı veritabanı yapar. */
export default function LeaveForm({ action, people, mine, holidays, saturdayWorkday }: {
  action: (f: FormData) => Promise<void>; people: Person[]; mine?: string; holidays: Holiday[]; saturdayWorkday: boolean;
}) {
  const [who, setWho] = useState(mine ?? people[0]?.id ?? '');
  const [kind, setKind] = useState('annual');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const days = workingDays(start, end || start, holidays, saturdayWorkday);
  const left = people.find((p) => p.id === who)?.remaining ?? null;
  const fmt = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end" data-reset>
      <Field label="Personel">
        <select name="employee_id" className="input" value={who} onChange={(e) => setWho(e.target.value)}>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label="Tür"><select name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(LEAVE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Başlangıç" required><DateField name="start_date" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      <Field label="Bitiş" required><DateField name="end_date" required value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      <Field label="Not" wide><input name="note" className="input" placeholder="ör. yol izni, düğün (isteğe bağlı)" /></Field>
      <div className="text-[13px] sm:col-span-2 lg:col-span-1">
        <p><span className="text-muted">İş günü: </span><b className="num">{start ? fmt(days) : '—'}</b></p>
        {kind === 'annual' && left !== null && (
          <p className={left - days < 0 ? 'text-danger' : 'text-muted'}>Kalan yıllık izin: <span className="num">{fmt(left)}</span> gün{start ? ` · sonra ${fmt(left - days)}` : ''}</p>)}
      </div>
      <button className="btn-gold" disabled={!!start && days <= 0}>Gönder</button>
      <p className="text-[11px] text-muted sm:col-span-2 lg:col-span-4">Pazar, {saturdayWorkday ? '' : 'Cumartesi, '}resmî tatiller sayılmaz; arife yarım gün sayılır. Gün sayısını sistem hesaplar.</p>
    </form>
  );
}
