/** Outside visitors: report one sign-up step. No cookie: the ids are the random ones kept by VisitPing. */
export function trackStep(kind: 'signup_open' | 'signup_start' | 'signup_done') {
  try {
    const v = localStorage.getItem('visit_v'), s = sessionStorage.getItem('visit_s');
    if (!v || !s) return;
    // Once per step and session: typing in a field must not send a request for every key.
    if (sessionStorage.getItem(`visit_step_${kind}`)) return;
    sessionStorage.setItem(`visit_step_${kind}`, '1');
    void fetch('/api/visit-event', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ v, s, p: location.pathname, k: kind }) }).catch(() => {});
  } catch { /* storage blocked: the step is simply not counted */ }
}
