'use client';
import { useState } from 'react';
import { fmtNum } from '@/lib/format';
import { parseMoney } from '@/lib/number';
import { uiLang } from '@/lib/tx';

/** An amount that reads "2.264.000" and turns into plain digits while somebody types in it. */
export default function AmountInput({ value, onChange, ...rest }: { value: number | null; onChange: (v: number | null) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'>) {
  const [text, setText] = useState<string | null>(null), lang = uiLang();
  const plain = value === null ? '' : String(Math.round(value * 100) / 100).replace('.', lang === 'tr' ? ',' : '.');
  return <input {...rest} inputMode="decimal" className={`input tabular-nums ${rest.className ?? ''}`} value={text ?? (value === null ? '' : fmtNum(value, value % 1 ? 2 : 0))} onFocus={() => setText(plain)} onBlur={() => setText(null)}
    onChange={(e) => { setText(e.target.value); onChange(parseMoney(e.target.value, lang)); }} />;
}
