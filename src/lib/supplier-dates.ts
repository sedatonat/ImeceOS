import { fmtDay, fmtTime } from './format';

/** The last day on which a quote is taken, with its hour if it has one. A closing without an hour comes as the midnight after it, on the clock of the RFQ: half a day earlier is inside the last day wherever that clock stands. */
export const lastDay = (f: { closes_at: string | null; by_hour: boolean }) => (!f.closes_at ? null : f.by_hour ? `${fmtDay(f.closes_at)} ${fmtTime(f.closes_at)}` : fmtDay(new Date(Date.parse(f.closes_at) - 432e5)));
