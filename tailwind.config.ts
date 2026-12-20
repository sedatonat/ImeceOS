import type { Config } from 'tailwindcss';
const v = (n: string) => `rgb(var(--c-${n}) / <alpha-value>)`;
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  // Board decision 48: shape-coded status dots are built from the name (sdot-${tone})
  safelist: [{ pattern: /^sdot-(ok|warn|danger|gold|info|muted)$/ }],
  theme: {
    // 15a: flat sheet, square corners; only dots, pills of state and bars stay round (rounded-full).
    borderRadius: { none: '0', sm: '0', DEFAULT: '0', md: '0', lg: '0', xl: '0', '2xl': '0', '3xl': '0', full: '9999px', pafta: '0' },
    extend: {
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
