import { spaceData } from '../data';
import MeetingsPanel from '../../../meetings-panel';

export const dynamic = 'force-dynamic';

export default async function SpaceMeetings(props: { params: Promise<{ key: string }>; searchParams: Promise<{ m?: string; ok?: string; err?: string }> }) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { sp } = await spaceData(params.key, { open: true });
  return <div className="min-w-0 px-4 py-5 sm:px-6"><MeetingsPanel searchParams={searchParams} spaceId={sp.id} base={`/app/tasks/s/${sp.key}/meetings`} /></div>;
}
