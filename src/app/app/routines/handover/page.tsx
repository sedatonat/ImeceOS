import { redirect } from 'next/navigation';

/** T-08: the old page was removed and moved to task management (Jira logic). Redirects so old links keep working. */
export default function Moved() {
  redirect('/app/tasks/delegations');
}
