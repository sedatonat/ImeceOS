// The five-field "Period" of a scheduled report mail: minute hour day month weekday.
// The job runs once a day, so only day, month and weekday decide; minute and hour are accepted but not used.
const RANGES: [number, number][] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

function values(part: string, [min, max]: [number, number]): Set<number> | null {
  const out = new Set<number>();
  for (const piece of part.split(',')) {
    const m = /^(\*|(\d+)(-(\d+))?)(\/(\d+))?$/.exec(piece);
    if (!m) return null;
    const step = m[6] ? Number(m[6]) : 1;
    const from = m[1] === '*' ? min : Number(m[2]);
    const to = m[1] === '*' ? max : m[4] ? Number(m[4]) : m[6] ? max : from;
    if (step < 1 || from < min || to > max || from > to) return null;
    for (let v = from; v <= to; v += step) out.add(v);
  }
  return out;
}

export function parseCron(expr: string): Set<number>[] | null {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const sets = parts.map((p, i) => values(p, RANGES[i]));
  return sets.every(Boolean) ? (sets as Set<number>[]) : null;
}

const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

/** True when today matches the period and nothing was tried yet today. */
export function cronDue(expr: string, last: string | null | undefined, now = new Date()): boolean {
  const c = parseCron(expr);
  if (!c) return false;
  if (last && day(new Date(last)) === day(now)) return false;
  const [y, m, d] = day(now).split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const [, , days, months, weekdays] = c;
  if (!months.has(m)) return false;
  const [, , dayPart, , wdPart] = expr.trim().split(/\s+/);
  const byDay = days.has(d), byWd = weekdays.has(wd) || (wd === 0 && weekdays.has(7));
  // As in cron: when both day and weekday are restricted, either one is enough.
  return dayPart !== '*' && wdPart !== '*' ? byDay || byWd : byDay && byWd;
}
