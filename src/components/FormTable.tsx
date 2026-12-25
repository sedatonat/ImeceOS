import type { CSSProperties } from 'react';

type Widths = (number | null)[];

/**
 * Tables whose rows are forms. The browser lays out the headings and the boxes of such a row apart, so both take their
 * widths from one list (in pixels, null = what is left); then each heading stands over its own column.
 * The table itself needs the class `table-fixed`.
 */
export const Cols = ({ w }: { w: Widths }) => <colgroup>{w.map((x, i) => <col key={i} style={x ? { width: x } : undefined} />)}</colgroup>;
export const rowStyle = (w: Widths): CSSProperties => ({ gridTemplateColumns: w.map((x) => (x ? `${x}px` : 'minmax(0, 1fr)')).join(' ') });
export const FORM_ROW = 'grid items-center py-1 [&>.input]:mx-1 [&>.input]:w-[calc(100%-8px)] [&>.input]:px-2';
