import { Moves, type MovesParams } from '@/app/app/hr/moves/Moves';

export default async function Page(props: { searchParams: Promise<MovesParams> }) {
  const searchParams = await props.searchParams;
  return <Moves base="/app/hr/moves" sp={searchParams} />;
}
