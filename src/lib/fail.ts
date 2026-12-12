import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { isRedirectError, getURLFromRedirectError } from 'next/dist/client/components/redirect';

/*
 * Hata ve başarı deseni (Blok 3 · kullanım kolaylığı)
 *
 * Sunucu eylemi bir işi yapamazsa `fail(…)` çağırır: kullanıcı geldiği sayfaya `?hata=` ile döner,
 * sayfanın üstünde kırmızı bant çıkar. `fail` ham veritabanı hatasını (benzersizlik, yabancı anahtar,
 * check, not null, RLS "row-level security", tarih/sayı biçimi) `humanError` ile sade Türkçeye çevirir;
 * kendi `raise exception` metinlerimiz ve zaten Türkçe yazılmış mesajlar olduğu gibi geçer. Bu yüzden
 * eylemlerde `fail(error.message)` ya da doğrudan `fail(error)` yazmak yeterlidir.
 * İş başarılıysa eylem `ok('Kaydedildi')` ile biter: kullanıcı `?ok=` ile döner, kabuktaki ortak
 * `OkBanner` yeşil bandı gösterir. Dokunamadığımız (başka dosyadaki) bir eylemi sarmak için
 * `withOk(() => eylem(f), 'mesaj')` kullanılır: eylem kendi yönlendirmesini yaparsa adresine `ok`
 * eklenir, `hata` ile dönerse dokunulmaz. Form verisi kaybolmaz: kabuktaki `FormKeeper`
 * (ErrorBanner.tsx) gönderilen formun alanlarını tarayıcı oturumunda (sessionStorage) tutar; sayfa
 * `?hata=` ile dönerse alanları geri doldurur, `?ok=` ile dönerse taslağı siler ve `data-reset`
 * işaretli formu boşaltır. Parola, dosya ve gizli alanlar saklanmaz; bir formu dışarıda bırakmak
 * için `data-nodraft` eklenir.
 */

type DbErr = { message?: string; code?: string; details?: string | null; hint?: string | null };

/** Bilinen kısıt adları → kullanıcının anlayacağı cümle. Yeni kısıt eklendikçe buraya yazılır. */
const CHECKS: [RegExp, string][] = [
  [/amount/i, 'Tutar sıfırdan büyük olmalı.'],
  [/qty|quantity/i, 'Miktar sıfırdan büyük olmalı.'],
  [/description/i, 'Açıklama boş bırakılamaz.'],
  [/date|_on_/i, 'Tarih kurala uymuyor (ör. bitiş başlangıçtan önce olamaz).'],
  [/status/i, 'Bu durum değeri geçerli değil.'],
  [/category|type/i, 'Seçilen tür geçerli değil.'],
];

const FIELD: Record<string, string> = {
  number: 'numara', code: 'kod', job_no: 'iş numarası', tax_no: 'vergi numarası', email: 'e-posta', name: 'ad',
  title: 'başlık', project_id: 'proje', vendor_id: 'tedarikçi', report_date: 'tarih', item_no: 'kalem numarası',
};
const fieldName = (c?: string) => (c ? FIELD[c] ?? c.replace(/_/g, ' ') : '');

/**
 * Ham veritabanı / ağ hatasını sade Türkçeye çevirir. Tanınmayan metin aynen döner
 * (kendi `raise exception` mesajlarımız ve zaten Türkçe yazılmış uyarılar böylece korunur).
 */
