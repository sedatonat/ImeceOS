// Closing times are typed in the time zone of the request for quotation and stored as an instant.
export const TIME_ZONES = (): string[] => ['UTC', ...((Intl as any).supportedValuesOf?.('timeZone') ?? ['Europe/Istanbul'])];

/** The clock of the sites: times in the registers are typed and read in it. */
export const SITE_TZ = 'Europe/Istanbul';

const wall = (t: number, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(t).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

/** "2030-01-31T17:00" read in the time zone → ISO instant; null when empty or unreadable. */
export function zonedToUtc(local: string | null | undefined, tz: string): string | null {
  if (!local || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(local)) return null;
  const want = Date.parse(local.slice(0, 16) + 'Z');
  let t = want;
  for (let i = 0; i < 2; i++) t += want - Date.parse(wall(t, tz) + 'Z'); // twice: a daylight-saving step between guess and result
  return new Date(t).toISOString();
}
/** ISO instant → value of a datetime-local input in the time zone. */
export const utcToZoned = (iso: string | null | undefined, tz: string) => (iso ? wall(Date.parse(iso), tz) : '');
