import { redirect } from 'next/navigation';

// DCC girişi Aconex'teki gibi "Görevlerim" ekranıdır.
export default function DccHome() {
  redirect('/app/dcc/tasks');
}
