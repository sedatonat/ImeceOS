import { redirect } from 'next/navigation';

/** T-08: eski sayfa kaldırıldı; görev yönetimine (Jira mantığı) taşındı. Eski bağlantılar çalışsın diye yönlendirilir. */
export default function Moved() {
  redirect('/app/tasks/delegations');
}
