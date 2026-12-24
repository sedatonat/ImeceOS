'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, ChevronLeft, ChevronRight, CloudOff, MessageSquareQuote, NotebookPen, PackageCheck, ScanLine, Trash2, type LucideIcon } from 'lucide-react';
import CodeScanner, { loadReader } from '@/components/CodeScanner';
import { findItems, findPlace, search, type PhoneItem, type PhonePlace } from '@/lib/phone-codes';
import { clearPhone, drop, entries, kvDel, kvGet, kvSet, put, sendAll, shrink, type Entry, type Kind, type Net } from '@/lib/phone-store';
import { fmtNum } from '@/lib/format';
import { tx, uiLocale } from '@/lib/tx';

type Start = {
  me: string; can: Partial<Record<Kind | 'crews', boolean>>; projects: { id: string; code: string; name: string }[];
  crews: { p: string; crew: string; trade: string | null; n: number }[]; places: PhonePlace[]; warehouses: { id: string; name: string }[]; items: PhoneItem[];
};
type Form = { data: Record<string, any>; photos: Blob[] };
const blank = (): Form => ({ data: {}, photos: [] });
const KINDS: Kind[] = ['daily', 'ncr', 'receipt', 'instruction'];
const kindName = (k: Kind) => ({ daily: tx('Daily report'), ncr: tx('Report a defect'), receipt: tx('Receive goods'), instruction: tx('Verbal instruction') })[k];
const kindAbout = (k: Kind) => ({ daily: tx('Weather, crews and the work of the day'), ncr: tx('Photo, location and what is wrong'), receipt: tx('Read the label, count, save'), instruction: tx('Who asked for what, before it is forgotten') })[k];
const photoName = (k: Kind) => ({ daily: '', ncr: tx('Photos of the defect'), receipt: tx('Photo of the delivery'), instruction: tx('Photo of the place') })[k];
const ICON: Record<Kind, LucideIcon> = { daily: NotebookPen, ncr: Camera, receipt: PackageCheck, instruction: MessageSquareQuote };
const WEATHER = [['Açık', 'Sunny'], ['Parçalı bulutlu', 'Partly cloudy'], ['Kapalı', 'Overcast'], ['Yağmurlu', 'Rainy'], ['Karlı', 'Snowy'], ['Sisli', 'Foggy'], ['Fırtına', 'Storm']]; // first: stored value
const dayIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const num = (v: unknown) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };

