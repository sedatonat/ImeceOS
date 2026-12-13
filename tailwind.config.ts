import type { Config } from 'tailwindcss';
const v = (n: string) => `rgb(var(--c-${n}) / <alpha-value>)`;
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  // Board decision 48: shape-coded status dots are built from the name (sdot-${tone})
  safelist: [{ pattern: /^sdot-(ok|warn|danger|gold|info|muted)$/ }],
  theme: {
    extend: {
      borderRadius: { pafta: 'var(--r-lg)' },
      transitionTimingFunction: { pafta: 'var(--ease)' },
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
