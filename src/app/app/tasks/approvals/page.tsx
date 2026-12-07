import { redirect } from 'next/navigation';

/** Onaylarım artık "Sana özel" sayfasının bir sekmesi (Jira: For you). */
export default function Approvals() { redirect('/app/tasks?tab=approvals'); }
