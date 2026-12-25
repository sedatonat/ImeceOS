// Read and understood (0168): who has to know a document, and who confirmed it. Pure functions, no I/O here.
import type { Tone } from '@/components/ui';
import { L } from './tx';

export type ReadDoc = { document_id: string; number: string; title: string; doc_type: string | null; project_id: string; revision_id: string | null; rev: string | null; valid_on: string | null; need: number; done: number; late: number; due_on: string | null; newer: string | null };
export type Reader = { id: string; user_id: string | null; name: string | null; title: string | null; crew: string | null; asked_on: string; due_on: string; done_at: string | null; how: 'screen' | 'paper' | null; people: number | null; note: string | null; opened: boolean };
export type MyRead = { id: string; document_id: string; number: string; title: string; rev: string | null; project_id: string; asked_on: string; due_on: string; opened: boolean; note: string | null };

export type ReadState = 'late' | 'open' | 'none' | 'done';
export const READ_STATE: Record<ReadState, string> = L({ late: 'Somebody is late', open: 'Being read', none: 'Not valid yet', done: 'Everybody confirmed' });
export const READ_TONE: Record<ReadState, Tone> = { late: 'danger', open: 'gold', none: 'muted', done: 'ok' };
export const readState = (d: Pick<ReadDoc, 'need' | 'done' | 'late'>): ReadState => (!d.need ? 'none' : d.done >= d.need ? 'done' : d.late ? 'late' : 'open');
const ORDER: ReadState[] = ['late', 'open', 'none', 'done'];
/** Late ones first, then what is due next. */
export const sortReads = <T extends ReadDoc>(list: T[]) => [...list].sort((a, b) => ORDER.indexOf(readState(a)) - ORDER.indexOf(readState(b)) || (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || a.number.localeCompare(b.number));
/** Documents that change how people work: these are worth a confirmation. */
export const WORK_TYPES = ['MS', 'PRC'];
