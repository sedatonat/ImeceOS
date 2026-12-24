'use client';
import { useRef, type ButtonHTMLAttributes } from 'react';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'formAction' | 'name' | 'value' | 'onClick'> & { formAction: (f: FormData) => void | Promise<void>; name: string; value: string | number };

/** A button with a server action of its own that also says which choice was pressed ("approved", "lock", which row).
 *  React does not send the name and value of such a button, so they go in a hidden field that only the pressed button switches on. */
export default function ActionButton({ formAction, name, value, ...rest }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const press = () => {
    const f = field.current!;
    f.disabled = false; // the form is sent right after this click
    setTimeout(() => { f.disabled = true; });
  };
  return <><input ref={field} type="hidden" name={name} value={value} disabled /><button {...rest} formAction={formAction} onClick={press} /></>;
}
