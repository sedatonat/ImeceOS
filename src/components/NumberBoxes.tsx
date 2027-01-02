'use client';
import { useEffect } from 'react';
import { decimalInput } from '@/lib/format';
import { parseMoney, parseNumber, twoMeanings } from '@/lib/number';

/** When the reader leaves a box for a figure, the figure is written like every other: 5757.5 becomes 5,757.50.
 *  What cannot be read, or could mean two numbers, stays as it was typed: the save asks about it. */
export default function NumberBoxes() {
  useEffect(() => {
    const write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const left = (e: FocusEvent) => {
      const box = e.target;
      if (!(box instanceof HTMLInputElement) || box.inputMode !== 'decimal' || box.readOnly || box.disabled) return;
      const typed = box.value.trim(), n = typed ? parseNumber(typed) : null;
      if (n === null || Number.isNaN(n) || (twoMeanings(typed) && parseMoney(typed) !== n) || Number(n.toFixed(6)) !== n) return;
      const shown = decimalInput(n);
      if (shown === box.value) return;
      write.call(box, shown);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    };
    document.addEventListener('focusout', left, true);
    return () => document.removeEventListener('focusout', left, true);
  }, []);
  return null;
}
