/** The day in Istanbul as YYYY-MM-DD, `shift` days from today. The server's clock runs in UTC: until three in the morning its date is still yesterday's. */
export const dayIst = (shift = 0) => new Date(Date.now() + shift * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

/** Today in Istanbul, YYYY-MM-DD: the same day for the server and for every reader. */
export const todayIst = () => dayIst();
