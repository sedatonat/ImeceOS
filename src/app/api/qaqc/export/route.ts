import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { csvResponse } from '@/lib/csv';

/** QA/QC CSV: kind=inspections | punch | tests | instruments (ayraç ";", Excel TR). */
export async function GET(req: NextRequest) {
  const s = createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse('Giriş gerekli', { status: 401 });
  const kind = req.nextUrl.searchParams.get('kind') ?? 'inspections';
  if (kind === 'punch') {
    const { data } = await s.from('qc_punch').select('number, category, title, discipline, location_text, status, due_date, closed_at, root_cause, cost_est, currency, backcharge, projects(job_no), vendors:vendor_id(name)').order('number');
    return csvResponse([['No', 'Kategori', 'Başlık', 'Disiplin', 'Lokasyon', 'Durum', 'Termin', 'Kapanış', 'Kök neden', 'Maliyet', 'PB', 'Back-charge', 'Proje', 'Firma'],
      ...(data ?? []).map((p: any) => [p.number, p.category, p.title, p.discipline, p.location_text, p.status, p.due_date, p.closed_at?.slice(0, 10), p.root_cause, p.cost_est, p.currency, p.backcharge ? 'E' : '', p.projects?.job_no, p.vendors?.name])], 'punch');
  }
  if (kind === 'tests') {
    const { data } = await s.from('qc_tests').select('number, test_type, title, sample_ref, sampled_on, due_on, tested_on, spec_min, spec_max, unit, result_value, result, report_no, location_text, projects(job_no)').order('number');
    return csvResponse([['No', 'Tür', 'Başlık', 'Numune', 'Alındı', 'Sonuç günü', 'Test tarihi', 'Alt sınır', 'Üst sınır', 'Birim', 'Değer', 'Sonuç', 'Rapor', 'Lokasyon', 'Proje'],
      ...(data ?? []).map((t: any) => [t.number, t.test_type, t.title, t.sample_ref, t.sampled_on, t.due_on, t.tested_on, t.spec_min, t.spec_max, t.unit, t.result_value, t.result, t.report_no, t.location_text, t.projects?.job_no])], 'testler');
  }
  if (kind === 'instruments') {
    const { data } = await s.from('qc_instrument_status').select('code, name, kind, make, model, serial_no, holder, interval_months, last_cal, cal_due, cert_no, cal_state, status').order('code');
    return csvResponse([['Kod', 'Cihaz', 'Tür', 'Marka', 'Model', 'Seri', 'Zimmet', 'Aralık ay', 'Son kal.', 'Sonraki', 'Sertifika', 'Kal. durumu', 'Durum'],
      ...(data ?? []).map((i: any) => [i.code, i.name, i.kind, i.make, i.model, i.serial_no, i.holder, i.interval_months, i.last_cal, i.cal_due, i.cert_no, i.cal_state, i.status])], 'kalibrasyon');
  }
  const { data } = await s.from('qc_inspections').select('number, kind, title, discipline, location_text, wps_code, status, result, attempt, planned_at, inspected_at, short_notice, items_total, items_failed, inspector_name, consultant_name, hold_override, projects(job_no), vendors:vendor_id(name)').order('number');
  return csvResponse([['No', 'Tür', 'Başlık', 'Disiplin', 'Lokasyon', 'WPS', 'Durum', 'Sonuç', 'Deneme', 'Planlanan', 'Muayene', 'Kısa bildirim', 'Madde', 'Uygunsuz', 'QC', 'Müşavir', 'H aşımı', 'Proje', 'Firma'],
    ...(data ?? []).map((i: any) => [i.number, i.kind, i.title, i.discipline, i.location_text, i.wps_code, i.status, i.result, i.attempt, i.planned_at?.slice(0, 16), i.inspected_at?.slice(0, 16), i.short_notice ? 'E' : '', i.items_total, i.items_failed, i.inspector_name, i.consultant_name, i.hold_override, i.projects?.job_no, i.vendors?.name])], 'muayeneler');
}
