import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { PageHead } from '@/components/Shell';
import { Bar, Empty, Pill, Section, StatusTabs } from '@/components/ui';
import { requireActive } from '@/lib/session';
import { fmtDate, fmtNum } from '@/lib/format';

/** Takip (expediting) panosu: onaylı ama tam teslim alınmamış siparişler; ROS riski, son görüşme, sonraki takip, VDR gecikmesi. */
export default async function Takip({ searchParams }: { searchParams: { risk?: string } }) {
  const { supabase } = await requireActive();
  const [{ data: pos }, { data: lines }, { data: logs }, { data: vdr }] = await Promise.all([
    supabase.from('v_po').select('id, number, title, vendor_name, status, gross_total, currency').eq('status', 'approved').order('number'),
    supabase.from('v_po_lines').select('po_id, qty, received_qty, ros_date, deleted').eq('deleted', false).eq('po_status', 'approved'),
    supabase.from('expediting_log').select('po_id, created_at, risk, next_action_date, body').order('created_at', { ascending: false }),
    supabase.from('vdr_items').select('po_id, due_date, submitted_date, review_code'),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const rows = (pos ?? []).map((p) => {
    const ls = (lines ?? []).filter((l) => l.po_id === p.id);
    const ord = ls.reduce((a, l) => a + Number(l.qty), 0), rec = ls.reduce((a, l) => a + Math.min(Number(l.received_qty), Number(l.qty)), 0);
    const ros = ls.map((l) => l.ros_date).filter(Boolean).sort()[0];
    const last = (logs ?? []).find((l) => l.po_id === p.id);
    const v = (vdr ?? []).filter((x) => x.po_id === p.id);
    const vLate = v.filter((x) => !x.submitted_date && x.due_date && x.due_date < today).length;
    const pct = ord ? rec / ord : 0;
    const rosLate = ros && ros < today && pct < 1;
    const risk = rosLate || last?.risk === 'high' ? 'high' : last?.risk === 'medium' || vLate ? 'medium' : 'low';
    return { ...p, pct, ros, last, vLate, vTotal: v.length, risk, due: last?.next_action_date && last.next_action_date <= today };
  }).filter((r) => r.pct < 1);
  const all = rows;
  const shown = all.filter((r) => !searchParams.risk || r.risk === searchParams.risk).sort((a, b) => ({ high: 0, medium: 1, low: 2 } as any)[a.risk] - ({ high: 0, medium: 1, low: 2 } as any)[b.risk] || String(a.ros ?? '9').localeCompare(String(b.ros ?? '9')));
  const dd = (d?: string | null) => (d ? Math.round((new Date(d).getTime() - new Date(today).getTime()) / 864e5) : null);
  const W0 = -30, W1 = 90, xp = (n: number) => `${((Math.max(W0, Math.min(W1, n)) - W0) / (W1 - W0)) * 100}%`;
  const T = { high: 'danger', medium: 'warn', low: 'ok' } as const;
  const RL = { high: 'Yüksek', medium: 'Orta', low: 'Düşük' } as const;
  return (
    <div>
      <PageHead title="Takip (expediting)" kicker="Onaylı ve tam teslim alınmamış siparişler · ROS riski · tedarikçi görüşmeleri · VDR">
        <Link href="/app/takip/takvim" className="btn-ghost">Satın alma takvimi</Link>
        <Link href="/app/lojistik" className="btn-ghost">Araç takibi</Link>
      </PageHead>
      <div className="space-y-4 p-4 sm:p-6">
        <StatusTabs cur={searchParams.risk ?? ''} href={(k) => (k ? `?risk=${k}` : '?')}
          tabs={[{ k: '', l: 'Tümü', n: all.length }, ...(['high', 'medium', 'low'] as const).map((k) => ({ k, l: `${RL[k]} risk`, n: all.filter((r) => r.risk === k).length, tone: T[k] }))]} />

        <Section title="ROS zaman çizelgesi" sub="Her nokta bir siparişin en erken sahada-gerekli (ROS) tarihi · 30 gün geri, 90 gün ileri" pad={false}>
          <div className="px-4 py-3">
            <div className="relative ms-[180px] h-5 text-[10px] text-muted">{[-30, 0, 30, 60, 90].map((d) => <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: xp(d) }}>{d === 0 ? 'Bugün' : `${d > 0 ? '+' : ''}${d} g`}</span>)}</div>
            <div className="space-y-1.5">{shown.slice(0, 14).map((r) => { const d = dd(r.ros); return (
              <Link key={r.id} href={`/app/siparisler/${r.id}?sekme=takip`} className="group flex items-center gap-3">
                <span className="w-[168px] shrink-0 truncate text-[12px]"><span className="code text-gold group-hover:underline">{r.number}</span> <span className="text-muted">{r.vendor_name}</span></span>
                <span className="relative h-6 flex-1 rounded bg-surface-2/50">
                  <span className="absolute inset-y-0 w-px bg-ink/60" style={{ left: xp(0) }} />
                  {d !== null && <span className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface ${r.risk === 'high' ? 'bg-danger' : r.risk === 'medium' ? 'bg-warn' : 'bg-ok'}`} style={{ left: xp(d) }} title={`ROS ${fmtDate(r.ros)} · ${d < 0 ? `${-d} gün geçti` : `${d} gün kaldı`}`} />}
                  <span className="absolute inset-y-1 start-0 rounded-s bg-gold/25" style={{ width: `${r.pct * 100 * 0.25}%` }} title={`%${Math.round(r.pct * 100)} teslim`} />
                </span>
              </Link>); })}
              {!shown.length && <Empty compact icon={CheckCircle2} title="Takipte sipariş yok" />}
            </div>
          </div>
        </Section>

        <div className="card overflow-hidden"><div className="overflow-x-auto">
          <table className="tbl min-w-full"><thead><tr><th>PO · tedarikçi</th><th>Teslim</th><th>ROS</th><th>VDR geciken</th><th>Son görüşme</th><th>Sonraki takip</th><th>Risk</th></tr></thead>
            <tbody>{shown.map((r) => { const d = dd(r.ros); return (
              <tr key={r.id}>
                <td><Link href={`/app/siparisler/${r.id}?sekme=takip`} className="code font-medium text-gold hover:underline">{r.number}</Link><span className="block max-w-[260px] truncate text-[12px] text-muted">{r.vendor_name} · {r.title}</span></td>
                <td className="min-w-[120px]"><Bar value={r.pct * 100} tone={r.pct > 0.8 ? 'ok' : 'gold'} h={5} /><span className="mt-1 block text-[11px] text-muted tabular-nums">%{fmtNum(r.pct * 100, 0)}</span></td>
                <td className="whitespace-nowrap">{fmtDate(r.ros)}{d !== null && <span className={`block text-[11px] ${d < 0 ? 'font-semibold text-danger' : d < 14 ? 'text-warn' : 'text-muted'}`}>{d < 0 ? `${-d} gün geçti` : `${d} gün kaldı`}</span>}</td>
                <td>{r.vLate ? <Pill tone="danger">{r.vLate}/{r.vTotal}</Pill> : r.vTotal ? <span className="text-[12px] text-muted">0/{r.vTotal}</span> : '—'}</td>
                <td className="max-w-xs text-[12px]" title={r.last?.body}>{r.last ? <><span className="block text-muted">{fmtDate(r.last.created_at)}</span><span className="block truncate">{r.last.body}</span></> : <Pill tone="warn" dot={false}>Görüşme yok</Pill>}</td>
                <td className={`whitespace-nowrap ${r.due ? 'font-semibold text-warn' : ''}`}>{fmtDate(r.last?.next_action_date)}</td>
                <td><Pill tone={T[r.risk as keyof typeof T]}>{RL[r.risk as keyof typeof RL]}</Pill></td></tr>); })}</tbody></table>
          {!shown.length && <Empty title="Takipte sipariş yok" text="Onaylı ve tam teslim alınmamış sipariş bulunmuyor." />}
        </div></div>
      </div>
    </div>
  );
}
