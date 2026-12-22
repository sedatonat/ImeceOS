import type { Config } from 'tailwindcss';
const v = (n: string) => `rgb(var(--c-${n}) / <alpha-value>)`;
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  // Board decision 48: shape-coded status dots are built from the name (sdot-${tone})
  safelist: [{ pattern: /^sdot-(ok|warn|danger|gold|info|muted)$/ }],
  theme: {
    // Sizes live in src/app/radius.css.
    borderRadius: { none: '0', sm: 'calc(var(--r-inner) - 2px)', DEFAULT: 'var(--r-inner)', md: 'var(--r-inner)', lg: 'var(--r-btn)', xl: 'var(--r-card)', '2xl': 'var(--r-card)', '3xl': 'var(--r-panel)', full: 'var(--r-round)', pafta: 'var(--r-card)' },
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
