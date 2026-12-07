import { redirect } from 'next/navigation';

/** Vekâlet kişisel ayarlara taşındı (Jira: Settings › Personal settings). */
export default function Delegations() { redirect('/app/tasks/personal'); }