/** The jobs that also work without a connection. What is saved waits on the phone and is sent when this screen is open and the connection is back. */
export default function Phone() {
  const [start, setStart] = useState<Start | null>(null);
  const [net, setNet] = useState<Net | 'try'>('try');
  const [list, setList] = useState<Entry[]>([]);
  const [view, setView] = useState<Kind | ''>('');
  const [said, setSaid] = useState('');
  const [fault, setFault] = useState(false);
  const [ready, setReady] = useState(false);
  const me = useRef<string | null>(null);

  const reload = useCallback(async () => { const all = await entries(); setList(all.filter((e) => !me.current || e.user === me.current)); return all; }, []);
  const sync = useCallback(async () => {
    try {
      const r = await fetch('/api/field', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (r.status === 401 || r.redirected) { await clearPhone(); setStart(null); setNet('signin'); return; }
      if (!r.ok) { setNet('off'); return; }
      const s: Start = await r.json();
      if (me.current && me.current !== s.me) await clearPhone(); // someone else signed in on this phone
      me.current = s.me; setStart(s); await kvSet('start', s); setNet('on');
      const n = await sendAll(s.me, reload); setNet(n);
      await reload();
    } catch { setNet('off'); } finally { setReady(true); }
  }, [reload]);

  useEffect(() => {
    const hash = () => { const h = location.hash.slice(1) as Kind; setView(KINDS.includes(h) ? h : ''); window.scrollTo(0, 0); };
    hash(); addEventListener('hashchange', hash);
    (async () => {
      try {
        const kept = await kvGet<Start>('start');
        if (kept) { me.current = kept.me; setStart(kept); setReady(true); }
        for (const e of await entries()) if (e.state === 'sent' && Date.now() - Date.parse(e.at) > 3 * 864e5) await drop(e.id);
        await reload();
      } catch { setFault(true); }
      navigator.storage?.persist?.();
      await sync();
      if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
      await Promise.allSettled([loadReader(), navigator.serviceWorker.register('/sw.js', { scope: '/' })]);
      const sw = (await navigator.serviceWorker.ready).active;
      sw?.postMessage({ type: 'keep-phone', urls: performance.getEntriesByType('resource').map((r) => r.name) });
    })();
    const wake = () => { if (document.visibilityState === 'visible') sync(); };
    addEventListener('online', wake); document.addEventListener('visibilitychange', wake);
    return () => { removeEventListener('hashchange', hash); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [reload, sync]);

  const waiting = list.filter((e) => e.state === 'waiting').length;
  useEffect(() => { if (!waiting || net === 'signin') return; const t = setInterval(sync, 20000); return () => clearInterval(t); }, [waiting, net, sync]);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 5000); return () => clearTimeout(t); }, [said]);

  const save = async (kind: Kind, title: string, f: Form) => {
    const e: Entry = { id: crypto.randomUUID(), user: me.current!, kind, title, data: f.data, photos: f.photos, at: new Date().toISOString(), state: 'waiting', photosSent: 0 };
    try { await put(e); await kvDel(`draft-${kind}`); } catch { setFault(true); return false; }
    setSaid(tx('Saved on the phone')); await reload(); location.hash = ''; sync();
    return true;
  };
  const change = async (e: Entry, how: 'retry' | 'append' | 'edit' | 'delete') => {
    if (how === 'edit') { await kvSet(`draft-${e.kind}`, { data: e.data, photos: e.photos }); await drop(e.id); await reload(); location.hash = e.kind; return; }
    if (how === 'delete') await drop(e.id);
    else await put({ ...e, state: 'waiting', error: undefined, code: undefined, data: how === 'append' ? { ...e.data, append: true } : e.data });
    await reload(); if (how !== 'delete') sync();
  };

  const can = KINDS.filter((k) => start?.can[k]);
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="side-rail bg-surface px-4 pb-3 text-ink" style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}>
        <div className="mx-auto flex min-h-[44px] max-w-xl items-center gap-2 sm:px-4">
          {view && start ? <a href="#" className="-ms-2 grid h-11 w-11 place-items-center rounded-lg" aria-label={tx('Back')}><ChevronLeft size={22} /></a> : null}
          <h1 className="flex-1 text-[19px] font-semibold">{view && start ? kindName(view) : tx('On site')}</h1>
          {!view && <a href="/app" className="flex min-h-[44px] items-center text-[13px] text-gold">{tx('Full app')}</a>}
        </div>
      </header>
      <NetBar net={net} waiting={waiting} />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 p-4" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
        {said && <p role="status" className="card p-3 text-[14px] font-medium text-ok">{said}</p>}
        {fault && <p role="alert" className="card p-3 text-[14px] text-danger">{tx('This browser cannot keep records on the phone (private window or full storage). Do not enter anything here; use the full app.')}</p>}
        {!start ? <p className="card p-5 text-[15px]">{net === 'signin' ? <>{tx('Sign in to continue.')} <a href="/?next=/phone" className="text-gold">{tx('Sign in')}</a></>
          : ready ? tx('Open this screen once with a connection. After that it also works without one.') : tx('Loading…')}</p>
          : view && start.can[view] ? <Fill key={view} kind={view} start={start} save={save} />
          : <>
              {!can.length && <p className="card p-5 text-[15px]">{tx('Your account has no permission to record on site. Ask your administrator.')}</p>}
              <nav className="grid gap-3">{can.map((k) => { const I = ICON[k]; return (
                <a key={k} href={`#${k}`} className="card flex min-h-[84px] items-center gap-4 p-4 !no-underline">
                  <I size={28} className="shrink-0 text-gold" aria-hidden="true" />
                  <span className="min-w-0 flex-1"><b className="block text-[17px] font-semibold">{kindName(k)}</b><span className="text-[13px] text-muted">{kindAbout(k)}</span></span>
                  <ChevronRight size={20} className="text-muted" aria-hidden="true" />
                </a>); })}</nav>
              {list.length > 0 && <Queue list={[...list].reverse()} change={change} />}
            </>}
      </main>
    </div>
  );
}

