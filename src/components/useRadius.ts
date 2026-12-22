'use client';
import { useEffect, useState } from 'react';

/** Corner sizes from src/app/radius.css, as numbers, for SVG shapes (Safari ignores CSS radius on <rect>). */
export function useRadius() {
  const [r, setR] = useState({ inner: 0, btn: 0, card: 0, panel: 0 });
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const px = (k: string) => parseFloat(css.getPropertyValue(`--r-${k}`)) || 0;
    setR({ inner: px('inner'), btn: px('btn'), card: px('card'), panel: px('panel') });
  }, []);
  return r;
}
