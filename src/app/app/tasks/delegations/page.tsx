import { redirect } from 'next/navigation';

/** Delegation moved to personal settings (Jira: Settings › Personal settings). */
export default function Delegations() { redirect('/app/tasks/personal'); }