function NetBar({ net, waiting }: { net: Net | 'try'; waiting: number }) {
  if (net === 'try') return null;
  const text = net === 'signin' ? tx('Signed out. Records on the phone are sent after you sign in.')
    : net === 'off' ? (waiting ? tx('No connection. {n} records wait on the phone.', { n: waiting }) : tx('No connection. You can keep working.'))
    : waiting ? tx('Sending {n} records', { n: waiting }) : tx('Connected');
  return <div className={net === 'on' ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn'}><p role="status" className="mx-auto flex max-w-xl items-center gap-2 px-4 py-2.5 text-[14px] font-medium">{net !== 'on' && <CloudOff size={16} aria-hidden="true" />}{text}</p></div>;
}

function Queue({ list, change }: { list: Entry[]; change: (e: Entry, how: 'retry' | 'append' | 'edit' | 'delete') => void }) {
  const [sure, setSure] = useState('');
  const note = (n?: string) => (n === 'short' ? tx('A shortage record was opened.') : n === 'over' ? tx('An excess record was opened.') : n === 'crews_kept' ? tx('Crews that already had a timesheet that day were left as they are.') : '');
  return (
    <section>
      <h2 className="mb-2 text-[15px] font-semibold">{tx('Records on this phone')}</h2>
      <ul className="space-y-3">{list.map((e) => (
        <li key={e.id} className="card p-4">
          <p className="flex items-start justify-between gap-3"><span className="min-w-0"><b className="block truncate text-[15px] font-semibold">{e.title}</b>
            <span className="text-[13px] text-muted">{kindName(e.kind)}, {new Date(e.at).toLocaleString(uiLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span>
            <span className={`shrink-0 text-[13px] font-semibold ${e.state === 'sent' ? 'text-ok' : e.state === 'waiting' ? 'text-warn' : 'text-danger'}`}>{e.state === 'sent' ? tx('Sent to the office') : e.state === 'waiting' ? tx('Waiting to be sent') : tx('Not accepted')}</span></p>
          {e.state === 'refused' && <>
            <p className="mt-2 flex gap-2 text-[14px] text-danger"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{e.result ? tx('The record was sent, its photo was not: {e}', { e: e.error }) : e.error}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {e.code === 'PH001' && <button type="button" className="btn-gold" onClick={() => change(e, 'append')}>{tx('Add to that report')}</button>}
              {!e.result && <button type="button" className="btn-ghost" onClick={() => change(e, 'edit')}>{tx('Correct it')}</button>}
              <button type="button" className="btn-ghost" onClick={() => change(e, 'retry')}>{tx('Try again')}</button>
              <button type="button" className="btn-danger" onClick={() => (sure === e.id ? change(e, 'delete') : setSure(e.id))}>{sure === e.id ? tx('Yes, delete it') : tx('Delete')}</button>
            </div></>}
          {e.state === 'sent' && <p className="mt-2 text-[14px]">{[e.kind === 'ncr' ? tx('It is a draft: open it to assign someone.') : '', note(e.result?.note)].filter(Boolean).join(' ')} <a href={e.result!.link} className="inline-block py-1 text-gold">{e.result!.number ? tx('Open {n}', { n: e.result!.number }) : tx('Open the record')}</a></p>}
        </li>))}</ul>
    </section>
  );
}

/** One of the forms. What is typed is kept as it is typed, so a closed browser loses nothing. */
function Fill({ kind, start, save }: { kind: Kind; start: Start; save: (k: Kind, title: string, f: Form) => Promise<boolean> }) {
  const [form, setForm] = useState<Form | null>(null);
  const [miss, setMiss] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { (async () => {
    const d = await kvGet<Form>(`draft-${kind}`).catch(() => undefined), last = (await kvGet<Record<string, string>>('last').catch(() => undefined)) ?? {};
    const f = d ?? blank();
    const has = (rows: { id: string }[], id?: string) => (rows.some((r) => r.id === id) ? id : rows.length === 1 ? rows[0].id : undefined);
    if (kind === 'receipt') f.data.warehouse ??= has(start.warehouses, last.warehouse); else f.data.project ??= has(start.projects, last.project);
    if (kind === 'daily') f.data.date ??= dayIst();
    if (kind === 'ncr') f.data.severity ??= 'minor';
    setForm(f);
  })(); }, [kind, start]);
  const latest = useRef(form); latest.current = form;
  const saved = useRef(false);
  useEffect(() => { if (!form || saved.current) return; const t = setTimeout(() => { if (!saved.current) kvSet(`draft-${kind}`, latest.current).catch(() => {}); }, 300); return () => clearTimeout(t); }, [form, kind]);
  if (!form) return null;
  const d = form.data, set = (x: Record<string, any>) => { setMiss(''); setForm((f) => ({ ...f!, data: { ...f!.data, ...x } })); };
  const setPhotos = (f: (p: Blob[]) => Blob[]) => setForm((o) => ({ ...o!, photos: f(o!.photos) }));

  const check = (): [string, string] => { // [what is missing, title]
    if (kind === 'daily') {
      const p = start.projects.find((x) => x.id === d.project);
      return [!p ? tx('Choose the site.') : !String(d.text ?? '').trim() ? tx('Write the work of the day.') : '', p?.name ?? ''];
    }
    if (kind === 'instruction') return [!d.project ? tx('Choose the site.') : !String(d.who ?? '').trim() ? tx('Write who gave the instruction.') : !String(d.text ?? '').trim() ? tx('Write what was asked.') : '', String(d.text ?? '').split('\n')[0]];
    if (kind === 'ncr') return [!d.location && !(d.project && String(d.place ?? '').trim()) ? tx('Choose the location or type it.') : !String(d.text ?? '').trim() ? tx('Write what is wrong.') : '', String(d.text ?? '').split('\n')[0]];
    return [!d.item ? tx('Choose the material.') : !d.warehouse ? tx('Choose the warehouse.') : !num(d.count) && !num(d.expected) ? tx('Enter the quantity that arrived.') : '', d.name ?? ''];
  };
  const submit = async () => {
    const [m, title] = check();
    if (m) return setMiss(m);
    setBusy(true); saved.current = true;
    const last = (await kvGet<Record<string, string>>('last').catch(() => undefined)) ?? {};
    await kvSet('last', { ...last, ...(d.project ? { project: d.project } : {}), ...(d.warehouse ? { warehouse: d.warehouse } : {}) }).catch(() => {});
    const data = kind === 'receipt' ? { ...d, count: num(d.count), expected: num(d.expected) } : kind === 'daily' ? { ...d, stopped: num(d.stopped), hours: num(d.hours) || 8, crews: (d.crews ?? []).map((c: any) => ({ ...c, n: Math.round(num(c.n)) })) } : d;
    if (!(await save(kind, title, { ...form, data }))) { saved.current = false; setBusy(false); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!busy) submit(); }} className="space-y-4">
      {kind === 'daily' ? <Daily d={d} set={set} start={start} /> : kind === 'ncr' ? <Defect d={d} set={set} start={start} /> : kind === 'instruction' ? <Told d={d} set={set} start={start} /> : <Receipt d={d} set={set} start={start} />}
      {kind !== 'daily' && <Photos list={form.photos} set={setPhotos} label={photoName(kind)} />}
      {miss && <p role="alert" className="text-[14px] font-medium text-danger">{miss}</p>}
      <button className="btn-gold min-h-[52px] w-full text-[16px]" disabled={busy}>{tx('Save')}</button>
    </form>
  );
}

