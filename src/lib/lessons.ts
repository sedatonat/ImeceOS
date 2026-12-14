// Lessons learned reminder (W3-10): which published lessons concern a record (MR, RFQ, PO).
// Pure functions: no imports, so node tests can load this file directly.

export type Lesson = {
  id: string;
  status?: string | null;
  category_codes?: string[] | null;
  vendor_id?: string | null;
  [k: string]: unknown;
};

/** Statuses that are shown to users: published, or already written into a procedure. Drafts and lessons under review are not. */
export const LIVE_LESSON = ['published', 'embedded'];

const norm = (s: string | null | undefined) => String(s ?? '').trim().toUpperCase();

/** Published lessons sharing a category code or a vendor with the record. Category codes match case-insensitively. */
export function matchLessons<T extends Lesson>(lessons: T[], ctx: { categoryCodes?: (string | null | undefined)[]; vendorIds?: (string | null | undefined)[] }): T[] {
  const cats = new Set((ctx.categoryCodes ?? []).map(norm).filter(Boolean));
  const vendors = new Set((ctx.vendorIds ?? []).filter(Boolean) as string[]);
  if (!cats.size && !vendors.size) return [];
  return lessons.filter((l) => LIVE_LESSON.includes(String(l.status ?? ''))
    && ((l.vendor_id && vendors.has(l.vendor_id)) || (l.category_codes ?? []).some((c) => cats.has(norm(c)))));
}

/** "PIPE, VALVE ; FLANGE" → ['PIPE', 'VALVE', 'FLANGE'] (register form field → text[] column). */
export function parseCodes(s: string | null | undefined): string[] {
  return Array.from(new Set(String(s ?? '').split(/[,;\n]/).map((x) => x.trim().toUpperCase()).filter(Boolean)));
}

/** One "why" per line (5 whys) → JSON array; at most five, empty lines dropped. */
export function parseWhys(s: string | null | undefined): string[] {
  return String(s ?? '').split('\n').map((x) => x.replace(/^\s*\d+[.)-]\s*/, '').trim()).filter(Boolean).slice(0, 5);
}

/** Link that opens a new lesson prefilled from a source record ("Save as lesson" on closed NCRs, shipment exceptions). */
export function lessonDraftHref(fields: Record<string, string | null | undefined>): string {
  const u = new URLSearchParams({ yeni: '1' });
  for (const [k, v] of Object.entries(fields)) if (v) u.set(`f_${k}`, String(v).slice(0, 400));
  return `/app/site/ders?${u.toString()}`;
}
