// Sağlayıcı kaydı (composition root'un bir parçası). Yeni entegratör buraya bir satırla eklenir: README.md.
// Provider registry. Secrets are read from the server environment only, never from the database.
import { EdocError, type EdocProvider, type EdocSettings, type ProviderCredentials } from '../port';
import { createMockProvider } from './mock';

export type ProviderInfo = { code: string; label: string; needsKeys: boolean };

/** Ekrandaki seçim listesi. Gerçek bir entegratör eklendiğinde buraya da yazılır. */
export const PROVIDERS: ProviderInfo[] = [
  { code: 'mock', label: 'Deneme sağlayıcısı (GİB\'e gitmez)', needsKeys: false },
];

type Factory = (s: EdocSettings, creds: ProviderCredentials) => EdocProvider;
const FACTORIES: Record<string, Factory> = {
  // örnek: foo: (s, c) => createFooProvider({ baseUrl: c.url, username: c.username, password: c.password, testMode: s.test_mode }),
};

/**
 * Ortamdan anahtarları okur. Anahtarlar bir kuruluşa bağlıdır: <PREFIX>_ORG_ID bu kuruluşun kimliği olmalı;
 * böylece bir kuruluş yöneticisi başka kuruluşun anahtar ön ekini yazarak onun hesabını kullanamaz.
 */
export function readCredentials(s: EdocSettings, env: Record<string, string | undefined> = process.env): ProviderCredentials {
  const p = s.env_prefix;
  if (!p || !/^EDOC_[A-Z0-9_]{2,40}$/.test(p)) throw new EdocError('Ortam değişkeni ön eki tanımlı değil (ör. EDOC_FIRMA).', false, 'CONFIG');
  const get = (k: string) => env[`${p}_${k}`];
  if (get('ORG_ID') !== s.org_id) throw new EdocError(`${p}_ORG_ID bu kuruluşun kimliğiyle aynı değil; sunucu yöneticisine başvurun.`, false, 'CONFIG');
  const url = get(s.test_mode ? 'TEST_URL' : 'URL') ?? '', username = get('USERNAME') ?? '', password = get('PASSWORD') ?? '';
  const missing = [!url && (s.test_mode ? 'TEST_URL' : 'URL'), !username && 'USERNAME', !password && 'PASSWORD'].filter(Boolean);
  if (missing.length) throw new EdocError(`Sunucuda eksik ortam değişkeni: ${missing.map((m) => `${p}_${m}`).join(', ')}`, false, 'CONFIG');
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (k.startsWith(p + '_X_') && v) extra[k.slice(p.length + 3)] = v;
  return { url, username, password, extra };
}

export function providerFor(s: EdocSettings | null | undefined, orgId: string): EdocProvider {
  const set: EdocSettings = s ?? { org_id: orgId, provider: 'mock', test_mode: true, env_prefix: null, sender_vkn: null, sender_name: null, tax_office: null, street: null, district: null, city: null, invoice_prefix: 'IME', archive_prefix: 'IMA', despatch_prefix: 'IMI' };
  if (set.provider === 'mock') return createMockProvider({ testMode: true });
  const f = FACTORIES[set.provider];
  if (!f) throw new EdocError(`"${set.provider}" sağlayıcısı bu kurulumda yok.`, false, 'CONFIG');
  return f(set, readCredentials(set));
}
