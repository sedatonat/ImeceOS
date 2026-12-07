import { requireActive } from '@/lib/session';
import MeetingsPanel from '../meetings-panel';

export const dynamic = 'force-dynamic';

/** Tüm alanların toplantıları (alan içinde: Alan › Toplantılar sekmesi). */
export default async function Meetings({ searchParams }: { searchParams: { m?: string; ok?: string; err?: string } }) {
  await requireActive();
  return <div className="min-w-0 px-4 py-5 sm:px-6"><h1 className="tracking-[-0.01em] mb-3 text-[22px] font-semibold">Toplantılar · tüm alanlar</h1><MeetingsPanel searchParams={searchParams} base="/app/tasks/meetings" /></div>;
}
