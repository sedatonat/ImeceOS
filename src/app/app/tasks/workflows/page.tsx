import { redirect } from 'next/navigation';

/** Workflows moved to admin settings (Jira: Settings › Work items › Workflows). */
export default async function Workflows(props: { searchParams: Promise<{ w?: string; t?: string }> }) {
  const searchParams = await props.searchParams;
  const p = new URLSearchParams({ tab: 'workflows', ...(searchParams.w ? { w: searchParams.w } : {}), ...(searchParams.t ? { t: searchParams.t } : {}) });
  redirect(`/app/tasks/admin?${p}`);
}
