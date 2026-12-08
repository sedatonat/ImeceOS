export const KINDS: Record<string, string> = { company: 'Şirket', branch: 'Şube', department: 'Departman', site: 'Şantiye', warehouse: 'Ambar' };

type U = { id: string; parent_id: string | null; kind: string; name: string };

/** Düz listeyi ağaç sırasına dizer; her birime derinlik ve tam yol ekler. */
export function tree(units: U[], parent: string | null = null, depth = 0, prefix = ''): (U & { depth: number; path: string })[] {
  return units.filter((u) => u.parent_id === parent).sort((a, b) => a.name.localeCompare(b.name, 'tr'))
    .flatMap((u) => [{ ...u, depth, path: prefix + u.name }, ...tree(units, u.id, depth + 1, `${prefix}${u.name} › `)]);
}
