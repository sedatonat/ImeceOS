import { spaceData } from '../data';
import MeetingsPanel from '../../../meetings-panel';

export const dynamic = 'force-dynamic';

export default async function SpaceMeetings({ params, searchParams }: { params: { key: string }; searchParams: { m?: string; ok?: string; err?: string } }) {
  const { sp } = await spaceData(params.key, { open: true });
  return <div className="min-w-0 px-4 py-5 sm:px-6"><MeetingsPanel searchParams={searchParams} spaceId={sp.id} base={`/app/tasks/s/${sp.key}/meetings`} /></div>;
}
