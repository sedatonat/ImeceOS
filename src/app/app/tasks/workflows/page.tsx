import { redirect } from 'next/navigation';

/** İş akışları yönetici ayarlarına taşındı (Jira: Settings › Work items › Workflows). */
export default function Workflows({ searchParams }: { searchParams: { w?: string; t?: string } }) {
  const p = new URLSearchParams({ tab: 'workflows', ...(searchParams.w ? { w: searchParams.w } : {}), ...(searchParams.t ? { t: searchParams.t } : {}) });
  redirect(`/app/tasks/admin?${p}`);
}
