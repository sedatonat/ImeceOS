// What a scanned label or a typed code means on the phone screen.
export type PhonePlace = { id: string; p: string; code: string; name: string; qr: string };
export type PhoneItem = { id: string; no: number; name: string; unit: string | null; open: number; po: string; codes: string[] };

/** Location labels hold "/q/<token>"; older ones "/lok/<token>" or "SOPS|LOC:<token>". */
export function placeToken(raw: string): string | null {
  const m = raw.trim().match(/\/(?:q|lok|loc)\/([\w-]+)/) ?? raw.match(/^SOPS\|LOC:([\w-]+)/) ?? raw.trim().match(/^([a-f0-9]{16})$/);
  return m ? m[1] : null;
}
export const findPlace = (raw: string, places: PhonePlace[]) => {
  const t = placeToken(raw);
  return places.find((l) => l.qr === t) ?? null;
};

/** ImeceOS material labels hold "SOPS|INV:<no>|PO:…"; other barcodes are matched with the codes on the material. More than one order can hold the same code. */
export function findItems(raw: string, items: PhoneItem[]): PhoneItem[] {
  const code = raw.trim().replace(/^https?:\/\/(www\.)?malzemekodu\.com\//i, ''), inv = code.match(/^SOPS\|INV:(\d+)/)?.[1];
  if (inv) return items.filter((i) => String(i.no) === inv);
  const same = code.toLowerCase();
  return items.filter((i) => i.codes.some((c) => c.trim().toLowerCase() === same) || String(i.no) === code);
}

const plain = (s: string) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
/** Typed search: every word must appear; Turkish letters and capitals do not matter. */
export function search<T>(q: string, rows: T[], text: (r: T) => string, max = 8): T[] {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: T[] = [];
  for (const r of rows) { const t = plain(text(r)); if (words.every((w) => t.includes(w)) && out.push(r) === max) break; }
  return out;
}
