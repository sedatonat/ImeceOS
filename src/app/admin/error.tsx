'use client';
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="p-10">
      <p className="kicker">Beklenmeyen hata</p>
      <h1 className="mt-2 text-xl font-semibold">Bu ekran açılamadı.</h1>
      <p className="mt-2 text-sm text-muted">İşlem kaydedilmemiş olabilir. Sayfayı yenileyip tekrar deneyin; sürerse yöneticiye bildirin.</p>
      <div className="mt-4 flex gap-2"><button onClick={reset} className="btn-gold">Tekrar dene</button><a href="/app" className="btn-ghost">Modül seçimine dön</a></div>
    </div>
  );
}
