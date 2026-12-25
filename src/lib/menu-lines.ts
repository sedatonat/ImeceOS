import type { SGroup, SItem } from '@/components/Sidebar';

/**
 * One menu line for pages that belong together. The menus in lib/apps.ts keep every page (search, rights and the choice
 * of the module read all of them); a line with `in` does not stand in the menu but as a tab on the page it names.
 * `find`: neither in the menu nor a tab, such as "New receipt", whose button stands on the list; the search still finds it.
 */
const base = (h: string) => h.split('?')[0];
const all = (groups: SGroup[]) => groups.flatMap((g) => g.items);
/** A page whose main page is hidden by the reader's rights stands in the menu by itself. */
const mainOf = (items: SItem[], it: SItem) => (it.in ? items.find((x) => !x.in && x.href === it.in) : undefined);

/** The groups as the menu shows them. */
export function menuLines(groups: SGroup[]): SGroup[] {
  const items = all(groups);
  return groups.map((g) => ({ ...g, items: g.items.filter((it) => !mainOf(items, it)) })).filter((g) => g.items.length);
}

/** The line that is lit for an address: the longest match, or the line that holds it as a tab. */
export function litLine(groups: SGroup[], path: string): SItem | undefined {
  const items = all(groups);
  const best = items.filter((it) => { const h = base(it.href); return path === h || (!it.exact && path.startsWith(h + '/')); }).sort((a, b) => base(b.href).length - base(a.href).length)[0];
  return best && (mainOf(items, best) ?? best);
}

/** Tabs above a page, the main page first; none on record pages and on pages that stand alone. */
export function pageTabs(groups: SGroup[], path: string): SItem[] {
  const items = all(groups);
  const here = items.find((it) => !it.find && base(it.href) === path);
  const main = here && (mainOf(items, here) ?? here);
  if (!main || main.in) return [];
  const tabs = [main, ...items.filter((it) => it.in === main.href && !it.find)];
  return tabs.length > 1 ? tabs : [];
}

export const FIRST = 10; // a menu shows no more lines than this at first sight

/** Menu lines in two parts: what stands open, and what waits under "Other pages" (`more`, and everything after the tenth). Own shortcuts stand above and are left out. */
export function foldMenu(lines: SGroup[], stars: string[] = []): { open: SGroup[]; rest: SItem[] } {
  const rest: SItem[] = [];
  let n = 0;
  const open = lines.map((g) => ({ ...g, items: g.items.filter((it) => {
    if (stars.includes(it.href)) return false;
    if (!it.more && n < FIRST) { n++; return true; }
    rest.push(it); return false;
  }) })).filter((g) => g.items.length);
  return { open, rest };
}

/** The shortcuts of a person, from the menus of all modules they may see; an address that is no longer in any menu is left out. */
export function starLines(menus: Record<string, SGroup[]>, stars: string[]): SItem[] {
  const items = Object.values(menus).flatMap(all);
  return stars.flatMap((h) => items.find((it) => it.href === h) ?? []);
}
