import { redirect } from 'next/navigation';

/** My approvals is now a tab of the "For you" page (Jira: For you). */
export default function Approvals() { redirect('/app/tasks?tab=approvals'); }
