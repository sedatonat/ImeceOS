import type { SupabaseClient } from '@supabase/supabase-js';
import { portfolioData, money, LEVEL, type ProjectRow, type Waiting } from '@/lib/portfolio';
import { fmtDateS } from '@/lib/format';
import type { boardAccess } from '@/lib/board-access';

/** Organizasyon şeması: Firma → Grup → Proje → Departman. Her düğümün pano kartı burada hazırlanır. */
export type CardTone = 'ok' | 'warn' | 'danger' | 'muted';
export type Tile = { v: string; l: string; tone?: CardTone };
export type Item = { label: string; sub?: string; right?: string; pct?: number; tone?: CardTone; node?: string; href?: string };
export type OrgNode = {
  id: string; parent: string | null; level: 'Firma' | 'Grup' | 'Proje' | 'Departman';
  title: string; line: string; tone: CardTone; status: string;
  pct?: number; tiles: Tile[];
  budget?: { pct: number; spent: string; total: string; left: string };
  lists: { title: string; empty?: string; items: Item[] }[];
  link?: { href: string; label: string };
};

type Po = { id: string; number: string; title: string; delivery_date: string; project_id: string; vendors: { name: string } | null };

/** Şemada kendi sayıları olan dört departmanın modül anahtarları; diğer modüller `mods` ile gelir. */
const OWN = ['procurement', 'logistics', 'maliyet', 'qaqc'];
export type Mod = { key: string; name: string; desc: string; home: string };

/** Proje bazlı sayısı olan modüller; etiketler 0066_org_module_counts ile aynıdır. */
export const PROJECT_MODS: Record<string, string[]> = {
  wms: ['Depo', 'Ambar belgesi', 'Taslak belge'],
  gorev: ['Açık koordinasyon işi', 'Açık aksiyon'],
  hse: ['Açık İSG olayı', 'Açık iş izni', 'Risk değerlendirmesi'],
  saha: ['Günlük rapor', 'Beton siparişi', 'Açık saha turu'],
  equipment: ['Ekipman', 'Arızalı ekipman', 'Açık iş emri', 'Bekleyen talep'],
  dokuman: ['Doküman', 'Yazışma'],
  acc: ['Satış faturası', 'Tahsil edilmemiş'],
  payroll: ['Puantaj kaydı'],
  hr: ['Personel kaydı', 'Ekip'],
};

