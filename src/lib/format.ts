export const fmtDate = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
export const fmtDateTime = (v?: string | null) =>
  v ? new Date(v).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtNum = (v?: number | string | null, d = 2) =>
  v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: d });
export const ago = (v?: string | null) => {
  if (!v) return '—';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  return `${Math.floor(s / 86400)} gün önce`;
};

export const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Taslak', cls: 'border-border text-muted' },
  waiting: { label: 'Onayda', cls: 'border-warn/50 text-warn' },
  approved: { label: 'Onaylı', cls: 'border-ok/50 text-ok' },
  declined: { label: 'Reddedildi', cls: 'border-danger/50 text-danger' },
  suspended: { label: 'Askıda', cls: 'border-danger/50 text-danger' },
  closed: { label: 'Kapalı', cls: 'border-border text-muted' },
  open: { label: 'Açık', cls: 'border-gold/50 text-gold' },
  awarded: { label: 'Verildi', cls: 'border-ok/50 text-ok' },
  cancelled: { label: 'İptal', cls: 'border-border text-muted' },
  pending: { label: 'Onay bekliyor', cls: 'border-warn/50 text-warn' },
  active: { label: 'Aktif', cls: 'border-ok/50 text-ok' },
  rejected: { label: 'Reddedildi', cls: 'border-danger/50 text-danger' },
};
