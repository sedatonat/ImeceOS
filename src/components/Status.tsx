import { STATUS } from '@/lib/format';
import { StatusMark, StatusPill } from './ui';
/** Status pill; with `mark` a final decision is shown as a stamp in the header (Board 48 · U-22). */
export default function Status({ s, mark }: { s: string; mark?: boolean }) {
  return mark ? <StatusMark s={s} label={STATUS[s]?.label ?? s} /> : <StatusPill s={s} label={STATUS[s]?.label ?? s} />;
}
