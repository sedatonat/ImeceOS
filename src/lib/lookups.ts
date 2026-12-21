// Choices taken from the definition lists (0108), for the procurement screens.
import type { SupabaseClient } from '@supabase/supabase-js';
import { PO_TYPE } from './grids';

export async function procLookups(supabase: SupabaseClient) {
  const [companies, jobs, poTypes, mrTypes, places, currencies, materialTypes, brands, categories, people] = await Promise.all([
    supabase.from('companies').select('id, name').order('name'),
    supabase.from('job_numbers').select('id, job_no, alias, project_id').eq('for_procurement', true).order('job_no'),
    supabase.from('po_types').select('po_type, description').eq('is_deleted', false).order('po_type'),
    supabase.from('mr_types').select('mr_type, description').eq('is_deleted', false).order('mr_type'),
    supabase.from('countries_cities').select('country, city').order('country').order('city').limit(3000),
    supabase.from('currencies').select('code').order('code'),
    supabase.from('material_types').select('name').order('name'),
    supabase.from('equipment_brands').select('name').order('name'),
    supabase.from('category_codes').select('code, name').eq('is_active', true).order('code'),
    supabase.from('profiles').select('id, first_name, last_name, email').eq('status', 'active').order('first_name'),
  ]);
  const pl = places.data ?? [];
  return {
    companies: companies.data ?? [],
    jobs: jobs.data ?? [],
    poTypes: mergeTypes(PO_TYPE.map(([k, l]) => [k, l]), (poTypes.data ?? []).map((t: any) => [t.po_type, t.description ? `${t.po_type} · ${t.description}` : t.po_type])),
    mrTypes: (mrTypes.data ?? []).map((t: any) => [t.mr_type, t.description ? `${t.mr_type} · ${t.description}` : t.mr_type] as [string, string]),
    countries: Array.from(new Set(pl.map((p: any) => p.country as string))),
    cities: Array.from(new Set(pl.map((p: any) => p.city as string).filter(Boolean))),
    currencies: Array.from(new Set(['TRY', 'USD', 'EUR', ...(currencies.data ?? []).map((c: any) => c.code as string)])),
    materialTypes: Array.from(new Set((materialTypes.data ?? []).map((t: any) => t.name as string))),
    brands: Array.from(new Set((brands.data ?? []).map((t: any) => t.name as string))),
    categories: (categories.data ?? []) as { code: string; name: string }[],
    people: (people.data ?? []) as { id: string; first_name: string | null; last_name: string | null; email: string }[],
  };
}
export type ProcLookups = Awaited<ReturnType<typeof procLookups>>;

/** Built-in choices first; the organisation's own types are added once. */
export function mergeTypes(base: string[][], own: string[][]): [string, string][] {
  const seen = new Set(base.map(([k]) => k));
  return [...base, ...own.filter(([k]) => !seen.has(k) && !!seen.add(k))] as [string, string][];
}
