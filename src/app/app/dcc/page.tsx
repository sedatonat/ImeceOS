import { redirect } from 'next/navigation';

// The DCC entry page is the "My Tasks" screen, as in Aconex.
export default function DccHome() {
  redirect('/app/dcc/tasks');
}
