import type { SupabaseClient } from '@supabase/supabase-js';
// Writes through audit_write() (0052): the server stamps who, when and which organisation; app users cannot insert directly (0059).
export async function audit(supabase: SupabaseClient, _actor: { id: string; email?: string | null }, action: string, target: string, detail?: any) {
  await supabase.rpc('audit_write', { p_action: action, p_target: target, p_detail: detail ?? null });
}
