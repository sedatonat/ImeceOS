import { STATUS } from '@/lib/format';
import { StatusMark, StatusPill } from './ui';
/** Durum hapı; `mark` ile başlıkta nihai karar damga olarak (Kurul 48 · U-22). */
export default function Status({ s, mark }: { s: string; mark?: boolean }) {
  return mark ? <StatusMark s={s} label={STATUS[s]?.label ?? s} /> : <StatusPill s={s} label={STATUS[s]?.label ?? s} />;
}
