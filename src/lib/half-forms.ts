// Forms that were left half filled: what is kept, for how long, and which of them can be offered again.
// Pure functions; the browser part is components/HalfForms.tsx.

export type Field = [number, string, string]; // [place in the form, name, value] — '1' / '' for a checkbox
export type Half = { path: string; sig: string; title: string; at: number; fields: Field[] };

const DAYS_2 = 48 * 3600_000, MOST = 20;

/** Papers about people and pay stay only as long as the tab is open: the computer may be shared. */
export const onlyInTab = (path: string) => /^\/(admin|app\/(account|hr|payroll|it|camp))(\/|$)/.test(path);

export const readHalves = (raw: string | null | undefined, now: number): Half[] => {
  try {
    const all = JSON.parse(raw || '[]');
    return Array.isArray(all) ? all.filter((h) => h && typeof h.path === 'string' && Array.isArray(h.fields) && now - h.at < DAYS_2) : [];
  } catch { return []; }
};
const same = (a: Pick<Half, 'path' | 'sig'>, b: Pick<Half, 'path' | 'sig'>) => a.path === b.path && a.sig === b.sig;
export const without = (all: Half[], h: Pick<Half, 'path' | 'sig'>) => all.filter((x) => !same(x, h));
/** The newest stands first; one per form, and never more than twenty. A form that was emptied again is not kept. */
export const keep = (all: Half[], h: Half): Half[] => (h.fields.some(([, , v]) => v.trim()) ? [h, ...without(all, h)].slice(0, MOST) : without(all, h));
/** The newest one that belongs to a form standing on this page. */
export const offer = (all: Half[], path: string, sigs: string[]) => all.find((h) => h.path === path && sigs.includes(h.sig)) ?? null;
