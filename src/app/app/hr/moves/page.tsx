import { Moves, type MovesParams } from '@/app/app/hr/moves/Moves';

export default function Page({ searchParams }: { searchParams: MovesParams }) {
  return <Moves base="/app/hr/moves" sp={searchParams} />;
}
