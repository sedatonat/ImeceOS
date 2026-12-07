export const str = (f: FormData, k: string) => (f.get(k)?.toString().trim() || null);
export const num = (f: FormData, k: string) => {
  const v = f.get(k)?.toString().replace(/\s/g, '').replace(',', '.').trim();
  return v ? Number(v) : null;
};
export const bool = (f: FormData, k: string) => f.get(k) === 'on' || f.get(k) === 'true';
