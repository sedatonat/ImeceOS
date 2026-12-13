import { L, uiLocale } from '@/lib/tx';
export const KINDS: Record<string, string> = L({ company: 'Company entity', branch: 'Branch', department: 'Department', site: 'Construction site', warehouse: 'Warehouse' });

type U = { id: string; parent_id: string | null; kind: string; name: string };

/** Orders the flat list as a tree; adds depth and full path to each unit. */
export function tree(units: U[], parent: string | null = null, depth = 0, prefix = ''): (U & { depth: number; path: string })[] {
  return units.filter((u) => u.parent_id === parent).sort((a, b) => a.name.localeCompare(b.name, uiLocale()))
    .flatMap((u) => [{ ...u, depth, path: prefix + u.name }, ...tree(units, u.id, depth + 1, `${prefix}${u.name} › `)]);
}
