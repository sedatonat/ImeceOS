'use client';
import { useState } from 'react';
import { Plus, X, Play, Square } from 'lucide-react';
import Picker, { type Opt } from './Picker';

export type EStep = { key: string; name: string; stage: number; days: number; participants: string[]; cc: string[] };
const addDays = (n: number) => { const d = new Date(Date.now() + n * 86400000); return d.toLocaleDateString('tr-TR'); };

/** İş akışı adımları (Aconex şablon / başlatma ekranı): aşama, ad, süre, katılımcılar, Cc. Aynı aşamadaki adımlar paralel yürür.
 *  Altta Aconex'teki gibi süre / termin şeridi ve akış şeması. Form alanları: steps_n, s{i}_name, s{i}_stage, s{i}_days, s{i}_who, s{i}_cc. */
export default function StepEditor({ options, init, lockPeople, lockDays }: { options: Opt[]; init: Omit<EStep, 'key'>[]; lockPeople?: boolean; lockDays?: boolean }) {
  const [steps, setSteps] = useState<EStep[]>(() => (init.length ? init : [{ name: 'Disiplin incelemesi', stage: 1, days: 5, participants: [], cc: [] }]).map((x) => ({ ...x, key: crypto.randomUUID() })));
  const set = (k: string, p: Partial<EStep>) => setSteps((s) => s.map((x) => (x.key === k ? { ...x, ...p } : x)));
  const stages = Array.from(new Set(steps.map((x) => x.stage))).sort((a, b) => a - b);
  let acc = 0;
  const timeline = stages.map((st) => { const d = Math.max(...steps.filter((x) => x.stage === st).map((x) => x.days || 0)); acc += d; return { st, d, due: addDays(acc) }; });
  return (
    <div className="space-y-3">
      <input type="hidden" name="steps_n" value={steps.length} />
      {steps.map((x, i) => (
        <div key={x.key} className="grid gap-2 rounded-xl border border-border p-3 md:grid-cols-[70px_1fr_90px_auto]">
          <input type="hidden" name={`s${i + 1}_name`} value={x.name} />
          <input type="hidden" name={`s${i + 1}_stage`} value={x.stage} />
          <input type="hidden" name={`s${i + 1}_days`} value={x.days} />
          <div><label htmlFor={`st-${x.key}`} className="label">Aşama</label><input id={`st-${x.key}`} type="number" min={1} max={20} value={x.stage} disabled={lockPeople && lockDays} onChange={(e) => set(x.key, { stage: Number(e.target.value) || 1 })} className="input h-9 py-1" /></div>
          <div><label htmlFor={`nm-${x.key}`} className="label">Adım adı</label><input id={`nm-${x.key}`} value={x.name} onChange={(e) => set(x.key, { name: e.target.value })} className="input h-9 py-1" placeholder="Örn. Müşavir incelemesi" /></div>
          <div><label htmlFor={`dy-${x.key}`} className="label">Süre (gün)</label><input id={`dy-${x.key}`} type="number" min={1} max={120} value={x.days} disabled={lockDays} onChange={(e) => set(x.key, { days: Number(e.target.value) || 1 })} className="input h-9 py-1" /></div>
          <div className="flex items-end">{steps.length > 1 && !lockPeople && <button type="button" aria-label="Adımı sil" onClick={() => setSteps((s) => s.filter((y) => y.key !== x.key))} className="h-9 px-2 text-muted hover:text-danger"><X size={16} /></button>}</div>
          <div className="md:col-span-4 grid gap-2 md:grid-cols-2">
            {lockPeople ? (
              <>{x.participants.map((v) => <input key={v} type="hidden" name={`s${i + 1}_who`} value={v} />)}<p className="text-[13px] text-muted">Katılımcılar şablondan: {x.participants.map((v) => options.find((o) => o.v === v)?.label ?? v).join(', ')}</p></>
            ) : <Picker name={`s${i + 1}_who`} options={options} initial={x.participants} onChange={(v) => set(x.key, { participants: v })} placeholder="Katılımcılar (kişi, ekip ya da firma)" />}
            <Picker name={`s${i + 1}_cc`} options={options} initial={x.cc} onChange={(v) => set(x.key, { cc: v })} placeholder="Bilgi (Cc) — iş akışı transmittalını alır" />
          </div>
        </div>
      ))}
      {!lockPeople && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setSteps((s) => [...s, { key: crypto.randomUUID(), name: '', stage: (stages.at(-1) ?? 0) + 1, days: 3, participants: [], cc: [] }])} className="btn-ghost h-8 py-1 text-[13px]"><Plus size={14} />Sıralı adım ekle</button>
          <button type="button" onClick={() => setSteps((s) => [...s, { key: crypto.randomUUID(), name: '', stage: stages.at(-1) ?? 1, days: 3, participants: [], cc: [] }])} className="btn-ghost h-8 py-1 text-[13px]"><Plus size={14} />Son aşamaya paralel adım ekle</button>
        </div>
      )}
      {/* Süre / termin şeridi ve akış şeması (Aconex) */}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[520px] text-[12px]">
          <tbody>
            <tr className="bg-surface-2/60"><td className="w-24 px-3 py-1 font-semibold">Süre</td>{timeline.map((t) => <td key={t.st} className="px-3 py-1">{t.d} gün</td>)}<td className="px-3 py-1 font-semibold">Toplam: {acc} gün</td></tr>
            <tr className="bg-surface-2/30"><td className="px-3 py-1 font-semibold">Termin</td>{timeline.map((t) => <td key={t.st} className="px-3 py-1">{t.due}</td>)}<td className="px-3 py-1">Tahmini bitiş: {addDays(acc)}</td></tr>
            <tr>
              <td className="px-3 py-4 text-center"><Play size={18} className="mx-auto text-muted" /></td>
              {timeline.map((t) => (
                <td key={t.st} className="px-2 py-4 align-middle">
                  <div className="flex flex-col gap-1.5">{steps.filter((x) => x.stage === t.st).map((x) => <div key={x.key} className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1.5 text-[12px] font-medium">{x.name || 'Adsız adım'}<div className="text-[10px] font-normal text-muted">{x.participants.length} katılımcı</div></div>)}</div>
                </td>
              ))}
              <td className="px-3 py-4"><Square size={16} className="text-muted" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
