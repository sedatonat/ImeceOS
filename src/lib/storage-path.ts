import type { SupabaseClient } from '@supabase/supabase-js';

/** Dosyalar kuruluşun klasörüne yazılır: `<kuruluş>/<yol>`. Depo kuralı (0037) başka klasöre izin vermez. */
export async function orgPath(sb: SupabaseClient, path: string): Promise<string> {
  const { data, error } = await sb.rpc('current_org');
  if (error || !data) throw new Error('Kuruluş bulunamadı; dosya yüklenemedi.');
  return `${data}/${path}`;
}
