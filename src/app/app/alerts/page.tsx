import { PageHead } from '@/components/Shell';
import { alertTitles } from '@/lib/alert-titles';
import { requireActive } from '@/lib/session';
import { tx, uiLang } from '@/lib/tx';
import AlertBoard from './AlertBoard';

/** Alert center: for the "people forget" problem, one number per process; click for the list. The numbers come part by part (api/alerts). */
export default async function Uyarilar(props: { searchParams: Promise<{ u?: string }> }) {
  const searchParams = await props.searchParams;
  const { user } = await requireActive();
  return (
    <div>
      <PageHead title={tx('Alert centre')} kicker={tx('One number per process · click for the list · owner shown')} />
      <AlertBoard titles={await alertTitles()} who={`${user.id} ${uiLang()}`} chosen={searchParams.u} />
    </div>
  );
}
