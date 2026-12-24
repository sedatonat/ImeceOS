import { uiLang } from './tx';

/**
 * With the English interface, forms show sample texts in English while the record keeps its own language (localize-names.ts).
 * A plain update looks at the old row by itself. A save through a database function, or one that uses a text as its key,
 * reads here what the form had shown; those texts then go back to their stored form.
 */
export async function recall(...reads: (() => PromiseLike<unknown>)[]) {
  if (uiLang() !== 'en') return;
  await Promise.all(reads.map(async (read) => { try { await read(); } catch { /* the save itself says what is wrong */ } }));
}
