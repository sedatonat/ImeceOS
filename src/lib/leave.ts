/**
 * Yıllık ücretli izin (İş Kanunu 4857 md. 53). Asıl hesap veritabanında (`hr_leave_entitlement`, `hr_leave_balance`);
 * bu dosya ekrandaki açıklama ve ön izleme içindir.
 * Kıdem 1–5 yıl (5 dahil) 14 gün · 5'ten fazla 15'ten az 20 gün · 15 yıl ve üstü 26 gün.
 * 18 yaş ve altı ile 50 yaş ve üstüne en az 20 gün. Hak, işe giriş yıl dönümünde doğar; kullanılmayan gün devreder.
 */
export function entitlement(years: number, age?: number | null): number {
  if (!years || years < 1) return 0;
  const bySeniority = years <= 5 ? 14 : years < 15 ? 20 : 26;
  return Math.max(bySeniority, age != null && (age <= 18 || age >= 50) ? 20 : 0);
}

export const LEAVE_KIND: Record<string, string> = { annual: 'Yıllık', sick: 'Hastalık', unpaid: 'Ücretsiz', excuse: 'Mazeret', other: 'Diğer' };
export const LEAVE_STATUS: Record<string, string> = { pending: 'Bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi', cancelled: 'İptal' };

export type Balance = { employee_id: string; service_years: number; earned: number; used: number; pending: number; remaining: number; next_accrual_on: string; next_accrual_days: number };

export const LEGAL_NOTE = 'Yasal hak: 1–5 yıl 14, 5–15 yıl 20, 15 yıl ve üstü 26 gün; 18 yaş altı ve 50 yaş üstü en az 20 gün. Hak her işe giriş yıl dönümünde doğar, kullanılmayan gün devreder.';
