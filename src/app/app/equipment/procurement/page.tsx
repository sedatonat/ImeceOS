import Link from 'next/link';
import { PageHead } from '@/components/Shell';
import { requireActive } from '@/lib/session';
import { MR_STATUS, PO_STATUS } from '@/lib/grids';
import { tx } from '@/lib/tx';
import { fmtDay } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function EquipmentProcurement() {
  const { supabase } = await requireActive();
  const [{ data: mt }, { data: pt }] = await Promise.all([
    supabase.from('mr_types').select('mr_type').eq('has_equipment_link', true).eq('is_deleted', false),
    supabase.from('po_types').select('po_type').eq('has_equipment_link', true).eq('is_deleted', false),
  ]);
  const mrTypes = (mt ?? []).map((x) => x.mr_type), poTypes = (pt ?? []).map((x) => x.po_type);
  const [{ data: mr }, { data: po }] = await Promise.all([
    mrTypes.length ? supabase.from('mr').select('id, number, title, status, mr_type, created_at').in('mr_type', mrTypes).order('created_at', { ascending: false }).limit(200) : Promise.resolve({ data: [] as any[] }),
    poTypes.length ? supabase.from('po').select('id, number, title, status, po_type, created_at').in('po_type', poTypes).order('created_at', { ascending: false }).limit(200) : Promise.resolve({ data: [] as any[] }),
  ]);
  const rows = [
    ...(mr ?? []).map((r: any) => ({ ...r, kind: 'MR', type: r.mr_type, href: `/app/requisitions/${r.id}`, st: MR_STATUS.find(([k]) => k === r.status)?.[1] })),
    ...(po ?? []).map((r: any) => ({ ...r, kind: 'PO', type: r.po_type, href: `/app/orders/${r.id}`, st: PO_STATUS.find(([k]) => k === r.status)?.[1] })),
  ];
  return (
    <div>
      <PageHead title={tx('Requisitions and orders')} kicker={tx('Equipment')} />
      <div className="space-y-3 p-4 sm:p-6">
        <p className="text-[13px] text-muted">{tx('Requisitions and orders of the types linked to equipment tracking (Master data: MR types, PO types).')}</p>
        <section className="card overflow-x-auto p-4">
          {rows.length ? (
            <table className="tbl"><thead><tr><th>{tx('No.')}</th><th>{tx('Type')}</th><th>{tx('Title')}</th><th>{tx('Status')}</th><th>{tx('Opened')}</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.kind + r.id}><td><Link className="text-gold" href={r.href}>{r.number}</Link></td><td>{r.kind} · {r.type}</td><td>{r.title}</td><td>{r.st ?? r.status}</td><td className="whitespace-nowrap">{fmtDay(r.created_at)}</td></tr>)}</tbody></table>
          ) : <p className="text-[13px] text-muted">{tx('No record of a linked type yet.')}</p>}
        </section>
      </div>
    </div>
  );
}
