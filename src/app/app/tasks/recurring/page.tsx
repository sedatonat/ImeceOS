import { redirect } from 'next/navigation';

/** Tekrar eden görevler artık alan ayarlarında (Otomasyon); tüm alanların listesi yönetici ayarlarında. */
export default function Recurring() { redirect('/app/tasks/admin?tab=automation'); }
