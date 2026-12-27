import { sendsAction } from './did';

/*
 * React clears a form once its action has run, also when the save was refused. Here what was typed stays: a form is cleared only
 * when it carries `data-reset` and its save went through (components/FormKeeper.tsx), or when the person presses a reset button.
 */
type Doc = Pick<Document, 'addEventListener' | 'removeEventListener'>;
const sent = new WeakSet<EventTarget>(); // forms whose action is on its way

export function keepSent(doc: Doc): () => void {
  const onSubmit = (e: Event) => { if (e.target && sendsAction(e)) sent.add(e.target); };
  // Stopped on its way as well: the date box goes back to its first value when it hears `reset` (components/DateField.tsx).
  const onReset = (e: Event) => { if (e.target && sent.delete(e.target)) { e.preventDefault(); e.stopPropagation(); } };
  doc.addEventListener('submit', onSubmit, true);
  doc.addEventListener('reset', onReset, true);
  return () => { doc.removeEventListener('submit', onSubmit, true); doc.removeEventListener('reset', onReset, true); };
}

export function clearForm(form: HTMLFormElement) {
  sent.delete(form);
  form.reset();
}
