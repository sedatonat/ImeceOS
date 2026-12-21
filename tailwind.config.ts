import type { Config } from 'tailwindcss';
const v = (n: string) => `rgb(var(--c-${n}) / <alpha-value>)`;
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  // Board decision 48: shape-coded status dots are built from the name (sdot-${tone})
  safelist: [{ pattern: /^sdot-(ok|warn|danger|gold|info|muted)$/ }],
  theme: {
    // Liquid relief: everything is round.
    borderRadius: { none: '0', sm: '6px', DEFAULT: '8px', md: '10px', lg: '14px', xl: '18px', '2xl': '22px', '3xl': '30px', full: '9999px', pafta: 'var(--r-lg)' },
    extend: {
      transitionTimingFunction: { pafta: 'var(--ease)' },
      // Text in the accent colour is drawn in gold-text where a palette sets it.
      textColor: { gold: 'rgb(var(--c-gold-text, var(--c-gold)) / <alpha-value>)' },
      colors: {
        layer: 'rgb(var(--layer, var(--c-gold)) / <alpha-value>)',
        // ImeceOS palette: colours come from CSS variables (src/app/palettes.css)
        canvas: v('canvas'), surface: v('surface'), 'surface-2': v('surface-2'), border: v('border'),
        gold: v('gold'), 'gold-soft': v('gold-soft'), accent: v('accent'), ink: v('ink'), muted: v('muted'),
        danger: v('danger'), ok: v('ok'), warn: v('warn'), side: v('side'), 'on-gold': v('on-gold'),
      },
    },
  },
  plugins: [],
};
export default config;
