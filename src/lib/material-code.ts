import { tx } from './tx';

/*
 * Material codes come from malzemekodu.com. ImeceOS sends the description of one material and receives its code;
 * the category structure and the code list of that site are neither asked for nor stored here.
 */
const API = 'https://malzemekodu.com/api/v1';
/** Written on the stock code, so that only codes from there are asked about again. */
export const CODE_SOURCE = 'malzemekodu.com';

export type CodeRequest = { text: string; product?: string; details?: Record<string, string>; confirm?: boolean };
export type CodeDetail = { name: string; example: string | null; options: string[] | null; problem: string | null };
export type CodeAnswer =
  | { status: 'ready'; code: string; title: string; unit: string | null; approved: boolean; isNew: boolean; ignored: string[] }
  | { status: 'question'; need: 'product'; products: string[] }
  | { status: 'question'; need: 'details'; title: string; details: CodeDetail[] }
  | { status: 'question'; need: 'confirm'; title: string; ignored: string[] }
  | { status: 'unknown' }
  | { status: 'failed'; message: string };

export const codesConnected = () => !!process.env.MALZEMEKODU_API_KEY;

/** Units that have another code on that site. The rest have the same code on both sides. */
const UNIT: Record<string, string> = { TNE: 'TON', L: 'LT', RO: 'RL', PK: 'PKT', HUR: 'HR', LS: 'LOT' };
export const ownUnit = (unit: string | null | undefined) => (unit ? UNIT[unit] ?? unit : null);

function refusal(status: number, message?: string): string {
  if (status === 401) return tx('malzemekodu.com did not accept the key. An administrator has to renew it.');
  if (status === 429) return tx('The daily allowance of malzemekodu.com is used up. Try again tomorrow.');
  if (status === 422 && message) return message; // a sentence written for the person who asked
  return tx('malzemekodu.com cannot answer right now. Try again in a few minutes.');
}

async function call(path: string, init: RequestInit = {}, seconds = 20): Promise<{ data?: any; error?: string; left?: number }> {
  const key = process.env.MALZEMEKODU_API_KEY?.trim();
  if (!key) return { error: tx('The connection to malzemekodu.com is not set up yet.') };
  try {
    const res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(seconds * 1000) });
    const data = await res.json().catch(() => null);
    const left = res.headers.get('x-ratelimit-remaining');
    return res.ok && data ? { data, ...(left && { left: Number(left) }) } : { error: refusal(res.status, data?.message) };
  } catch {
    return { error: refusal(503) };
  }
}

const words = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** `company`: name of the company that asks. The site keeps it with a code that is made for the first time. */
export async function askForCode({ text, product, details, confirm }: CodeRequest, company: string): Promise<CodeAnswer> {
  const { data: d, error } = await call('/codes', { method: 'POST', body: JSON.stringify({ text, requester: company, ...(product && { product }), ...(details && { details }), ...(confirm && { confirm }) }) });
  if (error) return { status: 'failed', message: error };
  if (d.status === 'unknown') return { status: 'unknown' };
  if (d.status === 'ready' && /^[0-9A-Z]{7}$/.test(d.code ?? '')) return { status: 'ready', code: d.code, title: String(d.title), unit: ownUnit(d.unit), approved: d.state === 'approved', isNew: d.new === true, ignored: words(d.ignored) };
  if (d.status === 'question' && d.need === 'product') return { status: 'question', need: 'product', products: words(d.products) };
  if (d.status === 'question' && d.need === 'confirm') return { status: 'question', need: 'confirm', title: String(d.title), ignored: words(d.ignored) };
  if (d.status === 'question' && d.need === 'details' && Array.isArray(d.details)) {
    return { status: 'question', need: 'details', title: String(d.title), details: d.details.map((x: any) => ({ name: String(x.name), example: x.example ?? null, options: Array.isArray(x.options) ? words(x.options) : null, problem: x.problem ?? null })) };
  }
  return { status: 'failed', message: refusal(503) };
}

/** Where codes stand that waited for approval: 'approved', 'closed' (refused or withdrawn) or 'draft' (still waiting). At most 100 at once. */
export async function codeStates(codes: string[]): Promise<{ states?: Map<string, 'approved' | 'closed' | 'draft'>; error?: string }> {
  const { data, error } = await call(`/codes?codes=${codes.join(',')}`);
  if (error) return { error };
  return { states: new Map(((data.results ?? []) as any[]).map((r) => [String(r.code), r.state === 'approved' ? 'approved' : r.state === 'pending' ? 'draft' : 'closed'])) };
}

export type Found = { code: string; title: string; unit: string | null };
/** Lines in one question to the site. */
export const MAX_LINES = 100;
/**
 * A list of materials, each described in one line. For a line the site gives the code of exactly that material, or, where the line
 * leaves something open, the first codes that fit; `exact` tells which. No new code is made. Each line counts as one question; `left`: questions left today.
 */
export async function matchLines(lines: string[]): Promise<{ found?: { exact: boolean; codes: Found[] }[]; left?: number; error?: string }> {
  const { data, error, left } = await call('/match', { method: 'POST', body: JSON.stringify({ lines }) }, 40);
  if (error) return { error };
  if (!Array.isArray(data.results) || data.results.length !== lines.length) return { error: refusal(503) };
  return { left, found: data.results.map((r: any) => {
    const reading = r.match === 'full' ? r.results?.[0]?.reading : null;
    const codes: Found[] = ((reading?.codes?.items ?? []) as any[]).filter((x) => /^[0-9A-Z]{7}$/.test(x?.code ?? '') && x.title)
      .map((x) => ({ code: x.code, title: String(x.title).slice(0, 300), unit: ownUnit(x.unit) }));
    const own = codes.filter((x) => x.code === reading?.item);
    // A word against the material found, or a detail that disagrees: better no code than a wrong one.
    return reading?.conflicts?.length ? { exact: false, codes: [] } : own.length ? { exact: true, codes: own } : { exact: false, codes };
  }) };
}
