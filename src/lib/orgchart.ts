import type { SupabaseClient } from '@supabase/supabase-js';
import { portfolioData, money, LEVEL, type ProjectRow, type Waiting } from '@/lib/portfolio';
import { fmtDateS } from '@/lib/format';
import type { boardAccess } from '@/lib/board-access';
import { tx, L, uiLocale, uiLang } from './tx';
import { todayIst } from './day';

/** Organisation chart: Company → Group → Project → Department → Module (Supply Chain only). The dashboard card of each node is built here. */
export type CardTone = 'ok' | 'warn' | 'danger' | 'muted';
export type Tile = { v: string; l: string; tone?: CardTone };
export type Item = { label: string; sub?: string; right?: string; pct?: number; tone?: CardTone; node?: string; href?: string };
export type OrgNode = {
  id: string; parent: string | null; level: 'Firma' | 'Grup' | 'Proje' | 'Departman' | 'Modul';
  title: string; line: string; tone: CardTone; status: string;
  pct?: number; tiles: Tile[];
  budget?: { pct: number; spent: string; total: string; left: string };
  lists: { title: string; empty?: string; items: Item[] }[];
  link?: { href: string; label: string };
  /** Active people below this box: office staff and workers on the timesheet (org_headcount, 0179). */
  people?: { staff: number; worker: number };
};

type Po = { id: string; number: string; title: string; delivery_date: string; project_id: string; vendors: { name: string } | null };

/** Module keys of the four departments with their own figures in the chart; other modules arrive via `mods`. */
const OWN = ['supply', 'procurement', 'logistics', 'maliyet', 'qaqc'];
/** Departments that sit under the Supply Chain box of a project. */
const CHAIN = ['sa', 'lo', 'wms'];
/** Boxes that are tools, not teams, and work that only the head office does (org_headcount gives head-office people the same department keys). */
const TOOLS = ['gorev', 'rapor', 'anaveri', 'edoc'];
const HEAD_OFFICE = ['tender', 'property', 'financing', 'ventures', 'land'];
export type Mod = { key: string; name: string; desc: string; home: string };

/** Lower-cases the first letter only, so abbreviations inside a label (HSE, NCR) stay as they are. */
const lowerFirst = (s: string) => (/^.\p{Lu}/u.test(s) ? s : s.charAt(0).toLocaleLowerCase(uiLocale()) + s.slice(1));

/** "3 open items"; in English a count of 1 takes the singular noun. */
const perCount = (n: string, label: string) => (uiLang() === 'en' ? tx(`{n} ${label}`, { n }, 'en') : `${n} ${label}`);

/** Modules with a per-project count; labels are the same as in org_module_counts (0066, 0153). */
export const PROJECT_MODS: Record<string, string[]> = {
  wms: ['Depo', 'Ambar belgesi', 'Taslak belge'],
  gorev: ['Açık görev', 'Geciken görev'],
  hse: ['Açık İSG olayı', 'Açık iş izni', 'Risk değerlendirmesi'],
  saha: ['Günlük rapor', 'Beton siparişi', 'Açık saha turu'],
  equipment: ['Ekipman', 'Arızalı ekipman', 'Açık iş emri', 'Bekleyen talep'],
  dokuman: ['Doküman', 'Yazışma'],
  acc: ['Satış faturası', 'Tahsil edilmemiş'],
  payroll: ['Puantaj kaydı'],
  hr: ['Personel kaydı', 'Ekip'],
};
/** Display text for the labels above. */
const MOD_LABEL = L<Record<string, string>>({
  'Depo': 'Stores', 'Ambar belgesi': 'Warehouse document records', 'Taslak belge': 'Draft documents',
  'Açık görev': 'Open tasks', 'Geciken görev': 'Overdue tasks',
  'Açık İSG olayı': 'Open HSE events', 'Açık iş izni': 'Open permits to work', 'Risk değerlendirmesi': 'Risk assessments',
  'Günlük rapor': 'Daily report records', 'Beton siparişi': 'Concrete order records', 'Açık saha turu': 'Open site walks',
  'Ekipman': 'Equipment', 'Arızalı ekipman': 'Broken equipment', 'Açık iş emri': 'Open work orders', 'Bekleyen talep': 'Pending requests',
  'Doküman': 'Documents on file', 'Yazışma': 'Correspondence', 'Satış faturası': 'Sales invoice records', 'Tahsil edilmemiş': 'Uncollected',
  'Puantaj kaydı': 'Timesheet entries', 'Personel kaydı': 'Personnel records', 'Ekip': 'Crew',
});

