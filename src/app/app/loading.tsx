/** Sayfa geçişinde anında görünen iskelet: menü yerinde kalır, içerik yüklenirken bu görünür. */
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Yükleniyor">
      <div className="border-b border-border px-6 py-5">
        <div className="h-3 w-56 rounded bg-surface-2" />
        <div className="mt-2 h-6 w-72 rounded bg-surface-2" />
      </div>
      <div className="grid gap-3 p-4 sm:p-6 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="card h-24" />)}
      </div>
    </div>
  );
}
