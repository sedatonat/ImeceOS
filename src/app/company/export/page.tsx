import { PageHead } from '@/components/Shell';
import { Empty } from '@/components/ui';
import { requireOrg } from '@/lib/org';
import { tx } from '@/lib/tx';
import Export from './Export';

/** Everything the company keeps in ImeceOS, in one file. */
export default async function Page() {
  const { orgName, can } = await requireOrg();
  return (
    <div>
      <PageHead title={tx('Take out all data')} kicker={orgName} />
      <div className="max-w-3xl p-4 sm:p-6">
        {can.exportAll ? <Export /> : <section className="card"><Empty title={tx('This action is not open to you.')} text={tx('Only administrators can take out all data of the company.')} /></section>}
      </div>
    </div>
  );
}
