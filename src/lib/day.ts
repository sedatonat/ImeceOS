/** The day in Istanbul as YYYY-MM-DD, `shift` days from today. The server's clock runs in UTC: until three in the morning its date is still yesterday's. */
export const dayIst = (shift = 0) => new Date(Date.now() + shift * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

const DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }); // made once: long lists ask for thousands of days
/** The Istanbul day of a time stamp, YYYY-MM-DD. A plain date stays as it is, nothing gives an empty text. */
export const istDay = (v?: string | null) => (!v ? '' : v.length <= 10 ? v : DAY.format(new Date(v)));

/** Today in Istanbul, YYYY-MM-DD: the same day for the server and for every reader. */
export const todayIst = () => dayIst();
