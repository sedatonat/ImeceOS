// "Why can't I do this?" (0136): the link from a refused action, and which permission groups belong to a module.
import { fmtDay } from './format';
import { tx } from './tx';

// Modules of the menu → groups of the permission list, where the names differ or one module uses several.
const MODULES: Record<string, string[]> = { supply: ['procurement', 'logistics', 'warehouse'], procurement: ['procurement', 'anaveri'], wms: ['warehouse', 'anaveri'], equipment: ['equipment'], anaveri: ['anaveri', 'core'] };
export const modulesOf = (app: string) => MODULES[app] ?? [app];

/** Where the banner of a refused action leads: to the permission named in the message, else to the permissions of the page. Null when the refusal is about something else. */
export function whyLink(message: string, path: string): string | null {
  const key = /\(([a-z]+(?:\.[a-z0-9_]+){2})\)\s*$/.exec(message)?.[1];
  if (key) return `/app/why?p=${encodeURIComponent(key)}`;
  return /not authori[sz]ed|(do not|don't) have (the )?permission|row-level security|permission denied|yetkiniz yok|yetkin yok|yetkili değil/i.test(message) ? `/app/why?from=${encodeURIComponent(path)}` : null;
}

export type Why = { key: string; module: string; name_en: string; name_tr: string; allowed: boolean; reason: string; detail: string | null; read_only: boolean; people: string[]; count: number; givers: string[]; asked: { status: 'open' | 'given' | 'refused'; at: string; answer: string | null; decided_at: string | null; by: string | null } | null };

/** The reason in one sentence. */
export function reasonText(w: { allowed: boolean; reason: string; detail: string | null }): string {
  if (w.allowed) return w.reason === 'granted_to_person' ? tx('Opened for you personally: {d}', { d: w.detail ?? '' }) : w.reason === 'admin_view' ? tx('Administrators can see everything.') : tx('Comes with your role {d}.', { d: w.detail ?? '' });
  return w.reason === 'no_rule' ? tx('Your role does not include this action.')
    : w.reason === 'denied_to_person' ? tx('This action was closed for you personally: {d}', { d: w.detail ?? '' })
    : w.reason === 'module_off' ? tx('This module is switched off for the company.')
    : w.reason === 'not_member' ? tx('You are not an active member of this company.')
    : w.reason === 'account_inactive' ? tx('Your account is not active.')
    : tx('This action is not open to you.');
}
export const askedText = (a: NonNullable<Why['asked']>) =>
  a.status === 'open' ? tx('You asked for it on {d}; no answer yet.', { d: fmtDay(a.at) }) : a.status === 'given' ? tx('Your request was accepted on {d} by {who}.', { d: fmtDay(a.decided_at), who: a.by }) : tx('Your request was refused on {d} by {who}.', { d: fmtDay(a.decided_at), who: a.by });
