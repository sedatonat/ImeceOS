import { readNumber } from './form-number';
export const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);
export const num = (f: FormData, k: string) => readNumber(f.get(k)?.toString());
export const bool = (f: FormData, k: string) => f.get(k) === 'on' || f.get(k) === 'true';
