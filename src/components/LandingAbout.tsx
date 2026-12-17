// Plain text under the landing screen, so search engines can tell what ImeceOS is. Claim only what exists.
const TEXT = {
  en: {
    h: 'Free, open source ERP for construction and EPC companies',
    p: 'ImeceOS is an opensource ERP under the Apache 2.0 licence. There is no licence fee: run it on your own accounts, change the code and keep your data. Hosting services you choose may charge for their own plans.',
    items: [
      ['Supply chain', 'Material requests, RFQs and bid comparison, purchase orders, supplier register, expediting, logistics map, warehouse and stock.'],
      ['Projects and site', 'Tasks, planning, daily site reports, equipment, HSE, QA/QC with non-conformance reports.'],
      ['Documents', 'Document control with transmittals, workflows and supplier document registers.'],
      ['Money and people', 'Cost and finance, accounting, HR, payroll and IT.'],
    ],
    aiH: 'ERP with AI: on the roadmap',
    ai: 'AI features are planned, not available yet. The rule we design them by: AI proposes, a person approves, and it follows the same permissions as the user.',
    more: 'Read the code and install guide on GitHub',
  },
  tr: {
    h: 'İnşaat ve EPC firmaları için ücretsiz, açık kaynak ERP',
    p: 'ImeceOS, Apache 2.0 lisanslı açık kaynak bir ERP. Lisans ücreti yok: kendi hesaplarınızda çalıştırın, kodu değiştirin, veriniz sizde kalsın. Seçtiğiniz barındırma hizmetleri kendi paketleri için ücret alabilir.',
    items: [
      ['Tedarik zinciri', 'Malzeme talebi, teklif toplama ve karşılaştırma, satınalma siparişi, tedarikçi kaydı, takip, lojistik haritası, ambar ve stok.'],
      ['Proje ve saha', 'Görevler, planlama, günlük saha raporu, ekipman, İSG, uygunsuzluk raporlu kalite kontrol.'],
      ['Doküman', 'Transmittal, iş akışı ve tedarikçi doküman kaydıyla doküman kontrol.'],
      ['Para ve insan', 'Maliyet ve finans, muhasebe, insan kaynakları, bordro ve BT.'],
    ],
    aiH: 'Yapay zekâlı ERP: yol haritasında',
    ai: 'Yapay zekâ özellikleri planlandı, henüz yok. Tasarım kuralımız: yapay zekâ önerir, insan onaylar; kullanıcıyla aynı yetkilere uyar.',
    more: 'Kodu ve kurulum anlatımını GitHub’da okuyun',
  },
};

export default function LandingAbout({ lang }: { lang: 'tr' | 'en' }) {
  const t = TEXT[lang];
  return (
    <section lang={lang} className="mx-auto max-w-3xl px-6 py-16 text-[15px] leading-relaxed">
      <h2 className="text-2xl font-semibold text-ink">{t.h}</h2>
      <p className="mt-3 text-muted">{t.p}</p>
      <dl className="mt-8 grid gap-6 sm:grid-cols-2">
        {t.items.map(([name, text]) => (
          <div key={name}><dt className="font-semibold text-ink">{name}</dt><dd className="mt-1 text-muted">{text}</dd></div>
        ))}
      </dl>
      <h2 className="mt-10 text-lg font-semibold text-ink">{t.aiH}</h2>
      <p className="mt-2 text-muted">{t.ai}</p>
      <p className="mt-8"><a className="text-gold underline" href="https://github.com/sedatonat/ImeceOS" target="_blank" rel="noreferrer">{t.more}</a></p>
    </section>
  );
}
