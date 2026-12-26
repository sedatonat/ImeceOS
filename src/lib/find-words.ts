/** The words somebody typed in a search box; signs that mean something in the filter language are left out. */
export const searchWords = (text?: string | null) => (text ?? '').replace(/[%_,()*\\"]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6);

/** Every word has to stand in one of the columns, in any order: "20003 welding" finds the welding rods of that job. `extra` adds a condition for a word, such as an exact number. */
export function findWords<Q>(q: Q, text: string | null | undefined, cols: string[], extra?: (word: string) => string | undefined): Q {
  let out: any = q;
  for (const w of searchWords(text)) out = out.or([...cols.map((c) => `${c}.ilike.%${w}%`), extra?.(w)].filter(Boolean).join(','));
  return out;
}

const BARE: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
/** Small letters without their marks, so that "siparis" finds "Sipariş". For lists that are already on the screen. */
export const bare = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, (c) => BARE[c]);
/** Every typed word stands somewhere in the text, in any order. */
export const hasWords = (text: string, typed: string) => { const t = bare(text); return searchWords(bare(typed)).every((w) => t.includes(w)); };