type Part = { d: Record<string, any>; set: (x: Record<string, any>) => void; start: Start };
const F = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block text-[13px] font-medium">{label}<span className="mt-1.5 block">{children}</span></label>;
const INPUT = 'input w-full !min-h-[48px] !text-[16px]';
function Choose({ label, value, rows, onChange }: { label: string; value?: string; rows: { id: string; name: string }[]; onChange: (v: string) => void }) {
  return <F label={label}><select value={value ?? ''} onChange={(e) => onChange(e.target.value)} className={INPUT}><option value="" disabled>{tx('Choose')}</option>{rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></F>;
}
function Chips({ label, value, rows, onChange }: { label: string; value?: string; rows: [string, string][]; onChange: (v: string) => void }) {
  return <fieldset><legend className="mb-1.5 text-[13px] font-medium">{label}</legend><div className="flex flex-wrap gap-2">{rows.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={value === k ? 'btn-gold min-h-[44px]' : 'btn-ghost relief-sm min-h-[44px]'}>{l}</button>)}</div></fieldset>;
}
function Step({ name, value, onChange, big }: { name: string; value: unknown; onChange: (v: string) => void; big?: boolean }) {
  const b = 'btn-ghost relief-sm !h-12 !w-12 !px-0 text-[22px]', by = (n: number) => onChange(String(Math.max(0, num(value) + n)));
  return (
    <span className="flex items-center gap-2">
      <button type="button" className={b} onClick={() => by(-1)} aria-label={tx('{v0}: one less', { v0: name })}>−</button>
      <input inputMode="decimal" value={String(value ?? '')} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} onFocus={(e) => e.target.select()} aria-label={name} placeholder="0" className={`input !min-h-[48px] text-center font-semibold tabular-nums ${big ? '!w-32 !text-[26px]' : '!w-20 !text-[18px]'}`} />
      <button type="button" className={b} onClick={() => by(1)} aria-label={tx('{v0}: one more', { v0: name })}>+</button>
    </span>
  );
}

