'use server';
import { revalidatePath } from 'next/cache';
import { requireActive } from '@/lib/session';
import { fail } from '@/lib/fail';
import { str, num } from '@/lib/form';

export async function addExpLog(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('expediting_log').insert({ po_id: str(f, 'po_id'), kind: str(f, 'kind') ?? 'note', body: str(f, 'body'), next_action_date: str(f, 'next_action_date'), risk: str(f, 'risk') });
  if (error) fail(error.message);
  revalidatePath(`/app/orders/${str(f, 'po_id')}`); revalidatePath('/app/expediting');
}
export async function addVdr(f: FormData) {
  const { supabase } = await requireActive();
  const po_id = str(f, 'po_id');
  const set = str(f, 'set');
  const SETS: Record<string, [string, string][]> = {
    equipment: [['DS', 'Veri sayfası (datasheet)'], ['GA', 'Genel yerleşim çizimi'], ['ITP', 'Muayene ve test planı'], ['CAL', 'Hesap raporu'], ['MAN', 'Montaj ve işletme kılavuzu'], ['CERT', 'Malzeme sertifikaları'], ['FAT', 'Fabrika kabul test raporu'], ['SP', 'Yedek parça listesi']],
    material: [['TDS', 'Teknik föy'], ['CERT', 'Uygunluk / malzeme sertifikası'], ['SDS', 'Güvenlik bilgi formu'], ['TEST', 'Test raporu']],
    service: [['MS', 'Yöntem açıklaması (method statement)'], ['RA', 'Risk değerlendirmesi'], ['PROG', 'İş programı'], ['QP', 'Kalite planı']],
  };
  const rows = set && SETS[set] ? SETS[set].map(([code, title]) => ({ po_id, code, title, due_date: str(f, 'due_date') })) : [{ po_id, code: str(f, 'code'), title: str(f, 'title'), due_date: str(f, 'due_date') }];
  const { error } = await supabase.from('vdr_items').insert(rows);
  if (error) fail(error.message);
  revalidatePath(`/app/orders/${po_id}`);
}
export async function updateVdr(f: FormData) {
  const { supabase } = await requireActive();
  const code = str(f, 'review_code');
  const status = code === 'A' || code === 'B' ? 'approved' : code === 'C' ? 'resubmit' : str(f, 'submitted_date') ? 'submitted' : 'expected';
  const { error } = await supabase.from('vdr_items').update({ submitted_date: str(f, 'submitted_date'), rev: str(f, 'rev'), review_code: code, status, notes: str(f, 'notes') }).eq('id', str(f, 'id')!);
  if (error) fail(error.message);
  revalidatePath(`/app/orders/${str(f, 'po_id')}`);
}
export async function saveSchedule(f: FormData) {
  const { supabase } = await requireActive();
  const { error } = await supabase.from('proc_schedule').insert({ project_id: str(f, 'project_id'), package_code: str(f, 'package_code')!.toUpperCase(), title: str(f, 'title'), wps_code: str(f, 'wps_code'), criticality: str(f, 'criticality') ?? 'normal', mr_id: str(f, 'mr_id'), po_id: str(f, 'po_id'), supply_risk: num(f, 'supply_risk'), profit_impact: num(f, 'profit_impact'), lead_weeks: num(f, 'lead_weeks') });
  if (error) fail(error.message);
  revalidatePath('/app/expediting/calendar');
}
export async function saveStages(f: FormData) {
  const { supabase } = await requireActive();
  const id = str(f, 'schedule_id')!;
  const rows = Array.from({ length: 11 }, (_, i) => i + 1).map((s) => ({ schedule_id: id, stage: s, baseline: str(f, `b${s}`), forecast: str(f, `f${s}`), actual: str(f, `a${s}`) }));
  const { error } = await supabase.from('proc_schedule_stages').upsert(rows, { onConflict: 'schedule_id,stage' });
  if (error) fail(error.message);
  await supabase.from('proc_schedule').update({ mr_id: str(f, 'mr_id'), po_id: str(f, 'po_id'), supply_risk: num(f, 'supply_risk'), profit_impact: num(f, 'profit_impact'), lead_weeks: num(f, 'lead_weeks'), criticality: str(f, 'criticality') ?? 'normal' }).eq('id', id);
  revalidatePath('/app/expediting/calendar');
}