export function humanError(e: unknown): string {
  if (e == null) return 'İşlem yapılamadı.';
  const err: DbErr = typeof e === 'string' ? { message: e } : e instanceof Error ? { message: e.message } : (e as DbErr);
  const m = String(err.message ?? '').trim();
  const code = err.code ?? '';
  const det = `${m} ${err.details ?? ''}`;

  if (code === '23505' || /duplicate key value/i.test(m)) {
    const k = /Key \(([^)]+)\)=\(([^)]*)\)/.exec(det);
    if (k) {
      const cols = k[1].split(',').map((s) => s.trim());
      const vals = k[2].split(',').map((s) => s.trim());
      const i = cols.length - 1, col = cols[i] === 'org_id' && i > 0 ? cols[i - 1] : cols[i];
      const v = vals[cols.indexOf(col)] ?? '';
      return `Bu ${fieldName(col)} zaten kullanılıyor${v && v.length < 60 ? ` (${v})` : ''}. Farklı bir değer girin ya da mevcut kaydı açın.`;
    }
    return 'Aynı bilgilerle bir kayıt zaten var. Farklı bir değer girin ya da mevcut kaydı açın.';
  }
  if (code === '23503' || /violates foreign key constraint/i.test(m)) {
    if (/update or delete on table/i.test(m) || /is still referenced/i.test(det)) return 'Bu kayıt başka kayıtlarda kullanılıyor; silinemez. Önce bağlı kayıtları kaldırın ya da kaydı pasife alın.';
    return 'Seçilen bağlı kayıt bulunamadı (silinmiş ya da başka kuruluşa ait olabilir). Listeden yeniden seçin.';
  }
  if (code === '23514' || /violates check constraint/i.test(m)) {
    const c = /constraint "([^"]+)"/.exec(m)?.[1] ?? '';
    const hit = CHECKS.find(([re]) => re.test(c));
    return hit ? hit[1] : 'Girilen değerlerden biri kurala uymuyor. Tutar, miktar ve tarih alanlarını kontrol edin.';
  }
  if (code === '23502' || /null value in column/i.test(m)) {
    const c = /column "([^"]+)"/.exec(m)?.[1];
    return `Zorunlu alan boş${c ? `: ${fieldName(c)}` : ''}.`;
  }
  if (code === '42501' || /row-level security|permission denied for/i.test(m)) return 'Bu işlem için yetkiniz yok. Gerekiyorsa yöneticinizden rolünüze eklemesini isteyin.';
  if (code === 'PGRST116' || /JSON object requested, multiple \(or no\) rows/i.test(m)) return 'Kayıt bulunamadı ya da görme yetkiniz yok.';
  if (code === '22P02' || /invalid input syntax/i.test(m)) return 'Bir alanın biçimi geçersiz (sayı, tarih ya da seçim). Alanları kontrol edin.';
  if (code === '22007' || code === '22008' || /date\/time field value out of range|invalid input value for enum/i.test(m)) return 'Tarih ya da seçim değeri geçersiz.';
  if (code === '22003' || /numeric field overflow/i.test(m)) return 'Sayı çok büyük; değeri kontrol edin.';
  if (/JWT expired|invalid JWT|Auth session missing/i.test(m)) return 'Oturumunuzun süresi doldu. Sayfayı yenileyip yeniden giriş yapın.';
  if (/^(TypeError: )?fetch failed|ECONNREFUSED|ETIMEDOUT/i.test(m)) return 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin; girdiğiniz bilgiler korunur.';
  if (/payload too large|body exceeded/i.test(m)) return 'Dosya çok büyük. Daha küçük bir dosya seçin.';
  return m || 'İşlem yapılamadı.';
}

/** Geldiği sayfanın yolu (+ sorgu), `hata` ve `ok` temizlenmiş. */
function backUrl(): string {
  const ref = headers().get('referer') || '/app';
  let u: URL;
  try { u = new URL(ref); } catch { u = new URL('https://x/app'); }
  return u.pathname + u.search;
}
const withParam = (to: string, k: 'ok' | 'hata', msg: string) => {
  const u = new URL(to, 'https://x');
  u.searchParams.delete('hata'); u.searchParams.delete('ok');
  u.searchParams.set(k, msg.slice(0, 300));
  return u.pathname + u.search;
};

/** Kullanıcıya gösterilecek hata: geldiği sayfaya ?hata= ile geri döner. Ham veritabanı hatası anlaşılır Türkçeye çevrilir. */
export function fail(msg: unknown): never {
  redirect(withParam(backUrl(), 'hata', humanError(msg)));
}

/** Başarı: `to` (yoksa geldiği sayfa) adresine ?ok= ile döner; kabuktaki yeşil bant mesajı gösterir. */
export function ok(msg: string, to?: string): never {
  redirect(withParam(to ?? backUrl(), 'ok', msg));
}

/**
 * Başka dosyadaki bir eylemi başarı mesajıyla sarar. Eylem kendisi yönlendirirse (ör. yeni kaydın sayfası)
 * o adrese `ok` eklenir; `?hata=` ile dönerse ya da başka bir hata fırlatırsa dokunulmaz.
 */
export async function withOk(run: () => Promise<unknown>, msg: string, to?: string): Promise<never> {
  try {
    await run();
  } catch (e) {
    if (isRedirectError(e)) {
      const url = getURLFromRedirectError(e);
      if (url && !/[?&]hata=/.test(url)) redirect(withParam(url, 'ok', msg));
    }
    throw e;
  }
  ok(msg, to);
}