function Daily({ d, set, start }: Part) {
  const crews: { crew: string; trade: string | null; n: number | string }[] = d.crews ?? [];
  const project = d.project as string | undefined, forP = d.crewsOf as string | undefined;
  useEffect(() => { if (project && forP !== project) set({ crewsOf: project, crews: start.can.crews ? start.crews.filter((c) => c.p === project).map(({ crew, trade, n }) => ({ crew, trade, n })) : [] }); });
  return (
    <>
      <Choose label={tx('Which site?')} value={project} rows={start.projects} onChange={(v) => set({ project: v })} />
      <F label={tx('Day')}><input type="date" max={dayIst()} value={d.date ?? ''} onChange={(e) => set({ date: e.target.value || dayIst() })} className={INPUT} /></F>
      <Chips label={tx('Weather')} value={d.weather} rows={WEATHER.map(([k, en]) => [k, tx(en)])} onChange={(v) => set({ weather: v })} />
      {crews.length > 0 && <section className="space-y-2">
        <h2 className="text-[13px] font-medium">{tx('Crews')} <span className="font-normal text-muted">{tx('(numbers of the last timesheet, correct them)')}</span></h2>
        {crews.map((c, i) => <div key={c.crew} className="card flex items-center justify-between gap-2 px-4 py-2.5"><b className="min-w-0 text-[15px] font-semibold">{c.crew}</b><Step name={c.crew} value={c.n} onChange={(v) => set({ crews: crews.map((x, j) => (j === i ? { ...x, n: v } : x)) })} /></div>)}
        <F label={tx('Working hours per person')}><input inputMode="decimal" value={d.hours ?? '8'} onChange={(e) => set({ hours: e.target.value })} className={INPUT} /></F>
      </section>}
      <F label={tx('Work of the day')}><textarea rows={4} value={d.text ?? ''} onChange={(e) => set({ text: e.target.value })} className={INPUT} placeholder={tx('e.g. Block B, floor 3 slab concrete poured')} /></F>
      <F label={tx('Hours the work stood still')}><input inputMode="decimal" value={d.stopped ?? ''} onChange={(e) => set({ stopped: e.target.value })} placeholder="0" className={INPUT} /></F>
    </>
  );
}

