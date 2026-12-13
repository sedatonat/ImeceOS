// Provider registry (part of the composition root). A new integrator is added here with one line: README.md. Secrets are read from the server environment only, never from the database.
import { tx, L } from '../../tx';
import { EdocError, type EdocProvider, type EdocSettings, type ProviderCredentials } from '../port';
import { createMockProvider } from './mock';

export type ProviderInfo = { code: string; label: string; needsKeys: boolean };

/** Choice list on screen. A real integrator is listed here too when added. */
export const PROVIDERS: ProviderInfo[] = L([
  { code: 'mock', label: 'Test provider (nothing is sent to GİB)', needsKeys: false },
]);

type Factory = (s: EdocSettings, creds: ProviderCredentials) => EdocProvider;
const FACTORIES: Record<string, Factory> = {
  // example: foo: (s, c) => createFooProvider({ baseUrl: c.url, username: c.username, password: c.password, testMode: s.test_mode }),
};

/**
 * Reads the secrets from the environment. They are bound to one organisation: <PREFIX>_ORG_ID must be its id,
 * so an organisation admin cannot use another organisation's account by typing its prefix.
 */
export function readCredentials(s: EdocSettings, env: Record<string, string | undefined> = process.env): ProviderCredentials {
  const p = s.env_prefix;
  if (!p || !/^EDOC_[A-Z0-9_]{2,40}$/.test(p)) throw new EdocError(tx('The environment variable prefix is not set (e.g. EDOC_COMPANY).'), false, 'CONFIG');
  const get = (k: string) => env[`${p}_${k}`];
  if (get('ORG_ID') !== s.org_id) throw new EdocError(tx("{var} does not match this organisation's id; contact the server administrator.", { var: `${p}_ORG_ID` }), false, 'CONFIG');
  const url = get(s.test_mode ? 'TEST_URL' : 'URL') ?? '', username = get('USERNAME') ?? '', password = get('PASSWORD') ?? '';
  const missing = [!url && (s.test_mode ? 'TEST_URL' : 'URL'), !username && 'USERNAME', !password && 'PASSWORD'].filter(Boolean);
  if (missing.length) throw new EdocError(tx('Environment variables missing on the server: {list}', { list: missing.map((m) => `${p}_${m}`).join(', ') }), false, 'CONFIG');
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (k.startsWith(p + '_X_') && v) extra[k.slice(p.length + 3)] = v;
  return { url, username, password, extra };
}

export function providerFor(s: EdocSettings | null | undefined, orgId: string): EdocProvider {
  const set: EdocSettings = s ?? { org_id: orgId, provider: 'mock', test_mode: true, env_prefix: null, sender_vkn: null, sender_name: null, tax_office: null, street: null, district: null, city: null, invoice_prefix: 'IME', archive_prefix: 'IMA', despatch_prefix: 'IMI' };
  if (set.provider === 'mock') return createMockProvider({ testMode: true });
  const f = FACTORIES[set.provider];
  if (!f) throw new EdocError(tx('Provider "{provider}" is not available in this installation.', { provider: set.provider }), false, 'CONFIG');
  return f(set, readCredentials(set));
}
