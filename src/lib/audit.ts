import type { SupabaseClient } from '@supabase/supabase-js';
export async function audit(supabase: SupabaseClient, actor: { id: string; email?: string | null }, action: string, target: string, detail?: any) {
  await supabase.from('audit_log').insert({ actor: actor.id, actor_email: actor.email ?? null, action, target, detail: detail ?? null });
}