function Defect({ d, set, start }: Part) {
  const [scan, setScan] = useState(false), [q, setQ] = useState(''), [say, setSay] = useState('');
  const hits = useMemo(() => search(q, start.places, (l) => `${l.code} ${l.name}`), [q, start.places]);
  const site = (id: string) => start.projects.find((p) => p.id === id)?.name ?? '';
  const cur = start.places.find((l) => l.id === d.location);
  const pick = (l: PhonePlace) => { set({ location: l.id, project: l.p, place: undefined }); setScan(false); setQ(''); setSay(''); };
  return (
    <>
      {cur ? <div className="card flex items-center justify-between gap-3 p-4"><span><b className="block text-[16px] font-semibold">{cur.name}</b><span className="text-[13px] text-muted">{cur.code}, {site(cur.p)}</span></span><button type="button" className="btn-ghost" onClick={() => set({ location: undefined })}>{tx('Choose again')}</button></div>
        : <section className="space-y-3">
            {scan ? <><CodeScanner key={say} onCode={(raw) => { const l = findPlace(raw, start.places); if (l) pick(l); else setSay(tx('This label is not a known location: {v0}', { v0: raw.slice(0, 40) })); }} /><button type="button" className="btn-ghost w-full" onClick={() => setScan(false)}>{tx('Close the camera')}</button></>
              : <button type="button" className="btn-ghost relief-sm min-h-[52px] w-full" onClick={() => { setSay(''); setScan(true); }}><ScanLine size={20} aria-hidden="true" />{tx('Read the location label')}</button>}
            {say && <p role="status" className="text-[14px] text-warn">{say}</p>}
            <F label={tx('or search the location')}><input value={q} onChange={(e) => setQ(e.target.value)} className={INPUT} placeholder={tx('Block, floor, room or code')} /></F>
            {hits.length > 0 && <ul className="card divide-y divide-border">{hits.map((l) => <li key={l.id}><button type="button" className="w-full px-4 py-3 text-start text-[15px]" onClick={() => pick(l)}><b className="font-semibold">{l.name}</b><span className="block text-[13px] text-muted">{l.code}, {site(l.p)}</span></button></li>)}</ul>}
            <details className="card p-4"><summary className="cursor-pointer text-[14px] font-medium">{tx('Not in the list? Type it')}</summary><div className="mt-3 space-y-3"><Choose label={tx('Which site?')} value={d.project} rows={start.projects} onChange={(v) => set({ project: v })} /><F label={tx('Site location')}><input value={d.place ?? ''} onChange={(e) => set({ place: e.target.value })} className={INPUT} /></F></div></details>
          </section>}
      <F label={tx('What is wrong?')}><textarea rows={3} value={d.text ?? ''} onChange={(e) => set({ text: e.target.value })} className={INPUT} placeholder={tx('e.g. Concrete cover missing on the column, rebar visible')} /></F>
      <Chips label={tx('Severity')} value={d.severity} rows={[['minor', tx('Minor')], ['major', tx('Major')], ['critical', tx('Critical')]]} onChange={(v) => set({ severity: v })} />
    </>
  );
}

