// On a weak line people tap twice. A form that is on its way is not sent again until its answer is back;
// then it is free at once, so a corrected value can be saved without waiting.
const SETTLE = 600; // the new page needs a moment after the answer
const SHORT = 6000; // nothing was sent to our server (a file failed on the way): free again
const LONGEST = 60_000; // no answer is ever seen

type Win = { fetch: typeof fetch; setTimeout: (f: () => void, ms: number) => unknown };
type Doc = { addEventListener: (t: 'submit', f: (e: Event) => void, capture: boolean) => void; removeEventListener: (t: 'submit', f: (e: Event) => void, capture: boolean) => void };

export function guardSends(doc: Doc, win: Win): () => void {
  const waiting: HTMLFormElement[] = []; // server actions answer in the order they were sent
  const free = (form: HTMLFormElement, mark: string) => {
    if (form.dataset.sending !== mark) return; // sent again in the meantime
    delete form.dataset.sending;
    form.removeAttribute('aria-busy');
  };
  let n = 0, flying = 0;
  const onSubmit = (e: Event) => {
    const form = e.target as HTMLFormElement;
    if (form.method === 'get' && !form.getAttribute('action')?.startsWith('javascript:')) return;
    if (form.dataset.sending) { e.preventDefault(); e.stopPropagation(); return; }
    const mark = String(++n);
    form.dataset.sending = mark;
    form.setAttribute('aria-busy', 'true');
    waiting.push(form);
    const look = (left: number) => {
      if (form.dataset.sending !== mark) return;
      if (flying && left > 0) { win.setTimeout(() => look(left - SHORT), SHORT); return; }
      const i = waiting.indexOf(form);
      if (i >= 0) waiting.splice(i, 1);
      free(form, mark);
    };
    win.setTimeout(() => look(LONGEST - SHORT), SHORT);
  };
  doc.addEventListener('submit', onSubmit, true);

  const send = win.fetch;
  const watched: typeof fetch = async (input, init) => {
    const action = !!init?.headers && new Headers(init.headers).has('next-action');
    if (action) flying++;
    try {
      return await send.call(win, input, init);
    } finally {
      if (action) flying--;
      const form = action ? waiting.shift() : undefined, mark = form?.dataset.sending;
      if (form && mark) win.setTimeout(() => free(form, mark), SETTLE);
    }
  };
  win.fetch = watched;
  return () => {
    doc.removeEventListener('submit', onSubmit, true);
    if (win.fetch === watched) win.fetch = send;
  };
}
