import type { SupabaseClient } from '@supabase/supabase-js';
import { siteInfo, type SiteInfo } from './material-code';

/* Keeps next to a stock code what the site says about it. */
const AT_ONCE = 8;

export const columnsOf = (info: SiteInfo) => ({
  full_code: info.fullCodes.SF,
  label_numbers: [info.labels, ...info.brands.map((b) => b.labels)].flatMap((l) => [l.SF, l.IE]).join(' '),
  site_info: info,
});

/**
 * Asks the site about these codes and writes the answers. A code the site does not have is marked, so it is not asked again;
 * stops at the first other trouble. `stop` is the moment after which no further question is started.
 */
export async function fillSiteInfo(supabase: SupabaseClient, codes: string[], stop = Date.now() + 40_000): Promise<{ done: number; missing: number; error?: string }> {
  let done = 0, missing = 0, error: string | undefined, next = 0;
  const work = async () => {
    while (!error && next < codes.length && Date.now() < stop) {
      const code = codes[next++];
      const answer = await siteInfo(code);
      if (answer.error) { error = answer.error; return; }
      const row = answer.info ? columnsOf(answer.info) : { full_code: null, label_numbers: null, site_info: { missing: true } };
      const { data, error: refused } = await supabase.from('stock_codes').update(row).eq('code', code).select('code');
      if (refused || !data?.length) { error = refused?.message ?? code; return; }
      if (answer.info) done++; else missing++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, codes.length) }, work));
  return { done, missing, ...(error && { error }) };
}