function Receipt({ d, set, start }: Part) {
  const [scan, setScan] = useState(false), [q, setQ] = useState(''), [say, setSay] = useState(''), [found, setFound] = useState<PhoneItem[]>([]);
  const hits = useMemo(() => (q ? search(q, start.items, (i) => `${i.name} ${i.po} ${i.no} ${i.codes.join(' ')}`) : found), [q, found, start.items]);
  const pick = (i: PhoneItem) => { set({ item: i.id, name: i.name, unit: i.unit, po: i.po, open: i.open, expected: String(i.open), count: String(i.open) }); setScan(false); setQ(''); setFound([]); setSay(''); };
  const read = (raw: string) => {
    const r = findItems(raw, start.items);
    if (r.length === 1) return pick(r[0]);
    setScan(false); setFound(r);
    setSay(r.length ? tx('This code is on {n} open orders. Choose one.', { n: r.length }) : tx('No open order for the code {v0}. Search by name.', { v0: raw.slice(0, 40) }));
  };
  const count = num(d.count), exp = num(d.expected), unit = d.unit ?? '', over = Math.max(0, count - num(d.open)), short = Math.max(0, exp - count);
  return (
    <>
      {d.item ? <div className="card flex items-center justify-between gap-3 p-4"><span className="min-w-0"><b className="block text-[16px] font-semibold">{d.name}</b><span className="text-[13px] text-muted">{tx('{v0}, still open {v1} {v2}', { v0: d.po, v1: fmtNum(num(d.open)), v2: unit })}</span></span><button type="button" className="btn-ghost" onClick={() => set({ item: undefined })}>{tx('Choose again')}</button></div>
        : <section className="space-y-3">
            {scan ? <><CodeScanner onCode={read} /><button type="button" className="btn-ghost w-full" onClick={() => setScan(false)}>{tx('Close the camera')}</button></>
              : <button type="button" className="btn-ghost relief-sm min-h-[52px] w-full" onClick={() => { setSay(''); setFound([]); setScan(true); }}><ScanLine size={20} aria-hidden="true" />{tx('Read the barcode')}</button>}
            {say && <p role="status" className="text-[14px] text-warn">{say}</p>}
            <F label={tx('or search the material')}><input value={q} onChange={(e) => setQ(e.target.value)} className={INPUT} placeholder={tx('Name, order or material number')} /></F>
            {hits.length > 0 && <ul className="card divide-y divide-border">{hits.map((i) => <li key={i.id}><button type="button" className="w-full px-4 py-3 text-start text-[15px]" onClick={() => pick(i)}><b className="font-semibold">{i.name}</b><span className="block text-[13px] text-muted">{tx('{v0}, still open {v1} {v2}', { v0: i.po, v1: fmtNum(i.open), v2: i.unit ?? '' })}</span></button></li>)}</ul>}
          </section>}
      {d.item && <>
        <div className="card space-y-3 p-4 text-center"><p className="text-[14px] font-medium">{tx('Arrived')} {unit && `(${unit})`}</p><div className="flex justify-center"><Step big name={tx('Arrived')} value={d.count} onChange={(v) => set({ count: v })} /></div>
          <p role="status" className={`text-[14px] font-medium ${over || short ? 'text-warn' : 'text-ok'}`}>
            {over ? tx('{v0} {v1} more than the order. An excess record is opened.', { v0: fmtNum(over), v1: unit }) : short ? tx('{v0} {v1} missing. A shortage record is opened.', { v0: fmtNum(short), v1: unit }) : tx('Arrived in full')}</p></div>
        <F label={tx('Quantity on the delivery note')}><input inputMode="decimal" value={d.expected ?? ''} onChange={(e) => set({ expected: e.target.value })} className={INPUT} /></F>
      </>}
      <Choose label={tx('Warehouse')} value={d.warehouse} rows={start.warehouses} onChange={(v) => set({ warehouse: v })} />
      <div className="grid grid-cols-2 gap-3"><F label={tx('Delivery note no.')}><input value={d.note ?? ''} onChange={(e) => set({ note: e.target.value })} className={INPUT} /></F><F label={tx('Truck plate')}><input value={d.truck ?? ''} onChange={(e) => set({ truck: e.target.value })} className={INPUT} autoCapitalize="characters" /></F></div>
    </>
  );
}