type Dept = { key: string; title: string; show: boolean; tone: CardTone; main: string; tiles: Tile[]; lists: OrgNode['lists']; link: { href: string; label: string } };

export async function orgChart(s: SupabaseClient, orgName: string, access: Awaited<ReturnType<typeof boardAccess>>, mods: Mod[] = []) {
  const today = todayIst();
  // group_name is queried separately: if the column is not there yet the chart still opens, projects show as "Ungrouped".
  const [d, gr, po, shp, rfq, inv, cnt, hc] = await Promise.all([
    portfolioData(s),
    s.from('projects').select('id, group_name'),
    s.from('po').select('id, number, title, delivery_date, project_id, vendors(name)').eq('status', 'approved').not('delivery_date', 'is', null).order('delivery_date').limit(500),
    s.from('shipments').select('project_id, status'),
    s.from('rfq_r').select('project_id').eq('status', 'open'),
    s.from('invoices').select('project_id, status').in('status', ['received', 'matched', 'exception']),
    s.rpc('org_module_counts'),
    s.rpc('org_headcount'),
  ]);
  // Headcount: rows per project and department; a project's total also holds people without a department (project manager).
  const heads = (hc.data ?? []) as { project_id: string | null; dept: string | null; staff: number; worker: number }[];
  const people = (keep: (h: (typeof heads)[number]) => boolean) => heads.filter(keep).reduce((a, h) => ({ staff: a.staff + Number(h.staff), worker: a.worker + Number(h.worker) }), { staff: 0, worker: 0 });
  const inProject = (ids: Set<string>, depts?: string[]) => people((h) => !!h.project_id && ids.has(h.project_id) && (!depts || (h.dept != null && depts.includes(h.dept))));
  // A department box: the people of the site; for work done only at the head office, the people there. Tools (tasks, reports, master data) have no staff of their own.
  const headsOf = (ids: Set<string>, key: string) => (TOOLS.includes(key) ? undefined
    : HEAD_OFFICE.includes(key) ? people((h) => !h.project_id && h.dept === key)
    : inProject(ids, key === 'supply' ? CHAIN : [key]));
  const groupOf = new Map<string, string>(((gr.data ?? []) as any[]).map((p) => [p.id, p.group_name || tx('Ungrouped')]));
  const pos = (po.data ?? []) as unknown as Po[];
  const ships = (shp.data ?? []) as { project_id: string; status: string }[];
  const onWay = (ids: Set<string>) => ships.filter((x) => ids.has(x.project_id) && (x.status === 'on_way' || x.status === 'at_port')).length;
  const counts = new Map<string, number>(((cnt.data ?? []) as { project_id: string; module: string; label: string; n: number }[]).map((c) => [`${c.project_id}|${c.module}|${c.label}`, Number(c.n)]));
  const nodes: OrgNode[] = [];
  const active = d.rows.filter((r) => r.active);

  const waitItems = (list: Waiting[]) => list.map((w) => ({ label: `${w.kind} · ${w.label}`, sub: [w.project, w.sub].filter(Boolean).join(' · '), right: w.when ? fmtDateS(w.when) : '', href: w.href }));
  const deliveries = (ids: Set<string>) => ({ title: tx('Upcoming deliveries'), empty: tx('No order has a delivery date.'), items: pos.filter((o) => ids.has(o.project_id)).map((o) => ({ label: o.title, sub: [o.number, o.vendors?.name].filter(Boolean).join(' · '), right: fmtDateS(o.delivery_date), tone: (o.delivery_date < today ? 'danger' : undefined) as CardTone | undefined, href: `/app/orders/${o.id}` })) });
  const hidden = (): Pick<OrgNode, 'tone' | 'status' | 'tiles' | 'lists'> => ({ tone: 'muted', status: tx('No permission'), tiles: [], lists: [] });

  /** Company and group: totals of the projects below. */
  const total = (rows: ProjectRow[]) => {
    const ids = new Set(rows.map((r) => r.id)), jobs = new Set(rows.map((r) => r.job_no));
    const sum = (k: 'budget' | 'spent' | 'mrOpen' | 'poWait' | 'hkWait' | 'ncrOpen' | 'ncrLate') => rows.reduce((a, r) => a + r[k], 0);
    const budget = sum('budget'), spent = sum('spent'), pct = budget > 0 ? Math.round((spent / budget) * 100) : undefined;
    const tone: CardTone = rows.some((r) => r.level === 'danger') ? 'danger' : rows.some((r) => r.level === 'warn') ? 'warn' : 'ok';
    const waiting = d.waiting.filter((w) => jobs.has(w.project));
    return {
      tone, status: LEVEL[tone as 'ok' | 'warn' | 'danger'].label, pct,
      budget: pct == null ? undefined : { pct, spent: money(spent, d.cur), total: money(budget, d.cur), left: money(budget - spent, d.cur) },
      tiles: [
        { v: String(waiting.length), l: tx('Pending approvals'), tone: waiting.length ? 'warn' : undefined },
        { v: String(sum('mrOpen')), l: tx('Open requisitions') },
        { v: String(sum('ncrOpen')), l: sum('ncrLate') ? tx('Open NCRs · {n} overdue', { n: sum('ncrLate') }) : tx('Open NCRs'), tone: sum('ncrLate') ? 'danger' : undefined },
        { v: String(onWay(ids)), l: tx('Shipments on the way') },
      ] as Tile[],
      lists: [{ title: tx('Items awaiting decision'), empty: tx('No record is awaiting approval.'), items: waitItems(waiting) }, deliveries(ids)],
    };
  };
  const childRow = (id: string, label: string, rows: ProjectRow[]) => {
    const t = total(rows);
    return { node: id, label, pct: t.pct, right: t.pct == null ? tx('No budget') : tx('{n}%', { n: t.pct }), tone: t.tone, sub: tx('{a} approvals · {n} open NCRs', { a: t.tiles[0].v, n: t.tiles[2].v }) };
  };

  const groups = [...new Set(active.map((r) => groupOf.get(r.id) ?? tx('Ungrouped')))].sort((a, b) => a.localeCompare(b, uiLocale()));
  const inGroup = (g: string) => active.filter((r) => (groupOf.get(r.id) ?? tx('Ungrouped')) === g);

  const firm = access.top ? total(active) : hidden();
  nodes.push({ id: 'f', parent: null, level: 'Firma', title: orgName || tx('Company'), line: tx('{n} active projects', { n: active.length }), ...firm,
    lists: access.top ? [{ title: tx('Groups'), items: groups.map((g) => childRow(`g:${g}`, g, inGroup(g))) }, ...firm.lists] : [],
    link: access.top ? { href: '/app/management', label: tx('All projects dashboard') } : undefined, people: people(() => true) });

  for (const g of groups) {
    const rows = inGroup(g);
    const t = access.top ? total(rows) : hidden();
    nodes.push({ id: `g:${g}`, parent: 'f', level: 'Grup', title: g, line: tx('{n} projects', { n: rows.length }), ...t, people: inProject(new Set(rows.map((r) => r.id))),
      lists: access.top ? [{ title: tx('Projects'), items: rows.map((r) => childRow(r.id, r.name, [r])) }, ...t.lists] : [] });

    for (const r of rows) {
      const full = access.project(r.id), proc = access.procurement(r.id);
      const ids = new Set([r.id]);
      const invs = ((inv.data ?? []) as { project_id: string; status: string }[]).filter((i) => i.project_id === r.id);
      const invEx = invs.filter((i) => i.status === 'exception').length;
      const rfqOpen = (rfq.data ?? []).filter((x: any) => x.project_id === r.id).length;
      const nShip = ships.filter((x) => x.project_id === r.id).length;
      const wait = d.waiting.filter((w) => w.project === r.job_no);
      const all: Dept[] = [
        { key: 'sa', title: tx('Procurement'), show: proc, tone: r.poWait ? 'warn' : 'ok', main: tx('{n} open requisitions', { n: r.mrOpen }),
          tiles: [{ v: String(r.mrOpen), l: tx('Open requisitions') }, { v: String(rfqOpen), l: tx('Open quote requests') }, { v: String(r.poWait), l: tx('Orders in approval'), tone: r.poWait ? 'warn' : undefined }],
          lists: [{ title: tx('Items awaiting decision'), empty: tx('No requisition or order is awaiting approval.'), items: waitItems(wait.filter((w) => !w.key.startsWith('hk'))) }, deliveries(ids)],
          link: { href: `/app/management/${r.id}/purchasing`, label: tx('Procurement dashboard') } },
        { key: 'lo', title: tx('Logistics'), show: full, tone: 'ok', main: tx('{n} shipments on the way', { n: onWay(ids) }),
          tiles: [{ v: String(onWay(ids)), l: tx('Shipments on the way') }, { v: String(nShip), l: tx('Shipment records') }], lists: [deliveries(ids)],
          link: { href: '/app/mod/logistics', label: tx('Logistics module') } },
        { key: 'ma', title: tx('Cost'), show: full, tone: (r.usedPct ?? 0) > 100 || invEx ? 'danger' : (r.usedPct ?? 0) > 90 ? 'warn' : 'ok', main: r.usedPct == null ? tx('No budget') : tx('Budget {n}%', { n: r.usedPct }),
          tiles: [{ v: String(invs.length), l: tx('Invoices to process') }, { v: String(invEx), l: tx('Mismatched invoices'), tone: invEx ? 'danger' : undefined }, { v: String(r.hkWait), l: tx('Progress payments in approval'), tone: r.hkWait ? 'warn' : undefined }],
          lists: [{ title: tx('Progress payments awaiting approval'), empty: tx('No progress payment is awaiting approval.'), items: waitItems(wait.filter((w) => w.key.startsWith('hk'))) }],
          link: { href: '/app/cost', label: tx('Cost module') } },
        { key: 'ka', title: tx('Quality'), show: full, tone: r.ncrLate ? 'danger' : 'ok', main: tx('{n} open NCRs', { n: r.ncrOpen }),
          tiles: [{ v: String(r.ncrOpen), l: tx('Open NCRs') }, { v: String(r.ncrLate), l: tx('Past due date'), tone: r.ncrLate ? 'danger' : undefined }], lists: [],
          link: { href: '/app/site/ncr', label: tx('NCR list') } },
      ];
      for (const m of mods.filter((m) => !OWN.includes(m.key))) {
        const project = m.key in PROJECT_MODS;
        const tiles: Tile[] = project ? PROJECT_MODS[m.key].map((label) => ({ v: String(counts.get(`${r.id}|${m.key}|${label}`) ?? 0), l: MOD_LABEL[label] ?? label })) : [];
        all.push({ key: m.key, title: m.name, show: full || !project, tone: project ? 'ok' : 'muted',
          main: project ? perCount(tiles[0].v, lowerFirst(MOD_LABEL[PROJECT_MODS[m.key][0]])) : tx('Company-wide'), tiles,
          lists: project ? [] : [{ title: tx('Module'), empty: tx('{desc} Records of this module belong to the company, not to a project.', { desc: m.desc }), items: [] }],
          link: { href: m.home, label: tx('{name} module', { name: m.name }) } });
      }
      const t = full ? total([r]) : hidden();
      const status = (x: CardTone) => (x === 'ok' ? tx('On track') : x === 'warn' ? tx('Watch') : x === 'danger' ? tx('Needs attention') : tx('Module'));
      // Supply Chain is one box; Procurement, Logistics and WMS open under it. Its colour is the worst of the three.
      const row = (id: string, x: Dept): Item => ({ node: id, label: x.title, right: x.show ? x.main : tx('No permission'), tone: x.show ? x.tone : 'muted', sub: x.show ? status(x.tone) : undefined });
      const chain = all.filter((x) => CHAIN.includes(x.key)), seen = chain.filter((x) => x.show);
      const supply: Dept = { key: 'supply', title: 'Supply Chain', show: seen.length > 0, tone: (['danger', 'warn', 'ok'] as const).find((t) => seen.some((x) => x.tone === t)) ?? 'muted',
        main: chain.map((x) => x.title).join(' · '), tiles: [...(proc ? [all[0].tiles[0], all[0].tiles[2]] : []), ...seen.filter((x) => x.key !== 'sa').flatMap((x) => x.tiles.slice(0, 1))],
        lists: [{ title: tx('Modules'), items: chain.map((x) => row(`${r.id}:supply:${x.key}`, x)) }, ...(proc ? all[0].lists : seen[0]?.lists ?? [])],
        link: { href: '/app/supply-chain', label: tx('{name} module', { name: 'Supply Chain' }) } };
      const depts = [supply, ...all.filter((x) => !CHAIN.includes(x.key))];
      nodes.push({ id: r.id, parent: `g:${g}`, level: 'Proje', title: r.name, line: r.job_no, ...t,
        lists: full ? [{ title: tx('Departments'), items: depts.map((x) => row(`${r.id}:${x.key}`, x)) }, ...t.lists] : [],
        link: full ? { href: `/app/management/${r.id}`, label: tx('Project dashboard') } : undefined, people: inProject(ids) });
      for (const [x, parent, level] of [...depts.map((x) => [x, r.id, 'Departman'] as const), ...chain.map((x) => [x, `${r.id}:supply`, 'Modul'] as const)]) {
        nodes.push({ id: `${parent}:${x.key}`, parent, level, title: x.title, people: headsOf(ids, x.key),
          ...(x.show ? { line: x.main, tone: x.tone, status: status(x.tone), tiles: x.tiles, lists: x.lists, link: x.link, pct: x.key === 'ma' ? r.usedPct ?? undefined : undefined, budget: x.key === 'ma' ? (t as Partial<OrgNode>).budget : undefined } : { line: tx('No permission'), ...hidden() }) });
      }
    }
  }
  return nodes;
}
