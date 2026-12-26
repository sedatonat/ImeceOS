/** A long table draws its first hundred rows; the link under it (components/MoreRows.tsx) comes back with `?all=1` for up to five hundred. */
export const FIRST_ROWS = 100, MOST_ROWS = 500;
export const firstRows = <T,>(rows: T[] | null | undefined, sp: { all?: string } | undefined): T[] =>
  (rows ?? []).slice(0, sp?.all ? MOST_ROWS : FIRST_ROWS);