/** An instruction given by word of mouth: who, what, and whether it costs something. The office puts it in writing. */
function Told({ d, set, start }: Part) {
  const Yes = ({ k, label }: { k: string; label: string }) => <button type="button" aria-pressed={!!d[k]} onClick={() => set({ [k]: !d[k] })} className={d[k] ? 'btn-gold min-h-[44px]' : 'btn-ghost relief-sm min-h-[44px]'}>{label}</button>;
  return (
    <>
      <Choose label={tx('Which site?')} value={d.project} rows={start.projects} onChange={(v) => set({ project: v })} />
      <F label={tx('Who gave it? (name and duty)')}><input value={d.who ?? ''} onChange={(e) => set({ who: e.target.value })} className={INPUT} /></F>
      <Chips label={tx('From which side')} value={d.side ?? 'consultant'} rows={[['client', tx('Client')], ['consultant', tx('Consultant')], ['other', tx('Other')]]} onChange={(v) => set({ side: v })} />
      <F label={tx('What was asked, in their words')}><textarea rows={4} value={d.text ?? ''} onChange={(e) => set({ text: e.target.value })} className={INPUT} placeholder={tx('e.g. Move the partition on axis C two metres')} /></F>
      <F label={tx('Site location')}><input value={d.place ?? ''} onChange={(e) => set({ place: e.target.value })} className={INPUT} /></F>
      <fieldset><legend className="mb-1.5 text-[13px] font-medium">{tx('What does it cost us?')}</legend><div className="flex flex-wrap gap-2"><Yes k="cost" label={tx('It costs money')} /><Yes k="time" label={tx('It costs time')} /></div></fieldset>
    </>
  );
}

function Photos({ list, set, label }: { list: Blob[]; set: (f: (p: Blob[]) => Blob[]) => void; label: string }) {
  const [urls, setUrls] = useState<string[]>([]), [bad, setBad] = useState(false);
  useEffect(() => { const u = list.map((b) => URL.createObjectURL(b)); setUrls(u); return () => u.forEach((x) => URL.revokeObjectURL(x)); }, [list]);
  const add = async (files: FileList | null) => {
    setBad(false);
    for (const f of Array.from(files ?? [])) { try { const b = await shrink(f); set((p) => [...p, b].slice(0, 6)); } catch { setBad(true); } }
  };
  return (
    <section className="space-y-2">
      {urls.length > 0 && <ul className="grid grid-cols-3 gap-2">{urls.map((u, i) => <li key={u} className="relative"><img src={u} alt={tx('Photo {n}', { n: i + 1 })} className="aspect-square w-full rounded-lg object-cover" />
        <button type="button" aria-label={tx('Remove photo {n}', { n: i + 1 })} onClick={() => set((p) => p.filter((_, j) => j !== i))} className="absolute end-1 top-1 grid h-10 w-10 place-items-center rounded-full bg-black/70 text-white"><Trash2 size={16} /></button></li>)}</ul>}
      {list.length < 6 && <label className="btn-ghost relief-sm min-h-[52px] w-full cursor-pointer focus-within:outline focus-within:outline-2"><Camera size={20} aria-hidden="true" />{label}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>}
      {bad && <p role="alert" className="text-[14px] text-danger">{tx('This photo could not be read. Take it again.')}</p>}
    </section>
  );
}
