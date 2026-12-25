import type { Tone } from '@/components/ui';
import type { RiskMove } from '@/lib/changes';
import { L, tx } from '@/lib/tx';

export const RISK_MOVE = L({ new: 'new on the list', up: 'grew bigger', down: 'got smaller', happened: 'came true', closed: 'no longer there' }) as Record<RiskMove['what'], string>;
export const RISK_TONE: Record<RiskMove['what'], Tone> = { happened: 'danger', new: 'warn', up: 'warn', down: 'ok', closed: 'muted' };
/** "20 days later", "5 days earlier". */
export const daysText = (n: number) => (n === 0 ? tx('did not move') : n > 0 ? tx('{n} days later', { n }) : tx('{n} days earlier', { n: -n }));
/** A plus in front of what grew; a minus stands there already. */
export const signed = (text: string, v: number) => (v > 0 ? `+${text}` : text);
