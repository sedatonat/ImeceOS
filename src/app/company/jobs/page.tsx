import { PageHead } from '@/components/Shell';
import { Empty, Section, Stat, StatGrid, StatusPill } from '@/components/ui';
import { requireOrg } from '@/lib/org';

type Row = { record_type: string; module: string; label: string; status: string; n: number; oldest_days: number };

/** Gölge takip: kişiyi değil işi izler. Açık işler, durumlarına ve en uzun bekleme süresine göre. */
export default async function OpenWork() {
  const { supabase, orgName } = await requireOrg();
  const [{ data, error }, { data: mods }] = await Promise.all([supabase.rpc('work_overview'), supabase.from('modules').select('code, name_tr')]);
  const rows = ((data ?? []) as Row[]).sort((a, b) => b.oldest_days - a.oldest_days || Number(b.n) - Number(a.n));
  const total = rows.reduce((a, r) => a + Number(r.n), 0);
  const stale = rows.filter((r) => r.oldest_days >= 7);
  return (
    <div>
      <PageHead title="İş takibi" kicker={orgName} />
      <div className="space-y-4 p-4 sm:p-6">
        <StatGrid cols={3}>
          <Stat label="Açık iş" value={total.toLocaleString('tr-TR')} />
          <Stat label="7 günden uzun bekleyen grup" value={stale.length} tone={stale.length ? 'warn' : 'ok'} />
          <Stat label="En uzun bekleme" value={`${rows[0]?.oldest_days ?? 0} gün`} sub={rows[0] ? `${rows[0].label} · ${rows[0].status}` : undefined} />
        </StatGrid>
        <Section title="Nerede bekliyor?" sub="Kişi bazında izleme yoktur; yalnız kayıtların durumu sayılır" pad={false}>
          {error && <Empty compact title="Bu raporu görme yetkiniz yok" />}
          {!error && !rows.length && <Empty compact title="Açık iş yok" />}
          {!!rows.length && (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Modül</th><th>Kayıt</th><th>Durum</th><th className="num">Adet</th><th className="num">En uzun bekleme (gün)</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={`${r.record_type}:${r.status}`}>
                    <td>{(mods ?? []).find((m) => m.code === r.module)?.name_tr ?? r.module}</td>
                    <td>{r.label}</td>
                    <td><StatusPill s={r.status} /></td>
                    <td className="num">{Number(r.n).toLocaleString('tr-TR')}</td>
                    <td className={`num ${r.oldest_days >= 7 ? 'font-semibold text-warn' : ''}`}>{r.oldest_days}</td>
                  </tr>))}</tbody>
              </table>
            </div>)}
        </Section>
        <p className="text-[12px] text-muted">Bekleme süresi son durum değişikliğinden sayılır; bu özellik gelmeden önceki kayıtlarda açılış tarihinden sayılır.</p>
      </div>
    </div>
  );
}
