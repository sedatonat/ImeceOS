import { redirect } from 'next/navigation';

/** Workflows moved to admin settings (Jira: Settings › Work items › Workflows). */
export default function Workflows({ searchParams }: { searchParams: { w?: string; t?: string } }) {
  const p = new URLSearchParams({ tab: 'workflows', ...(searchParams.w ? { w: searchParams.w } : {}), ...(searchParams.t ? { t: searchParams.t } : {}) });
  redirect(`/app/tasks/admin?${p}`);
}
