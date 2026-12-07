import { redirect } from 'next/navigation';
export default function Old({ searchParams }: { searchParams: Record<string, string | string[]> }) {
  const p = new URLSearchParams();
  Object.entries(searchParams).forEach(([k, v]) => (Array.isArray(v) ? v : [v]).forEach((x) => p.append(k === 'vdr' ? 'sd' : k, x)));
  redirect(`/app/dcc/workflows/new?${p.toString()}`);
}
