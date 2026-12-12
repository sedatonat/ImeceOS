# Task Management (Jira mantığı) · kurulum ve yapı

Tasarım ve kararlar: ERP projesindeki `claude/task-management-jira.md` ve `SOPS008XA/KARARLAR.md` (T-01…T-08).
Tıklanabilir tasarım demosu: `docs/demo/task-management.html` (tarayıcıda açılır, sunucu gerekmez).

## Kurulum
1. `supabase/migrations/0024_tasks.sql` çalıştır (tekrar çalıştırılabilir). Eski kayıtlar aktarılır:
   koordinasyon kartları → görev (`source = coord`), rutin şablonları → tekrar kuralı, toplantı aksiyonları → ACT görevi.
   Eski tablolar silinmez.
2. Demo için: `supabase/seed_tasks.sql` (10001-PRC, 10001-SITE, 10002-LOG alanları; onayda bekleyen PO, alt görevler, toplantı, tekrar eden görevler).
3. Zamanlanmış iş: `supabase/migrations/0025_tasks_pg_cron.sql` — veritabanında pg_cron ile saatte bir `tm_run_cron()`
   (tekrar eden görevleri açar, termin / gecikme / durgunluk bildirimi). Gizli anahtar gerekmez; on-prem'de de aynı (K-03).
   Yedek yol: `GET /api/cron/tasks` + `Authorization: Bearer <CRON_SECRET>` başlığı (SUPABASE_SERVICE_ROLE_KEY gerekir; vercel.json'a eklenmedi).

## Ekranlar (`/app/tasks`)
| Yol | Ne |
|---|---|
| `/app/tasks` | Benim işlerim: bana atanan, geciken, onayımı bekleyen, takip ettiklerim |
| `/app/tasks/spaces` | Alanlar (proje × departman, T-06) ve yeni alan |
| `/app/tasks/s/<KEY>` | Pano: sürükle-bırak; geçiş kuralları sunucuda; WIP; hızlı filtre; kulvar |
| `/app/tasks/s/<KEY>/settings` | Lider, ekip, WIP, dönem anahtarı, üyeler ve rolleri |
| `/app/tasks/i/<KEY-N>` | Görev detayı: geçişler, onay, alt görev, checklist, bağlantı, ERP kayıtları, yorum, geçmiş |
| `/app/tasks/new` | Görev oluştur |
| `/app/tasks/search?q=` | TQL sorgu + kayıtlı filtre (liste görünümü) |
| `/app/tasks/approvals` | Onaylarım |
| `/app/tasks/recurring` | Tekrar eden görevler + uyum |
| `/app/tasks/meetings` | Toplantılar ve aksiyonlar |
| `/app/tasks/delegations` | Vekâlet (izin) — onay adımı vekile düşer |
| `/app/tasks/workflows` | İş akışları: durum diyagramı, geçiş kuralları |

Eski adresler (`/app/rutin…`, `/app/takip/koordinasyon…`) yeni sayfalara yönlenir (T-08).

## Veri modeli
`tm_statuses`, `tm_workflows`, `tm_transitions` (conditions / validators / post / screen / approval), `tm_work_types`,
`tm_spaces`, `tm_space_members`, `tm_items` (anahtar tetikleyiciyle: `<SPACE>-<n>`), `tm_item_assignees`, `tm_watchers`,
`tm_links`, `tm_record_links` (WPS, CC, ITM, MR, RFQ, PO, SHP, TRP, NCR …), `tm_checklist`, `tm_comments`, `tm_history` (yalnız ekleme),
`tm_approvals`, `tm_recurrences`, `tm_meetings`, `tm_filters`.

## Kod
- `src/lib/tasks.ts` — sabitler, TQL ayrıştırıcı ve bellek içi çalıştırıcı, tekrar kuralı hesabı (istemci + sunucu).
- `src/lib/tasks-server.ts` — katalog, alan rolü, geçiş motoru (koşul → doğrulayıcı → onay → durum → sonrası), bildirim, tekrar.
- `src/app/app/tasks/actions.ts` — server action'lar.

## Bilinen sınırlar (sıradaki aşamalar)
- İş akışı editörü yok: akışlar migration'daki tablolardan gelir, değişiklik SQL ile (v2).
- TQL'de OR yok; sorgu bellekte çalışır (5.000 görev sınırı). Görev sayısı büyüyünce SQL'e çevrilecek.
- Zaman çizelgesi (Gantt), iş yükü, dönem (sprint) ekranı, otomasyon editörü, dashboard: v2–v3.
- External rolü (T-07) RLS'te var; DCC firma üyeliğiyle birleştirme açık (D-13).