export async function orgChart(s: SupabaseClient, orgName: string, access: Awaited<ReturnType<typeof boardAccess>>, mods: Mod[] = []) {
  const today = new Date().toISOString().slice(0, 10);
  // group_name ayrı sorulur: kolon henüz eklenmemişse şema yine açılır, projeler "Grupsuz" görünür.
  const [d, gr, po, shp, rfq, inv, cnt] = await Promise.all([
    portfolioData(s),
    s.from('projects').select('id, group_name'),
    s.from('po').select('id, number, title, delivery_date, project_id, vendors(name)').eq('status', 'approved').not('delivery_date', 'is', null).order('delivery_date').limit(500),
    s.from('shipments').select('project_id, status'),
    s.from('rfq').select('project_id').eq('status', 'open'),
    s.from('invoices').select('project_id, status').in('status', ['received', 'matched', 'exception']),
    s.rpc('org_module_counts'),
  ]);
  const groupOf = new Map<string, string>(((gr.data ?? []) as any[]).map((p) => [p.id, p.group_name || 'Grupsuz']));
  const pos = (po.data ?? []) as unknown as Po[];
  const ships = (shp.data ?? []) as { project_id: string; status: string }[];
  const onWay = (ids: Set<string>) => ships.filter((x) => ids.has(x.project_id) && (x.status === 'on_way' || x.status === 'at_port')).length;
  const counts = new Map<string, number>(((cnt.data ?? []) as { project_id: string; module: string; label: string; n: number }[]).map((c) => [`${c.project_id}|${c.module}|${c.label}`, Number(c.n)]));
  const nodes: OrgNode[] = [];
  const active = d.rows.filter((r) => r.active);

  const waitItems = (list: Waiting[]) => list.map((w) => ({ label: `${w.kind} · ${w.label}`, sub: [w.project, w.sub].filter(Boolean).join(' · '), right: w.when ? fmtDateS(w.when) : '', href: w.href }));
  const deliveries = (ids: Set<string>) => ({ title: 'Yaklaşan teslimatlar', empty: 'Teslim tarihi girilmiş sipariş yok.', items: pos.filter((o) => ids.has(o.project_id)).map((o) => ({ label: o.title, sub: [o.number, o.vendors?.name].filter(Boolean).join(' · '), right: fmtDateS(o.delivery_date), tone: (o.delivery_date < today ? 'danger' : undefined) as CardTone | undefined, href: `/app/orders/${o.id}` })) });
  const hidden = (): Pick<OrgNode, 'tone' | 'status' | 'tiles' | 'lists'> => ({ tone: 'muted', status: 'Yetki yok', tiles: [], lists: [] });

  /** Firma ve grup: altındaki projelerin toplamı. */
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
        { v: String(waiting.length), l: 'Bekleyen onay', tone: waiting.length ? 'warn' : undefined },
        { v: String(sum('mrOpen')), l: 'Açık talep' },
        { v: String(sum('ncrOpen')), l: sum('ncrLate') ? `Açık NCR · ${sum('ncrLate')} geciken` : 'Açık NCR', tone: sum('ncrLate') ? 'danger' : undefined },
        { v: String(onWay(ids)), l: 'Yolda sevkiyat' },
      ] as Tile[],
      lists: [{ title: 'Karar bekleyenler', empty: 'Onay bekleyen kayıt yok.', items: waitItems(waiting) }, deliveries(ids)],
    };
  };
  const childRow = (id: string, label: string, rows: ProjectRow[]) => {
    const t = total(rows);
    return { node: id, label, pct: t.pct, right: t.pct == null ? 'Bütçe yok' : `%${t.pct}`, tone: t.tone, sub: `${t.tiles[0].v} onay · ${t.tiles[2].v} açık NCR` };
  };

  const groups = [...new Set(active.map((r) => groupOf.get(r.id) ?? 'Grupsuz'))].sort((a, b) => a.localeCompare(b, 'tr'));
  const inGroup = (g: string) => active.filter((r) => (groupOf.get(r.id) ?? 'Grupsuz') === g);

  const firm = access.top ? total(active) : hidden();
  nodes.push({ id: 'f', parent: null, level: 'Firma', title: orgName || 'Firma', line: `${active.length} aktif proje`, ...firm,
    lists: access.top ? [{ title: 'Gruplar', items: groups.map((g) => childRow(`g:${g}`, g, inGroup(g))) }, ...firm.lists] : [],
    link: access.top ? { href: '/app/management', label: 'Tüm projeler panosu' } : undefined });

  for (const g of groups) {
    const rows = inGroup(g);
    const t = access.top ? total(rows) : hidden();
    nodes.push({ id: `g:${g}`, parent: 'f', level: 'Grup', title: g, line: `${rows.length} proje`, ...t,
      lists: access.top ? [{ title: 'Projeler', items: rows.map((r) => childRow(r.id, r.name, [r])) }, ...t.lists] : [] });

    for (const r of rows) {
      const full = access.project(r.id), proc = access.procurement(r.id);
      const ids = new Set([r.id]);
      const invs = ((inv.data ?? []) as { project_id: string; status: string }[]).filter((i) => i.project_id === r.id);
      const invEx = invs.filter((i) => i.status === 'exception').length;
      const rfqOpen = (rfq.data ?? []).filter((x: any) => x.project_id === r.id).length;
      const nShip = ships.filter((x) => x.project_id === r.id).length;
      const wait = d.waiting.filter((w) => w.project === r.job_no);
      const depts: { key: string; title: string; show: boolean; tone: CardTone; main: string; tiles: Tile[]; lists: OrgNode['lists']; link: { href: string; label: string } }[] = [
        { key: 'sa', title: 'Satın alma', show: proc, tone: r.poWait ? 'warn' : 'ok', main: `${r.mrOpen} açık talep`,
          tiles: [{ v: String(r.mrOpen), l: 'Açık talep' }, { v: String(rfqOpen), l: 'Açık teklif talebi' }, { v: String(r.poWait), l: 'Onayda sipariş', tone: r.poWait ? 'warn' : undefined }],
          lists: [{ title: 'Karar bekleyenler', empty: 'Onay bekleyen talep ve sipariş yok.', items: waitItems(wait.filter((w) => w.kind !== 'Hakediş')) }, deliveries(ids)],
          link: { href: `/app/management/${r.id}/purchasing`, label: 'Satın alma panosu' } },
        { key: 'lo', title: 'Lojistik', show: full, tone: 'ok', main: `${onWay(ids)} sevkiyat yolda`,
          tiles: [{ v: String(onWay(ids)), l: 'Yolda sevkiyat' }, { v: String(nShip), l: 'Sevkiyat kaydı' }], lists: [deliveries(ids)],
          link: { href: '/app/mod/logistics', label: 'Lojistik modülü' } },
        { key: 'ma', title: 'Maliyet', show: full, tone: (r.usedPct ?? 0) > 100 || invEx ? 'danger' : (r.usedPct ?? 0) > 90 ? 'warn' : 'ok', main: r.usedPct == null ? 'Bütçe yok' : `Bütçe %${r.usedPct}`,
          tiles: [{ v: String(invs.length), l: 'İşlem bekleyen fatura' }, { v: String(invEx), l: 'Uyumsuz fatura', tone: invEx ? 'danger' : undefined }, { v: String(r.hkWait), l: 'Onayda hakediş', tone: r.hkWait ? 'warn' : undefined }],
          lists: [{ title: 'Onay bekleyen hakediş', empty: 'Onay bekleyen hakediş yok.', items: waitItems(wait.filter((w) => w.kind === 'Hakediş')) }],
          link: { href: '/app/cost', label: 'Maliyet modülü' } },
        { key: 'ka', title: 'Kalite', show: full, tone: r.ncrLate ? 'danger' : 'ok', main: `${r.ncrOpen} açık NCR`,
          tiles: [{ v: String(r.ncrOpen), l: 'Açık NCR' }, { v: String(r.ncrLate), l: 'Termini geçmiş', tone: r.ncrLate ? 'danger' : undefined }], lists: [],
          link: { href: '/app/site/ncr', label: 'NCR listesi' } },
      ];
      for (const m of mods.filter((m) => !OWN.includes(m.key))) {
        const project = m.key in PROJECT_MODS;
        const tiles: Tile[] = project ? PROJECT_MODS[m.key].map((label) => ({ v: String(counts.get(`${r.id}|${m.key}|${label}`) ?? 0), l: label })) : [];
        depts.push({ key: m.key, title: m.name, show: full || !project, tone: project ? 'ok' : 'muted',
          main: project ? `${tiles[0].v} ${PROJECT_MODS[m.key][0].toLocaleLowerCase('tr-TR')}` : 'Firma geneli', tiles,
          lists: project ? [] : [{ title: 'Modül', empty: `${m.desc} Bu modülün kayıtları projeye değil firmaya bağlı.`, items: [] }],
          link: { href: m.home, label: `${m.name} modülü` } });
      }
      const t = full ? total([r]) : hidden();
      const status = (x: CardTone) => (x === 'ok' ? 'Yolunda' : x === 'warn' ? 'İzle' : x === 'danger' ? 'Dikkat' : 'Modül');
      nodes.push({ id: r.id, parent: `g:${g}`, level: 'Proje', title: r.name, line: r.job_no, ...t,
        lists: full ? [{ title: 'Departmanlar', items: depts.map((x) => ({ node: `${r.id}:${x.key}`, label: x.title, right: x.main, tone: x.tone, sub: status(x.tone) })) }, ...t.lists] : [],
        link: full ? { href: `/app/management/${r.id}`, label: 'Proje panosu' } : undefined });
      for (const x of depts) {
        nodes.push({ id: `${r.id}:${x.key}`, parent: r.id, level: 'Departman', title: x.title,
          ...(x.show ? { line: x.main, tone: x.tone, status: status(x.tone), tiles: x.tiles, lists: x.lists, link: x.link, pct: x.key === 'ma' ? r.usedPct ?? undefined : undefined, budget: x.key === 'ma' ? (t as Partial<OrgNode>).budget : undefined } : { line: 'Yetki yok', ...hidden() }) });
      }
    }
  }
  return nodes;
}
