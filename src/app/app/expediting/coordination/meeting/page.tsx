import { redirect } from 'next/navigation';

/** T-08: the old page was removed; moved to task management (Jira logic). Redirects so old links keep working. */
export default function Moved() {
  redirect('/app/tasks/meetings');
}
