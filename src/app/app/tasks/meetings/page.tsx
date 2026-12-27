import { requireActive } from '@/lib/session';
import MeetingsPanel from '../meetings-panel';
import { tx } from '@/lib/tx';

export const dynamic = 'force-dynamic';

/** Meetings of all spaces (inside a space: Space › Meetings tab). */
export default async function Meetings(props: { searchParams: Promise<{ m?: string; ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  await requireActive();
  return <div className="min-w-0 px-4 py-5 sm:px-6"><h1 className="tracking-[-0.01em] mb-3 text-[22px] font-semibold">{tx('Meetings · all spaces')}</h1><MeetingsPanel searchParams={searchParams} base="/app/tasks/meetings" /></div>;
}
