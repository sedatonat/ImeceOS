import type { Item, OrgNode } from './orgchart';

/** The same rows (deliveries, approvals) appear in the card of the company, group, project and department. They are sent to the browser once. */
export type PackedNode = Omit<OrgNode, 'lists'> & { lists: { title: string; empty?: string; items: number[] }[] };
export type PackedChart = { rows: Item[]; nodes: PackedNode[] };

export function packChart(nodes: OrgNode[]): PackedChart {
  const rows: Item[] = [], at = new Map<string, number>();
  const put = (it: Item) => {
    const key = JSON.stringify(it);
    let i = at.get(key);
    if (i === undefined) { at.set(key, (i = rows.length)); rows.push(it); }
    return i;
  };
  return { nodes: nodes.map((n) => ({ ...n, lists: n.lists.map((l) => ({ ...l, items: l.items.map(put) })) })), rows };
}

export const unpackChart = ({ rows, nodes }: PackedChart): OrgNode[] => nodes.map((n) => ({ ...n, lists: n.lists.map((l) => ({ ...l, items: l.items.map((i) => rows[i]) })) }));
